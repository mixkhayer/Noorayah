import {
  extractQuranRefsFromHadithText,
  resolveHadithItemReliability,
  stripHtmlTags,
  toQuranApiLanguageCode,
} from '../utils/quranHelpers';
import { SCHOLARLY_BOOKS_CATALOG } from '../data/scholarlySources';
import type {
  AsbabNuzulItem,
  ChapterInfoDetail,
  HadithGradeItem,
  HadithReferenceItem,
  ScholarlyBookSource,
  ScholarlyExplanationCard,
  TafsirEntry,
  UiLanguage,
  Verse,
} from '../types/quran';

const API_BASE = 'https://api.quran.com/api/v4';
const SPA5K_BASE = 'https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir';
const ASBAB_AR_BASE =
  'https://cdn.jsdelivr.net/gh/mostafaahmed97/asbab-al-nuzul-dataset@main/data/structured/json';
const HADITH_API_BASE = 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions';

const DEEP_CACHE_PREFIX = 'noorayah_api_cache_v1_deep_';
const MAX_DEEP_CACHE_ENTRIES = 60;

function pruneDeepCacheIfNeeded(): void {
  try {
    const entries: Array<{ key: string; ts: number }> = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(DEEP_CACHE_PREFIX)) continue;
      let ts = 0;
      try {
        const parsed = JSON.parse(window.localStorage.getItem(k) || '{}') as { ts?: number };
        ts = typeof parsed.ts === 'number' ? parsed.ts : 0;
      } catch {
        ts = 0;
      }
      entries.push({ key: k, ts });
    }
    if (entries.length >= MAX_DEEP_CACHE_ENTRIES) {
      entries.sort((a, b) => a.ts - b.ts);
      const removeCount = entries.length - MAX_DEEP_CACHE_ENTRIES + 8;
      for (let i = 0; i < removeCount; i++) {
        window.localStorage.removeItem(entries[i].key);
      }
    }
  } catch {
    // Ignore localStorage enumeration errors
  }
}

const ASBAB_AR_AVAILABLE_SURAHS = new Set([
  2, 3, 4, 5, 6, 7, 8, 9, 13, 16, 17, 18, 19, 21, 22, 24, 25, 28, 29, 31, 33,
  36, 38, 39, 41, 43, 44, 46, 47, 48, 49, 54, 58, 59, 60, 61, 62, 63, 64, 66,
  72, 74, 75, 80, 92, 93, 96, 108, 111, 112,
]);

const inFlightDeepRequests = new Map<string, Promise<unknown>>();

function readDeepCache<T>(cacheKey: string): { hit: true; data: T | null } | { hit: false } {
  try {
    const raw = window.localStorage.getItem(`${DEEP_CACHE_PREFIX}${cacheKey}`);
    if (!raw) return { hit: false };
    const parsed = JSON.parse(raw) as { ts: number; data: T | null; empty?: boolean };
    if (parsed.empty) return { hit: true, data: null };
    return parsed.data !== undefined ? { hit: true, data: parsed.data } : { hit: false };
  } catch {
    return { hit: false };
  }
}

function writeDeepCache<T>(cacheKey: string, data: T | null, empty: boolean = false): void {
  try {
    pruneDeepCacheIfNeeded();
    window.localStorage.setItem(
      `${DEEP_CACHE_PREFIX}${cacheKey}`,
      JSON.stringify({ ts: Date.now(), data, ...(empty ? { empty: true } : {}) })
    );
  } catch {
    // Ignore quota errors
  }
}

async function fetchJsonWithDeepCache<T>(
  cacheKey: string,
  url: string,
  options: { treat404AsNull?: boolean } = {}
): Promise<T | null> {
  const cached = readDeepCache<T>(cacheKey);
  if (cached.hit) {
    return cached.data;
  }

  const existingPromise = inFlightDeepRequests.get(cacheKey) as Promise<T | null> | undefined;
  if (existingPromise) {
    return existingPromise;
  }

  const reqPromise = (async (): Promise<T | null> => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? window.setTimeout(() => controller.abort(), 15_000) : null;
    try {
      const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
      if (!res.ok) {
        if (options.treat404AsNull && (res.status === 404 || res.status === 403)) {
          writeDeepCache<T>(cacheKey, null, true);
          return null;
        }
        throw new Error(`Scholarly source request failed (${res.status})`);
      }
      const data = (await res.json()) as T;
      writeDeepCache(cacheKey, data, false);
      return data;
    } finally {
      if (timer !== null) window.clearTimeout(timer);
    }
  })();

  inFlightDeepRequests.set(cacheKey, reqPromise);
  try {
    return await reqPromise;
  } finally {
    inFlightDeepRequests.delete(cacheKey);
  }
}

