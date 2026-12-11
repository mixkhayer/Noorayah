import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateQiratRankingScore,
  formatSecondsTimestamp,
  getAyahBoundaryStatus,
  getCurrentQiratAyahIndex,
  QIRAT_MAX_FILE_BYTES,
  validateQiratAyahRange,
  validateQiratMediaFile,
} from './qiratHelpers';

test('validateQiratAyahRange strictly enforces 5 to 10 consecutive ayahs', () => {
  // Valid boundary cases: 5 ayahs and 10 ayahs
  assert.deepEqual(validateQiratAyahRange(1, 5, 114), { valid: true, count: 5, errorCode: null });
  assert.deepEqual(validateQiratAyahRange(1, 10, 10), { valid: true, count: 10, errorCode: null });
  assert.deepEqual(validateQiratAyahRange(1, 7, 7), { valid: true, count: 7, errorCode: null });

  // Too few ayahs (< 5)
  assert.deepEqual(validateQiratAyahRange(1, 4, 7), {
    valid: false,
    count: 4,
    errorCode: 'TOO_FEW_AYAHS',
  });
  assert.deepEqual(validateQiratAyahRange(1, 1, 7), {
    valid: false,
    count: 1,
    errorCode: 'TOO_FEW_AYAHS',
  });

  // Too many ayahs (> 10)
  assert.deepEqual(validateQiratAyahRange(1, 11, 286), {
    valid: false,
    count: 11,
    errorCode: 'TOO_MANY_AYAHS',
  });

  // Out of surah bounds
  assert.deepEqual(validateQiratAyahRange(3, 8, 7), {
    valid: false,
    count: 0,
    errorCode: 'OUT_OF_SURAH_BOUNDS',
  });

  // End before start
  assert.deepEqual(validateQiratAyahRange(10, 5, 20), {
    valid: false,
    count: 0,
    errorCode: 'START_AFTER_END',
  });
});

test('calculateQiratRankingScore computes 40% Correctness + 25% Voice + 20% Completion + 15% Likes/Shares', () => {
  const perfect = calculateQiratRankingScore({
    correctnessRatingSum: 50,
    correctnessRatingCount: 10, // avg 5.0 -> 40
    voiceRatingSum: 50,
    voiceRatingCount: 10, // avg 5.0 -> 25
    viewsCount: 100,
    completionsCount: 100, // 100% -> 20
    likesCount: 80,
    sharesCount: 10, // 80 + 20 = 100 / 100 -> 15
  });
  assert.equal(perfect, 100);

  // Correctness weighs more than voice (40% vs 25%)
  const highCorrectness = calculateQiratRankingScore({
    correctnessRatingSum: 5,
    correctnessRatingCount: 1, // 5.0 -> 40
    voiceRatingSum: 2,
    voiceRatingCount: 1, // 2.0 -> 10
    viewsCount: 10,
    completionsCount: 0,
    likesCount: 0,
    sharesCount: 0,
  });
  const highVoice = calculateQiratRankingScore({
    correctnessRatingSum: 2,
    correctnessRatingCount: 1, // 2.0 -> 16
    voiceRatingSum: 5,
    voiceRatingCount: 1, // 5.0 -> 25
    viewsCount: 10,
    completionsCount: 0,
    likesCount: 0,
    sharesCount: 0,
  });
  assert.equal(highCorrectness, 50);
  assert.equal(highVoice, 41);
  assert.ok(highCorrectness > highVoice);
});

test('getCurrentQiratAyahIndex and getAyahBoundaryStatus detect mid-ayah state cleanly', () => {
  // 5 ayahs in 50 seconds -> 10s per ayah
  assert.equal(getCurrentQiratAyahIndex(0, 50, 1, 5), 0);
  assert.equal(getCurrentQiratAyahIndex(15, 50, 1, 5), 1);
  assert.equal(getCurrentQiratAyahIndex(49.5, 50, 1, 5), 4);

  const mid = getAyahBoundaryStatus(14, 50, 1, 5);
  assert.equal(mid.isMidAyah, true);
  assert.equal(mid.currentAyahNumber, 2);
  assert.equal(mid.remainingSec, 6);

  const boundaryStart = getAyahBoundaryStatus(0.1, 50, 1, 5);
  assert.equal(boundaryStart.isMidAyah, false);
});

test('validateQiratMediaFile enforces 25 MB cap and media mime types', () => {
  assert.deepEqual(validateQiratMediaFile({ size: 5 * 1024 * 1024, type: 'video/mp4' }), {
    valid: true,
    mediaType: 'video',
    reason: null,
  });
  assert.deepEqual(validateQiratMediaFile({ size: 2 * 1024 * 1024, type: 'audio/webm' }), {
    valid: true,
    mediaType: 'audio',
    reason: null,
  });
  assert.deepEqual(validateQiratMediaFile({ size: QIRAT_MAX_FILE_BYTES + 1, type: 'video/mp4' }), {
    valid: false,
    mediaType: null,
    reason: 'FILE_TOO_LARGE',
  });
  assert.deepEqual(validateQiratMediaFile({ size: 1024, type: 'image/png' }), {
    valid: false,
    mediaType: null,
    reason: 'UNSUPPORTED_TYPE',
  });
});

test('formatSecondsTimestamp formats mm:ss cleanly', () => {
  assert.equal(formatSecondsTimestamp(0), '00:00');
  assert.equal(formatSecondsTimestamp(75), '01:15');
});
