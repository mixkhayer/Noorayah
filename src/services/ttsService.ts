import {
  normalizeMaleVoiceName,
  prepareTranslationTtsText,
  type MaleTranslationVoiceId,
} from '../utils/ttsHelpers';

const MAX_CLIENT_AUDIO_CACHE = 36;
const TTS_PERSISTENT_CACHE_NAME = 'noorayah-tts-audio-v1';
const clientBlobCache = new Map<string, Blob>();
let clientQuotaCooldownUntilMs = 0;

export class TtsQuotaError extends Error {
  readonly isQuotaExceeded = true;
  readonly retryAfterSeconds: number;

  constructor(message: string, retryAfterSeconds: number = 900) {
    super(message);
    this.name = 'TtsQuotaError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function isTtsQuotaError(err: unknown): err is TtsQuotaError {
  return err instanceof TtsQuotaError || Boolean((err as { isQuotaExceeded?: boolean } | null)?.isQuotaExceeded);
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = window.atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'audio/wav' });
}

function putCachedBlob(key: string, blob: Blob): void {
  if (clientBlobCache.has(key)) {
    clientBlobCache.delete(key);
  }
  clientBlobCache.set(key, blob);
  while (clientBlobCache.size > MAX_CLIENT_AUDIO_CACHE) {
    const oldestKey = clientBlobCache.keys().next().value;
    if (oldestKey) {
      clientBlobCache.delete(oldestKey);
    } else {
      break;
    }
  }
}

async function hashCacheKey(key: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(key);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `k_${(h >>> 0).toString(16)}_${key.length}`;
}

async function readPersistentTtsBlob(cacheKey: string): Promise<Blob | null> {
  if (typeof window === 'undefined' || !('caches' in window)) return null;
  try {
    const cache = await window.caches.open(TTS_PERSISTENT_CACHE_NAME);
    const keyHash = await hashCacheKey(cacheKey);
    const res = await cache.match(`https://noorayah.local/tts/${keyHash}`);
    if (!res) return null;
    const blob = await res.blob();
    return blob.size > 0 ? blob : null;
  } catch {
    return null;
  }
}

async function writePersistentTtsBlob(cacheKey: string, blob: Blob): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const cache = await window.caches.open(TTS_PERSISTENT_CACHE_NAME);
    const keyHash = await hashCacheKey(cacheKey);
    await cache.put(
      `https://noorayah.local/tts/${keyHash}`,
      new Response(blob, {
        headers: {
          'Content-Type': blob.type || 'audio/wav',
        },
      })
    );
  } catch {
    // Ignore CacheStorage quota limits
  }
}

export const ttsService = {
  async fetchTranslationSpeechObjectUrl(params: {
    text: string;
    languageName: string;
    voiceName?: MaleTranslationVoiceId;
    signal?: AbortSignal;
    bypassCooldown?: boolean;
  }): Promise<{ objectUrl: string; voiceName: MaleTranslationVoiceId }> {
    const cleanText = prepareTranslationTtsText(params.text, 1800);
    if (!cleanText) {
      throw new Error('No translation text available to speak.');
    }

    const safeVoice = normalizeMaleVoiceName(params.voiceName);
    const cleanLang = params.languageName.trim() || 'Bengali';
    const cacheKey = `${safeVoice}::${cleanLang.toLowerCase()}::${cleanText}`;

    const existingBlob = clientBlobCache.get(cacheKey);
    if (existingBlob) {
      putCachedBlob(cacheKey, existingBlob);
      return {
        objectUrl: URL.createObjectURL(existingBlob),
        voiceName: safeVoice,
      };
    }

    const persistedBlob = await readPersistentTtsBlob(cacheKey);
    if (persistedBlob) {
      putCachedBlob(cacheKey, persistedBlob);
      return {
        objectUrl: URL.createObjectURL(persistedBlob),
        voiceName: safeVoice,
      };
    }

    if (!params.bypassCooldown && Date.now() < clientQuotaCooldownUntilMs) {
      const remainingSec = Math.max(
        1,
        Math.ceil((clientQuotaCooldownUntilMs - Date.now()) / 1000)
      );
      throw new TtsQuotaError(
        'Daily free-tier studio voice quota reached. Continuing with male device voice.',
        remainingSec
      );
    }

    const response = await fetch('/api/tts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: cleanText,
        languageName: cleanLang,
        voiceName: safeVoice,
      }),
      signal: params.signal,
    });

    if (!response.ok) {
      let detail = `Voice synthesis failed (${response.status})`;
      let code = '';
      let retryAfterSeconds = 900;
      try {
        const errBody = (await response.json()) as {
          error?: string;
          code?: string;
          retryAfterSeconds?: number;
        };
        if (errBody?.error) detail = errBody.error;
        if (errBody?.code) code = errBody.code;
        if (typeof errBody?.retryAfterSeconds === 'number' && errBody.retryAfterSeconds > 0) {
          retryAfterSeconds = errBody.retryAfterSeconds;
        }
      } catch {
        // Ignore JSON parse error on non-JSON error responses
      }

      if (
        response.status === 429 ||
        code === 'TTS_QUOTA_EXCEEDED' ||
        code === 'TTS_CLIENT_RATE_LIMITED'
      ) {
        const cooldownMs = Math.min(retryAfterSeconds * 1000, 15 * 60 * 1000);
        clientQuotaCooldownUntilMs = Date.now() + cooldownMs;
        throw new TtsQuotaError(detail, retryAfterSeconds);
      }

      throw new Error(detail);
    }

    const payload = (await response.json()) as {
      audioBase64?: string;
      mimeType?: string;
      voiceName?: string;
    };

    if (!payload.audioBase64) {
      throw new Error('Voice service returned empty audio.');
    }

    clientQuotaCooldownUntilMs = 0;
    const blob = base64ToBlob(payload.audioBase64, payload.mimeType || 'audio/wav');
    putCachedBlob(cacheKey, blob);
    void writePersistentTtsBlob(cacheKey, blob);

    return {
      objectUrl: URL.createObjectURL(blob),
      voiceName: normalizeMaleVoiceName(payload.voiceName || safeVoice),
    };
  },

  clearClientSpeechCache(): void {
    clientBlobCache.clear();
    clientQuotaCooldownUntilMs = 0;
  },
};

