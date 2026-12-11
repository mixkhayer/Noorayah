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
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import { SCHOLARLY_BOOKS_CATALOG } from '../data/scholarlySources';
import type { ScholarlyBookSource } from '../types/quran';

const ADMIN_OWNER_EMAIL = 'amarborodon@gmail.com';
const SOURCES_CACHE_KEY = 'noorayah_api_cache_v1_sources_catalog';

export async function checkIsScholarAdmin(user: User | null): Promise<boolean> {
  if (!user) return false;
  if (user.emailVerified && user.email?.toLowerCase() === ADMIN_OWNER_EMAIL) {
    return true;
  }
  try {
    const tokenResult = await user.getIdTokenResult();
    if (tokenResult.claims?.admin === true) {
      return true;
    }
  } catch {
    // Ignore token lookup error
  }
  try {
    const adminDoc = await getDoc(doc(db, 'admins', user.uid));
    return adminDoc.exists();
  } catch {
    return false;
  }
}

export async function fetchFirestoreScholarlySources(): Promise<ScholarlyBookSource[]> {
  try {
    const snap = await getDocs(query(collection(db, 'sources'), limit(200)));
    const items = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        ...(data as unknown as ScholarlyBookSource),
        id: d.id,
      };
    });
    if (items.length > 0) {
      try {
        window.localStorage.setItem(
          SOURCES_CACHE_KEY,
          JSON.stringify({ ts: Date.now(), data: items })
        );
      } catch {
        // Ignore quota errors
      }
    }
    return items;
  } catch {
    try {
      const cached = window.localStorage.getItem(SOURCES_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as { data?: ScholarlyBookSource[] };
        if (Array.isArray(parsed.data)) return parsed.data;
      }
    } catch {
      // Ignore cache read error
    }
    return [];
  }
}

export async function upsertScholarlySource(
  source: ScholarlyBookSource
): Promise<void> {
  const safeId = source.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const path = `sources/${safeId}`;
  const payload: Record<string, unknown> = {
    id: safeId,
    title_ar: String(source.title_ar ?? '').trim().slice(0, 300),
    title_en: String(source.title_en ?? '').trim().slice(0, 300),
    author: String(source.author ?? '').trim().slice(0, 200),
    language: String(source.language ?? '').trim().slice(0, 80),
    languageCode: String(source.languageCode ?? '').trim().slice(0, 12),
    type: source.type,
    level: source.level,
    levelReason: String(source.levelReason ?? '').trim().slice(0, 1000),
    reviewedBy: String(source.reviewedBy ?? '').trim().slice(0, 160),
    lastReviewedDate: String(source.lastReviewedDate ?? '').trim().slice(0, 32),
    license: String(source.license ?? '').trim().slice(0, 200),
    apiOrUrl: String(source.apiOrUrl ?? '').trim().slice(0, 500),
    version: String(source.version ?? '').trim().slice(0, 80),
    provider: source.provider,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (source.authorEra?.trim()) payload.authorEra = source.authorEra.trim().slice(0, 120);
  if (typeof source.quranComTafsirId === 'number') payload.quranComTafsirId = source.quranComTafsirId;
  if (source.spa5kSlug?.trim()) payload.spa5kSlug = source.spa5kSlug.trim().slice(0, 120);
  if (source.hadithCollection?.trim()) payload.hadithCollection = source.hadithCollection.trim().slice(0, 80);
  if (source.edition?.trim()) payload.edition = source.edition.trim().slice(0, 200);

  try {
    await setDoc(doc(db, 'sources', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteScholarlySource(sourceId: string): Promise<void> {
  const safeId = sourceId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const path = `sources/${safeId}`;
  try {
    await deleteDoc(doc(db, 'sources', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedDefaultSourcesToFirestore(): Promise<number> {
  try {
    const batch = writeBatch(db);
    let count = 0;
    for (const s of SCHOLARLY_BOOKS_CATALOG) {
      const ref = doc(db, 'sources', s.id);
      const payload: Record<string, unknown> = {
        id: s.id,
        title_ar: s.title_ar,
        title_en: s.title_en,
        author: s.author,
        language: s.language,
        languageCode: s.languageCode,
        type: s.type,
        level: s.level,
        levelReason: s.levelReason,
        reviewedBy: s.reviewedBy,
        lastReviewedDate: s.lastReviewedDate,
        license: s.license,
        apiOrUrl: s.apiOrUrl,
        version: s.version,
        provider: s.provider,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (s.authorEra) payload.authorEra = s.authorEra;
      if (typeof s.quranComTafsirId === 'number') payload.quranComTafsirId = s.quranComTafsirId;
      if (s.spa5kSlug) payload.spa5kSlug = s.spa5kSlug;
      if (s.hadithCollection) payload.hadithCollection = s.hadithCollection;
      if (s.edition) payload.edition = s.edition;
      batch.set(ref, payload);
      count++;
    }
    await batch.commit();
    return count;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'sources');
  }
}
