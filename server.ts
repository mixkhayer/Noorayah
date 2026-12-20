import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  buildQuranTranslationTtsPrompt,
  buildTtsCacheHash,
  type ClientRateBucket,
  DEFAULT_MALE_VOICE,
  evaluateTtsFairUseAllowance,
  normalizeMaleVoiceName,
  parseGeminiQuotaError,
  pickAvailableTtsModel,
  prepareTranslationTtsText,
  TTS_MODEL_CHAIN,
} from './src/utils/ttsHelpers.ts';
import {
  buildDigitalAssetLinksPayload,
  PLACEHOLDER_SHA256_FINGERPRINT,
} from './src/utils/playStoreHelpers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_TTS_MEMORY_CACHE_ITEMS = 300;
const MAX_TTS_DISK_CACHE_ITEMS = 1500;
const TTS_DISK_CACHE_DIR = path.join(os.tmpdir(), 'noorayah-tts-cache');
const TTS_UNCACHED_HOURLY_LIMIT_PER_CLIENT = 25;
const TTS_RATE_WINDOW_MS = 60 * 60 * 1000;

const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
const hasValidGeminiKey = Boolean(geminiApiKey && geminiApiKey !== 'MY_GEMINI_API_KEY');

// Speech generation requires apiVersion: "v1beta" for speechMetadata & speechConfig.
const ttsAi = hasValidGeminiKey
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

interface CachedTtsAudio {
  audioBase64: string;
  mimeType: string;
  voiceName: string;
}

const ttsCache = new Map<string, CachedTtsAudio>();
const inFlightTtsRequests = new Map<string, Promise<CachedTtsAudio>>();
const ttsModelCooldowns: Record<string, number> = {};
const ttsClientBuckets = new Map<string, ClientRateBucket>();

function ensureTtsDiskCacheDir(): void {
  try {
    if (!fs.existsSync(TTS_DISK_CACHE_DIR)) {
      fs.mkdirSync(TTS_DISK_CACHE_DIR, { recursive: true });
    }
  } catch {
    // Non-fatal; in-memory cache still operates
  }
}

