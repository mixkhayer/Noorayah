import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Palette,
  Play,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { getTajweedRuleByClass } from '../data/tajweedRules';
import { getUiStrings } from '../i18n/translations';
import {
  fetchChapterVerses,
  fetchMushafPageVerses,
  searchQuran,
} from '../services/quranApi';
import {
  FALLBACK_TRANSLATIONS,
  containsBengaliScript,
  parseVerseKey,
  stripHtmlTags,
} from '../utils/quranHelpers';
import type { SearchResultItem, UiLanguage, Verse } from '../types/quran';

const AyahDrawer = lazy(() => import('./AyahDrawer').then((m) => ({ default: m.AyahDrawer })));
const TajweedLegendModal = lazy(() =>
  import('./TajweedLegendModal').then((m) => ({ default: m.TajweedLegendModal }))
);

function renderTajweedText(
  html: string,
  uiLanguage: UiLanguage,
  onSelectRule: (cls: string) => void
): React.ReactNode {
  const tokens: React.ReactNode[] = [];
  const regex = /<(tajweed|span)\s+class=([^\s>]+)>([\s\S]*?)<\/\1>/gi;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = regex.exec(html)) !== null) {
    if (match.index > lastIdx) {
      tokens.push(html.slice(lastIdx, match.index));
    }
    const cls = match[2].replace(/["']/g, '');
    const inner = match[3];
    const rule = getTajweedRuleByClass(cls);
    const label = rule
      ? uiLanguage === 'bn'
        ? `${rule.nameBn} — ${inner}`
        : `${rule.nameEn} — ${inner}`
      : `${cls} — ${inner}`;
    tokens.push(
      <button
        key={key++}
        type="button"
        onClick={() => onSelectRule(cls)}
        aria-label={label}
        title={rule ? (uiLanguage === 'bn' ? rule.nameBn : rule.nameEn) : cls}
        className={`${cls} inline cursor-pointer rounded px-0.5 transition-colors hover:bg-[var(--bg-subtle)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]`}
      >
        {inner}
      </button>
    );
    lastIdx = regex.lastIndex;
  }
  if (lastIdx < html.length) {
    tokens.push(html.slice(lastIdx));
  }
  return tokens.length > 0 ? tokens : html;
}

const HIGHLIGHT_CLASSES: Record<string, string> = {
  emerald: 'bg-emerald-500/10 border-emerald-500/40',
  amber: 'bg-amber-500/10 border-amber-500/40',
  sky: 'bg-sky-500/10 border-sky-500/40',
  rose: 'bg-rose-500/10 border-rose-500/40',
};

export const ReadView: React.FC = () => {
  const {
    workspace,
    chapters,
    juzs,
    translations,
    loadJuzsCatalog,
    loadTranslationsCatalog,
    selectedSurahId,
    setSelectedSurahId,
    targetScrollAyah,
    clearTargetScrollAyah,
    openSurahAtAyah,
    updateLastRead,
    updateSettings,
    playSurahAyah,
    toggleBookmark,
    audioState,
  } = useApp();

  const t = getUiStrings(workspace.uiLanguage);
  const [browseTab, setBrowseTab] = useState<'surah' | 'juz' | 'search'>('surah');
  const [surahFilter, setSurahFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [searching, setSearching] = useState(false);

  const [verses, setVerses] = useState<Verse[]>([]);
  const [versesLoading, setVersesLoading] = useState(true);
  const [versesError, setVersesError] = useState<string | null>(null);
  const [mushafPage, setMushafPage] = useState<number>(workspace.lastRead.pageNumber || 1);
  const [chapterPage, setChapterPage] = useState(1);
  const [totalChapterPages, setTotalChapterPages] = useState(1);

  const [showReaderControls, setShowReaderControls] = useState(false);
  const [activeAyahForDrawer, setActiveAyahForDrawer] = useState<Verse | null>(null);
  const [tajweedModalOpen, setTajweedModalOpen] = useState(false);
  const [activeTajweedRuleClass, setActiveTajweedRuleClass] = useState<string | null>(null);

  const activeChapter = useMemo(
    () => chapters.find((c) => c.id === selectedSurahId) || chapters[0],
    [chapters, selectedSurahId]
  );

  const activeTranslationMeta = useMemo(
    () =>
      translations.find((tr) => tr.id === workspace.settings.translationId) ||
      FALLBACK_TRANSLATIONS.find((tr) => tr.id === workspace.settings.translationId),
    [translations, workspace.settings.translationId]
  );

  useEffect(() => {
    void loadTranslationsCatalog();
  }, [loadTranslationsCatalog]);

  useEffect(() => {
    if (browseTab === 'juz') {
      void loadJuzsCatalog();
    }
  }, [browseTab, loadJuzsCatalog]);

  // Load verses when Surah/Mushaf page, translation, or UI language changes
  useEffect(() => {
    let cancelled = false;
    setVersesLoading(true);
    setVersesError(null);

    if (workspace.settings.readingViewMode === 'mushaf') {
      fetchMushafPageVerses(mushafPage, workspace.settings.translationId, workspace.uiLanguage)
        .then((list) => {
          if (!cancelled) {
            setVerses(list);
            if (list[0]) {
              const { surahId, ayahNumber } = parseVerseKey(list[0].verse_key);
              const matched = chapters.find((c) => c.id === surahId);
              if (matched || surahId !== workspace.lastRead.surahId) {
                const chName =
                  matched?.name_simple ||
                  (surahId === workspace.lastRead.surahId ? workspace.lastRead.surahName : `Surah ${surahId}`);
                updateLastRead(surahId, chName, ayahNumber, list[0].page_number, list[0].juz_number);
              }
            }
          }
        })
        .catch((err) => {
          if (!cancelled) setVersesError(err instanceof Error ? err.message : 'Failed to load page');
        })
        .finally(() => {
          if (!cancelled) setVersesLoading(false);
        });
    } else {
      fetchChapterVerses(
        selectedSurahId,
        workspace.settings.translationId,
        chapterPage,
        50,
        workspace.uiLanguage
      )
        .then((res) => {
          if (!cancelled) {
            setVerses(res.verses);
            setTotalChapterPages(res.totalPages);
            if (res.verses[0]) {
              const matched = chapters.find((c) => c.id === selectedSurahId);
              if (matched || selectedSurahId !== workspace.lastRead.surahId) {
                const chName =
                  matched?.name_simple ||
                  (selectedSurahId === workspace.lastRead.surahId
                    ? workspace.lastRead.surahName
                    : `Surah ${selectedSurahId}`);
                updateLastRead(
                  selectedSurahId,
                  chName,
                  res.verses[0].verse_number,
                  res.verses[0].page_number,
                  res.verses[0].juz_number
                );
              }
            }
          }
        })
        .catch((err) => {
          if (!cancelled) setVersesError(err instanceof Error ? err.message : 'Failed to load Surah');
        })
        .finally(() => {
          if (!cancelled) setVersesLoading(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [
    selectedSurahId,
    chapterPage,
    mushafPage,
    workspace.settings.translationId,
    workspace.settings.readingViewMode,
    workspace.uiLanguage,
  ]);

  // Switch page/mode if needed and scroll cleanly to target ayah (> 50 supported)
  useEffect(() => {
    if (!targetScrollAyah) return;
    const neededPage = Math.max(1, Math.ceil(targetScrollAyah / 50));
    if (workspace.settings.readingViewMode !== 'ayah') {
      updateSettings({ readingViewMode: 'ayah' });
      return;
    }
    if (chapterPage !== neededPage) {
      setChapterPage(neededPage);
      return;
    }
    if (versesLoading) return;
    const el = document.getElementById(`ayah-${selectedSurahId}-${targetScrollAyah}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    clearTargetScrollAyah();
  }, [
    targetScrollAyah,
    selectedSurahId,
    chapterPage,
    versesLoading,
    workspace.settings.readingViewMode,
    updateSettings,
    clearTargetScrollAyah,
  ]);

  useEffect(() => {
    if (!audioState.isPlaying || audioState.surahId !== selectedSurahId) return;
    const neededPage = Math.max(1, Math.ceil(audioState.ayahNumber / 50));
    if (workspace.settings.readingViewMode === 'ayah' && chapterPage === neededPage && !versesLoading) {
      const el = document.getElementById(`ayah-${selectedSurahId}-${audioState.ayahNumber}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }, [
    audioState.isPlaying,
    audioState.surahId,
    audioState.ayahNumber,
    selectedSurahId,
    chapterPage,
    versesLoading,
    workspace.settings.readingViewMode,
  ]);

  const handleRunSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const primaryLang = workspace.uiLanguage === 'bn' ? 'bn' : 'en';
      let res = await searchQuran(searchQuery, primaryLang);
      if (primaryLang === 'bn' && res.results.length === 0 && !containsBengaliScript(searchQuery)) {
        res = await searchQuran(searchQuery, 'en');
      }
      setSearchResults(res.results);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const filteredChapters = useMemo(() => {
    const q = surahFilter.trim().toLowerCase();
    if (!q) return chapters;
    return chapters.filter(
      (c) =>
        c.name_simple.toLowerCase().includes(q) ||
        c.translated_name.name.toLowerCase().includes(q) ||
        String(c.id) === q ||
        c.name_arabic.includes(q)
    );
  }, [chapters, surahFilter]);

  return (
    <div className="mx-auto max-w-6xl pb-24 md:pb-10">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Navigation Panel: Surah / Juz / Search */}
        <aside className="lg:col-span-4 lg:sticky lg:top-6 lg:self-start space-y-3">
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--bg-subtle)] p-1">
              {(
                [
                  { id: 'surah', label: t.read.surahs },
                  { id: 'juz', label: t.read.juzs },
                  { id: 'search', label: t.read.searchTab },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setBrowseTab(tab.id)}
                  className={`min-h-[40px] rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    browseTab === tab.id
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm font-semibold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {browseTab === 'surah' && (
              <div className="mt-3 space-y-2.5">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label={t.read.filterSurahsPlaceholder}
                    value={surahFilter}
                    onChange={(e) => setSurahFilter(e.target.value)}
                    placeholder={t.read.filterSurahsPlaceholder}
                    className="min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-9 pr-3 text-sm text-[var(--text-primary)]"
                  />
                </div>
                <div className="max-h-[360px] lg:max-h-[540px] overflow-y-auto divide-y divide-[var(--border-hairline)]">
                  {filteredChapters.length === 0
                    ? Array.from({ length: 6 }).map((_, i) => (
                        <div key={i} className="h-14 my-1 rounded bg-[var(--bg-subtle)] animate-pulse" />
                      ))
                    : filteredChapters.map((ch) => {
                        const active = ch.id === selectedSurahId && workspace.settings.readingViewMode === 'ayah';
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => {
                              updateSettings({ readingViewMode: 'ayah' });
                              setSelectedSurahId(ch.id);
                              setChapterPage(1);
                            }}
                            className={`flex min-h-[56px] w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors ${
                              active
                                ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                                : 'hover:bg-[var(--bg-subtle)]'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                                <span className="tabular-nums mr-1.5 text-[var(--text-muted)]">{ch.id}.</span>
                                {ch.name_simple}
                              </p>
                              <p className="text-xs text-[var(--text-muted)] truncate">
                                {ch.translated_name.name} · {ch.verses_count} {t.read.verses}
                              </p>
                            </div>
                            <span dir="rtl" className="font-arabic-uthmani text-lg text-[var(--accent-text)] shrink-0">
                              {ch.name_arabic}
                            </span>
                          </button>
                        );
                      })}
                </div>
              </div>
            )}

            {browseTab === 'juz' && (
              <div className="mt-3 max-h-[420px] lg:max-h-[560px] overflow-y-auto grid grid-cols-2 gap-2">
                {juzs.map((j) => {
                  const firstSurah = Number(Object.keys(j.verse_mapping)[0] || '1');
                  return (
                    <button
                      key={j.juz_number}
                      type="button"
                      onClick={() => {
                        updateSettings({ readingViewMode: 'ayah' });
                        setSelectedSurahId(firstSurah);
                        setChapterPage(1);
                      }}
                      className="flex min-h-[56px] flex-col justify-center rounded-xl border border-[var(--border-hairline)] p-3 text-left hover:bg-[var(--bg-subtle)]"
                    >
                      <span className="text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                        {t.read.juz} {j.juz_number}
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                        {j.verses_count} {t.read.verses}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {browseTab === 'search' && (
              <div className="mt-3 space-y-3">
                <form onSubmit={handleRunSearch} className="flex gap-2">
                  <input
                    type="search"
                    aria-label="Search Quran text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t.read.searchPlaceholder}
                    className="min-h-[44px] flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-primary-hover)]"
                  >
                    {t.read.searchBtn}
                  </button>
                </form>

                {searching ? (
                  <div className="space-y-2 animate-pulse">
                    <div className="h-14 rounded-xl bg-[var(--bg-subtle)]" />
                    <div className="h-14 rounded-xl bg-[var(--bg-subtle)]" />
                  </div>
                ) : searchResults.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    {searchQuery ? t.read.noResults : t.read.searchEmpty}
                  </p>
                ) : (
                  <div className="max-h-[420px] overflow-y-auto divide-y divide-[var(--border-hairline)]">
                    {searchResults.map((r) => {
                      const { surahId, ayahNumber } = parseVerseKey(r.verse_key);
                      return (
                        <button
                          key={r.verse_key}
                          type="button"
                          onClick={() => {
                            updateSettings({ readingViewMode: 'ayah' });
                            setSelectedSurahId(surahId);
                            setChapterPage(Math.ceil(ayahNumber / 50));
                          }}
                          className="w-full py-3 px-2 text-left hover:bg-[var(--bg-subtle)]"
                        >
                          <p className="text-xs font-semibold text-[var(--accent-text)]">
                            {r.verse_key}
                          </p>
                          <p dir="rtl" className="font-arabic-uthmani text-lg text-[var(--text-primary)] mt-1">
                            {r.text}
                          </p>
                          {r.translations?.[0] && (
                            <p className="text-xs text-[var(--text-secondary)] mt-1 line-clamp-2">
                              {stripHtmlTags(r.translations[0].text)}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>

        {/* Right Reader Canvas */}
        <section className="lg:col-span-8 space-y-4">
          {/* Reader Toolbar */}
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[var(--text-primary)]">
                  {workspace.settings.readingViewMode === 'mushaf'
                    ? `${t.read.mushafView} · ${t.read.page} ${mushafPage}`
                    : activeChapter
                    ? `${activeChapter.id}. ${activeChapter.name_simple}`
                    : `Surah ${selectedSurahId}`}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {workspace.settings.readingViewMode === 'mushaf'
                    ? t.read.madaniMushafSubtitle
                    : activeChapter
                    ? `${activeChapter.translated_name.name} · ${activeChapter.revelation_place} · ${activeChapter.verses_count} ${t.read.verses}`
                    : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center rounded-xl bg-[var(--bg-subtle)] p-1">
                  <button
                    type="button"
                    onClick={() => updateSettings({ readingViewMode: 'ayah' })}
                    className={`min-h-[38px] rounded-lg px-3 text-xs font-medium whitespace-nowrap ${
                      workspace.settings.readingViewMode === 'ayah'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm font-semibold'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {t.read.ayahView}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMushafPage(verses[0]?.page_number || workspace.lastRead.pageNumber || 1);
                      updateSettings({ readingViewMode: 'mushaf' });
                    }}
                    className={`min-h-[38px] rounded-lg px-3 text-xs font-medium whitespace-nowrap ${
                      workspace.settings.readingViewMode === 'mushaf'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm font-semibold'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {t.read.mushafView}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTajweedRuleClass(null);
                    setTajweedModalOpen(true);
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <Palette className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>{t.read.tajweedGuideBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowReaderControls((s) => !s)}
                  aria-expanded={showReaderControls}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                  <span>{t.read.displayBtn}</span>
                </button>
              </div>
            </div>

            {showReaderControls && (
              <div className="mt-4 grid grid-cols-1 gap-4 border-t border-[var(--border-hairline)] pt-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    {t.read.scriptStyleLabel}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => updateSettings({ scriptStyle: 'uthmani' })}
                      className={`min-h-[40px] rounded-xl border text-xs font-medium ${
                        workspace.settings.scriptStyle === 'uthmani'
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'border-[var(--border-hairline)] text-[var(--text-primary)]'
                      }`}
                    >
                      {t.read.scriptUthmani}
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSettings({ scriptStyle: 'indopak' })}
                      className={`min-h-[40px] rounded-xl border text-xs font-medium ${
                        workspace.settings.scriptStyle === 'indopak'
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'border-[var(--border-hairline)] text-[var(--text-primary)]'
                      }`}
                    >
                      {t.read.scriptIndoPak}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-end gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({ showTranslation: !workspace.settings.showTranslation })
                    }
                    className={`min-h-[40px] flex-1 rounded-xl border px-3 text-xs font-medium ${
                      workspace.settings.showTranslation
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {workspace.settings.showTranslation ? t.read.translationOn : t.read.translationOff}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSettings({ showTajweed: !workspace.settings.showTajweed })}
                    className={`min-h-[40px] flex-1 rounded-xl border px-3 text-xs font-medium ${
                      workspace.settings.showTajweed
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {workspace.settings.showTajweed ? t.read.tajweedOn : t.read.tajweedOff}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTajweedRuleClass(null);
                      setTajweedModalOpen(true);
                    }}
                    className="min-h-[40px] rounded-xl border border-[var(--border-hairline)] px-3 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--accent-soft)]"
                  >
                    {t.read.tajweedGuideBtn}
                  </button>
                </div>

                <div>
                  <label htmlFor="reader-arabic-size" className="block text-xs text-[var(--text-secondary)] mb-1">
                    {t.read.arabicSizeLabel}: <span className="tabular-nums">{workspace.settings.arabicFontSize}px</span>
                  </label>
                  <input
                    id="reader-arabic-size"
                    type="range"
                    min={22}
                    max={46}
                    value={workspace.settings.arabicFontSize}
                    onChange={(e) => updateSettings({ arabicFontSize: Number(e.target.value) })}
                    className="w-full accent-[var(--accent-primary)]"
                  />
                </div>

                <div>
                  <label htmlFor="reader-trans-size" className="block text-xs text-[var(--text-secondary)] mb-1">
                    {t.read.translationSizeLabel}:{' '}
                    <span className="tabular-nums">{workspace.settings.translationFontSize}px</span>
                  </label>
                  <input
                    id="reader-trans-size"
                    type="range"
                    min={13}
                    max={24}
                    value={workspace.settings.translationFontSize}
                    onChange={(e) => updateSettings({ translationFontSize: Number(e.target.value) })}
                    className="w-full accent-[var(--accent-primary)]"
                  />
                </div>
              </div>
            )}
          </div>

          <p className="px-1 text-xs text-[var(--text-muted)]">{t.read.tapTranslationHint}</p>

          {/* Bismillah Header in Ayah Mode */}
          {workspace.settings.readingViewMode === 'ayah' &&
            activeChapter?.bismillah_pre &&
            chapterPage === 1 && (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-5 px-4 text-center">
                <p dir="rtl" className="font-arabic-uthmani text-2xl sm:text-3xl text-[var(--text-primary)]">
                  {t.read.bismillah}
                </p>
              </div>
            )}

          {/* Verses List or Mushaf Page */}
          {versesLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3 animate-pulse"
                >
                  <div className="h-8 w-3/4 ml-auto rounded bg-[var(--bg-subtle)]" />
                  <div className="h-4 w-full rounded bg-[var(--bg-subtle)]" />
                  <div className="h-4 w-2/3 rounded bg-[var(--bg-subtle)]" />
                </div>
              ))}
            </div>
          ) : versesError ? (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-center">
              <p className="text-sm text-[var(--text-secondary)]">{versesError}</p>
            </div>
          ) : workspace.settings.readingViewMode === 'mushaf' ? (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-8">
              <div
                dir="rtl"
                style={{
                  fontSize: `${workspace.settings.arabicFontSize}px`,
                  lineHeight: workspace.settings.lineSpacing,
                }}
                className={`text-justify ${
                  workspace.settings.scriptStyle === 'indopak'
                    ? 'font-arabic-indopak'
                    : 'font-arabic-uthmani'
                } text-[var(--text-primary)]`}
              >
                {verses.map((v) => {
                  const text =
                    workspace.settings.scriptStyle === 'indopak' && v.text_indopak
                      ? v.text_indopak
                      : v.text_uthmani;
                  return (
                    <button
                      key={v.verse_key}
                      type="button"
                      onClick={() => setActiveAyahForDrawer(v)}
                      className="inline text-right hover:bg-[var(--accent-soft)] rounded px-1 transition-colors"
                    >
                      <span>{text}</span>
                      <span className="mx-1.5 text-sm text-[var(--accent-text)] tabular-nums">
                        ﴿{v.verse_number}﴾
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-6 flex items-center justify-between border-t border-[var(--border-hairline)] pt-4">
                <button
                  type="button"
                  disabled={mushafPage <= 1}
                  onClick={() => setMushafPage((p) => Math.max(1, p - 1))}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[var(--border-hairline)] px-4 text-xs font-medium text-[var(--text-primary)] disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  <span>{t.read.prevPage}</span>
                </button>
                <span className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
                  {t.read.page} {mushafPage} / 604
                </span>
                <button
                  type="button"
                  disabled={mushafPage >= 604}
                  onClick={() => setMushafPage((p) => Math.min(604, p + 1))}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[var(--border-hairline)] px-4 text-xs font-medium text-[var(--text-primary)] disabled:opacity-40"
                >
                  <span>{t.read.nextPage}</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {verses.map((v) => {
                const { surahId, ayahNumber } = parseVerseKey(v.verse_key);
                const highlight = workspace.highlights.find((h) => h.verseKey === v.verse_key);
                const isBookmarked = workspace.bookmarks.some((b) => b.verseKey === v.verse_key);
                const hasNote = workspace.notes.some((n) => n.verseKey === v.verse_key);
                const arabicText =
                  workspace.settings.scriptStyle === 'indopak' && v.text_indopak
                    ? v.text_indopak
                    : v.text_uthmani;

                const verseTranslation =
                  v.translations?.find((tr) => tr.resource_id === workspace.settings.translationId) ||
                  v.translations?.[0];
                const isTajweedRendered =
                  workspace.settings.showTajweed &&
                  workspace.settings.scriptStyle === 'uthmani' &&
                  Boolean(v.text_uthmani_tajweed);

                const isPlayingThisAyah =
                  audioState.isPlaying &&
                  audioState.surahId === surahId &&
                  audioState.ayahNumber === ayahNumber;

                const cardClass = isPlayingThisAyah
                  ? 'border-emerald-500/80 bg-emerald-50/70 dark:bg-emerald-950/40 shadow-lg ring-2 ring-emerald-500/30'
                  : highlight
                  ? HIGHLIGHT_CLASSES[highlight.color]
                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)]';

                return (
                  <article
                    key={v.verse_key}
                    id={`ayah-${surahId}-${ayahNumber}`}
                    className={`rounded-2xl border p-5 transition-all ${cardClass}`}
                  >
                    {isPlayingThisAyah && (
                      <div className="mb-3 inline-flex items-center gap-2 rounded-xl bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 animate-pulse">
                        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-ping" />
                        <span>NOW PLAYING · বর্তমানে পঠিত হচ্ছে</span>
                      </div>
                    )}

                    {/* Top Row: Reference + Non-overlapping Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-hairline)]">
                      <span className="text-xs font-semibold text-[var(--accent-text)] tabular-nums">
                        {v.verse_key} · {t.read.page} {v.page_number} · {t.read.juz} {v.juz_number}
                        {hasNote ? ` · ${t.read.noteSavedLabel}` : ''}
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Play Ayah ${v.verse_key}`}
                          onClick={() => void playSurahAyah(surahId, ayahNumber)}
                          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--accent-text)]"
                        >
                          <Play className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Bookmark Ayah ${v.verse_key}`}
                          onClick={() =>
                            toggleBookmark(
                              surahId,
                              activeChapter?.name_simple || `Surah ${surahId}`,
                              ayahNumber
                            )
                          }
                          className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl hover:bg-[var(--bg-subtle)] ${
                            isBookmarked ? 'text-[var(--accent-text)]' : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          <Bookmark className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveAyahForDrawer(v)}
                          className="min-h-[44px] rounded-xl px-3 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--accent-soft)] transition-colors"
                        >
                          {t.read.deepUnderstanding}
                        </button>
                        <button
                          type="button"
                          aria-label={`Report error on Ayah ${v.verse_key}`}
                          onClick={() => setActiveAyahForDrawer(v)}
                          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                        >
                          <AlertCircle className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {/* Arabic Text (Complete, never truncated, RTL) */}
                    {isTajweedRendered ? (
                      <div className="mt-4 w-full text-right">
                        <p
                          dir="rtl"
                          style={{
                            fontSize: `${workspace.settings.arabicFontSize}px`,
                            lineHeight: workspace.settings.lineSpacing,
                          }}
                          className="font-arabic-uthmani text-[var(--text-primary)]"
                        >
                          {renderTajweedText(v.text_uthmani_tajweed || '', workspace.uiLanguage, (cls) => {
                            setActiveTajweedRuleClass(cls);
                            setTajweedModalOpen(true);
                          })}
                        </p>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveAyahForDrawer(v)}
                        aria-label={`Open Deep Understanding for Arabic Ayah ${v.verse_key}`}
                        className="mt-4 block w-full text-right rounded-xl p-1 -m-1 hover:bg-[var(--bg-subtle)]/50 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] transition-colors"
                      >
                        <p
                          dir="rtl"
                          style={{
                            fontSize: `${workspace.settings.arabicFontSize}px`,
                            lineHeight: workspace.settings.lineSpacing,
                          }}
                          className={`${
                            workspace.settings.scriptStyle === 'indopak'
                              ? 'font-arabic-indopak'
                              : 'font-arabic-uthmani'
                          } text-[var(--text-primary)]`}
                        >
                          {arabicText}
                        </p>
                      </button>
                    )}

                    {/* Translation (clickable for Deep Understanding) with Mandatory Source/Author Attribution */}
                    {workspace.settings.showTranslation && verseTranslation && (
                      <button
                        type="button"
                        dir="ltr"
                        onClick={() => setActiveAyahForDrawer(v)}
                        aria-label={`Open Deep Understanding for Ayah ${v.verse_key} translation`}
                        className="mt-4 block w-full rounded-xl p-2 -m-2 text-left space-y-1.5 hover:bg-[var(--bg-subtle)]/70 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] transition-colors cursor-pointer"
                      >
                        <p
                          style={{ fontSize: `${workspace.settings.translationFontSize}px` }}
                          className="leading-relaxed text-[var(--text-secondary)]"
                        >
                          {stripHtmlTags(verseTranslation.text)}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {t.read.translationPrefix}:{' '}
                          {activeTranslationMeta?.name ||
                            `Edition #${workspace.settings.translationId}`}
                          {activeTranslationMeta?.author_name
                            ? ` · ${activeTranslationMeta.author_name}`
                            : ''}{' '}
                          · <span className="text-[var(--accent-text)] font-medium">{t.read.deepUnderstanding}</span>
                        </p>
                      </button>
                    )}
                  </article>
                );
              })}

              {/* Surah Pagination / Next & Prev Surah */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                {chapterPage > 1 ? (
                  <button
                    type="button"
                    onClick={() => setChapterPage((p) => p - 1)}
                    className="min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 text-xs font-medium text-[var(--text-primary)]"
                  >
                    {t.read.prevVerses}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={selectedSurahId <= 1}
                    onClick={() => {
                      setSelectedSurahId(Math.max(1, selectedSurahId - 1));
                      setChapterPage(1);
                    }}
                    className="min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 text-xs font-medium text-[var(--text-primary)] disabled:opacity-40"
                  >
                    {t.read.prevSurah}
                  </button>
                )}

                {chapterPage < totalChapterPages ? (
                  <button
                    type="button"
                    onClick={() => setChapterPage((p) => p + 1)}
                    className="min-h-[44px] rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-medium text-white"
                  >
                    {t.read.nextVerses} ({t.read.page} {chapterPage + 1}/{totalChapterPages})
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={selectedSurahId >= 114}
                    onClick={() => {
                      setSelectedSurahId(Math.min(114, selectedSurahId + 1));
                      setChapterPage(1);
                    }}
                    className="min-h-[44px] rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-medium text-white disabled:opacity-40"
                  >
                    {t.read.nextSurah}
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      {activeAyahForDrawer && (
        <Suspense fallback={null}>
          <AyahDrawer
            verse={activeAyahForDrawer}
            surahName={activeChapter?.name_simple || `Surah ${selectedSurahId}`}
            onClose={() => setActiveAyahForDrawer(null)}
            onJumpToAyah={(targetSurah, targetAyah) => {
              updateSettings({ readingViewMode: 'ayah' });
              setChapterPage(Math.max(1, Math.ceil(targetAyah / 50)));
              openSurahAtAyah(targetSurah, targetAyah);
            }}
          />
        </Suspense>
      )}

      {tajweedModalOpen && (
        <Suspense fallback={null}>
          <TajweedLegendModal
            open={tajweedModalOpen}
            initialRuleClass={activeTajweedRuleClass}
            showTajweed={workspace.settings.showTajweed}
            onToggleTajweed={() =>
              updateSettings({ showTajweed: !workspace.settings.showTajweed })
            }
            onClose={() => setTajweedModalOpen(false)}
            uiLanguage={workspace.uiLanguage}
          />
        </Suspense>
      )}

      {/* Sticky Floating Reader Dock for uninterrupted scrolling & quick access */}
      <div className="fixed bottom-16 left-4 right-4 z-40 mx-auto max-w-xl rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 p-3 shadow-2xl backdrop-blur-md flex items-center justify-between gap-3 md:bottom-6">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] font-bold text-xs">
            {selectedSurahId}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
              {activeChapter?.name_simple || `Surah ${selectedSurahId}`}
            </p>
            <p className="text-[10px] text-[var(--text-muted)] truncate">
              {audioState.isPlaying && audioState.surahId === selectedSurahId
                ? `Playing Ayah ${audioState.ayahNumber}`
                : activeChapter?.translated_name.name}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void playSurahAyah(selectedSurahId, 1)}
            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-[var(--accent-primary)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-primary-hover)] shadow-sm"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Play Surah</span>
          </button>
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <span>↑ Top</span>
          </button>
        </div>
      </div>
    </div>
  );
};
