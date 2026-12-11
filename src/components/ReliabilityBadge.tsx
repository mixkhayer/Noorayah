import React, { useState } from 'react';
import { AlertTriangle, HelpCircle, Info, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { getUiStrings } from '../i18n/translations';
import { getFilledDotsForLevel } from '../utils/quranHelpers';
import type { ReliabilityLevel } from '../types/quran';

interface ReliabilityBadgeProps {
  level: ReliabilityLevel | null;
  scope?: 'book' | 'item';
  graderName?: string;
  levelReason?: string;
  reviewedBy?: string;
  lastReviewedDate?: string;
  version?: string;
  license?: string;
  compact?: boolean;
  showLevel4Tag?: boolean;
  onOpenMethodology?: () => void;
}

const DOT_COLOR_CLASS: Record<ReliabilityLevel, string> = {
  1: 'bg-emerald-600 dark:bg-emerald-400',
  2: 'bg-teal-600 dark:bg-teal-400',
  3: 'bg-sky-600 dark:bg-sky-400',
  4: 'bg-slate-600 dark:bg-slate-400',
  5: 'bg-amber-600 dark:bg-amber-400',
};

const LABEL_COLOR_CLASS: Record<ReliabilityLevel, string> = {
  1: 'text-emerald-800 dark:text-emerald-300',
  2: 'text-teal-800 dark:text-teal-300',
  3: 'text-sky-800 dark:text-sky-300',
  4: 'text-[var(--text-primary)]',
  5: 'text-amber-900 dark:text-amber-200',
};

export const ReliabilityDotMeter: React.FC<{
  level: ReliabilityLevel | null;
  ariaLabel: string;
}> = ({ level, ariaLabel }) => {
  const filledCount = getFilledDotsForLevel(level);
  const dotFill = level ? DOT_COLOR_CLASS[level] : 'bg-slate-400';

  return (
    <span
      className="inline-flex items-center gap-1"
      role="img"
      aria-label={ariaLabel}
    >
      {[1, 2, 3, 4, 5].map((idx) => {
        const isFilled = idx <= filledCount;
        return (
          <span
            key={idx}
            aria-hidden="true"
            className={`h-2 w-2 rounded-full ${
              isFilled
                ? dotFill
                : 'border border-[var(--border-hairline)] bg-transparent'
            }`}
          />
        );
      })}
    </span>
  );
};

export const ReliabilityBadge: React.FC<ReliabilityBadgeProps> = ({
  level,
  scope,
  graderName,
  levelReason,
  reviewedBy,
  lastReviewedDate,
  version,
  license,
  compact = false,
  showLevel4Tag = true,
  onOpenMethodology,
}) => {
  const { workspace, setMethodologyModalOpen } = useApp();
  const t = getUiStrings(workspace.uiLanguage);
  const [whyOpen, setWhyOpen] = useState(false);

  const labelText = level ? t.deep.levels[level].label : t.deep.notYetReviewed;
  const openMethod = () => {
    setWhyOpen(false);
    if (onOpenMethodology) {
      onOpenMethodology();
    } else {
      setMethodologyModalOpen(true);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <div
          className={`inline-flex items-center gap-2 ${
            level === 5
              ? 'rounded-lg border border-amber-400 bg-amber-50 px-2.5 py-1 dark:border-amber-800 dark:bg-amber-950/50'
              : ''
          }`}
        >
          {level === 5 && (
            <AlertTriangle
              className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300"
              aria-hidden="true"
            />
          )}
          <ReliabilityDotMeter
            level={level}
            ariaLabel={`${t.deep.filterReliabilityLabel}: ${labelText}`}
          />
          <span
            className={`text-xs font-semibold ${
              level ? LABEL_COLOR_CLASS[level] : 'text-[var(--text-muted)]'
            }`}
          >
            {labelText}
          </span>
        </div>

        {scope === 'item' && graderName && (
          <span className="text-[11px] text-[var(--text-muted)]">
            · {graderName}
          </span>
        )}

        {!compact && (levelReason || reviewedBy) && (
          <button
            type="button"
            onClick={() => setWhyOpen((prev) => !prev)}
            aria-expanded={whyOpen}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-[var(--accent-text)] hover:bg-[var(--accent-soft)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
          >
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.deep.whyThisLevel}</span>
          </button>
        )}
      </div>

      {/* Mandatory Level 4 Scholarly Caution */}
      {level === 4 && showLevel4Tag && !compact && (
        <p className="flex items-start gap-1.5 text-[11px] leading-snug text-[var(--text-secondary)]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
          <span>{t.deep.level4Tag}</span>
        </p>
      )}

      {/* Mandatory Level 5 Weak Narration Banner */}
      {level === 5 && !compact && (
        <div
          role="note"
          className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50/80 px-3 py-2 text-[11px] leading-snug text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
          <span>
            <strong>{t.deep.levels[5].label}:</strong> {t.deep.levels[5].desc}.
          </span>
        </div>
      )}

      {/* "Why this level?" Popover Disclosure */}
      {whyOpen && (
        <div
          role="region"
          aria-label={t.deep.whyThisLevel}
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-xs space-y-2 shadow-sm"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="font-semibold text-[var(--text-primary)]">{labelText}</p>
            <button
              type="button"
              onClick={() => setWhyOpen(false)}
              aria-label="Close level details"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {levelReason && (
            <p className="leading-relaxed text-[var(--text-secondary)]">{levelReason}</p>
          )}
          <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-[var(--border-hairline)] pt-2 text-[11px] text-[var(--text-muted)]">
            {reviewedBy && (
              <span>
                {t.deep.reviewedByLabel}: <strong className="text-[var(--text-secondary)]">{reviewedBy}</strong>
              </span>
            )}
            {lastReviewedDate && (
              <span className="tabular-nums">
                {t.deep.lastReviewedLabel}: {lastReviewedDate}
              </span>
            )}
            {version && <span>v{version}</span>}
            {license && <span>{license}</span>}
          </div>
          <div className="pt-1">
            <button
              type="button"
              onClick={openMethod}
              className="text-[11px] font-semibold text-[var(--accent-text)] underline underline-offset-2 hover:opacity-80"
            >
              {t.deep.methodologyBtn} →
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
