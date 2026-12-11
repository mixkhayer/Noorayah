import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Bookmark,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Minus,
  Play,
  Plus,
  RefreshCw,
  Share2,
  Volume2,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { getUiStrings } from '../i18n/translations';
import {
  fetchAsbabAlNuzulForAyah,
  fetchHadithReferencesForAyah,
  fetchScholarlyBookForAyah,
  fetchSingleVersePreview,
  fetchSurahContextInfo,
  fetchVerseDetailForUnderstanding,
} from '../services/deepUnderstandingApi';
import {
  FALLBACK_TRANSLATIONS,
  buildVerifiedExternalLinks,
  extractCrossReferencedVerseKeys,
  formatScholarlyCitation,
  parseVerseKey,
  shouldDisplayForReliabilityFilter,
  stripHtmlTags,
} from '../utils/quranHelpers';
import { ReliabilityBadge } from './ReliabilityBadge';
import type {
  AsbabNuzulItem,
  ChapterInfoDetail,
  HadithReferenceItem,
  HighlightColor,
  ReliabilityFilterMode,
  ReliabilityLevel,
  ScholarlyBookSource,
  ScholarlyEntryKind,
  ScholarlyExplanationCard,
  Verse,
} from '../types/quran';

type DeepTabId = 'meaning' | 'tafsir' | 'asbab' | 'context' | 'related';

interface AyahDrawerProps {
  verse: Verse | null;
  surahName: string;
  onClose: () => void;
  onJumpToAyah?: (surahId: number, ayahNumber: number) => void;
}

const HIGHLIGHT_CHOICES: Array<{ id: HighlightColor; label: string; swatch: string }> = [
  { id: 'emerald', label: 'Emerald', swatch: 'bg-emerald-500' },
  { id: 'amber', label: 'Amber', swatch: 'bg-amber-500' },
  { id: 'sky', label: 'Sky', swatch: 'bg-sky-500' },
  { id: 'rose', label: 'Rose', swatch: 'bg-rose-500' },
];

