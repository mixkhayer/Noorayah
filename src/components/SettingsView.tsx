import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Cloud,
  Download,
  Gauge,
  Globe,
  HardDrive,
  Link2,
  LogIn,
  LogOut,
  MapPin,
  Monitor,
  Moon,
  RefreshCw,
  ScrollText,
  Send,
  Sun,
  Trash2,
  Type,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { getUiStrings } from '../i18n/translations';
import { storageService } from '../services/storageService';
import type { CacheStorageBreakdown, ThemeMode } from '../types/quran';
import {
  FALLBACK_TAFSIRS,
  FALLBACK_TRANSLATIONS,
  formatBytes,
  formatEditionLanguageLabel,
  maskContactLabel,
  sortLanguageEditionsForUi,
} from '../utils/quranHelpers';
import { LegalModals, type LegalTab } from './LegalModals';
import { PWAInstallButton } from './PWAInstallButton';
import { WorkspaceHubSection } from './WorkspaceHubSection';
import { PlayStoreReadinessPanel } from './PlayStoreReadinessPanel';

export const SettingsView: React.FC = () => {
  const {
    workspace,
    translations,
    tafsirs,
    reciters,
    loadTranslationsCatalog,
    loadTafsirsCatalog,
    loadRecitersCatalog,
    offlineAudioList,
    deleteOfflineSurah,
    clearOfflineAudioState,
    user,
    isVerified,
    isAdmin,
    syncStatus,
    setTheme,
    setUiLanguage,
    notificationPermission,
    requestReminderNotifications,
    sendTestReminder,
    updateSettings,
    setAnalyticsOptIn,
    setCloudSyncEnabled,
    setAuthModalOpen,
    setMosqueModalOpen,
    setMethodologyModalOpen,
    setAdminSourcesOpen,
    signOutUser,
    deleteAccountAndAllData,
    pushToast,
  } = useApp();

  const t = getUiStrings(workspace.uiLanguage);
  const [legalDoc, setLegalDoc] = useState<LegalTab>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [clearCacheDialogOpen, setClearCacheDialogOpen] = useState(false);
  const [includeOfflineAudioInClear, setIncludeOfflineAudioInClear] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [storageInfo, setStorageInfo] = useState<CacheStorageBreakdown | null>(null);

  const refreshStorageInfo = useCallback(async () => {
    const breakdown = await storageService.getCacheStorageBreakdown();
    setStorageInfo(breakdown);
  }, []);

  useEffect(() => {
    void loadTranslationsCatalog();
    void loadTafsirsCatalog();
    void loadRecitersCatalog();
  }, [loadTranslationsCatalog, loadTafsirsCatalog, loadRecitersCatalog]);

  useEffect(() => {
    void refreshStorageInfo();
  }, [refreshStorageInfo, offlineAudioList.length]);

  // Group translations & tafsirs with the active UI language first (fallback safely before network load)
  const sortedTranslations = useMemo(() => {
    const base = translations.length > 0 ? translations : [...FALLBACK_TRANSLATIONS];
    return sortLanguageEditionsForUi(base, workspace.uiLanguage);
  }, [translations, workspace.uiLanguage]);

  const sortedTafsirs = useMemo(() => {
    const base = tafsirs.length > 0 ? tafsirs : [...FALLBACK_TAFSIRS];
    return sortLanguageEditionsForUi(base, workspace.uiLanguage);
  }, [tafsirs, workspace.uiLanguage]);

  const handleToggleReminder = async (enabled: boolean) => {
    if (!enabled) {
      updateSettings({ reminderEnabled: false });
      return;
    }
    const perm = await requestReminderNotifications();
    if (perm === 'denied') {
      pushToast(t.settings.reminderBlockedHelp, 'info');
    } else if (perm === 'unsupported') {
      pushToast(t.settings.reminderPermUnsupported, 'info');
    }
    updateSettings({ reminderEnabled: true });
  };

  const handleSendTestNotification = async () => {
    const ok = await sendTestReminder();
    if (ok) {
      pushToast(t.settings.testNotificationSent, 'success');
    } else {
      pushToast(t.settings.testNotificationFailed, 'error');
    }
  };

  const handleExportJson = () => {
    const json = storageService.exportWorkspaceJson(workspace);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `noorayah-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    pushToast(t.settings.exportSuccessToast, 'success');
  };

  const themeOptions: { id: ThemeMode; label: string; icon: React.ReactNode }[] = [
    { id: 'light', label: t.settings.themes.light, icon: <Sun className="h-4 w-4" aria-hidden="true" /> },
    { id: 'dark', label: t.settings.themes.dark, icon: <Moon className="h-4 w-4" aria-hidden="true" /> },
    { id: 'sepia', label: t.settings.themes.sepia, icon: <ScrollText className="h-4 w-4" aria-hidden="true" /> },
    { id: 'system', label: t.settings.themes.system, icon: <Monitor className="h-4 w-4" aria-hidden="true" /> },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-24 md:pb-12">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <h2 className="text-2xl font-bold text-[var(--text-primary)]">{t.settings.title}</h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">{t.freeBadge}</p>
        </div>
        <PWAInstallButton label={t.settings.installApp} />
      </header>

      {/* Appearance & UI Language */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-5">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">{t.settings.appearance}</h3>
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {themeOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTheme(opt.id)}
                aria-pressed={workspace.theme === opt.id}
                className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-medium transition-colors ${
                  workspace.theme === opt.id
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="border-t border-[var(--border-hairline)] pt-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
              <span className="text-sm font-semibold text-[var(--text-primary)]">
                {t.settings.uiLanguage}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setUiLanguage('en')}
                aria-pressed={workspace.uiLanguage === 'en'}
                className={`min-h-[44px] rounded-xl border px-4 text-xs font-medium ${
                  workspace.uiLanguage === 'en'
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setUiLanguage('bn')}
                aria-pressed={workspace.uiLanguage === 'bn'}
                className={`min-h-[44px] rounded-xl border px-4 text-xs font-medium font-bengali ${
                  workspace.uiLanguage === 'bn'
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                }`}
              >
                বাংলা
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Quran Typography & Editions */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Type className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {t.settings.quranTypography}
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="arabic-size" className="flex justify-between text-xs text-[var(--text-secondary)]">
              <span>{t.settings.arabicSize}</span>
              <span className="tabular-nums">{workspace.settings.arabicFontSize}px</span>
            </label>
            <input
              id="arabic-size"
              type="range"
              min={22}
              max={46}
              value={workspace.settings.arabicFontSize}
              onChange={(e) => updateSettings({ arabicFontSize: Number(e.target.value) })}
              className="mt-2 w-full accent-[var(--accent-primary)]"
            />
          </div>

          <div>
            <label htmlFor="trans-size" className="flex justify-between text-xs text-[var(--text-secondary)]">
              <span>{t.settings.translationSize}</span>
              <span className="tabular-nums">{workspace.settings.translationFontSize}px</span>
            </label>
            <input
              id="trans-size"
              type="range"
              min={13}
              max={24}
              value={workspace.settings.translationFontSize}
              onChange={(e) => updateSettings({ translationFontSize: Number(e.target.value) })}
              className="mt-2 w-full accent-[var(--accent-primary)]"
            />
          </div>

          <div>
            <label htmlFor="line-spacing" className="flex justify-between text-xs text-[var(--text-secondary)]">
              <span>{t.settings.lineSpacing}</span>
              <span className="tabular-nums">{workspace.settings.lineSpacing.toFixed(1)}</span>
            </label>
            <input
              id="line-spacing"
              type="range"
              min={1.4}
              max={2.6}
              step={0.1}
              value={workspace.settings.lineSpacing}
              onChange={(e) => updateSettings({ lineSpacing: Number(e.target.value) })}
              className="mt-2 w-full accent-[var(--accent-primary)]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 pt-2">
          <div>
            <label htmlFor="default-translation" className="block text-xs font-medium text-[var(--text-secondary)]">
              {t.settings.defaultTranslation}
            </label>
            <select
              id="default-translation"
              value={workspace.settings.translationId}
              onChange={(e) => updateSettings({ translationId: Number(e.target.value) })}
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
            >
              {!sortedTranslations.some((tr) => tr.id === workspace.settings.translationId) && (
                <option value={workspace.settings.translationId}>
                  Edition #{workspace.settings.translationId}
                </option>
              )}
              {sortedTranslations.map((tr) => (
                <option key={tr.id} value={tr.id}>
                  {formatEditionLanguageLabel(tr.language_name, workspace.uiLanguage)} — {tr.name} ({tr.author_name})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="default-tafsir" className="block text-xs font-medium text-[var(--text-secondary)]">
              {t.settings.defaultTafsir}
            </label>
            <select
              id="default-tafsir"
              value={workspace.settings.tafsirId}
              onChange={(e) => updateSettings({ tafsirId: Number(e.target.value) })}
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
            >
              {!sortedTafsirs.some((tf) => tf.id === workspace.settings.tafsirId) && (
                <option value={workspace.settings.tafsirId}>
                  Tafsir #{workspace.settings.tafsirId}
                </option>
              )}
              {sortedTafsirs.map((tf) => (
                <option key={tf.id} value={tf.id}>
                  {formatEditionLanguageLabel(tf.language_name, workspace.uiLanguage)} — {tf.name} ({tf.author_name})
                </option>
              ))}
            </select>
          </div>
        </div>

        {reciters.length > 0 && (
          <div>
            <label htmlFor="default-reciter" className="block text-xs font-medium text-[var(--text-secondary)]">
              {t.listen.selectReciter}
            </label>
            <select
              id="default-reciter"
              value={workspace.settings.reciterId}
              onChange={(e) => updateSettings({ reciterId: Number(e.target.value) })}
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
            >
              {reciters.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.reciter_name} {r.style ? `(${r.style})` : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Data Saver Mode */}
        <label className="flex min-h-[52px] cursor-pointer items-center justify-between gap-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3">
          <div className="flex items-start gap-2.5">
            <Gauge className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
            <div>
              <p className="text-xs font-semibold text-[var(--text-primary)]">{t.settings.dataSaverTitle}</p>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{t.settings.dataSaverDesc}</p>
            </div>
          </div>
          <input
            type="checkbox"
            checked={Boolean(workspace.settings.dataSaverMode)}
            onChange={(e) => updateSettings({ dataSaverMode: e.target.checked })}
            className="h-4 w-4 shrink-0 accent-[var(--accent-primary)]"
          />
        </label>
      </section>

      {/* Daily Reading Browser Reminder System */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Bell className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                {t.settings.reminderTitle}
              </h3>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                {t.settings.reminderDesc}
              </p>
            </div>
          </div>

          <span
            className={`text-[11px] font-semibold ${
              notificationPermission === 'granted'
                ? 'text-emerald-700 dark:text-emerald-300'
                : notificationPermission === 'denied'
                ? 'text-red-700 dark:text-red-300'
                : 'text-[var(--text-muted)]'
            }`}
          >
            {t.settings.reminderPermissionLabel}:{' '}
            {notificationPermission === 'granted'
              ? t.settings.reminderPermGranted
              : notificationPermission === 'denied'
              ? t.settings.reminderPermDenied
              : notificationPermission === 'unsupported'
              ? t.settings.reminderPermUnsupported
              : t.settings.reminderPermDefault}
          </span>
        </div>

        <label className="flex min-h-[50px] cursor-pointer items-center justify-between gap-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3">
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            {t.settings.reminderEnableLabel}
          </span>
          <input
            type="checkbox"
            checked={workspace.settings.reminderEnabled}
            onChange={(e) => void handleToggleReminder(e.target.checked)}
            className="h-4 w-4 shrink-0 accent-[var(--accent-primary)]"
          />
        </label>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <label
              htmlFor="settings-reminder-time"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
            >
              {t.settings.reminderTimeLabel}
            </label>
            <input
              id="settings-reminder-time"
              type="time"
              value={workspace.settings.reminderTime}
              onChange={(e) => updateSettings({ reminderTime: e.target.value })}
              className="min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] tabular-nums"
            />
          </div>

          <button
            type="button"
            disabled={notificationPermission === 'unsupported'}
            onClick={() => void handleSendTestNotification()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>{t.settings.sendTestNotification}</span>
          </button>
        </div>

        {notificationPermission === 'denied' && (
          <p className="rounded-xl border border-amber-300 bg-amber-50/60 px-3.5 py-2.5 text-xs leading-relaxed text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            {t.settings.reminderBlockedHelp}
          </p>
        )}
      </section>

      {/* Storage & Cache */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">{t.settings.storageTitle}</h3>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{t.settings.storageDesc}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshStorageInfo()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.settings.refreshStorage}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIncludeOfflineAudioInClear(false);
                setClearCacheDialogOpen(true);
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs font-medium text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.settings.clearCacheBtn}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
            <p className="text-[11px] text-[var(--text-secondary)]">{t.settings.appApiCache}</p>
            <p className="mt-1 text-sm font-bold tabular-nums text-[var(--text-primary)]">
              {storageInfo ? formatBytes(storageInfo.appAndApiCacheBytes) : '...'}
            </p>
            {storageInfo && (
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                {storageInfo.appAndApiCacheEntries} {t.settings.cachedEntriesLabel}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
            <p className="text-[11px] text-[var(--text-secondary)]">{t.settings.offlineAudioSaved}</p>
            <p className="mt-1 text-sm font-bold tabular-nums text-[var(--text-primary)]">
              {storageInfo ? formatBytes(storageInfo.offlineAudioBytes) : '...'}
            </p>
            {storageInfo && (
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                {storageInfo.offlineAudioCount} {t.settings.surahsSavedLabel}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
            <p className="text-[11px] text-[var(--text-secondary)]">{t.settings.localWorkspaceData}</p>
            <p className="mt-1 text-sm font-bold tabular-nums text-[var(--text-primary)]">
              {storageInfo ? formatBytes(storageInfo.localWorkspaceBytes) : '...'}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
              {workspace.bookmarks.length} bookmarks · {workspace.notes.length} notes
            </p>
          </div>
        </div>

        {storageInfo?.quotaBytes && storageInfo.usageBytes !== null && (
          <div className="rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5">
            <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
              <span>{t.settings.browserQuota}</span>
              <span className="tabular-nums">
                {formatBytes(storageInfo.usageBytes)} / {formatBytes(storageInfo.quotaBytes)}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-hairline)]">
              <div
                className="h-full rounded-full bg-[var(--accent-primary)] transition-all"
                style={{
                  width: `${Math.min(100, Math.max(2, (storageInfo.usageBytes / storageInfo.quotaBytes) * 100))}%`,
                }}
              />
            </div>
          </div>
        )}

        {offlineAudioList.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[var(--text-primary)]">{t.listen.offlineAudio}</p>
            <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
              {offlineAudioList.map((item) => (
                <div
                  key={`${item.surahId}-${item.reciterId}`}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-medium text-[var(--text-primary)]">
                      {item.surahName} <span className="text-[var(--text-muted)]">({item.ayahCount} ayahs)</span>
                    </p>
                    <p className="text-[11px] tabular-nums text-[var(--text-secondary)]">
                      {formatBytes(item.bytes)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void deleteOfflineSurah(item.surahId, item.reciterId)}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 text-[11px] font-medium text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.listen.deleteOffline}</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Account & Cloud Sync */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Cloud className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {t.settings.accountSync}
          </h3>
        </div>

        {!user ? (
          <div className="flex flex-col gap-3 rounded-xl bg-[var(--bg-subtle)] p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-[var(--text-secondary)]">{t.settings.guestModeActive}</p>
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-primary-hover)] whitespace-nowrap"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>{t.home.signInNow}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-col gap-3 rounded-xl bg-[var(--bg-subtle)] p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {t.settings.signedInAs}:{' '}
                  {maskContactLabel(user.email || user.phoneNumber) || user.uid.slice(0, 10)}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  {!workspace.cloudSyncEnabled
                    ? t.settings.localOnlyStatus
                    : isVerified
                    ? syncStatus === 'syncing'
                      ? t.settings.syncingStatus
                      : syncStatus === 'error'
                      ? t.settings.syncPausedStatus
                      : t.settings.syncedStatus
                    : t.settings.verifyForSyncStatus}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)]"
                >
                  <Link2 className="h-4 w-4" aria-hidden="true" />
                  <span>{t.settings.linkAccount}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>{t.settings.signOut}</span>
                </button>
              </div>
            </div>

            <label className="flex min-h-[48px] cursor-pointer items-center justify-between gap-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3">
              <div>
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {t.settings.cloudSyncToggleLabel}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  {t.settings.cloudSyncToggleDesc}
                </p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(workspace.cloudSyncEnabled)}
                onChange={(e) => setCloudSyncEnabled(e.target.checked)}
                className="h-4 w-4 shrink-0 accent-[var(--accent-primary)]"
              />
            </label>
          </div>
        )}
      </section>

      {/* Google Workspace & Maps */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {t.settings.workspaceTitle}
            </h3>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">{t.settings.workspaceDesc}</p>
          </div>
          <button
            type="button"
            onClick={() => setMosqueModalOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] whitespace-nowrap shrink-0"
          >
            <MapPin className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
            <span>{t.home.nearbyMosques}</span>
          </button>
        </div>

        <WorkspaceHubSection />

        <div className="pt-4">
          <PlayStoreReadinessPanel />
        </div>
      </section>

      {/* Privacy, Backup & Account Data */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">{t.settings.privacyData}</h3>

        <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2.5">
          <span className="text-xs text-[var(--text-primary)]">{t.settings.analyticsOptIn}</span>
          <input
            type="checkbox"
            checked={workspace.analyticsOptIn}
            onChange={(e) => setAnalyticsOptIn(e.target.checked)}
            className="h-4 w-4 accent-[var(--accent-primary)]"
          />
        </label>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{t.settings.exportData}</span>
          </button>

          <button
            type="button"
            onClick={() => setDeleteDialogOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-red-300 px-4 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:text-red-300 dark:hover:bg-red-950/30"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>{t.settings.deleteAccount}</span>
          </button>
        </div>
      </section>

      {/* Legal, Sources & Credits Footer */}
      <footer className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          {t.settings.legalAndCredits}
        </h3>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setLegalDoc('sources')}
            className="min-h-[40px] rounded-xl border border-[var(--border-hairline)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            {t.settings.sourcesCredits}
          </button>
          <button
            type="button"
            onClick={() => setMethodologyModalOpen(true)}
            className="min-h-[40px] rounded-xl border border-[var(--border-hairline)] px-3.5 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--accent-soft)]"
          >
            {t.deep.methodologyBtn}
          </button>
          <button
            type="button"
            onClick={() => setLegalDoc('privacy')}
            className="min-h-[40px] rounded-xl border border-[var(--border-hairline)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            {t.settings.privacyPolicy}
          </button>
          <button
            type="button"
            onClick={() => setLegalDoc('terms')}
            className="min-h-[40px] rounded-xl border border-[var(--border-hairline)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            {t.settings.termsOfUse}
          </button>
          <button
            type="button"
            onClick={() => setLegalDoc('contact')}
            className="min-h-[40px] rounded-xl border border-[var(--border-hairline)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            {t.settings.contact}
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setAdminSourcesOpen(true)}
              className="min-h-[40px] rounded-xl border border-[var(--accent-primary)] bg-[var(--accent-soft)] px-3.5 text-xs font-semibold text-[var(--accent-text)] hover:opacity-90"
            >
              {t.deep.adminTitle}
            </button>
          )}
        </div>
      </footer>

      {/* Delete Confirmation Modal */}
      {deleteDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-confirm-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-xl space-y-4">
            <h3 id="delete-confirm-title" className="text-base font-bold text-[var(--text-primary)]">
              {t.settings.deleteConfirmTitle}
            </h3>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              {t.settings.deleteConfirmBody}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteDialogOpen(false)}
                className="min-h-[44px] rounded-xl border border-[var(--border-hairline)] px-4 text-xs font-medium text-[var(--text-primary)]"
              >
                {t.settings.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDeleteDialogOpen(false);
                  void deleteAccountAndAllData();
                }}
                className="min-h-[44px] rounded-xl bg-red-600 px-4 text-xs font-medium text-white hover:bg-red-700"
              >
                {t.settings.confirmDelete}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear Cache Confirmation Modal */}
      {clearCacheDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-cache-confirm-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-xl space-y-4">
            <h3 id="clear-cache-confirm-title" className="text-base font-bold text-[var(--text-primary)]">
              {t.settings.clearCacheConfirmTitle}
            </h3>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              {t.settings.clearCacheConfirmBody}
            </p>
            <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={includeOfflineAudioInClear}
                onChange={(e) => setIncludeOfflineAudioInClear(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent-primary)]"
              />
              <span>{t.settings.includeOfflineAudioLabel}</span>
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={clearingCache}
                onClick={() => setClearCacheDialogOpen(false)}
                className="min-h-[44px] rounded-xl border border-[var(--border-hairline)] px-4 text-xs font-medium text-[var(--text-primary)]"
              >
                {t.settings.cancel}
              </button>
              <button
                type="button"
                disabled={clearingCache}
                onClick={async () => {
                  setClearingCache(true);
                  try {
                    const updated = await storageService.clearAppCaches({
                      includeOfflineAudio: includeOfflineAudioInClear,
                    });
                    if (includeOfflineAudioInClear) {
                      clearOfflineAudioState();
                    }
                    setStorageInfo(updated);
                    setClearCacheDialogOpen(false);
                    pushToast(t.settings.cacheClearedToast, 'success');
                  } finally {
                    setClearingCache(false);
                  }
                }}
                className="min-h-[44px] rounded-xl bg-red-600 px-4 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-60"
              >
                {clearingCache ? '...' : t.settings.clearCacheBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      <LegalModals activeDoc={legalDoc} onSelectDoc={setLegalDoc} />
    </div>
  );
};
