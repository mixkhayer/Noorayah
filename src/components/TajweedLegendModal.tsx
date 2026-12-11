import React, { useEffect, useMemo, useState } from 'react';
import { BookOpenCheck, Check, Palette, X } from 'lucide-react';
import {
  TAJWEED_CATEGORIES,
  TAJWEED_RULES,
  filterTajweedRules,
  getTajweedRuleByClass,
  type TajweedCategory,
} from '../data/tajweedRules';
import { getUiStrings } from '../i18n/translations';
import type { UiLanguage } from '../types/quran';

interface TajweedLegendModalProps {
  open: boolean;
  initialRuleClass?: string | null;
  showTajweed: boolean;
  onToggleTajweed: () => void;
  onClose: () => void;
  uiLanguage: UiLanguage;
}

export const TajweedLegendModal: React.FC<TajweedLegendModalProps> = ({
  open,
  initialRuleClass,
  showTajweed,
  onToggleTajweed,
  onClose,
  uiLanguage,
}) => {
  const t = getUiStrings(uiLanguage);
  const isBn = uiLanguage === 'bn';

  const [category, setCategory] = useState<TajweedCategory>('all');
  const [selectedRuleId, setSelectedRuleId] = useState<string>(TAJWEED_RULES[0].id);

  useEffect(() => {
    if (!open) return;
    if (initialRuleClass) {
      const matched = getTajweedRuleByClass(initialRuleClass);
      if (matched) {
        setCategory('all');
        setSelectedRuleId(matched.id);
        return;
      }
    }
    setSelectedRuleId((prev) => prev || TAJWEED_RULES[0].id);
  }, [open, initialRuleClass]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const visibleRules = useMemo(() => filterTajweedRules(category), [category]);

  const selectedRule = useMemo(
    () =>
      visibleRules.find((r) => r.id === selectedRuleId) ||
      TAJWEED_RULES.find((r) => r.id === selectedRuleId) ||
      visibleRules[0] ||
      TAJWEED_RULES[0],
    [visibleRules, selectedRuleId]
  );

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tajweed-legend-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl">
        {/* Header */}
        <header className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Palette className="h-4.5 w-4.5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <h2 id="tajweed-legend-title" className="text-base sm:text-lg font-bold text-[var(--text-primary)]">
                {t.read.tajweedLegendTitle}
              </h2>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {t.read.tajweedLegendSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.read.closeModal}
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        {/* Tajweed On/Off Status Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-5 py-2.5">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
            <span
              className={`inline-block h-2.5 w-2.5 rounded-full ${
                showTajweed ? 'bg-emerald-500' : 'bg-[var(--text-muted)]'
              }`}
              aria-hidden="true"
            />
            <span>{showTajweed ? t.read.tajweedColorsActive : t.read.tajweedColorsPaused}</span>
          </div>
          <button
            type="button"
            onClick={onToggleTajweed}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors ${
              showTajweed
                ? 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
                : 'bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-primary-hover)]'
            }`}
          >
            {showTajweed && <Check className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />}
            <span>{showTajweed ? t.read.pauseTajweedAction : t.read.enableTajweedAction}</span>
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label={t.read.tajweedLegendTitle}
          className="flex gap-1.5 overflow-x-auto border-b border-[var(--border-hairline)] px-5 py-2.5 shrink-0"
        >
          {TAJWEED_CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setCategory(cat.id);
                  const nextList = filterTajweedRules(cat.id);
                  if (nextList.length > 0 && !nextList.some((r) => r.id === selectedRuleId)) {
                    setSelectedRuleId(nextList[0].id);
                  }
                }}
                className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-xl px-3 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[var(--accent-primary)] text-white font-semibold'
                    : 'border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isBn ? cat.labelBn : cat.labelEn}
              </button>
            );
          })}
        </div>

        {/* Interactive Split Layout: Rule Selector List + Rule Inspection Card */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            {/* Left: Rule Buttons */}
            <div className="md:col-span-5 space-y-1.5 max-h-[260px] md:max-h-[380px] overflow-y-auto pr-1">
              {visibleRules.map((rule) => {
                const active = selectedRule.id === rule.id;
                return (
                  <button
                    key={rule.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedRuleId(rule.id)}
                    className={`flex min-h-[48px] w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors ${
                      active
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="h-4 w-4 shrink-0 rounded-full border border-black/15 dark:border-white/20"
                        style={{ backgroundColor: rule.lightColor }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {isBn ? rule.nameBn : rule.nameEn}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] truncate">
                          {isBn ? rule.beatsBn : rule.beatsEn}
                        </p>
                      </div>
                    </div>
                    <span dir="rtl" className="font-arabic-uthmani text-sm text-[var(--text-secondary)] shrink-0">
                      {rule.nameAr}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Right: Detailed Rule Preview */}
            <div className="md:col-span-7">
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-black/15"
                        style={{ backgroundColor: selectedRule.lightColor }}
                        aria-hidden="true"
                      />
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                        {isBn ? selectedRule.beatsBn : selectedRule.beatsEn}
                      </span>
                    </div>
                    <h3 className="mt-1 text-lg font-bold text-[var(--text-primary)]">
                      {isBn ? selectedRule.nameBn : selectedRule.nameEn}
                    </h3>
                  </div>
                  <span
                    dir="rtl"
                    className={`font-arabic-uthmani text-2xl font-semibold ${selectedRule.cssClass}`}
                  >
                    {selectedRule.nameAr}
                  </span>
                </div>

                {/* Quranic Example Preview Box */}
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-center space-y-1.5">
                  <p className="text-[11px] font-medium text-[var(--text-muted)]">
                    {t.read.tajweedExampleHeading} · {selectedRule.exampleRef}
                  </p>
                  <p dir="rtl" className="font-arabic-uthmani text-3xl leading-[2] text-[var(--text-primary)]">
                    <span className={selectedRule.cssClass}>{selectedRule.exampleArabic}</span>
                  </p>
                </div>

                <div className="space-y-2.5 text-xs leading-relaxed">
                  <p className="text-[var(--text-primary)] font-medium">
                    {isBn ? selectedRule.summaryBn : selectedRule.summaryEn}
                  </p>
                  <div className="flex items-start gap-2 rounded-xl bg-[var(--bg-subtle)] p-3 text-[var(--text-secondary)]">
                    <BookOpenCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
                    <p>{isBn ? selectedRule.howToBn : selectedRule.howToEn}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] px-5 py-3">
          <p className="text-[11px] text-[var(--text-muted)]">{t.read.tajweedTapTip}</p>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-xl bg-[var(--accent-primary)] px-5 text-xs font-semibold text-white hover:bg-[var(--accent-primary-hover)]"
          >
            {t.read.closeModal}
          </button>
        </footer>
      </div>
    </div>
  );
};
