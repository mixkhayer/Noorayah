import React, { useEffect, useState } from 'react';
import { useApp } from '../contexts/AppContext';
import {
  FALLBACK_TRANSLATIONS,
  formatEditionLanguageLabel,
  resolveSyncedEditionsForUiLanguage,
  sortLanguageEditionsForUi,
} from '../utils/quranHelpers';
import type { RoutinePlanType, UiLanguage } from '../types/quran';

export const OnboardingModal: React.FC = () => {
  const {
    workspace,
    translations,
    reciters,
    loadTranslationsCatalog,
    loadRecitersCatalog,
    setUiLanguage,
    updateSettings,
    setRoutinePlan,
    completeOnboarding,
  } = useApp();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedLang, setSelectedLang] = useState<UiLanguage>(workspace.uiLanguage);
  const [selectedTranslationId, setSelectedTranslationId] = useState<number>(
    workspace.settings.translationId
  );
  const [selectedReciterId, setSelectedReciterId] = useState<number>(workspace.settings.reciterId);
  const [selectedPlan, setSelectedPlan] = useState<RoutinePlanType>(workspace.routine.planType);

  useEffect(() => {
    if (!workspace.onboardingCompleted) {
      void loadTranslationsCatalog();
      void loadRecitersCatalog();
    }
  }, [workspace.onboardingCompleted, loadTranslationsCatalog, loadRecitersCatalog]);

  if (workspace.onboardingCompleted) return null;

  const catalogSource = translations.length > 0 ? translations : [...FALLBACK_TRANSLATIONS];
  const preferredTranslations = catalogSource.filter((tr) =>
    ['bengali', 'bangla', 'english', 'urdu', 'hindi', 'turkish', 'indonesian'].includes(
      tr.language_name.toLowerCase()
    )
  );
  const translationChoices = sortLanguageEditionsForUi(
    preferredTranslations.length > 0 ? preferredTranslations : catalogSource.slice(0, 20),
    selectedLang
  );
  const hasSelectedTranslation = translationChoices.some((tr) => tr.id === selectedTranslationId);

  const handleSelectLanguage = (nextLang: UiLanguage) => {
    setSelectedLang(nextLang);
    const synced = resolveSyncedEditionsForUiLanguage({
      nextLang,
      currentTranslationId: selectedTranslationId,
      currentTafsirId: workspace.settings.tafsirId,
      translations: catalogSource,
    });
    setSelectedTranslationId(synced.translationId);
  };

  const handleFinish = () => {
    setUiLanguage(selectedLang);
    updateSettings({
      translationId: selectedTranslationId,
      reciterId: selectedReciterId,
    });
    setRoutinePlan(selectedPlan, selectedPlan === 'custom_pages' ? 4 : 1, 30);
    completeOnboarding();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to Noorayah"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
            Step {step} of 3
          </span>
          <button
            type="button"
            onClick={completeOnboarding}
            className="min-h-[44px] px-3 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            Skip to Quran
          </button>
        </div>

        {step === 1 && (
          <div className="mt-3">
            <img
              src="/assets/aistudio/Noorayah__Golden_Quran_App_Icon_f4f27dc5.png"
              alt="Noorayah"
              className="mb-3 h-16 w-16 object-contain bg-transparent select-none"
            />
            <h2 className="text-xl font-bold text-[var(--text-primary)]">
              Welcome to Noorayah
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Choose your interface language and preferred Quran translation.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
                  App Interface Language
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectLanguage('en')}
                    className={`min-h-[44px] rounded-xl border px-4 py-2 text-sm font-medium transition-colors ${
                      selectedLang === 'en'
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectLanguage('bn')}
                    className={`min-h-[44px] rounded-xl border px-4 py-2 text-sm font-medium transition-colors font-bengali ${
                      selectedLang === 'bn'
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    বাংলা (Bengali)
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="onboard-translation"
                  className="block text-xs font-medium text-[var(--text-secondary)] mb-2"
                >
                  Quran Translation Edition
                </label>
                <select
                  id="onboard-translation"
                  value={selectedTranslationId}
                  onChange={(e) => setSelectedTranslationId(Number(e.target.value))}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
                >
                  {!hasSelectedTranslation && (
                    <option value={selectedTranslationId}>
                      Edition #{selectedTranslationId}
                    </option>
                  )}
                  {translationChoices.map((tr) => (
                    <option key={tr.id} value={tr.id}>
                      {formatEditionLanguageLabel(tr.language_name, selectedLang)} — {tr.name} ({tr.author_name})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="mt-3">
            <h2 className="text-xl font-bold text-[var(--text-primary)]">
              Preferred Reciter
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Select a voice for ayah-by-ayah recitation and offline audio.
            </p>

            <div className="mt-5">
              <label
                htmlFor="onboard-reciter"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-2"
              >
                Quran Reciter
              </label>
              <select
                id="onboard-reciter"
                value={selectedReciterId}
                onChange={(e) => setSelectedReciterId(Number(e.target.value))}
                className="w-full min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
              >
                {reciters.length === 0 && <option value={7}>Mishari Rashid al-Afasy</option>}
                {reciters.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.reciter_name} {r.style ? `(${r.style})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="mt-3">
            <h2 className="text-xl font-bold text-[var(--text-primary)]">
              Gentle Daily Goal
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Pick a calm reading pace. You can change or pause anytime without pressure.
            </p>

            <div className="mt-4 space-y-2">
              {(
                [
                  { id: 'khatam_30', label: '1 Juz / Day (30-Day Khatam)' },
                  { id: 'ramadan', label: 'Ramadan Plan (1 Juz / Day)' },
                  { id: 'custom_pages', label: 'Custom Pages / Day (4 pages)' },
                ] as const
              ).map((plan) => (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => setSelectedPlan(plan.id)}
                  className={`flex min-h-[48px] w-full items-center justify-between rounded-xl border px-4 py-2 text-left text-sm font-medium transition-colors ${
                    selectedPlan === plan.id
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <span>{plan.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-6 flex items-center justify-between gap-3 pt-4 border-t border-[var(--border-hairline)]">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="min-h-[44px] rounded-xl border border-[var(--border-hairline)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              Back
            </button>
          ) : (
            <span className="text-xs text-[var(--text-muted)]">100% Free · No Ads</span>
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
              className="min-h-[44px] rounded-xl bg-[var(--accent-primary)] px-6 py-2 text-sm font-medium text-white hover:bg-[var(--accent-primary-hover)]"
            >
              Continue
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinish}
              className="min-h-[44px] rounded-xl bg-[var(--accent-primary)] px-6 py-2 text-sm font-medium text-white hover:bg-[var(--accent-primary-hover)]"
            >
              Start Reading
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
