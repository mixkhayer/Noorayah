import type {
  AudioQueueItem,
  AyahNoteItem,
  BookmarkItem,
  GuestWorkspace,
  HadithGradeItem,
  HighlightItem,
  ReadLaterItem,
  ReliabilityFilterMode,
  ReliabilityLevel,
  RoutineLogItem,
  RoutinePlanType,
  RoutineState,
} from '../types/quran';

export function padSurahAyah(surahId: number, ayahNumber: number): string {
  const s = String(Math.max(1, Math.min(114, Math.floor(surahId)))).padStart(3, '0');
  const a = String(Math.max(1, Math.min(286, Math.floor(ayahNumber)))).padStart(3, '0');
  return `${s}${a}`;
}

export function parseVerseKey(verseKey: string): { surahId: number; ayahNumber: number } {
  const parts = verseKey.split(':');
  const surahId = Number.parseInt(parts[0] || '1', 10) || 1;
  const ayahNumber = Number.parseInt(parts[1] || '1', 10) || 1;
  return { surahId, ayahNumber };
}

/**
 * Returns a human-recorded translation audio URL from EveryAyah when available.
 * Never uses AI text-to-speech.
 * Currently supported human-recorded verse-by-verse translations:
 * - English (Saheeh International read by Ibrahim Walk)
 * - Urdu (Shamshad Ali Khan)
 */
export function getHumanTranslationAudioUrl(
  languageName: string,
  surahId: number,
  ayahNumber: number
): { url: string; narrator: string } | null {
  const code = padSurahAyah(surahId, ayahNumber);
  const normalized = languageName.trim().toLowerCase();
  if (normalized === 'english') {
    return {
      url: `https://everyayah.com/data/English/Sahih_Intnl_Ibrahim_Walk_192kbps/${code}.mp3`,
      narrator: 'Ibrahim Walk (Saheeh International)',
    };
  }
  if (normalized === 'urdu') {
    return {
      url: `https://everyayah.com/data/translations/urdu_shamshad_ali_khan_46kbps/${code}.mp3`,
      narrator: 'Shamshad Ali Khan',
    };
  }
  return null;
}

const SPEECH_BCP47_MAP: Record<string, string> = {
  bengali: 'bn-BD',
  bangla: 'bn-BD',
  english: 'en-US',
  urdu: 'ur-PK',
  hindi: 'hi-IN',
  indonesian: 'id-ID',
  malay: 'ms-MY',
  turkish: 'tr-TR',
  french: 'fr-FR',
  spanish: 'es-ES',
  german: 'de-DE',
  russian: 'ru-RU',
  persian: 'fa-IR',
  arabic: 'ar-SA',
  bosnian: 'bs-BA',
  albanian: 'sq-AL',
  italian: 'it-IT',
  portuguese: 'pt-PT',
  japanese: 'ja-JP',
  korean: 'ko-KR',
  chinese: 'zh-CN',
};

export function getSpeechBcp47ForLanguage(languageName: string): string {
  const normalized = languageName.trim().toLowerCase();
  return SPEECH_BCP47_MAP[normalized] || 'en-US';
}

export function resolveQuranAudioUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) {
    return rawUrl;
  }
  const trimmed = rawUrl.replace(/^\/+/, '');
  return `https://verses.quran.com/${trimmed}`;
}

const LOW_BITRATE_EVERYAYAH_FOLDERS: Record<number, string> = {
  1: 'Abdul_Basit_Mujawwad_64kbps',
  2: 'Abdul_Basit_Murattal_64kbps',
  3: 'Abdurrahmaan_As-Sudais_64kbps',
  4: 'Abu_Bakr_Ash-Shaatree_64kbps',
  5: 'Hani_Rifai_64kbps',
  6: 'Husary_64kbps',
  7: 'Alafasy_64kbps',
  9: 'Minshawy_Murattal_128kbps',
  10: 'Saood_ash-Shuraym_64kbps',
};

export function getLowBitrateAudioUrl(
  surahId: number,
  ayahNumber: number,
  reciterId: number = 7
): string {
  const code = padSurahAyah(surahId, ayahNumber);
  const folder = LOW_BITRATE_EVERYAYAH_FOLDERS[reciterId] || 'Alafasy_64kbps';
  return `https://everyayah.com/data/${folder}/${code}.mp3`;
}

export function resolveAudioStreamUrl(
  rawUrl: string,
  surahId: number,
  ayahNumber: number,
  dataSaverMode: boolean,
  reciterId: number = 7
): string {
  if (dataSaverMode) {
    return getLowBitrateAudioUrl(surahId, ayahNumber, reciterId);
  }
  return resolveQuranAudioUrl(rawUrl);
}