export async function fetchVerseDetailForUnderstanding(
  verseKey: string,
  translationId: number,
  wordLanguage: UiLanguage | string = 'en'
): Promise<Verse> {
  const safeLang = toQuranApiLanguageCode(wordLanguage);
  const url = `${API_BASE}/verses/by_key/${encodeURIComponent(
    verseKey
  )}?language=${safeLang}&words=true&word_fields=audio_url,text_uthmani,text&translations=${translationId}&fields=text_uthmani,text_indopak,page_number,juz_number`;
  const data = await fetchJsonWithDeepCache<{ verse: Verse }>(
    `verse_${verseKey}_t${translationId}_l${safeLang}`,
    url
  );
  if (!data?.verse) {
    throw new Error('Could not load ayah details');
  }
  return data.verse;
}

export async function fetchSingleVersePreview(
  verseKey: string,
  translationId: number,
  wordLanguage: UiLanguage | string = 'en'
): Promise<Verse | null> {
  const safeLang = toQuranApiLanguageCode(wordLanguage);
  const url = `${API_BASE}/verses/by_key/${encodeURIComponent(
    verseKey
  )}?language=${safeLang}&translations=${translationId}&fields=text_uthmani,text_indopak,page_number,juz_number`;
  const data = await fetchJsonWithDeepCache<{ verse: Verse }>(
    `preview_${verseKey}_t${translationId}_l${safeLang}`,
    url,
    { treat404AsNull: true }
  );
  return data?.verse ?? null;
}

export async function fetchSurahContextInfo(
  chapterId: number,
  language: UiLanguage
): Promise<ChapterInfoDetail | null> {
  const langParam = language === 'bn' ? 'bn' : 'en';
  const url = `${API_BASE}/chapters/${chapterId}/info?language=${langParam}`;
  const data = await fetchJsonWithDeepCache<{
    chapter_info?: {
      chapter_id: number;
      language_name: string;
      short_text: string;
      source: string;
      text: string;
    };
  }>(`ch_info_${chapterId}_${langParam}`, url, { treat404AsNull: true });

  if (!data?.chapter_info) return null;
  return {
    chapterId: data.chapter_info.chapter_id || chapterId,
    languageName: data.chapter_info.language_name || (langParam === 'bn' ? 'Bengali' : 'English'),
    shortText: stripHtmlTags(data.chapter_info.short_text || ''),
    source: data.chapter_info.source || 'Quran.com Scholarly Introduction',
    text: stripHtmlTags(data.chapter_info.text || ''),
  };
}