export const AyahDrawer: React.FC<AyahDrawerProps> = ({
  verse,
  surahName,
  onClose,
  onJumpToAyah,
}) => {
  const {
    workspace,
    chapters,
    translations,
    scholarlySources,
    methodologyModalOpen,
    adminSourcesOpen,
    loadScholarlySourcesCatalog,
    loadTranslationsCatalog,
    setMethodologyModalOpen,
    toggleBookmark,
    setHighlight,
    saveAyahNote,
    setAyahStudyStatus,
    submitErrorReport,
    playSurahAyah,
    openSurahAtAyah,
    pushToast,
  } = useApp();

  const t = getUiStrings(workspace.uiLanguage);

  const [activeTab, setActiveTab] = useState<DeepTabId>('meaning');
  const [hydratedVerse, setHydratedVerse] = useState<Verse | null>(null);
  const [verseLoading, setVerseLoading] = useState(false);
  const [playingWordId, setPlayingWordId] = useState<number | null>(null);
  const wordAudioRef = useRef<HTMLAudioElement | null>(null);

  // Scholarly explanations state
  const [tafsirCards, setTafsirCards] = useState<ScholarlyExplanationCard[]>([]);
  const [hadithItems, setHadithItems] = useState<HadithReferenceItem[]>([]);
  const [asbabItems, setAsbabItems] = useState<AsbabNuzulItem[]>([]);
  const [scholarLoading, setScholarLoading] = useState(false);
  const [scholarError, setScholarError] = useState(false);
  const [reloadSeq, setReloadSeq] = useState(0);

  // Context & Related state
  const [prevVerse, setPrevVerse] = useState<Verse | null>(null);
  const [nextVerse, setNextVerse] = useState<Verse | null>(null);
  const [surahInfo, setSurahInfo] = useState<ChapterInfoDetail | null>(null);
  const [contextLoading, setContextLoading] = useState(false);
  const [relatedPreviews, setRelatedPreviews] = useState<Record<string, Verse>>({});

  // Filter & UI state inside Tafsir tab
  const [reliabilityFilter, setReliabilityFilter] = useState<ReliabilityFilterMode>('levels_1_3');
  const [typeFilter, setTypeFilter] = useState<'all' | ScholarlyEntryKind>('all');
  const [languageFilter, setLanguageFilter] = useState<string>('all');
  const [bookFilter, setBookFilter] = useState<string>('all');
  const [compareSideBySide, setCompareSideBySide] = useState(false);
  const [tafsirFontSize, setTafsirFontSize] = useState(14);
  const [expandedCardIds, setExpandedCardIds] = useState<Record<string, boolean>>({});
  const [worldwideExpanded, setWorldwideExpanded] = useState(false);

  // Personal Note & Reporting state
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [copied, setCopied] = useState(false);
  const [textReportOpen, setTextReportOpen] = useState(false);
  const [textReportInput, setTextReportInput] = useState('');
  const [wrongLevelTarget, setWrongLevelTarget] = useState<{
    sourceId: string;
    sourceTitle: string;
    currentLevel: ReliabilityLevel | null;
  } | null>(null);
  const [wrongLevelProposed, setWrongLevelProposed] = useState<ReliabilityLevel>(4);
  const [wrongLevelReason, setWrongLevelReason] = useState('');

  const displayVerse = hydratedVerse || verse;
  const verseKey = verse?.verse_key || '';
  const { surahId, ayahNumber } = parseVerseKey(verseKey || '1:1');

  const activeChapter = useMemo(
    () => chapters.find((c) => c.id === surahId),
    [chapters, surahId]
  );

  const activeTranslationMeta = useMemo(
    () =>
      translations.find((tr) => tr.id === workspace.settings.translationId) ||
      FALLBACK_TRANSLATIONS.find((tr) => tr.id === workspace.settings.translationId),
    [translations, workspace.settings.translationId]
  );

  const chapterVerseCounts = useMemo(() => {
    const counts: Record<number, number> = {};
    for (const c of chapters) {
      counts[c.id] = c.verses_count;
    }
    return counts;
  }, [chapters]);

  const primaryQuranSource = useMemo(() => {
    const targetId =
      workspace.settings.scriptStyle === 'indopak' ? 'quran_indopak_v4' : 'quran_uthmani_v4';
    return scholarlySources.find((s) => s.id === targetId) || scholarlySources.find((s) => s.type === 'quran');
  }, [scholarlySources, workspace.settings.scriptStyle]);

  const existingNote = verseKey
    ? workspace.notes.find((n) => n.verseKey === verseKey)?.text || ''
    : '';
  const isBookmarked = verseKey
    ? workspace.bookmarks.some((b) => b.verseKey === verseKey)
    : false;
  const activeHighlight = verseKey
    ? workspace.highlights.find((h) => h.verseKey === verseKey)?.color || null
    : null;
  const studyEntry = verseKey
    ? (workspace.readLater || []).find((item) => item.verseKey === verseKey)
    : undefined;

  // Reset per-ayah transient state only when switching to a different ayah
  useEffect(() => {
    setNoteOpen(false);
    setNoteDraft(existingNote);
    setTextReportInput('');
    setTextReportOpen(false);
    setWrongLevelTarget(null);
    setWrongLevelReason('');
    setCopied(false);
    setExpandedCardIds({});
    setWorldwideExpanded(false);
    setBookFilter('all');
    setLanguageFilter('all');
    setTypeFilter('all');
    setHydratedVerse(null);
    setPrevVerse(null);
    setNextVerse(null);
    setSurahInfo(null);
    setRelatedPreviews({});
  }, [verseKey]);

  // Keep note draft synced with external updates when editor is closed
  useEffect(() => {
    if (!noteOpen) {
      setNoteDraft(existingNote);
    }
  }, [verseKey, existingNote, noteOpen]);

  // Cleanup word audio playback on unmount or close
  useEffect(() => {
    return () => {
      wordAudioRef.current?.pause();
    };
  }, []);

  // Load verse words (with audio_url and matching uiLanguage word-by-word meaning) if missing or stale language
  useEffect(() => {
    if (!verse) return;
    void loadTranslationsCatalog();
    void loadScholarlySourcesCatalog();

    const expectedWordLang = workspace.uiLanguage === 'bn' ? 'bengali' : 'english';
    const hasExpectedWordLang = Boolean(
      verse.words?.some(
        (w) =>
          w.char_type_name === 'word' &&
          (w.translation?.language_name || '').toLowerCase() === expectedWordLang
      )
    );

    const needsWordHydration =
      !verse.words ||
      verse.words.length === 0 ||
      !verse.words.some((w) => w.char_type_name === 'word' && w.audio_url) ||
      !hasExpectedWordLang;

    if (!needsWordHydration) {
      setHydratedVerse(verse);
      return;
    }

    let cancelled = false;
    setVerseLoading(true);
    fetchVerseDetailForUnderstanding(
      verse.verse_key,
      workspace.settings.translationId,
      workspace.uiLanguage
    )
      .then((full) => {
        if (!cancelled) setHydratedVerse(full);
      })
      .catch(() => {
        if (!cancelled) setHydratedVerse(verse);
      })
      .finally(() => {
        if (!cancelled) setVerseLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    verse,
    workspace.settings.translationId,
    workspace.uiLanguage,
    loadTranslationsCatalog,
    loadScholarlySourcesCatalog,
  ]);

  // Fetch scholarly tafsirs, asbab al-nuzul, and hadith commentary on demand
  useEffect(() => {
    if (!verse) return;
    let cancelled = false;
    setScholarLoading(true);
    setScholarError(false);

    const run = async () => {
      try {
        const catalog = await loadScholarlySourcesCatalog();
        const reviewedBooks = catalog.filter((b) => b.level !== null && b.type === 'tafsir');

        // Priority: user's chosen Tafsir + UI language books + core Arabic works
        const userLang = workspace.uiLanguage === 'bn' ? 'bn' : 'en';
        const priorityBooks: ScholarlyBookSource[] = [];
        const pickedIds = new Set<string>();

        const addBook = (b?: ScholarlyBookSource) => {
          if (b && !pickedIds.has(b.id)) {
            pickedIds.add(b.id);
            priorityBooks.push(b);
          }
        };

        addBook(reviewedBooks.find((b) => b.quranComTafsirId === workspace.settings.tafsirId));
        for (const b of reviewedBooks) {
          if (b.languageCode === userLang) addBook(b);
        }
        if (userLang !== 'en') {
          addBook(reviewedBooks.find((b) => b.id === 'qc_169'));
        }
        // Core Arabic classical works
        addBook(reviewedBooks.find((b) => b.id === 'qc_14'));
        addBook(reviewedBooks.find((b) => b.id === 'qc_91'));
        addBook(reviewedBooks.find((b) => b.id === 'qc_16'));

        // If user selected a specific language or book filter, include matching books
        for (const b of reviewedBooks) {
          if (
            (languageFilter !== 'all' && b.languageCode === languageFilter) ||
            (bookFilter !== 'all' && b.id === bookFilter) ||
            worldwideExpanded
          ) {
            addBook(b);
          }
        }

        const [tafsirResults, asbabRes, hadithRes] = await Promise.all([
          Promise.allSettled(
            priorityBooks.map((b) => fetchScholarlyBookForAyah(b, surahId, ayahNumber))
          ),
          fetchAsbabAlNuzulForAyah(surahId, ayahNumber, catalog),
          fetchHadithReferencesForAyah(surahId, ayahNumber, workspace.uiLanguage, catalog),
        ]);

        if (cancelled) return;

        const cards: ScholarlyExplanationCard[] = [];
        let allRejected = priorityBooks.length > 0;
        for (const res of tafsirResults) {
          if (res.status === 'fulfilled') {
            allRejected = false;
            if (res.value) cards.push(res.value);
          }
        }

        setTafsirCards(cards);
        setAsbabItems(asbabRes.items);
        setHadithItems(hadithRes);
        if (allRejected && asbabRes.hadNetworkError) {
          setScholarError(true);
        }
      } catch {
        if (!cancelled) setScholarError(true);
      } finally {
        if (!cancelled) setScholarLoading(false);
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [
    verse?.verse_key,
    surahId,
    ayahNumber,
    workspace.uiLanguage,
    workspace.settings.tafsirId,
    languageFilter,
    bookFilter,
    worldwideExpanded,
    reloadSeq,
    loadScholarlySourcesCatalog,
  ]);

  // Fetch Previous/Next Ayah + Surah Introduction when Context tab opens
  useEffect(() => {
    if (!verse || activeTab !== 'context') return;
    let cancelled = false;
    setContextLoading(true);

    const maxAyahs = activeChapter?.verses_count || 286;
    Promise.allSettled([
      ayahNumber > 1
        ? fetchSingleVersePreview(
            `${surahId}:${ayahNumber - 1}`,
            workspace.settings.translationId,
            workspace.uiLanguage
          )
        : Promise.resolve(null),
      ayahNumber < maxAyahs
        ? fetchSingleVersePreview(
            `${surahId}:${ayahNumber + 1}`,
            workspace.settings.translationId,
            workspace.uiLanguage
          )
        : Promise.resolve(null),
      fetchSurahContextInfo(surahId, workspace.uiLanguage),
    ])
      .then(([prevRes, nextRes, infoRes]) => {
        if (cancelled) return;
        setPrevVerse(prevRes.status === 'fulfilled' ? prevRes.value : null);
        setNextVerse(nextRes.status === 'fulfilled' ? nextRes.value : null);
        setSurahInfo(infoRes.status === 'fulfilled' ? infoRes.value : null);
      })
      .finally(() => {
        if (!cancelled) setContextLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [verse?.verse_key, activeTab, surahId, ayahNumber, activeChapter?.verses_count, workspace.settings.translationId, workspace.uiLanguage]);

  // Build unified filtered explanation cards for Tafsir tab
  const allExplanationCards = useMemo<ScholarlyExplanationCard[]>(() => {
    const merged: ScholarlyExplanationCard[] = [...tafsirCards];

    for (const h of hadithItems) {
      merged.push({
        id: h.id,
        kind: 'hadith',
        bookId: h.sourceId,
        titleEn: h.bookTitleEn,
        titleOriginal: h.bookTitleOriginal,
        author: h.author,
        authorEra: h.authorEra,
        languageCode: h.languageLabel.toLowerCase().includes('bengali') ? 'bn' : 'en',
        languageLabel: h.languageLabel,
        textDir: h.textDir,
        edition: h.edition,
        text: h.text,
        gradingSummary: h.gradingSummary,
        graderName: h.graderName,
        hadithNumber: h.hadithNumber,
        isWeak: h.isWeak,
        reliabilityLevel: h.reliabilityLevel,
        reliabilityScope: h.reliabilityScope,
        levelReason: h.levelReason,
        reviewedBy: h.reviewedBy,
        lastReviewedDate: h.lastReviewedDate,
        version: h.version,
        license: h.license,
        sourceUrl: h.sourceUrl,
      });
    }

    for (const a of asbabItems) {
      merged.push({
        id: a.id,
        kind: 'asbab',
        bookId: a.sourceId,
        titleEn: a.titleEn,
        titleOriginal: a.titleOriginal,
        author: a.author,
        authorEra: a.authorEra,
        languageCode: a.textDir === 'rtl' ? 'ar' : 'en',
        languageLabel: a.languageLabel,
        textDir: a.textDir,
        edition: a.edition,
        text: a.text,
        reliabilityLevel: a.reliabilityLevel,
        reliabilityScope: a.reliabilityScope,
        levelReason: a.levelReason,
        reviewedBy: a.reviewedBy,
        lastReviewedDate: a.lastReviewedDate,
        version: a.version,
        license: a.license,
        sourceUrl: a.sourceUrl,
      });
    }

    return merged;
  }, [tafsirCards, hadithItems, asbabItems]);

  const filteredCards = useMemo(() => {
    return allExplanationCards
      .filter((c) => shouldDisplayForReliabilityFilter(c.reliabilityLevel, reliabilityFilter))
      .filter((c) => (typeFilter === 'all' ? true : c.kind === typeFilter))
      .filter((c) => (languageFilter === 'all' ? true : c.languageCode === languageFilter))
      .filter((c) => (bookFilter === 'all' ? true : c.bookId === bookFilter));
  }, [allExplanationCards, reliabilityFilter, typeFilter, languageFilter, bookFilter]);

  const filteredAsbabItems = useMemo(
    () =>
      asbabItems.filter((item) =>
        shouldDisplayForReliabilityFilter(item.reliabilityLevel, reliabilityFilter)
      ),
    [asbabItems, reliabilityFilter]
  );

  // Extract valid cross-referenced verse keys strictly from loaded scholarly tafsirs
  const crossRefKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const card of tafsirCards) {
      const extracted = extractCrossReferencedVerseKeys(
        card.rawHtml || card.text,
        verseKey,
        chapterVerseCounts
      );
      for (const k of extracted) {
        keys.add(k);
        if (keys.size >= 8) break;
      }
      if (keys.size >= 8) break;
    }
    return Array.from(keys);
  }, [tafsirCards, verseKey, chapterVerseCounts]);

  // If currently on 'related' tab but new ayah has no cross-refs, bounce cleanly to 'meaning'
  useEffect(() => {
    if (activeTab === 'related' && crossRefKeys.length === 0) {
      setActiveTab('meaning');
    }
  }, [activeTab, crossRefKeys.length]);

  // Load previews for cross-referenced ayahs when Related tab opens
  useEffect(() => {
    if (!verse || activeTab !== 'related' || crossRefKeys.length === 0) return;
    let cancelled = false;
    Promise.allSettled(
      crossRefKeys.map((k) =>
        fetchSingleVersePreview(k, workspace.settings.translationId, workspace.uiLanguage)
      )
    ).then((results) => {
      if (cancelled) return;
      const map: Record<string, Verse> = {};
      results.forEach((res, idx) => {
        if (res.status === 'fulfilled' && res.value) {
          map[crossRefKeys[idx]] = res.value;
        }
      });
      setRelatedPreviews(map);
    });
    return () => {
      cancelled = true;
    };
  }, [
    verse?.verse_key,
    activeTab,
    crossRefKeys,
    workspace.settings.translationId,
    workspace.uiLanguage,
  ]);

  const visibleTabs = useMemo(() => {
    const base: Array<{ id: DeepTabId; label: string }> = [
      { id: 'meaning', label: t.deep.tabs.meaning },
      { id: 'tafsir', label: t.deep.tabs.tafsir },
      { id: 'asbab', label: t.deep.tabs.asbab },
      { id: 'context', label: t.deep.tabs.context },
    ];
    if (crossRefKeys.length > 0) {
      base.push({ id: 'related', label: t.deep.tabs.related });
    }
    return base;
  }, [t.deep.tabs, crossRefKeys.length]);

  // Keyboard navigation: Esc closes (only when sub-modals are closed), ArrowLeft/ArrowRight switch tabs
  useEffect(() => {
    if (!verse) return;
    const onKey = (e: KeyboardEvent) => {
      if (methodologyModalOpen || adminSourcesOpen) return;
      if (e.key === 'Escape') {
        if (wrongLevelTarget) {
          setWrongLevelTarget(null);
          return;
        }
        onClose();
        return;
      }
      const targetTag = (e.target as HTMLElement | null)?.tagName;
      if (targetTag === 'INPUT' || targetTag === 'TEXTAREA' || targetTag === 'SELECT') return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const idx = visibleTabs.findIndex((tb) => tb.id === activeTab);
        if (idx === -1) return;
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        const nextIdx = (idx + delta + visibleTabs.length) % visibleTabs.length;
        setActiveTab(visibleTabs[nextIdx].id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    verse,
    onClose,
    wrongLevelTarget,
    visibleTabs,
    activeTab,
    methodologyModalOpen,
    adminSourcesOpen,
  ]);

  const handlePlayWordAudio = useCallback(
    async (wordId: number, audioPath?: string | null) => {
      if (!audioPath) {
        pushToast('Word pronunciation audio is unavailable for this token.', 'info');
        return;
      }
      const fullUrl = audioPath.startsWith('http')
        ? audioPath
        : `https://audio.qurancdn.com/${audioPath.replace(/^\/+/, '')}`;
      try {
        wordAudioRef.current?.pause();
        const audio = new Audio(fullUrl);
        wordAudioRef.current = audio;
        setPlayingWordId(wordId);
        audio.onended = () => setPlayingWordId(null);
        audio.onerror = () => {
          setPlayingWordId(null);
          pushToast('Could not play word pronunciation offline.', 'info');
        };
        await audio.play();
      } catch {
        setPlayingWordId(null);
        pushToast('Could not play word pronunciation.', 'info');
      }
    },
    [pushToast]
  );

  const handleJump = useCallback(
    (targetSurah: number, targetAyah: number) => {
      if (onJumpToAyah) {
        onJumpToAyah(targetSurah, targetAyah);
      } else {
        openSurahAtAyah(targetSurah, targetAyah);
      }
      onClose();
    },
    [onJumpToAyah, openSurahAtAyah, onClose]
  );

  if (!verse) return null;

  const activeTranslationEntry =
    displayVerse?.translations?.find((tr) => tr.resource_id === workspace.settings.translationId) ||
    displayVerse?.translations?.[0];
  const translationText = activeTranslationEntry?.text
    ? stripHtmlTags(activeTranslationEntry.text)
    : '';
  const arabicScriptText =
    workspace.settings.scriptStyle === 'indopak' && displayVerse?.text_indopak
      ? displayVerse.text_indopak
      : displayVerse?.text_uthmani || '';

  const handleCopy = async () => {
    const payload = `${arabicScriptText}${
      translationText ? `\n\n${translationText}` : ''
    }\n— Quran ${verse.verse_key} (${surahName})`;
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      pushToast(t.read.copied, 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      pushToast('Unable to copy to clipboard', 'error');
    }
  };

  const handleShare = async () => {
    const text = `${arabicScriptText}\n${translationText}\n— Quran ${verse.verse_key} (${surahName})`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `Quran ${verse.verse_key}`, text });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopy();
  };

  const handleCopyCardCitation = async (card: ScholarlyExplanationCard) => {
    const cit = formatScholarlyCitation({
      bookTitle: card.titleEn,
      author: card.author,
      authorEra: card.authorEra,
      language: card.languageLabel,
      edition: card.edition,
      surahId,
      ayahNumber,
      hadithNumber: card.hadithNumber,
      gradingSummary: card.gradingSummary,
    });
    try {
      await navigator.clipboard.writeText(`${cit}\n\n${card.text}`);
      pushToast(t.read.copied, 'success');
    } catch {
      pushToast('Unable to copy citation', 'error');
    }
  };

  const externalLinks = buildVerifiedExternalLinks(surahId, ayahNumber);
  const availableLanguageOptions = Array.from(
    new Map(
      scholarlySources
        .filter((s) => s.level !== null && (s.type === 'tafsir' || s.type === 'asbab'))
        .map((s) => [s.languageCode, s.language])
    ).entries()
  );
  const availableBookOptions = scholarlySources.filter(
    (s) =>
      s.level !== null &&
      s.type !== 'quran' &&
      (languageFilter === 'all' || s.languageCode === languageFilter)
  );

  // Split cards: user language + primary Hadith first, then worldwide scholars
  const userLangCode = workspace.uiLanguage === 'bn' ? 'bn' : 'en';
  const primaryCards = filteredCards.filter(
    (c) => c.languageCode === userLangCode || c.kind === 'hadith'
  );
  const worldwideCards = filteredCards.filter(
    (c) => c.languageCode !== userLangCode && c.kind !== 'hadith'
  );

  const renderExplanationCard = (card: ScholarlyExplanationCard) => {
    const isLong = card.text.length > 750;
    const expanded = Boolean(expandedCardIds[card.id]);
    const shownText = isLong && !expanded ? `${card.text.slice(0, 720)}…` : card.text;

    return (
      <article
        key={card.id}
        className={`rounded-2xl border p-4 space-y-3 ${
          card.reliabilityLevel === 5
            ? 'border-amber-300 bg-amber-50/40 dark:border-amber-900 dark:bg-amber-950/20'
            : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]'
        }`}
      >
        {/* Reliability Level Meter & Why This Level */}
        <ReliabilityBadge
          level={card.reliabilityLevel}
          scope={card.reliabilityScope}
          graderName={card.graderName}
          levelReason={card.levelReason}
          reviewedBy={card.reviewedBy}
          lastReviewedDate={card.lastReviewedDate}
          version={card.version}
          license={card.license}
          onOpenMethodology={() => setMethodologyModalOpen(true)}
        />

        {/* Source Attribution Header */}
        <div className="border-t border-[var(--border-hairline)] pt-2.5 space-y-1">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h4 className="text-sm font-bold text-[var(--text-primary)]">{card.titleEn}</h4>
            {card.titleOriginal && card.titleOriginal !== card.titleEn && (
              <span dir="rtl" className="font-arabic-uthmani text-sm text-[var(--accent-text)]">
                {card.titleOriginal}
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            {card.author}
            {card.authorEra ? ` (${card.authorEra})` : ''} · {card.languageLabel} · {card.edition}
            {card.hadithNumber ? ` · Hadith #${card.hadithNumber}` : ''}
          </p>
          {card.gradingSummary && (
            <p className="text-[11px] font-medium text-[var(--accent-text)]">
              {card.gradingSummary}
            </p>
          )}
        </div>

        {/* Scholarly Text Body */}
        <div
          dir={card.textDir}
          style={{ fontSize: `${tafsirFontSize}px` }}
          className={`whitespace-pre-line leading-relaxed text-[var(--text-primary)] ${
            card.textDir === 'rtl' ? 'text-right font-arabic-uthmani leading-loose' : ''
          }`}
        >
          {shownText}
        </div>

        {isLong && (
          <button
            type="button"
            onClick={() =>
              setExpandedCardIds((prev) => ({ ...prev, [card.id]: !prev[card.id] }))
            }
            className="text-xs font-semibold text-[var(--accent-text)] hover:underline"
          >
            {expanded ? t.deep.showLess : t.deep.readMore}
          </button>
        )}

        {/* Card Footer Actions */}
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-2.5">
          <button
            type="button"
            onClick={() => void handleCopyCardCitation(card)}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <Copy className="h-3 w-3" aria-hidden="true" />
            <span>{t.deep.copyCitation}</span>
          </button>

          <a
            href={card.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <span>{t.deep.openSource}</span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>

          <button
            type="button"
            onClick={() => {
              setWrongLevelTarget({
                sourceId: card.bookId,
                sourceTitle: card.titleEn,
                currentLevel: card.reliabilityLevel,
              });
              setWrongLevelProposed(card.reliabilityLevel || 4);
              setWrongLevelReason('');
            }}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-medium text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            <span>{t.deep.reportWrongLevel}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTextReportOpen(true);
              setTextReportInput(`[${card.titleEn}] `);
            }}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-medium text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <span>{t.read.reportError}</span>
          </button>
        </div>
      </article>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${t.deep.panelTitle} — ${surahName} ${verse.verse_key}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-stretch sm:justify-end"
    >
      <div className="flex max-h-[92vh] sm:max-h-full sm:h-full w-full sm:max-w-[740px] lg:max-w-[760px] flex-col rounded-t-3xl sm:rounded-none sm:rounded-l-2xl border-t sm:border-t-0 sm:border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl">
        {/* Mobile Drag Handle */}
        <div className="flex shrink-0 justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-[var(--border-hairline)]" />
        </div>

        {/* Drawer Header */}
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-3.5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--accent-text)]">
              {t.deep.panelTitle}
            </p>
            <h3 className="text-base font-bold text-[var(--text-primary)] truncate">
              {surahName} · {verse.verse_key}
            </h3>
            <p className="text-xs text-[var(--text-muted)] tabular-nums">
              {t.read.page} {verse.page_number} · {t.read.juz} {verse.juz_number}
              {activeChapter?.revelation_place
                ? ` · ${activeChapter.revelation_place === 'makkah' ? 'Makki' : 'Madani'}`
                : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setMethodologyModalOpen(true)}
              className="min-h-[40px] rounded-xl border border-[var(--border-hairline)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] whitespace-nowrap"
            >
              {t.deep.methodologyBtn}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Deep Understanding panel"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* Action Bar: Play, Bookmark, Read Later/Understood, Copy, Share, Highlight, Note */}
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[var(--border-hairline)] px-5 py-2.5">
          <button
            type="button"
            onClick={() => void playSurahAyah(surahId, ayahNumber)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-primary-hover)]"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.deep.playBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => toggleBookmark(surahId, surahName, ayahNumber)}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
              isBookmarked
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                : 'border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isBookmarked ? t.read.bookmarked : t.read.bookmark}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setAyahStudyStatus(
                surahId,
                surahName,
                ayahNumber,
                studyEntry?.status === 'read_later' ? null : 'read_later'
              )
            }
            aria-pressed={studyEntry?.status === 'read_later'}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
              studyEntry?.status === 'read_later'
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                : 'border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.deep.readLaterBtn}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setAyahStudyStatus(
                surahId,
                surahName,
                ayahNumber,
                studyEntry?.status === 'understood' ? null : 'understood'
              )
            }
            aria-pressed={studyEntry?.status === 'understood'}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
              studyEntry?.status === 'understood'
                ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-200'
                : 'border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.deep.understoodBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? t.read.copied : t.read.copy}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleShare()}
            aria-label={t.read.share}
            className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[var(--border-hairline)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setNoteOpen((prev) => !prev)}
            className={`inline-flex min-h-[40px] items-center gap-1 rounded-xl border px-2.5 text-xs font-medium ${
              noteOpen || existingNote
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                : 'border-[var(--border-hairline)] text-[var(--text-primary)]'
            }`}
          >
            <span>{t.read.note}</span>
          </button>

          <div className="flex items-center gap-1 ml-auto">
            {HIGHLIGHT_CHOICES.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-label={`Highlight ${c.label}`}
                onClick={() => setHighlight(surahId, ayahNumber, activeHighlight === c.id ? null : c.id)}
                className={`h-6 w-6 rounded-full ${c.swatch} ${
                  activeHighlight === c.id ? 'ring-2 ring-offset-2 ring-[var(--text-primary)]' : 'opacity-75 hover:opacity-100'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Inline Personal Note Drawer */}
        {noteOpen && (
          <div className="shrink-0 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-5 py-3 space-y-2">
            <label htmlFor="deep-note-input" className="block text-xs font-semibold text-[var(--text-primary)]">
              {t.read.note} ({verse.verse_key})
            </label>
            <textarea
              id="deep-note-input"
              rows={3}
              maxLength={2000}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder={t.read.notePlaceholder}
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNoteOpen(false)}
                className="min-h-[36px] rounded-lg border border-[var(--border-hairline)] px-3 text-xs"
              >
                {t.settings.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  saveAyahNote(surahId, ayahNumber, noteDraft);
                  setNoteOpen(false);
                }}
                className="min-h-[36px] rounded-lg bg-[var(--accent-primary)] px-4 text-xs font-semibold text-white"
              >
                {t.read.saveNote}
              </button>
            </div>
          </div>
        )}

        {/* Ordered Deep Understanding Navigation Tabs */}
        <nav
          role="tablist"
          aria-label="Deep Understanding Sections"
          className="flex shrink-0 overflow-x-auto sm:flex-wrap sm:overflow-x-visible gap-1 border-b border-[var(--border-hairline)] px-4"
        >
          {visibleTabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[44px] shrink-0 border-b-2 px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'border-[var(--accent-primary)] text-[var(--accent-text)] font-semibold'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Main Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
          {/* Inline Wrong Level Report Form */}
          {wrongLevelTarget && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50/70 p-4 space-y-3 dark:border-amber-900 dark:bg-amber-950/30">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-[var(--text-primary)]">
                  {t.deep.reportWrongLevel}: {wrongLevelTarget.sourceTitle}
                </h4>
                <button
                  type="button"
                  onClick={() => setWrongLevelTarget(null)}
                  aria-label="Close wrong level report"
                  className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  ✕
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="text-xs">
                  <span className="block font-medium text-[var(--text-secondary)] mb-1">
                    {t.deep.suggestedReliabilityLevel}
                  </span>
                  <select
                    value={wrongLevelProposed}
                    onChange={(e) => setWrongLevelProposed(Number(e.target.value) as ReliabilityLevel)}
                    className="min-h-[40px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
                  >
                    {([1, 2, 3, 4, 5] as ReliabilityLevel[]).map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {t.deep.levels[lvl].label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <textarea
                rows={3}
                maxLength={1000}
                value={wrongLevelReason}
                onChange={(e) => setWrongLevelReason(e.target.value)}
                placeholder={t.deep.explainWrongLevelPlaceholder}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 text-xs text-[var(--text-primary)]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setWrongLevelTarget(null)}
                  className="min-h-[38px] rounded-xl border border-[var(--border-hairline)] px-3 text-xs"
                >
                  {t.settings.cancel}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    submitErrorReport(verse.verse_key, workspace.settings.translationId, wrongLevelReason, {
                      reportKind: 'wrong_level',
                      sourceId: wrongLevelTarget.sourceId,
                      sourceTitle: wrongLevelTarget.sourceTitle,
                      reportedLevel: wrongLevelProposed,
                    });
                    if (wrongLevelReason.trim().length >= 5) {
                      setWrongLevelTarget(null);
                      setWrongLevelReason('');
                    }
                  }}
                  className="min-h-[38px] rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-white"
                >
                  {t.read.submitReport}
                </button>
              </div>
            </div>
          )}

          {/* Inline Text Error Report Form */}
          {textReportOpen && (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-[var(--text-primary)]">
                  {t.read.reportError} ({verse.verse_key})
                </h4>
                <button
                  type="button"
                  onClick={() => setTextReportOpen(false)}
                  className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  ✕
                </button>
              </div>
              <textarea
                rows={3}
                maxLength={1000}
                value={textReportInput}
                onChange={(e) => setTextReportInput(e.target.value)}
                placeholder={t.read.reportDescPlaceholder}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 text-xs text-[var(--text-primary)]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTextReportOpen(false)}
                  className="min-h-[38px] rounded-xl border border-[var(--border-hairline)] px-3 text-xs"
                >
                  {t.settings.cancel}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    submitErrorReport(verse.verse_key, workspace.settings.translationId, textReportInput);
                    if (textReportInput.trim().length >= 5) {
                      setTextReportOpen(false);
                      setTextReportInput('');
                    }
                  }}
                  className="min-h-[38px] rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-white"
                >
                  {t.read.submitReport}
                </button>
              </div>
            </div>
          )}

          {/* TAB 1: MEANING (অর্থ) */}
          {activeTab === 'meaning' && (
            <div className="space-y-5">
              {/* Primary Text Arabic Card (Level 1) */}
              <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3">
                <ReliabilityBadge
                  level={primaryQuranSource?.level ?? 1}
                  levelReason={primaryQuranSource?.levelReason}
                  reviewedBy={primaryQuranSource?.reviewedBy}
                  lastReviewedDate={primaryQuranSource?.lastReviewedDate}
                  version={primaryQuranSource?.version}
                  license={primaryQuranSource?.license}
                  onOpenMethodology={() => setMethodologyModalOpen(true)}
                />
                <p className="text-[11px] text-[var(--text-muted)]">
                  {primaryQuranSource?.title_en || 'Al-Quran al-Karim'} ·{' '}
                  {primaryQuranSource?.edition || 'Verified Uthmani Mushaf'}
                </p>
                <p
                  dir="rtl"
                  style={{ fontSize: `${Math.max(24, workspace.settings.arabicFontSize)}px` }}
                  className={`text-right leading-loose text-[var(--text-primary)] ${
                    workspace.settings.scriptStyle === 'indopak'
                      ? 'font-arabic-indopak'
                      : 'font-arabic-uthmani'
                  }`}
                >
                  {arabicScriptText}
                </p>
              </section>

              {/* Selected Translation Card */}
              <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                    {activeTranslationMeta?.name || `Edition #${workspace.settings.translationId}`}
                  </p>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {activeTranslationMeta?.author_name || 'Quran.com Verified Edition'}
                    {activeTranslationMeta?.language_name ? ` · ${activeTranslationMeta.language_name}` : ''}
                  </span>
                </div>
                <p
                  style={{ fontSize: `${Math.max(15, workspace.settings.translationFontSize)}px` }}
                  className="leading-relaxed text-[var(--text-primary)]"
                >
                  {translationText || t.deep.translationUnavailable}
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setTextReportOpen(true)}
                    className="text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] underline underline-offset-2"
                  >
                    {t.read.reportError}
                  </button>
                </div>
              </section>

              {/* Interactive Word-by-Word Breakdown */}
              <section className="space-y-3">
                <div>
                  <h4 className="text-sm font-bold text-[var(--text-primary)]">{t.deep.wbwHeading}</h4>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    {t.deep.wbwSourceLabel} · {t.deep.wbwDictionaryNote}
                  </p>
                </div>

                {verseLoading ? (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 animate-pulse">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="h-24 rounded-xl bg-[var(--bg-subtle)]" />
                    ))}
                  </div>
                ) : (
                  <div dir="rtl" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {(displayVerse?.words || [])
                      .filter((w) => w.char_type_name === 'word')
                      .map((w) => {
                        const isPlayingWord = playingWordId === w.id;
                        return (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() => void handlePlayWordAudio(w.id, w.audio_url)}
                            aria-label={`${t.deep.wordAudioPlay}: ${w.transliteration?.text || w.text_uthmani || w.text || ''}`}
                            className={`flex flex-col items-center justify-between rounded-xl border p-3 text-center transition-colors ${
                              isPlayingWord
                                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                                : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)]'
                            }`}
                          >
                            <div className="flex w-full items-center justify-between gap-1">
                              <Volume2
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  w.audio_url
                                    ? isPlayingWord
                                      ? 'text-[var(--accent-text)]'
                                      : 'text-[var(--text-muted)]'
                                    : 'opacity-30'
                                }`}
                                aria-hidden="true"
                              />
                              <span className="font-arabic-uthmani text-2xl leading-[2.1] py-1 text-[var(--text-primary)] mx-auto">
                                {w.text_uthmani || w.text}
                              </span>
                            </div>
                            <p dir="ltr" className="mt-1.5 text-xs font-medium text-[var(--text-primary)]">
                              {w.translation?.text || '—'}
                            </p>
                            {w.transliteration?.text && (
                              <p dir="ltr" className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                                {w.transliteration.text}
                              </p>
                            )}
                          </button>
                        );
                      })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 2: TAFSIR (ব্যাখ্যা) */}
          {activeTab === 'tafsir' && (
            <div className="space-y-4">
              {/* Mandatory Scholarly Disclaimer */}
              <div className="flex items-start gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
                <p>{t.deep.scholarlyDisclaimer}</p>
              </div>

              {/* Source Reliability Filter Bar */}
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {t.deep.filterReliabilityLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMethodologyModalOpen(true)}
                    className="text-[11px] font-semibold text-[var(--accent-text)] underline underline-offset-2"
                  >
                    {t.deep.methodologyBtn}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                  {(
                    [
                      { id: 'levels_1_3', label: t.deep.filterLevels13 },
                      { id: 'include_level_4', label: t.deep.filterIncludeLevel4 },
                      { id: 'include_level_5', label: t.deep.filterIncludeLevel5 },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setReliabilityFilter(opt.id)}
                      aria-pressed={reliabilityFilter === opt.id}
                      className={`min-h-[40px] rounded-xl border px-3 py-1.5 text-left text-[11px] leading-snug font-medium transition-colors ${
                        reliabilityFilter === opt.id
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={reliabilityFilter === 'include_level_5'}
                    onChange={(e) =>
                      setReliabilityFilter(e.target.checked ? 'include_level_5' : 'include_level_4')
                    }
                    className="h-4 w-4 accent-amber-600"
                  />
                  <span>{t.deep.showWeakerNarrations}</span>
                </label>

                {/* Book, Language, Type & Display Controls */}
                <div className="grid grid-cols-2 gap-2 border-t border-[var(--border-hairline)] pt-3 sm:grid-cols-3">
                  <select
                    aria-label={t.deep.filterType}
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
                    className="min-h-[38px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)]"
                  >
                    <option value="all">{t.deep.filterType}: {t.deep.typeAll}</option>
                    <option value="tafsir">{t.deep.typeTafsir}</option>
                    <option value="hadith">{t.deep.typeHadith}</option>
                    <option value="asbab">{t.deep.typeAsbab}</option>
                  </select>

                  <select
                    aria-label={t.deep.filterLanguage}
                    value={languageFilter}
                    onChange={(e) => setLanguageFilter(e.target.value)}
                    className="min-h-[38px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)]"
                  >
                    <option value="all">{t.deep.filterLanguage}: {t.deep.typeAll}</option>
                    {availableLanguageOptions.map(([code, label]) => (
                      <option key={code} value={code}>
                        {label}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label={t.deep.filterBook}
                    value={bookFilter}
                    onChange={(e) => setBookFilter(e.target.value)}
                    className="col-span-2 sm:col-span-1 min-h-[38px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)]"
                  >
                    <option value="all">{t.deep.filterBook}: {t.deep.typeAll}</option>
                    {availableBookOptions.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.title_en}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label="Decrease explanation font size"
                      onClick={() => setTafsirFontSize((s) => Math.max(12, s - 1))}
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="text-xs tabular-nums text-[var(--text-muted)] px-1">
                      {tafsirFontSize}px
                    </span>
                    <button
                      type="button"
                      aria-label="Increase explanation font size"
                      onClick={() => setTafsirFontSize((s) => Math.min(22, s + 1))}
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {filteredCards.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => setCompareSideBySide((v) => !v)}
                      aria-pressed={compareSideBySide}
                      className={`min-h-[36px] rounded-xl border px-3 text-xs font-medium ${
                        compareSideBySide
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                      }`}
                    >
                      {t.deep.compareSideBySide}
                    </button>
                  )}
                </div>
              </div>

              {/* Loading / Error / Empty States */}
              {scholarLoading ? (
                <div className="space-y-3 animate-pulse">
                  <div className="h-36 rounded-2xl bg-[var(--bg-subtle)]" />
                  <div className="h-36 rounded-2xl bg-[var(--bg-subtle)]" />
                </div>
              ) : scholarError && filteredCards.length === 0 ? (
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5 text-center space-y-3">
                  <p className="text-xs text-[var(--text-secondary)]">{t.deep.offlineRetry}</p>
                  <button
                    type="button"
                    onClick={() => setReloadSeq((n) => n + 1)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-medium text-white"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>{t.deep.retry}</span>
                  </button>
                </div>
              ) : filteredCards.length === 0 ? (
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5 space-y-3">
                  {reliabilityFilter === 'levels_1_3' ? (
                    <>
                      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                        {t.deep.levels13EmptyHint}
                      </p>
                      <button
                        type="button"
                        onClick={() => setReliabilityFilter('include_level_4')}
                        className="min-h-[42px] rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-primary-hover)]"
                      >
                        {t.deep.switchToIncludeTafsir}
                      </button>
                    </>
                  ) : (
                    <p className="text-xs text-[var(--text-secondary)]">
                      {t.deep.noMatchingEntries} ({verse.verse_key})
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-5">
                  {primaryCards.length > 0 && (
                    <section className="space-y-3">
                      <h4 className="text-xs font-semibold text-[var(--text-muted)]">
                        {t.deep.yourLanguageHeading}
                      </h4>
                      <div
                        className={
                          compareSideBySide
                            ? 'grid grid-cols-1 gap-3 md:grid-cols-2'
                            : 'space-y-3'
                        }
                      >
                        {primaryCards.map(renderExplanationCard)}
                      </div>
                    </section>
                  )}

                  {worldwideCards.length > 0 && (
                    <section className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-xs font-semibold text-[var(--text-muted)]">
                          {t.deep.moreScholarsHeading}
                        </h4>
                        {!worldwideExpanded && (
                          <button
                            type="button"
                            onClick={() => setWorldwideExpanded(true)}
                            className="text-xs font-medium text-[var(--accent-text)] hover:underline"
                          >
                            {t.deep.loadAllLanguages}
                          </button>
                        )}
                      </div>
                      <div
                        className={
                          compareSideBySide
                            ? 'grid grid-cols-1 gap-3 md:grid-cols-2'
                            : 'space-y-3'
                        }
                      >
                        {worldwideCards.map(renderExplanationCard)}
                      </div>
                    </section>
                  )}

                  <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                    {t.deep.scholarsDifferNote}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: WHY IT WAS REVEALED (শানে নুযূল) */}
          {activeTab === 'asbab' && (
            <div className="space-y-4">
              {activeChapter && (
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-1">
                  <p className="text-xs font-bold text-[var(--text-primary)]">
                    {activeChapter.revelation_place === 'makkah'
                      ? t.deep.revelationPeriodMakki
                      : t.deep.revelationPeriodMadani}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {surahName} · Revelation order #{activeChapter.revelation_order}
                  </p>
                </div>
              )}

              {scholarLoading ? (
                <div className="h-32 rounded-2xl bg-[var(--bg-subtle)] animate-pulse" />
              ) : filteredAsbabItems.length === 0 ? (
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5 space-y-3">
                  <p className="text-sm text-[var(--text-secondary)]">
                    {t.deep.noAsbabRecorded}
                  </p>
                  {reliabilityFilter === 'levels_1_3' && asbabItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setReliabilityFilter('include_level_4')}
                      className="min-h-[40px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--accent-text)]"
                    >
                      {t.deep.switchToIncludeTafsir}
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredAsbabItems.map((item) => (
                    <article
                      key={item.id}
                      className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3"
                    >
                      <ReliabilityBadge
                        level={item.reliabilityLevel}
                        scope={item.reliabilityScope}
                        levelReason={item.levelReason}
                        reviewedBy={item.reviewedBy}
                        lastReviewedDate={item.lastReviewedDate}
                        version={item.version}
                        license={item.license}
                        onOpenMethodology={() => setMethodologyModalOpen(true)}
                      />

                      <div className="border-t border-[var(--border-hairline)] pt-2.5 space-y-1">
                        <h4 className="text-sm font-bold text-[var(--text-primary)]">
                          {item.titleEn}
                        </h4>
                        <p className="text-xs text-[var(--text-muted)]">
                          {item.author} {item.authorEra ? `(${item.authorEra})` : ''} ·{' '}
                          {item.languageLabel} · {item.edition}
                        </p>
                      </div>

                      <p
                        dir={item.textDir}
                        className={`whitespace-pre-line text-sm leading-relaxed text-[var(--text-primary)] ${
                          item.textDir === 'rtl' ? 'text-right font-arabic-uthmani leading-loose' : ''
                        }`}
                      >
                        {item.text}
                      </p>

                      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-2.5">
                        <a
                          href={item.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-medium text-[var(--text-primary)]"
                        >
                          <span>{t.deep.openSource}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            setWrongLevelTarget({
                              sourceId: item.sourceId,
                              sourceTitle: item.titleEn,
                              currentLevel: item.reliabilityLevel,
                            });
                            setWrongLevelProposed(item.reliabilityLevel || 4);
                          }}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-medium text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                        >
                          <AlertTriangle className="h-3 w-3" />
                          <span>{t.deep.reportWrongLevel}</span>
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: CONTEXT (প্রসঙ্গ) */}
          {activeTab === 'context' && (
            <div className="space-y-4">
              {contextLoading ? (
                <div className="space-y-3 animate-pulse">
                  <div className="h-24 rounded-2xl bg-[var(--bg-subtle)]" />
                  <div className="h-24 rounded-2xl bg-[var(--bg-subtle)]" />
                  <div className="h-36 rounded-2xl bg-[var(--bg-subtle)]" />
                </div>
              ) : (
                <>
                  {prevVerse && (
                    <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[var(--accent-text)]">
                          {t.deep.prevAyahHeading} · {prevVerse.verse_key}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleJump(surahId, ayahNumber - 1)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                        >
                          <span>{t.deep.jumpToAyah}</span>
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p dir="rtl" className="font-arabic-uthmani text-xl text-right text-[var(--text-primary)]">
                        {prevVerse.text_uthmani}
                      </p>
                      {prevVerse.translations?.[0] && (
                        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                          {stripHtmlTags(prevVerse.translations[0].text)}
                        </p>
                      )}
                    </section>
                  )}

                  {nextVerse && (
                    <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[var(--accent-text)]">
                          {t.deep.nextAyahHeading} · {nextVerse.verse_key}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleJump(surahId, ayahNumber + 1)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                        >
                          <span>{t.deep.jumpToAyah}</span>
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p dir="rtl" className="font-arabic-uthmani text-xl text-right text-[var(--text-primary)]">
                        {nextVerse.text_uthmani}
                      </p>
                      {nextVerse.translations?.[0] && (
                        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                          {stripHtmlTags(nextVerse.translations[0].text)}
                        </p>
                      )}
                    </section>
                  )}

                  {surahInfo && (
                    <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-2.5">
                      <div>
                        <h4 className="text-sm font-bold text-[var(--text-primary)]">
                          {t.deep.surahIntroHeading}
                        </h4>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Source: {surahInfo.source} · {surahInfo.languageName}
                        </p>
                      </div>
                      {surahInfo.shortText && (
                        <p className="text-xs font-medium leading-relaxed text-[var(--text-primary)]">
                          {surahInfo.shortText}
                        </p>
                      )}
                      {surahInfo.text && (
                        <p className="whitespace-pre-line text-xs leading-relaxed text-[var(--text-secondary)]">
                          {surahInfo.text}
                        </p>
                      )}
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {t.deep.scholarlyDisclaimer}
                      </p>
                    </section>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 5: RELATED AYAHS (সম্পর্কিত আয়াত) */}
          {activeTab === 'related' && crossRefKeys.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs text-[var(--text-muted)]">
                {t.deep.crossReferencedIntro} ({verse.verse_key})
              </p>
              {crossRefKeys.map((refKey) => {
                const { surahId: rSurah, ayahNumber: rAyah } = parseVerseKey(refKey);
                const preview = relatedPreviews[refKey];
                const ch = chapters.find((c) => c.id === rSurah);
                return (
                  <article
                    key={refKey}
                    className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[var(--accent-text)]">
                        {ch ? `${ch.name_simple} (${refKey})` : `Quran ${refKey}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleJump(rSurah, rAyah)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                      >
                        <span>{t.deep.jumpToAyah}</span>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {preview ? (
                      <>
                        <p dir="rtl" className="font-arabic-uthmani text-xl text-right text-[var(--text-primary)]">
                          {preview.text_uthmani}
                        </p>
                        {preview.translations?.[0] && (
                          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                            {stripHtmlTags(preview.translations[0].text)}
                          </p>
                        )}
                      </>
                    ) : (
                      <div className="h-12 rounded-xl bg-[var(--bg-subtle)] animate-pulse" />
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {/* Persistent Footer: Verified External Links & Guidance */}
          <footer className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-[var(--text-primary)]">
                {t.deep.wantMoreHeading}
              </h4>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="text-[11px] font-semibold text-[var(--accent-text)] hover:underline"
              >
                {t.deep.copyReference} ({verse.verse_key})
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {externalLinks.map((lnk) => (
                <a
                  key={lnk.id}
                  href={lnk.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={lnk.description}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <span>{lnk.label}</span>
                  <ExternalLink className="h-3 w-3 text-[var(--text-muted)]" aria-hidden="true" />
                </a>
              ))}
            </div>

            <p className="text-[11px] text-[var(--text-muted)]">
              {t.deep.externalWarning}
            </p>
            <p className="text-[11px] font-medium text-[var(--text-secondary)]">
              {t.deep.stillQuestionsNote}
            </p>
          </footer>
        </div>
      </div>
    </div>
  );
};
