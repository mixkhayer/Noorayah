export type ThemeMode = 'light' | 'dark' | 'sepia' | 'system';
export type UiLanguage = 'en' | 'bn';
export type ScriptStyle = 'uthmani' | 'indopak';
export type ReadingViewMode = 'ayah' | 'mushaf';
export type HighlightColor = 'emerald' | 'amber' | 'sky' | 'rose';
export type NavTab = 'home' | 'read' | 'listen' | 'routine' | 'qirat' | 'settings';
export type RoutinePlanType = 'khatam_30' | 'ramadan' | 'custom_pages' | 'custom_ayahs';

export interface Chapter {
  id: number;
  revelation_place: 'makkah' | 'madinah';
  revelation_order: number;
  bismillah_pre: boolean;
  name_simple: string;
  name_complex: string;
  name_arabic: string;
  verses_count: number;
  pages: [number, number];
  translated_name: {
    language_name: string;
    name: string;
  };
}

export interface JuzInfo {
  id: number;
  juz_number: number;
  verse_mapping: Record<string, string>;
  first_verse_id: number;
  last_verse_id: number;
  verses_count: number;
}

export interface WordToken {
  id: number;
  position: number;
  char_type_name: 'word' | 'end' | string;
  text_uthmani?: string;
  text?: string;
  translation?: {
    text: string;
    language_name: string;
  };
  transliteration?: {
    text: string | null;
    language_name: string;
  };
  audio_url?: string | null;
}

export interface VerseTranslation {
  id: number;
  resource_id: number;
  text: string;
  resource_name?: string;
}

export interface Verse {
  id: number;
  verse_number: number;
  verse_key: string;
  hizb_number: number;
  page_number: number;
  juz_number: number;
  text_uthmani: string;
  text_indopak?: string;
  text_uthmani_tajweed?: string;
  words?: WordToken[];
  translations?: VerseTranslation[];
}

export interface TranslationResource {
  id: number;
  name: string;
  author_name: string;
  slug: string | null;
  language_name: string;
  translated_name?: {
    name: string;
    language_name: string;
  };
}

export interface TafsirResource {
  id: number;
  name: string;
  author_name: string;
  slug: string;
  language_name: string;
  translated_name?: {
    name: string;
    language_name: string;
  };
}

export interface ReciterResource {
  id: number;
  reciter_name: string;
  style: string | null;
}

export interface TafsirEntry {
  resource_id: number;
  resource_name: string;
  author_name?: string;
  text: string;
}

export interface SearchResultItem {
  verse_key: string;
  verse_id: number;
  text: string;
  translations?: Array<{
    text: string;
    resource_id: number;
    name: string;
  }>;
}

export interface BookmarkItem {
  id: string;
  verseKey: string;
  surahId: number;
  ayahNumber: number;
  surahName: string;
  createdAt: string;
}

export interface HighlightItem {
  id: string;
  verseKey: string;
  surahId: number;
  ayahNumber: number;
  color: HighlightColor;
  createdAt: string;
  updatedAt: string;
}

export interface AyahNoteItem {
  id: string;
  verseKey: string;
  surahId: number;
  ayahNumber: number;
  text: string;
  createdAt: string;
  updatedAt: string;
}

export interface ErrorReportItem {
  id: string;
  verseKey: string;
  translationId: number;
  description: string;
  status: 'submitted';
  createdAt: string;
  reportKind?: 'text_error' | 'wrong_level';
  sourceId?: string;
  sourceTitle?: string;
  reportedLevel?: number;
}

export interface LastReadState {
  surahId: number;
  surahName: string;
  ayahNumber: number;
  pageNumber: number;
  juzNumber: number;
  updatedAt: string;
}

export interface LastListenedState {
  surahId: number;
  surahName: string;
  ayahNumber: number;
  reciterId: number;
  timestampSec: number;
  updatedAt: string;
}

export interface AudioQueueItem {
  id: string;
  surahId: number;
  reciterId: number;
}

export interface RoutineState {
  planType: RoutinePlanType;
  targetPerDay: number;
  totalDays: number;
  startDate: string;
  completedUnitsTotal: number;
  lastCompletedDate: string | null;
  currentStreak: number;
}

