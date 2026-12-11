import React, { useEffect } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { getUiStrings } from '../i18n/translations';
import { ReliabilityDotMeter } from './ReliabilityBadge';

export type LegalTab = 'privacy' | 'terms' | 'sources' | 'contact' | null;

export const LegalModals: React.FC<{
  activeDoc: LegalTab;
  onSelectDoc: (doc: LegalTab) => void;
}> = ({ activeDoc, onSelectDoc }) => {
  const { workspace, scholarlySources, setMethodologyModalOpen } = useApp();
  const t = getUiStrings(workspace.uiLanguage);

  useEffect(() => {
    if (!activeDoc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSelectDoc(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeDoc, onSelectDoc]);

  if (!activeDoc) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
    >
      <div className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
          <h2 id="legal-modal-title" className="text-lg font-bold text-[var(--text-primary)]">
            {activeDoc === 'privacy' && t.settings.privacyPolicy}
            {activeDoc === 'terms' && t.settings.termsOfUse}
            {activeDoc === 'sources' && t.settings.sourcesCredits}
            {activeDoc === 'contact' && t.settings.contact}
          </h2>
          <button
            type="button"
            onClick={() => onSelectDoc(null)}
            aria-label="Close document"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tab switcher */}
        <div className="mt-4 flex flex-wrap gap-1.5 border-b border-[var(--border-hairline)] pb-3">
          {(['privacy', 'terms', 'sources', 'contact'] as const).map((docKey) => (
            <button
              key={docKey}
              type="button"
              onClick={() => onSelectDoc(docKey)}
              className={`min-h-[38px] rounded-lg px-3 text-xs font-medium ${
                activeDoc === docKey
                  ? 'bg-[var(--accent-primary)] text-white'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {docKey === 'privacy' && t.settings.privacyPolicy}
              {docKey === 'terms' && t.settings.termsOfUse}
              {docKey === 'sources' && t.settings.sourcesCredits}
              {docKey === 'contact' && t.settings.contact}
            </button>
          ))}
        </div>

        <div className="mt-5 space-y-4 text-sm leading-relaxed text-[var(--text-secondary)]">
          {activeDoc === 'privacy' && (
            <>
              <p>
                <strong className="text-[var(--text-primary)]">100% Free & Private:</strong> Noorayah
                has no advertisements, no tracking SDKs, no in-app purchases, and never sells or shares
                personal data.
              </p>
              <p>
                <strong className="text-[var(--text-primary)]">Minimum Data & Religious Sensitivity:</strong>{' '}
                Your bookmarks, highlights, personal ayah notes, and reading routines belong solely to
                you. By default, everything stays locally in your browser (Guest Mode). If you choose to
                sign in, verified cloud sync stores only your study records under your private Firebase
                account.
              </p>
              <p>
                <strong className="text-[var(--text-primary)]">Google Workspace & Maps:</strong> Optional
                Google Workspace exports (Drive, Sheets, Docs, Gmail, Calendar, Tasks) run only when you
                explicitly trigger and confirm an action. OAuth tokens remain in memory for your active
                session and are never saved to persistent browser storage. Nearby Mosque lookups use
                Google Maps Platform and are subject to Google’s Privacy Policy.
              </p>
              <p>
                <strong className="text-[var(--text-primary)]">Export & Deletion:</strong> You can
                export all your data as JSON or permanently delete your account and all cloud/local data
                at any time from Settings.
              </p>
              <p className="pt-1">
                <a
                  href="/privacy#account-deletion"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-text)] hover:underline"
                >
                  <span>Open standalone Privacy & Data Deletion page (/privacy)</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </p>
            </>
          )}

          {activeDoc === 'terms' && (
            <>
              <p>
                <strong className="text-[var(--text-primary)]">Free Forever Access:</strong> Noorayah is
                provided 100% free of charge for reading, listening, and studying the Holy Quran.
              </p>
              <p>
                <strong className="text-[var(--text-primary)]">Authenticity Commitment:</strong> Quranic
                Arabic scripts, translations, tafsir, and recitations are fetched directly from verified
                public scholarly sources. No AI model generates or alters Quranic text or translations.
              </p>
              <p>
                <strong className="text-[var(--text-primary)]">Maps & Third-Party Services:</strong>{' '}
                When using the Nearby Mosques feature, Google Maps Platform Additional Terms of Service
                apply.
              </p>
              <p className="pt-1">
                <a
                  href="/terms"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-text)] hover:underline"
                >
                  <span>Open standalone Terms page (/terms)</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </p>
            </>
          )}

          {activeDoc === 'sources' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  Noorayah never generates or invents Quranic text, translations, tafsir, or reliability levels with AI. All sources below come from verified public datasets and open APIs:
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onSelectDoc(null);
                    setMethodologyModalOpen(true);
                  }}
                  className="min-h-[36px] rounded-xl border border-[var(--border-hairline)] px-3 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-soft)]"
                >
                  {t.deep.methodologyBtn}
                </button>
              </div>

              <div className="divide-y divide-[var(--border-hairline)] rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                {scholarlySources
                  .filter((src) => src.level !== null)
                  .map((src) => (
                    <div key={src.id} className="p-3.5 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[var(--text-primary)]">
                          {src.title_en}
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-primary)]">
                          <ReliabilityDotMeter
                            level={src.level}
                            ariaLabel={src.level ? t.deep.levels[src.level].label : t.deep.notYetReviewed}
                          />
                          <span>{src.level ? t.deep.levels[src.level].label : t.deep.notYetReviewed}</span>
                        </span>
                      </div>
                      {src.title_ar && (
                        <p dir="rtl" className="font-arabic-uthmani text-sm text-[var(--accent-text)]">
                          {src.title_ar}
                        </p>
                      )}
                      <p className="text-xs text-[var(--text-secondary)]">
                        {src.author} {src.authorEra ? `(${src.authorEra})` : ''} · {src.language}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                        <span>
                          {src.license} · {src.version.startsWith('v') ? src.version : `v${src.version}`}
                        </span>
                        <a
                          href={src.apiOrUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-[var(--accent-text)] hover:underline"
                        >
                          <span>{t.deep.openSource}</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      </div>
                    </div>
                  ))}
              </div>

              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-xs space-y-1.5">
                <p>
                  <strong className="text-[var(--text-primary)]">Quran Recitation Audio:</strong>{' '}
                  Quran.com Audio CDN (verses.quran.com) featuring certified reciters (Mishari Rashid al-Afasy, Abdul Basit, Al-Husary, Al-Minshawi).
                </p>
                <p>
                  <strong className="text-[var(--text-primary)]">Human Translation Audio:</strong>{' '}
                  EveryAyah.com (Ibrahim Walk — Saheeh International English; Shamshad Ali Khan — Urdu).
                </p>
              </div>
            </div>
          )}

          {activeDoc === 'contact' && (
            <div className="space-y-4">
              <p>
                If you notice a typo in a translation, missing audio ayah, or technical issue, please use
                the <strong className="text-[var(--text-primary)]">“Report an error”</strong> button
                inside any ayah drawer so the exact Surah and Ayah reference is attached automatically.
              </p>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Your Saved Error Reports ({workspace.errorReports.length})
                </p>
                {workspace.errorReports.length === 0 ? (
                  <p className="mt-1.5 text-xs text-[var(--text-muted)]">No reports submitted yet.</p>
                ) : (
                  <ul className="mt-2 space-y-2 text-xs">
                    {workspace.errorReports.slice(0, 10).map((rep) => (
                      <li
                        key={rep.id}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5"
                      >
                        <span className="font-semibold text-[var(--text-primary)]">
                          Ayah {rep.verseKey}
                        </span>{' '}
                        · <span className="text-[var(--text-muted)]">{rep.createdAt.slice(0, 10)}</span>
                        <p className="mt-1 text-[var(--text-secondary)]">{rep.description}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