export function stripHtmlTags(input: string): string {
  if (!input) return '';
  return input
    .replace(/<sup[^>]*>[\s\S]*?<\/sup>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|h[1-6]|div|li|blockquote|tr)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function getRoutineTotalUnits(planType: RoutinePlanType, targetPerDay: number, totalDays: number): number {
  switch (planType) {
    case 'khatam_30':
      return 30; // 30 Juz
    case 'ramadan':
      return 30; // 30 Juz in 29/30 days
    case 'custom_pages':
      return 604; // Standard Madani Mushaf pages
    case 'custom_ayahs':
      return Math.max(targetPerDay * Math.max(1, totalDays), 6236);
    default:
      return 30;
  }
}

export function calculateKhatamPercentage(routine: RoutineState): number {
  const total = getRoutineTotalUnits(routine.planType, routine.targetPerDay, routine.totalDays);
  if (total <= 0) return 0;
  const pct = (routine.completedUnitsTotal / total) * 100;
  return Math.min(100, Math.max(0, Math.round(pct * 10) / 10));
}

export function getTodayDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDayDifference(fromDateKey: string, toDateKey: string): number {
  const [fy, fm, fd] = fromDateKey.split('-').map(Number);
  const [ty, tm, td] = toDateKey.split('-').map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return 0;
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / (1000 * 60 * 60 * 24));
}

export function getGentleRoutineStatus(
  routine: RoutineState,
  todayKey: string = getTodayDateKey()
): 'completed_today' | 'welcome_back' | 'ready_today' {
  if (!routine.lastCompletedDate) {
    return 'ready_today';
  }
  const diff = getDayDifference(routine.lastCompletedDate, todayKey);
  if (diff <= 0) return 'completed_today';
  if (diff >= 2) return 'welcome_back';
  return 'ready_today';
}

export function applyRoutineCompletion(
  routine: RoutineState,
  units: number,
  todayKey: string = getTodayDateKey()
): RoutineState {
  const safeUnits = Math.max(1, Math.floor(units));
  const diff = routine.lastCompletedDate
    ? getDayDifference(routine.lastCompletedDate, todayKey)
    : null;
  const nextStreak =
    diff === null ? 1 : diff === 0 ? Math.max(1, routine.currentStreak) : diff === 1 ? routine.currentStreak + 1 : 1;

  return {
    ...routine,
    completedUnitsTotal: routine.completedUnitsTotal + safeUnits,
    lastCompletedDate: todayKey,
    currentStreak: nextStreak,
  };
}

export interface StreakCalendarDay {
  dateKey: string;
  dayNumber: number;
  weekdayShort: string;
  monthShort: string;
  unitsCompleted: number;
  completed: boolean;
  isToday: boolean;
  intensity: 0 | 1 | 2 | 3;
}

export interface Streak30DaySummary {
  activeDaysCount: number;
  totalUnits: number;
  bestRunIn30Days: number;
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export function buildLast30DaysActivity(
  routineLogs: RoutineLogItem[],
  todayKey: string = getTodayDateKey(),
  targetPerDay: number = 1
): StreakCalendarDay[] {
  const [ty, tm, td] = todayKey.split('-').map(Number);
  const baseDate = ty && tm && td ? new Date(Date.UTC(ty, tm - 1, td)) : new Date();
  const safeTarget = Math.max(1, targetPerDay);

  const unitsByDate: Record<string, number> = {};
  for (const log of routineLogs) {
    if (!log?.dateKey) continue;
    unitsByDate[log.dateKey] = Math.max(unitsByDate[log.dateKey] || 0, Number(log.unitsCompleted) || 0);
  }

  const days: StreakCalendarDay[] = [];
  for (let offset = 29; offset >= 0; offset--) {
    const dt = new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth(), baseDate.getUTCDate() - offset));
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth() + 1;
    const d = dt.getUTCDate();
    const dateKey = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const unitsCompleted = unitsByDate[dateKey] || 0;
    const completed = unitsCompleted > 0;
    let intensity: 0 | 1 | 2 | 3 = 0;
    if (unitsCompleted >= safeTarget * 2) intensity = 3;
    else if (unitsCompleted >= safeTarget) intensity = 2;
    else if (unitsCompleted > 0) intensity = 1;

    days.push({
      dateKey,
      dayNumber: d,
      weekdayShort: WEEKDAY_SHORT[dt.getUTCDay()] || 'Day',
      monthShort: MONTH_SHORT[m - 1] || 'Mon',
      unitsCompleted,
      completed,
      isToday: dateKey === todayKey,
      intensity,
    });
  }
  return days;
}

export function summarize30DayStreak(days: StreakCalendarDay[]): Streak30DaySummary {
  let activeDaysCount = 0;
  let totalUnits = 0;
  let bestRunIn30Days = 0;
  let currentRun = 0;
  for (const day of days) {
    if (day.completed) {
      activeDaysCount += 1;
      totalUnits += day.unitsCompleted;
      currentRun += 1;
      if (currentRun > bestRunIn30Days) bestRunIn30Days = currentRun;
    } else {
      currentRun = 0;
    }
  }
  return { activeDaysCount, totalUnits, bestRunIn30Days };
}

