import type { QiratBackdropTheme, QiratVideo } from '../types/quran';

export const QIRAT_MIN_AYAHS = 5;
export const QIRAT_MAX_AYAHS = 10;
export const QIRAT_MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB streaming-friendly limit
export const QIRAT_MAX_DURATION_SEC = 900;
export const QIRAT_MIN_DURATION_SEC = 5;
export const BOOTSTRAP_ADMIN_EMAIL = 'amarborodon@gmail.com';

export interface AyahRangeValidationResult {
  valid: boolean;
  count: number;
  errorCode:
    | null
    | 'INVALID_INTEGERS'
    | 'START_AFTER_END'
    | 'OUT_OF_SURAH_BOUNDS'
    | 'TOO_FEW_AYAHS'
    | 'TOO_MANY_AYAHS';
}

/**
 * Validates that a Qirat upload strictly covers between 5 and 10 consecutive ayahs
 * within the chosen Surah's verse count.
 */
export function validateQiratAyahRange(
  startAyah: number,
  endAyah: number,
  surahVersesCount: number
): AyahRangeValidationResult {
  if (!Number.isInteger(startAyah) || !Number.isInteger(endAyah) || !Number.isInteger(surahVersesCount)) {
    return { valid: false, count: 0, errorCode: 'INVALID_INTEGERS' };
  }
  if (startAyah < 1 || endAyah < 1 || startAyah > surahVersesCount || endAyah > surahVersesCount) {
    return { valid: false, count: 0, errorCode: 'OUT_OF_SURAH_BOUNDS' };
  }
  if (endAyah < startAyah) {
    return { valid: false, count: 0, errorCode: 'START_AFTER_END' };
  }
  const count = endAyah - startAyah + 1;
  if (count < QIRAT_MIN_AYAHS) {
    return { valid: false, count, errorCode: 'TOO_FEW_AYAHS' };
  }
  if (count > QIRAT_MAX_AYAHS) {
    return { valid: false, count, errorCode: 'TOO_MANY_AYAHS' };
  }
  return { valid: true, count, errorCode: null };
}

/**
 * Computes ranking score on a 0..100 scale using the exact formula:
 * Correctness rating 40% + Voice rating 25% + Completion rate 20% + Likes/shares 15%.
 */
export function calculateQiratRankingScore(
  video: Pick<
    QiratVideo,
    | 'correctnessRatingSum'
    | 'correctnessRatingCount'
    | 'voiceRatingSum'
    | 'voiceRatingCount'
    | 'viewsCount'
    | 'completionsCount'
    | 'likesCount'
    | 'sharesCount'
  >
): number {
  const avgCorrectness =
    video.correctnessRatingCount > 0
      ? Math.min(5, Math.max(0, video.correctnessRatingSum / video.correctnessRatingCount))
      : 0;
  const avgVoice =
    video.voiceRatingCount > 0
      ? Math.min(5, Math.max(0, video.voiceRatingSum / video.voiceRatingCount))
      : 0;

  const correctnessNorm = avgCorrectness / 5; // 0..1
  const voiceNorm = avgVoice / 5; // 0..1

  const safeViews = Math.max(0, video.viewsCount);
  const completionRate =
    safeViews > 0 ? Math.min(1, Math.max(0, video.completionsCount / safeViews)) : 0;

  // Normalize engagement (likes + 2*shares) smoothly using a saturation curve over views/baseline
  const engagementNumerator = Math.max(0, video.likesCount + video.sharesCount * 2);
  const engagementDenominator = Math.max(10, safeViews);
  const engagementNorm = Math.min(1, engagementNumerator / engagementDenominator);

  const score =
    correctnessNorm * 40 +
    voiceNorm * 25 +
    completionRate * 20 +
    engagementNorm * 15;

  return Math.round(score * 10) / 10;
}

export function getAverageRating(sum: number, count: number): number {
  if (!count || count <= 0) return 0;
  return Math.round((sum / count) * 10) / 10;
}

export function getCompletionPercentage(viewsCount: number, completionsCount: number): number {
  if (!viewsCount || viewsCount <= 0) return 0;
  return Math.min(100, Math.round((completionsCount / viewsCount) * 100));
}

/**
 * Estimates which ayah within [startAyah, endAyah] corresponds to currentTimeSec
 * inside a single continuous video/audio stream.
 */
export function getCurrentQiratAyahIndex(
  currentTimeSec: number,
  durationSec: number,
  startAyah: number,
  endAyah: number
): number {
  const totalAyahs = Math.max(1, endAyah - startAyah + 1);
  if (!durationSec || durationSec <= 0 || currentTimeSec <= 0) return 0;
  const ratio = Math.min(0.9999, Math.max(0, currentTimeSec / durationSec));
  return Math.min(totalAyahs - 1, Math.floor(ratio * totalAyahs));
}

/**
 * Returns remaining seconds until the current ayah boundary is reached, and whether
 * playback is currently mid-ayah (meaning a swipe should finish the ayah or confirm skip).
 */