export async function fetchScholarlyBookForAyah(
  book: ScholarlyBookSource,
  surahId: number,
  ayahNumber: number
): Promise<ScholarlyExplanationCard | null> {
  // Never display unreviewed / unknown sources
  if (!book.level) return null;

  const verseKey = `${surahId}:${ayahNumber}`;
  const entryKind = book.type === 'asbab' ? 'asbab' : book.type === 'hadith' ? 'hadith' : 'tafsir';

  if (book.provider === 'quran_com' && book.quranComTafsirId) {
    const url = `${API_BASE}/tafsirs/${book.quranComTafsirId}/by_ayah/${encodeURIComponent(verseKey)}`;
    const data = await fetchJsonWithDeepCache<{ tafsir: TafsirEntry }>(
      `qc_${book.quranComTafsirId}_${verseKey}`,
      url,
      { treat404AsNull: true }
    );
    const cleanText = stripHtmlTags(data?.tafsir?.text || '');
    if (!cleanText) return null;
    return {
      id: `${book.id}_${verseKey}`,
      kind: entryKind,
      bookId: book.id,
      titleEn: book.title_en,
      titleOriginal: book.title_ar,
      author: book.author,
      authorEra: book.authorEra,
      languageCode: book.languageCode,
      languageLabel: book.language,
      textDir: book.languageCode === 'ar' || book.languageCode === 'ur' ? 'rtl' : 'ltr',
      edition: book.edition || book.version,
      text: cleanText,
      rawHtml: data?.tafsir?.text,
      reliabilityLevel: book.level,
      reliabilityScope: 'book',
      levelReason: book.levelReason,
      reviewedBy: book.reviewedBy,
      lastReviewedDate: book.lastReviewedDate,
      version: book.version,
      license: book.license,
      sourceUrl: `https://quran.com/${surahId}/${ayahNumber}`,
    };
  }

  if (book.provider === 'spa5k' && book.spa5kSlug) {
    const url = `${SPA5K_BASE}/${book.spa5kSlug}/${surahId}/${ayahNumber}.json`;
    const data = await fetchJsonWithDeepCache<{ text?: string }>(
      `sp_${book.spa5kSlug}_${verseKey}`,
      url,
      { treat404AsNull: true }
    );
    const cleanText = stripHtmlTags(data?.text || '');
    if (!cleanText) return null;
    return {
      id: `${book.id}_${verseKey}`,
      kind: entryKind,
      bookId: book.id,
      titleEn: book.title_en,
      titleOriginal: book.title_ar,
      author: book.author,
      authorEra: book.authorEra,
      languageCode: book.languageCode,
      languageLabel: book.language,
      textDir: book.languageCode === 'ar' || book.languageCode === 'ur' ? 'rtl' : 'ltr',
      edition: book.edition || book.version,
      text: cleanText,
      reliabilityLevel: book.level,
      reliabilityScope: 'book',
      levelReason: book.levelReason,
      reviewedBy: book.reviewedBy,
      lastReviewedDate: book.lastReviewedDate,
      version: book.version,
      license: book.license,
      sourceUrl: book.apiOrUrl,
    };
  }

  return null;
}

interface RawArabicAsbabFile {
  surah?: number;
  entries?: Array<{
    ayahs?: number[];
    occasions?: string[];
  }>;
}

export async function fetchAsbabAlNuzulForAyah(
  surahId: number,
  ayahNumber: number,
  catalog: ScholarlyBookSource[] = SCHOLARLY_BOOKS_CATALOG
): Promise<{ items: AsbabNuzulItem[]; hadNetworkError: boolean }> {
  const items: AsbabNuzulItem[] = [];
  let hadNetworkError = false;
  const pad3 = String(surahId).padStart(3, '0');

  const enBook = catalog.find((b) => b.id === 'sp_en_asbab');
  const arBook = catalog.find((b) => b.id === 'asbab_ar_sahih');

  const [enRes, arRes] = await Promise.allSettled([
    enBook?.level
      ? fetchJsonWithDeepCache<{ text?: string }>(
          `asbab_en_${surahId}_${ayahNumber}`,
          `${SPA5K_BASE}/en-asbab-al-nuzul-by-al-wahidi/${surahId}/${ayahNumber}.json`,
          { treat404AsNull: true }
        )
      : Promise.resolve(null),
    arBook?.level && ASBAB_AR_AVAILABLE_SURAHS.has(surahId)
      ? fetchJsonWithDeepCache<RawArabicAsbabFile>(
          `asbab_ar_ch_${pad3}`,
          `${ASBAB_AR_BASE}/${pad3}.json`,
          { treat404AsNull: true }
        )
      : Promise.resolve(null),
  ]);

  if (enRes.status === 'fulfilled' && enBook?.level) {
    const clean = stripHtmlTags(enRes.value?.text || '');
    if (clean) {
      items.push({
        id: `asbab_wahidi_en_${surahId}_${ayahNumber}`,
        sourceId: enBook.id,
        titleEn: enBook.title_en,
        titleOriginal: enBook.title_ar,
        author: enBook.author,
        authorEra: enBook.authorEra,
        languageLabel: enBook.language,
        textDir: 'ltr',
        edition: enBook.edition || enBook.version,
        text: clean,
        reliabilityLevel: enBook.level,
        reliabilityScope: 'book',
        levelReason: enBook.levelReason,
        reviewedBy: enBook.reviewedBy,
        lastReviewedDate: enBook.lastReviewedDate,
        version: enBook.version,
        license: enBook.license,
        sourceUrl: enBook.apiOrUrl,
      });
    }
  } else if (enRes.status === 'rejected') {
    hadNetworkError = true;
  }

  if (arRes.status === 'fulfilled' && arBook?.level && Array.isArray(arRes.value?.entries)) {
    const matching = arRes.value.entries.filter(
      (entry) => Array.isArray(entry.ayahs) && entry.ayahs.includes(ayahNumber)
    );
    const occasionsText = matching
      .flatMap((m) => (Array.isArray(m.occasions) ? m.occasions : []))
      .map((s) => (typeof s === 'string' ? s.trim() : ''))
      .filter(Boolean)
      .join('\n\n');

    if (occasionsText) {
      items.push({
        id: `asbab_sahih_ar_${surahId}_${ayahNumber}`,
        sourceId: arBook.id,
        titleEn: arBook.title_en,
        titleOriginal: arBook.title_ar,
        author: arBook.author,
        authorEra: arBook.authorEra,
        languageLabel: arBook.language,
        textDir: 'rtl',
        edition: arBook.edition || arBook.version,
        text: occasionsText,
        reliabilityLevel: arBook.level,
        reliabilityScope: 'book',
        levelReason: arBook.levelReason,
        reviewedBy: arBook.reviewedBy,
        lastReviewedDate: arBook.lastReviewedDate,
        version: arBook.version,
        license: arBook.license,
        sourceUrl: arBook.apiOrUrl,
      });
    }
  } else if (arRes.status === 'rejected') {
    hadNetworkError = true;
  }

  return { items, hadNetworkError };
}