export function addAudioQueueItem(
  queue: AudioQueueItem[],
  surahId: number,
  reciterId: number,
  customId?: string
): AudioQueueItem[] {
  const safeSurah = Math.max(1, Math.min(114, Math.floor(surahId)));
  const safeReciter = Math.max(1, Math.floor(reciterId));
  const id = customId || `q_${safeSurah}_${safeReciter}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  return [...queue, { id, surahId: safeSurah, reciterId: safeReciter }];
}

export function removeAudioQueueItem(queue: AudioQueueItem[], itemId: string): AudioQueueItem[] {
  return queue.filter((item) => item.id !== itemId);
}

export function moveAudioQueueItem(
  queue: AudioQueueItem[],
  itemId: string,
  direction: 'up' | 'down'
): AudioQueueItem[] {
  const idx = queue.findIndex((item) => item.id === itemId);
  if (idx === -1) return queue;
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= queue.length) return queue;
  const copy = [...queue];
  const temp = copy[idx];
  copy[idx] = copy[swapIdx];
  copy[swapIdx] = temp;
  return copy;
}

export function popNextAudioQueueItem(
  queue: AudioQueueItem[]
): { next: AudioQueueItem | null; rest: AudioQueueItem[] } {
  if (queue.length === 0) return { next: null, rest: [] };
  const [next, ...rest] = queue;
  return { next, rest };
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function mergeGuestAndCloudWorkspaces(
  guest: GuestWorkspace,
  cloud: Partial<GuestWorkspace> | null
): GuestWorkspace {
  if (!cloud) return guest;

  const pickNewer = <T extends { updatedAt?: string }>(a: T, b?: T): T => {
    if (!b) return a;
    const tA = a.updatedAt ? Date.parse(a.updatedAt) : 0;
    const tB = b.updatedAt ? Date.parse(b.updatedAt) : 0;
    return tB >= tA ? b : a;
  };

  const mergeByVerseKey = <T extends { verseKey: string; updatedAt?: string; createdAt?: string }>(
    listA: T[],
    listB: T[] = []
  ): T[] => {
    const map: Record<string, T> = {};
    for (const item of [...listA, ...listB]) {
      const existing = map[item.verseKey];
      if (!existing) {
        map[item.verseKey] = item;
      } else {
        const tEx = Date.parse(existing.updatedAt || existing.createdAt || '0');
        const tNew = Date.parse(item.updatedAt || item.createdAt || '0');
        if (tNew >= tEx) map[item.verseKey] = item;
      }
    }
    return Object.values(map);
  };

  const mergeLogs = (a: RoutineLogItem[], b: RoutineLogItem[] = []): RoutineLogItem[] => {
    const map: Record<string, RoutineLogItem> = {};
    for (const log of [...a, ...b]) {
      const existing = map[log.dateKey];
      if (!existing || log.unitsCompleted > existing.unitsCompleted) {
        map[log.dateKey] = log;
      }
    }
    return Object.values(map);
  };

  const mergedLogs = mergeLogs(guest.routineLogs, cloud.routineLogs);
  const cloudUnits = cloud.routine?.completedUnitsTotal ?? 0;
  const guestUnits = guest.routine.completedUnitsTotal;

  return {
    uiLanguage: cloud.uiLanguage ?? guest.uiLanguage,
    theme: cloud.theme ?? guest.theme,
    onboardingCompleted: Boolean(cloud.onboardingCompleted || guest.onboardingCompleted),
    guestBannerDismissed: Boolean(cloud.guestBannerDismissed || guest.guestBannerDismissed),
    analyticsOptIn: cloud.analyticsOptIn ?? guest.analyticsOptIn,
    cloudSyncEnabled:
      typeof cloud.cloudSyncEnabled === 'boolean'
        ? cloud.cloudSyncEnabled
        : Boolean(guest.cloudSyncEnabled),
    settings: { ...guest.settings, ...(cloud.settings ?? {}) },
    lastRead: pickNewer(guest.lastRead, cloud.lastRead),
    lastListened: pickNewer(guest.lastListened, cloud.lastListened),
    routine: {
      ...(cloud.routine ?? guest.routine),
      completedUnitsTotal: Math.max(cloudUnits, guestUnits),
    },
    bookmarks: mergeByVerseKey<BookmarkItem>(guest.bookmarks, cloud.bookmarks),
    highlights: mergeByVerseKey<HighlightItem>(guest.highlights, cloud.highlights),
    notes: mergeByVerseKey<AyahNoteItem>(guest.notes, cloud.notes),
    readLater: mergeByVerseKey<ReadLaterItem>(guest.readLater || [], cloud.readLater || []),
    routineLogs: mergedLogs,
    errorReports: [...(guest.errorReports || []), ...(cloud.errorReports ?? [])].slice(0, 50),
  };
}

export interface OtpGuardState {
  attempts: number;
  lastSentAtMs: number;
  lockedUntilMs: number;
}

export const OTP_COOLDOWN_MS = 60_000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_LOCKOUT_MS = 5 * 60_000;
export const OTP_EXPIRY_MS = 5 * 60_000;

export function getOtpResendRemainingSec(state: OtpGuardState, nowMs: number = Date.now()): number {
  const diff = state.lastSentAtMs + OTP_COOLDOWN_MS - nowMs;
  return diff > 0 ? Math.ceil(diff / 1000) : 0;
}

export function isOtpLocked(state: OtpGuardState, nowMs: number = Date.now()): boolean {
  return state.lockedUntilMs > nowMs;
}

export function recordOtpFailedAttempt(state: OtpGuardState, nowMs: number = Date.now()): OtpGuardState {
  const attempts = state.attempts + 1;
  return {
    ...state,
    attempts,
    lockedUntilMs: attempts >= OTP_MAX_ATTEMPTS ? nowMs + OTP_LOCKOUT_MS : state.lockedUntilMs,
  };
}

export const DRIVE_SYNC_FILE_NAME = 'noorayah-cloud-backup.json';

export function maskContactLabel(value?: string | null): string {
  const raw = (value || '').trim();
  if (!raw) return 'Account';
  const atIdx = raw.indexOf('@');
  if (atIdx > 0) {
    const local = raw.slice(0, atIdx);
    const domain = raw.slice(atIdx + 1);
    const prefix = local.slice(0, Math.min(2, local.length));
    return `${prefix}***@${domain}`;
  }
  if (raw.length >= 6) {
    return `${raw.slice(0, 2)}••••${raw.slice(-3)}`;
  }
  return 'Signed-in account';
}

export function pruneLocalStorageCacheByPrefix(
  prefix: string,
  maxEntries: number,
  pruneCount: number = 10
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const entries: Array<{ key: string; ts: number }> = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(prefix)) continue;
      let ts = 0;
      try {
        const parsed = JSON.parse(window.localStorage.getItem(k) || '{}') as { ts?: number };
        ts = typeof parsed.ts === 'number' ? parsed.ts : 0;
      } catch {
        ts = 0;
      }
      entries.push({ key: k, ts });
    }
    if (entries.length >= maxEntries && entries.length > 0) {
      entries.sort((a, b) => a.ts - b.ts);
      const count = Math.min(entries.length, Math.max(pruneCount, entries.length - maxEntries + 5));
      for (let i = 0; i < count; i++) {
        window.localStorage.removeItem(entries[i].key);
      }
    }
  } catch {
    // Ignore localStorage enumeration errors
  }
}

export function buildDriveBackupPayload(workspace: GuestWorkspace, syncedAt: string = new Date().toISOString()): string {
  return JSON.stringify(
    {
      app: 'Noorayah',
      schemaVersion: 1,
      syncedAt,
      exportedAt: syncedAt,
      data: {
        uiLanguage: workspace.uiLanguage,
        theme: workspace.theme,
        onboardingCompleted: workspace.onboardingCompleted,
        guestBannerDismissed: workspace.guestBannerDismissed,
        analyticsOptIn: workspace.analyticsOptIn,
        cloudSyncEnabled: Boolean(workspace.cloudSyncEnabled),
        settings: workspace.settings,
        lastRead: workspace.lastRead,
        lastListened: workspace.lastListened,
        routine: workspace.routine,
        bookmarks: workspace.bookmarks,
        highlights: workspace.highlights,
        notes: workspace.notes,
        readLater: workspace.readLater || [],
        routineLogs: workspace.routineLogs,
        errorReports: workspace.errorReports || [],
      },
    },
    null,
    2
  );
}

export interface ParsedDriveBackup {
  syncedAt: string;
  data: Partial<GuestWorkspace>;
  summary: {
    bookmarksCount: number;
    notesCount: number;
    highlightsCount: number;
    lastReadLabel: string;
  };
}

export function parseDriveBackupPayload(rawJson: string): ParsedDriveBackup | null {
  if (!rawJson || !rawJson.trim()) return null;
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;

    const candidate =
      parsed.app === 'Noorayah' && parsed.data && typeof parsed.data === 'object'
        ? (parsed.data as Partial<GuestWorkspace>)
        : 'lastRead' in parsed || 'bookmarks' in parsed || 'notes' in parsed
        ? (parsed as Partial<GuestWorkspace>)
        : null;

    if (!candidate) return null;

    const bookmarks = Array.isArray(candidate.bookmarks) ? candidate.bookmarks : [];
    const notes = Array.isArray(candidate.notes) ? candidate.notes : [];
    const highlights = Array.isArray(candidate.highlights) ? candidate.highlights : [];
    const readLater = Array.isArray(candidate.readLater) ? candidate.readLater : [];
    const routineLogs = Array.isArray(candidate.routineLogs) ? candidate.routineLogs : [];
    const errorReports = Array.isArray(candidate.errorReports) ? candidate.errorReports : [];

    const lastReadLabel = candidate.lastRead?.surahName
      ? `${candidate.lastRead.surahName} · Ayah ${candidate.lastRead.ayahNumber || 1}`
      : 'Surah 1';

    const syncedAt =
      typeof parsed.syncedAt === 'string'
        ? parsed.syncedAt
        : typeof parsed.exportedAt === 'string'
        ? parsed.exportedAt
        : candidate.lastRead?.updatedAt || new Date().toISOString();

    return {
      syncedAt,
      data: {
        ...candidate,
        bookmarks,
        notes,
        highlights,
        readLater,
        routineLogs,
        errorReports,
      },
      summary: {
        bookmarksCount: bookmarks.length,
        notesCount: notes.length,
        highlightsCount: highlights.length,
        lastReadLabel,
      },
    };
  } catch {
    return null;
  }
}

/**
 * Extracts validated `surah:ayah` cross-references explicitly written inside
 * scholarly tafsir text/HTML. Never invents relationships.
 */
export function extractCrossReferencedVerseKeys(
  rawHtmlOrText: string,
  currentVerseKey: string,
  chapterVerseCounts?: Record<number, number>
): string[] {
  if (!rawHtmlOrText) return [];
  const stripped = stripHtmlTags(rawHtmlOrText);
  const found = new Set<string>();
  const regex = /(?:^|[\s(\[.,;:])(\d{1,3}):(\d{1,3})(?=$|[\s)\].,;:])/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(stripped)) !== null) {
    const surah = Number.parseInt(match[1], 10);
    const ayah = Number.parseInt(match[2], 10);
    if (surah < 1 || surah > 114 || ayah < 1 || ayah > 286) continue;
    if (chapterVerseCounts && chapterVerseCounts[surah] && ayah > chapterVerseCounts[surah]) {
      continue;
    }
    const key = `${surah}:${ayah}`;
    if (key === currentVerseKey) continue;
    found.add(key);
    if (found.size >= 8) break;
  }
  return Array.from(found);
}

/**
 * Matches explicit Quran references cited inside a hadith narration text, e.g.
 * "(2:255)", "(2.255)", or "Surah Al-Baqarah (2:255)".
 */
export function extractQuranRefsFromHadithText(text: string): string[] {
  if (!text) return [];
  const refs = new Set<string>();
  const regex = /(?:\(|Qur['’]?an\s+)(\d{1,3})[:.](\d{1,3})(?:\)|\b)/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const surah = Number.parseInt(match[1], 10);
    const ayah = Number.parseInt(match[2], 10);
    if (surah >= 1 && surah <= 114 && ayah >= 1 && ayah <= 286) {
      refs.add(`${surah}:${ayah}`);
    }
  }
  return Array.from(refs);
}

/**
 * Detects fabricated / baseless Hadith gradings (Mawdu').
 * Fabricated narrations must NEVER be displayed in the app.
 */
export function isFabricatedHadithGrade(grades: HadithGradeItem[] | undefined): boolean {
  if (!grades || grades.length === 0) return false;
  return grades.some((g) => {
    const val = (g.grade || '').toLowerCase();
    return (
      val.includes('maudu') ||
      val.includes('mawdu') ||
      val.includes('fabricated') ||
      val.includes('batil') ||
      val.includes('forged')
    );
  });
}

/**
 * Detects whether any scholarly grading entry marks a hadith as weak/Da'if.
 * Never hides weak gradings.
 */
export function isWeakHadithGrade(grades: HadithGradeItem[] | undefined): boolean {
  if (!grades || grades.length === 0) return false;
  return grades.some((g) => {
    const val = (g.grade || '').toLowerCase();
    return (
      val.includes('daif') ||
      val.includes("da'if") ||
      val.includes('weak') ||
      val.includes('munkar') ||
      val.includes('matruk')
    );
  });
}

export interface ResolvedHadithReliability {
  level: ReliabilityLevel | null;
  scope: 'book' | 'item';
  graderName: string;
  isWeak: boolean;
  isFabricated: boolean;
  gradingSummary: string;
}

/**
 * Resolves reliability at TWO levels:
 * (1) Source/book level from admin-curated catalog/Firestore, overridden by
 * (2) Specific item grading when provided by the hadith source.
 * Never invents or guesses gradings.
 */
export function resolveHadithItemReliability(
  bookLevel: ReliabilityLevel | null,
  collectionSlug: string,
  grades: HadithGradeItem[] | undefined
): ResolvedHadithReliability {
  const safeGrades = Array.isArray(grades) ? grades : [];
  const graderNames = Array.from(
    new Set(safeGrades.map((g) => g.name.trim()).filter(Boolean))
  ).join(', ');
  const gradingSummary = formatHadithGradingSummary(collectionSlug, safeGrades);

  if (isFabricatedHadithGrade(safeGrades)) {
    return {
      level: null,
      scope: 'item',
      graderName: graderNames,
      isWeak: true,
      isFabricated: true,
      gradingSummary,
    };
  }

  if (isWeakHadithGrade(safeGrades)) {
    return {
      level: 5,
      scope: 'item',
      graderName: graderNames,
      isWeak: true,
      isFabricated: false,
      gradingSummary,
    };
  }

  if (safeGrades.length > 0) {
    const hasSahihOrHasan = safeGrades.some((g) => {
      const val = (g.grade || '').toLowerCase();
      return val.includes('sahih') || val.includes('hasan');
    });
    if (hasSahihOrHasan) {
      const itemLevel: ReliabilityLevel =
        collectionSlug === 'bukhari' || collectionSlug === 'muslim' ? 2 : 3;
      return {
        level: itemLevel,
        scope: 'item',
        graderName: graderNames,
        isWeak: false,
        isFabricated: false,
        gradingSummary,
      };
    }
  }

  return {
    level: bookLevel,
    scope: 'book',
    graderName:
      graderNames ||
      (collectionSlug === 'bukhari' || collectionSlug === 'muslim'
        ? 'Agreed-upon Sahih Collection Consensus'
        : ''),
    isWeak: bookLevel === 5,
    isFabricated: false,
    gradingSummary,
  };
}

export function getMaxLevelForFilter(mode: ReliabilityFilterMode): 3 | 4 | 5 {
  if (mode === 'include_level_5') return 5;
  if (mode === 'include_level_4') return 4;
  return 3;
}

export function shouldDisplayForReliabilityFilter(
  level: ReliabilityLevel | null | undefined,
  mode: ReliabilityFilterMode
): boolean {
  // Unreviewed / unknown sources (null) and fabricated sources are NEVER displayed
  if (!level) return false;
  return level <= getMaxLevelForFilter(mode);
}

export function getFilledDotsForLevel(level: ReliabilityLevel | null): number {
  if (!level) return 0;
  return Math.max(1, Math.min(5, 6 - level));
}

export function formatHadithGradingSummary(
  collectionSlug: string,
  grades: HadithGradeItem[] | undefined
): string {
  if (collectionSlug === 'bukhari' || collectionSlug === 'muslim') {
    return 'Graded Sahih (Agreed-upon authentic collection)';
  }
  if (!grades || grades.length === 0) {
    return 'Grading not listed in source edition';
  }
  return grades
    .slice(0, 3)
    .map((g) => `${g.grade} (${g.name})`)
    .join(' · ');
}

export function formatScholarlyCitation(params: {
  bookTitle: string;
  author: string;
  authorEra?: string;
  language: string;
  edition?: string;
  surahId: number;
  ayahNumber: number;
  hadithNumber?: number;
  gradingSummary?: string;
}): string {
  const parts = [
    `Source: ${params.bookTitle}`,
    params.authorEra ? `${params.author} (${params.authorEra})` : params.author,
    params.language,
    params.edition,
    params.hadithNumber
      ? `Hadith ${params.hadithNumber}${params.gradingSummary ? ` - ${params.gradingSummary}` : ''}`
      : `Surah ${params.surahId}, Ayah ${params.ayahNumber}`,
  ].filter(Boolean);
  return parts.join(' - ');
}

export interface VerifiedExternalLink {
  id: string;
  label: string;
  description: string;
  url: string;
}

export function buildVerifiedExternalLinks(surahId: number, ayahNumber: number): VerifiedExternalLink[] {
  const s = Math.max(1, Math.min(114, Math.floor(surahId)));
  const a = Math.max(1, Math.min(286, Math.floor(ayahNumber)));
  return [
    {
      id: 'quran_com_ayah',
      label: 'Quran.com',
      description: `Read Ayah ${s}:${a} on Quran.com`,
      url: `https://quran.com/${s}/${a}`,
    },
    {
      id: 'quran_com_tafsir',
      label: 'Quran.com Tafsir',
      description: 'Ibn Kathir & classical tafsirs on Quran.com',
      url: `https://quran.com/${s}:${a}/tafsirs/en-tafisr-ibn-kathir`,
    },
    {
      id: 'tanzil',
      label: 'Tanzil.net',
      description: `Verified Uthmani & multilingual reader (${s}:${a})`,
      url: `https://tanzil.net/#${s}:${a}`,
    },
    {
      id: 'quranx',
      label: 'QuranX',
      description: `Parallel translations, tafsirs & hadith index (${s}.${a})`,
      url: `https://quranx.com/${s}.${a}`,
    },
    {
      id: 'corpus',
      label: 'Corpus Quran',
      description: `Arabic grammar, roots & morphology (${s}:${a})`,
      url: `https://corpus.quran.com/wordbyword.jsp?chapter=${s}&verse=${a}`,
    },
  ];
}

