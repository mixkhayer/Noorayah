import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  Flag,
  Heart,
  MessageSquare,
  Pause,
  Play,
  Share2,
  ShieldAlert,
  Star,
  UserPlus,
  UserCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { getUiStrings } from '../i18n/translations';
import { fetchVersesRange } from '../services/quranApi';
import type { QiratProfile, QiratReviewerNote, QiratVideo, Verse } from '../types/quran';
import { FALLBACK_TRANSLATIONS, stripHtmlTags } from '../utils/quranHelpers';
import {
  calculateQiratRankingScore,
  formatSecondsTimestamp,
  getAyahBoundaryStatus,
  getAverageRating,
  getBackdropStyleClasses,
  getCompletionPercentage,
  getCurrentQiratAyahIndex,
} from '../utils/qiratHelpers';

export interface AyahBoundaryState {
  isMidAyah: boolean;
  currentAyahNumber: number;
  currentTimestampSec: number;
}

interface QiratFeedSlideProps {
  video: QiratVideo;
  isActive: boolean;
  qariProfile?: QiratProfile;
  reviewerNotes: QiratReviewerNote[];
  isLiked: boolean;
  isFollowing: boolean;
  onToggleLike: () => void;
  onToggleFollow: () => void;
  onOpenRate: () => void;
  onOpenComments: () => void;
  onOpenMistakeReport: (ayahNumber: number, timestampSec: number) => void;
  onOpenQariProfile: () => void;
  onShare: () => void;
  onCompleteRecitation: () => void;
  onViewStarted: () => void;
  onAyahBoundaryUpdate: (state: AyahBoundaryState) => void;
  onActiveAyahEnded: (isFinalAyah: boolean) => void;
}