export function getAyahBoundaryStatus(
  currentTimeSec: number,
  durationSec: number,
  startAyah: number,
  endAyah: number,
  currentAyahLocalIndex?: number,
  ayahTrackTimeLeftSec?: number
): { isMidAyah: boolean; currentAyahNumber: number; remainingSec: number } {
  const totalAyahs = Math.max(1, endAyah - startAyah + 1);
  if (typeof ayahTrackTimeLeftSec === 'number' && typeof currentAyahLocalIndex === 'number') {
    const remaining = Math.max(0, Math.round(ayahTrackTimeLeftSec * 10) / 10);
    return {
      isMidAyah: remaining > 0.6,
      currentAyahNumber: Math.min(endAyah, startAyah + Math.max(0, currentAyahLocalIndex)),
      remainingSec: remaining,
    };
  }

  if (!durationSec || durationSec <= 0 || currentTimeSec <= 0.4) {
    return { isMidAyah: false, currentAyahNumber: startAyah, remainingSec: 0 };
  }

  const perAyahSec = durationSec / totalAyahs;
  const idx = getCurrentQiratAyahIndex(currentTimeSec, durationSec, startAyah, endAyah);
  const ayahEndSec = (idx + 1) * perAyahSec;
  const remaining = Math.max(0, Math.round((ayahEndSec - currentTimeSec) * 10) / 10);
  const elapsedInAyah = currentTimeSec - idx * perAyahSec;

  return {
    isMidAyah: elapsedInAyah > 0.6 && remaining > 0.6,
    currentAyahNumber: startAyah + idx,
    remainingSec: remaining,
  };
}

export function formatSecondsTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function validateQiratMediaFile(file: { size: number; type: string }): {
  valid: boolean;
  mediaType: 'video' | 'audio' | null;
  reason: null | 'FILE_TOO_LARGE' | 'UNSUPPORTED_TYPE';
} {
  if (file.size <= 0 || file.size > QIRAT_MAX_FILE_BYTES) {
    return { valid: false, mediaType: null, reason: 'FILE_TOO_LARGE' };
  }
  const mime = file.type.toLowerCase();
  if (mime.startsWith('video/')) {
    return { valid: true, mediaType: 'video', reason: null };
  }
  if (mime.startsWith('audio/')) {
    return { valid: true, mediaType: 'audio', reason: null };
  }
  return { valid: false, mediaType: null, reason: 'UNSUPPORTED_TYPE' };
}

export function getBackdropStyleClasses(theme: QiratBackdropTheme): string {
  switch (theme) {
    case 'nature_forest':
      return 'bg-gradient-to-br from-[#0b2b24] via-[#123d33] to-[#081c17] text-white';
    case 'plain_parchment':
      return 'bg-gradient-to-br from-[#f3ebd9] via-[#eae0c9] to-[#dfd2b5] text-[#221a11]';
    case 'night_slate':
      return 'bg-gradient-to-br from-[#090d14] via-[#121923] to-[#0c1219] text-slate-100';
    case 'ayah_focus':
      return 'bg-gradient-to-b from-[#132620] via-[#0e1b17] to-[#091210] text-emerald-50';
    case 'camera':
    default:
      return 'bg-zinc-950 text-white';
  }
}

export function isBootstrapAdminEmail(email?: string | null, emailVerified?: boolean | null): boolean {
  return Boolean(emailVerified && email && email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL);
}

/**
 * Curated official Quran.com v4 archive recitations covering 5 to 10 ayahs so the feed
 * works immediately out of the box alongside live community Firestore uploads.
 * Never invents Arabic text — verses & translations are fetched dynamically from api.quran.com v4.
 */
