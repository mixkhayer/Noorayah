import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, SkipForward, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { getUiStrings } from '../i18n/translations';
import {
  AUDIO_SPEED_OPTIONS,
  normalizeAudioSpeed,
  shouldShowMiniPlayer,
} from '../utils/quranHelpers';

export const MiniPlayer: React.FC = () => {
  const {
    workspace,
    audioState,
    activeTab,
    setActiveTab,
    togglePlayPause,
    playNextAyah,
    closeAudioPlayer,
    updateSettings,
  } = useApp();

  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const visible = shouldShowMiniPlayer({
    activeTab,
    isPlaying: audioState.isPlaying,
    isLoading: audioState.isLoading,
    ayahNumber: audioState.ayahNumber,
    surahId: audioState.surahId,
    dismissed: audioState.miniPlayerDismissed,
  });

  useEffect(() => {
    if (!visible) {
      setSpeedMenuOpen(false);
    }
  }, [visible]);

  useEffect(() => {
    if (!speedMenuOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setSpeedMenuOpen(false);
      }
    };
    const onPointerDown = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setSpeedMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [speedMenuOpen]);

  if (!visible) {
    return null;
  }

  const t = getUiStrings(workspace.uiLanguage);
  const currentSpeed = normalizeAudioSpeed(workspace.settings.audioSpeed);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label={t.listen.miniPlayerLabel}
      className="fixed bottom-[60px] left-2 right-2 z-30 md:bottom-4 md:left-auto md:right-6 md:w-[400px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 px-2.5 py-1.5 shadow-lg backdrop-blur-md"
    >
      {speedMenuOpen && (
        <div
          role="group"
          aria-label={t.listen.playbackSpeedLabel}
          className="absolute bottom-full right-0 mb-2 flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1.5 shadow-lg"
        >
          {AUDIO_SPEED_OPTIONS.map((spd) => {
            const isSelected = currentSpeed === spd;
            return (
              <button
                key={spd}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  updateSettings({ audioSpeed: spd });
                  setSpeedMenuOpen(false);
                }}
                className={`min-h-[40px] min-w-[50px] rounded-lg px-2.5 text-xs font-semibold tabular-nums transition-colors ${
                  isSelected
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                {spd}x
              </button>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={() => setActiveTab('listen')}
          className="min-w-0 min-h-[44px] flex-1 text-left px-1 rounded-lg hover:bg-[var(--bg-subtle)]/60 transition-colors flex items-center justify-between gap-2"
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
              {audioState.surahName} · Ayah {audioState.ayahNumber}
            </p>
            <p className="text-[11px] text-[var(--text-muted)] truncate tabular-nums">
              {audioState.isLoading
                ? t.listen.loadingAudio
                : audioState.playingTranslationPhase
                ? t.listen.playingMeaningPhase
                : audioState.isPlaying
                ? t.listen.statusPlaying
                : t.listen.statusPaused}{' '}
              · {currentSpeed}x
            </p>
          </div>
          <div className="flex items-center gap-0.5 h-4 px-1 shrink-0" aria-hidden="true">
            {[35, 75, 50, 90, 60].map((h, i) => (
              <span
                key={i}
                className={`w-0.5 rounded-full bg-[var(--accent-primary)] transition-all ${
                  audioState.isPlaying ? 'animate-pulse' : 'opacity-30'
                }`}
                style={{
                  height: audioState.isPlaying ? `${Math.max(25, Math.random() * 75 + 25)}%` : '30%',
                  animationDuration: `${0.3 + i * 0.12}s`,
                }}
              />
            ))}
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setSpeedMenuOpen((prev) => !prev)}
            aria-label={`${t.listen.playbackSpeedLabel}: ${currentSpeed}x`}
            aria-expanded={speedMenuOpen}
            className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border px-1.5 text-xs font-semibold tabular-nums transition-colors ${
              speedMenuOpen
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            {currentSpeed}x
          </button>
          <button
            type="button"
            onClick={togglePlayPause}
            aria-label={audioState.isPlaying ? t.listen.pauseAudio : t.listen.resumeAudio}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-primary-hover)]"
          >
            {audioState.isPlaying ? (
              <Pause className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={playNextAyah}
            aria-label={t.listen.nextAyah}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <SkipForward className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={closeAudioPlayer}
            aria-label={t.listen.closePlayer}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};