export const BENGALI_TRANSLATION_IDS = [161, 163, 162, 213] as const;
export const ENGLISH_TRANSLATION_IDS = [131, 20, 85, 84, 95, 203, 19, 22] as const;
export const BENGALI_TAFSIR_IDS = [166, 165, 164, 381] as const;
export const ENGLISH_TAFSIR_IDS = [169, 168, 817, 818] as const;

export const FALLBACK_TRANSLATIONS = [
  {
    id: 161,
    name: 'Taisirul Quran',
    author_name: 'Tawheed Publication',
    slug: 'bn-taisirul-quran',
    language_name: 'bengali',
  },
  {
    id: 163,
    name: 'Sheikh Mujibur Rahman',
    author_name: 'Darussalaam Publication',
    slug: 'bn-sheikh-mujibur-rahman',
    language_name: 'bengali',
  },
  {
    id: 162,
    name: 'Rawai Al-bayan',
    author_name: 'Bayaan Foundation',
    slug: 'bn-rawai-al-bayan',
    language_name: 'bengali',
  },
  {
    id: 213,
    name: 'Dr. Abu Bakr Muhammad Zakaria',
    author_name: 'Dr. Abu Bakr Muhammad Zakaria',
    slug: 'bn-abu-bakr-zakaria',
    language_name: 'bengali',
  },
  {
    id: 131,
    name: 'Dr. Mustafa Khattab, The Clear Quran',
    author_name: 'Dr. Mustafa Khattab',
    slug: 'en-the-clear-quran',
    language_name: 'english',
  },
  {
    id: 20,
    name: 'Saheeh International',
    author_name: 'Saheeh International',
    slug: 'en-saheeh-international',
    language_name: 'english',
  },
  {
    id: 85,
    name: 'M.A.S. Abdel Haleem',
    author_name: 'Abdul Haleem',
    slug: 'en-abdel-haleem',
    language_name: 'english',
  },
] as const;

