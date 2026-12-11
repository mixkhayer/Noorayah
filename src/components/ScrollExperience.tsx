import React, { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { shouldShowMiniPlayer } from '../utils/quranHelpers';

export const ScrollExperience: React.FC = () => {
  const { activeTab, audioState, workspace } = useApp();
  const [progressPct, setProgressPct] = useState(0);
  const [showBackToTop, setShowBackToTop] = useState(false);

  const miniPlayerVisible = shouldShowMiniPlayer({
    activeTab,
    isPlaying: audioState.isPlaying,
    isLoading: audioState.isLoading,
    ayahNumber: audioState.ayahNumber,
    surahId: audioState.surahId,
    dismissed: audioState.miniPlayerDismissed,
  });

  useEffect(() => {
    let rafId = 0;

    const updateScrollState = () => {
      rafId = 0;
      const scrollY = window.scrollY || document.documentElement.scrollTop || 0;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const pct = docHeight > 24 ? Math.min(100, Math.max(0, (scrollY / docHeight) * 100)) : 0;
      setProgressPct(pct);
      setShowBackToTop(scrollY > 420);
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateScrollState);
      }
    };

    updateScrollState();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [activeTab]);

  const handleScrollTop = () => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({
      top: 0,
      behavior: prefersReduced ? 'auto' : 'smooth',
    });
  };

  const label = workspace.uiLanguage === 'bn' ? 'উপরে যান' : 'Scroll to top';

  return (
    <>
      {/* Sleek 2.5px Top Reading Progress Bar instead of browser right scrollbar */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-0 right-0 z-50 h-[2.5px] bg-transparent"
      >
        <div
          className="h-full bg-[var(--accent-primary)] transition-[width,opacity] duration-150 ease-out"
          style={{
            width: `${progressPct.toFixed(1)}%`,
            opacity: progressPct > 0.5 ? 1 : 0,
          }}
        />
      </div>

      {/* Floating Scroll-to-Top button positioned cleanly clear of MiniPlayer and Mobile Nav */}
      {showBackToTop && (
        <button
          type="button"
          onClick={handleScrollTop}
          aria-label={label}
          title={label}
          className={`fixed right-3 z-30 flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 text-[var(--accent-text)] shadow-md backdrop-blur-md transition-all hover:bg-[var(--accent-soft)] ${
            miniPlayerVisible
              ? 'bottom-[132px] md:bottom-24 md:right-6'
              : 'bottom-[70px] md:bottom-6 md:right-6'
          }`}
        >
          <ArrowUp className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </>
  );
};
