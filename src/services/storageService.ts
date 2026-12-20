import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { clearPendingEmailLink, db, handleFirestoreError, OperationType } from './firebase';
import {
  normalizeAudioSpeed,
  normalizeUiLanguage,
  pruneLocalStorageCacheByPrefix,
  resolveQuranAudioUrl,
} from '../utils/quranHelpers';
import {
  normalizeMaleVoiceName,
  type MaleTranslationVoiceId,
} from '../utils/ttsHelpers';
import type {
  AudioQueueItem,
  AyahNoteItem,
  BookmarkItem,
  CacheStorageBreakdown,
  ErrorReportItem,
  GuestWorkspace,
  HighlightItem,
  OfflineMutationItem,
  OfflineSurahAudioMeta,
  ReadLaterItem,
  RoutineLogItem,
} from '../types/quran';

const LOCAL_WORKSPACE_KEY = 'noorayah_workspace_v1';
const OFFLINE_AUDIO_META_KEY = 'noorayah_offline_audio_meta_v1';
const AUDIO_QUEUE_KEY = 'noorayah_audio_queue_v1';
const TRANSLATION_VOICE_KEY = 'noorayah_translation_voice_v1';
const OFFLINE_MUTATION_QUEUE_KEY = 'noorayah_offline_mutation_queue_v1';
const AUDIO_CACHE_NAME = 'noorayah-surah-audio-v1';

export function createDefaultWorkspace(): GuestWorkspace {
  const today = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();
  return {
    uiLanguage: 'en',
    theme: 'light',
    onboardingCompleted: false,
    guestBannerDismissed: false,
    analyticsOptIn: false,
    cloudSyncEnabled: false,
    settings: {
      arabicFontSize: 30,
      translationFontSize: 16,
      lineSpacing: 1.9,
      scriptStyle: 'uthmani',
      showTranslation: true,
      showTajweed: false,
      translationId: 161, // Bengali Taisirul Quran default
      tafsirId: 166, // Bengali Tafsir Abu Bakr Zakaria default
      reciterId: 7, // Mishari Rashid al-Afasy
      readingViewMode: 'ayah',
      audioSpeed: 1,
      playTranslationAudio: false,
      dataSaverMode: false,
      streaksEnabled: false,
      reminderEnabled: false,
      reminderTime: '06:30',
    },
    lastRead: {
      surahId: 1,
      surahName: 'Al-Fatihah',
      ayahNumber: 1,
      pageNumber: 1,
      juzNumber: 1,
      updatedAt: nowIso,
    },
    lastListened: {
      surahId: 1,
      surahName: 'Al-Fatihah',
      ayahNumber: 1,
      reciterId: 7,
      timestampSec: 0,
      updatedAt: nowIso,
    },
    routine: {
      planType: 'khatam_30',
      targetPerDay: 1,
      totalDays: 30,
      startDate: today,
      completedUnitsTotal: 0,
      lastCompletedDate: null,
      currentStreak: 0,
    },
    bookmarks: [],
    highlights: [],
    notes: [],
    readLater: [],
    routineLogs: [],
    errorReports: [],
  };
}

