import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  completeEmailLinkIfPresent,
  deleteFirebaseAuthUser,
  isUserVerifiedForSync,
  signOutAccount,
  subscribeAuth,
} from '../services/firebase';
import {
  fetchChapterAudioFiles,
  fetchChapters,
  fetchChapterVerses,
  fetchJuzs,
  fetchRecitersList,
  fetchTafsirsList,
  fetchTranslationsList,
} from '../services/quranApi';
import { driveSyncService } from '../services/driveSyncService';
import { createDefaultWorkspace, storageService } from '../services/storageService';
import {
  SCHOLARLY_BOOKS_CATALOG,
  mergeCatalogWithOverridesAndLiveTafsirs,
} from '../data/scholarlySources';
import {
  checkIsScholarAdmin,
  fetchFirestoreScholarlySources,
} from '../services/sourcesService';
import {
  dispatchDailyReminderNotification,
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
  type BrowserNotificationPermission,
} from '../services/notificationService';
import {
  addAudioQueueItem,
  applyRoutineCompletion,
  getHumanTranslationAudioUrl,
  getSpeechBcp47ForLanguage,
  getTodayDateKey,
  isBengaliTranslationId,
  mergeGuestAndCloudWorkspaces,
  moveAudioQueueItem as reorderAudioQueueItem,
  normalizeAudioSpeed,
  normalizeUiLanguage,
  parseVerseKey,
  popNextAudioQueueItem,
  removeAudioQueueItem,
  resolveAudioStreamUrl,
  resolveSyncedEditionsForUiLanguage,
  shouldTriggerDailyReminder,
  stripHtmlTags,
} from '../utils/quranHelpers';
import {
  normalizeMaleVoiceName,
  pickMaleSystemSpeechVoice,
  type MaleTranslationVoiceId,
} from '../utils/ttsHelpers';
import { parseInitialTabFromSearch } from '../utils/playStoreHelpers';
import { getUiStrings } from '../i18n/translations';
import { isTtsQuotaError, ttsService } from '../services/ttsService';
import type {
  AudioQueueItem,
  AyahNoteItem,
  AyahStudyStatus,
  BookmarkItem,
  Chapter,
  ErrorReportItem,
  GuestWorkspace,
  HighlightColor,
  HighlightItem,
  JuzInfo,
  NavTab,
  OfflineSurahAudioMeta,
  ReadLaterItem,
  ReciterResource,
  RoutinePlanType,
  ScholarlyBookSource,
  TafsirResource,
  ThemeMode,
  TranslationResource,
  UiLanguage,
  UserSettings,
} from '../types/quran';

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

interface AudioState {
  isPlaying: boolean;
  isLoading: boolean;
  surahId: number;
  surahName: string;
  ayahNumber: number;
  totalAyahs: number;
  reciterId: number;
  playingTranslationPhase: boolean;
  repeatAyah: boolean;
  repeatRange: { enabled: boolean; from: number; to: number };
  autoContinue: boolean;
  sleepTimerMinutes: number | null;
  sleepEndsAt: number | null;
  queue: AudioQueueItem[];
  miniPlayerDismissed: boolean;
}

interface AppContextValue {
  workspace: GuestWorkspace;
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  chapters: Chapter[];
  juzs: JuzInfo[];
  translations: TranslationResource[];
  tafsirs: TafsirResource[];
  reciters: ReciterResource[];
  metadataLoading: boolean;
  loadJuzsCatalog: () => Promise<void>;
  loadTranslationsCatalog: () => Promise<void>;
  loadTafsirsCatalog: () => Promise<void>;
  loadRecitersCatalog: () => Promise<void>;
  user: User | null;
  authReady: boolean;
  isVerified: boolean;
  isAdmin: boolean;
  syncStatus: 'local' | 'syncing' | 'synced' | 'error';
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  mosqueModalOpen: boolean;
  setMosqueModalOpen: (open: boolean) => void;
  methodologyModalOpen: boolean;
  setMethodologyModalOpen: (open: boolean) => void;
  adminSourcesOpen: boolean;
  setAdminSourcesOpen: (open: boolean) => void;
  scholarlySources: ScholarlyBookSource[];
  loadScholarlySourcesCatalog: () => Promise<ScholarlyBookSource[]>;
  refreshScholarlySourcesFromCloud: () => Promise<void>;
  toasts: ToastMessage[];
  pushToast: (text: string, tone?: 'info' | 'success' | 'error') => void;

  // Settings & Resume
  updateSettings: (patch: Partial<UserSettings>) => void;
  setTheme: (theme: ThemeMode) => void;
  setUiLanguage: (lang: UiLanguage) => void;
  notificationPermission: BrowserNotificationPermission;
  requestReminderNotifications: () => Promise<BrowserNotificationPermission>;
  sendTestReminder: () => Promise<boolean>;
  completeOnboarding: () => void;
  dismissGuestBanner: () => void;
  setAnalyticsOptIn: (optIn: boolean) => void;
  setCloudSyncEnabled: (enabled: boolean) => void;
  updateLastRead: (surahId: number, surahName: string, ayahNumber: number, pageNumber: number, juzNumber: number) => void;

  // Bookmarks, Highlights, Notes, Read Later, Reports
  toggleBookmark: (surahId: number, surahName: string, ayahNumber: number) => void;
  setHighlight: (surahId: number, ayahNumber: number, color: HighlightColor | null) => void;
  saveAyahNote: (surahId: number, ayahNumber: number, text: string) => void;
  setAyahStudyStatus: (surahId: number, surahName: string, ayahNumber: number, status: AyahStudyStatus | null) => void;
  submitErrorReport: (
    verseKey: string,
    translationId: number,
    description: string,
    options?: {
      reportKind?: 'text_error' | 'wrong_level';
      sourceId?: string;
      sourceTitle?: string;
      reportedLevel?: number;
    }
  ) => void;

  // Routine
  setRoutinePlan: (planType: RoutinePlanType, targetPerDay: number, totalDays: number) => void;
  markRoutineTodayComplete: (units?: number) => void;

  // Reading Navigation helpers
  selectedSurahId: number;
  setSelectedSurahId: (id: number) => void;
  targetScrollAyah: number | null;
  openSurahAtAyah: (surahId: number, ayahNumber?: number) => void;
  clearTargetScrollAyah: () => void;

  // Audio Player
  audioState: AudioState;
  playSurahAyah: (surahId: number, ayahNumber?: number, reciterId?: number) => Promise<void>;
  togglePlayPause: () => void;
  pauseSurahAudio: () => void;
  closeAudioPlayer: () => void;
  playNextAyah: () => void;
  playPrevAyah: () => void;
  setAudioRepeatAyah: (val: boolean) => void;
  setAudioRepeatRange: (range: { enabled: boolean; from: number; to: number }) => void;
  setAudioAutoContinue: (val: boolean) => void;
  setSleepTimer: (minutes: number | null) => void;
  addToAudioQueue: (surahId: number, reciterId?: number) => void;
  removeFromAudioQueue: (itemId: string) => void;
  moveAudioQueueItem: (itemId: string, direction: 'up' | 'down') => void;
  clearAudioQueue: () => void;
  playQueueItemNow: (itemId: string) => Promise<void>;
  translationVoice: MaleTranslationVoiceId;
  setTranslationVoice: (voice: MaleTranslationVoiceId) => void;
  previewingVoice: boolean;
  previewTranslationVoice: () => Promise<void>;

  // Offline Audio
  offlineAudioList: OfflineSurahAudioMeta[];
  downloadingSurahId: number | null;
  downloadProgress: number;
  downloadSurahAudio: (surahId: number) => Promise<void>;
  deleteOfflineSurah: (surahId: number, reciterId: number) => Promise<void>;
  clearOfflineAudioState: () => void;