export const FALLBACK_TAFSIRS = [
  {
    id: 166,
    name: 'Tafsir Abu Bakr Zakaria',
    author_name: 'King Fahd Quran Printing Complex',
    slug: 'bn-tafsir-abu-bakr-zakaria',
    language_name: 'bengali',
  },
  {
    id: 165,
    name: 'Tafsir Ahsanul Bayaan',
    author_name: 'Bayaan Foundation',
    slug: 'bn-tafsir-ahsanul-bayaan',
    language_name: 'bengali',
  },
  {
    id: 164,
    name: 'Tafseer ibn Kathir',
    author_name: 'Tawheed Publication',
    slug: 'bn-tafseer-ibn-e-kaseer',
    language_name: 'bengali',
  },
  {
    id: 381,
    name: 'Tafsir Fathul Majid',
    author_name: 'AbdulRahman Bin Hasan Al-Alshaikh',
    slug: 'tafisr-fathul-majid-bn',
    language_name: 'bengali',
  },
  {
    id: 169,
    name: 'Tafsir Ibn Kathir (Abridged)',
    author_name: 'Hafiz Ibn Kathir',
    slug: 'en-tafisr-ibn-kathir',
    language_name: 'english',
  },
  {
    id: 168,
    name: "Ma'arif al-Qur'an",
    author_name: 'Mufti Muhammad Shafi',
    slug: 'en-tafsir-maarif-ul-quran',
    language_name: 'english',
  },
] as const;