export interface RoutineLogItem {
  id: string;
  dateKey: string;
  unitsCompleted: number;
  planType: RoutinePlanType;
  createdAt: string;
}

export interface UserSettings {
  arabicFontSize: number;
  translationFontSize: number;
  lineSpacing: number;
  scriptStyle: ScriptStyle;
  showTranslation: boolean;
  showTajweed: boolean;
  translationId: number;
  tafsirId: number;
  reciterId: number;
  readingViewMode: ReadingViewMode;
  audioSpeed: number;
  playTranslationAudio: boolean;
  dataSaverMode: boolean;
  streaksEnabled: boolean;
  reminderEnabled: boolean;
  reminderTime: string;
}

export type AyahStudyStatus = 'read_later' | 'understood';

export interface ReadLaterItem {
  id: string;
  verseKey: string;
  surahId: number;
  ayahNumber: number;
  surahName: string;
  status: AyahStudyStatus;
  createdAt: string;
  updatedAt: string;
}

export type ScholarlyEntryKind = 'tafsir' | 'hadith' | 'asbab';
export type ScholarlySourceType = 'quran' | 'hadith' | 'tafsir' | 'asbab';
export type ReliabilityLevel = 1 | 2 | 3 | 4 | 5;
export type ReliabilityFilterMode = 'levels_1_3' | 'include_level_4' | 'include_level_5';

export interface ScholarlyBookSource {
  id: string;
  title_ar: string;
  title_en: string;
  author: string;
  authorEra?: string;
  language: string;
  languageCode: string;
  type: ScholarlySourceType;
  level: ReliabilityLevel | null;
  levelReason: string;
  reviewedBy: string;
  lastReviewedDate: string;
  license: string;
  apiOrUrl: string;
  version: string;
  // Provider routing metadata
  provider: 'quran_com' | 'spa5k' | 'hadith_api' | 'asbab_dataset';
  quranComTafsirId?: number;
  spa5kSlug?: string;
  hadithCollection?: string;
  edition?: string;
  updatedAt?: string;
  createdAt?: string;
}

export interface HadithGradeItem {
  name: string;
  grade: string;
}

export interface HadithReferenceItem {
  id: string;
  sourceId: string;
  collectionSlug: string;
  bookTitleEn: string;
  bookTitleOriginal: string;
  author: string;
  authorEra?: string;
  hadithNumber: number;
  arabicNumber?: number;
  text: string;
  languageLabel: string;
  textDir: 'ltr' | 'rtl';
  grades: HadithGradeItem[];
  graderName: string;
  isWeak: boolean;
  isFabricated: boolean;
  gradingSummary: string;
  reliabilityLevel: ReliabilityLevel | null;
  reliabilityScope: 'book' | 'item';
  levelReason: string;
  reviewedBy: string;
  lastReviewedDate: string;
  version: string;
  license: string;
  edition: string;
  sourceUrl: string;
}

export interface AsbabNuzulItem {
  id: string;
  sourceId: string;
  titleEn: string;
  titleOriginal: string;
  author: string;
  authorEra?: string;
  languageLabel: string;
  textDir: 'ltr' | 'rtl';
  edition: string;
  text: string;
  reliabilityLevel: ReliabilityLevel | null;
  reliabilityScope: 'book' | 'item';
  levelReason: string;
  reviewedBy: string;
  lastReviewedDate: string;
  version: string;
  license: string;
  sourceUrl: string;
}

export interface ScholarlyExplanationCard {
  id: string;
  kind: ScholarlyEntryKind;
  bookId: string;
  titleEn: string;
  titleOriginal: string;
  author: string;
  authorEra?: string;
  languageCode: string;
  languageLabel: string;
  textDir: 'ltr' | 'rtl';
  edition: string;
  text: string;
  rawHtml?: string;
  gradingSummary?: string;
  graderName?: string;
  hadithNumber?: number;
  isWeak?: boolean;
  reliabilityLevel: ReliabilityLevel | null;
  reliabilityScope: 'book' | 'item';
  levelReason: string;
  reviewedBy: string;
  lastReviewedDate: string;
  version: string;
  license: string;
  sourceUrl: string;
}

