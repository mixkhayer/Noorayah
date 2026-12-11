import React, { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  Ban,
  BarChart3,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { getUiStrings } from '../i18n/translations';
import { deleteQiratVideo, updateQiratProfileBio } from '../services/qiratService';
import type { QiratProfile, QiratVideo } from '../types/quran';
import {
  calculateQiratRankingScore,
  getAverageRating,
  getCompletionPercentage,
} from '../utils/qiratHelpers';

interface QiratProfileModalProps {
  open: boolean;
  qariId: string | null;
  qariFallbackName: string;
  profile: QiratProfile | null;
  allVideos: QiratVideo[];
  isFollowing: boolean;
  isBlocked: boolean;
  onToggleFollow: () => void;
  onToggleBlock: () => void;
  onProfileUpdated: (updated: QiratProfile) => void;
  onVideoDeleted?: (videoId: string, ownerId: string) => void;
  onClose: () => void;
}

export const QiratProfileModal: React.FC<QiratProfileModalProps> = ({
  open,
  qariId,
  qariFallbackName,
  profile,
  allVideos,
  isFollowing,
  isBlocked,
  onToggleFollow,
  onToggleBlock,
  onProfileUpdated,
  onVideoDeleted,
  onClose,
}) => {
  const { workspace, user, pushToast } = useApp();
  const t = getUiStrings(workspace.uiLanguage);

  const isOwnProfile = Boolean(user && qariId && user.uid === qariId);
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(profile?.displayName || qariFallbackName);
  const [draftBio, setDraftBio] = useState(profile?.bio || '');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    setDraftName(profile?.displayName || qariFallbackName);
    setDraftBio(profile?.bio || '');
    setEditing(false);
  }, [profile, qariFallbackName, qariId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const qariClips = useMemo(
    () => allVideos.filter((v) => v.ownerId === qariId && v.status !== 'removed'),
    [allVideos, qariId]
  );

  const analytics = useMemo(() => {
    let totalViews = 0;
    let totalCompletions = 0;
    let totalLikes = 0;
    let totalShares = 0;
    let voiceSum = 0;
    let voiceCount = 0;
    let corrSum = 0;
    let corrCount = 0;

    for (const c of qariClips) {
      totalViews += c.viewsCount;
      totalCompletions += c.completionsCount;
      totalLikes += c.likesCount;
      totalShares += c.sharesCount;
      voiceSum += c.voiceRatingSum;
      voiceCount += c.voiceRatingCount;
      corrSum += c.correctnessRatingSum;
      corrCount += c.correctnessRatingCount;
    }

    return {
      totalViews: Math.max(totalViews, profile?.totalViews || 0),
      completionPct: getCompletionPercentage(totalViews, totalCompletions),
      avgVoice: getAverageRating(voiceSum, voiceCount),
      avgCorrectness: getAverageRating(corrSum, corrCount),
      totalLikes,
      totalShares,
      uploadsCount: Math.max(qariClips.length, profile?.totalUploads || 0),
    };
  }, [qariClips, profile]);

  if (!open || !qariId) return null;

  const displayName = profile?.displayName || qariFallbackName || 'Qari';
  const isVerifiedQari = Boolean(profile?.isVerifiedQari || qariClips.some((c) => c.qariVerified));
  const isVerifiedReviewer = Boolean(profile?.isVerifiedReviewer);

  const handleSaveBio = async () => {
    if (!user || !isOwnProfile) return;
    setSaving(true);
    try {
      await updateQiratProfileBio(user.uid, draftName, draftBio);
      onProfileUpdated({
        ownerId: user.uid,
        displayName: draftName.trim() || 'Qari',
        bio: draftBio.trim(),
        isVerifiedQari: profile?.isVerifiedQari ?? false,
        isVerifiedReviewer: profile?.isVerifiedReviewer ?? false,
        followersCount: profile?.followersCount ?? 0,
        totalViews: profile?.totalViews ?? 0,
        totalUploads: profile?.totalUploads ?? 0,
      });
      setEditing(false);
      pushToast('Qari profile updated.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to save profile', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClip = async (clip: QiratVideo) => {
    if (!isOwnProfile || clip.isShowcase || deletingId) return;
    setDeletingId(clip.id);
    try {
      await deleteQiratVideo(clip);
      onVideoDeleted?.(clip.id, clip.ownerId);
      pushToast('Recitation deleted.', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to delete recitation', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${displayName} Qari Profile`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-start justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-[var(--text-primary)] truncate">{displayName}</h2>
              {isVerifiedQari && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-500">
                  <BadgeCheck className="h-4 w-4" />
                  {t.qirat.verifiedQari}
                </span>
              )}
              {isVerifiedReviewer && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-500">
                  <ShieldCheck className="h-4 w-4" />
                  {t.qirat.verifiedReviewer}
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              {profile?.followersCount || 0} followers · {analytics.uploadsCount} recitations ·{' '}
              {analytics.totalViews} views
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Qari profile"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Bio & Actions */}
          <div className="space-y-3">
            {editing ? (
              <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
                <div>
                  <label htmlFor="profile-display-name" className="block text-xs font-semibold text-[var(--text-secondary)]">
                    Display Name
                  </label>
                  <input
                    id="profile-display-name"
                    type="text"
                    maxLength={60}
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label htmlFor="profile-bio" className="block text-xs font-semibold text-[var(--text-secondary)]">
                    Short Bio / Ijazah Background
                  </label>
                  <textarea
                    id="profile-bio"
                    rows={3}
                    maxLength={300}
                    value={draftBio}
                    onChange={(e) => setDraftBio(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-sm text-[var(--text-primary)]"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="min-h-[38px] rounded-xl border border-[var(--border-hairline)] px-3 text-xs font-medium"
                  >
                    {t.settings.cancel}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveBio()}
                    className="min-h-[38px] rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-white"
                  >
                    {saving ? 'Saving...' : 'Save Profile'}
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                {profile?.bio || 'Reciter on Noorayah sharing concise 5–10 ayah Quran recitations.'}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {!isOwnProfile ? (
                <>
                  <button
                    type="button"
                    onClick={onToggleFollow}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-colors ${
                      isFollowing
                        ? 'border border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'bg-[var(--accent-primary)] text-white'
                    }`}
                  >
                    {isFollowing ? (
                      <>
                        <UserCheck className="h-4 w-4" /> {t.qirat.followingBadge}
                      </>
                    ) : (
                      <>
                        <UserPlus className="h-4 w-4" /> {t.qirat.follow}
                      </>
                    )}
                  </button>

                  {!qariId.startsWith('showcase_') && (
                    <button
                      type="button"
                      onClick={onToggleBlock}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] px-3.5 text-xs font-medium text-[var(--text-secondary)] hover:text-red-500"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      {isBlocked ? t.qirat.unblockUser : t.qirat.blockUser}
                    </button>
                  )}
                </>
              ) : (
                !editing && (
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="min-h-[40px] rounded-xl border border-[var(--border-hairline)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                  >
                    Edit Profile & Bio
                  </button>
                )
              )}
            </div>
          </div>

          {/* Qari Analytics Summary */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
              <BarChart3 className="h-4 w-4 text-[var(--accent-text)]" />
              <span>Qari Analytics</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
                <p className="text-[11px] text-[var(--text-muted)]">Total Views</p>
                <p className="mt-1 text-lg font-bold text-[var(--text-primary)]">{analytics.totalViews}</p>
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
                <p className="text-[11px] text-[var(--text-muted)]">Completion Rate</p>
                <p className="mt-1 text-lg font-bold text-[var(--text-primary)]">{analytics.completionPct}%</p>
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
                <p className="text-[11px] text-[var(--text-muted)]">Correctness (40%)</p>
                <p className="mt-1 text-lg font-bold text-[var(--text-primary)]">
                  {analytics.avgCorrectness > 0 ? `${analytics.avgCorrectness}/5` : '—'}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
                <p className="text-[11px] text-[var(--text-muted)]">Voice (25%)</p>
                <p className="mt-1 text-lg font-bold text-[var(--text-primary)]">
                  {analytics.avgVoice > 0 ? `${analytics.avgVoice}/5` : '—'}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
                <p className="text-[11px] text-[var(--text-muted)]">Likes</p>
                <p className="mt-1 text-lg font-bold text-[var(--text-primary)]">{analytics.totalLikes}</p>
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
                <p className="text-[11px] text-[var(--text-muted)]">Shares</p>
                <p className="mt-1 text-lg font-bold text-[var(--text-primary)]">{analytics.totalShares}</p>
              </div>
            </div>
          </div>

          {/* Clips List */}
          <div>
            <h3 className="text-xs font-semibold text-[var(--text-secondary)]">
              Recitations ({qariClips.length})
            </h3>
            <div className="mt-2 space-y-2">
              {qariClips.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No uploaded recitations yet.</p>
              ) : (
                qariClips.map((clip) => (
                  <div
                    key={clip.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[var(--text-primary)]">
                        {clip.surahName} · Ayah {clip.startAyah}–{clip.endAyah}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {clip.viewsCount} views · {getCompletionPercentage(clip.viewsCount, clip.completionsCount)}%
                        completion
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[var(--accent-text)]">
                        Score {calculateQiratRankingScore(clip)}
                      </span>
                      {isOwnProfile && !clip.isShowcase && (
                        <button
                          type="button"
                          disabled={deletingId === clip.id}
                          onClick={() => void handleDeleteClip(clip)}
                          aria-label={`Delete ${clip.surahName} Ayah ${clip.startAyah}-${clip.endAyah}`}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-red-400/40 px-2 text-[11px] font-medium text-red-500 hover:bg-red-500/10 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{deletingId === clip.id ? '...' : 'Delete'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
