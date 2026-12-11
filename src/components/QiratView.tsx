import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  Flag,
  Loader2,
  Plus,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { getUiStrings } from '../i18n/translations';
import {
  blockQariUser,
  checkUserLikedVideo,
  fetchAdminQiratProfiles,
  fetchBlockedUserIds,
  fetchProfilesForUids,
  fetchQiratFeedVideos,
  fetchReviewerNotes,
  fetchUserFollowIds,
  fetchVideoComments,
  flagQiratComment,
  moderateQiratComment,
  postQiratComment,
  recordQiratMetric,
  submitMistakeReport,
  submitQiratRating,
  toggleFollowQari,
  toggleQiratLike,
  unblockQariUser,
} from '../services/qiratService';
import type {
  QiratComment,
  QiratProfile,
  QiratReviewerNote,
  QiratVideo,
} from '../types/quran';
import {
  calculateQiratRankingScore,
  formatSecondsTimestamp,
  QIRAT_SHOWCASE_CLIPS,
} from '../utils/qiratHelpers';
import { QiratFeedSlide, type AyahBoundaryState } from './QiratFeedSlide';

const QiratModerationModal = lazy(() =>
  import('./QiratModerationModal').then((m) => ({ default: m.QiratModerationModal }))
);
const QiratProfileModal = lazy(() =>
  import('./QiratProfileModal').then((m) => ({ default: m.QiratProfileModal }))
);
const QiratUploadModal = lazy(() =>
  import('./QiratUploadModal').then((m) => ({ default: m.QiratUploadModal }))
);

type FeedFilter = 'top' | 'following' | 'recent';