interface RawHadithSectionPayload {
  hadiths?: Array<{
    hadithnumber: number;
    arabicnumber?: number;
    text?: string;
    grades?: HadithGradeItem[];
    reference?: { book?: number; hadith?: number };
  }>;
}

const HADITH_SECTIONS_CONFIG = [
  {
    sourceId: 'hd_bukhari',
    collectionSlug: 'bukhari',
    section: 65,
    bookTitleEn: "Sahih al-Bukhari — Prophetic Commentary on the Qur'an",
    bookTitleOriginal: 'صحيح البخاري — كتاب التفسير',
  },
  {
    sourceId: 'hd_bukhari',
    collectionSlug: 'bukhari',
    section: 66,
    bookTitleEn: "Sahih al-Bukhari — Virtues of the Qur'an",
    bookTitleOriginal: 'صحيح البخاري — كتاب فضائل القرآن',
  },
  {
    sourceId: 'hd_muslim',
    collectionSlug: 'muslim',
    section: 56,
    bookTitleEn: "Sahih Muslim — Book of Commentary on the Qur'an",
    bookTitleOriginal: 'صحيح مسلم — كتاب التفسير',
  },
  {
    sourceId: 'hd_tirmidhi',
    collectionSlug: 'tirmidhi',
    section: 47,
    bookTitleEn: 'Jami at-Tirmidhi — Chapters on Tafsir',
    bookTitleOriginal: 'جامع الترمذي — أبواب التفسير',
  },
  {
    sourceId: 'hd_tirmidhi',
    collectionSlug: 'tirmidhi',
    section: 45,
    bookTitleEn: "Jami at-Tirmidhi — Virtues of the Qur'an",
    bookTitleOriginal: 'جامع الترمذي — أبواب فضائل القرآن',
  },
] as const;

