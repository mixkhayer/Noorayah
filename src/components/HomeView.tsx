import React, { useEffect, useState } from 'react';
import { BookOpen, CalendarCheck2, Headphones, MapPin, RefreshCw, Sparkles, Cloud } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { getUiStrings } from '../i18n/translations';
import { fetchRandomAyah } from '../services/quranApi';
import {
  FALLBACK_TRANSLATIONS,
  calculateKhatamPercentage,
  getGentleRoutineStatus,
  stripHtmlTags,
} from '../utils/quranHelpers';
import type { Verse } from '../types/quran';
import { PWAInstallButton } from './PWAInstallButton';

export const HomeView: React.FC = () => {
  const {
    workspace,
    chapters,
    translations,
    user,
    setActiveTab,
    openSurahAtAyah,
    playSurahAyah,
    dismissGuestBanner,
    setAuthModalOpen,
    setMosqueModalOpen,
  } = useApp();

  const t = getUiStrings(workspace.uiLanguage);
  const [dailyAyah, setDailyAyah] = useState<Verse | null>(null);
  const [dailyLoading, setDailyLoading] = useState(true);

  const loadDailyAyah = async () => {
    setDailyLoading(true);
    try {
      const verse = await fetchRandomAyah(workspace.settings.translationId, workspace.uiLanguage);
      setDailyAyah(verse);
    } catch {
      // Keep previous or empty gracefully
    } finally {
      setDailyLoading(false);
    }
  };

  useEffect(() => {
    void loadDailyAyah();
  }, [workspace.settings.translationId, workspace.uiLanguage]);

  const khatamPct = calculateKhatamPercentage(workspace.routine);
  const routineStatus = getGentleRoutineStatus(workspace.routine);
  const activeTranslationMeta =
    translations.find((tr) => tr.id === workspace.settings.translationId) ||
    FALLBACK_TRANSLATIONS.find((tr) => tr.id === workspace.settings.translationId);

  const quickSurahs = chapters.filter((c) => [1, 36, 55, 67, 18, 112].includes(c.id));

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-24 md:pb-10">
      {/* Calm Header */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-[var(--border-hairline)] pb-5">
        <div className="flex items-center gap-3.5">
          <img
            src="/assets/aistudio/Noorayah__Golden_Quran_App_Icon_f4f27dc5.png"
            alt="Noorayah"
            className="h-14 w-14 sm:h-16 sm:w-16 shrink-0 object-contain bg-transparent select-none"
          />
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
              {t.home.greeting}
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">{t.home.subtitle}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PWAInstallButton label={t.settings.installApp} />
          <button
            type="button"
            onClick={() => setMosqueModalOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap shrink-0"
          >
            <MapPin className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
            <span>{t.home.nearbyMosques}</span>
          </button>
        </div>
      </header>

      {/* Gentle Dismissible Guest Sync Prompt */}
      {!user && !workspace.guestBannerDismissed && (
        <section
          aria-label="Cloud Sync Option"
          className="flex flex-col gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <Cloud className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                {t.home.guestSyncTitle}
              </p>
              <p className="text-xs text-[var(--text-secondary)]">{t.home.guestSyncSubtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="min-h-[44px] rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-primary-hover)] whitespace-nowrap"
            >
              {t.home.signInNow}
            </button>
            <button
              type="button"
              onClick={dismissGuestBanner}
              className="min-h-[44px] rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] whitespace-nowrap"
            >
              {t.home.dismiss}
            </button>
          </div>
        </section>
      )}

      {/* Separate Continue Reading & Continue Listening Cards */}
      <section aria-label="Resume Reading and Listening" className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex flex-col justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--accent-text)]">
                {t.home.continueReading}
              </span>
              <BookOpen className="h-4.5 w-4.5 text-[var(--text-muted)]" aria-hidden="true" />
            </div>
            <h3 className="mt-2 text-xl font-bold text-[var(--text-primary)]">
              {workspace.lastRead.surahName}
            </h3>
            <p className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums">
              {t.read.verses} {workspace.lastRead.ayahNumber} · {t.read.page} {workspace.lastRead.pageNumber} · {t.read.juz} {workspace.lastRead.juzNumber}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              openSurahAtAyah(workspace.lastRead.surahId, workspace.lastRead.ayahNumber)
            }
            className="mt-5 min-h-[44px] w-full rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-primary-hover)] transition-colors"
          >
            {t.home.resumeReadAction}
          </button>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--accent-text)]">
                {t.home.continueListening}
              </span>
              <Headphones className="h-4.5 w-4.5 text-[var(--text-muted)]" aria-hidden="true" />
            </div>
            <h3 className="mt-2 text-xl font-bold text-[var(--text-primary)]">
              {workspace.lastListened.surahName}
            </h3>
            <p className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums">
              {t.read.verses} {workspace.lastListened.ayahNumber}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void playSurahAyah(
                workspace.lastListened.surahId,
                workspace.lastListened.ayahNumber
              );
              setActiveTab('listen');
            }}
            className="mt-5 min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)] transition-colors"
          >
            {t.home.resumeListenAction}
          </button>
        </div>
      </section>

      {/* Daily Ayah Card */}
      <section
        aria-label={t.home.dailyAyah}
        className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {t.home.dailyAyah}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => void loadDailyAyah()}
            aria-label={t.home.newAyah}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${dailyLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{t.home.newAyah}</span>
          </button>
        </div>

        {dailyLoading && !dailyAyah ? (
          <div className="mt-4 space-y-3 animate-pulse">
            <div className="h-8 w-3/4 ml-auto rounded bg-[var(--bg-subtle)]" />
            <div className="h-4 w-full rounded bg-[var(--bg-subtle)]" />
            <div className="h-4 w-2/3 rounded bg-[var(--bg-subtle)]" />
          </div>
        ) : dailyAyah ? (
          <div className="mt-4 space-y-4">
            <p
              dir="rtl"
              className="font-arabic-uthmani text-right text-2xl sm:text-3xl leading-[2.1] text-[var(--text-primary)]"
            >
              {dailyAyah.text_uthmani}
            </p>
            {(() => {
              const matchedTrans =
                dailyAyah.translations?.find(
                  (tr) => tr.resource_id === workspace.settings.translationId
                ) || dailyAyah.translations?.[0];
              return matchedTrans ? (
                <div dir="ltr" className="space-y-1.5">
                  <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
                    {stripHtmlTags(matchedTrans.text)}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {dailyAyah.verse_key} · {t.read.translationPrefix}:{' '}
                    {activeTranslationMeta?.name || 'Quran.com Edition'}
                    {activeTranslationMeta?.author_name
                      ? ` (${activeTranslationMeta.author_name})`
                      : ''}
                  </p>
                </div>
              ) : null;
            })()}
          </div>
        ) : (
          <p className="mt-4 text-sm text-[var(--text-muted)]">
            Open the Read tab to browse all 114 Surahs offline and online.
          </p>
        )}
      </section>

      {/* Khatam Progress Summary + Quick Start */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {t.home.khatamProgress}
            </h3>
            <CalendarCheck2 className="h-4.5 w-4.5 text-[var(--text-muted)]" aria-hidden="true" />
          </div>
          <p className="mt-3 text-3xl font-bold text-[var(--text-primary)] tabular-nums">
            {khatamPct}%
          </p>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
            <div
              className="h-full rounded-full bg-[var(--accent-primary)] transition-all"
              style={{ width: `${khatamPct}%` }}
            />
          </div>
          <p className="mt-3 text-xs text-[var(--text-secondary)]">
            {routineStatus === 'welcome_back'
              ? t.home.welcomeBackGentle
              : t.routine.plans[workspace.routine.planType]}
          </p>
          <button
            type="button"
            onClick={() => setActiveTab('routine')}
            className="mt-4 min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            {t.home.openRoutine}
          </button>
        </div>

        <div className="lg:col-span-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {t.home.quickSurahs}
            </h3>
            <span className="text-xs text-[var(--text-muted)]">{t.home.surahCountLabel}</span>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {quickSurahs.length === 0
              ? Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-16 rounded-xl bg-[var(--bg-subtle)] animate-pulse"
                  />
                ))
              : quickSurahs.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => openSurahAtAyah(ch.id, 1)}
                    className="flex min-h-[60px] flex-col justify-between rounded-xl border border-[var(--border-hairline)] px-3.5 py-2.5 text-left hover:bg-[var(--bg-subtle)] transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {ch.id}. {ch.name_simple}
                      </span>
                      <span dir="rtl" className="font-arabic-uthmani text-sm text-[var(--accent-text)]">
                        {ch.name_arabic}
                      </span>
                    </div>
                    <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                      {ch.verses_count} {t.read.verses}
                    </span>
                  </button>
                ))}
          </div>
        </div>
      </section>
    </div>
  );
};
