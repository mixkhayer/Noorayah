import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Bell, CalendarDays, Check, CheckCircle2, Clock, Trash2, Search, Download, Bookmark } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { getUiStrings } from '../i18n/translations';
import { storageService } from '../services/storageService';
import {
  buildLast30DaysActivity,
  calculateKhatamPercentage,
  getGentleRoutineStatus,
  getRoutineTotalUnits,
  getTodayDateKey,
  summarize30DayStreak,
} from '../utils/quranHelpers';
import type { AyahStudyStatus, RoutinePlanType } from '../types/quran';

export const RoutineView: React.FC = () => {
  const {
    workspace,
    setRoutinePlan,
    markRoutineTodayComplete,
    updateSettings,
    setAyahStudyStatus,
    openSurahAtAyah,
    requestReminderNotifications,
    pushToast,
  } = useApp();
  const [studyFilter, setStudyFilter] = useState<'all' | AyahStudyStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const todayKey = getTodayDateKey();
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);

  const t = getUiStrings(workspace.uiLanguage);
  const pct = calculateKhatamPercentage(workspace.routine);
  const status = getGentleRoutineStatus(workspace.routine);
  const totalUnits = getRoutineTotalUnits(
    workspace.routine.planType,
    workspace.routine.targetPerDay,
    workspace.routine.totalDays
  );

  const calendarDays = useMemo(
    () =>
      buildLast30DaysActivity(
        workspace.routineLogs,
        todayKey,
        workspace.routine.targetPerDay
      ),
    [workspace.routineLogs, todayKey, workspace.routine.targetPerDay]
  );

  const streakSummary = useMemo(() => summarize30DayStreak(calendarDays), [calendarDays]);
  const selectedDay = useMemo(
    () => calendarDays.find((d) => d.dateKey === selectedDateKey) || calendarDays[calendarDays.length - 1],
    [calendarDays, selectedDateKey]
  );

  const handleToggleReminders = async (enabled: boolean) => {
    if (!enabled) {
      updateSettings({ reminderEnabled: false });
      return;
    }
    const perm = await requestReminderNotifications();
    if (perm !== 'granted') {
      pushToast(
        workspace.uiLanguage === 'bn'
          ? 'নোটিফিকেশন অনুমতি পাওয়া যায়নি। রিমাইন্ডার অ্যাপে সংরক্ষিত হয়েছে।'
          : 'Notification permission not granted. Reminder saved in-app.',
        'info'
      );
    } else {
      pushToast(
        workspace.uiLanguage === 'bn' ? 'দৈনিক রিমাইন্ডার চালু হয়েছে।' : 'Daily reminder enabled.',
        'success'
      );
    }
    updateSettings({ reminderEnabled: true });
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-24 md:pb-10">
      <header className="border-b border-[var(--border-hairline)] pb-4">
        <h2 className="text-2xl font-bold text-[var(--text-primary)]">{t.routine.title}</h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">{t.routine.subtitle}</p>
      </header>

      {/* Gentle Non-Guilt Welcome-Back Message */}
      {status === 'welcome_back' && (
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--accent-soft)] p-4 text-sm text-[var(--accent-text)]">
          {t.routine.welcomeBackMessage}
        </div>
      )}

      {workspace.routine.currentStreak >= 3 && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/40 p-4 flex items-center gap-3">
          <div className="text-2xl">🌟</div>
          <div>
            <p className="text-xs font-bold text-emerald-800 dark:text-emerald-200">
              Masha'Allah! {workspace.routine.currentStreak}-Day Streak Milestone Reached!
            </p>
            <p className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
              May Allah accept your consistency and increase you in beneficial knowledge.
            </p>
          </div>
        </div>
      )}

      {/* Khatam Progress Card */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[var(--text-muted)]">{t.routine.khatamPct}</p>
            <p className="mt-1 text-4xl font-bold text-[var(--text-primary)] tabular-nums">
              {pct}%
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums">
              {t.routine.completedUnits}: {workspace.routine.completedUnitsTotal} / {totalUnits}
            </p>
          </div>

          <button
            type="button"
            onClick={() => markRoutineTodayComplete()}
            className={`inline-flex min-h-[48px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors ${
              status === 'completed_today'
                ? 'border border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                : 'bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-primary-hover)]'
            }`}
          >
            <CheckCircle2 className="h-4.5 w-4.5" aria-hidden="true" />
            <span>{status === 'completed_today' ? t.routine.loggedToday : t.routine.logToday}</span>
          </button>
        </div>

        <div className="h-3 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
          <div
            className="h-full rounded-full bg-[var(--accent-primary)] transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>

        {workspace.settings.streaksEnabled && (
          <p className="text-xs text-[var(--text-secondary)] tabular-nums">
            Gentle streak: {workspace.routine.currentStreak} {t.routine.streakDays}
          </p>
        )}
      </section>

      {/* Visual 30-Day Consistency Streak Calendar */}
      <section
        aria-labelledby="routine-streak-calendar-heading"
        className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <CalendarDays className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
            <div>
              <h3 id="routine-streak-calendar-heading" className="text-base font-semibold text-[var(--text-primary)]">
                {t.routine.streakCalendarTitle}
              </h3>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                {t.routine.streakCalendarSubtitle}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
            <div>
              <span className="text-[var(--text-muted)]">{t.routine.activeDays30}: </span>
              <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                {streakSummary.activeDaysCount} / 30
              </span>
            </div>
            <span aria-hidden="true" className="text-[var(--border-hairline)]">·</span>
            <div>
              <span className="text-[var(--text-muted)]">{t.routine.bestRun30}: </span>
              <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                {streakSummary.bestRunIn30Days} {t.routine.streakDays}
              </span>
            </div>
          </div>
        </div>

        <div
          role="group"
          aria-label={t.routine.streakCalendarTitle}
          className="grid grid-cols-5 gap-2 sm:grid-cols-6 md:grid-cols-10"
        >
          {calendarDays.map((day, idx) => {
            const isSelected = selectedDay?.dateKey === day.dateKey;
            const showMonth = idx === 0 || day.dayNumber === 1 || day.isToday;
            const stateTone = day.completed
              ? day.intensity >= 3
                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                : 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
              : day.isToday
              ? 'border-dashed border-[var(--accent-primary)] bg-[var(--bg-canvas)] text-[var(--text-primary)]'
              : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]';

            return (
              <button
                key={day.dateKey}
                type="button"
                aria-pressed={isSelected}
                aria-label={`${day.weekdayShort}, ${day.monthShort} ${day.dayNumber} (${day.dateKey}): ${
                  day.completed
                    ? `${t.routine.dayCompletedDetail} (${day.unitsCompleted})`
                    : t.routine.dayMissedDetail
                }`}
                onClick={() => setSelectedDateKey(day.dateKey)}
                className={`relative flex min-h-[54px] flex-col items-center justify-between rounded-xl border px-1.5 py-2 text-center transition-colors ${stateTone} ${
                  isSelected ? 'ring-2 ring-[var(--accent-primary)] ring-offset-1 ring-offset-[var(--bg-surface)]' : ''
                }`}
              >
                <span className="text-[10px] font-medium opacity-80 leading-none">
                  {day.isToday ? t.routine.todayBadge : showMonth ? day.monthShort : day.weekdayShort}
                </span>
                <span className="text-sm font-bold tabular-nums leading-none">
                  {day.dayNumber}
                </span>
                <span className="flex h-3.5 items-center justify-center text-[10px] leading-none">
                  {day.completed ? (
                    <Check className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
                  ) : (
                    <span aria-hidden="true" className="opacity-45">—</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-3 text-xs">
          {selectedDay && (
            <div className="flex flex-wrap items-center gap-2 text-[var(--text-secondary)]">
              <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                {selectedDay.weekdayShort}, {selectedDay.monthShort} {selectedDay.dayNumber}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {selectedDay.completed
                  ? `${t.routine.dayCompletedDetail} (${selectedDay.unitsCompleted} ${
                      selectedDay.unitsCompleted === 1 ? 'unit' : 'units'
                    })`
                  : t.routine.dayMissedDetail}
              </span>
              {selectedDay.isToday && !selectedDay.completed && (
                <button
                  type="button"
                  onClick={() => markRoutineTodayComplete()}
                  className="ml-1 inline-flex min-h-[32px] items-center rounded-lg bg-[var(--accent-primary)] px-2.5 text-[11px] font-semibold text-white hover:bg-[var(--accent-primary-hover)]"
                >
                  {t.routine.logToday}
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]">
                <Check className="h-2.5 w-2.5" aria-hidden="true" />
              </span>
              {t.routine.legendCompleted}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-4 w-4 rounded border border-dashed border-[var(--accent-primary)] bg-[var(--bg-canvas)]" />
              {t.routine.legendToday}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[9px]">
                —
              </span>
              {t.routine.legendMissed}
            </span>
          </div>
        </div>
      </section>

      {/* Plan Configuration */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4">
        <h3 className="text-base font-semibold text-[var(--text-primary)]">{t.routine.planType}</h3>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {(
            ['khatam_30', 'ramadan', 'custom_pages', 'custom_ayahs'] as RoutinePlanType[]
          ).map((planId) => {
            const active = workspace.routine.planType === planId;
            return (
              <button
                key={planId}
                type="button"
                onClick={() =>
                  setRoutinePlan(
                    planId,
                    planId === 'custom_pages' ? 4 : planId === 'custom_ayahs' ? 20 : 1,
                    30
                  )
                }
                className={`min-h-[48px] rounded-xl border px-4 py-3 text-left text-xs font-medium transition-colors ${
                  active
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                    : 'border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                {t.routine.plans[planId]}
              </button>
            );
          })}
        </div>

        {(workspace.routine.planType === 'custom_pages' ||
          workspace.routine.planType === 'custom_ayahs') && (
          <div className="pt-2">
            <label htmlFor="routine-target" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              {t.routine.dailyTarget}
            </label>
            <input
              id="routine-target"
              type="number"
              min={1}
              max={200}
              value={workspace.routine.targetPerDay}
              onChange={(e) =>
                setRoutinePlan(
                  workspace.routine.planType,
                  Math.max(1, Number(e.target.value)),
                  workspace.routine.totalDays
                )
              }
              className="min-h-[44px] w-36 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm tabular-nums text-[var(--text-primary)]"
            />
          </div>
        )}
      </section>

      {/* Reminders & Optional Streaks */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">{t.routine.reminders}</h3>
            </div>
            <p className="mt-1 text-xs text-[var(--text-muted)]">{t.routine.enableReminderNote}</p>
          </div>
          <div className="flex items-center gap-3">
            <input
              type="time"
              aria-label={t.routine.reminderTime}
              value={workspace.settings.reminderTime}
              onChange={(e) => updateSettings({ reminderTime: e.target.value })}
              className="min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
            />
            <button
              type="button"
              onClick={() => void handleToggleReminders(!workspace.settings.reminderEnabled)}
              className={`min-h-[44px] rounded-xl px-4 text-xs font-medium ${
                workspace.settings.reminderEnabled
                  ? 'bg-[var(--accent-primary)] text-white'
                  : 'border border-[var(--border-hairline)] text-[var(--text-primary)]'
              }`}
            >
              {workspace.settings.reminderEnabled ? 'On' : 'Enable'}
            </button>
          </div>
        </div>

        <div className="border-t border-[var(--border-hairline)] pt-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[var(--text-primary)]">
              {t.routine.streaksOptional}
            </p>
            <p className="text-xs text-[var(--text-muted)]">{t.routine.streaksOffNote}</p>
          </div>
          <input
            type="checkbox"
            aria-label={t.routine.streaksOptional}
            checked={workspace.settings.streaksEnabled}
            onChange={(e) => updateSettings({ streaksEnabled: e.target.checked })}
            className="h-5 w-5 accent-[var(--accent-primary)]"
          />
        </div>
      </section>

      {/* Read Later & Understood Ayahs */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            {t.routine.studyListTitle}
          </h3>
          <div className="flex items-center gap-1 rounded-xl bg-[var(--bg-subtle)] p-1">
            {(
              [
                { id: 'all', label: t.deep.typeAll },
                { id: 'read_later', label: t.routine.readLaterTab },
                { id: 'understood', label: t.routine.understoodTab },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStudyFilter(tab.id)}
                className={`min-h-[36px] rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                  studyFilter === tab.id
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {(() => {
          const allStudyItems = workspace.readLater || [];
          const filtered =
            studyFilter === 'all'
              ? allStudyItems
              : allStudyItems.filter((item) => item.status === studyFilter);

          if (filtered.length === 0) {
            return (
              <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                {t.routine.studyListEmpty}
              </p>
            );
          }

          return (
            <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
              {filtered.map((item) => (
                <div
                  key={item.verseKey}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      {item.surahName} · <span className="tabular-nums">{item.verseKey}</span>
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {item.status === 'understood'
                        ? t.routine.understoodTab
                        : t.routine.readLaterTab}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openSurahAtAyah(item.surahId, item.ayahNumber)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                    >
                      <span>{t.routine.openInReader}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setAyahStudyStatus(
                          item.surahId,
                          item.surahName,
                          item.ayahNumber,
                          item.status === 'understood' ? 'read_later' : 'understood'
                        )
                      }
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--accent-soft)]"
                    >
                      {item.status === 'understood' ? (
                        <>
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.deep.readLaterBtn}</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.deep.understoodBtn}</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setAyahStudyStatus(item.surahId, item.surahName, item.ayahNumber, null)
                      }
                      aria-label={`Remove ${item.verseKey} from study list`}
                      className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          );
        })()}
      </section>
    </div>
  );
};