export function normalizeUiLanguage(raw?: string | null): 'en' | 'bn' {
  const val = (raw || '').trim().toLowerCase();
  if (
    val === 'bn' ||
    val === 'ben' ||
    val === 'bangla' ||
    val === 'bengali' ||
    val.startsWith('bn-') ||
    val.startsWith('bn_')
  ) {
    return 'bn';
  }
  return 'en';
}

export function toQuranApiLanguageCode(lang?: string | null): 'bn' | 'en' {
  return normalizeUiLanguage(lang);
}

export function containsBengaliScript(text: string): boolean {
  return /[\u0980-\u09FF]/.test(text);
}

export function isBengaliLanguageName(languageName?: string | null): boolean {
  const norm = (languageName || '').trim().toLowerCase();
  return norm === 'bengali' || norm === 'bangla' || norm === 'bn' || norm === 'ben';
}

export function isBengaliTranslationId(
  translationId: number,
  translations: readonly { id: number; language_name: string }[] = []
): boolean {
  const found = translations.find((t) => t.id === translationId);
  if (found) return isBengaliLanguageName(found.language_name);
  return (BENGALI_TRANSLATION_IDS as readonly number[]).includes(translationId);
}

export function isBengaliTafsirId(
  tafsirId: number,
  tafsirs: readonly { id: number; language_name: string }[] = []
): boolean {
  const found = tafsirs.find((t) => t.id === tafsirId);
  if (found) return isBengaliLanguageName(found.language_name);
  return (BENGALI_TAFSIR_IDS as readonly number[]).includes(tafsirId);
}

