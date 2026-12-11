import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQuranTranslationTtsPrompt,
  buildTtsCacheHash,
  DEFAULT_MALE_VOICE,
  evaluateTtsFairUseAllowance,
  MALE_VOICE_OPTIONS,
  normalizeMaleVoiceName,
  parseGeminiQuotaError,
  pickAvailableTtsModel,
  pickMaleSystemSpeechVoice,
  prepareTranslationTtsText,
  TTS_MODEL_CHAIN,
  TTS_MODEL_FALLBACK,
  TTS_MODEL_PRIMARY,
} from './ttsHelpers';

test('normalizeMaleVoiceName strictly enforces dignified male voices and defaults to Charon', () => {
  assert.equal(DEFAULT_MALE_VOICE, 'Charon');
  assert.equal(normalizeMaleVoiceName('Charon'), 'Charon');
  assert.equal(normalizeMaleVoiceName('fenrir'), 'Fenrir');
  assert.equal(normalizeMaleVoiceName('Puck'), 'Puck');
  // Female or unrecognized voice names must fall back to default male voice
  assert.equal(normalizeMaleVoiceName('Kore'), 'Charon');
  assert.equal(normalizeMaleVoiceName('Zephyr'), 'Charon');
  assert.equal(normalizeMaleVoiceName(undefined), 'Charon');
  assert.equal(normalizeMaleVoiceName(''), 'Charon');
  assert.equal(MALE_VOICE_OPTIONS.length, 3);
});

test('prepareTranslationTtsText removes HTML footnotes without altering words', () => {
  const raw = 'সমস্ত প্রশংসা জগতসমূহের প্রতিপালক আল্লাহর জন্য<sup foot_note=10>১</sup>।';
  assert.equal(
    prepareTranslationTtsText(raw),
    'সমস্ত প্রশংসা জগতসমূহের প্রতিপালক আল্লাহর জন্য।'
  );
});

test('buildQuranTranslationTtsPrompt keeps official wording verbatim and applies solemn male stage direction', () => {
  const prompt = buildQuranTranslationTtsPrompt(
    'সমস্ত প্রশংসা জগতসমূহের প্রতিপালক আল্লাহর জন্য',
    'Bengali'
  );
  assert.equal(prompt.text, 'সমস্ত প্রশংসা জগতসমূহের প্রতিপালক আল্লাহর জন্য।');
  assert.ok(prompt.style.toLowerCase().includes('male narrator'));
  assert.ok(prompt.style.toLowerCase().includes('bengali'));
  assert.ok(prompt.style.toLowerCase().includes('shuddh'));
});

test('pickMaleSystemSpeechVoice prioritizes male system voices over female defaults', () => {
  const voices = [
    { name: 'Microsoft Tanishaa Online (Natural) - Bengali', lang: 'bn-BD' },
    { name: 'Google বাংলা', lang: 'bn-BD' },
    { name: 'Microsoft Bashkar Online (Natural) - Bengali', lang: 'bn-IN' },
  ];
  const chosen = pickMaleSystemSpeechVoice(voices, 'bn-BD');
  assert.equal(chosen?.name, 'Microsoft Bashkar Online (Natural) - Bengali');

  const neutralFallback = pickMaleSystemSpeechVoice(
    [
      { name: 'Nabanita Female Voice', lang: 'bn-BD' },
      { name: 'Bengali Standard', lang: 'bn-BD' },
    ],
    'bn-BD'
  );
  assert.equal(neutralFallback?.name, 'Bengali Standard');
});

test('parseGeminiQuotaError detects 429 RESOURCE_EXHAUSTED and retryDelay cleanly', () => {
  const rawErr = new Error(
    '{"error":{"code":429,"message":"You exceeded your current quota... Please retry in 15h58m34.4s.","status":"RESOURCE_EXHAUSTED","details":[{"retryDelay":"57514s"}]}}'
  );
  const parsed = parseGeminiQuotaError(rawErr);
  assert.equal(parsed.isQuotaExceeded, true);
  assert.equal(parsed.statusCode, 429);
  assert.equal(parsed.retryAfterSeconds, 57514);

  const nonQuota = parseGeminiQuotaError(new Error('Network reset'));
  assert.equal(nonQuota.isQuotaExceeded, false);
  assert.equal(nonQuota.statusCode, 502);
});

test('pickAvailableTtsModel skips cooled-down primary model and returns null when all exhausted', () => {
  const now = 1_000_000;
  assert.equal(pickAvailableTtsModel({}, now), TTS_MODEL_PRIMARY);
  assert.equal(
    pickAvailableTtsModel({ [TTS_MODEL_PRIMARY]: now + 60_000 }, now),
    TTS_MODEL_FALLBACK
  );
  assert.equal(
    pickAvailableTtsModel(
      {
        [TTS_MODEL_PRIMARY]: now + 60_000,
        [TTS_MODEL_FALLBACK]: now + 60_000,
      },
      now
    ),
    null
  );
  assert.equal(TTS_MODEL_CHAIN.length, 2);
});

test('buildTtsCacheHash and evaluateTtsFairUseAllowance protect shared quota', () => {
  const h1 = buildTtsCacheHash('Charon::bengali::بِسْمِ');
  const h2 = buildTtsCacheHash('Charon::bengali::بِسْمِ');
  const h3 = buildTtsCacheHash('Fenrir::bengali::بِسْمِ');
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);

  const buckets = new Map();
  const start = 10_000;
  assert.deepEqual(evaluateTtsFairUseAllowance(buckets, '1.2.3.4', start, 60_000, 2), {
    allowed: true,
    remaining: 1,
    retryAfterSeconds: 0,
  });
  assert.deepEqual(evaluateTtsFairUseAllowance(buckets, '1.2.3.4', start + 1000, 60_000, 2), {
    allowed: true,
    remaining: 0,
    retryAfterSeconds: 0,
  });
  const blocked = evaluateTtsFairUseAllowance(buckets, '1.2.3.4', start + 2000, 60_000, 2);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSeconds, 58);

  // Window reset allows requests again
  const reset = evaluateTtsFairUseAllowance(buckets, '1.2.3.4', start + 61_000, 60_000, 2);
  assert.equal(reset.allowed, true);
  assert.equal(reset.remaining, 1);
});

