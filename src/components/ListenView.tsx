import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Languages,
  ListMusic,
  Moon,
  Pause,
  Play,
  Plus,
  Repeat,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { getUiStrings } from '../i18n/translations';
import { fetchChapterVerses } from '../services/quranApi';
import {
  AUDIO_SPEED_OPTIONS,
  FALLBACK_TRANSLATIONS,
  formatBytes,
  formatEditionLanguageLabel,
  getHumanTranslationAudioUrl,
  normalizeAudioSpeed,
  sortLanguageEditionsForUi,
  stripHtmlTags,
} from '../utils/quranHelpers';
import { MALE_VOICE_OPTIONS, type MaleTranslationVoiceId } from '../utils/ttsHelpers';
import type { Verse } from '../types/quran';

export const ListenView: React.FC = () => {
  const {
    workspace,
    chapters,
    reciters,
    translations,
    loadRecitersCatalog,
    loadTranslationsCatalog,
    audioState,
    playSurahAyah,
    togglePlayPause,
    playNextAyah,
    playPrevAyah,
    updateSettings,
    setAudioRepeatAyah,
    setAudioRepeatRange,
    setAudioAutoContinue,
    setSleepTimer,
    addToAudioQueue,
    removeFromAudioQueue,
    moveAudioQueueItem,
    clearAudioQueue,
    playQueueItemNow,
    translationVoice,
    setTranslationVoice,
    previewingVoice,
    previewTranslationVoice,
    offlineAudioList,
    downloadingSurahId,
    downloadProgress,
    downloadSurahAudio,
    deleteOfflineSurah,
  } = useApp();

  useEffect(() => {
    void loadRecitersCatalog();
    void loadTranslationsCatalog();
  }, [loadRecitersCatalog, loadTranslationsCatalog]);

  const t = getUiStrings(workspace.uiLanguage);
  const [selectedQueueSurah, setSelectedQueueSurah] = useState(2);
  const [selectedQueueReciter, setSelectedQueueReciter] = useState<number>(
    workspace.settings.reciterId || 7
  );
  const [syncedVerses, setSyncedVerses] = useState<Verse[]>([]);
  const [versesLoading, setVersesLoading] = useState(false);

  useEffect(() => {
    setSelectedQueueReciter(workspace.settings.reciterId || 7);
  }, [workspace.settings.reciterId]);

  const activeChapter = useMemo(
    () => chapters.find((c) => c.id === audioState.surahId),
    [chapters, audioState.surahId]
  );

  const activeTranslationMeta = useMemo(
    () =>
      translations.find((tr) => tr.id === workspace.settings.translationId) ||
      FALLBACK_TRANSLATIONS.find((tr) => tr.id === workspace.settings.translationId),
    [translations, workspace.settings.translationId]
  );

  const sortedTranslations = useMemo(() => {
    const source = translations.length > 0 ? translations : [...FALLBACK_TRANSLATIONS];
    return sortLanguageEditionsForUi(source, workspace.uiLanguage);
  }, [translations, workspace.uiLanguage]);

  const hasActiveTranslationOption = sortedTranslations.some(
    (tr) => tr.id === workspace.settings.translationId
  );

  const hasHumanTransAudio = useMemo(() => {
    if (!activeTranslationMeta) return false;
    return Boolean(getHumanTranslationAudioUrl(activeTranslationMeta.language_name, 1, 1));
  }, [activeTranslationMeta]);

  const transcriptPage = Math.floor((Math.max(1, audioState.ayahNumber) - 1) / 50) + 1;

  useEffect(() => {
    let cancelled = false;
    setVersesLoading(true);
    fetchChapterVerses(
      audioState.surahId,
      workspace.settings.translationId,
      transcriptPage,
      50,
      workspace.uiLanguage
    )
      .then((res) => {
        if (!cancelled) setSyncedVerses(res.verses);
      })
      .catch(() => {
        if (!cancelled) setSyncedVerses([]);
      })
      .finally(() => {
        if (!cancelled) setVersesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [audioState.surahId, transcriptPage, workspace.settings.translationId, workspace.uiLanguage]);

  // Auto-scroll active playing ayah into view
  useEffect(() => {
    if (!audioState.isPlaying) return;
    const el = document.getElementById(`listen-ayah-${audioState.surahId}-${audioState.ayahNumber}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [audioState.surahId, audioState.ayahNumber, audioState.isPlaying]);

  const totalOfflineBytes = useMemo(
    () => offlineAudioList.reduce((acc, item) => acc + item.bytes, 0),
    [offlineAudioList]
  );

  const isCurrentSurahOffline = offlineAudioList.some(
    (item) => item.surahId === audioState.surahId && item.reciterId === workspace.settings.reciterId
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-28 md:pb-12">
      <header className="border-b border-[var(--border-hairline)] pb-4">
        <h2 className="text-2xl font-bold text-[var(--text-primary)]">{t.listen.title}</h2>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Ayah-synced recitation · Background Media Session enabled
          {workspace.settings.dataSaverMode ? ' · Data Saver Active (64 kbps stream)' : ''}
        </p>
      </header>

      {/* Main Audio Player Controls */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="listen-surah" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              {t.listen.selectSurah}
            </label>
            <select
              id="listen-surah"
              value={audioState.surahId}
              onChange={(e) => void playSurahAyah(Number(e.target.value), 1)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
            >
              {chapters.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.id}. {ch.name_simple} ({ch.verses_count})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="listen-reciter" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              {t.listen.selectReciter}
            </label>
            <select
              id="listen-reciter"
              value={workspace.settings.reciterId}
              onChange={(e) => {
                const nextId = Number(e.target.value);
                updateSettings({ reciterId: nextId });
              }}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
            >
              {reciters.length === 0 ? (
                <option value={workspace.settings.reciterId || 7}>Mishari Rashid al-Afasy</option>
              ) : (
                reciters.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.reciter_name} {r.style ? `(${r.style})` : ''}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        {/* Transport Controls */}
        <div className="flex flex-col items-center justify-between gap-4 rounded-xl bg-[var(--bg-subtle)] p-4 sm:flex-row">
          <div>
            <p className="text-base font-bold text-[var(--text-primary)]">
              {activeChapter?.name_simple || audioState.surahName}
            </p>
            <p className="text-xs text-[var(--text-secondary)] tabular-nums">
              {t.read.verses} {audioState.ayahNumber} / {activeChapter?.verses_count || audioState.totalAyahs}
              {audioState.playingTranslationPhase
                ? ` · ${t.listen.playingMeaningPhase} (${
                    activeTranslationMeta?.language_name || 'Translation'
                  })`
                : ''}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={playPrevAyah}
              aria-label="Previous Ayah"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <SkipBack className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={audioState.isPlaying ? t.listen.pause : t.listen.resume}
              className="inline-flex min-h-[48px] min-w-[120px] items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-5 text-sm font-semibold text-white hover:bg-[var(--accent-primary-hover)]"
            >
              {audioState.isPlaying ? (
                <>
                  <Pause className="h-4.5 w-4.5" aria-hidden="true" />
                  <span>{t.listen.pause}</span>
                </>
              ) : (
                <>
                  <Play className="h-4.5 w-4.5" aria-hidden="true" />
                  <span>{t.listen.playAll}</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={playNextAyah}
              aria-label="Next Ayah"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <SkipForward className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Speed, Repeat, Sleep Timer, Translation Audio */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 pt-2 border-t border-[var(--border-hairline)]">
          <div>
            <span className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              {t.listen.speed}
            </span>
            <div role="group" aria-label={t.listen.playbackSpeedLabel} className="flex flex-wrap gap-1.5">
              {AUDIO_SPEED_OPTIONS.map((spd) => {
                const isSelected = normalizeAudioSpeed(workspace.settings.audioSpeed) === spd;
                return (
                  <button
                    key={spd}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => updateSettings({ audioSpeed: spd })}
                    className={`min-h-[44px] min-w-[52px] rounded-lg border px-3 text-xs font-medium tabular-nums transition-colors ${
                      isSelected
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                        : 'border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    {spd}x
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">
              Repeat & Auto-Continue
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setAudioRepeatAyah(!audioState.repeatAyah)}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium ${
                  audioState.repeatAyah
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-hairline)] text-[var(--text-primary)]'
                }`}
              >
                <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.listen.repeatAyah}</span>
              </button>
              <button
                type="button"
                onClick={() => setAudioAutoContinue(!audioState.autoContinue)}
                className={`min-h-[40px] rounded-lg border px-3 text-xs font-medium ${
                  audioState.autoContinue
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-hairline)] text-[var(--text-primary)]'
                }`}
              >
                {t.listen.autoContinue}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="sleep-timer" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              <Moon className="inline h-3.5 w-3.5 mr-1" aria-hidden="true" />
              {t.listen.sleepTimer}
            </label>
            <select
              id="sleep-timer"
              value={audioState.sleepTimerMinutes ?? ''}
              onChange={(e) => setSleepTimer(e.target.value ? Number(e.target.value) : null)}
              className="min-h-[40px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
            >
              <option value="">{t.listen.timerOff}</option>
              {[10, 15, 30, 45, 60].map((m) => (
                <option key={m} value={m}>
                  {m} {t.listen.minutes}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Listening Mode: Arabic Only vs Ayah + Mother-Language Meaning, plus Repeat Range */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 border-t border-[var(--border-hairline)] pt-4">
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center gap-2">
              <Languages className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                {t.listen.listeningModeLabel}
              </span>
            </div>

            <div
              role="group"
              aria-label={t.listen.listeningModeLabel}
              className="grid grid-cols-1 gap-2 sm:grid-cols-2 rounded-xl bg-[var(--bg-subtle)] p-1"
            >
              <button
                type="button"
                aria-pressed={!workspace.settings.playTranslationAudio}
                onClick={() => updateSettings({ playTranslationAudio: false })}
                className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-3 text-xs font-medium transition-colors ${
                  !workspace.settings.playTranslationAudio
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Volume2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t.listen.modeArabicOnly}</span>
              </button>
              <button
                type="button"
                aria-pressed={workspace.settings.playTranslationAudio}
                onClick={() => updateSettings({ playTranslationAudio: true })}
                className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-3 text-xs font-medium transition-colors ${
                  workspace.settings.playTranslationAudio
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] shadow-sm font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Languages className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t.listen.modeAyahWithMeaning}</span>
              </button>
            </div>

            {workspace.settings.playTranslationAudio && (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-2">
                <label
                  htmlFor="listen-translation-lang"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  {t.listen.meaningLanguageLabel}
                </label>
                <select
                  id="listen-translation-lang"
                  value={workspace.settings.translationId}
                  onChange={(e) => updateSettings({ translationId: Number(e.target.value) })}
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
                >
                  {!hasActiveTranslationOption && (
                    <option value={workspace.settings.translationId}>
                      {activeTranslationMeta
                        ? `${formatEditionLanguageLabel(activeTranslationMeta.language_name, workspace.uiLanguage)} — ${activeTranslationMeta.name}`
                        : `Edition #${workspace.settings.translationId}`}
                    </option>
                  )}
                  {sortedTranslations.map((tr) => (
                    <option key={tr.id} value={tr.id}>
                      {formatEditionLanguageLabel(tr.language_name, workspace.uiLanguage)} — {tr.name}
                      {tr.author_name ? ` (${tr.author_name})` : ''}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                  {hasHumanTransAudio ? t.listen.humanTranslationNote : t.listen.spokenTranslationNote}
                </p>

                {!hasHumanTransAudio && (
                  <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2">
                    <label
                      htmlFor="listen-male-voice"
                      className="block text-xs font-medium text-[var(--text-secondary)]"
                    >
                      {t.listen.maleVoiceLabel}
                    </label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <select
                        id="listen-male-voice"
                        value={translationVoice}
                        onChange={(e) =>
                          setTranslationVoice(e.target.value as MaleTranslationVoiceId)
                        }
                        className="min-h-[44px] flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
                      >
                        {MALE_VOICE_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {workspace.uiLanguage === 'bn' ? opt.labelBn : opt.labelEn}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={previewingVoice}
                        onClick={() => void previewTranslationVoice()}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--accent-primary)] bg-[var(--accent-soft)] px-3.5 text-xs font-semibold text-[var(--accent-text)] hover:opacity-90 disabled:opacity-50"
                      >
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {previewingVoice ? t.listen.previewingVoiceBtn : t.listen.previewVoiceBtn}
                        </span>
                      </button>
                    </div>
                    <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                      {t.listen.maleVoiceHint}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 space-y-2">
            <label className="flex min-h-[44px] items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={audioState.repeatRange.enabled}
                onChange={(e) =>
                  setAudioRepeatRange({
                    ...audioState.repeatRange,
                    enabled: e.target.checked,
                  })
                }
                className="h-4 w-4 accent-[var(--accent-primary)]"
              />
              <span>{t.listen.repeatRange}</span>
            </label>
            {audioState.repeatRange.enabled && (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  aria-label={t.listen.rangeFrom}
                  min={1}
                  max={activeChapter?.verses_count || 286}
                  value={audioState.repeatRange.from}
                  onChange={(e) =>
                    setAudioRepeatRange({
                      ...audioState.repeatRange,
                      from: Math.max(1, Number(e.target.value)),
                    })
                  }
                  className="min-h-[40px] w-24 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-xs tabular-nums"
                />
                <span className="text-xs text-[var(--text-muted)]">to</span>
                <input
                  type="number"
                  aria-label={t.listen.rangeTo}
                  min={1}
                  max={activeChapter?.verses_count || 286}
                  value={audioState.repeatRange.to}
                  onChange={(e) =>
                    setAudioRepeatRange({
                      ...audioState.repeatRange,
                      to: Math.max(1, Number(e.target.value)),
                    })
                  }
                  className="min-h-[40px] w-24 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-xs tabular-nums"
                />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Playlist Queue Manager & Offline Downloads */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ListMusic className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                {t.listen.queue}{' '}
                <span className="text-xs font-normal text-[var(--text-muted)] tabular-nums">
                  ({audioState.queue.length})
                </span>
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const nextId = audioState.surahId < 114 ? audioState.surahId + 1 : 1;
                  addToAudioQueue(nextId, workspace.settings.reciterId);
                }}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.listen.addNextSurah}</span>
              </button>
              {audioState.queue.length > 0 && (
                <button
                  type="button"
                  onClick={clearAudioQueue}
                  className="min-h-[36px] rounded-lg px-2.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30"
                >
                  {t.listen.clearQueue}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <select
              aria-label="Choose Surah to queue"
              value={selectedQueueSurah}
              onChange={(e) => setSelectedQueueSurah(Number(e.target.value))}
              className="sm:col-span-5 min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
            >
              {chapters.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.id}. {ch.name_simple}
                </option>
              ))}
            </select>
            <select
              aria-label={t.listen.queueReciterLabel}
              value={selectedQueueReciter}
              onChange={(e) => setSelectedQueueReciter(Number(e.target.value))}
              className="sm:col-span-4 min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
            >
              {reciters.length === 0 ? (
                <option value={selectedQueueReciter}>Mishari Rashid al-Afasy</option>
              ) : (
                reciters.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.reciter_name}
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              onClick={() => addToAudioQueue(selectedQueueSurah, selectedQueueReciter)}
              className="sm:col-span-3 min-h-[44px] rounded-xl bg-[var(--accent-primary)] px-3 text-xs font-semibold text-white hover:bg-[var(--accent-primary-hover)]"
            >
              {t.listen.addToQueue}
            </button>
          </div>

          {audioState.queue.length === 0 ? (
            <p className="text-xs leading-relaxed text-[var(--text-muted)]">{t.listen.queueEmpty}</p>
          ) : (
            <>
              <p className="text-[11px] text-[var(--text-muted)]">{t.listen.queueHint}</p>
              <ul className="max-h-60 overflow-y-auto space-y-1.5 pr-0.5">
                {audioState.queue.map((item, idx) => {
                  const c = chapters.find((ch) => ch.id === item.surahId);
                  const r = reciters.find((rec) => rec.id === item.reciterId);
                  const surahLabel = c ? `${item.surahId}. ${c.name_simple}` : `Surah ${item.surahId}`;
                  const reciterLabel = r?.reciter_name || `Reciter #${item.reciterId}`;
                  return (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-[var(--text-primary)] truncate">
                          <span className="mr-1.5 text-[var(--text-muted)] tabular-nums">{idx + 1}.</span>
                          {surahLabel}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] truncate">{reciterLabel}</p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void playQueueItemNow(item.id)}
                          aria-label={`Play ${surahLabel} now`}
                          className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)] hover:opacity-85"
                        >
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveAudioQueueItem(item.id, 'up')}
                          aria-label={`Move ${surahLabel} up`}
                          className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === audioState.queue.length - 1}
                          onClick={() => moveAudioQueueItem(item.id, 'down')}
                          aria-label={`Move ${surahLabel} down`}
                          className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeFromAudioQueue(item.id)}
                          aria-label={`Remove ${surahLabel} from queue`}
                          className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">{t.listen.offlineAudio}</h3>
            <span className="text-xs text-[var(--text-muted)] tabular-nums">
              {t.listen.storageUsed}: {formatBytes(totalOfflineBytes)}
            </span>
          </div>

          <button
            type="button"
            disabled={downloadingSurahId !== null || isCurrentSurahOffline}
            onClick={() => void downloadSurahAudio(audioState.surahId)}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)] disabled:opacity-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>
              {downloadingSurahId === audioState.surahId
                ? `${t.listen.downloading} (${downloadProgress}%)`
                : isCurrentSurahOffline
                ? t.listen.downloaded
                : `${t.listen.downloadSurah}: ${activeChapter?.name_simple || ''}`}
            </span>
          </button>

          {offlineAudioList.length > 0 && (
            <ul className="max-h-36 overflow-y-auto divide-y divide-[var(--border-hairline)]">
              {offlineAudioList.map((item) => (
                <li
                  key={`${item.surahId}_${item.reciterId}`}
                  className="flex items-center justify-between py-2 text-xs"
                >
                  <div>
                    <span className="font-medium text-[var(--text-primary)]">{item.surahName}</span>
                    <span className="ml-2 text-[var(--text-muted)] tabular-nums">
                      {formatBytes(item.bytes)}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete offline audio for ${item.surahName}`}
                    onClick={() => void deleteOfflineSurah(item.surahId, item.reciterId)}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.listen.deleteOffline}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Ayah-by-Ayah Synced Transcript */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          Synced Ayah Transcript
        </h3>
        {versesLoading ? (
          <div className="space-y-2 animate-pulse">
            <div className="h-14 rounded-xl bg-[var(--bg-subtle)]" />
            <div className="h-14 rounded-xl bg-[var(--bg-subtle)]" />
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[440px] overflow-y-auto pr-1">
            {syncedVerses.map((v) => {
              const isCurrent =
                audioState.surahId === Number(v.verse_key.split(':')[0]) &&
                audioState.ayahNumber === v.verse_number;
              return (
                <button
                  key={v.verse_key}
                  id={`listen-ayah-${audioState.surahId}-${v.verse_number}`}
                  type="button"
                  onClick={() => void playSurahAyah(audioState.surahId, v.verse_number)}
                  className={`w-full rounded-xl border p-4 text-left transition-colors ${
                    isCurrent
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--accent-text)] tabular-nums">
                      {v.verse_key}
                    </span>
                    {isCurrent && (
                      <span className="text-[11px] font-medium text-[var(--accent-text)]">
                        Playing now
                      </span>
                    )}
                  </div>
                  <p
                    dir="rtl"
                    className="font-arabic-uthmani text-right text-xl leading-[2] text-[var(--text-primary)] mt-2"
                  >
                    {v.text_uthmani}
                  </p>
                  {(() => {
                    const matchedTrans =
                      v.translations?.find((tr) => tr.resource_id === workspace.settings.translationId) ||
                      v.translations?.[0];
                    return matchedTrans ? (
                      <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {stripHtmlTags(matchedTrans.text)}
                      </p>
                    ) : null;
                  })()}
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
