import {
  pruneLocalStorageCacheByPrefix,
  toQuranApiLanguageCode,
} from '../utils/quranHelpers';
import type {
  Chapter,
  JuzInfo,
  ReciterResource,
  SearchResultItem,
  TafsirEntry,
  TafsirResource,
  TranslationResource,
  Verse,
} from '../types/quran';

const API_BASE = 'https://api.quran.com/api/v4';
const CACHE_PREFIX = 'noorayah_api_cache_v1_';
const FETCH_TIMEOUT_MS = 15_000;

async function fetchWithTimeout(url: string, timeoutMs: number = FETCH_TIMEOUT_MS): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, controller ? { signal: controller.signal } : undefined);
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

async function fetchWithOfflineCache<T>(cacheKey: string, url: string): Promise<T> {
  const fullKey = `${CACHE_PREFIX}${cacheKey}`;
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) {
      throw new Error(`Quran API error (${res.status})`);
    }
    const data = (await res.json()) as T;
    const serialized = JSON.stringify({ ts: Date.now(), data });
    try {
      pruneLocalStorageCacheByPrefix(CACHE_PREFIX, 80, 12);
      window.localStorage.setItem(fullKey, serialized);
    } catch {
      try {
        pruneLocalStorageCacheByPrefix(CACHE_PREFIX, 10, 30);
        window.localStorage.setItem(fullKey, serialized);
      } catch {
        // Ignore quota errors on non-critical API cache
      }
    }
    return data;
  } catch (err) {
    try {
      const cachedRaw = window.localStorage.getItem(fullKey);
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw) as { ts?: number; data?: T };
        if (parsed && parsed.data !== undefined) {
          return parsed.data;
        }
      }
    } catch {
      try {
        window.localStorage.removeItem(fullKey);
      } catch {
        // Ignore
      }
    }
    throw err;
  }
}

export async function fetchChapters(language: string = 'en'): Promise<Chapter[]> {
  const safeLang = toQuranApiLanguageCode(language);
  const res = await fetchWithOfflineCache<{ chapters?: Chapter[] }>(
    `chapters_${safeLang}`,
    `${API_BASE}/chapters?language=${encodeURIComponent(safeLang)}`
  );
  return Array.isArray(res?.chapters) ? res.chapters : [];
}

export async function fetchJuzs(): Promise<JuzInfo[]> {
  const res = await fetchWithOfflineCache<{ juzs?: JuzInfo[] }>(
    'juzs',
    `${API_BASE}/juzs`
  );
  const raw = Array.isArray(res?.juzs) ? res.juzs : [];
  // Deduplicate by juz_number
  const seen = new Set<number>();
  return raw.filter((j) => {
    if (seen.has(j.juz_number)) return false;
    seen.add(j.juz_number);
    return true;
  });
}

export async function fetchTranslationsList(): Promise<TranslationResource[]> {
  const res = await fetchWithOfflineCache<{ translations?: TranslationResource[] }>(
    'resources_translations',
    `${API_BASE}/resources/translations`
  );
  return Array.isArray(res?.translations) ? res.translations : [];
}

export async function fetchTafsirsList(): Promise<TafsirResource[]> {
  const res = await fetchWithOfflineCache<{ tafsirs?: TafsirResource[] }>(
    'resources_tafsirs',
    `${API_BASE}/resources/tafsirs`
  );
  return Array.isArray(res?.tafsirs) ? res.tafsirs : [];
}

export async function fetchRecitersList(): Promise<ReciterResource[]> {
  const res = await fetchWithOfflineCache<{ recitations?: ReciterResource[] }>(
    'resources_recitations',
    `${API_BASE}/resources/recitations`
  );
  return Array.isArray(res?.recitations) ? res.recitations : [];
}

export async function fetchChapterVerses(
  chapterId: number,
  translationId: number,
  page: number = 1,
  perPage: number = 50,
  wordLanguage: string = 'en'
): Promise<{ verses: Verse[]; totalPages: number; totalRecords: number }> {
  const safeLang = toQuranApiLanguageCode(wordLanguage);
  const url = `${API_BASE}/verses/by_chapter/${chapterId}?language=${safeLang}&words=true&word_fields=audio_url,text_uthmani,text&translations=${translationId}&fields=text_uthmani,text_indopak,text_uthmani_tajweed,page_number,juz_number&page=${page}&per_page=${perPage}`;
  const res = await fetchWithOfflineCache<{
    verses?: Verse[];
    pagination?: { total_pages?: number; total_records?: number };
  }>(`chapter_${chapterId}_t${translationId}_p${page}_l${safeLang}`, url);
  const verses = Array.isArray(res?.verses) ? res.verses : [];
  return {
    verses,
    totalPages: res?.pagination?.total_pages ?? 1,
    totalRecords: res?.pagination?.total_records ?? verses.length,
  };
}