export interface ChapterInfoDetail {
  chapterId: number;
  languageName: string;
  shortText: string;
  source: string;
  text: string;
}

export interface GuestWorkspace {
  uiLanguage: UiLanguage;
  theme: ThemeMode;
  onboardingCompleted: boolean;
  guestBannerDismissed: boolean;
  analyticsOptIn: boolean;
  cloudSyncEnabled?: boolean;
  settings: UserSettings;
  lastRead: LastReadState;
  lastListened: LastListenedState;
  routine: RoutineState;
  bookmarks: BookmarkItem[];
  highlights: HighlightItem[];
  notes: AyahNoteItem[];
  readLater: ReadLaterItem[];
  routineLogs: RoutineLogItem[];
  errorReports: ErrorReportItem[];
}

export interface OfflineSurahAudioMeta {
  surahId: number;
  reciterId: number;
  surahName: string;
  ayahCount: number;
  bytes: number;
  downloadedAt: string;
}

export interface DriveBackupFile {
  id: string;
  name: string;
  modifiedTime?: string;
  sizeBytes?: number;
  kind?: 'sync' | 'snapshot';
}

export interface DriveBackupSummary {
  fileId: string;
  fileName: string;
  syncedAt: string;
  bookmarksCount: number;
  notesCount: number;
  highlightsCount: number;
  lastReadLabel: string;
}

export interface CacheStorageBreakdown {
  appAndApiCacheBytes: number;
  appAndApiCacheEntries: number;
  offlineAudioBytes: number;
  offlineAudioCount: number;
  localWorkspaceBytes: number;
  totalAppBytes: number;
  quotaBytes: number | null;
  usageBytes: number | null;
}

export type QiratBackdropTheme =
  | 'camera'
  | 'nature_forest'
  | 'plain_parchment'
  | 'night_slate'
  | 'ayah_focus';

export type QiratModerationStatus = 'active' | 'flagged' | 'removed';

export interface QiratProfile {
  ownerId: string;
  displayName: string;
  bio: string;
  isVerifiedQari: boolean;
  isVerifiedReviewer: boolean;
  followersCount: number;
  totalViews: number;
  totalUploads: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface QiratReviewerNote {
  id: string;
  ownerId: string;
  reviewerName: string;
  videoId: string;
  ayahNumber: number;
  timestampSec: number;
  note: string;
  createdAt: string;
}

export interface QiratMistakeReport {
  id: string;
  ownerId: string;
  videoId: string;
  ayahNumber: number;
  timestampSec: number;
  description: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface QiratComment {
  id: string;
  ownerId: string;
  videoId: string;
  authorName: string;
  text: string;
  status: QiratModerationStatus;
  createdAt: string;
}

export interface QiratVideo {
  id: string;
  ownerId: string;
  qariName: string;
  surahId: number;
  surahName: string;
  startAyah: number;
  endAyah: number;
  mediaType: 'video' | 'audio';
  mediaUrl: string;
  backdropTheme: QiratBackdropTheme;
  durationSec: number;
  status: QiratModerationStatus;
  voiceRatingSum: number;
  voiceRatingCount: number;
  correctnessRatingSum: number;
  correctnessRatingCount: number;
  viewsCount: number;
  completionsCount: number;
  likesCount: number;
  sharesCount: number;
  mistakesCount: number;
  createdAt: string;
  updatedAt: string;
  // Optional client-hydrated fields
  isShowcase?: boolean;
  showcaseAudioUrls?: string[];
  qariVerified?: boolean;
}

export interface OfflineMutationItem {
  id: string;
  action:
    | 'set_bookmark'
    | 'delete_bookmark'
    | 'set_highlight'
    | 'delete_highlight'
    | 'set_note'
    | 'delete_note'
    | 'set_read_later'
    | 'delete_read_later'
    | 'set_routine_log'
    | 'save_workspace';
  uid: string;
  payload: unknown;
  timestamp: string;
}

