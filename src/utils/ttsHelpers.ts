export type MaleTranslationVoiceId = 'Charon' | 'Fenrir' | 'Puck';

export const DEFAULT_MALE_VOICE: MaleTranslationVoiceId = 'Charon';

export interface MaleVoiceOption {
  id: MaleTranslationVoiceId;
  labelEn: string;
  labelBn: string;
  descEn: string;
  descBn: string;
}

export const MALE_VOICE_OPTIONS: readonly MaleVoiceOption[] = [
  {
    id: 'Charon',
    labelEn: 'Charon — Deep & Dignified (Male)',
    labelBn: 'Charon — গম্ভীর ও মর্যাদাপূর্ণ পুরুষ কণ্ঠ',
    descEn: 'Deep, calm, authoritative studio male tone suited for reverent Quran translation.',
    descBn: 'কুরআনের অর্থ পাঠের জন্য উপযোগী শান্ত, গভীর ও মর্যাদাপূর্ণ পুরুষ কণ্ঠ।',
  },
  {
    id: 'Fenrir',
    labelEn: 'Fenrir — Warm & Resonant (Male)',
    labelBn: 'Fenrir — উষ্ণ ও স্পষ্ট পুরুষ কণ্ঠ',
    descEn: 'Warm, resonant male voice with clear, measured cadence.',
    descBn: 'স্পষ্ট ও ভরাট উচ্চারণের শান্ত পুরুষ কণ্ঠ।',
  },
  {
    id: 'Puck',
    labelEn: 'Puck — Clear & Gentle (Male)',
    labelBn: 'Puck — পরিষ্কার ও কোমল পুরুষ কণ্ঠ',
    descEn: 'Clear, steady male narration with crisp articulation.',
    descBn: 'সহজ ও প্রাঞ্জল উচ্চারণের পুরুষ কণ্ঠ।',
  },
] as const;

const ALLOWED_MALE_VOICE_SET = new Set<string>(MALE_VOICE_OPTIONS.map((v) => v.id));

export function normalizeMaleVoiceName(raw?: string | null): MaleTranslationVoiceId {
  if (!raw || typeof raw !== 'string') return DEFAULT_MALE_VOICE;
  const trimmed = raw.trim();
  const matched = MALE_VOICE_OPTIONS.find(
    (opt) => opt.id.toLowerCase() === trimmed.toLowerCase()
  );
  if (matched && ALLOWED_MALE_VOICE_SET.has(matched.id)) {
    return matched.id;
  }
  return DEFAULT_MALE_VOICE;
}