  // Auth / Account lifecycle / Backup Restore
  signOutUser: () => Promise<void>;
  deleteAccountAndAllData: () => Promise<void>;
  refreshCloudMerge: (signedInUser: User, options?: { force?: boolean }) => Promise<void>;
  restoreWorkspaceSnapshot: (nextWorkspace: GuestWorkspace) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [workspace, setWorkspace] = useState<GuestWorkspace>(() => {
    const loaded = storageService.loadLocalWorkspace();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1' && !loaded.onboardingCompleted) {
        return { ...loaded, onboardingCompleted: true };
      }
    }
    return loaded;
  });

  const [activeTab, setActiveTab] = useState<NavTab>(() =>
    typeof window !== 'undefined' ? parseInitialTabFromSearch(window.location.search) : 'home'
  );
  const [selectedSurahId, setSelectedSurahId] = useState<number>(workspace.lastRead.surahId || 1);
  const [targetScrollAyah, setTargetScrollAyah] = useState<number | null>(null);

  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [juzs, setJuzs] = useState<JuzInfo[]>([]);
  const [translations, setTranslations] = useState<TranslationResource[]>([]);
  const [tafsirs, setTafsirs] = useState<TafsirResource[]>([]);
  const [reciters, setReciters] = useState<ReciterResource[]>([]);
  const [metadataLoading, setMetadataLoading] = useState(true);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'local' | 'syncing' | 'synced' | 'error'>('local');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [mosqueModalOpen, setMosqueModalOpen] = useState(false);
  const [methodologyModalOpen, setMethodologyModalOpen] = useState(false);
  const [adminSourcesOpen, setAdminSourcesOpen] = useState(false);
  const [scholarlySources, setScholarlySources] = useState<ScholarlyBookSource[]>(SCHOLARLY_BOOKS_CATALOG);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [offlineAudioList, setOfflineAudioList] = useState<OfflineSurahAudioMeta[]>(() =>
    storageService.getOfflineAudioList()
  );
  const [downloadingSurahId, setDownloadingSurahId] = useState<number | null>(null);
  const [downloadProgress, setDownloadProgress] = useState(0);

  const pushToast = useCallback((text: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  // Apply Theme to documentElement
  useEffect(() => {
    const root = document.documentElement;
    const applyResolved = (mode: 'light' | 'dark' | 'sepia') => {
      root.classList.remove('dark', 'sepia');
      if (mode === 'dark') root.classList.add('dark');
      if (mode === 'sepia') root.classList.add('sepia');
    };

    if (workspace.theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      applyResolved(mq.matches ? 'dark' : 'light');
      const onChange = (e: MediaQueryListEvent) => applyResolved(e.matches ? 'dark' : 'light');
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    } else {
      applyResolved(workspace.theme);
    }
  }, [workspace.theme]);

  // Persist locally on workspace change + cross-tab sync
  const skipNextLocalSaveRef = useRef(false);
  useEffect(() => {
    if (skipNextLocalSaveRef.current) {
      skipNextLocalSaveRef.current = false;
      return;
    }
    storageService.saveLocalWorkspace(workspace);
  }, [workspace]);

  useEffect(() => {
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === 'noorayah_workspace_v1' && ev.newValue) {
        skipNextLocalSaveRef.current = true;
        setWorkspace(storageService.loadLocalWorkspace());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Debounced Firestore sync for main workspace doc (opt-in only)
  const workspaceSyncTimerRef = useRef<number | null>(null);
  const isVerified = isUserVerifiedForSync(user);

  useEffect(() => {
    if (!authReady || !user || !isVerified || !workspace.cloudSyncEnabled) {
      setSyncStatus('local');
      return;
    }
    if (workspaceSyncTimerRef.current) {
      window.clearTimeout(workspaceSyncTimerRef.current);
    }
    setSyncStatus('syncing');
    workspaceSyncTimerRef.current = window.setTimeout(async () => {
      try {
        await storageService.saveCloudWorkspaceDoc(user.uid, workspace);
        setSyncStatus('synced');
      } catch {
        setSyncStatus('error');
      }
    }, 1200);

    return () => {
      if (workspaceSyncTimerRef.current) {
        window.clearTimeout(workspaceSyncTimerRef.current);
      }
    };
  }, [workspace, authReady, user, isVerified]);

  const refreshCloudMerge = useCallback(
    async (signedInUser: User, options?: { force?: boolean }) => {
      const currentWs = workspaceRef.current;
      if (!isUserVerifiedForSync(signedInUser) || (!currentWs.cloudSyncEnabled && !options?.force)) {
        setSyncStatus('local');
        return;
      }
      setSyncStatus('syncing');
      try {
        const cloud = await storageService.loadCloudWorkspace(signedInUser.uid);
        const latestWs: GuestWorkspace = {
          ...workspaceRef.current,
          cloudSyncEnabled: options?.force ? true : workspaceRef.current.cloudSyncEnabled,
        };
        if (!cloud) {
          await storageService.saveCloudWorkspaceDoc(signedInUser.uid, latestWs);
          for (const b of latestWs.bookmarks) await storageService.syncBookmarkToCloud(signedInUser.uid, b);
          for (const h of latestWs.highlights) await storageService.syncHighlightToCloud(signedInUser.uid, h);
          for (const n of latestWs.notes) await storageService.syncNoteToCloud(signedInUser.uid, n);
          for (const rl of latestWs.readLater || []) await storageService.syncReadLaterToCloud(signedInUser.uid, rl);
          for (const r of latestWs.routineLogs) await storageService.syncRoutineLogToCloud(signedInUser.uid, r);
          setSyncStatus('synced');
        } else {
          const merged = mergeGuestAndCloudWorkspaces(latestWs, cloud);
          setWorkspace(merged);
          await storageService.saveCloudWorkspaceDoc(signedInUser.uid, merged);
          setSyncStatus('synced');
        }
      } catch {
        setSyncStatus('error');
      }
    },
    []
  );

  // Firebase Auth listener + email link completion
  useEffect(() => {
    let active = true;
    void completeEmailLinkIfPresent()
      .then((u) => {
        if (u && active) {
          pushToast('Email verified and signed in.', 'success');
        }
      })
      .catch((err) => {
        if (active) pushToast(err instanceof Error ? err.message : 'Email verification error', 'error');
      });

    const unsub = subscribeAuth((nextUser) => {
      if (!active) return;
      setUser(nextUser);
      setAuthReady(true);
    });
    return () => {
      active = false;
      unsub();
    };
  }, [pushToast]);

  // Check Admin status when user changes
  useEffect(() => {
    let cancelled = false;
    if (!user) {
      setIsAdmin(false);
      return;
    }
    void checkIsScholarAdmin(user).then((flag) => {
      if (!cancelled) setIsAdmin(flag);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  // Trigger initial merge once when user becomes verified AND cloud sync is opted in
  const lastMergedUidRef = useRef<string | null>(null);
  useEffect(() => {
    if (
      authReady &&
      user &&
      isUserVerifiedForSync(user) &&
      workspace.cloudSyncEnabled &&
      lastMergedUidRef.current !== user.uid
    ) {
      lastMergedUidRef.current = user.uid;
      void refreshCloudMerge(user);
    }
    if (!user || !workspace.cloudSyncEnabled) {
      lastMergedUidRef.current = null;
    }
  }, [authReady, user, workspace.cloudSyncEnabled, refreshCloudMerge]);

  // Load ONLY core Surahs index initially (keep startup light); load Juzs, Translations, Tafsirs, and Reciters strictly on demand
  useEffect(() => {
    let cancelled = false;
    setMetadataLoading(true);
    fetchChapters(workspace.uiLanguage === 'bn' ? 'bn' : 'en')
      .then((ch) => {
        if (!cancelled) setChapters(ch);
      })
      .catch((err) => {
        if (!cancelled) {
          pushToast(err instanceof Error ? err.message : 'Could not load Quran index', 'error');
        }
      })
      .finally(() => {
        if (!cancelled) setMetadataLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [workspace.uiLanguage, pushToast]);

  const catalogLoadedRef = useRef({
    juzs: false,
    translations: false,
    tafsirs: false,
    reciters: false,
    scholarlySources: false,
  });

  const loadJuzsCatalog = useCallback(async () => {
    if (catalogLoadedRef.current.juzs) return;
    catalogLoadedRef.current.juzs = true;
    try {
      const list = await fetchJuzs();
      setJuzs(list);
    } catch {
      catalogLoadedRef.current.juzs = false;
    }
  }, []);

  const loadTranslationsCatalog = useCallback(async () => {
    if (catalogLoadedRef.current.translations) return;
    catalogLoadedRef.current.translations = true;
    try {
      const list = await fetchTranslationsList();
      setTranslations(list);
    } catch {
      catalogLoadedRef.current.translations = false;
    }
  }, []);

  const loadTafsirsCatalog = useCallback(async () => {
    if (catalogLoadedRef.current.tafsirs) return;
    catalogLoadedRef.current.tafsirs = true;
    try {
      const list = await fetchTafsirsList();
      setTafsirs(list);
    } catch {
      catalogLoadedRef.current.tafsirs = false;
    }
  }, []);

  const loadRecitersCatalog = useCallback(async () => {
    if (catalogLoadedRef.current.reciters) return;
    catalogLoadedRef.current.reciters = true;
    try {
      const list = await fetchRecitersList();
      setReciters(list);
    } catch {
      catalogLoadedRef.current.reciters = false;
    }
  }, []);

  const refreshScholarlySourcesFromCloud = useCallback(async () => {
    const [fsSources, liveTafsirs] = await Promise.all([
      fetchFirestoreScholarlySources(),
      tafsirs.length > 0 ? Promise.resolve(tafsirs) : fetchTafsirsList().catch(() => []),
    ]);
    if (liveTafsirs.length > 0 && tafsirs.length === 0) {
      setTafsirs(liveTafsirs);
      catalogLoadedRef.current.tafsirs = true;
    }
    const merged = mergeCatalogWithOverridesAndLiveTafsirs(fsSources, liveTafsirs);
    setScholarlySources(merged);
  }, [tafsirs]);

  const loadScholarlySourcesCatalog = useCallback(async (): Promise<ScholarlyBookSource[]> => {
    if (catalogLoadedRef.current.scholarlySources) {
      return scholarlySources;
    }
    catalogLoadedRef.current.scholarlySources = true;
    try {
      const [fsSources, liveTafsirs] = await Promise.all([
        fetchFirestoreScholarlySources(),
        tafsirs.length > 0 ? Promise.resolve(tafsirs) : fetchTafsirsList().catch(() => []),
      ]);
      if (liveTafsirs.length > 0 && tafsirs.length === 0) {
        setTafsirs(liveTafsirs);
        catalogLoadedRef.current.tafsirs = true;
      }
      const merged = mergeCatalogWithOverridesAndLiveTafsirs(fsSources, liveTafsirs);
      setScholarlySources(merged);
      return merged;
    } catch {
      catalogLoadedRef.current.scholarlySources = false;
      return scholarlySources;
    }
  }, [scholarlySources, tafsirs]);

  // Audio Player Engine
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioTracksRef = useRef<Array<{ verse_key: string; url: string }>>([]);
  const audioTracksMetaRef = useRef<{ surahId: number; reciterId: number }>({
    surahId: 0,
    reciterId: 0,
  });
  const activeObjectUrlRef = useRef<string | null>(null);
  const chapterTransCacheRef = useRef<Record<string, Record<string, string>>>({});
  const speechTimeoutRef = useRef<number | null>(null);
  const speechTokenRef = useRef(0);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const previewOnlyRef = useRef(false);
  const ttsErrorToastShownRef = useRef(false);
  const advanceAfterAyahRef = useRef<(direction?: 1 | -1) => Promise<void>>(async () => {});
  const togglePlayPauseRef = useRef<() => void>(() => {});

  const [translationVoice, setTranslationVoiceState] = useState<MaleTranslationVoiceId>(() =>
    storageService.getTranslationVoice()
  );
  const [previewingVoice, setPreviewingVoice] = useState(false);
  const translationVoiceRef = useRef<MaleTranslationVoiceId>(translationVoice);
  translationVoiceRef.current = translationVoice;

  const setTranslationVoice = useCallback((voice: MaleTranslationVoiceId) => {
    const normalized = normalizeMaleVoiceName(voice);
    translationVoiceRef.current = normalized;
    setTranslationVoiceState(normalized);
    storageService.saveTranslationVoice(normalized);
  }, []);

  const [audioState, setAudioState] = useState<AudioState>(() => ({
    isPlaying: false,
    isLoading: false,
    surahId: workspace.lastListened.surahId || 1,
    surahName: workspace.lastListened.surahName || 'Al-Fatihah',
    ayahNumber: workspace.lastListened.ayahNumber || 1,
    totalAyahs: 7,
    reciterId: workspace.settings.reciterId || 7,
    playingTranslationPhase: false,
    repeatAyah: false,
    repeatRange: { enabled: false, from: 1, to: 7 },
    autoContinue: true,
    sleepTimerMinutes: null,
    sleepEndsAt: null,
    queue: storageService.loadAudioQueue(),
    miniPlayerDismissed: false,
  }));

  const audioStateRef = useRef(audioState);
  audioStateRef.current = audioState;
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;
  const chaptersRef = useRef(chapters);
  chaptersRef.current = chapters;
  const translationsRef = useRef(translations);
  translationsRef.current = translations;
  const tafsirsRef = useRef(tafsirs);
  tafsirsRef.current = tafsirs;

  const cancelTranslationSpeech = useCallback(() => {
    speechTokenRef.current += 1;
    previewOnlyRef.current = false;
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (speechTimeoutRef.current) {
      window.clearTimeout(speechTimeoutRef.current);
      speechTimeoutRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speech synthesis cancel errors
      }
    }
  }, []);

  // Persist playlist queue via centralized storageService
  useEffect(() => {
    storageService.saveAudioQueue(audioState.queue);
  }, [audioState.queue]);

  // Ensure persistent audio element
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    audioRef.current = audio;
    return () => {
      cancelTranslationSpeech();
      audio.pause();
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
      }
    };
  }, [cancelTranslationSpeech]);

  // Sync playbackRate with settings
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = workspace.settings.audioSpeed;
    }
  }, [workspace.settings.audioSpeed]);

  // Sleep timer interval
  useEffect(() => {
    if (!audioState.sleepEndsAt) return;
    const id = window.setInterval(() => {
      if (audioStateRef.current.sleepEndsAt && Date.now() >= audioStateRef.current.sleepEndsAt) {
        cancelTranslationSpeech();
        audioRef.current?.pause();
        setAudioState((prev) => ({
          ...prev,
          isPlaying: false,
          playingTranslationPhase: false,
          sleepTimerMinutes: null,
          sleepEndsAt: null,
        }));
        pushToast('Sleep timer ended — audio paused.', 'info');
      }
    }, 2000);
    return () => window.clearInterval(id);
  }, [audioState.sleepEndsAt, cancelTranslationSpeech, pushToast]);

  const getOfficialAyahTranslationText = useCallback(
    async (surahId: number, ayahNumber: number, translationId: number): Promise<string> => {
      const lang = workspaceRef.current.uiLanguage;
      const page = Math.floor((Math.max(1, ayahNumber) - 1) / 50) + 1;
      const cacheKey = `${surahId}_t${translationId}_p${page}_l${lang}`;
      const verseKey = `${surahId}:${ayahNumber}`;
      if (!chapterTransCacheRef.current[cacheKey]) {
        const res = await fetchChapterVerses(surahId, translationId, page, 50, lang);
        const map: Record<string, string> = {};
        for (const v of res.verses) {
          const raw =
            v.translations?.find((tr) => tr.resource_id === translationId)?.text ||
            v.translations?.[0]?.text ||
            '';
          map[v.verse_key] = stripHtmlTags(raw);
        }
        chapterTransCacheRef.current[cacheKey] = map;
      }
      return chapterTransCacheRef.current[cacheKey][verseKey] || '';
    },
    []
  );

  const speakOfflineBrowserFallback = useCallback(
    (cleanText: string, languageName: string, myToken: number, isPreview: boolean) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        if (!isPreview) void advanceAfterAyahRef.current(1);
        return;
      }

      const bcp47 = getSpeechBcp47ForLanguage(languageName);
      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = bcp47;
      const baseRate = workspaceRef.current.settings.audioSpeed || 1;
      utterance.rate = Math.max(0.6, Math.min(1.8, baseRate * 0.92));
      utterance.pitch = 0.88;

      try {
        const voices = window.speechSynthesis.getVoices();
        const preferred = pickMaleSystemSpeechVoice(voices, bcp47);
        if (preferred) {
          utterance.voice = preferred;
        }
      } catch {
        // Ignore getVoices restriction
      }

      const finishSpeech = () => {
        if (speechTokenRef.current !== myToken) return;
        if (speechTimeoutRef.current) {
          window.clearTimeout(speechTimeoutRef.current);
          speechTimeoutRef.current = null;
        }
        if (isPreview) {
          setPreviewingVoice(false);
          setAudioState((prev) => ({
            ...prev,
            isPlaying: false,
            isLoading: false,
            playingTranslationPhase: false,
          }));
        } else {
          void advanceAfterAyahRef.current(1);
        }
      };

      utterance.onend = finishSpeech;
      utterance.onerror = finishSpeech;

      const approxMs = Math.max(
        4000,
        Math.min(26000, Math.ceil((cleanText.length / 8) * 1000 / utterance.rate) + 2500)
      );
      speechTimeoutRef.current = window.setTimeout(finishSpeech, approxMs);

      setAudioState((prev) => ({
        ...prev,
        isPlaying: true,
        isLoading: false,
        playingTranslationPhase: true,
      }));
      window.speechSynthesis.speak(utterance);
    },
    []
  );

  const speakOfficialTranslationText = useCallback(
    async (
      surahId: number,
      ayahNumber: number,
      translationId: number,
      languageName: string,
      options: { previewOnly?: boolean } = {}
    ) => {
      const isPreview = Boolean(options.previewOnly);
      cancelTranslationSpeech();
      const myToken = speechTokenRef.current;
      previewOnlyRef.current = isPreview;

      const cleanText = await getOfficialAyahTranslationText(surahId, ayahNumber, translationId);
      if (speechTokenRef.current !== myToken) return;

      if (!cleanText) {
        if (isPreview) {
          setPreviewingVoice(false);
          pushToast('Translation text unavailable for preview.', 'info');
        } else {
          void advanceAfterAyahRef.current(1);
        }
        return;
      }

      const audio = audioRef.current;
      const controller = new AbortController();
      ttsAbortRef.current = controller;

      try {
        const { objectUrl } = await ttsService.fetchTranslationSpeechObjectUrl({
          text: cleanText,
          languageName,
          voiceName: translationVoiceRef.current,
          signal: controller.signal,
          bypassCooldown: isPreview,
        });

        if (speechTokenRef.current !== myToken || !audio) {
          URL.revokeObjectURL(objectUrl);
          return;
        }

        ttsAbortRef.current = null;
        if (activeObjectUrlRef.current && activeObjectUrlRef.current.startsWith('blob:')) {
          URL.revokeObjectURL(activeObjectUrlRef.current);
        }
        activeObjectUrlRef.current = objectUrl;
        audio.src = objectUrl;
        audio.playbackRate = workspaceRef.current.settings.audioSpeed || 1;
        await audio.play();
        setAudioState((prev) => ({
          ...prev,
          isPlaying: true,
          isLoading: false,
          playingTranslationPhase: true,
        }));
      } catch (err) {
        if (controller.signal.aborted || speechTokenRef.current !== myToken) {
          return;
        }
        ttsAbortRef.current = null;
        if (!ttsErrorToastShownRef.current || isPreview) {
          ttsErrorToastShownRef.current = true;
          const uiStrings = getUiStrings(workspaceRef.current.uiLanguage);
          const msg = isTtsQuotaError(err)
            ? uiStrings.listen.ttsQuotaReachedToast
            : uiStrings.listen.ttsFallbackToast;
          pushToast(msg, 'info');
        }
        speakOfflineBrowserFallback(cleanText, languageName, myToken, isPreview);
      } finally {
        if (isPreview) {
          setPreviewingVoice(false);
        }
      }
    },
    [cancelTranslationSpeech, getOfficialAyahTranslationText, pushToast, speakOfflineBrowserFallback]
  );

  const previewTranslationVoice = useCallback(async () => {
    const audio = audioRef.current;
    if (audio && !audio.paused) {
      audio.pause();
    }
    setPreviewingVoice(true);
    const translationId = workspaceRef.current.settings.translationId;
    const activeTrans = translationsRef.current.find((tr) => tr.id === translationId);
    const inferredLang =
      activeTrans?.language_name ||
      (isBengaliTranslationId(translationId, translationsRef.current) ? 'bengali' : 'english');
    const targetSurah = audioStateRef.current.surahId || 1;
    const targetAyah = audioStateRef.current.ayahNumber || 1;
    await speakOfficialTranslationText(targetSurah, targetAyah, translationId, inferredLang, {
      previewOnly: true,
    });
  }, [speakOfficialTranslationText]);

  const startTrackPlayback = useCallback(
    async (surahId: number, ayahNumber: number, reciterId: number, translationPhase: boolean) => {
      const audio = audioRef.current;
      if (!audio) return;

      cancelTranslationSpeech();
      const ch = chaptersRef.current.find((c) => c.id === surahId);
      const surahName = ch?.name_simple || `Surah ${surahId}`;
      const totalAyahs = ch?.verses_count || 7;

      setAudioState((prev) => ({
        ...prev,
        isLoading: true,
        surahId,
        surahName,
        ayahNumber,
        totalAyahs,
        reciterId,
        playingTranslationPhase: translationPhase,
        miniPlayerDismissed: false,
      }));

      try {
        if (translationPhase) {
          const translationId = workspaceRef.current.settings.translationId;
          const activeTrans = translationsRef.current.find((t) => t.id === translationId);
          const inferredLang =
            activeTrans?.language_name ||
            (isBengaliTranslationId(translationId, translationsRef.current) ? 'bengali' : 'english');
          const human = getHumanTranslationAudioUrl(inferredLang, surahId, ayahNumber);
          if (human) {
            audio.src = human.url;
            audio.playbackRate = workspaceRef.current.settings.audioSpeed;
            await audio.play();
            setAudioState((prev) => ({ ...prev, isPlaying: true, isLoading: false }));
          } else {
            audio.pause();
            await speakOfficialTranslationText(surahId, ayahNumber, translationId, inferredLang);
            return;
          }
        } else {
          if (
            audioTracksRef.current.length === 0 ||
            audioTracksMetaRef.current.surahId !== surahId ||
            audioTracksMetaRef.current.reciterId !== reciterId
          ) {
            audioTracksRef.current = await fetchChapterAudioFiles(reciterId, surahId);
            audioTracksMetaRef.current = { surahId, reciterId };
          }
          const track = audioTracksRef.current.find((a) => a.verse_key === `${surahId}:${ayahNumber}`);
          if (!track) {
            throw new Error(`Audio unavailable for ${surahId}:${ayahNumber}`);
          }
          const streamUrl = resolveAudioStreamUrl(
            track.url,
            surahId,
            ayahNumber,
            Boolean(workspaceRef.current.settings.dataSaverMode),
            reciterId
          );
          const cachedOrRemote = await storageService.getCachedAudioObjectUrl(streamUrl);
          if (activeObjectUrlRef.current && activeObjectUrlRef.current.startsWith('blob:')) {
            URL.revokeObjectURL(activeObjectUrlRef.current);
          }
          activeObjectUrlRef.current = cachedOrRemote.startsWith('blob:') ? cachedOrRemote : null;
          audio.src = cachedOrRemote;
          audio.playbackRate = workspaceRef.current.settings.audioSpeed;
          await audio.play();
          setAudioState((prev) => ({ ...prev, isPlaying: true, isLoading: false }));
        }

        // Save Last Listened SEPARATELY from Last Read
        setWorkspace((prev) => ({
          ...prev,
          lastListened: {
            surahId,
            surahName,
            ayahNumber,
            reciterId,
            timestampSec: 0,
            updatedAt: new Date().toISOString(),
          },
        }));

        // Update Media Session API
        if ('mediaSession' in navigator) {
          const reciter = reciters.find((r) => r.id === reciterId);
          navigator.mediaSession.metadata = new MediaMetadata({
            title: `${surahName} — Ayah ${ayahNumber}`,
            artist: translationPhase
              ? 'Noorayah Translation Audio'
              : reciter?.reciter_name || 'Quran Recitation',
            album: 'Noorayah Holy Quran',
            artwork: [
              { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
              { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            ],
          });
          navigator.mediaSession.playbackState = 'playing';
        }
      } catch (err) {
        setAudioState((prev) => ({ ...prev, isPlaying: false, isLoading: false }));
        if (!translationPhase) {
          pushToast(err instanceof Error ? err.message : 'Unable to play audio', 'error');
        } else {
          void advanceAfterAyahRef.current(1);
        }
      }
    },
    [cancelTranslationSpeech, pushToast, reciters, speakOfficialTranslationText]
  );

  const playSurahAyah = useCallback(
    async (surahId: number, ayahNumber: number = 1, overrideReciterId?: number) => {
      cancelTranslationSpeech();
      const reciterId = overrideReciterId ?? workspaceRef.current.settings.reciterId;
      if (overrideReciterId && overrideReciterId !== workspaceRef.current.settings.reciterId) {
        setWorkspace((prev) => ({
          ...prev,
          settings: { ...prev.settings, reciterId: overrideReciterId },
        }));
      }
      try {
        audioTracksRef.current = await fetchChapterAudioFiles(reciterId, surahId);
        audioTracksMetaRef.current = { surahId, reciterId };
        await startTrackPlayback(surahId, ayahNumber, reciterId, false);
      } catch (err) {
        setAudioState((prev) => ({ ...prev, isPlaying: false, isLoading: false }));
        pushToast(err instanceof Error ? err.message : 'Unable to load audio for playback', 'error');
      }
    },
    [cancelTranslationSpeech, pushToast, startTrackPlayback]
  );

  const advanceAfterAyah = useCallback(
    async (direction: 1 | -1 = 1) => {
      const st = audioStateRef.current;
      const ws = workspaceRef.current;

      // If Arabic just finished and Ayah + Translation mode is active, play translation meaning in chosen language
      if (direction === 1 && !st.playingTranslationPhase && ws.settings.playTranslationAudio) {
        await startTrackPlayback(st.surahId, st.ayahNumber, st.reciterId, true);
        return;
      }

      if (direction === 1 && st.repeatAyah) {
        await startTrackPlayback(st.surahId, st.ayahNumber, st.reciterId, false);
        return;
      }

      const nextNum = st.ayahNumber + direction;
      if (direction === 1 && st.repeatRange.enabled) {
        if (nextNum > st.repeatRange.to) {
          await startTrackPlayback(st.surahId, st.repeatRange.from, st.reciterId, false);
          return;
        }
      }

      if (nextNum >= 1 && nextNum <= st.totalAyahs) {
        await startTrackPlayback(st.surahId, nextNum, st.reciterId, false);
        return;
      }

      if (direction === 1) {
        try {
          // Check playlist queue first (supporting different Surahs and Reciters), then autoContinue
          const { next: nextQueued, rest } = popNextAudioQueueItem(st.queue);
          if (nextQueued) {
            setAudioState((prev) => ({ ...prev, queue: rest }));
            if (nextQueued.reciterId !== ws.settings.reciterId) {
              setWorkspace((prev) => ({
                ...prev,
                settings: { ...prev.settings, reciterId: nextQueued.reciterId },
              }));
            }
            audioTracksRef.current = await fetchChapterAudioFiles(nextQueued.reciterId, nextQueued.surahId);
            audioTracksMetaRef.current = { surahId: nextQueued.surahId, reciterId: nextQueued.reciterId };
            await startTrackPlayback(nextQueued.surahId, 1, nextQueued.reciterId, false);
            return;
          }
          if (st.autoContinue && st.surahId < 114) {
            const nextSurah = st.surahId + 1;
            audioTracksRef.current = await fetchChapterAudioFiles(st.reciterId, nextSurah);
            audioTracksMetaRef.current = { surahId: nextSurah, reciterId: st.reciterId };
            await startTrackPlayback(nextSurah, 1, st.reciterId, false);
            return;
          }
        } catch (err) {
          setAudioState((prev) => ({
            ...prev,
            isPlaying: false,
            isLoading: false,
            playingTranslationPhase: false,
          }));
          pushToast(err instanceof Error ? err.message : 'Unable to continue audio offline', 'error');
          return;
        }
      }

      setAudioState((prev) => ({ ...prev, isPlaying: false, playingTranslationPhase: false }));
    },
    [pushToast, startTrackPlayback]
  );

  advanceAfterAyahRef.current = advanceAfterAyah;

  // Wire audio ended + mediaSession action handlers
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const handleEnded = () => {
      if (previewOnlyRef.current) {
        previewOnlyRef.current = false;
        setAudioState((prev) => ({
          ...prev,
          isPlaying: false,
          isLoading: false,
          playingTranslationPhase: false,
        }));
        if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
        return;
      }
      void advanceAfterAyah(1);
    };
    const handlePause = () => {
      if (!audioStateRef.current.playingTranslationPhase) {
        setAudioState((prev) => ({ ...prev, isPlaying: false }));
        if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
      }
    };
    const handlePlay = () => {
      setAudioState((prev) => ({ ...prev, isPlaying: true }));
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
    };

    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('play', handlePlay);

    if ('mediaSession' in navigator) {
      navigator.mediaSession.setActionHandler('play', () => togglePlayPauseRef.current());
      navigator.mediaSession.setActionHandler('pause', () => {
        cancelTranslationSpeech();
        audio.pause();
      });
      navigator.mediaSession.setActionHandler('nexttrack', () => void advanceAfterAyah(1));
      navigator.mediaSession.setActionHandler('previoustrack', () => void advanceAfterAyah(-1));
    }

    return () => {
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('play', handlePlay);
    };
  }, [advanceAfterAyah, cancelTranslationSpeech]);

  const togglePlayPause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audioStateRef.current.isPlaying) {
      cancelTranslationSpeech();
      audio.pause();
      setAudioState((prev) => ({ ...prev, isPlaying: false, playingTranslationPhase: false }));
    } else if (audio.src && !audioStateRef.current.playingTranslationPhase) {
      setAudioState((prev) => ({ ...prev, miniPlayerDismissed: false }));
      void audio.play();
    } else {
      setAudioState((prev) => ({ ...prev, miniPlayerDismissed: false }));
      void playSurahAyah(audioStateRef.current.surahId, audioStateRef.current.ayahNumber);
    }
  }, [cancelTranslationSpeech, playSurahAyah]);
  togglePlayPauseRef.current = togglePlayPause;

  const pauseSurahAudio = useCallback(() => {
    cancelTranslationSpeech();
    const audio = audioRef.current;
    if (audio && !audio.paused) {
      audio.pause();
    }
    setAudioState((prev) => ({ ...prev, isPlaying: false, playingTranslationPhase: false }));
  }, [cancelTranslationSpeech]);

  const closeAudioPlayer = useCallback(() => {
    cancelTranslationSpeech();
    const audio = audioRef.current;
    if (audio && !audio.paused) {
      audio.pause();
    }
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'none';
    }
    setAudioState((prev) => ({
      ...prev,
      isPlaying: false,
      isLoading: false,
      playingTranslationPhase: false,
      sleepTimerMinutes: null,
      sleepEndsAt: null,
      miniPlayerDismissed: true,
    }));
  }, [cancelTranslationSpeech]);

  const playNextAyah = useCallback(() => {
    cancelTranslationSpeech();
    setAudioState((prev) => ({ ...prev, miniPlayerDismissed: false }));
    void advanceAfterAyah(1);
  }, [advanceAfterAyah, cancelTranslationSpeech]);

  const playPrevAyah = useCallback(() => {
    cancelTranslationSpeech();
    setAudioState((prev) => ({ ...prev, miniPlayerDismissed: false }));
    void advanceAfterAyah(-1);
  }, [advanceAfterAyah, cancelTranslationSpeech]);

  // Browser Notification Permission & Daily Reminder Scheduler
  const [notificationPermission, setNotificationPermission] = useState<BrowserNotificationPermission>(
    () => getBrowserNotificationPermission()
  );
  const lastNotifiedDateRef = useRef<string | null>(storageService.getLastReminderDate());

  const requestReminderNotifications = useCallback(async () => {
    const perm = await requestBrowserNotificationPermission();
    setNotificationPermission(perm);
    return perm;
  }, []);

  const sendTestReminder = useCallback(async () => {
    let perm = getBrowserNotificationPermission();
    if (perm === 'default') {
      perm = await requestBrowserNotificationPermission();
    }
    setNotificationPermission(perm);
    if (perm !== 'granted') return false;
    return dispatchDailyReminderNotification({
      uiLanguage: workspaceRef.current.uiLanguage,
      isTest: true,
    });
  }, []);

  useEffect(() => {
    const refreshPermission = () => setNotificationPermission(getBrowserNotificationPermission());
    document.addEventListener('visibilitychange', refreshPermission);
    window.addEventListener('focus', refreshPermission);
    return () => {
      document.removeEventListener('visibilitychange', refreshPermission);
      window.removeEventListener('focus', refreshPermission);
    };
  }, []);

  useEffect(() => {
    if (!workspace.settings.reminderEnabled) return;

    const checkAndNotify = () => {
      const perm = getBrowserNotificationPermission();
      setNotificationPermission(perm);
      if (perm !== 'granted') return;
      const now = new Date();
      const todayKey = getTodayDateKey(now);
      const shouldFire = shouldTriggerDailyReminder({
        reminderEnabled: workspaceRef.current.settings.reminderEnabled,
        reminderTime: workspaceRef.current.settings.reminderTime,
        lastNotifiedDate: lastNotifiedDateRef.current,
        now,
      });
      if (!shouldFire) return;
      lastNotifiedDateRef.current = todayKey;
      storageService.setLastReminderDate(todayKey);
      void dispatchDailyReminderNotification({
        uiLanguage: workspaceRef.current.uiLanguage,
        surahName: workspaceRef.current.lastRead.surahName,
      });
    };

    checkAndNotify();
    const id = window.setInterval(checkAndNotify, 30_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkAndNotify();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [workspace.settings.reminderEnabled, workspace.settings.reminderTime]);

  // Mutators
  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    if (patch.translationId !== undefined) {
      chapterTransCacheRef.current = {};
    }
    const normalizedPatch: Partial<UserSettings> =
      patch.audioSpeed !== undefined
        ? { ...patch, audioSpeed: normalizeAudioSpeed(patch.audioSpeed) }
        : patch;
    if (normalizedPatch.audioSpeed !== undefined && audioRef.current) {
      audioRef.current.playbackRate = normalizedPatch.audioSpeed;
    }
    setWorkspace((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...normalizedPatch },
    }));
    if (normalizedPatch.reciterId && normalizedPatch.reciterId !== audioStateRef.current.reciterId) {
      audioTracksRef.current = [];
      audioTracksMetaRef.current = { surahId: 0, reciterId: 0 };
      setAudioState((prev) => ({ ...prev, reciterId: normalizedPatch.reciterId! }));
    }
  }, []);

  const setTheme = useCallback((theme: ThemeMode) => {
    setWorkspace((prev) => ({ ...prev, theme }));
  }, []);

  const setUiLanguage = useCallback((uiLanguageInput: UiLanguage) => {
    const nextLang = normalizeUiLanguage(uiLanguageInput);
    chapterTransCacheRef.current = {};
    setWorkspace((prev) => {
      const synced = resolveSyncedEditionsForUiLanguage({
        nextLang,
        currentTranslationId: prev.settings.translationId,
        currentTafsirId: prev.settings.tafsirId,
        translations: translationsRef.current,
        tafsirs: tafsirsRef.current,
      });
      return {
        ...prev,
        uiLanguage: nextLang,
        settings: {
          ...prev.settings,
          translationId: synced.translationId,
          tafsirId: synced.tafsirId,
        },
      };
    });
  }, []);

  const completeOnboarding = useCallback(() => {
    setWorkspace((prev) => ({ ...prev, onboardingCompleted: true }));
  }, []);

  const dismissGuestBanner = useCallback(() => {
    setWorkspace((prev) => ({ ...prev, guestBannerDismissed: true }));
  }, []);

  const setAnalyticsOptIn = useCallback((analyticsOptIn: boolean) => {
    setWorkspace((prev) => ({ ...prev, analyticsOptIn }));
  }, []);

  const setCloudSyncEnabled = useCallback(
    (cloudSyncEnabled: boolean) => {
      setWorkspace((prev) => ({ ...prev, cloudSyncEnabled }));
      if (!cloudSyncEnabled) {
        lastMergedUidRef.current = null;
        setSyncStatus('local');
      } else if (user && isUserVerifiedForSync(user)) {
        lastMergedUidRef.current = user.uid;
        void refreshCloudMerge(user, { force: true });
      }
    },
    [user, refreshCloudMerge]
  );

  const updateLastRead = useCallback(
    (surahId: number, surahName: string, ayahNumber: number, pageNumber: number, juzNumber: number) => {
      setWorkspace((prev) => ({
        ...prev,
        lastRead: {
          surahId,
          surahName,
          ayahNumber,
          pageNumber,
          juzNumber,
          updatedAt: new Date().toISOString(),
        },
      }));
    },
    []
  );

  const toggleBookmark = useCallback(
    (surahId: number, surahName: string, ayahNumber: number) => {
      const verseKey = `${surahId}:${ayahNumber}`;
      const exists = workspaceRef.current.bookmarks.find((b) => b.verseKey === verseKey);
      if (exists) {
        setWorkspace((prev) => ({
          ...prev,
          bookmarks: prev.bookmarks.filter((b) => b.verseKey !== verseKey),
        }));
        if (user && isUserVerifiedForSync(user) && workspaceRef.current.cloudSyncEnabled) {
          void storageService.deleteBookmarkFromCloud(user.uid, verseKey);
        }
        pushToast('Bookmark removed', 'info');
      } else {
        const item: BookmarkItem = {
          id: verseKey,
          verseKey,
          surahId,
          ayahNumber,
          surahName,
          createdAt: new Date().toISOString(),
        };
        setWorkspace((prev) => ({ ...prev, bookmarks: [item, ...prev.bookmarks] }));
        if (user && isUserVerifiedForSync(user) && workspaceRef.current.cloudSyncEnabled) {
          void storageService.syncBookmarkToCloud(user.uid, item);
        }
        pushToast('Ayah bookmarked', 'success');
      }
    },
    [pushToast, user]
  );

  const setHighlight = useCallback(
    (surahId: number, ayahNumber: number, color: HighlightColor | null) => {
      const verseKey = `${surahId}:${ayahNumber}`;
      if (!color) {
        setWorkspace((prev) => ({
          ...prev,
          highlights: prev.highlights.filter((h) => h.verseKey !== verseKey),
        }));
        if (user && isUserVerifiedForSync(user) && workspaceRef.current.cloudSyncEnabled) {
          void storageService.deleteHighlightFromCloud(user.uid, verseKey);
        }
        return;
      }
      const now = new Date().toISOString();
      const item: HighlightItem = {
        id: verseKey,
        verseKey,
        surahId,
        ayahNumber,
        color,
        createdAt: now,
        updatedAt: now,
      };
      setWorkspace((prev) => ({
        ...prev,
        highlights: [item, ...prev.highlights.filter((h) => h.verseKey !== verseKey)],
      }));
      if (user && isUserVerifiedForSync(user) && workspaceRef.current.cloudSyncEnabled) {
        void storageService.syncHighlightToCloud(user.uid, item);
      }
    },
    [user]
  );

  const saveAyahNote = useCallback(
    (surahId: number, ayahNumber: number, text: string) => {
      const verseKey = `${surahId}:${ayahNumber}`;
      const trimmed = text.trim();
      if (!trimmed) {
        setWorkspace((prev) => ({
          ...prev,
          notes: prev.notes.filter((n) => n.verseKey !== verseKey),
        }));
        if (user && isUserVerifiedForSync(user) && workspaceRef.current.cloudSyncEnabled) {
          void storageService.deleteNoteFromCloud(user.uid, verseKey);
        }
        return;
      }
      const now = new Date().toISOString();
      const item: AyahNoteItem = {
        id: verseKey,
        verseKey,
        surahId,
        ayahNumber,
        text: trimmed.slice(0, 2000),
        createdAt: now,
        updatedAt: now,
      };
      setWorkspace((prev) => ({
        ...prev,
        notes: [item, ...prev.notes.filter((n) => n.verseKey !== verseKey)],
      }));
      if (user && isUserVerifiedForSync(user) && workspaceRef.current.cloudSyncEnabled) {
        void storageService.syncNoteToCloud(user.uid, item);
      }
      pushToast('Personal note saved', 'success');
    },
    [pushToast, user]
  );

  const setAyahStudyStatus = useCallback(
    (surahId: number, surahName: string, ayahNumber: number, status: AyahStudyStatus | null) => {
      const verseKey = `${surahId}:${ayahNumber}`;
      if (!status) {
        setWorkspace((prev) => ({
          ...prev,
          readLater: (prev.readLater || []).filter((item) => item.verseKey !== verseKey),
        }));
        if (user && isUserVerifiedForSync(user) && workspaceRef.current.cloudSyncEnabled) {
          void storageService.deleteReadLaterFromCloud(user.uid, verseKey);
        }
        pushToast('Removed from study list', 'info');
        return;
      }
      const now = new Date().toISOString();
      const existing = (workspaceRef.current.readLater || []).find((r) => r.verseKey === verseKey);
      const item: ReadLaterItem = {
        id: verseKey,
        verseKey,
        surahId,
        ayahNumber,
        surahName,
        status,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      setWorkspace((prev) => ({
        ...prev,
        readLater: [item, ...(prev.readLater || []).filter((r) => r.verseKey !== verseKey)],
      }));
      if (user && isUserVerifiedForSync(user) && workspaceRef.current.cloudSyncEnabled) {
        void storageService.syncReadLaterToCloud(user.uid, item);
      }
      pushToast(
        status === 'understood' ? 'Marked as Understood' : 'Saved to Read Later',
        'success'
      );
    },
    [pushToast, user]
  );

  const submitErrorReport = useCallback(
    (
      verseKey: string,
      translationId: number,
      description: string,
      options?: {
        reportKind?: 'text_error' | 'wrong_level';
        sourceId?: string;
        sourceTitle?: string;
        reportedLevel?: number;
      }
    ) => {
      const trimmed = description.trim();
      if (trimmed.length < 5) {
        pushToast('Please enter at least 5 characters describing the issue.', 'error');
        return;
      }
      const report: ErrorReportItem = {
        id: `rep_${Date.now()}`,
        verseKey,
        translationId,
        description: trimmed.slice(0, 1000),
        status: 'submitted',
        createdAt: new Date().toISOString(),
        reportKind: options?.reportKind || 'text_error',
        sourceId: options?.sourceId,
        sourceTitle: options?.sourceTitle,
        reportedLevel: options?.reportedLevel,
      };
      setWorkspace((prev) => ({
        ...prev,
        errorReports: [report, ...prev.errorReports],
      }));
      if (user && isUserVerifiedForSync(user)) {
        void storageService.syncErrorReportToCloud(user.uid, report);
      }
      pushToast('Report saved. Thank you for helping keep the text accurate.', 'success');
    },
    [pushToast, user]
  );

  const setRoutinePlan = useCallback((planType: RoutinePlanType, targetPerDay: number, totalDays: number) => {
    setWorkspace((prev) => ({
      ...prev,
      routine: {
        ...prev.routine,
        planType,
        targetPerDay: Math.max(1, targetPerDay),
        totalDays: Math.max(1, totalDays),
      },
    }));
  }, []);

  const markRoutineTodayComplete = useCallback(
    (units?: number) => {
      const todayKey = getTodayDateKey();
      const targetUnits = units ?? workspaceRef.current.routine.targetPerDay;
      const nextRoutine = applyRoutineCompletion(workspaceRef.current.routine, targetUnits, todayKey);
      const log = {
        id: todayKey,
        dateKey: todayKey,
        unitsCompleted: targetUnits,
        planType: workspaceRef.current.routine.planType,
        createdAt: new Date().toISOString(),
      };
      setWorkspace((prev) => ({
        ...prev,
        routine: nextRoutine,
        routineLogs: [log, ...prev.routineLogs.filter((l) => l.dateKey !== todayKey)],
      }));
      if (user && isUserVerifiedForSync(user) && workspaceRef.current.cloudSyncEnabled) {
        void storageService.syncRoutineLogToCloud(user.uid, log);
      }
      pushToast('Alhamdulillah — today’s routine logged.', 'success');
    },
    [pushToast, user]
  );

  const openSurahAtAyah = useCallback((surahId: number, ayahNumber: number = 1) => {
    setSelectedSurahId(surahId);
    setTargetScrollAyah(ayahNumber);
    setActiveTab('read');
  }, []);

  const clearTargetScrollAyah = useCallback(() => {
    setTargetScrollAyah(null);
  }, []);

  const downloadSurahAudio = useCallback(
    async (surahId: number) => {
      const reciterId = workspaceRef.current.settings.reciterId;
      const isDataSaver = Boolean(workspaceRef.current.settings.dataSaverMode);
      const ch = chaptersRef.current.find((c) => c.id === surahId);
      const surahName = ch?.name_simple || `Surah ${surahId}`;
      setDownloadingSurahId(surahId);
      setDownloadProgress(0);
      try {
        const files = await fetchChapterAudioFiles(reciterId, surahId);
        const urls = files.map((f) => {
          const { ayahNumber } = parseVerseKey(f.verse_key);
          return resolveAudioStreamUrl(f.url, surahId, ayahNumber, isDataSaver, reciterId);
        });
        await storageService.downloadSurahAudioOffline(surahId, reciterId, surahName, urls, (done, total) => {
          setDownloadProgress(Math.round((done / Math.max(1, total)) * 100));
        });
        setOfflineAudioList(storageService.getOfflineAudioList());
        pushToast(`${surahName} saved for offline listening.`, 'success');
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Offline download failed', 'error');
      } finally {
        setDownloadingSurahId(null);
        setDownloadProgress(0);
      }
    },
    [pushToast]
  );

  const deleteOfflineSurah = useCallback(
    async (surahId: number, reciterId: number) => {
      try {
        const files = await fetchChapterAudioFiles(reciterId, surahId);
        const urlsToClear = files.flatMap((f) => {
          const { ayahNumber } = parseVerseKey(f.verse_key);
          return [
            resolveAudioStreamUrl(f.url, surahId, ayahNumber, false, reciterId),
            resolveAudioStreamUrl(f.url, surahId, ayahNumber, true, reciterId),
          ];
        });
        const updated = await storageService.deleteOfflineSurahAudio(
          surahId,
          reciterId,
          urlsToClear
        );
        setOfflineAudioList(updated);
        pushToast('Offline audio removed.', 'info');
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Could not delete audio', 'error');
      }
    },
    [pushToast]
  );

  const clearOfflineAudioState = useCallback(() => {
    setOfflineAudioList([]);
  }, []);

  const restoreWorkspaceSnapshot = useCallback((nextWorkspace: GuestWorkspace) => {
    setWorkspace(nextWorkspace);
  }, []);

  const signOutUser = useCallback(async () => {
    await signOutAccount();
    pushToast('Signed out. Local guest mode remains active.', 'info');
  }, [pushToast]);

  const deleteAccountAndAllData = useCallback(async () => {
    try {
      if (user) {
        await storageService.deleteAllCloudUserData(user.uid);
        await deleteFirebaseAuthUser();
      }
      storageService.clearLocalWorkspace();
      driveSyncService.saveLastSyncMeta(null);
      await storageService.clearAppCaches({ includeOfflineAudio: true });
      setWorkspace(createDefaultWorkspace());
      setOfflineAudioList([]);
      pushToast('Your account and all saved data have been deleted.', 'info');
    } catch (err) {
      pushToast(
        err instanceof Error
          ? err.message
          : 'Please sign in again briefly to confirm account deletion.',
        'error'
      );
    }
  }, [pushToast, user]);

  const value = useMemo<AppContextValue>(
    () => ({
      workspace,
      activeTab,
      setActiveTab,
      chapters,
      juzs,
      translations,
      tafsirs,
      reciters,
      metadataLoading,
      loadJuzsCatalog,
      loadTranslationsCatalog,
      loadTafsirsCatalog,
      loadRecitersCatalog,
      user,
      authReady,
      isVerified,
      isAdmin,
      syncStatus,
      authModalOpen,
      setAuthModalOpen,
      mosqueModalOpen,
      setMosqueModalOpen,
      methodologyModalOpen,
      setMethodologyModalOpen,
      adminSourcesOpen,
      setAdminSourcesOpen,
      scholarlySources,
      loadScholarlySourcesCatalog,
      refreshScholarlySourcesFromCloud,
      toasts,
      pushToast,
      updateSettings,
      setTheme,
      setUiLanguage,
      notificationPermission,
      requestReminderNotifications,
      sendTestReminder,
      completeOnboarding,
      dismissGuestBanner,
      setAnalyticsOptIn,
      setCloudSyncEnabled,
      updateLastRead,
      toggleBookmark,
      setHighlight,
      saveAyahNote,
      setAyahStudyStatus,
      submitErrorReport,
      setRoutinePlan,
      markRoutineTodayComplete,
      selectedSurahId,
      setSelectedSurahId,
      targetScrollAyah,
      openSurahAtAyah,
      clearTargetScrollAyah,
      audioState,
      playSurahAyah,
      togglePlayPause,
      pauseSurahAudio,
      closeAudioPlayer,
      playNextAyah,
      playPrevAyah,
      setAudioRepeatAyah: (val) => setAudioState((p) => ({ ...p, repeatAyah: val })),
      setAudioRepeatRange: (range) => setAudioState((p) => ({ ...p, repeatRange: range })),
      setAudioAutoContinue: (val) => setAudioState((p) => ({ ...p, autoContinue: val })),
      setSleepTimer: (minutes) =>
        setAudioState((p) => ({
          ...p,
          sleepTimerMinutes: minutes,
          sleepEndsAt: minutes ? Date.now() + minutes * 60_000 : null,
        })),
      addToAudioQueue: (surahId, reciterId) =>
        setAudioState((p) => ({
          ...p,
          queue: addAudioQueueItem(
            p.queue,
            surahId,
            reciterId ?? workspaceRef.current.settings.reciterId
          ),
        })),
      removeFromAudioQueue: (itemId) =>
        setAudioState((p) => ({
          ...p,
          queue: removeAudioQueueItem(p.queue, itemId),
        })),
      moveAudioQueueItem: (itemId, direction) =>
        setAudioState((p) => ({
          ...p,
          queue: reorderAudioQueueItem(p.queue, itemId, direction),
        })),
      clearAudioQueue: () =>
        setAudioState((p) => ({
          ...p,
          queue: [],
        })),
      playQueueItemNow: async (itemId) => {
        const target = audioStateRef.current.queue.find((q) => q.id === itemId);
        if (!target) return;
        setAudioState((p) => ({
          ...p,
          queue: removeAudioQueueItem(p.queue, itemId),
        }));
        await playSurahAyah(target.surahId, 1, target.reciterId);
      },
      translationVoice,
      setTranslationVoice,
      previewingVoice,
      previewTranslationVoice,
      offlineAudioList,
      downloadingSurahId,
      downloadProgress,
      downloadSurahAudio,
      deleteOfflineSurah,
      clearOfflineAudioState,
      signOutUser,
      deleteAccountAndAllData,
      refreshCloudMerge,
      restoreWorkspaceSnapshot,
    }),
    [
      workspace,
      activeTab,
      chapters,
      juzs,
      translations,
      tafsirs,
      reciters,
      metadataLoading,
      loadJuzsCatalog,
      loadTranslationsCatalog,
      loadTafsirsCatalog,
      loadRecitersCatalog,
      user,
      authReady,
      isVerified,
      isAdmin,
      syncStatus,
      authModalOpen,
      mosqueModalOpen,
      methodologyModalOpen,
      adminSourcesOpen,
      scholarlySources,
      loadScholarlySourcesCatalog,
      refreshScholarlySourcesFromCloud,
      toasts,
      pushToast,
      updateSettings,
      setTheme,
      setUiLanguage,
      notificationPermission,
      requestReminderNotifications,
      sendTestReminder,
      completeOnboarding,
      dismissGuestBanner,
      setAnalyticsOptIn,
      setCloudSyncEnabled,
      updateLastRead,
      toggleBookmark,
      setHighlight,
      saveAyahNote,
      setAyahStudyStatus,
      submitErrorReport,
      setRoutinePlan,
      markRoutineTodayComplete,
      selectedSurahId,
      targetScrollAyah,
      openSurahAtAyah,
      clearTargetScrollAyah,
      audioState,
      playSurahAyah,
      togglePlayPause,
      pauseSurahAudio,
      closeAudioPlayer,
      playNextAyah,
      playPrevAyah,
      translationVoice,
      setTranslationVoice,
      previewingVoice,
      previewTranslationVoice,
      offlineAudioList,
      downloadingSurahId,
      downloadProgress,
      downloadSurahAudio,
      deleteOfflineSurah,
      clearOfflineAudioState,
      signOutUser,
      deleteAccountAndAllData,
      refreshCloudMerge,
      restoreWorkspaceSnapshot,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