function toSafeDocId(verseKey: string): string {
  return verseKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

export const storageService = {
  loadLocalWorkspace(): GuestWorkspace {
    const fallback = createDefaultWorkspace();
    try {
      const raw = window.localStorage.getItem(LOCAL_WORKSPACE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Partial<GuestWorkspace>;
      const normalizedLang = normalizeUiLanguage(parsed.uiLanguage);
      const mergedSettings = { ...fallback.settings, ...(parsed.settings ?? {}) };
      if (!Number.isFinite(mergedSettings.translationId) || mergedSettings.translationId <= 0) {
        mergedSettings.translationId = fallback.settings.translationId;
      }
      if (!Number.isFinite(mergedSettings.tafsirId) || mergedSettings.tafsirId <= 0) {
        mergedSettings.tafsirId = fallback.settings.tafsirId;
      }
      mergedSettings.audioSpeed = normalizeAudioSpeed(mergedSettings.audioSpeed);
      return {
        ...fallback,
        ...parsed,
        uiLanguage: normalizedLang,
        settings: mergedSettings,
        lastRead: { ...fallback.lastRead, ...(parsed.lastRead ?? {}) },
        lastListened: { ...fallback.lastListened, ...(parsed.lastListened ?? {}) },
        routine: { ...fallback.routine, ...(parsed.routine ?? {}) },
        bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
        highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
        notes: Array.isArray(parsed.notes) ? parsed.notes : [],
        readLater: Array.isArray(parsed.readLater) ? parsed.readLater : [],
        routineLogs: Array.isArray(parsed.routineLogs) ? parsed.routineLogs : [],
        errorReports: Array.isArray(parsed.errorReports) ? parsed.errorReports : [],
        cloudSyncEnabled: Boolean(parsed.cloudSyncEnabled),
      };
    } catch {
      return fallback;
    }
  },

  saveLocalWorkspace(workspace: GuestWorkspace): void {
    const serialized = JSON.stringify(workspace);
    try {
      window.localStorage.setItem(LOCAL_WORKSPACE_KEY, serialized);
    } catch {
      try {
        pruneLocalStorageCacheByPrefix('noorayah_api_cache_v1_', 0, 50);
        window.localStorage.setItem(LOCAL_WORKSPACE_KEY, serialized);
      } catch {
        // Ignore storage quota errors if device storage is completely full
      }
    }
  },

  clearLocalWorkspace(): void {
    try {
      window.localStorage.removeItem(LOCAL_WORKSPACE_KEY);
      window.localStorage.removeItem(OFFLINE_AUDIO_META_KEY);
      window.localStorage.removeItem(AUDIO_QUEUE_KEY);
      window.localStorage.removeItem(TRANSLATION_VOICE_KEY);
      clearPendingEmailLink();
    } catch {
      // Ignore
    }
  },

  loadAudioQueue(): AudioQueueItem[] {
    try {
      const raw = window.localStorage.getItem(AUDIO_QUEUE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item): item is AudioQueueItem =>
          Boolean(
            item &&
              typeof item.id === 'string' &&
              typeof item.surahId === 'number' &&
              typeof item.reciterId === 'number'
          )
      );
    } catch {
      return [];
    }
  },

  saveAudioQueue(queue: AudioQueueItem[]): void {
    try {
      window.localStorage.setItem(AUDIO_QUEUE_KEY, JSON.stringify(queue));
    } catch {
      // Ignore storage quota errors
    }
  },

  getTranslationVoice(): MaleTranslationVoiceId {
    try {
      return normalizeMaleVoiceName(window.localStorage.getItem(TRANSLATION_VOICE_KEY));
    } catch {
      return normalizeMaleVoiceName();
    }
  },

  saveTranslationVoice(voice: MaleTranslationVoiceId): void {
    try {
      window.localStorage.setItem(TRANSLATION_VOICE_KEY, normalizeMaleVoiceName(voice));
    } catch {
      // Ignore storage quota errors
    }
  },

  getLastReminderDate(): string | null {
    try {
      return window.localStorage.getItem('noorayah_last_reminder_date');
    } catch {
      return null;
    }
  },

  setLastReminderDate(dateKey: string): void {
    try {
      window.localStorage.setItem('noorayah_last_reminder_date', dateKey);
    } catch {
      // Ignore
    }
  },

  exportWorkspaceJson(workspace: GuestWorkspace): string {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        app: 'Noorayah',
        data: workspace,
      },
      null,
      2
    );
  },

  // --- Cloud Firestore Sync ---
  async loadCloudWorkspace(uid: string): Promise<Partial<GuestWorkspace> | null> {
    const userPath = `users/${uid}`;
    let userSnap;
    try {
      userSnap = await getDoc(doc(db, 'users', uid));
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, userPath);
    }

    if (!userSnap.exists()) {
      return null;
    }

    const data = userSnap.data();

    const loadSubcollection = async <T>(sub: string): Promise<T[]> => {
      const subPath = `users/${uid}/${sub}`;
      try {
        const q = query(
          collection(db, 'users', uid, sub),
          where('ownerId', '==', uid),
          limit(200)
        );
        const snap = await getDocs(q);
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as unknown as T);
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, subPath);
      }
    };

    const [bookmarks, highlights, notes, readLater, routineLogs, errorReports] = await Promise.all([
      loadSubcollection<BookmarkItem>('bookmarks'),
      loadSubcollection<HighlightItem>('highlights'),
      loadSubcollection<AyahNoteItem>('notes'),
      loadSubcollection<ReadLaterItem>('readLater'),
      loadSubcollection<RoutineLogItem>('routineLogs'),
      loadSubcollection<ErrorReportItem>('errorReports'),
    ]);

    return {
      uiLanguage: data.uiLanguage,
      theme: data.theme,
      onboardingCompleted: data.onboardingCompleted,
      analyticsOptIn: data.analyticsOptIn,
      cloudSyncEnabled: Boolean(data.cloudSyncEnabled),
      settings: data.settings,
      lastRead: data.lastRead,
      lastListened: data.lastListened,
      routine: data.routine,
      bookmarks,
      highlights,
      notes,
      readLater,
      routineLogs,
      errorReports,
    };
  },

  async saveCloudWorkspaceDoc(uid: string, workspace: GuestWorkspace): Promise<void> {
    const userRef = doc(db, 'users', uid);
    const userPath = `users/${uid}`;

    const sanitizedSettings = {
      arabicFontSize: workspace.settings.arabicFontSize,
      translationFontSize: workspace.settings.translationFontSize,
      lineSpacing: workspace.settings.lineSpacing,
      scriptStyle: workspace.settings.scriptStyle,
      showTranslation: workspace.settings.showTranslation,
      showTajweed: workspace.settings.showTajweed,
      translationId: workspace.settings.translationId,
      tafsirId: workspace.settings.tafsirId,
      reciterId: workspace.settings.reciterId,
      readingViewMode: workspace.settings.readingViewMode,
      audioSpeed: workspace.settings.audioSpeed,
      playTranslationAudio: workspace.settings.playTranslationAudio,
      dataSaverMode: Boolean(workspace.settings.dataSaverMode),
      streaksEnabled: workspace.settings.streaksEnabled,
      reminderEnabled: workspace.settings.reminderEnabled,
      reminderTime: workspace.settings.reminderTime,
    };

    const sanitizedLastRead = {
      surahId: workspace.lastRead.surahId,
      surahName: workspace.lastRead.surahName.slice(0, 100),
      ayahNumber: workspace.lastRead.ayahNumber,
      pageNumber: workspace.lastRead.pageNumber,
      juzNumber: workspace.lastRead.juzNumber,
      updatedAt: workspace.lastRead.updatedAt,
    };

    const sanitizedLastListened = {
      surahId: workspace.lastListened.surahId,
      surahName: workspace.lastListened.surahName.slice(0, 100),
      ayahNumber: workspace.lastListened.ayahNumber,
      reciterId: workspace.lastListened.reciterId,
      timestampSec: workspace.lastListened.timestampSec,
      updatedAt: workspace.lastListened.updatedAt,
    };

    const sanitizedRoutine = {
      planType: workspace.routine.planType,
      targetPerDay: workspace.routine.targetPerDay,
      totalDays: workspace.routine.totalDays,
      startDate: workspace.routine.startDate,
      completedUnitsTotal: workspace.routine.completedUnitsTotal,
      lastCompletedDate: workspace.routine.lastCompletedDate,
      currentStreak: workspace.routine.currentStreak,
    };

    try {
      const existing = await getDoc(userRef);
      if (!existing.exists()) {
        await setDoc(userRef, {
          ownerId: uid,
          uiLanguage: workspace.uiLanguage,
          theme: workspace.theme,
          onboardingCompleted: workspace.onboardingCompleted,
          analyticsOptIn: workspace.analyticsOptIn,
          cloudSyncEnabled: Boolean(workspace.cloudSyncEnabled),
          settings: sanitizedSettings,
          lastRead: sanitizedLastRead,
          lastListened: sanitizedLastListened,
          routine: sanitizedRoutine,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(userRef, {
          uiLanguage: workspace.uiLanguage,
          theme: workspace.theme,
          onboardingCompleted: workspace.onboardingCompleted,
          analyticsOptIn: workspace.analyticsOptIn,
          cloudSyncEnabled: Boolean(workspace.cloudSyncEnabled),
          settings: sanitizedSettings,
          lastRead: sanitizedLastRead,
          lastListened: sanitizedLastListened,
          routine: sanitizedRoutine,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, userPath);
    }
  },

  async syncBookmarkToCloud(uid: string, bookmark: BookmarkItem): Promise<void> {
    const id = toSafeDocId(bookmark.verseKey);
    const path = `users/${uid}/bookmarks/${id}`;
    try {
      await setDoc(doc(db, 'users', uid, 'bookmarks', id), {
        ownerId: uid,
        verseKey: bookmark.verseKey,
        surahId: bookmark.surahId,
        ayahNumber: bookmark.ayahNumber,
        surahName: bookmark.surahName.slice(0, 100),
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  },

  async deleteBookmarkFromCloud(uid: string, verseKey: string): Promise<void> {
    const id = toSafeDocId(verseKey);
    const path = `users/${uid}/bookmarks/${id}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'bookmarks', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },

  async syncHighlightToCloud(uid: string, item: HighlightItem): Promise<void> {
    const id = toSafeDocId(item.verseKey);
    const path = `users/${uid}/highlights/${id}`;
    const ref = doc(db, 'users', uid, 'highlights', id);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ownerId: uid,
          verseKey: item.verseKey,
          surahId: item.surahId,
          ayahNumber: item.ayahNumber,
          color: item.color,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          color: item.color,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async deleteHighlightFromCloud(uid: string, verseKey: string): Promise<void> {
    const id = toSafeDocId(verseKey);
    const path = `users/${uid}/highlights/${id}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'highlights', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },

  async syncNoteToCloud(uid: string, item: AyahNoteItem): Promise<void> {
    const id = toSafeDocId(item.verseKey);
    const path = `users/${uid}/notes/${id}`;
    const ref = doc(db, 'users', uid, 'notes', id);
    const trimmed = item.text.trim().slice(0, 2000);
    if (!trimmed) return;
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ownerId: uid,
          verseKey: item.verseKey,
          surahId: item.surahId,
          ayahNumber: item.ayahNumber,
          text: trimmed,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          text: trimmed,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async deleteNoteFromCloud(uid: string, verseKey: string): Promise<void> {
    const id = toSafeDocId(verseKey);
    const path = `users/${uid}/notes/${id}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'notes', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },

  async syncRoutineLogToCloud(uid: string, log: RoutineLogItem): Promise<void> {
    const id = toSafeDocId(log.dateKey);
    const path = `users/${uid}/routineLogs/${id}`;
    const ref = doc(db, 'users', uid, 'routineLogs', id);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ownerId: uid,
          dateKey: log.dateKey,
          unitsCompleted: Math.max(1, Math.min(604, Math.floor(log.unitsCompleted))),
          planType: log.planType,
          createdAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          unitsCompleted: Math.max(1, Math.min(604, Math.floor(log.unitsCompleted))),
          planType: log.planType,
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async syncReadLaterToCloud(uid: string, item: ReadLaterItem): Promise<void> {
    const id = toSafeDocId(item.verseKey);
    const path = `users/${uid}/readLater/${id}`;
    const ref = doc(db, 'users', uid, 'readLater', id);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ownerId: uid,
          verseKey: item.verseKey,
          surahId: item.surahId,
          ayahNumber: item.ayahNumber,
          surahName: item.surahName.slice(0, 100),
          status: item.status,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          status: item.status,
          surahName: item.surahName.slice(0, 100),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async deleteReadLaterFromCloud(uid: string, verseKey: string): Promise<void> {
    const id = toSafeDocId(verseKey);
    const path = `users/${uid}/readLater/${id}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'readLater', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },

  async syncErrorReportToCloud(uid: string, report: ErrorReportItem): Promise<void> {
    const id = toSafeDocId(report.id);
    const path = `users/${uid}/errorReports/${id}`;
    const desc = report.description.trim().slice(0, 1000);
    if (desc.length < 5) return;
    const payload: Record<string, unknown> = {
      ownerId: uid,
      verseKey: report.verseKey,
      translationId: report.translationId,
      description: desc,
      status: 'submitted',
      createdAt: serverTimestamp(),
    };
    if (report.reportKind) payload.reportKind = report.reportKind;
    if (report.sourceId) payload.sourceId = report.sourceId.slice(0, 128);
    if (report.sourceTitle) payload.sourceTitle = report.sourceTitle.slice(0, 200);
    if (typeof report.reportedLevel === 'number') payload.reportedLevel = report.reportedLevel;
    try {
      await setDoc(doc(db, 'users', uid, 'errorReports', id), payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  },

  async deleteAllCloudUserData(uid: string): Promise<void> {
    const subcollections = [
      'bookmarks',
      'highlights',
      'notes',
      'readLater',
      'routineLogs',
      'errorReports',
      'blockedUsers',
    ];
    for (const sub of subcollections) {
      while (true) {
        const q = query(
          collection(db, 'users', uid, sub),
          where('ownerId', '==', uid),
          limit(200)
        );
        const snap = await getDocs(q);
        if (snap.empty) break;
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
        if (snap.size < 200) break;
      }
    }
    try {
      while (true) {
        const followsSnap = await getDocs(
          query(collection(db, 'qiratFollows'), where('ownerId', '==', uid), limit(200))
        );
        if (followsSnap.empty) break;
        const batch = writeBatch(db);
        followsSnap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
        if (followsSnap.size < 200) break;
      }
    } catch {
      // Ignore if user never used Qirat follows
    }
    try {
      await deleteDoc(doc(db, 'qiratProfiles', uid));
    } catch {
      // Ignore if user has no Qirat profile
    }
    try {
      await deleteDoc(doc(db, 'users', uid));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
    }
  },

  // --- Offline Audio Cache (CacheStorage + Local Metadata) ---
  getOfflineAudioList(): OfflineSurahAudioMeta[] {
    try {
      const raw = window.localStorage.getItem(OFFLINE_AUDIO_META_KEY);
      if (!raw) return [];
      const list = JSON.parse(raw) as OfflineSurahAudioMeta[];
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  },

  saveOfflineAudioList(list: OfflineSurahAudioMeta[]): void {
    try {
      window.localStorage.setItem(OFFLINE_AUDIO_META_KEY, JSON.stringify(list));
    } catch {
      // Ignore
    }
  },

  async downloadSurahAudioOffline(
    surahId: number,
    reciterId: number,
    surahName: string,
    audioUrls: string[],
    onProgress?: (done: number, total: number) => void
  ): Promise<OfflineSurahAudioMeta> {
    if (typeof caches === 'undefined') {
      throw new Error('Offline audio cache is unavailable in this browser.');
    }
    const cache = await caches.open(AUDIO_CACHE_NAME);
    let totalBytes = 0;
    let downloadedCount = 0;
    let failedCount = 0;
    const total = audioUrls.length;
    for (let i = 0; i < total; i++) {
      const fullUrl = resolveQuranAudioUrl(audioUrls[i]);
      try {
        const res = await fetch(fullUrl);
        if (res.ok) {
          const clone = res.clone();
          const blob = await res.blob();
          totalBytes += blob.size;
          await cache.put(fullUrl, clone);
          downloadedCount++;
        } else {
          failedCount++;
        }
      } catch {
        failedCount++;
      }
      onProgress?.(i + 1, total);
    }

    if (total > 0 && (downloadedCount === 0 || failedCount > 0)) {
      throw new Error(
        `Offline audio download incomplete (${downloadedCount}/${total} tracks cached). Check your connection and try again.`
      );
    }

    const meta: OfflineSurahAudioMeta = {
      surahId,
      reciterId,
      surahName,
      ayahCount: downloadedCount,
      bytes: totalBytes,
      downloadedAt: new Date().toISOString(),
    };
    const existing = this.getOfflineAudioList().filter(
      (m) => !(m.surahId === surahId && m.reciterId === reciterId)
    );
    const updated = [meta, ...existing];
    this.saveOfflineAudioList(updated);
    return meta;
  },

  async deleteOfflineSurahAudio(
    surahId: number,
    reciterId: number,
    audioUrls: string[]
  ): Promise<OfflineSurahAudioMeta[]> {
    if (typeof caches !== 'undefined') {
      const cache = await caches.open(AUDIO_CACHE_NAME);
      for (const raw of audioUrls) {
        await cache.delete(resolveQuranAudioUrl(raw));
      }
    }
    const updated = this.getOfflineAudioList().filter(
      (m) => !(m.surahId === surahId && m.reciterId === reciterId)
    );
    this.saveOfflineAudioList(updated);
    return updated;
  },

  async getCachedAudioObjectUrl(rawUrl: string): Promise<string> {
    const fullUrl = resolveQuranAudioUrl(rawUrl);
    if (typeof caches === 'undefined') return fullUrl;
    try {
      const cache = await caches.open(AUDIO_CACHE_NAME);
      const match = await cache.match(fullUrl);
      if (match) {
        const blob = await match.blob();
        return URL.createObjectURL(blob);
      }
    } catch {
      // Fallback to network
    }
    return fullUrl;
  },

  async getCacheStorageBreakdown(): Promise<CacheStorageBreakdown> {
    const offlineList = this.getOfflineAudioList();
    const offlineAudioBytes = offlineList.reduce((sum, item) => sum + (item.bytes || 0), 0);

    let localWorkspaceBytes = 0;
    let apiLocalStorageBytes = 0;
    let apiLocalStorageCount = 0;

    try {
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (!key) continue;
        const val = window.localStorage.getItem(key) || '';
        const approxBytes = (key.length + val.length) * 2;
        if (key.startsWith('noorayah_api_cache_v1_')) {
          apiLocalStorageBytes += approxBytes;
          apiLocalStorageCount++;
        } else if (key.startsWith('noorayah_')) {
          localWorkspaceBytes += approxBytes;
        }
      }
    } catch {
      // Ignore storage access errors
    }

    let swCacheBytes = 0;
    let swCacheEntries = 0;
    if (typeof caches !== 'undefined') {
      try {
        const cacheNames = await caches.keys();
        for (const name of cacheNames) {
          if (name === AUDIO_CACHE_NAME || name.startsWith('workbox-precache')) continue;
          const cache = await caches.open(name);
          const reqs = await cache.keys();
          swCacheEntries += reqs.length;
          // Measure cached sizes cleanly via Content-Length or sampled response blobs (bounded for speed)
          const sample = reqs.slice(0, 60);
          for (const req of sample) {
            const res = await cache.match(req);
            if (!res) continue;
            const cl = res.headers.get('content-length');
            if (cl && Number(cl) > 0) {
              swCacheBytes += Number(cl);
            } else {
              try {
                const buf = await res.clone().arrayBuffer();
                swCacheBytes += buf.byteLength;
              } catch {
                // Opaque cross-origin response fallback estimate
                swCacheBytes += 8192;
              }
            }
          }
          if (reqs.length > sample.length && sample.length > 0) {
            swCacheBytes = Math.round((swCacheBytes / sample.length) * reqs.length);
          }
        }
      } catch {
        // Ignore CacheStorage errors
      }
    }

    let quotaBytes: number | null = null;
    let usageBytes: number | null = null;
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      try {
        const est = await navigator.storage.estimate();
        quotaBytes = typeof est.quota === 'number' ? est.quota : null;
        usageBytes = typeof est.usage === 'number' ? est.usage : null;
      } catch {
        // Ignore
      }
    }

    const appAndApiCacheBytes = apiLocalStorageBytes + swCacheBytes;
    const appAndApiCacheEntries = apiLocalStorageCount + swCacheEntries;
    const totalAppBytes = appAndApiCacheBytes + offlineAudioBytes + localWorkspaceBytes;

    return {
      appAndApiCacheBytes,
      appAndApiCacheEntries,
      offlineAudioBytes,
      offlineAudioCount: offlineList.length,
      localWorkspaceBytes,
      totalAppBytes,
      quotaBytes,
      usageBytes,
    };
  },

  async clearAppCaches(options: { includeOfflineAudio?: boolean } = {}): Promise<CacheStorageBreakdown> {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith('noorayah_api_cache_v1_')) {
          toRemove.push(key);
        }
      }
      for (const k of toRemove) {
        window.localStorage.removeItem(k);
      }
      if (options.includeOfflineAudio) {
        window.localStorage.removeItem(OFFLINE_AUDIO_META_KEY);
      }
    } catch {
      // Ignore
    }

    if (typeof caches !== 'undefined') {
      try {
        const cacheNames = await caches.keys();
        for (const name of cacheNames) {
          if (name.startsWith('workbox-precache')) continue;
          if (name === AUDIO_CACHE_NAME && !options.includeOfflineAudio) continue;
          await caches.delete(name);
        }
      } catch {
        // Ignore
      }
    }

    return this.getCacheStorageBreakdown();
  },

  // --- Offline Mutation Queue & Seamless Sync ---
  getOfflineMutationQueue(): OfflineMutationItem[] {
    try {
      const raw = window.localStorage.getItem(OFFLINE_MUTATION_QUEUE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  saveOfflineMutationQueue(queue: OfflineMutationItem[]): void {
    try {
      window.localStorage.setItem(OFFLINE_MUTATION_QUEUE_KEY, JSON.stringify(queue.slice(-200)));
    } catch {
      // Ignore quota errors
    }
  },

  queueOfflineMutation(action: OfflineMutationItem['action'], uid: string, payload: unknown): void {
    const queue = this.getOfflineMutationQueue();
    const item: OfflineMutationItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      action,
      uid,
      payload,
      timestamp: new Date().toISOString(),
    };
    queue.push(item);
    this.saveOfflineMutationQueue(queue);
  },

  async processOfflineMutationQueue(uid: string): Promise<number> {
    const queue = this.getOfflineMutationQueue();
    if (queue.length === 0 || !navigator.onLine) return 0;

    const remaining: OfflineMutationItem[] = [];
    let syncedCount = 0;

    for (const item of queue) {
      if (item.uid !== uid) {
        remaining.push(item);
        continue;
      }
      try {
        switch (item.action) {
          case 'set_bookmark':
            await this.syncBookmarkToCloud(uid, item.payload as BookmarkItem);
            break;
          case 'delete_bookmark':
            await this.deleteBookmarkFromCloud(uid, (item.payload as { verseKey: string }).verseKey);
            break;
          case 'set_highlight':
            await this.syncHighlightToCloud(uid, item.payload as HighlightItem);
            break;
          case 'delete_highlight':
            await this.deleteHighlightFromCloud(uid, (item.payload as { verseKey: string }).verseKey);
            break;
          case 'set_note':
            await this.syncNoteToCloud(uid, item.payload as AyahNoteItem);
            break;
          case 'delete_note':
            await this.deleteNoteFromCloud(uid, (item.payload as { verseKey: string }).verseKey);
            break;
          case 'set_read_later':
            await this.syncReadLaterToCloud(uid, item.payload as ReadLaterItem);
            break;
          case 'delete_read_later':
            await this.deleteReadLaterFromCloud(uid, (item.payload as { verseKey: string }).verseKey);
            break;
          case 'set_routine_log':
            await this.syncRoutineLogToCloud(uid, item.payload as RoutineLogItem);
            break;
          case 'save_workspace':
            await this.saveCloudWorkspaceDoc(uid, item.payload as GuestWorkspace);
            break;
        }
        syncedCount++;
      } catch {
        remaining.push(item);
      }
    }

    this.saveOfflineMutationQueue(remaining);
    return syncedCount;
  },
};
