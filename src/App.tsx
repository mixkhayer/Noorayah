/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Component, Suspense, lazy, useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { AppProvider, useApp } from './contexts/AppContext';
import { Navigation } from './components/Navigation';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ScrollExperience } from './components/ScrollExperience';
import { shouldShowMiniPlayer } from './utils/quranHelpers';

const HomeView = lazy(() => import('./components/HomeView').then((m) => ({ default: m.HomeView })));
const ReadView = lazy(() => import('./components/ReadView').then((m) => ({ default: m.ReadView })));
const ListenView = lazy(() => import('./components/ListenView').then((m) => ({ default: m.ListenView })));
const RoutineView = lazy(() => import('./components/RoutineView').then((m) => ({ default: m.RoutineView })));
const QiratView = lazy(() => import('./components/QiratView').then((m) => ({ default: m.QiratView })));
const SettingsView = lazy(() => import('./components/SettingsView').then((m) => ({ default: m.SettingsView })));
const MiniPlayer = lazy(() => import('./components/MiniPlayer').then((m) => ({ default: m.MiniPlayer })));
const OnboardingModal = lazy(() =>
  import('./components/OnboardingModal').then((m) => ({ default: m.OnboardingModal }))
);
const AuthModal = lazy(() => import('./components/AuthModal').then((m) => ({ default: m.AuthModal })));
const MosqueFinderModal = lazy(() =>
  import('./components/MosqueFinderModal').then((m) => ({ default: m.MosqueFinderModal }))
);
const MethodologyModal = lazy(() =>
  import('./components/MethodologyModal').then((m) => ({ default: m.MethodologyModal }))
);
const AdminSourcesModal = lazy(() =>
  import('./components/AdminSourcesModal').then((m) => ({ default: m.AdminSourcesModal }))
);
const AIAssistantDrawer = lazy(() =>
  import('./components/AIAssistantDrawer').then((m) => ({ default: m.AIAssistantDrawer }))
);

const ScreenSkeleton: React.FC = () => (
  <div className="mx-auto max-w-5xl space-y-4 animate-pulse py-2" aria-label="Loading screen">
    <div className="h-8 w-48 rounded-xl bg-[var(--bg-subtle)]" />
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div className="h-36 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]" />
      <div className="h-36 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]" />
    </div>
    <div className="h-44 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]" />
  </div>
);

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] p-6 text-center">
          <div className="max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-sm space-y-4">
            <h1 className="text-lg font-bold text-[var(--text-primary)]">Noorayah</h1>
            <p className="text-sm text-[var(--text-secondary)]">
              Something interrupted the view. Your saved reading place and notes remain safe on this
              device.
            </p>
            <p className="text-xs text-[var(--text-muted)]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] rounded-xl bg-[var(--accent-primary)] px-5 text-sm font-medium text-white"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const AppShell: React.FC = () => {
  const {
    activeTab,
    toasts,
    workspace,
    authModalOpen,
    mosqueModalOpen,
    methodologyModalOpen,
    adminSourcesOpen,
    audioState,
  } = useApp();
  const [gmpQuotaBanner, setGmpQuotaBanner] = useState(false);

  useEffect(() => {
    const onQuota = () => setGmpQuotaBanner(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-x-hidden">
      <ScrollExperience />
      <OfflineIndicator />

      {gmpQuotaBanner && (
        <div
          role="alert"
          className="sticky top-0 z-50 flex items-center justify-between gap-3 border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/90 dark:text-amber-100"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account. Core Quran reading and listening continue normally.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setGmpQuotaBanner(false)}
            aria-label="Dismiss Google Maps notice"
            className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg hover:bg-amber-200/50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="flex flex-1 min-w-0">
        <Navigation />

        <main className="flex-1 min-w-0 px-4 py-5 sm:px-6 lg:px-10">
          <Suspense fallback={<ScreenSkeleton />}>
            {activeTab === 'home' && <HomeView />}
            {activeTab === 'read' && <ReadView />}
            {activeTab === 'listen' && <ListenView />}
            {activeTab === 'routine' && <RoutineView />}
            {activeTab === 'qirat' && <QiratView />}
            {activeTab === 'settings' && <SettingsView />}
          </Suspense>
        </main>
      </div>

      {shouldShowMiniPlayer({
        activeTab,
        isPlaying: audioState.isPlaying,
        isLoading: audioState.isLoading,
        ayahNumber: audioState.ayahNumber,
        surahId: audioState.surahId,
        dismissed: audioState.miniPlayerDismissed,
      }) && (
        <Suspense fallback={null}>
          <MiniPlayer />
        </Suspense>
      )}
      {!workspace.onboardingCompleted && (
        <Suspense fallback={null}>
          <OnboardingModal />
        </Suspense>
      )}
      {authModalOpen && (
        <Suspense fallback={null}>
          <AuthModal />
        </Suspense>
      )}
      {mosqueModalOpen && (
        <Suspense fallback={null}>
          <MosqueFinderModal />
        </Suspense>
      )}
      {methodologyModalOpen && (
        <Suspense fallback={null}>
          <MethodologyModal />
        </Suspense>
      )}
      {adminSourcesOpen && (
        <Suspense fallback={null}>
          <AdminSourcesModal />
        </Suspense>
      )}

      {/* Non-blocking Toasts */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed top-4 right-4 z-50 flex max-w-sm flex-col gap-2"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`pointer-events-auto rounded-xl border px-4 py-2.5 text-xs font-medium shadow-lg backdrop-blur-md ${
                toast.tone === 'error'
                  ? 'border-red-300 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-100'
                  : toast.tone === 'success'
                  ? 'border-[var(--accent-primary)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
              }`}
            >
              {toast.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <AppErrorBoundary>
      <AppProvider>
        <AppShell />
      </AppProvider>
    </AppErrorBoundary>
  );
}
