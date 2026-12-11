import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FileAudio,
  Loader2,
  Mic,
  ShieldCheck,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { getUiStrings } from '../i18n/translations';
import { fetchVersesRange } from '../services/quranApi';
import {
  createQiratVideoDoc,
  deleteQiratStorageObject,
  uploadQiratMediaToStorage,
} from '../services/qiratService';
import type { QiratBackdropTheme, QiratVideo, Verse } from '../types/quran';
import { stripHtmlTags } from '../utils/quranHelpers';
import {
  getBackdropStyleClasses,
  QIRAT_MAX_AYAHS,
  QIRAT_MAX_DURATION_SEC,
  QIRAT_MAX_FILE_BYTES,
  QIRAT_MIN_AYAHS,
  QIRAT_MIN_DURATION_SEC,
  validateQiratAyahRange,
  validateQiratMediaFile,
} from '../utils/qiratHelpers';

interface QiratUploadModalProps {
  open: boolean;
  onClose: () => void;
  onPublished: (video: QiratVideo) => void;
}

type CaptureMode = 'audio_backdrop' | 'camera_video' | 'file_upload';

const BACKDROPS: Array<{ id: QiratBackdropTheme; labelEn: string; labelBn: string }> = [
  { id: 'nature_forest', labelEn: 'Deep Forest Serenity', labelBn: 'গভীর অরণ্য শান্তি' },
  { id: 'ayah_focus', labelEn: 'Emerald Ayah Focus', labelBn: 'আয়াত ফোকাস' },
  { id: 'plain_parchment', labelEn: 'Warm Parchment', labelBn: 'উষ্ণ পার্চমেন্ট' },
  { id: 'night_slate', labelEn: 'Quiet Night Slate', labelBn: 'শান্ত রাত' },
];