export async function fetchVersesRange(
  chapterId: number,
  startAyah: number,
  endAyah: number,
  translationId: number,
  wordLanguage: string = 'en'
): Promise<Verse[]> {
  const safeStart = Math.max(1, Math.floor(startAyah));
  const safeEnd = Math.max(safeStart, Math.floor(endAyah));
  const perPage = 50;
  const startPage = Math.floor((safeStart - 1) / perPage) + 1;
  const endPage = Math.floor((safeEnd - 1) / perPage) + 1;
  const collected: Verse[] = [];
  for (let page = startPage; page <= endPage; page++) {
    const res = await fetchChapterVerses(chapterId, translationId, page, perPage, wordLanguage);
    collected.push(...res.verses);
  }
  return collected.filter((v) => v.verse_number >= safeStart && v.verse_number <= safeEnd);
}

export async function fetchMushafPageVerses(
  pageNumber: number,
  translationId: number,
  wordLanguage: string = 'en'
): Promise<Verse[]> {
  const safePage = Math.max(1, Math.min(604, pageNumber));
  const safeLang = toQuranApiLanguageCode(wordLanguage);
  const url = `${API_BASE}/verses/by_page/${safePage}?language=${safeLang}&words=true&word_fields=audio_url,text_uthmani,text&translations=${translationId}&fields=text_uthmani,text_indopak,text_uthmani_tajweed,page_number,juz_number&per_page=50`;
  const res = await fetchWithOfflineCache<{ verses?: Verse[] }>(
    `mushaf_page_${safePage}_t${translationId}_l${safeLang}`,
    url
  );
  return Array.isArray(res?.verses) ? res.verses : [];
}

export async function fetchTafsirForAyah(
  tafsirId: number,
  verseKey: string
): Promise<TafsirEntry> {
  const url = `${API_BASE}/tafsirs/${tafsirId}/by_ayah/${encodeURIComponent(verseKey)}`;
  const res = await fetchWithOfflineCache<{ tafsir: TafsirEntry }>(
    `tafsir_${tafsirId}_${verseKey}`,
    url
  );
  return res.tafsir;
}

export async function fetchChapterAudioFiles(
  reciterId: number,
  chapterId: number
): Promise<Array<{ verse_key: string; url: string }>> {
  const url = `${API_BASE}/recitations/${reciterId}/by_chapter/${chapterId}?per_page=300`;
  const res = await fetchWithOfflineCache<{
    audio_files?: Array<{ verse_key: string; url: string }>;
  }>(`audio_${reciterId}_ch${chapterId}`, url);
  return Array.isArray(res?.audio_files) ? res.audio_files : [];
}

export async function fetchRandomAyah(
  translationId: number,
  wordLanguage: string = 'en'
): Promise<Verse> {
  const safeLang = toQuranApiLanguageCode(wordLanguage);
  const url = `${API_BASE}/verses/random?language=${safeLang}&translations=${translationId}&fields=text_uthmani,text_indopak,page_number,juz_number`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error('Unable to load daily ayah');
  const data = (await res.json()) as { verse: Verse };
  return data.verse;
}

export async function searchQuran(
  queryText: string,
  language: string = 'en'
): Promise<{ results: SearchResultItem[]; totalResults: number }> {
  const trimmed = queryText.trim();
  if (!trimmed) return { results: [], totalResults: 0 };
  const safeLang = toQuranApiLanguageCode(language);
  const url = `${API_BASE}/search?q=${encodeURIComponent(trimmed)}&size=20&page=1&language=${encodeURIComponent(safeLang)}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error('Search request failed');
  const data = (await res.json()) as {
    search?: { results?: SearchResultItem[]; total_results?: number };
  };
  return {
    results: Array.isArray(data?.search?.results) ? data.search.results : [],
    totalResults: data?.search?.total_results ?? 0,
  };
}