export async function fetchHadithReferencesForAyah(
  surahId: number,
  ayahNumber: number,
  uiLanguage: UiLanguage,
  catalog: ScholarlyBookSource[] = SCHOLARLY_BOOKS_CATALOG
): Promise<HadithReferenceItem[]> {
  const targetKey = `${surahId}:${ayahNumber}`;
  const results = await Promise.allSettled(
    HADITH_SECTIONS_CONFIG.map(async (cfg) => {
      const bookMeta = catalog.find((b) => b.id === cfg.sourceId);
      // Do not display unreviewed books
      if (!bookMeta || !bookMeta.level) return [] as HadithReferenceItem[];

      const url = `${HADITH_API_BASE}/eng-${cfg.collectionSlug}/sections/${cfg.section}.min.json`;
      const payload = await fetchJsonWithDeepCache<RawHadithSectionPayload>(
        `hd_sec_${cfg.collectionSlug}_${cfg.section}`,
        url,
        { treat404AsNull: true }
      );
      if (!payload?.hadiths) return [] as HadithReferenceItem[];

      const matched = payload.hadiths.filter((h) => {
        if (!h.text) return false;
        const refs = extractQuranRefsFromHadithText(h.text);
        return refs.includes(targetKey);
      });

      const items: HadithReferenceItem[] = [];
      for (const h of matched.slice(0, 5)) {
        const grades = Array.isArray(h.grades) ? h.grades : [];
        const resolved = resolveHadithItemReliability(bookMeta.level, cfg.collectionSlug, grades);

        // Fabricated (Mawdu') or unreviewed narrations are NEVER displayed
        if (resolved.isFabricated || !resolved.level) continue;

        const cleanEnText = (h.text || '').trim();
        const effectiveReason =
          resolved.scope === 'item'
            ? `Item-level grading (${resolved.gradingSummary}) overrides the collection default. ${bookMeta.levelReason}`
            : bookMeta.levelReason;

        items.push({
          id: `hd_${cfg.collectionSlug}_${h.hadithnumber}_en`,
          sourceId: bookMeta.id,
          collectionSlug: cfg.collectionSlug,
          bookTitleEn: cfg.bookTitleEn,
          bookTitleOriginal: cfg.bookTitleOriginal,
          author: bookMeta.author,
          authorEra: bookMeta.authorEra,
          hadithNumber: h.hadithnumber,
          arabicNumber: h.arabicnumber,
          text: cleanEnText,
          languageLabel: 'English',
          textDir: 'ltr',
          grades,
          graderName: resolved.graderName,
          isWeak: resolved.isWeak,
          isFabricated: false,
          gradingSummary: resolved.gradingSummary,
          reliabilityLevel: resolved.level,
          reliabilityScope: resolved.scope,
          levelReason: effectiveReason,
          reviewedBy: bookMeta.reviewedBy,
          lastReviewedDate: bookMeta.lastReviewedDate,
          version: bookMeta.version,
          license: bookMeta.license,
          edition: bookMeta.edition || bookMeta.version,
          sourceUrl: bookMeta.apiOrUrl,
        });

        if (uiLanguage === 'bn' && cfg.collectionSlug !== 'tirmidhi') {
          try {
            const bnPayload = await fetchJsonWithDeepCache<{
              hadiths?: Array<{ text?: string }>;
            }>(
              `hd_single_ben_${cfg.collectionSlug}_${h.hadithnumber}`,
              `${HADITH_API_BASE}/ben-${cfg.collectionSlug}/${h.hadithnumber}.min.json`,
              { treat404AsNull: true }
            );
            const bnText = bnPayload?.hadiths?.[0]?.text?.trim();
            if (bnText) {
              items.push({
                id: `hd_${cfg.collectionSlug}_${h.hadithnumber}_bn`,
                sourceId: bookMeta.id,
                collectionSlug: cfg.collectionSlug,
                bookTitleEn: `${cfg.bookTitleEn} (Bengali)`,
                bookTitleOriginal: cfg.bookTitleOriginal,
                author: bookMeta.author,
                authorEra: bookMeta.authorEra,
                hadithNumber: h.hadithnumber,
                arabicNumber: h.arabicnumber,
                text: bnText,
                languageLabel: 'Bengali (বাংলা)',
                textDir: 'ltr',
                grades,
                graderName: resolved.graderName,
                isWeak: resolved.isWeak,
                isFabricated: false,
                gradingSummary: resolved.gradingSummary,
                reliabilityLevel: resolved.level,
                reliabilityScope: resolved.scope,
                levelReason: effectiveReason,
                reviewedBy: bookMeta.reviewedBy,
                lastReviewedDate: bookMeta.lastReviewedDate,
                version: bookMeta.version,
                license: bookMeta.license,
                edition: `Bengali Hadith Translation · Hadith ${h.hadithnumber}`,
                sourceUrl: bookMeta.apiOrUrl,
              });
            }
          } catch {
            // Optional Bengali lookup failure shouldn't block English hadith
          }
        }
      }
      return items;
    })
  );

  const combined: HadithReferenceItem[] = [];
  const seen = new Set<string>();
  for (const r of results) {
    if (r.status === 'fulfilled') {
      for (const item of r.value) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          combined.push(item);
        }
      }
    }
  }
  return combined;
}