export const QiratFeedSlide: React.FC<QiratFeedSlideProps> = ({
  video,
  isActive,
  qariProfile,
  reviewerNotes,
  isLiked,
  isFollowing,
  onToggleLike,
  onToggleFollow,
  onOpenRate,
  onOpenComments,
  onOpenMistakeReport,
  onOpenQariProfile,
  onShare,
  onCompleteRecitation,
  onViewStarted,
  onAyahBoundaryUpdate,
  onActiveAyahEnded,
}) => {
  const { workspace, translations } = useApp();
  const t = getUiStrings(workspace.uiLanguage);

  const [verses, setVerses] = useState<Verse[]>([]);
  const [versesLoading, setVersesLoading] = useState<boolean>(true);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const [totalDurationSec, setTotalDurationSec] = useState<number>(video.durationSec || 45);
  const [showcaseAyahIdx, setShowcaseAyahIdx] = useState<number>(0);

  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const viewLoggedRef = useRef<boolean>(false);
  const completionLoggedRef = useRef<boolean>(false);

  const isShowcaseSequence = Boolean(video.showcaseAudioUrls && video.showcaseAudioUrls.length > 0);
  const isDataSaver = Boolean(workspace.settings.dataSaverMode);
  const resolvedShowcaseUrls = useMemo(() => {
    if (!video.showcaseAudioUrls) return undefined;
    if (!isDataSaver) return video.showcaseAudioUrls;
    return video.showcaseAudioUrls.map((u) =>
      u.replace('_128kbps', '_64kbps').replace('_192kbps', '_64kbps')
    );
  }, [video.showcaseAudioUrls, isDataSaver]);
  const totalAyahsInClip = Math.max(1, video.endAyah - video.startAyah + 1);

  const translationMeta = useMemo(
    () =>
      translations.find((tr) => tr.id === workspace.settings.translationId) ||
      FALLBACK_TRANSLATIONS.find((tr) => tr.id === workspace.settings.translationId),
    [translations, workspace.settings.translationId]
  );

  // Fetch official Quran.com v4 verses & user's selected translation
  useEffect(() => {
    let cancelled = false;
    setVersesLoading(true);
    fetchVersesRange(
      video.surahId,
      video.startAyah,
      video.endAyah,
      workspace.settings.translationId,
      workspace.uiLanguage
    )
      .then((list) => {
        if (!cancelled) setVerses(list);
      })
      .catch(() => {
        if (!cancelled) setVerses([]);
      })
      .finally(() => {
        if (!cancelled) setVersesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [video.surahId, video.startAyah, video.endAyah, workspace.settings.translationId, workspace.uiLanguage]);

  // Reset & autoplay cleanly from Ayah 1 whenever this slide becomes active
  useEffect(() => {
    const el = mediaRef.current;
    if (!el) return;

    if (isActive) {
      viewLoggedRef.current = false;
      completionLoggedRef.current = false;
      setShowcaseAyahIdx(0);
      setCurrentTimeSec(0);
      if (isShowcaseSequence && resolvedShowcaseUrls) {
        el.src = resolvedShowcaseUrls[0];
      }
      el.currentTime = 0;
      el.muted = isMuted;
      if (isDataSaver && video.mediaType === 'video') {
        setIsPlaying(false);
        return;
      }
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          setIsPlaying(false);
        });
      }
    } else {
      if (!el.paused) {
        el.pause();
      }
      el.currentTime = 0;
      setShowcaseAyahIdx(0);
      setIsPlaying(false);
    }
    // Intentionally depend on isActive and video.id so each swipe restarts cleanly from ayah 1
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, video.id]);

  // Sync mute state
  useEffect(() => {
    if (mediaRef.current) {
      mediaRef.current.muted = isMuted;
    }
  }, [isMuted]);

  const activeAyahIndex = isShowcaseSequence
    ? Math.min(totalAyahsInClip - 1, showcaseAyahIdx)
    : getCurrentQiratAyahIndex(currentTimeSec, totalDurationSec, video.startAyah, video.endAyah);

  const activeAyahNumber = video.startAyah + activeAyahIndex;
  const activeVerse = verses[activeAyahIndex] || verses[0];

  const handleTogglePlay = () => {
    const el = mediaRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
    } else {
      el.pause();
    }
  };

  const handleMediaTimeUpdate = () => {
    const el = mediaRef.current;
    if (!el) return;
    const tSec = el.currentTime || 0;
    const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : totalDurationSec;
    if (!isShowcaseSequence) {
      setTotalDurationSec(dur);
      setCurrentTimeSec(tSec);
    } else {
      const approxPerAyah = (video.durationSec || 45) / totalAyahsInClip;
      setCurrentTimeSec(showcaseAyahIdx * approxPerAyah + tSec);
    }

    if (isActive && tSec > 1 && !viewLoggedRef.current) {
      viewLoggedRef.current = true;
      onViewStarted();
    }

    if (isActive) {
      if (isShowcaseSequence) {
        const remaining = Number.isFinite(el.duration) ? Math.max(0, el.duration - tSec) : 3;
        const boundary = getAyahBoundaryStatus(
          tSec,
          dur,
          video.startAyah,
          video.endAyah,
          showcaseAyahIdx,
          remaining
        );
        onAyahBoundaryUpdate({
          isMidAyah: boundary.isMidAyah && !el.paused,
          currentAyahNumber: activeAyahNumber,
          currentTimestampSec: Math.floor(showcaseAyahIdx * 8 + tSec),
        });
      } else {
        const boundary = getAyahBoundaryStatus(tSec, dur, video.startAyah, video.endAyah);
        onAyahBoundaryUpdate({
          isMidAyah: boundary.isMidAyah && !el.paused,
          currentAyahNumber: boundary.currentAyahNumber,
          currentTimestampSec: Math.floor(tSec),
        });
      }
    }
  };

  const handleMediaEnded = () => {
    const el = mediaRef.current;
    if (isShowcaseSequence && resolvedShowcaseUrls) {
      const isLast = showcaseAyahIdx >= resolvedShowcaseUrls.length - 1;
      onActiveAyahEnded(isLast);
      if (!isLast && el) {
        const nextIdx = showcaseAyahIdx + 1;
        setShowcaseAyahIdx(nextIdx);
        el.src = resolvedShowcaseUrls[nextIdx];
        el.currentTime = 0;
        void el.play();
        return;
      }
    } else {
      onActiveAyahEnded(true);
    }

    if (!completionLoggedRef.current) {
      completionLoggedRef.current = true;
      onCompleteRecitation();
    }

    // Loop cleanly from first ayah after completion
    if (el) {
      setShowcaseAyahIdx(0);
      if (isShowcaseSequence && resolvedShowcaseUrls) {
        el.src = resolvedShowcaseUrls[0];
      }
      el.currentTime = 0;
      void el.play();
    }
  };

  const avgCorrectness = getAverageRating(video.correctnessRatingSum, video.correctnessRatingCount);
  const avgVoice = getAverageRating(video.voiceRatingSum, video.voiceRatingCount);
  const rankScore = calculateQiratRankingScore(video);
  const completionPct = getCompletionPercentage(video.viewsCount, video.completionsCount);
  const isVerifiedQari = Boolean(video.qariVerified || qariProfile?.isVerifiedQari);
  const isLightBackdrop = video.backdropTheme === 'plain_parchment';

  return (
    <article
      aria-label={`${video.surahName} ${video.startAyah} to ${video.endAyah} by ${video.qariName}`}
      className={`relative flex h-full w-full shrink-0 snap-start flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border-hairline)] shadow-lg ${getBackdropStyleClasses(
        video.backdropTheme
      )}`}
    >
      {/* Underlying Streaming-Friendly Media Element (Zero Filters) */}
      {video.mediaType === 'video' ? (
        <video
          ref={mediaRef as React.RefObject<HTMLVideoElement>}
          src={video.mediaUrl}
          preload={isDataSaver ? 'none' : 'metadata'}
          playsInline
          onClick={handleTogglePlay}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onTimeUpdate={handleMediaTimeUpdate}
          onEnded={handleMediaEnded}
          className="absolute inset-0 h-full w-full cursor-pointer object-cover"
        />
      ) : (
        <audio
          ref={mediaRef as React.RefObject<HTMLAudioElement>}
          src={isShowcaseSequence ? resolvedShowcaseUrls?.[0] : video.mediaUrl}
          preload={isDataSaver ? 'none' : 'metadata'}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onTimeUpdate={handleMediaTimeUpdate}
          onEnded={handleMediaEnded}
        />
      )}

      {/* Subtle Readability Gradient for Camera Video */}
      {video.mediaType === 'video' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/60"
        />
      )}

      {/* Top Metadata Bar */}
      <header className="relative z-10 flex items-start justify-between gap-3 p-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
            <span>
              {video.surahName} · {video.startAyah}–{video.endAyah}
            </span>
            <span className="opacity-60">·</span>
            <span className="opacity-90">
              {t.qirat.scoreLabel} {rankScore}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={onOpenQariProfile}
              className="inline-flex items-center gap-1 font-medium hover:underline"
            >
              <span>{video.qariName}</span>
              {isVerifiedQari && (
                <BadgeCheck
                  className="h-3.5 w-3.5 text-emerald-400"
                  aria-label={t.qirat.verifiedQari}
                />
              )}
            </button>
            <button
              type="button"
              onClick={onToggleFollow}
              className={`inline-flex min-h-[28px] items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                isLightBackdrop
                  ? 'border border-[#221a11]/25 bg-[#221a11]/10 hover:bg-[#221a11]/15'
                  : 'border border-white/25 bg-white/10 hover:bg-white/20'
              }`}
            >
              {isFollowing ? (
                <>
                  <UserCheck className="h-3 w-3" /> {t.qirat.followingBadge}
                </>
              ) : (
                <>
                  <UserPlus className="h-3 w-3" /> {t.qirat.follow}
                </>
              )}
            </button>
          </div>
        </div>

        {/* Playback Controls (Play/Pause + Mute) */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={isPlaying ? t.listen.pause : t.listen.resume}
            className={`flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl transition-colors ${
              isLightBackdrop ? 'bg-[#221a11]/10 hover:bg-[#221a11]/20' : 'bg-black/40 hover:bg-black/60'
            }`}
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setIsMuted((m) => !m)}
            aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
            className={`flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl transition-colors ${
              isLightBackdrop ? 'bg-[#221a11]/10 hover:bg-[#221a11]/20' : 'bg-black/40 hover:bg-black/60'
            }`}
          >
            {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Center Synced Arabic & Translation Overlay + Verified Reviewer Correction Note */}
      <div className="relative z-10 my-auto flex flex-col items-center justify-center px-4 sm:px-8 text-center">
        {/* Verified Reviewer Note Banner (if present) */}
        {reviewerNotes.length > 0 && (
          <div
            className={`mb-3 w-full max-w-lg rounded-xl border px-3.5 py-2 text-left text-xs ${
              isLightBackdrop
                ? 'border-amber-700/30 bg-amber-100/80 text-amber-950'
                : 'border-amber-400/40 bg-amber-950/75 text-amber-100'
            }`}
          >
            <div className="flex items-center gap-1.5 font-semibold">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              <span>
                {t.qirat.reviewerNoteTitle} · {reviewerNotes[0].reviewerName} (Ayah{' '}
                {reviewerNotes[0].ayahNumber} @ {formatSecondsTimestamp(reviewerNotes[0].timestampSec)})
              </span>
            </div>
            <p className="mt-0.5 leading-relaxed opacity-95">{reviewerNotes[0].note}</p>
          </div>
        )}

        {/* Active Ayah Step Indicator */}
        <div className="mb-2 text-[11px] font-semibold tracking-wide opacity-80">
          Ayah {activeAyahNumber} ({activeAyahIndex + 1} / {totalAyahsInClip})
        </div>

        {/* Official Quran.com Ayah & Translation */}
        {versesLoading ? (
          <div className="w-full max-w-lg space-y-3 animate-pulse">
            <div className="mx-auto h-8 w-3/4 rounded-lg bg-current/15" />
            <div className="mx-auto h-4 w-5/6 rounded-lg bg-current/10" />
          </div>
        ) : activeVerse ? (
          <div className="w-full max-w-xl space-y-3">
            <p
              dir="rtl"
              className={`${
                workspace.settings.scriptStyle === 'indopak'
                  ? 'font-arabic-indopak'
                  : 'font-arabic-uthmani'
              } text-2xl sm:text-3xl leading-[2.1] font-medium`}
            >
              {workspace.settings.scriptStyle === 'indopak' && activeVerse.text_indopak
                ? activeVerse.text_indopak
                : activeVerse.text_uthmani}{' '}
              <span className="text-base font-sans opacity-80">﴿{activeVerse.verse_number}﴾</span>
            </p>

            {workspace.settings.showTranslation && (() => {
              const matchedTrans =
                activeVerse.translations?.find(
                  (tr) => tr.resource_id === workspace.settings.translationId
                ) || activeVerse.translations?.[0];
              if (!matchedTrans?.text) return null;
              return (
                <div className="mx-auto max-w-lg space-y-1">
                  <p className="text-sm sm:text-base leading-relaxed opacity-95">
                    {stripHtmlTags(matchedTrans.text)}
                  </p>
                  <p className="text-[11px] opacity-70">
                    {t.read.translationPrefix}: {translationMeta?.author_name || translationMeta?.name || 'Quran.com v4'}
                  </p>
                </div>
              );
            })()}
          </div>
        ) : null}

        {/* Ayah-slice Dots for Quick Visual Orientation */}
        <div className="mt-4 flex items-center gap-1.5" aria-hidden="true">
          {Array.from({ length: totalAyahsInClip }).map((_, i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full transition-all ${
                i === activeAyahIndex ? 'w-5 bg-emerald-400' : 'w-1.5 bg-current/30'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Bottom Metrics & Interactive Action Rail */}
      <footer className="relative z-10 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between p-3.5 sm:p-4">
        {/* Clean Unboxed Rating Summary (Zero-pill discipline) */}
        <div className="text-[11px] sm:text-xs opacity-90 space-y-0.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium">
            <span>
              {t.qirat.correctnessRating}: {avgCorrectness > 0 ? `${avgCorrectness}/5` : '—'} (40%)
            </span>
            <span className="opacity-50">·</span>
            <span>
              {t.qirat.voiceRating}: {avgVoice > 0 ? `${avgVoice}/5` : '—'} (25%)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] opacity-75">
            <span>{video.viewsCount} views</span>
            <span>·</span>
            <span>{completionPct}% completed</span>
            <span>·</span>
            <span>{formatSecondsTimestamp(currentTimeSec)}</span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenRate}
            aria-label={`${t.qirat.rateRecitation} ${video.surahName}`}
            className={`inline-flex min-h-[38px] items-center gap-1 rounded-xl px-2.5 sm:px-3 text-xs font-semibold transition-colors ${
              isLightBackdrop ? 'bg-[#221a11]/10 hover:bg-[#221a11]/20' : 'bg-white/15 hover:bg-white/25'
            }`}
          >
            <Star className="h-3.5 w-3.5 text-amber-400" />
            <span>Rate</span>
          </button>

          <button
            type="button"
            onClick={onToggleLike}
            aria-label={`Like recitation (${video.likesCount})`}
            className={`inline-flex min-h-[38px] items-center gap-1 rounded-xl px-2.5 sm:px-3 text-xs font-semibold transition-colors ${
              isLiked
                ? 'bg-rose-500/25 text-rose-300'
                : isLightBackdrop
                ? 'bg-[#221a11]/10 hover:bg-[#221a11]/20'
                : 'bg-white/15 hover:bg-white/25'
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${isLiked ? 'fill-current' : ''}`} />
            <span>{video.likesCount}</span>
          </button>

          <button
            type="button"
            onClick={onOpenComments}
            aria-label={`${t.qirat.comments} for ${video.surahName}`}
            className={`inline-flex min-h-[38px] items-center gap-1 rounded-xl px-2.5 sm:px-3 text-xs font-semibold transition-colors ${
              isLightBackdrop ? 'bg-[#221a11]/10 hover:bg-[#221a11]/20' : 'bg-white/15 hover:bg-white/25'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span className="hidden xs:inline sm:inline">{t.qirat.comments}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenMistakeReport(activeAyahNumber, Math.floor(currentTimeSec))}
            aria-label={`${t.qirat.reportMistake} on Ayah ${activeAyahNumber}`}
            className={`inline-flex min-h-[38px] items-center gap-1 rounded-xl px-2.5 sm:px-3 text-xs font-semibold transition-colors ${
              isLightBackdrop ? 'bg-[#221a11]/10 hover:bg-[#221a11]/20' : 'bg-white/15 hover:bg-white/25'
            }`}
          >
            <Flag className="h-3.5 w-3.5 text-amber-400" />
            <span>Mistake</span>
          </button>

          <button
            type="button"
            onClick={onShare}
            aria-label={`Share ${video.surahName} (${video.sharesCount})`}
            className={`inline-flex min-h-[38px] items-center gap-1 rounded-xl px-2.5 sm:px-3 text-xs font-semibold transition-colors ${
              isLightBackdrop ? 'bg-[#221a11]/10 hover:bg-[#221a11]/20' : 'bg-white/15 hover:bg-white/25'
            }`}
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>{video.sharesCount}</span>
          </button>
        </div>
      </footer>
    </article>
  );
};
