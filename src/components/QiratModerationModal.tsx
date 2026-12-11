import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  CheckCircle2,
  Flag,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { getUiStrings } from '../i18n/translations';
import {
  addReviewerNote,
  fetchMistakeReports,
  moderateVideoStatus,
  setProfileVerification,
  updateMistakeReportStatus,
} from '../services/qiratService';
import type { QiratMistakeReport, QiratProfile, QiratReviewerNote, QiratVideo } from '../types/quran';
import { formatSecondsTimestamp } from '../utils/qiratHelpers';

interface QiratModerationModalProps {
  open: boolean;
  isAdmin: boolean;
  isReviewer: boolean;
  videos: QiratVideo[];
  profiles: Record<string, QiratProfile>;
  onVideoStatusChanged: (videoId: string, status: 'active' | 'flagged' | 'removed') => void;
  onProfileVerificationChanged: (
    uid: string,
    patch: { isVerifiedQari?: boolean; isVerifiedReviewer?: boolean }
  ) => void;
  onReviewerNoteAdded: (videoId: string, note: QiratReviewerNote) => void;
  onClose: () => void;
}

export const QiratModerationModal: React.FC<QiratModerationModalProps> = ({
  open,
  isAdmin,
  isReviewer,
  videos,
  profiles,
  onVideoStatusChanged,
  onProfileVerificationChanged,
  onReviewerNoteAdded,
  onClose,
}) => {
  const { workspace, user, pushToast } = useApp();
  const t = getUiStrings(workspace.uiLanguage);

  const [section, setSection] = useState<'reviewer' | 'queue' | 'badges'>(
    isAdmin ? 'queue' : 'reviewer'
  );
  const [selectedVideoId, setSelectedVideoId] = useState<string>('');
  const [reports, setReports] = useState<QiratMistakeReport[]>([]);
  const [loadingReports, setLoadingReports] = useState(false);

  // Reviewer correction note inputs
  const [noteAyah, setNoteAyah] = useState<number>(1);
  const [noteTimestampSec, setNoteTimestampSec] = useState<number>(0);
  const [noteText, setNoteText] = useState<string>('');
  const [submittingNote, setSubmittingNote] = useState(false);

  const communityVideos = videos.filter((v) => !v.isShowcase);

  useEffect(() => {
    if (open) {
      setSection(isAdmin ? 'queue' : 'reviewer');
    }
  }, [open, isAdmin, isReviewer]);

  useEffect(() => {
    if (
      communityVideos.length > 0 &&
      (!selectedVideoId || !communityVideos.some((v) => v.id === selectedVideoId))
    ) {
      setSelectedVideoId(communityVideos[0].id);
      setNoteAyah(communityVideos[0].startAyah);
    } else if (communityVideos.length === 0 && selectedVideoId) {
      setSelectedVideoId('');
    }
  }, [communityVideos, selectedVideoId]);

  useEffect(() => {
    if (!open || !selectedVideoId || (!isAdmin && !isReviewer)) return;
    let cancelled = false;
    setLoadingReports(true);
    fetchMistakeReports(selectedVideoId)
      .then((list) => {
        if (!cancelled) setReports(list);
      })
      .catch(() => {
        if (!cancelled) setReports([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingReports(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, selectedVideoId, isAdmin, isReviewer]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const selectedVideo = communityVideos.find((v) => v.id === selectedVideoId) || null;
  const profileList = Object.values(profiles);

  const handlePublishNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedVideo) return;
    setSubmittingNote(true);
    try {
      const created = await addReviewerNote(
        selectedVideo.id,
        user.uid,
        user.displayName || 'Verified Reviewer',
        noteAyah,
        noteTimestampSec,
        noteText
      );
      onReviewerNoteAdded(selectedVideo.id, created);
      setNoteText('');
      pushToast('Official Reviewer correction note published onto recitation.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to publish reviewer note', 'error');
    } finally {
      setSubmittingNote(false);
    }
  };

  const handleResolveReport = async (reportId: string, status: 'resolved' | 'dismissed') => {
    if (!selectedVideo) return;
    try {
      await updateMistakeReportStatus(selectedVideo.id, reportId, status);
      setReports((prev) => prev.map((r) => (r.id === reportId ? { ...r, status } : r)));
      pushToast(`Report marked ${status}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Action failed', 'error');
    }
  };

  const handleVideoModeration = async (videoId: string, status: 'active' | 'flagged' | 'removed') => {
    try {
      await moderateVideoStatus(videoId, status);
      onVideoStatusChanged(videoId, status);
      pushToast(`Recitation marked ${status}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Moderation failed', 'error');
    }
  };

  const handleToggleVerification = async (
    targetUid: string,
    field: 'isVerifiedQari' | 'isVerifiedReviewer',
    currentVal: boolean
  ) => {
    try {
      const patch = { [field]: !currentVal };
      await setProfileVerification(targetUid, patch);
      onProfileVerificationChanged(targetUid, patch);
      pushToast('Verification role updated.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to update verification', 'error');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Moderation & Verified Reviewer Studio"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-[var(--text-primary)]">
              Moderation & Verified Reviewer Panel
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {isAdmin ? 'Admin' : isReviewer ? 'Verified Reviewer' : 'Viewer'} · Community safety & tajweed accuracy
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close moderation panel"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Sub-navigation */}
        <div className="flex gap-2 border-b border-[var(--border-hairline)] px-5 py-2.5 overflow-x-auto">
          {(isReviewer || isAdmin) && (
            <button
              type="button"
              onClick={() => setSection('reviewer')}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold whitespace-nowrap ${
                section === 'reviewer'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              Reviewer Correction Notes
            </button>
          )}
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => setSection('queue')}
                className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold whitespace-nowrap ${
                  section === 'queue'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                Moderation Queue ({communityVideos.length})
              </button>
              <button
                type="button"
                onClick={() => setSection('badges')}
                className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold whitespace-nowrap ${
                  section === 'badges'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                Verified Roles ({profileList.length})
              </button>
            </>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!isAdmin && !isReviewer ? (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5 text-center space-y-2">
              <ShieldAlert className="mx-auto h-7 w-7 text-[var(--accent-text)]" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Admin or Verified Reviewer Role Required
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Only approved scholars/hafiz reviewers and site admins can publish official correction notes
                or moderate community recitations.
              </p>
            </div>
          ) : section === 'reviewer' ? (
            <div className="space-y-4">
              {communityVideos.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  No community-uploaded recitations available yet.
                </p>
              ) : (
                <>
                  <div>
                    <label htmlFor="rev-video-select" className="block text-xs font-semibold text-[var(--text-secondary)]">
                      Select Recitation
                    </label>
                    <select
                      id="rev-video-select"
                      value={selectedVideoId}
                      onChange={(e) => {
                        setSelectedVideoId(e.target.value);
                        const v = communityVideos.find((item) => item.id === e.target.value);
                        if (v) setNoteAyah(v.startAyah);
                      }}
                      className="mt-1.5 min-h-[40px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
                    >
                      {communityVideos.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.surahName} ({v.startAyah}–{v.endAyah}) by {v.qariName} · {v.mistakesCount} mistake reports
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Mistake Reports List */}
                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-2">
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                      <Flag className="h-3.5 w-3.5 text-amber-500" /> Mistake Reports
                    </h3>
                    {loadingReports ? (
                      <p className="text-xs text-[var(--text-muted)]">Loading reports...</p>
                    ) : reports.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)]">No mistake reports for this clip.</p>
                    ) : (
                      reports.map((rep) => (
                        <div
                          key={rep.id}
                          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 text-xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between font-semibold">
                            <span>
                              Ayah {rep.ayahNumber} @ {formatSecondsTimestamp(rep.timestampSec)}
                            </span>
                            <span className="text-[11px] uppercase text-[var(--text-muted)]">
                              {rep.status}
                            </span>
                          </div>
                          <p className="text-[var(--text-secondary)]">{rep.description}</p>
                          {rep.status === 'open' && (
                            <div className="flex gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => void handleResolveReport(rep.id, 'resolved')}
                                className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-text)]"
                              >
                                Mark Resolved
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleResolveReport(rep.id, 'dismissed')}
                                className="rounded-lg border border-[var(--border-hairline)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)]"
                              >
                                Dismiss
                              </button>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  {/* Publish Verified Reviewer Correction Note */}
                  {selectedVideo && (
                    <form
                      onSubmit={(e) => void handlePublishNote(e)}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3"
                    >
                      <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                        {t.qirat.addReviewerNote}
                      </h3>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="note-ayah" className="block text-[11px] font-medium text-[var(--text-secondary)]">
                            Ayah Number ({selectedVideo.startAyah}–{selectedVideo.endAyah})
                          </label>
                          <input
                            id="note-ayah"
                            type="number"
                            min={selectedVideo.startAyah}
                            max={selectedVideo.endAyah}
                            value={noteAyah}
                            onChange={(e) => setNoteAyah(Number(e.target.value) || selectedVideo.startAyah)}
                            className="mt-1 min-h-[38px] w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs"
                          />
                        </div>
                        <div>
                          <label htmlFor="note-ts" className="block text-[11px] font-medium text-[var(--text-secondary)]">
                            Timestamp (seconds)
                          </label>
                          <input
                            id="note-ts"
                            type="number"
                            min={0}
                            max={900}
                            value={noteTimestampSec}
                            onChange={(e) => setNoteTimestampSec(Math.max(0, Number(e.target.value) || 0))}
                            className="mt-1 min-h-[38px] w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs"
                          />
                        </div>
                      </div>
                      <textarea
                        rows={3}
                        required
                        minLength={5}
                        maxLength={800}
                        placeholder="Write clear, constructive tajweed or makhraj guidance shown on this recitation..."
                        value={noteText}
                        onChange={(e) => setNoteText(e.target.value)}
                        className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-xs text-[var(--text-primary)]"
                      />
                      <button
                        type="submit"
                        disabled={submittingNote || noteText.trim().length < 5}
                        className="min-h-[40px] rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        {submittingNote ? 'Publishing...' : 'Publish Reviewer Note'}
                      </button>
                    </form>
                  )}
                </>
              )}
            </div>
          ) : section === 'queue' ? (
            <div className="space-y-2.5">
              {communityVideos.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No community recitations in queue.</p>
              ) : (
                communityVideos.map((v) => (
                  <div
                    key={v.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[var(--text-primary)]">
                        {v.surahName} ({v.startAyah}–{v.endAyah}) · {v.qariName}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Status: <strong className="uppercase">{v.status}</strong> · {v.mistakesCount} mistake reports
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleVideoModeration(v.id, 'active')}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 font-semibold text-[var(--accent-text)]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleVideoModeration(v.id, 'flagged')}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-amber-400/50 px-2.5 font-medium text-amber-500"
                      >
                        <Flag className="h-3.5 w-3.5" /> Flag
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleVideoModeration(v.id, 'removed')}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-red-400/50 px-2.5 font-medium text-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Remove
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {profileList.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No Qari profiles registered yet.</p>
              ) : (
                profileList.map((prof) => (
                  <div
                    key={prof.ownerId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[var(--text-primary)]">{prof.displayName}</p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {prof.totalUploads} uploads · {prof.followersCount} followers
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void handleToggleVerification(
                            prof.ownerId,
                            'isVerifiedQari',
                            prof.isVerifiedQari
                          )
                        }
                        className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 font-semibold ${
                          prof.isVerifiedQari
                            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-500'
                            : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <BadgeCheck className="h-3.5 w-3.5" />
                        {prof.isVerifiedQari ? 'Verified Qari' : 'Verify Qari'}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void handleToggleVerification(
                            prof.ownerId,
                            'isVerifiedReviewer',
                            prof.isVerifiedReviewer
                          )
                        }
                        className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 font-semibold ${
                          prof.isVerifiedReviewer
                            ? 'border-amber-500/50 bg-amber-500/15 text-amber-500'
                            : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        {prof.isVerifiedReviewer ? 'Verified Reviewer' : 'Grant Reviewer'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