export function resolveSyncedEditionsForUiLanguage(params: {
  nextLang: 'en' | 'bn';
  currentTranslationId: number;
  currentTafsirId: number;
  translations?: readonly { id: number; language_name: string }[];
  tafsirs?: readonly { id: number; language_name: string }[];
}): { translationId: number; tafsirId: number } {
  const transCatalog = params.translations && params.translations.length > 0
    ? params.translations
    : FALLBACK_TRANSLATIONS;
  const tafsirCatalog = params.tafsirs && params.tafsirs.length > 0
    ? params.tafsirs
    : FALLBACK_TAFSIRS;

  const isCurrTransBn = isBengaliTranslationId(params.currentTranslationId, transCatalog);
  const isCurrTafsirBn = isBengaliTafsirId(params.currentTafsirId, tafsirCatalog);

  if (params.nextLang === 'bn') {
    const nextTrans = isCurrTransBn
      ? params.currentTranslationId
      : transCatalog.find((t) => t.id === 161)?.id ||
        transCatalog.find((t) => isBengaliLanguageName(t.language_name))?.id ||
        161;
    const nextTafsir = isCurrTafsirBn
      ? params.currentTafsirId
      : tafsirCatalog.find((t) => t.id === 166)?.id ||
        tafsirCatalog.find((t) => isBengaliLanguageName(t.language_name))?.id ||
        166;
    return { translationId: nextTrans, tafsirId: nextTafsir };
  }

  // Switching UI to English: only auto-switch away from Bengali editions to English default
  const nextTrans = isCurrTransBn
    ? transCatalog.find((t) => t.id === 131)?.id ||
      transCatalog.find((t) => t.id === 20)?.id ||
      transCatalog.find((t) => t.language_name.toLowerCase() === 'english')?.id ||
      131
    : params.currentTranslationId;

  const nextTafsir = isCurrTafsirBn
    ? tafsirCatalog.find((t) => t.id === 169)?.id ||
      tafsirCatalog.find((t) => t.language_name.toLowerCase() === 'english')?.id ||
      169
    : params.currentTafsirId;

  return { translationId: nextTrans, tafsirId: nextTafsir };
}

