import React, { useEffect, useMemo, useState } from 'react';
import { Database, Plus, RefreshCw, ShieldCheck, Trash2, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { getUiStrings } from '../i18n/translations';
import {
  deleteScholarlySource,
  seedDefaultSourcesToFirestore,
  upsertScholarlySource,
} from '../services/sourcesService';
import { ReliabilityDotMeter } from './ReliabilityBadge';
import type { ReliabilityLevel, ScholarlyBookSource, ScholarlySourceType } from '../types/quran';

function createBlankSource(): ScholarlyBookSource {
  return {
    id: '',
    title_ar: '',
    title_en: '',
    author: '',
    authorEra: '',
    language: 'English',
    languageCode: 'en',
    type: 'tafsir',
    level: null,
    levelReason: '',
    reviewedBy: 'Noorayah Scholarly Review Panel',
    lastReviewedDate: new Date().toISOString().slice(0, 10),
    license: 'Open Educational Access',
    apiOrUrl: 'https://api.quran.com/api/v4',
    version: '1.0',
    provider: 'quran_com',
    edition: '',
  };
}

export const AdminSourcesModal: React.FC = () => {
  const {
    workspace,
    isAdmin,
    adminSourcesOpen,
    setAdminSourcesOpen,
    scholarlySources,
    loadScholarlySourcesCatalog,
    refreshScholarlySourcesFromCloud,
    pushToast,
  } = useApp();

  const t = getUiStrings(workspace.uiLanguage);
  const [filterType, setFilterType] = useState<'all' | 'unreviewed' | ScholarlySourceType>('all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<ScholarlyBookSource | null>(null);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (adminSourcesOpen) {
      void loadScholarlySourcesCatalog();
    }
  }, [adminSourcesOpen, loadScholarlySourcesCatalog]);

  useEffect(() => {
    if (!adminSourcesOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAdminSourcesOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [adminSourcesOpen, setAdminSourcesOpen]);

  const filteredSources = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scholarlySources.filter((s) => {
      if (filterType === 'unreviewed' && s.level !== null) return false;
      if (filterType !== 'all' && filterType !== 'unreviewed' && s.type !== filterType) return false;
      if (!q) return true;
      return (
        s.id.toLowerCase().includes(q) ||
        s.title_en.toLowerCase().includes(q) ||
        s.title_ar.includes(q) ||
        s.author.toLowerCase().includes(q) ||
        s.language.toLowerCase().includes(q)
      );
    });
  }, [scholarlySources, filterType, search]);

  if (!adminSourcesOpen) return null;

  if (!isAdmin) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      >
        <div className="w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4">
          <h2 className="text-base font-bold text-[var(--text-primary)]">{t.deep.adminTitle}</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Admin reviewer privileges are required to edit the scholarly sources collection.
          </p>
          <button
            type="button"
            onClick={() => setAdminSourcesOpen(false)}
            className="min-h-[44px] rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-medium text-white"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  const handleSeed = async () => {
    setSeeding(true);
    try {
      const count = await seedDefaultSourcesToFirestore();
      await refreshScholarlySourcesFromCloud();
      pushToast(`Synced ${count} verified baseline sources to Firestore.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to seed Firestore sources.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (!editing.id.trim() || !editing.title_en.trim() || !editing.author.trim()) {
      pushToast('Source ID, English title, and author are required.', 'error');
      return;
    }
    setSaving(true);
    try {
      await upsertScholarlySource(editing);
      await refreshScholarlySourcesFromCloud();
      setEditing(null);
      pushToast('Source saved to Firestore.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save source.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (sourceId: string) => {
    setSaving(true);
    try {
      await deleteScholarlySource(sourceId);
      await refreshScholarlySourcesFromCloud();
      setConfirmDeleteId(null);
      pushToast('Firestore override removed.', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-sources-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setAdminSourcesOpen(false);
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
            <div>
              <h2 id="admin-sources-title" className="text-base font-bold text-[var(--text-primary)]">
                {t.deep.adminTitle}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Manage Firestore `sources` levels (Levels 1–5 or Unreviewed)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={seeding}
              onClick={() => void handleSeed()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
            >
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{seeding ? 'Syncing...' : 'Seed Baseline to Firestore'}</span>
            </button>
            <button
              type="button"
              onClick={() => void refreshScholarlySourcesFromCloud()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setEditing(createBlankSource())}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--accent-primary-hover)]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Source</span>
            </button>
            <button
              type="button"
              onClick={() => setAdminSourcesOpen(false)}
              aria-label="Close scholar review panel"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {editing ? (
            <form onSubmit={(e) => void handleSave(e)} className="space-y-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  {editing.id ? `Edit Source: ${editing.id}` : 'Add Scholarly Source'}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  Cancel
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs">
                  <span className="font-medium text-[var(--text-secondary)]">Source ID *</span>
                  <input
                    type="text"
                    required
                    value={editing.id}
                    onChange={(e) => setEditing({ ...editing, id: e.target.value })}
                    placeholder="e.g. qc_169"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
                  />
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-[var(--text-secondary)]">Source Type *</span>
                  <select
                    value={editing.type}
                    onChange={(e) => setEditing({ ...editing, type: e.target.value as ScholarlySourceType })}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
                  >
                    <option value="quran">Quran Primary Text</option>
                    <option value="hadith">Hadith Collection</option>
                    <option value="tafsir">Tafsir Book</option>
                    <option value="asbab">Asbab al-Nuzul</option>
                  </select>
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-[var(--text-secondary)]">Title (English) *</span>
                  <input
                    type="text"
                    required
                    value={editing.title_en}
                    onChange={(e) => setEditing({ ...editing, title_en: e.target.value })}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
                  />
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-[var(--text-secondary)]">Title (Arabic / Original)</span>
                  <input
                    type="text"
                    dir="rtl"
                    value={editing.title_ar}
                    onChange={(e) => setEditing({ ...editing, title_ar: e.target.value })}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
                  />
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-[var(--text-secondary)]">Author / Compiler *</span>
                  <input
                    type="text"
                    required
                    value={editing.author}
                    onChange={(e) => setEditing({ ...editing, author: e.target.value })}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
                  />
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-[var(--text-secondary)]">Reliability Level *</span>
                  <select
                    value={editing.level === null ? 'unreviewed' : String(editing.level)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditing({
                        ...editing,
                        level: val === 'unreviewed' ? null : (Number(val) as ReliabilityLevel),
                      });
                    }}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
                  >
                    <option value="unreviewed">{t.deep.notYetReviewed} (Hidden publicly)</option>
                    <option value="1">{t.deep.levels[1].label}</option>
                    <option value="2">{t.deep.levels[2].label}</option>
                    <option value="3">{t.deep.levels[3].label}</option>
                    <option value="4">{t.deep.levels[4].label}</option>
                    <option value="5">{t.deep.levels[5].label}</option>
                  </select>
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-[var(--text-secondary)]">Language Label</span>
                  <input
                    type="text"
                    value={editing.language}
                    onChange={(e) => setEditing({ ...editing, language: e.target.value })}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
                  />
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-[var(--text-secondary)]">Language Code</span>
                  <input
                    type="text"
                    value={editing.languageCode}
                    onChange={(e) => setEditing({ ...editing, languageCode: e.target.value })}
                    placeholder="en, bn, ar, ur..."
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
                  />
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-[var(--text-secondary)]">Reviewed By *</span>
                  <input
                    type="text"
                    required
                    value={editing.reviewedBy}
                    onChange={(e) => setEditing({ ...editing, reviewedBy: e.target.value })}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
                  />
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-[var(--text-secondary)]">Last Reviewed Date *</span>
                  <input
                    type="date"
                    required
                    value={editing.lastReviewedDate}
                    onChange={(e) => setEditing({ ...editing, lastReviewedDate: e.target.value })}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
                  />
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-[var(--text-secondary)]">API / Reference URL *</span>
                  <input
                    type="url"
                    required
                    value={editing.apiOrUrl}
                    onChange={(e) => setEditing({ ...editing, apiOrUrl: e.target.value })}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
                  />
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-[var(--text-secondary)]">License & Version</span>
                  <div className="mt-1 grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={editing.license}
                      onChange={(e) => setEditing({ ...editing, license: e.target.value })}
                      placeholder="License"
                      className="min-h-[40px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
                    />
                    <input
                      type="text"
                      value={editing.version}
                      onChange={(e) => setEditing({ ...editing, version: e.target.value })}
                      placeholder="Version"
                      className="min-h-[40px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
                    />
                  </div>
                </label>
              </div>

              <label className="block text-xs">
                <span className="font-medium text-[var(--text-secondary)]">Level Reason (Shown in “Why this level?”) *</span>
                <textarea
                  rows={3}
                  required
                  value={editing.levelReason}
                  onChange={(e) => setEditing({ ...editing, levelReason: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-xs text-[var(--text-primary)]"
                />
              </label>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="min-h-[42px] rounded-xl border border-[var(--border-hairline)] px-4 text-xs font-medium text-[var(--text-primary)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[42px] rounded-xl bg-[var(--accent-primary)] px-5 text-xs font-semibold text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Source'}
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search sources by ID, title, author, language..."
                  className="min-h-[42px] flex-1 min-w-[220px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
                />
                <select
                  aria-label="Filter source type"
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value as typeof filterType)}
                  className="min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
                >
                  <option value="all">All ({scholarlySources.length})</option>
                  <option value="unreviewed">
                    {t.deep.notYetReviewed} ({scholarlySources.filter((s) => s.level === null).length})
                  </option>
                  <option value="quran">Quran Primary Text</option>
                  <option value="hadith">Hadith Collections</option>
                  <option value="tafsir">Tafsir Works</option>
                  <option value="asbab">Asbab al-Nuzul</option>
                </select>
              </div>

              <div className="divide-y divide-[var(--border-hairline)] rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                {filteredSources.map((src) => (
                  <div key={src.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-[var(--text-primary)]">
                          {src.title_en}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)]">· {src.language}</span>
                        <span className="text-[11px] font-mono text-[var(--text-muted)]">({src.id})</span>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {src.author} {src.authorEra ? `(${src.authorEra})` : ''}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <ReliabilityDotMeter
                          level={src.level}
                          ariaLabel={src.level ? t.deep.levels[src.level].label : t.deep.notYetReviewed}
                        />
                        <span className="text-[11px] font-semibold text-[var(--text-primary)]">
                          {src.level ? t.deep.levels[src.level].label : t.deep.notYetReviewed}
                        </span>
                        {src.lastReviewedDate && (
                          <span className="text-[11px] text-[var(--text-muted)]">
                            · Reviewed {src.lastReviewedDate}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditing(src)}
                        className="min-h-[38px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                      >
                        Edit
                      </button>
                      {confirmDeleteId === src.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleDelete(src.id)}
                            className="min-h-[38px] rounded-xl bg-red-600 px-3 text-xs font-semibold text-white"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[38px] rounded-xl border border-[var(--border-hairline)] px-2.5 text-xs"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(src.id)}
                          aria-label={`Remove Firestore entry ${src.id}`}
                          className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