export const QiratView: React.FC = () => {
  const {
    workspace,
    user,
    isVerified,
    isAdmin,
    setAuthModalOpen,
    pauseSurahAudio,
    pushToast,
  } = useApp();
  const t = getUiStrings(workspace.uiLanguage);

  // Ensure Listen Mode audio pauses smoothly when entering Qirat
  useEffect(() => {
    pauseSurahAudio();
  }, [pauseSurahAudio]);

  const [feedFilter, setFeedFilter] = useState<FeedFilter>('top');
  const [communityVideos, setCommunityVideos] = useState<QiratVideo[]>([]);
  const [showcaseClips, setShowcaseClips] = useState<QiratVideo[]>(QIRAT_SHOWCASE_CLIPS);
  const [profiles, setProfiles] = useState<Record<string, QiratProfile>>({});
  const [reviewerNotesByVideo, setReviewerNotesByVideo] = useState<Record<string, QiratReviewerNote[]>>({});
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [followedQariIds, setFollowedQariIds] = useState<Set<string>>(new Set());
  const [blockedUserIds, setBlockedUserIds] = useState<Set<string>>(new Set());
  const [loadingFeed, setLoadingFeed] = useState<boolean>(true);

  // Slide navigation & Ayah-boundary swipe protection
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [boundaryState, setBoundaryState] = useState<AyahBoundaryState>({
    isMidAyah: false,
    currentAyahNumber: 1,
    currentTimestampSec: 0,
  });
  const [pendingNavDir, setPendingNavDir] = useState<1 | -1 | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Modals
  const [uploadOpen, setUploadOpen] = useState<boolean>(false);
  const [moderationOpen, setModerationOpen] = useState<boolean>(false);
  const [profileModalTarget, setProfileModalTarget] = useState<{
    uid: string;
    name: string;
  } | null>(null);

  // Rating Modal
  const [rateVideo, setRateVideo] = useState<QiratVideo | null>(null);
  const [draftVoice, setDraftVoice] = useState<number>(5);
  const [draftCorrectness, setDraftCorrectness] = useState<number>(5);
  const [submittingRating, setSubmittingRating] = useState<boolean>(false);

  // Mistake Report Modal
  const [mistakeModal, setMistakeModal] = useState<{
    video: QiratVideo;
    ayahNumber: number;
    timestampSec: number;
  } | null>(null);
  const [mistakeDesc, setMistakeDesc] = useState<string>('');
  const [submittingMistake, setSubmittingMistake] = useState<boolean>(false);

  // Comments Drawer
  const [commentsVideo, setCommentsVideo] = useState<QiratVideo | null>(null);
  const [commentsList, setCommentsList] = useState<QiratComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState<boolean>(false);
  const [newCommentText, setNewCommentText] = useState<string>('');
  const [postingComment, setPostingComment] = useState<boolean>(false);

  const currentUserProfile = user ? profiles[user.uid] : undefined;
  const isReviewer = Boolean(isAdmin || currentUserProfile?.isVerifiedReviewer);

  // Initial load of Qirat videos & targeted Qari profiles (avoids unauthenticated list scan)
  useEffect(() => {
    let cancelled = false;
    setLoadingFeed(true);
    fetchQiratFeedVideos(true)
      .then(async (vids) => {
        if (cancelled) return;
        setCommunityVideos(vids);
        const ownerIds = vids.map((v) => v.ownerId);
        if (user?.uid) ownerIds.push(user.uid);
        const profs = isAdmin
          ? await fetchAdminQiratProfiles()
          : await fetchProfilesForUids(ownerIds);
        if (!cancelled) setProfiles(profs);
      })
      .catch(() => {
        // Fallback smoothly to showcase archive recitations if Firestore read is blocked/offline
      })
      .finally(() => {
        if (!cancelled) setLoadingFeed(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.uid, isAdmin]);

  // Load user-specific follows & blocks
  useEffect(() => {
    if (!user || !isVerified) {
      setFollowedQariIds(new Set());
      setBlockedUserIds(new Set());
      return;
    }
    let cancelled = false;
    Promise.all([fetchUserFollowIds(user.uid), fetchBlockedUserIds(user.uid)])
      .then(([follows, blocks]) => {
        if (cancelled) return;
        setFollowedQariIds(new Set(follows));
        setBlockedUserIds(new Set(blocks));
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      cancelled = true;
    };
  }, [user, isVerified]);

  const allVideos = useMemo(
    () => [...communityVideos, ...showcaseClips],
    [communityVideos, showcaseClips]
  );

  const visibleFeed = useMemo(() => {
    const unblocked = allVideos.filter(
      (v) => v.status !== 'removed' && !blockedUserIds.has(v.ownerId)
    );
    const filtered =
      feedFilter === 'following'
        ? unblocked.filter((v) => followedQariIds.has(v.ownerId))
        : unblocked;

    if (feedFilter === 'recent') {
      return [...filtered].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    }
    return [...filtered].sort(
      (a, b) => calculateQiratRankingScore(b) - calculateQiratRankingScore(a)
    );
  }, [allVideos, blockedUserIds, feedFilter, followedQariIds]);

  const clampedIndex = Math.min(activeIndex, Math.max(0, visibleFeed.length - 1));
  const activeVideo = visibleFeed[clampedIndex] || null;

  // Clear likedIds when user signs out or becomes unverified
  useEffect(() => {
    if (!user || !isVerified) {
      setLikedIds(new Set());
    }
  }, [user, isVerified]);

  // Fetch Verified Reviewer notes & user like state for the active video
  useEffect(() => {
    if (!activeVideo || activeVideo.isShowcase) return;
    let cancelled = false;
    fetchReviewerNotes(activeVideo.id)
      .then((notes) => {
        if (!cancelled) {
          setReviewerNotesByVideo((prev) => ({ ...prev, [activeVideo.id]: notes }));
        }
      })
      .catch(() => {});

    if (user && isVerified) {
      checkUserLikedVideo(activeVideo.id, user.uid)
        .then((liked) => {
          if (!cancelled) {
            setLikedIds((prev) => {
              const next = new Set(prev);
              if (liked) next.add(activeVideo.id);
              else next.delete(activeVideo.id);
              return next;
            });
          }
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [activeVideo, user, isVerified]);

  const scrollToSlideIndex = useCallback(
    (nextIdx: number) => {
      const bounded = Math.max(0, Math.min(visibleFeed.length - 1, nextIdx));
      setActiveIndex(bounded);
      setPendingNavDir(null);
      const container = containerRef.current;
      if (container) {
        container.scrollTo({
          top: bounded * container.clientHeight,
          behavior: 'smooth',
        });
      }
    },
    [visibleFeed.length]
  );

  // Enforce "never cut a recitation mid-ayah when swiping"
  const requestNavigateSlide = useCallback(
    (direction: 1 | -1) => {
      const targetIdx = clampedIndex + direction;
      if (targetIdx < 0 || targetIdx >= visibleFeed.length) return;

      // If user explicitly confirms skip while already waiting, switch immediately
      if (pendingNavDir === direction) {
        scrollToSlideIndex(targetIdx);
        return;
      }

      if (boundaryState.isMidAyah) {
        setPendingNavDir(direction);
        return;
      }

      scrollToSlideIndex(targetIdx);
    },
    [clampedIndex, visibleFeed.length, pendingNavDir, boundaryState.isMidAyah, scrollToSlideIndex]
  );

  const handleActiveAyahEnded = useCallback(
    (isFinalAyah: boolean) => {
      if (pendingNavDir !== null) {
        const nextIdx = clampedIndex + pendingNavDir;
        if (nextIdx >= 0 && nextIdx < visibleFeed.length) {
          scrollToSlideIndex(nextIdx);
          return;
        }
        setPendingNavDir(null);
      }
      void isFinalAyah;
    },
    [pendingNavDir, clampedIndex, visibleFeed.length, scrollToSlideIndex]
  );

  // Sync manual touch/wheel scroll with snap guard
  const scrollSyncTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (scrollSyncTimerRef.current) {
        window.clearTimeout(scrollSyncTimerRef.current);
      }
    };
  }, []);

  const resetFeedPosition = useCallback(() => {
    setActiveIndex(0);
    setPendingNavDir(null);
    setBoundaryState({
      isMidAyah: false,
      currentAyahNumber: 1,
      currentTimestampSec: 0,
    });
    if (containerRef.current) {
      containerRef.current.scrollTo({ top: 0 });
    }
  }, []);

  const handleFeedScroll = () => {
    const container = containerRef.current;
    if (!container || container.clientHeight <= 0) return;
    if (scrollSyncTimerRef.current) window.clearTimeout(scrollSyncTimerRef.current);
    scrollSyncTimerRef.current = window.setTimeout(() => {
      const idx = Math.round(container.scrollTop / container.clientHeight);
      if (idx !== clampedIndex && idx >= 0 && idx < visibleFeed.length) {
        if (boundaryState.isMidAyah && pendingNavDir === null) {
          // Snap back gently & wait for current ayah to finish
          container.scrollTo({ top: clampedIndex * container.clientHeight, behavior: 'smooth' });
          setPendingNavDir(idx > clampedIndex ? 1 : -1);
        } else {
          setActiveIndex(idx);
          setPendingNavDir(null);
        }
      }
    }, 90);
  };

  // Keyboard Up / Down arrow navigation inside feed
  const handleFeedKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      requestNavigateSlide(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      requestNavigateSlide(-1);
    }
  };

  const patchVideoState = useCallback((videoId: string, updater: (v: QiratVideo) => QiratVideo) => {
    setCommunityVideos((prev) => prev.map((v) => (v.id === videoId ? updater(v) : v)));
    setShowcaseClips((prev) => prev.map((v) => (v.id === videoId ? updater(v) : v)));
  }, []);

  const handleToggleLike = async (video: QiratVideo) => {
    if (video.isShowcase) {
      const nextLiked = !likedIds.has(video.id);
      setLikedIds((prev) => {
        const s = new Set(prev);
        if (nextLiked) s.add(video.id);
        else s.delete(video.id);
        return s;
      });
      patchVideoState(video.id, (v) => ({
        ...v,
        likesCount: Math.max(0, v.likesCount + (nextLiked ? 1 : -1)),
      }));
      return;
    }

    if (!user || !isVerified) {
      setAuthModalOpen(true);
      return;
    }
    try {
      const res = await toggleQiratLike(video.id, user.uid);
      setLikedIds((prev) => {
        const s = new Set(prev);
        if (res.liked) s.add(video.id);
        else s.delete(video.id);
        return s;
      });
      patchVideoState(video.id, (v) => ({ ...v, likesCount: res.likesCount }));
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to update like', 'error');
    }
  };

  const handleToggleFollow = async (qariId: string) => {
    if (qariId.startsWith('showcase_')) {
      setFollowedQariIds((prev) => {
        const s = new Set(prev);
        if (s.has(qariId)) s.delete(qariId);
        else s.add(qariId);
        return s;
      });
      return;
    }
    if (!user || !isVerified) {
      setAuthModalOpen(true);
      return;
    }
    try {
      const followed = await toggleFollowQari(user.uid, qariId);
      setFollowedQariIds((prev) => {
        const s = new Set(prev);
        if (followed) s.add(qariId);
        else s.delete(qariId);
        return s;
      });
      setProfiles((prev) => {
        const existing = prev[qariId];
        if (!existing) return prev;
        return {
          ...prev,
          [qariId]: {
            ...existing,
            followersCount: Math.max(0, existing.followersCount + (followed ? 1 : -1)),
          },
        };
      });
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to update follow', 'error');
    }
  };

  const handleShare = async (video: QiratVideo) => {
    const shareText = `${video.surahName} (${video.startAyah}–${video.endAyah}) recited by ${video.qariName} on Noorayah`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Noorayah Qirat', text: shareText, url: window.location.href });
      } else {
        await navigator.clipboard.writeText(`${shareText} — ${window.location.href}`);
      }
      pushToast(t.qirat.shareCopied, 'success');
      patchVideoState(video.id, (v) => ({ ...v, sharesCount: v.sharesCount + 1 }));
      if (!video.isShowcase && user && isVerified) {
        void recordQiratMetric(video.id, video.ownerId, 'share');
      }
    } catch {
      // User dismissed OS share dialog
    }
  };

  const handleSubmitRating = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rateVideo) return;
    if (rateVideo.isShowcase) {
      patchVideoState(rateVideo.id, (v) => ({
        ...v,
        voiceRatingSum: v.voiceRatingSum + draftVoice,
        voiceRatingCount: v.voiceRatingCount + 1,
        correctnessRatingSum: v.correctnessRatingSum + draftCorrectness,
        correctnessRatingCount: v.correctnessRatingCount + 1,
      }));
      pushToast('Thank you for rating Voice & Correctness.', 'success');
      setRateVideo(null);
      return;
    }

    if (!user || !isVerified) {
      setAuthModalOpen(true);
      return;
    }
    setSubmittingRating(true);
    try {
      const updated = await submitQiratRating(
        rateVideo.id,
        user.uid,
        draftVoice,
        draftCorrectness
      );
      patchVideoState(rateVideo.id, (v) => ({ ...v, ...updated }));
      pushToast('Rating saved and ranking updated.', 'success');
      setRateVideo(null);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Rating failed', 'error');
    } finally {
      setSubmittingRating(false);
    }
  };

  const handleSubmitMistake = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mistakeModal) return;
    if (mistakeDesc.trim().length < 5) {
      pushToast('Please describe the mistake (min 5 characters).', 'error');
      return;
    }

    if (mistakeModal.video.isShowcase) {
      patchVideoState(mistakeModal.video.id, (v) => ({
        ...v,
        mistakesCount: v.mistakesCount + 1,
      }));
      pushToast(
        `Mistake report logged for Ayah ${mistakeModal.ayahNumber} @ ${formatSecondsTimestamp(
          mistakeModal.timestampSec
        )}.`,
        'success'
      );
      setMistakeModal(null);
      setMistakeDesc('');
      return;
    }

    if (!user || !isVerified) {
      setAuthModalOpen(true);
      return;
    }

    setSubmittingMistake(true);
    try {
      await submitMistakeReport(
        mistakeModal.video.id,
        user.uid,
        mistakeModal.ayahNumber,
        mistakeModal.timestampSec,
        mistakeDesc
      );
      patchVideoState(mistakeModal.video.id, (v) => ({
        ...v,
        mistakesCount: v.mistakesCount + 1,
      }));
      pushToast('Mistake report submitted for Verified Reviewer inspection.', 'success');
      setMistakeModal(null);
      setMistakeDesc('');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to submit mistake report', 'error');
    } finally {
      setSubmittingMistake(false);
    }
  };

  const openCommentsDrawer = async (video: QiratVideo) => {
    setCommentsVideo(video);
    if (video.isShowcase) {
      setCommentsList([]);
      return;
    }
    setCommentsLoading(true);
    try {
      const list = await fetchVideoComments(video.id);
      setCommentsList(list);
    } catch {
      setCommentsList([]);
    } finally {
      setCommentsLoading(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentsVideo || !newCommentText.trim()) return;
    if (commentsVideo.isShowcase) {
      setCommentsList((prev) => [
        {
          id: `local_${Date.now()}`,
          ownerId: user?.uid || 'guest',
          videoId: commentsVideo.id,
          authorName: user?.displayName || 'Listener',
          text: newCommentText.trim(),
          status: 'active',
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      setNewCommentText('');
      return;
    }

    if (!user || !isVerified) {
      setAuthModalOpen(true);
      return;
    }
    setPostingComment(true);
    try {
      const created = await postQiratComment(
        commentsVideo.id,
        user.uid,
        user.displayName || 'Listener',
        newCommentText
      );
      setCommentsList((prev) => [created, ...prev]);
      setNewCommentText('');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Comment failed', 'error');
    } finally {
      setPostingComment(false);
    }
  };

  const handleFlagComment = async (comment: QiratComment) => {
    if (!commentsVideo || commentsVideo.isShowcase) return;
    if (!user || !isVerified) {
      setAuthModalOpen(true);
      return;
    }
    try {
      await flagQiratComment(commentsVideo.id, comment.id);
      setCommentsList((prev) =>
        prev.map((c) => (c.id === comment.id ? { ...c, status: 'flagged' } : c))
      );
      pushToast('Comment flagged for moderation review.', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to flag comment', 'error');
    }
  };

  const handleBlockUser = async (targetUid: string) => {
    if (!user || !isVerified) {
      setAuthModalOpen(true);
      return;
    }
    if (targetUid === user.uid || targetUid.startsWith('showcase_')) return;
    try {
      if (blockedUserIds.has(targetUid)) {
        await unblockQariUser(user.uid, targetUid);
        setBlockedUserIds((prev) => {
          const s = new Set(prev);
          s.delete(targetUid);
          return s;
        });
        pushToast('User unblocked.', 'info');
      } else {
        await blockQariUser(user.uid, targetUid);
        setBlockedUserIds((prev) => new Set(prev).add(targetUid));
        setProfileModalTarget(null);
        resetFeedPosition();
        pushToast('User blocked. Their clips and comments are hidden from your feed.', 'info');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to update block state', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-5xl pb-20 md:pb-6 space-y-4">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--text-primary)]">{t.qirat.title}</h2>
          <p className="text-xs text-[var(--text-muted)]">{t.qirat.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!user || !isVerified) {
                setAuthModalOpen(true);
                return;
              }
              setProfileModalTarget({
                uid: user.uid,
                name: user.displayName || 'My Qari Profile',
              });
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <BarChart3 className="h-3.5 w-3.5 text-[var(--accent-text)]" />
            <span>{t.qirat.myAnalyticsBtn}</span>
          </button>

          {(isAdmin || isReviewer) && (
            <button
              type="button"
              onClick={() => setModerationOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-amber-500" />
              <span>{t.qirat.moderationBtn}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-primary-hover)]"
          >
            <Plus className="h-4 w-4" />
            <span>{t.qirat.uploadBtn}</span>
          </button>
        </div>
      </div>

      {/* Feed Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Qirat Feed Filter" className="flex items-center gap-1.5">
          {(
            [
              { id: 'top', label: t.qirat.topRanked },
              { id: 'following', label: t.qirat.following },
              { id: 'recent', label: t.qirat.recent },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={feedFilter === tab.id}
              onClick={() => {
                setFeedFilter(tab.id);
                resetFeedPosition();
              }}
              className={`min-h-[38px] rounded-xl px-3.5 text-xs font-semibold transition-colors ${
                feedFilter === tab.id
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <p className="text-[11px] text-[var(--text-muted)]">
          Ranking: Correctness 40% · Voice 25% · Completion 20% · Likes/Shares 15%
        </p>
      </div>

      {/* Swipe-Guard Banner when waiting for active ayah to finish */}
      {pendingNavDir !== null && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] px-4 py-2 text-xs font-medium text-[var(--accent-text)]"
        >
          <span>
            {t.qirat.swipeGuardMsg} (Ayah {boundaryState.currentAyahNumber})
          </span>
          <button
            type="button"
            onClick={() => scrollToSlideIndex(clampedIndex + pendingNavDir)}
            className="shrink-0 rounded-lg bg-[var(--accent-primary)] px-3 py-1 text-[11px] font-semibold text-white"
          >
            {t.qirat.switchNowBtn}
          </button>
        </div>
      )}

      {/* Vertical Short-Video Feed Viewport */}
      {loadingFeed && visibleFeed.length === 0 ? (
        <div className="h-[520px] w-full animate-pulse rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-[var(--accent-text)]" />
        </div>
      ) : visibleFeed.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-10 text-center space-y-3">
          <p className="text-sm text-[var(--text-secondary)]">
            {feedFilter === 'following' ? t.qirat.emptyFollowing : 'No recitations found.'}
          </p>
          {feedFilter === 'following' && (
            <button
              type="button"
              onClick={() => {
                setFeedFilter('top');
                resetFeedPosition();
              }}
              className="min-h-[40px] rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-white"
            >
              {t.qirat.topRanked}
            </button>
          )}
        </div>
      ) : (
        <div className="relative flex items-center gap-3">
          <div
            ref={containerRef}
            tabIndex={0}
            onScroll={handleFeedScroll}
            onKeyDown={handleFeedKeyDown}
            aria-label="Qirat vertical recitation feed"
            className="h-[calc(100dvh-20.5rem)] min-h-[390px] sm:h-[calc(100dvh-11.5rem)] sm:min-h-[460px] max-h-[700px] w-full snap-y snap-mandatory overflow-y-auto scroll-smooth rounded-2xl focus:outline-none"
          >
            {visibleFeed.map((video, idx) => (
              <QiratFeedSlide
                key={video.id}
                video={video}
                isActive={idx === clampedIndex}
                qariProfile={profiles[video.ownerId]}
                reviewerNotes={reviewerNotesByVideo[video.id] || []}
                isLiked={likedIds.has(video.id)}
                isFollowing={followedQariIds.has(video.ownerId)}
                onToggleLike={() => void handleToggleLike(video)}
                onToggleFollow={() => void handleToggleFollow(video.ownerId)}
                onOpenRate={() => {
                  setDraftVoice(5);
                  setDraftCorrectness(5);
                  setRateVideo(video);
                }}
                onOpenComments={() => void openCommentsDrawer(video)}
                onOpenMistakeReport={(ayahNum, ts) => {
                  setMistakeDesc('');
                  setMistakeModal({ video, ayahNumber: ayahNum, timestampSec: ts });
                }}
                onOpenQariProfile={() =>
                  setProfileModalTarget({ uid: video.ownerId, name: video.qariName })
                }
                onShare={() => void handleShare(video)}
                onCompleteRecitation={() => {
                  patchVideoState(video.id, (v) => ({
                    ...v,
                    completionsCount: v.completionsCount + 1,
                  }));
                  if (!video.isShowcase && user && isVerified) {
                    void recordQiratMetric(video.id, video.ownerId, 'completion');
                  }
                }}
                onViewStarted={() => {
                  patchVideoState(video.id, (v) => ({ ...v, viewsCount: v.viewsCount + 1 }));
                  if (!video.isShowcase && user && isVerified) {
                    void recordQiratMetric(video.id, video.ownerId, 'view');
                  }
                }}
                onAyahBoundaryUpdate={(st) => {
                  if (idx === clampedIndex) setBoundaryState(st);
                }}
                onActiveAyahEnded={(isFinalAyah) => {
                  if (idx === clampedIndex) handleActiveAyahEnded(isFinalAyah);
                }}
              />
            ))}
          </div>

          {/* Explicit Up / Down Reel Controls */}
          <div className="hidden sm:flex flex-col gap-2 shrink-0">
            <button
              type="button"
              disabled={clampedIndex <= 0}
              onClick={() => requestNavigateSlide(-1)}
              aria-label={t.qirat.prevClip}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40"
            >
              <ChevronUp className="h-5 w-5" />
            </button>
            <span className="text-center text-[11px] font-semibold text-[var(--text-muted)]">
              {clampedIndex + 1}/{visibleFeed.length}
            </span>
            <button
              type="button"
              disabled={clampedIndex >= visibleFeed.length - 1}
              onClick={() => requestNavigateSlide(1)}
              aria-label={t.qirat.nextClip}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40"
            >
              <ChevronDown className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {/* Mobile Prev / Next Quick Bar */}
      {visibleFeed.length > 1 && (
        <div className="flex sm:hidden items-center justify-between gap-2">
          <button
            type="button"
            disabled={clampedIndex <= 0}
            onClick={() => requestNavigateSlide(-1)}
            className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium disabled:opacity-40"
          >
            <ChevronUp className="h-4 w-4" /> {t.qirat.prevClip}
          </button>
          <span className="px-2 text-xs font-semibold text-[var(--text-muted)]">
            {clampedIndex + 1}/{visibleFeed.length}
          </span>
          <button
            type="button"
            disabled={clampedIndex >= visibleFeed.length - 1}
            onClick={() => requestNavigateSlide(1)}
            className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium disabled:opacity-40"
          >
            {t.qirat.nextClip} <ChevronDown className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Dual Rating Modal (Voice & Correctness separately) */}
      {rateVideo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.qirat.rateRecitation}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={(e) => void handleSubmitRating(e)}
            className="w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[var(--text-primary)]">{t.qirat.rateRecitation}</h3>
              <button
                type="button"
                onClick={() => setRateVideo(null)}
                aria-label="Close rating modal"
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-[var(--text-secondary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              {rateVideo.surahName} ({rateVideo.startAyah}–{rateVideo.endAyah}) · {rateVideo.qariName}
            </p>

            {/* Correctness Rating (40% rank weight) */}
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                {t.qirat.correctnessRating} (Tajweed & Pronunciation · 40% weight)
              </p>
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setDraftCorrectness(n)}
                    aria-label={`Correctness rating ${n} out of 5`}
                    className={`flex min-h-[42px] flex-1 items-center justify-center gap-1 rounded-xl border text-xs font-semibold ${
                      draftCorrectness >= n
                        ? 'border-amber-400 bg-amber-400/15 text-amber-500'
                        : 'border-[var(--border-hairline)] text-[var(--text-muted)]'
                    }`}
                  >
                    <Star className={`h-3.5 w-3.5 ${draftCorrectness >= n ? 'fill-current' : ''}`} />
                    {n}
                  </button>
                ))}
              </div>
            </div>

            {/* Voice Rating (25% rank weight) */}
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                {t.qirat.voiceRating} (Tone & Pace · 25% weight)
              </p>
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setDraftVoice(n)}
                    aria-label={`Voice rating ${n} out of 5`}
                    className={`flex min-h-[42px] flex-1 items-center justify-center gap-1 rounded-xl border text-xs font-semibold ${
                      draftVoice >= n
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                        : 'border-[var(--border-hairline)] text-[var(--text-muted)]'
                    }`}
                  >
                    <Star className={`h-3.5 w-3.5 ${draftVoice >= n ? 'fill-current' : ''}`} />
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRateVideo(null)}
                className="min-h-[40px] rounded-xl border border-[var(--border-hairline)] px-4 text-xs font-medium"
              >
                {t.settings.cancel}
              </button>
              <button
                type="submit"
                disabled={submittingRating}
                className="min-h-[40px] rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-white"
              >
                {submittingRating ? 'Saving...' : t.qirat.submitRating}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Report Mistake Modal (Ayah number + Timestamp) */}
      {mistakeModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.qirat.reportMistake}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={(e) => void handleSubmitMistake(e)}
            className="w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
                <Flag className="h-4 w-4 text-amber-500" />
                {t.qirat.reportMistake}
              </h3>
              <button
                type="button"
                onClick={() => setMistakeModal(null)}
                aria-label="Close mistake modal"
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-[var(--text-secondary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="mistake-ayah-num" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  {t.qirat.mistakeAyah}
                </label>
                <input
                  id="mistake-ayah-num"
                  type="number"
                  min={mistakeModal.video.startAyah}
                  max={mistakeModal.video.endAyah}
                  value={mistakeModal.ayahNumber}
                  onChange={(e) =>
                    setMistakeModal((m) =>
                      m ? { ...m, ayahNumber: Number(e.target.value) || m.video.startAyah } : null
                    )
                  }
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm"
                />
              </div>

              <div>
                <label htmlFor="mistake-ts-sec" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Timestamp (sec · {formatSecondsTimestamp(mistakeModal.timestampSec)})
                </label>
                <input
                  id="mistake-ts-sec"
                  type="number"
                  min={0}
                  max={900}
                  value={mistakeModal.timestampSec}
                  onChange={(e) =>
                    setMistakeModal((m) =>
                      m ? { ...m, timestampSec: Math.max(0, Number(e.target.value) || 0) } : null
                    )
                  }
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="mistake-desc" className="block text-xs font-semibold text-[var(--text-secondary)]">
                Description
              </label>
              <textarea
                id="mistake-desc"
                rows={3}
                required
                minLength={5}
                maxLength={600}
                placeholder={t.qirat.mistakePlaceholder}
                value={mistakeDesc}
                onChange={(e) => setMistakeDesc(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs text-[var(--text-primary)]"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMistakeModal(null)}
                className="min-h-[40px] rounded-xl border border-[var(--border-hairline)] px-4 text-xs font-medium"
              >
                {t.settings.cancel}
              </button>
              <button
                type="submit"
                disabled={submittingMistake || mistakeDesc.trim().length < 5}
                className="min-h-[40px] rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-white disabled:opacity-50"
              >
                {submittingMistake ? 'Submitting...' : t.qirat.submitMistake}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Comments Drawer with Respectful Adab Guidelines + Report / Block */}
      {commentsVideo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.qirat.comments}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 sm:p-4 backdrop-blur-sm"
        >
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-3.5">
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                {t.qirat.comments} · {commentsVideo.surahName}
              </h3>
              <button
                type="button"
                onClick={() => setCommentsVideo(null)}
                aria-label="Close comments"
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-[var(--text-secondary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Respectful Comment Guidelines */}
            <div className="border-b border-[var(--border-hairline)] bg-[var(--accent-soft)]/50 px-5 py-2.5 text-xs text-[var(--accent-text)]">
              {t.qirat.adabGuideline}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {commentsLoading ? (
                <p className="text-xs text-[var(--text-muted)]">Loading comments...</p>
              ) : commentsList.filter((c) => !blockedUserIds.has(c.ownerId) && c.status !== 'removed').length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Be the first to leave respectful encouragement.
                </p>
              ) : (
                commentsList
                  .filter((c) => !blockedUserIds.has(c.ownerId) && c.status !== 'removed')
                  .map((c) => (
                    <div
                      key={c.id}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--text-primary)]">{c.authorName}</span>
                        <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                          {!commentsVideo.isShowcase && c.status === 'active' && (
                            <button
                              type="button"
                              onClick={() => void handleFlagComment(c)}
                              className="hover:text-amber-500"
                            >
                              {t.qirat.flagComment}
                            </button>
                          )}
                          {isAdmin && !commentsVideo.isShowcase && (
                            <button
                              type="button"
                              onClick={() => void moderateQiratComment(commentsVideo.id, c.id, 'removed').then(() => {
                                setCommentsList((prev) => prev.filter((item) => item.id !== c.id));
                              })}
                              className="hover:text-red-500"
                            >
                              Remove
                            </button>
                          )}
                          {user && c.ownerId !== user.uid && !c.ownerId.startsWith('showcase_') && c.ownerId !== 'guest' && (
                            <button
                              type="button"
                              onClick={() => void handleBlockUser(c.ownerId)}
                              className="hover:text-red-500"
                            >
                              {t.qirat.blockUser}
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="leading-relaxed text-[var(--text-secondary)]">{c.text}</p>
                    </div>
                  ))
              )}
            </div>

            <form
              onSubmit={(e) => void handlePostComment(e)}
              className="flex gap-2 border-t border-[var(--border-hairline)] p-3.5"
            >
              <input
                type="text"
                maxLength={500}
                placeholder={t.qirat.commentPlaceholder}
                value={newCommentText}
                onChange={(e) => setNewCommentText(e.target.value)}
                className="min-h-[40px] flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
              />
              <button
                type="submit"
                disabled={postingComment || !newCommentText.trim()}
                className="min-h-[40px] rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-white disabled:opacity-50"
              >
                {t.qirat.postComment}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Upload Modal */}
      {uploadOpen && (
        <Suspense fallback={null}>
          <QiratUploadModal
            open={uploadOpen}
            onClose={() => setUploadOpen(false)}
            onPublished={(created) => {
              setCommunityVideos((prev) => [created, ...prev]);
              setProfiles((prev) => {
                const cur = prev[created.ownerId];
                if (!cur) return prev;
                return {
                  ...prev,
                  [created.ownerId]: {
                    ...cur,
                    totalUploads: cur.totalUploads + 1,
                  },
                };
              });
              setFeedFilter('recent');
              resetFeedPosition();
            }}
          />
        </Suspense>
      )}

      {/* Qari Profile & Analytics Modal */}
      {Boolean(profileModalTarget) && (
        <Suspense fallback={null}>
          <QiratProfileModal
            open={Boolean(profileModalTarget)}
            qariId={profileModalTarget?.uid || null}
            qariFallbackName={profileModalTarget?.name || 'Qari'}
            profile={profileModalTarget ? profiles[profileModalTarget.uid] || null : null}
            allVideos={allVideos}
            isFollowing={profileModalTarget ? followedQariIds.has(profileModalTarget.uid) : false}
            isBlocked={profileModalTarget ? blockedUserIds.has(profileModalTarget.uid) : false}
            onToggleFollow={() => {
              if (profileModalTarget) void handleToggleFollow(profileModalTarget.uid);
            }}
            onToggleBlock={() => {
              if (profileModalTarget) void handleBlockUser(profileModalTarget.uid);
            }}
            onProfileUpdated={(updated) => {
              setProfiles((prev) => ({ ...prev, [updated.ownerId]: updated }));
            }}
            onVideoDeleted={(videoId, ownerId) => {
              setCommunityVideos((prev) => prev.filter((v) => v.id !== videoId));
              setProfiles((prev) => {
                const cur = prev[ownerId];
                if (!cur) return prev;
                return {
                  ...prev,
                  [ownerId]: {
                    ...cur,
                    totalUploads: Math.max(0, cur.totalUploads - 1),
                  },
                };
              });
            }}
            onClose={() => setProfileModalTarget(null)}
          />
        </Suspense>
      )}

      {/* Admin Moderation & Verified Reviewer Studio */}
      {moderationOpen && (
        <Suspense fallback={null}>
          <QiratModerationModal
            open={moderationOpen}
            isAdmin={isAdmin}
            isReviewer={isReviewer}
            videos={allVideos}
            profiles={profiles}
            onVideoStatusChanged={(vid, status) => {
              patchVideoState(vid, (v) => ({ ...v, status }));
            }}
            onProfileVerificationChanged={(uid, patch) => {
              setProfiles((prev) => {
                const cur = prev[uid];
                if (!cur) return prev;
                return { ...prev, [uid]: { ...cur, ...patch } };
              });
            }}
            onReviewerNoteAdded={(vid, note) => {
              setReviewerNotesByVideo((prev) => ({
                ...prev,
                [vid]: [note, ...(prev[vid] || [])],
              }));
            }}
            onClose={() => setModerationOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
};