export const QiratUploadModal: React.FC<QiratUploadModalProps> = ({ open, onClose, onPublished }) => {
  const { workspace, chapters, user, isVerified, setAuthModalOpen, pushToast } = useApp();
  const t = getUiStrings(workspace.uiLanguage);

  const [surahId, setSurahId] = useState<number>(1);
  const [startAyah, setStartAyah] = useState<number>(1);
  const [endAyah, setEndAyah] = useState<number>(7);
  const [mode, setMode] = useState<CaptureMode>('audio_backdrop');
  const [backdropTheme, setBackdropTheme] = useState<QiratBackdropTheme>('nature_forest');
  const [qariName, setQariName] = useState<string>(user?.displayName || 'Qari');
  const [pledgeAccepted, setPledgeAccepted] = useState<boolean>(false);

  const [previewVerses, setPreviewVerses] = useState<Verse[]>([]);
  const [previewLoading, setPreviewLoading] = useState<boolean>(false);

  // Media recording & upload states
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingSec, setRecordingSec] = useState<number>(0);
  const [mediaBlob, setMediaBlob] = useState<Blob | null>(null);
  const [mediaMime, setMediaMime] = useState<string>('');
  const [mediaType, setMediaType] = useState<'video' | 'audio'>('audio');
  const [mediaDurationSec, setMediaDurationSec] = useState<number>(0);
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const [uploading, setUploading] = useState<boolean>(false);
  const [uploadPct, setUploadPct] = useState<number>(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const discardRecordingRef = useRef<boolean>(false);
  const previewUrlRef = useRef<string | null>(null);

  const selectedSurah = useMemo(
    () => chapters.find((c) => c.id === surahId) || chapters[0],
    [chapters, surahId]
  );
  const maxVerses = selectedSurah?.verses_count || 7;

  useEffect(() => {
    if (user?.displayName) {
      setQariName(user.displayName);
    }
  }, [user?.displayName]);

  // Reset endAyah safely when changing surah
  const handleSurahChange = (nextId: number) => {
    setSurahId(nextId);
    const ch = chapters.find((c) => c.id === nextId);
    const versesCount = ch?.verses_count || 7;
    setStartAyah(1);
    setEndAyah(Math.min(7, versesCount));
  };

  const rangeValidation = useMemo(
    () => validateQiratAyahRange(startAyah, endAyah, maxVerses),
    [startAyah, endAyah, maxVerses]
  );

  // Fetch official Quran.com v4 text whenever a valid 5..10 ayah range is selected
  useEffect(() => {
    if (!open || !rangeValidation.valid) {
      setPreviewVerses([]);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    fetchVersesRange(
      surahId,
      startAyah,
      endAyah,
      workspace.settings.translationId,
      workspace.uiLanguage
    )
      .then((list) => {
        if (!cancelled) setPreviewVerses(list);
      })
      .catch(() => {
        if (!cancelled) setPreviewVerses([]);
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, surahId, startAyah, endAyah, rangeValidation.valid, workspace.settings.translationId, workspace.uiLanguage]);

  useEffect(() => {
    previewUrlRef.current = previewObjectUrl;
  }, [previewObjectUrl]);

  const cleanupStreams = (discard: boolean = false) => {
    discardRecordingRef.current = discard;
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    if (discard) {
      chunksRef.current = [];
    }
    setIsRecording(false);
  };

  useEffect(() => {
    if (!open) {
      cleanupStreams(true);
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
        setPreviewObjectUrl(null);
      }
    }
  }, [open]);

  useEffect(() => {
    return () => {
      cleanupStreams(true);
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !uploading) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, uploading, onClose]);

  const clearRecordedMedia = () => {
    if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    setPreviewObjectUrl(null);
    setMediaBlob(null);
    setMediaMime('');
    setMediaDurationSec(0);
    setFileError(null);
  };

  const handleStartRecording = async () => {
    clearRecordedMedia();
    setFileError(null);
    try {
      const wantVideo = mode === 'camera_video';
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: wantVideo ? { width: { ideal: 720 }, height: { ideal: 1280 }, frameRate: { ideal: 24 } } : false,
      });
      streamRef.current = stream;
      if (wantVideo && liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream;
        void liveVideoRef.current.play();
      }

      const preferredMime = wantVideo
        ? MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
          ? 'video/webm;codecs=vp8,opus'
          : 'video/webm'
        : MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';

      const recorder = new MediaRecorder(stream, {
        mimeType: preferredMime,
        audioBitsPerSecond: 64_000,
        ...(wantVideo ? { videoBitsPerSecond: 600_000 } : {}),
      });
      chunksRef.current = [];
      discardRecordingRef.current = false;
      const startedAt = Date.now();

      recorder.ondataavailable = (ev) => {
        if (!discardRecordingRef.current && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        if (discardRecordingRef.current) {
          chunksRef.current = [];
          return;
        }
        const rawElapsed = Math.round((Date.now() - startedAt) / 1000);
        if (rawElapsed < QIRAT_MIN_DURATION_SEC) {
          chunksRef.current = [];
          setFileError(`Recording must be at least ${QIRAT_MIN_DURATION_SEC} seconds long.`);
          return;
        }
        const elapsed = Math.min(QIRAT_MAX_DURATION_SEC, rawElapsed);
        const finalType = recorder.mimeType || preferredMime;
        const blob = new Blob(chunksRef.current, { type: finalType });
        const check = validateQiratMediaFile({ size: blob.size, type: finalType });
        if (!check.valid) {
          setFileError(
            check.reason === 'FILE_TOO_LARGE'
              ? 'Recording exceeded 25 MB. Please record a shorter clip.'
              : 'Unsupported media format.'
          );
          return;
        }
        setMediaBlob(blob);
        setMediaMime(finalType);
        setMediaType(wantVideo ? 'video' : 'audio');
        setMediaDurationSec(elapsed);
        setPreviewObjectUrl(URL.createObjectURL(blob));
      };

      mediaRecorderRef.current = recorder;
      recorder.start(500);
      setIsRecording(true);
      setRecordingSec(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSec((s) => {
          const next = s + 1;
          if (next >= QIRAT_MAX_DURATION_SEC) {
            cleanupStreams(false);
          }
          return next;
        });
      }, 1000);
    } catch (err) {
      setFileError(
        err instanceof Error
          ? err.message
          : 'Could not access microphone or camera. Check browser permissions or upload a file.'
      );
    }
  };

  const handleStopRecording = () => {
    cleanupStreams(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    clearRecordedMedia();
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateQiratMediaFile({ size: file.size, type: file.type });
    if (!check.valid || !check.mediaType) {
      setFileError(
        check.reason === 'FILE_TOO_LARGE'
          ? `File exceeds ${Math.round(QIRAT_MAX_FILE_BYTES / (1024 * 1024))} MB limit. Please compress it first.`
          : 'Please select a standard MP4/WebM video or MP3/M4A/WebM audio file.'
      );
      return;
    }

    const url = URL.createObjectURL(file);
    const probe = document.createElement(check.mediaType);
    probe.preload = 'metadata';
    probe.src = url;
    probe.onloadedmetadata = () => {
      if (!Number.isFinite(probe.duration) || probe.duration <= 0) {
        setMediaDurationSec(30);
        return;
      }
      const dur = Math.round(probe.duration);
      if (dur < QIRAT_MIN_DURATION_SEC || dur > QIRAT_MAX_DURATION_SEC) {
        URL.revokeObjectURL(url);
        setPreviewObjectUrl(null);
        setMediaBlob(null);
        setMediaMime('');
        setMediaDurationSec(0);
        setFileError(
          dur < QIRAT_MIN_DURATION_SEC
            ? `Clip duration (${dur}s) must be at least ${QIRAT_MIN_DURATION_SEC} seconds.`
            : `Clip duration (${dur}s) exceeds the ${Math.round(QIRAT_MAX_DURATION_SEC / 60)}-minute maximum.`
        );
        return;
      }
      setMediaDurationSec(dur);
    };
    probe.onerror = () => {
      URL.revokeObjectURL(url);
      setPreviewObjectUrl(null);
      setMediaBlob(null);
      setMediaMime('');
      setMediaDurationSec(0);
      setFileError('Could not decode selected media file.');
    };
    setMediaBlob(file);
    setMediaMime(file.type);
    setMediaType(check.mediaType);
    setPreviewObjectUrl(url);
  };

  const handlePublish = async () => {
    if (!user || !isVerified) {
      setAuthModalOpen(true);
      return;
    }
    if (!rangeValidation.valid) {
      pushToast(t.qirat.ayahCountErrorTooFew, 'error');
      return;
    }
    if (!mediaBlob || !mediaMime || fileError) {
      pushToast(fileError || 'Please record or upload your recitation first.', 'error');
      return;
    }
    if (!pledgeAccepted) {
      pushToast('Please confirm no background music, filters, or memes.', 'error');
      return;
    }

    setUploading(true);
    setUploadPct(5);
    let uploadedUrl: string | null = null;
    try {
      const videoId = `qv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      uploadedUrl = await uploadQiratMediaToStorage(
        user.uid,
        videoId,
        mediaBlob,
        mediaMime,
        (pct) => setUploadPct(pct)
      );
      const effectiveBackdrop: QiratBackdropTheme =
        mediaType === 'video' && mode !== 'audio_backdrop' ? 'camera' : backdropTheme;

      const created = await createQiratVideoDoc({
        videoId,
        ownerId: user.uid,
        qariName: qariName.trim() || user.displayName || 'Qari',
        surahId,
        surahName: selectedSurah?.name_simple || `Surah ${surahId}`,
        surahVersesCount: maxVerses,
        startAyah,
        endAyah,
        mediaType,
        mediaUrl: uploadedUrl,
        backdropTheme: effectiveBackdrop,
        durationSec: mediaDurationSec || Math.max(10, recordingSec),
      });

      pushToast('Recitation published to Qirat Reels.', 'success');
      onPublished(created);
      onClose();
    } catch (err) {
      if (uploadedUrl) {
        await deleteQiratStorageObject(uploadedUrl);
      }
      pushToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  if (!open) return null;

  const rangeErrorText =
    rangeValidation.errorCode === 'TOO_FEW_AYAHS'
      ? t.qirat.ayahCountErrorTooFew
      : rangeValidation.errorCode === 'TOO_MANY_AYAHS'
      ? t.qirat.ayahCountErrorTooMany
      : rangeValidation.errorCode
      ? t.qirat.ayahCountErrorBounds
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.qirat.uploadTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-[var(--text-primary)]">{t.qirat.uploadTitle}</h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">{t.qirat.rulesSummary}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={uploading}
            aria-label="Close upload dialog"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {!user || !isVerified ? (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <p className="text-xs text-[var(--text-secondary)]">{t.qirat.signInRequired}</p>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="min-h-[40px] shrink-0 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-white"
              >
                {t.home.signInNow}
              </button>
            </div>
          ) : null}

          {/* Qari Name + Surah + 5..10 Ayah Selector */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="qirat-qari-name" className="block text-xs font-semibold text-[var(--text-secondary)]">
                Qari Display Name
              </label>
              <input
                id="qirat-qari-name"
                type="text"
                maxLength={60}
                value={qariName}
                onChange={(e) => setQariName(e.target.value)}
                className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label htmlFor="qirat-surah" className="block text-xs font-semibold text-[var(--text-secondary)]">
                {t.qirat.surahLabel}
              </label>
              <select
                id="qirat-surah"
                value={surahId}
                onChange={(e) => handleSurahChange(Number(e.target.value))}
                className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
              >
                {chapters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.id}. {ch.name_simple} ({ch.verses_count} ayahs)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 items-end">
            <div>
              <label htmlFor="qirat-start-ayah" className="block text-xs font-semibold text-[var(--text-secondary)]">
                {t.qirat.startAyahLabel}
              </label>
              <input
                id="qirat-start-ayah"
                type="number"
                min={1}
                max={maxVerses}
                value={startAyah}
                onChange={(e) => setStartAyah(Math.max(1, Number(e.target.value) || 1))}
                className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label htmlFor="qirat-end-ayah" className="block text-xs font-semibold text-[var(--text-secondary)]">
                {t.qirat.endAyahLabel}
              </label>
              <input
                id="qirat-end-ayah"
                type="number"
                min={1}
                max={maxVerses}
                value={endAyah}
                onChange={(e) => setEndAyah(Math.max(1, Number(e.target.value) || 1))}
                className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div className="col-span-2 sm:col-span-1">
              <div
                className={`flex min-h-[42px] items-center justify-center rounded-xl border px-3 text-xs font-semibold ${
                  rangeValidation.valid
                    ? 'border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-red-400/50 bg-red-500/10 text-red-500'
                }`}
              >
                {rangeValidation.count} / {QIRAT_MIN_AYAHS}–{QIRAT_MAX_AYAHS} ayahs
              </div>
            </div>
          </div>

          {rangeErrorText && (
            <p role="alert" className="text-xs font-medium text-red-500">
              {rangeErrorText}
            </p>
          )}

          {/* Official Quran.com Ayah Preview */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)]">
              <span>{t.qirat.officialTextPreview}</span>
              <span className="text-[11px] font-normal text-[var(--text-muted)]">api.quran.com v4</span>
            </div>
            {previewLoading ? (
              <div className="mt-3 flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading official verses...
              </div>
            ) : previewVerses.length > 0 ? (
              <div className="mt-2.5 max-h-36 space-y-2 overflow-y-auto pr-1">
                {previewVerses.map((v) => (
                  <div key={v.verse_key} className="border-b border-[var(--border-hairline)]/60 pb-2 last:border-none">
                    <p dir="rtl" className="font-arabic-uthmani text-right text-base leading-loose text-[var(--text-primary)]">
                      {v.text_uthmani}{' '}
                      <span className="text-xs font-sans text-[var(--accent-text)]">﴿{v.verse_number}﴾</span>
                    </p>
                    {v.translations?.[0]?.text && (
                      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                        {stripHtmlTags(v.translations[0].text)}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-[var(--text-muted)]">
                Select a valid 5–10 ayah range to preview synced Arabic text.
              </p>
            )}
          </div>

          {/* Recording / File Upload Mode */}
          <div>
            <p className="text-xs font-semibold text-[var(--text-secondary)]">Recitation Format</p>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => {
                  cleanupStreams(true);
                  clearRecordedMedia();
                  setMode('audio_backdrop');
                  setMediaType('audio');
                }}
                className={`flex min-h-[48px] items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors ${
                  mode === 'audio_backdrop'
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                }`}
              >
                <Mic className="h-4 w-4 shrink-0" />
                <span>{t.qirat.modeAudioBackdrop}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  cleanupStreams(true);
                  clearRecordedMedia();
                  setMode('camera_video');
                  setMediaType('video');
                }}
                className={`flex min-h-[48px] items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors ${
                  mode === 'camera_video'
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                }`}
              >
                <Camera className="h-4 w-4 shrink-0" />
                <span>{t.qirat.modeCameraVideo}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  cleanupStreams(true);
                  clearRecordedMedia();
                  setMode('file_upload');
                }}
                className={`flex min-h-[48px] items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors ${
                  mode === 'file_upload'
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                }`}
              >
                <FileAudio className="h-4 w-4 shrink-0" />
                <span>{t.qirat.modeFileUpload}</span>
              </button>
            </div>
          </div>

          {/* Serene Backdrop Theme (always available for audio-only, hiding face cleanly) */}
          {(mode === 'audio_backdrop' || (mode === 'file_upload' && mediaType === 'audio')) && (
            <div>
              <p className="text-xs font-semibold text-[var(--text-secondary)]">{t.qirat.backdropLabel}</p>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {BACKDROPS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBackdropTheme(b.id)}
                    className={`rounded-xl border p-2 text-left text-xs transition-all ${
                      backdropTheme === b.id
                        ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/30'
                        : 'border-[var(--border-hairline)]'
                    }`}
                  >
                    <div className={`mb-1.5 h-8 w-full rounded-lg ${getBackdropStyleClasses(b.id)}`} />
                    <span className="font-medium text-[var(--text-primary)]">
                      {workspace.uiLanguage === 'bn' ? b.labelBn : b.labelEn}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Capture or File Input Surface */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4">
            {mode !== 'file_upload' ? (
              <div className="space-y-3">
                {mode === 'camera_video' && !previewObjectUrl && (
                  <video
                    ref={liveVideoRef}
                    muted
                    playsInline
                    className="mx-auto max-h-52 w-full rounded-xl bg-black object-cover"
                  />
                )}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {!isRecording ? (
                    <button
                      type="button"
                      onClick={() => void handleStartRecording()}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-primary-hover)]"
                    >
                      {mode === 'camera_video' ? <Camera className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                      {t.qirat.startRecording}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStopRecording}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-red-600 px-4 text-xs font-semibold text-white"
                    >
                      <Square className="h-4 w-4" />
                      {t.qirat.stopRecording} ({recordingSec}s)
                    </button>
                  )}

                  {mediaBlob && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-text)]">
                      <CheckCircle2 className="h-4 w-4" />
                      Ready ({(mediaBlob.size / (1024 * 1024)).toFixed(2)} MB · {mediaDurationSec}s)
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <label className="flex min-h-[56px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]">
                  <Upload className="h-4 w-4 text-[var(--accent-text)]" />
                  <span>Choose compressed MP4/WebM video or MP3/M4A/WebM audio (Max 25 MB)</span>
                  <input
                    type="file"
                    accept="video/mp4,video/webm,audio/*"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>
                {mediaBlob && (
                  <p className="text-xs font-medium text-[var(--accent-text)]">
                    Selected: {(mediaBlob.size / (1024 * 1024)).toFixed(2)} MB · ~{mediaDurationSec}s
                  </p>
                )}
              </div>
            )}

            {previewObjectUrl && (
              <div className="mt-3">
                {mediaType === 'video' ? (
                  <video src={previewObjectUrl} controls playsInline className="max-h-48 w-full rounded-xl bg-black" />
                ) : (
                  <audio src={previewObjectUrl} controls className="w-full" />
                )}
              </div>
            )}

            {fileError && (
              <p role="alert" className="mt-2 text-xs font-medium text-red-500">
                {fileError}
              </p>
            )}
          </div>

          {/* Strict Quranic Adab Pledge */}
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
            <input
              type="checkbox"
              checked={pledgeAccepted}
              onChange={(e) => setPledgeAccepted(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[var(--accent-primary)]"
            />
            <span className="text-xs leading-relaxed text-[var(--text-primary)]">
              <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-[var(--accent-text)]" />
              {t.qirat.pledgeLabel}
            </span>
          </label>

          {uploading && (
            <div className="space-y-1.5">
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="h-full bg-[var(--accent-primary)] transition-all"
                  style={{ width: `${uploadPct}%` }}
                />
              </div>
              <p className="text-right text-[11px] text-[var(--text-muted)]">Uploading {uploadPct}%</p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--border-hairline)] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            disabled={uploading}
            className="min-h-[42px] rounded-xl border border-[var(--border-hairline)] px-4 text-xs font-medium text-[var(--text-secondary)]"
          >
            {t.settings.cancel}
          </button>
          <button
            type="button"
            disabled={
              uploading || !rangeValidation.valid || !mediaBlob || !pledgeAccepted || !user || !isVerified
            }
            onClick={() => void handlePublish()}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-5 text-xs font-semibold text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
          >
            {uploading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {t.qirat.publishBtn}
          </button>
        </div>
      </div>
    </div>
  );
};