export function prepareTranslationTtsText(rawText: string, maxChars: number = 1800): string {
  if (!rawText || typeof rawText !== 'string') return '';
  const withoutTags = rawText
    .replace(/<sup[^>]*>[\s\S]*?<\/sup>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (withoutTags.length <= maxChars) return withoutTags;
  return withoutTags.slice(0, maxChars).trim();
}

export function buildQuranTranslationTtsPrompt(
  rawText: string,
  languageName: string = 'Bengali'
): { text: string; style: string } {
  const cleanText = prepareTranslationTtsText(rawText);
  const cleanLang = (languageName || 'Bengali').replace(/[^a-zA-Z\u0980-\u09FF\s-]/g, '').trim() || 'Bengali';

  // Ensure ending punctuation for natural reverent cadence without altering wording
  const punctuatedText =
    cleanText && !/[।.!?؟]$/.test(cleanText) ? `${cleanText}।` : cleanText;

  const style = [
    `Dignified, deep, calm, and deeply reverent male narrator speaking in ${cleanLang}.`,
    `Pronounce every word cleanly, accurately (shuddh articulation), and clearly.`,
    `Maintain a solemn, respectful, serene stage-quality broadcast delivery befitting the translation of the Holy Quran.`,
    `Use a steady, unhurried pace with gentle natural pauses between phrases. Never sound casual, rushed, theatrical, or upbeat.`,
  ].join(' ');

  return {
    text: punctuatedText,
    style,
  };
}

const FEMALE_VOICE_HINTS = [
  'female',
  'woman',
  'girl',
  'zira',
  'samantha',
  'victoria',
  'karen',
  'moira',
  'tessa',
  'veena',
  'fiona',
  'allison',
  'ava',
  'susan',
  'hazel',
  'siri',
  'helena',
  'kalpana',
  'heera',
  'priya',
  'ananya',
  'tanisha',
  'nabanita',
  'bashkar', // check below: bashkar is male in Edge/Azure bn-IN, tanishaa is female
];

const MALE_VOICE_HINTS = [
  'male',
  'man',
  'pradeep',
  'bashkar',
  'hemant',
  'david',
  'mark',
  'daniel',
  'george',
  'alex',
  'rishi',
  'arthur',
  'oliver',
  'ryan',
  'guy',
  'andrew',
];

export interface MinimalSpeechVoice {
  name: string;
  lang: string;
}

export function pickMaleSystemSpeechVoice<T extends MinimalSpeechVoice>(
  voices: readonly T[],
  bcp47: string
): T | null {
  if (!voices || voices.length === 0) return null;
  const target = bcp47.toLowerCase();
  const langPrefix = target.split('-')[0];

  const isMaleHint = (name: string) => {
    const lower = name.toLowerCase();
    return MALE_VOICE_HINTS.some((h) => lower.includes(h));
  };
  const isFemaleHint = (name: string) => {
    const lower = name.toLowerCase();
    return FEMALE_VOICE_HINTS.some((h) => lower.includes(h) && h !== 'bashkar');
  };

  const langVoices = voices.filter(
    (v) => v.lang.toLowerCase() === target || v.lang.toLowerCase().startsWith(langPrefix)
  );
  const pool = langVoices.length > 0 ? langVoices : [...voices];

  const explicitMale = pool.find((v) => isMaleHint(v.name) && !isFemaleHint(v.name));
  if (explicitMale) return explicitMale;

  const nonFemale = pool.find((v) => !isFemaleHint(v.name));
  if (nonFemale) return nonFemale;

  return langVoices[0] || voices[0] || null;
}

export const TTS_MODEL_PRIMARY = 'gemini-3.8-flash-lite-tts';
export const TTS_MODEL_FALLBACK = 'gemini-3.8-flash-tts';
export const TTS_MODEL_CHAIN = [TTS_MODEL_PRIMARY, TTS_MODEL_FALLBACK] as const;

export interface ParsedGeminiQuotaError {
  isQuotaExceeded: boolean;
  statusCode: number;
  retryAfterSeconds: number;
  message: string;
}

export function parseGeminiQuotaError(err: unknown): ParsedGeminiQuotaError {
  const errObj = err as { status?: number; code?: number; message?: string } | null;
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof errObj?.message === 'string'
      ? errObj.message
      : String(err ?? '');

  const numericStatus =
    typeof errObj?.status === 'number'
      ? errObj.status
      : typeof errObj?.code === 'number'
      ? errObj.code
      : 0;

  const isQuotaExceeded =
    numericStatus === 429 ||
    /"code"\s*:\s*429/.test(rawMessage) ||
    rawMessage.includes('RESOURCE_EXHAUSTED') ||
    /quota\s+exceeded/i.test(rawMessage);

  let retryAfterSeconds = 900; // Default 15m cooldown if retryDelay omitted
  const secondsMatch = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i.exec(rawMessage);
  if (secondsMatch) {
    const parsed = Math.ceil(Number.parseFloat(secondsMatch[1]));
    if (Number.isFinite(parsed) && parsed > 0) {
      retryAfterSeconds = Math.max(60, Math.min(86_400, parsed));
    }
  } else {
    const hmsMatch = /retry in\s+(?:(\d+)h)?(?:(\d+)m)?(\d+(?:\.\d+)?)s/i.exec(rawMessage);
    if (hmsMatch) {
      const h = Number.parseInt(hmsMatch[1] || '0', 10) || 0;
      const m = Number.parseInt(hmsMatch[2] || '0', 10) || 0;
      const s = Math.ceil(Number.parseFloat(hmsMatch[3] || '0')) || 0;
      const total = h * 3600 + m * 60 + s;
      if (total > 0) {
        retryAfterSeconds = Math.max(60, Math.min(86_400, total));
      }
    }
  }

  return {
    isQuotaExceeded,
    statusCode: isQuotaExceeded ? 429 : numericStatus || 502,
    retryAfterSeconds,
    message: rawMessage,
  };
}

export function pickAvailableTtsModel(
  cooldownUntilByModel: Record<string, number>,
  nowMs: number = Date.now(),
  models: readonly string[] = TTS_MODEL_CHAIN
): string | null {
  for (const model of models) {
    const until = cooldownUntilByModel[model] ?? 0;
    if (until <= nowMs) {
      return model;
    }
  }
  return null;
}

export function buildTtsCacheHash(cacheKey: string): string {
  // Dual 32-bit FNV-1a hash (pure JS, safe across browser + Node)
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < cacheKey.length; i++) {
    const code = cacheKey.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export interface ClientRateBucket {
  count: number;
  resetAtMs: number;
}

export function evaluateTtsFairUseAllowance(
  buckets: Map<string, ClientRateBucket>,
  clientKey: string,
  nowMs: number = Date.now(),
  windowMs: number = 60 * 60 * 1000,
  maxUncachedRequests: number = 25
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const safeKey = clientKey.trim() || 'anonymous';
  const existing = buckets.get(safeKey);
  if (!existing || existing.resetAtMs <= nowMs) {
    buckets.set(safeKey, { count: 1, resetAtMs: nowMs + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, maxUncachedRequests - 1),
      retryAfterSeconds: 0,
    };
  }

  if (existing.count >= maxUncachedRequests) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAtMs - nowMs) / 1000));
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, maxUncachedRequests - existing.count),
    retryAfterSeconds: 0,
  };
}