export const QIRAT_SHOWCASE_CLIPS: QiratVideo[] = [
  {
    id: 'showcase_fatihah_1_7',
    ownerId: 'showcase_mishary',
    qariName: 'Mishary Rashid Alafasy',
    surahId: 1,
    surahName: 'Al-Fatihah',
    startAyah: 1,
    endAyah: 7,
    mediaType: 'audio',
    mediaUrl: 'https://verses.quran.com/Alafasy/mp3/001001.mp3',
    backdropTheme: 'nature_forest',
    durationSec: 46,
    status: 'active',
    voiceRatingSum: 49,
    voiceRatingCount: 10,
    correctnessRatingSum: 50,
    correctnessRatingCount: 10,
    viewsCount: 120,
    completionsCount: 108,
    likesCount: 84,
    sharesCount: 19,
    mistakesCount: 0,
    createdAt: '2026-12-01T08:00:00Z',
    updatedAt: '2026-12-01T08:00:00Z',
    isShowcase: true,
    qariVerified: true,
    showcaseAudioUrls: [
      'https://verses.quran.com/Alafasy/mp3/001001.mp3',
      'https://verses.quran.com/Alafasy/mp3/001002.mp3',
      'https://verses.quran.com/Alafasy/mp3/001003.mp3',
      'https://verses.quran.com/Alafasy/mp3/001004.mp3',
      'https://verses.quran.com/Alafasy/mp3/001005.mp3',
      'https://verses.quran.com/Alafasy/mp3/001006.mp3',
      'https://verses.quran.com/Alafasy/mp3/001007.mp3',
    ],
  },
  {
    id: 'showcase_mulk_1_5',
    ownerId: 'showcase_husary',
    qariName: 'Mahmoud Khalil Al-Husary',
    surahId: 67,
    surahName: 'Al-Mulk',
    startAyah: 1,
    endAyah: 5,
    mediaType: 'audio',
    mediaUrl: 'https://verses.quran.com/Husary/mp3/067001.mp3',
    backdropTheme: 'ayah_focus',
    durationSec: 72,
    status: 'active',
    voiceRatingSum: 48,
    voiceRatingCount: 10,
    correctnessRatingSum: 50,
    correctnessRatingCount: 10,
    viewsCount: 95,
    completionsCount: 81,
    likesCount: 64,
    sharesCount: 14,
    mistakesCount: 0,
    createdAt: '2026-12-02T08:00:00Z',
    updatedAt: '2026-12-02T08:00:00Z',
    isShowcase: true,
    qariVerified: true,
    showcaseAudioUrls: [
      'https://verses.quran.com/Husary/mp3/067001.mp3',
      'https://verses.quran.com/Husary/mp3/067002.mp3',
      'https://verses.quran.com/Husary/mp3/067003.mp3',
      'https://verses.quran.com/Husary/mp3/067004.mp3',
      'https://verses.quran.com/Husary/mp3/067005.mp3',
    ],
  },
  {
    id: 'showcase_rahman_1_10',
    ownerId: 'showcase_minshawi',
    qariName: 'Mohamed Siddiq El-Minshawi',
    surahId: 55,
    surahName: 'Ar-Rahman',
    startAyah: 1,
    endAyah: 10,
    mediaType: 'audio',
    mediaUrl: 'https://verses.quran.com/Minshawi/Murattal/mp3/055001.mp3',
    backdropTheme: 'plain_parchment',
    durationSec: 65,
    status: 'active',
    voiceRatingSum: 50,
    voiceRatingCount: 10,
    correctnessRatingSum: 49,
    correctnessRatingCount: 10,
    viewsCount: 140,
    completionsCount: 112,
    likesCount: 91,
    sharesCount: 22,
    mistakesCount: 0,
    createdAt: '2026-12-03T08:00:00Z',
    updatedAt: '2026-12-03T08:00:00Z',
    isShowcase: true,
    qariVerified: true,
    showcaseAudioUrls: [
      'https://verses.quran.com/Minshawi/Murattal/mp3/055001.mp3',
      'https://verses.quran.com/Minshawi/Murattal/mp3/055002.mp3',
      'https://verses.quran.com/Minshawi/Murattal/mp3/055003.mp3',
      'https://verses.quran.com/Minshawi/Murattal/mp3/055004.mp3',
      'https://verses.quran.com/Minshawi/Murattal/mp3/055005.mp3',
      'https://verses.quran.com/Minshawi/Murattal/mp3/055006.mp3',
      'https://verses.quran.com/Minshawi/Murattal/mp3/055007.mp3',
      'https://verses.quran.com/Minshawi/Murattal/mp3/055008.mp3',
      'https://verses.quran.com/Minshawi/Murattal/mp3/055009.mp3',
      'https://verses.quran.com/Minshawi/Murattal/mp3/055010.mp3',
    ],
  },
  {
    id: 'showcase_kahf_1_10',
    ownerId: 'showcase_abdulbasit',
    qariName: 'Abdul Basit Abdul Samad',
    surahId: 18,
    surahName: 'Al-Kahf',
    startAyah: 1,
    endAyah: 10,
    mediaType: 'audio',
    mediaUrl: 'https://verses.quran.com/AbdulBaset/Murattal/mp3/018001.mp3',
    backdropTheme: 'night_slate',
    durationSec: 118,
    status: 'active',
    voiceRatingSum: 49,
    voiceRatingCount: 10,
    correctnessRatingSum: 50,
    correctnessRatingCount: 10,
    viewsCount: 110,
    completionsCount: 88,
    likesCount: 77,
    sharesCount: 16,
    mistakesCount: 0,
    createdAt: '2026-12-04T08:00:00Z',
    updatedAt: '2026-12-04T08:00:00Z',
    isShowcase: true,
    qariVerified: true,
    showcaseAudioUrls: [
      'https://verses.quran.com/AbdulBaset/Murattal/mp3/018001.mp3',
      'https://verses.quran.com/AbdulBaset/Murattal/mp3/018002.mp3',
      'https://verses.quran.com/AbdulBaset/Murattal/mp3/018003.mp3',
      'https://verses.quran.com/AbdulBaset/Murattal/mp3/018004.mp3',
      'https://verses.quran.com/AbdulBaset/Murattal/mp3/018005.mp3',
      'https://verses.quran.com/AbdulBaset/Murattal/mp3/018006.mp3',
      'https://verses.quran.com/AbdulBaset/Murattal/mp3/018007.mp3',
      'https://verses.quran.com/AbdulBaset/Murattal/mp3/018008.mp3',
      'https://verses.quran.com/AbdulBaset/Murattal/mp3/018009.mp3',
      'https://verses.quran.com/AbdulBaset/Murattal/mp3/018010.mp3',
    ],
  },
];
