import React, { useEffect } from 'react';
import { BookOpenCheck, ShieldCheck, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { getUiStrings } from '../i18n/translations';
import { ReliabilityDotMeter } from './ReliabilityBadge';
import type { ReliabilityLevel } from '../types/quran';

const LEVELS: ReliabilityLevel[] = [1, 2, 3, 4, 5];

export const MethodologyModal: React.FC = () => {
  const { workspace, methodologyModalOpen, setMethodologyModalOpen } = useApp();
  const t = getUiStrings(workspace.uiLanguage);

  useEffect(() => {
    if (!methodologyModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMethodologyModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [methodologyModalOpen, setMethodologyModalOpen]);

  if (!methodologyModalOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="methodology-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setMethodologyModalOpen(false);
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
          <div className="flex items-start gap-2.5">
            <BookOpenCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
            <div>
              <h2 id="methodology-title" className="text-lg font-bold text-[var(--text-primary)]">
                {t.deep.methodologyBtn} — {t.deep.filterReliabilityLabel}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                {workspace.uiLanguage === 'bn'
                  ? 'কুরআন ও প্রামাণিক বর্ণনা যাচাইয়ের সহজ নির্দেশিকা'
                  : 'How Noorayah labels scholarly sources clearly without numeric scores'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMethodologyModalOpen(false)}
            aria-label="Close methodology dialog"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Required Scholarly Disclaimers */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--accent-soft)] p-4 space-y-2 text-xs leading-relaxed text-[var(--accent-text)]">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="space-y-1.5">
              <p className="font-semibold">{t.deep.scholarlyDisclaimer}</p>
              <p className="opacity-90">{t.deep.methodologyNote}</p>
            </div>
          </div>
        </div>

        {/* The 5 Levels */}
        <div className="space-y-2.5">
          {LEVELS.map((lvl) => (
            <div
              key={lvl}
              className={`rounded-xl border p-4 space-y-1.5 ${
                lvl === 5
                  ? 'border-amber-300 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-semibold text-[var(--text-muted)] tabular-nums">
                    {workspace.uiLanguage === 'bn' ? `স্তর ${lvl}` : `Level ${lvl}`}
                  </span>
                  <span className="text-sm font-bold text-[var(--text-primary)]">
                    {t.deep.levels[lvl].label}
                  </span>
                </div>
                <ReliabilityDotMeter
                  level={lvl}
                  ariaLabel={`Level ${lvl}: ${t.deep.levels[lvl].label}`}
                />
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                {t.deep.levels[lvl].desc}
              </p>
              {lvl === 4 && (
                <p className="pt-1 text-[11px] font-medium text-[var(--text-muted)]">
                  {t.deep.level4Tag}
                </p>
              )}
            </div>
          ))}
        </div>

        {/* Two-Tier Rule & Exclusions */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
          <p>
            <strong className="text-[var(--text-primary)]">
              {workspace.uiLanguage === 'bn'
                ? 'দুই স্তরের নির্ভরযোগ্যতা যাচাই:'
                : 'Two-Level Verification:'}
            </strong>{' '}
            {workspace.uiLanguage === 'bn'
              ? 'প্রতিটি গ্রন্থ বা উৎস পর্যালোচক প্যানেল দ্বারা নির্ধারিত একটি স্তর পায়। তবে কোনো নির্দিষ্ট হাদিসে মুহাদ্দিসের নামসহ আলাদা সনদ মান থাকলে, সেই হাদিসের নিজস্ব মান বইয়ের সাধারণ স্তরের ওপরে প্রাধান্য পায়।'
              : 'Reliability is checked at both the source/book level (reviewed by the Scholar Review Panel) and the individual narration level. When a specific hadith includes a named scholar’s grading (such as Sahih, Hasan, or Da’if), that item-level grading always overrides the collection default.'}
          </p>
          <p>
            <strong className="text-[var(--text-primary)]">
              {workspace.uiLanguage === 'bn'
                ? 'বর্জনীয় ও অপর্যালোচিত উৎস:'
                : 'Excluded Content:'}
            </strong>{' '}
            {workspace.uiLanguage === 'bn'
              ? 'জাল (মওযু) বর্ণনা, অপর্যালোচিত উৎস বা অজানা সূত্র কখনোই সাধারণ ভিউতে প্রদর্শিত হয় না। AI দ্বারা কোনো স্তর বা ধর্মীয় ব্যাখ্যা তৈরি করা হয় না।'
              : 'Fabricated (Mawdu’) narrations and unreviewed or unknown sources are never displayed in Deep Understanding. Noorayah never uses AI to generate tafsir or assign source reliability levels.'}
          </p>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setMethodologyModalOpen(false)}
            className="min-h-[44px] rounded-xl bg-[var(--accent-primary)] px-5 text-xs font-semibold text-white hover:bg-[var(--accent-primary-hover)]"
          >
            {workspace.uiLanguage === 'bn' ? 'বন্ধ করুন' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
