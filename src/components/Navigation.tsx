import React from 'react';
import { BookOpen, CalendarCheck2, Headphones, Home, Mic2, Settings } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { getUiStrings } from '../i18n/translations';
import type { NavTab } from '../types/quran';
import { maskContactLabel } from '../utils/quranHelpers';
import { PWAInstallButton } from './PWAInstallButton';

export const Navigation: React.FC = () => {
  const { workspace, activeTab, setActiveTab, user, setAuthModalOpen } = useApp();
  const t = getUiStrings(workspace.uiLanguage);

  const navItems: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: t.nav.home, icon: Home },
    { id: 'read', label: t.nav.read, icon: BookOpen },
    { id: 'listen', label: t.nav.listen, icon: Headphones },
    { id: 'routine', label: t.nav.routine, icon: CalendarCheck2 },
    { id: 'qirat', label: t.nav.qirat, icon: Mic2 },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ];

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        aria-label="Primary Navigation"
        className="hidden md:sticky md:top-0 md:flex md:h-screen md:w-64 md:flex-col md:justify-between border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-6 shrink-0"
      >
        <div>
          <div className="px-3 pb-6 border-b border-[var(--border-hairline)] flex items-center gap-3">
            <img
              src="/assets/aistudio/Noorayah__Golden_Quran_App_Icon_f4f27dc5.png"
              alt="Noorayah"
              className="h-11 w-11 shrink-0 object-contain bg-transparent select-none"
            />
            <div className="min-w-0">
              <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
                {t.appName}
              </h1>
              <p className="mt-0.5 text-xs text-[var(--text-muted)] truncate">{t.tagline}</p>
            </div>
          </div>

          <nav className="mt-5 flex flex-col gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col gap-3 pt-4 border-t border-[var(--border-hairline)]">
          <PWAInstallButton label={t.settings.installApp} />
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] px-3.5 py-2 text-left text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors truncate"
          >
            {user
              ? maskContactLabel(user.email || user.phoneNumber) || 'Account connected'
              : t.home.signInNow}
          </button>
          <p className="px-1 text-[11px] text-[var(--text-muted)]">{t.freeBadge}</p>
        </div>
      </aside>

      {/* Mobile Bottom Tab Bar (compact height <= 64px to respect <=15% sticky cap) */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-6 items-center border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-md md:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              aria-label={item.label}
              className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[10px] font-medium transition-colors ${
                isActive
                  ? 'text-[var(--accent-text)] font-semibold'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="truncate max-w-full">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