function readDiskTtsCache(cacheKey: string): CachedTtsAudio | null {
  try {
    const filePath = path.join(TTS_DISK_CACHE_DIR, `${buildTtsCacheHash(cacheKey)}.json`);
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<CachedTtsAudio>;
    if (
      typeof parsed.audioBase64 === 'string' &&
      parsed.audioBase64.length > 0 &&
      typeof parsed.mimeType === 'string'
    ) {
      return {
        audioBase64: parsed.audioBase64,
        mimeType: parsed.mimeType,
        voiceName: normalizeMaleVoiceName(parsed.voiceName),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeDiskTtsCache(cacheKey: string, value: CachedTtsAudio): void {
  try {
    ensureTtsDiskCacheDir();
    const filePath = path.join(TTS_DISK_CACHE_DIR, `${buildTtsCacheHash(cacheKey)}.json`);
    fs.writeFileSync(filePath, JSON.stringify(value), 'utf-8');

    const entries = fs.readdirSync(TTS_DISK_CACHE_DIR);
    if (entries.length > MAX_TTS_DISK_CACHE_ITEMS) {
      const stats = entries
        .map((name) => {
          const full = path.join(TTS_DISK_CACHE_DIR, name);
          try {
            return { full, mtimeMs: fs.statSync(full).mtimeMs };
          } catch {
            return null;
          }
        })
        .filter((item): item is { full: string; mtimeMs: number } => Boolean(item))
        .sort((a, b) => a.mtimeMs - b.mtimeMs);

      const excess = stats.length - MAX_TTS_DISK_CACHE_ITEMS;
      for (let i = 0; i < excess; i++) {
        try {
          fs.unlinkSync(stats[i].full);
        } catch {
          // Ignore individual cleanup failure
        }
      }
    }
  } catch {
    // Non-fatal disk cache write error
  }
}

function setTtsCache(key: string, value: CachedTtsAudio, persistToDisk: boolean = true): void {
  if (ttsCache.has(key)) {
    ttsCache.delete(key);
  }
  ttsCache.set(key, value);
  while (ttsCache.size > MAX_TTS_MEMORY_CACHE_ITEMS) {
    const oldestKey = ttsCache.keys().next().value;
    if (oldestKey) {
      ttsCache.delete(oldestKey);
    } else {
      break;
    }
  }
  if (persistToDisk) {
    writeDiskTtsCache(key, value);
  }
}

class TtsUpstreamError extends Error {
  statusCode: number;
  code: string;
  retryAfterSeconds?: number;

  constructor(message: string, statusCode: number, code: string, retryAfterSeconds?: number) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

async function synthesizeWithAvailableModel(params: {
  cleanText: string;
  languageName: string;
  voiceName: string;
}): Promise<CachedTtsAudio> {
  if (!ttsAi) {
    throw new TtsUpstreamError(
      'Translation voice service is not configured on the server.',
      503,
      'TTS_UNAVAILABLE'
    );
  }

  const prompt = buildQuranTranslationTtsPrompt(params.cleanText, params.languageName);
  let lastRetryAfterSeconds = 900;
  let sawQuotaLimit = false;

  for (const model of TTS_MODEL_CHAIN) {
    const now = Date.now();
    if ((ttsModelCooldowns[model] ?? 0) > now) {
      sawQuotaLimit = true;
      lastRetryAfterSeconds = Math.max(
        lastRetryAfterSeconds,
        Math.ceil((ttsModelCooldowns[model] - now) / 1000)
      );
      continue;
    }

    try {
      const response = await ttsAi.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: prompt.text,
                speechMetadata: {
                  style: prompt.style,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: params.voiceName,
              },
            },
          },
        },
      });

      const audioPart = response.candidates?.[0]?.content?.parts?.find(
        (part) => part.inlineData?.data
      );
      const audioBase64 = audioPart?.inlineData?.data;
      const mimeType = audioPart?.inlineData?.mimeType || 'audio/wav';

      if (!audioBase64) {
        throw new TtsUpstreamError(
          'Voice synthesizer returned no audio stream.',
          502,
          'EMPTY_AUDIO'
        );
      }

      return {
        audioBase64,
        mimeType,
        voiceName: params.voiceName,
      };
    } catch (err) {
      if (err instanceof TtsUpstreamError) {
        throw err;
      }
      const parsed = parseGeminiQuotaError(err);
      if (parsed.isQuotaExceeded) {
        sawQuotaLimit = true;
        lastRetryAfterSeconds = parsed.retryAfterSeconds;
        // Cooldown this model so repeated ayahs do not keep triggering 429 errors
        const cooldownMs = Math.min(parsed.retryAfterSeconds * 1000, 6 * 60 * 60 * 1000);
        ttsModelCooldowns[model] = Date.now() + cooldownMs;
        console.warn(
          `[TTS Quota] ${model} reached quota limit; cooldown set for ${Math.round(
            cooldownMs / 1000
          )}s.`
        );
        continue;
      }

      console.warn(
        `[TTS Warning] ${model} request failed:`,
        err instanceof Error ? err.message.slice(0, 240) : 'Unknown error'
      );
      throw new TtsUpstreamError(
        'Unable to synthesize translation voice right now.',
        502,
        'TTS_FAILED'
      );
    }
  }

  if (sawQuotaLimit) {
    throw new TtsUpstreamError(
      'Daily free-tier studio voice quota reached. Continuing with male device voice; select a billing-enabled API key in Settings > Secrets for higher quota.',
      429,
      'TTS_QUOTA_EXCEEDED',
      lastRetryAfterSeconds
    );
  }

  throw new TtsUpstreamError(
    'Unable to synthesize translation voice right now.',
    502,
    'TTS_FAILED'
  );
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', true);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/tts/health', (_req, res) => {
    const activeModel = pickAvailableTtsModel(ttsModelCooldowns);
    res.json({
      ok: true,
      available: Boolean(ttsAi),
      model: activeModel || TTS_MODEL_CHAIN[0],
      quotaLimited: Boolean(ttsAi) && !activeModel,
      defaultVoice: DEFAULT_MALE_VOICE,
    });
  });

  app.post('/api/ai-assistant', async (req, res) => {
    if (!ttsAi) {
      res.status(503).json({
        error: 'AI Assistant service is not configured on the server.',
        code: 'AI_UNAVAILABLE',
      });
      return;
    }

    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 2000) : '';
    const language = typeof req.body?.language === 'string' ? req.body.language.trim() : 'en';

    if (!prompt) {
      res.status(400).json({ error: 'Prompt is required.', code: 'EMPTY_PROMPT' });
      return;
    }

    try {
      const interaction = await ttsAi.interactions.create({
        model: 'gemini-4-hydrogen',
        input: prompt,
        system_instruction: `You are Noorayah AI, an expert, respectful, and scholarly Quranic study assistant. Provide concise, accurate, and inspiring reflections and answers in ${
          language === 'bn' ? 'Bengali (বাংলা)' : 'English'
        }, focusing strictly on Quranic themes, tawhid, patience, and good character. Never alter Quranic Arabic text.`,
      });

      let fullOutput = '';
      for (const step of interaction.steps || []) {
        if (step.type === 'model_output') {
          const textPart = step.content?.find((c) => c.type === 'text');
          if (textPart && textPart.text) {
            fullOutput += textPart.text;
          }
        }
      }

      if (!fullOutput) {
        fullOutput =
          interaction.output_text ||
          (language === 'bn' ? 'দুঃখিত, কোনো উত্তর পাওয়া যায়নি।' : 'No response generated.');
      }

      res.json({ response: fullOutput });
    } catch (err) {
      console.warn('[AI Assistant Error]', err instanceof Error ? err.message : err);
      res.status(502).json({
        error: 'Unable to reach AI assistant right now.',
        code: 'AI_FAILED',
      });
    }
  });

  app.get('/healthz', (_req, res) => {
    res.status(200).json({
      ok: true,
      service: 'noorayah',
      mode: process.env.NODE_ENV === 'production' ? 'production' : 'development',
    });
  });

  app.get('/.well-known/assetlinks.json', (_req, res) => {
    const envPackage = process.env.TWA_PACKAGE_NAME?.trim();
    const envFingerprints = process.env.TWA_SHA256_FINGERPRINTS?.trim();

    if (envPackage || envFingerprints) {
      const payload = buildDigitalAssetLinksPayload({
        packageName: envPackage,
        fingerprintsRaw: envFingerprints,
      });
      res
        .status(200)
        .set({
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
        })
        .send(`${JSON.stringify(payload, null, 2)}\n`);
      return;
    }

    const staticAssetLinks = [
      path.resolve(__dirname, 'dist', '.well-known', 'assetlinks.json'),
      path.resolve(__dirname, 'public', '.well-known', 'assetlinks.json'),
    ].find((candidate) => fs.existsSync(candidate));

    if (staticAssetLinks) {
      res
        .status(200)
        .set({
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
        })
        .sendFile(staticAssetLinks);
      return;
    }

    const fallbackPayload = buildDigitalAssetLinksPayload({
      fingerprintsRaw: PLACEHOLDER_SHA256_FINGERPRINT,
    });
    res
      .status(200)
      .set({
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
      })
      .send(`${JSON.stringify(fallbackPayload, null, 2)}\n`);
  });

  const serveStaticPublicHtml = (filename: string, res: express.Response, next: express.NextFunction) => {
    const candidate = [
      path.resolve(__dirname, 'dist', filename),
      path.resolve(__dirname, 'public', filename),
    ].find((filePath) => fs.existsSync(filePath));
    if (!candidate) {
      next();
      return;
    }
    res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).sendFile(candidate);
  };

  app.get(['/privacy', '/privacy.html'], (_req, res, next) => {
    serveStaticPublicHtml('privacy.html', res, next);
  });

  app.get(['/terms', '/terms.html'], (_req, res, next) => {
    serveStaticPublicHtml('terms.html', res, next);
  });

  app.post('/api/tts', async (req, res) => {
    if (!ttsAi) {
      res.status(503).json({
        error: 'Translation voice service is not configured on the server.',
        code: 'TTS_UNAVAILABLE',
      });
      return;
    }

    const rawText = typeof req.body?.text === 'string' ? req.body.text : '';
    const languageName =
      typeof req.body?.languageName === 'string' && req.body.languageName.trim()
        ? req.body.languageName.trim().slice(0, 60)
        : 'Bengali';
    const voiceName = normalizeMaleVoiceName(
      typeof req.body?.voiceName === 'string' ? req.body.voiceName : undefined
    );

    const cleanText = prepareTranslationTtsText(rawText, 1800);
    if (!cleanText) {
      res.status(400).json({
        error: 'Official translation text is required for narration.',
        code: 'EMPTY_TEXT',
      });
      return;
    }

    const cacheKey = `${voiceName}::${languageName.toLowerCase()}::${cleanText}`;
    const cached = ttsCache.get(cacheKey) || readDiskTtsCache(cacheKey);
    if (cached) {
      setTtsCache(cacheKey, cached, false);
      res.json({
        audioBase64: cached.audioBase64,
        mimeType: cached.mimeType,
        voiceName: cached.voiceName,
        cached: true,
      });
      return;
    }

    let pending = inFlightTtsRequests.get(cacheKey);
    if (!pending) {
      const clientIp =
        (typeof req.ip === 'string' && req.ip.trim()) ||
        req.socket.remoteAddress ||
        'anonymous';
      const allowance = evaluateTtsFairUseAllowance(
        ttsClientBuckets,
        clientIp,
        Date.now(),
        TTS_RATE_WINDOW_MS,
        TTS_UNCACHED_HOURLY_LIMIT_PER_CLIENT
      );
      if (!allowance.allowed) {
        res.setHeader('Retry-After', String(allowance.retryAfterSeconds));
        res.status(429).json({
          error:
            'Fair-use hourly studio voice limit reached for new verses. Continuing with male device voice.',
          code: 'TTS_CLIENT_RATE_LIMITED',
          retryAfterSeconds: allowance.retryAfterSeconds,
        });
        return;
      }

      pending = synthesizeWithAvailableModel({
        cleanText,
        languageName,
        voiceName,
      }).finally(() => {
        inFlightTtsRequests.delete(cacheKey);
      });
      inFlightTtsRequests.set(cacheKey, pending);
    }

    try {
      const result = await pending;
      setTtsCache(cacheKey, result, true);
      res.json({
        audioBase64: result.audioBase64,
        mimeType: result.mimeType,
        voiceName: result.voiceName,
        cached: false,
      });
    } catch (err) {
      if (err instanceof TtsUpstreamError) {
        if (err.retryAfterSeconds) {
          res.setHeader('Retry-After', String(err.retryAfterSeconds));
        }
        res.status(err.statusCode).json({
          error: err.message,
          code: err.code,
          retryAfterSeconds: err.retryAfterSeconds,
        });
        return;
      }
      res.status(502).json({
        error: 'Unable to synthesize translation voice right now.',
        code: 'TTS_FAILED',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'custom',
    });

    // Vite 8 injects /@vite/client even when hmr/ws are false and unconditionally
    // opens a WebSocket on port 24678, which fails behind Cloud Run's single-port proxy.
    // Serve a WebSocket-free client shim preserving CSS injection and module hot-context APIs.
    const viteClientNoWsModule = `import "/@vite/env";
const sheetsMap = new Map();
const linkSheetsMap = new Map();
const dataMap = new Map();
const cspNonce =
  "document" in globalThis
    ? document.querySelector("meta[property=csp-nonce]")?.nonce
    : undefined;
if ("document" in globalThis) {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document
    .querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]')
    .forEach((el) => {
      linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
    });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    if (cspNonce) style.setAttribute("nonce", cspNonce);
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => {
        lastInsertedStyle = undefined;
      }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement("afterend", style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document
      .querySelectorAll(\`link[rel="stylesheet"][data-vite-dev-id="\${CSS.escape(id)}"]\`)
      .forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext(ownerPath) {
  if (!dataMap.has(ownerPath)) dataMap.set(ownerPath, {});
  return {
    get data() {
      return dataMap.get(ownerPath);
    },
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return \`\${pathname}?\${queryToInject}\${search ? "&" + search.slice(1) : ""}\${hash || ""}\`;
}
export class ErrorOverlay extends HTMLElement {
  close() {
    this.parentNode?.removeChild(this);
  }
}
if ("customElements" in globalThis && !customElements.get("vite-error-overlay")) {
  customElements.define("vite-error-overlay", ErrorOverlay);
}
`;

    app.get('/@vite/client', (_req, res) => {
      res.status(200).type('application/javascript').send(viteClientNoWsModule);
    });

    app.use(vite.middlewares);

    app.use('*', async (req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        let template = fs.readFileSync(indexPath, 'utf-8');
        template = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Noorayah server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