export function sortLanguageEditionsForUi<
  T extends { id: number; language_name: string; name: string }
>(items: readonly T[], uiLanguage: 'en' | 'bn'): T[] {
  const priority: Record<string, number> =
    uiLanguage === 'bn'
      ? {
          bengali: 1,
          bangla: 1,
          english: 2,
          arabic: 3,
          urdu: 4,
          hindi: 5,
          indonesian: 6,
          turkish: 7,
        }
      : {
          english: 1,
          bengali: 2,
          bangla: 2,
          arabic: 3,
          urdu: 4,
          hindi: 5,
          indonesian: 6,
          turkish: 7,
        };

  return [...items].sort((a, b) => {
    const la = (a.language_name || '').trim().toLowerCase();
    const lb = (b.language_name || '').trim().toLowerCase();
    const pa = priority[la] ?? 99;
    const pb = priority[lb] ?? 99;
    if (pa !== pb) return pa - pb;
    const langCmp = la.localeCompare(lb);
    if (langCmp !== 0) return langCmp;
    return (a.name || '').localeCompare(b.name || '');
  });
}

export function formatEditionLanguageLabel(languageName: string, uiLanguage: 'en' | 'bn'): string {
  const norm = (languageName || '').trim().toLowerCase();
  if (norm === 'bengali' || norm === 'bangla' || norm === 'bn') {
    return uiLanguage === 'bn' ? 'বাংলা (Bengali)' : 'Bengali (বাংলা)';
  }
  if (norm === 'english') {
    return uiLanguage === 'bn' ? 'ইংরেজি (English)' : 'English';
  }
  if (!norm) return 'Edition';
  return norm.charAt(0).toUpperCase() + norm.slice(1);
}

export function parseReminderMinutes(hhmm: string): number | null {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec((hhmm || '').trim());
  if (!match) return null;
  const hours = Number.parseInt(match[1], 10);
  const mins = Number.parseInt(match[2], 10);
  return hours * 60 + mins;
}

export function shouldTriggerDailyReminder(params: {
  reminderEnabled: boolean;
  reminderTime: string;
  lastNotifiedDate: string | null;
  now?: Date;
  graceWindowMinutes?: number;
}): boolean {
  if (!params.reminderEnabled) return false;
  const now = params.now ?? new Date();
  const todayKey = getTodayDateKey(now);
  if (params.lastNotifiedDate === todayKey) return false;

  const targetMinutes = parseReminderMinutes(params.reminderTime);
  if (targetMinutes === null) return false;

  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const windowMins = Math.max(1, params.graceWindowMinutes ?? 90);
  return currentMinutes >= targetMinutes && currentMinutes <= targetMinutes + windowMins;
}

export const AUDIO_SPEED_OPTIONS = [0.75, 1, 1.25, 1.5] as const;
export type AudioSpeedOption = (typeof AUDIO_SPEED_OPTIONS)[number];

export function normalizeAudioSpeed(raw?: number | null): AudioSpeedOption {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 1;
  if (raw <= 0.875) return 0.75;
  if (raw <= 1.125) return 1;
  if (raw <= 1.375) return 1.25;
  return 1.5;
}

export function getNextAudioSpeed(current?: number | null): AudioSpeedOption {
  const normalized = normalizeAudioSpeed(current);
  const idx = AUDIO_SPEED_OPTIONS.indexOf(normalized);
  return AUDIO_SPEED_OPTIONS[(idx + 1) % AUDIO_SPEED_OPTIONS.length];
}

export function shouldShowMiniPlayer(params: {
  activeTab: string;
  isPlaying: boolean;
  isLoading: boolean;
  ayahNumber: number;
  surahId: number;
  dismissed: boolean;
}): boolean {
  if (params.activeTab === 'listen' || params.dismissed) {
    return false;
  }
  return (
    params.isPlaying ||
    params.isLoading ||
    params.ayahNumber > 1 ||
    params.surahId > 1
  );
}

