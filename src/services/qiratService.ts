import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from './firebase';
import type {
  QiratBackdropTheme,
  QiratComment,
  QiratMistakeReport,
  QiratModerationStatus,
  QiratProfile,
  QiratReviewerNote,
  QiratVideo,
} from '../types/quran';
import {
  QIRAT_MAX_DURATION_SEC,
  QIRAT_MIN_DURATION_SEC,
  validateQiratAyahRange,
  validateQiratMediaFile,
} from '../utils/qiratHelpers';

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function mapVideoDoc(id: string, data: Record<string, unknown>): QiratVideo {
  return {
    id,
    ownerId: String(data.ownerId || ''),
    qariName: String(data.qariName || 'Qari'),
    surahId: Number(data.surahId || 1),
    surahName: String(data.surahName || ''),
    startAyah: Number(data.startAyah || 1),
    endAyah: Number(data.endAyah || 5),
    mediaType: data.mediaType === 'audio' ? 'audio' : 'video',
    mediaUrl: String(data.mediaUrl || ''),
    backdropTheme: (data.backdropTheme as QiratBackdropTheme) || 'ayah_focus',
    durationSec: Number(data.durationSec || 30),
    status: (data.status as QiratModerationStatus) || 'active',
    voiceRatingSum: Number(data.voiceRatingSum || 0),
    voiceRatingCount: Number(data.voiceRatingCount || 0),
    correctnessRatingSum: Number(data.correctnessRatingSum || 0),
    correctnessRatingCount: Number(data.correctnessRatingCount || 0),
    viewsCount: Number(data.viewsCount || 0),
    completionsCount: Number(data.completionsCount || 0),
    likesCount: Number(data.likesCount || 0),
    sharesCount: Number(data.sharesCount || 0),
    mistakesCount: Number(data.mistakesCount || 0),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapProfileDoc(ownerId: string, data: Record<string, unknown>): QiratProfile {
  return {
    ownerId,
    displayName: String(data.displayName || 'Qari'),
    bio: String(data.bio || ''),
    isVerifiedQari: Boolean(data.isVerifiedQari),
    isVerifiedReviewer: Boolean(data.isVerifiedReviewer),
    followersCount: Number(data.followersCount || 0),
    totalViews: Number(data.totalViews || 0),
    totalUploads: Number(data.totalUploads || 0),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export async function uploadQiratMediaToStorage(
  uid: string,
  videoId: string,
  file: Blob,
  mimeType: string,
  onProgress?: (pct: number) => void
): Promise<string> {
  const validation = validateQiratMediaFile({ size: file.size, type: mimeType });
  if (!validation.valid) {
    throw new Error(
      validation.reason === 'FILE_TOO_LARGE'
        ? 'Media file exceeds the 25 MB limit. Please trim or compress the recording.'
        : 'Only standard video or audio recordings are supported.'
    );
  }
  const ext = mimeType.includes('mp4')
    ? 'mp4'
    : mimeType.includes('webm')
    ? 'webm'
    : mimeType.includes('mpeg') || mimeType.includes('mp3')
    ? 'mp3'
    : 'bin';

  const storageRef = ref(storage, `qirat/${uid}/${videoId}.${ext}`);
  const task = uploadBytesResumable(storageRef, file, {
    contentType: mimeType,
    cacheControl: 'public, max-age=31536000',
  });

  await new Promise<void>((resolve, reject) => {
    task.on(
      'state_changed',
      (snap) => {
        if (onProgress && snap.totalBytes > 0) {
          onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
        }
      },
      (err) => reject(err),
      () => resolve()
    );
  });

  return getDownloadURL(task.snapshot.ref);
}

export async function deleteQiratStorageObject(mediaUrl: string): Promise<void> {
  if (!mediaUrl || !mediaUrl.startsWith('https://')) return;
  try {
    await deleteObject(ref(storage, mediaUrl));
  } catch {
    // Ignore cleanup errors for missing or non-Storage URLs
  }
}

export async function ensureQiratProfile(
  uid: string,
  fallbackDisplayName: string
): Promise<QiratProfile> {
  const path = `qiratProfiles/${uid}`;
  const docRef = doc(db, 'qiratProfiles', uid);
  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      return mapProfileDoc(uid, snap.data());
    }
    const cleanName = (fallbackDisplayName || 'Qari').trim().slice(0, 60) || 'Qari';
    await setDoc(docRef, {
      ownerId: uid,
      displayName: cleanName,
      bio: '',
      isVerifiedQari: false,
      isVerifiedReviewer: false,
      followersCount: 0,
      totalViews: 0,
      totalUploads: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      ownerId: uid,
      displayName: cleanName,
      bio: '',
      isVerifiedQari: false,
      isVerifiedReviewer: false,
      followersCount: 0,
      totalViews: 0,
      totalUploads: 0,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchQiratProfile(uid: string): Promise<QiratProfile | null> {
  const path = `qiratProfiles/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'qiratProfiles', uid));
    if (!snap.exists()) return null;
    return mapProfileDoc(uid, snap.data());
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function fetchProfilesForUids(uids: string[]): Promise<Record<string, QiratProfile>> {
  const uniqueUids = Array.from(
    new Set(uids.filter((id) => Boolean(id) && !id.startsWith('showcase_')))
  ).slice(0, 50);
  if (uniqueUids.length === 0) return {};

  const entries = await Promise.all(
    uniqueUids.map(async (uid) => {
      try {
        const snap = await getDoc(doc(db, 'qiratProfiles', uid));
        return snap.exists() ? ([uid, mapProfileDoc(uid, snap.data())] as const) : null;
      } catch {
        return null;
      }
    })
  );

  const result: Record<string, QiratProfile> = {};
  for (const item of entries) {
    if (item) result[item[0]] = item[1];
  }
  return result;
}

export async function fetchAdminQiratProfiles(): Promise<Record<string, QiratProfile>> {
  const path = 'qiratProfiles';
  try {
    const snap = await getDocs(query(collection(db, 'qiratProfiles'), limit(100)));
    const result: Record<string, QiratProfile> = {};
    snap.forEach((d) => {
      result[d.id] = mapProfileDoc(d.id, d.data());
    });
    return result;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateQiratProfileBio(
  uid: string,
  displayName: string,
  bio: string
): Promise<void> {
  const path = `qiratProfiles/${uid}`;
  try {
    const docRef = doc(db, 'qiratProfiles', uid);
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      await ensureQiratProfile(uid, displayName);
    }
    await updateDoc(docRef, {
      displayName: displayName.trim().slice(0, 60) || 'Qari',
      bio: bio.trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createQiratVideoDoc(input: {
  videoId: string;
  ownerId: string;
  qariName: string;
  surahId: number;
  surahName: string;
  surahVersesCount: number;
  startAyah: number;
  endAyah: number;
  mediaType: 'video' | 'audio';
  mediaUrl: string;
  backdropTheme: QiratBackdropTheme;
  durationSec: number;
}): Promise<QiratVideo> {
  const rangeCheck = validateQiratAyahRange(input.startAyah, input.endAyah, input.surahVersesCount);
  if (!rangeCheck.valid) {
    throw new Error('Recitation must cover between 5 and 10 consecutive ayahs.');
  }
  const safeDuration = Math.min(
    QIRAT_MAX_DURATION_SEC,
    Math.max(QIRAT_MIN_DURATION_SEC, Math.round(input.durationSec))
  );
  const cleanQariName = input.qariName.trim().slice(0, 60) || 'Qari';
  const cleanSurahName = input.surahName.trim().slice(0, 100) || `Surah ${input.surahId}`;

  await ensureQiratProfile(input.ownerId, cleanQariName);

  const path = `qiratVideos/${input.videoId}`;
  try {
    await runTransaction(db, async (tx) => {
      const videoRef = doc(db, 'qiratVideos', input.videoId);
      const profileRef = doc(db, 'qiratProfiles', input.ownerId);
      const profSnap = await tx.get(profileRef);

      tx.set(videoRef, {
        ownerId: input.ownerId,
        qariName: cleanQariName,
        surahId: input.surahId,
        surahName: cleanSurahName,
        startAyah: input.startAyah,
        endAyah: input.endAyah,
        mediaType: input.mediaType,
        mediaUrl: input.mediaUrl,
        backdropTheme: input.backdropTheme,
        durationSec: safeDuration,
        status: 'active',
        voiceRatingSum: 0,
        voiceRatingCount: 0,
        correctnessRatingSum: 0,
        correctnessRatingCount: 0,
        viewsCount: 0,
        completionsCount: 0,
        likesCount: 0,
        sharesCount: 0,
        mistakesCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (profSnap.exists()) {
        const currentUploads = Number(profSnap.data().totalUploads || 0);
        tx.update(profileRef, {
          totalUploads: currentUploads + 1,
          updatedAt: serverTimestamp(),
        });
      }
    });

    const now = new Date().toISOString();
    return {
      id: input.videoId,
      ownerId: input.ownerId,
      qariName: cleanQariName,
      surahId: input.surahId,
      surahName: cleanSurahName,
      startAyah: input.startAyah,
      endAyah: input.endAyah,
      mediaType: input.mediaType,
      mediaUrl: input.mediaUrl,
      backdropTheme: input.backdropTheme,
      durationSec: safeDuration,
      status: 'active',
      voiceRatingSum: 0,
      voiceRatingCount: 0,
      correctnessRatingSum: 0,
      correctnessRatingCount: 0,
      viewsCount: 0,
      completionsCount: 0,
      likesCount: 0,
      sharesCount: 0,
      mistakesCount: 0,
      createdAt: now,
      updatedAt: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteQiratVideo(video: QiratVideo): Promise<void> {
  const path = `qiratVideos/${video.id}`;
  try {
    await runTransaction(db, async (tx) => {
      const videoRef = doc(db, 'qiratVideos', video.id);
      const profileRef = doc(db, 'qiratProfiles', video.ownerId);
      const [videoSnap, profSnap] = await Promise.all([tx.get(videoRef), tx.get(profileRef)]);
      if (!videoSnap.exists()) return;
      tx.delete(videoRef);
      if (profSnap.exists()) {
        const curUploads = Number(profSnap.data().totalUploads || 0);
        tx.update(profileRef, {
          totalUploads: Math.max(0, curUploads - 1),
          updatedAt: serverTimestamp(),
        });
      }
    });
    await deleteQiratStorageObject(video.mediaUrl);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchQiratFeedVideos(includeFlagged: boolean = true): Promise<QiratVideo[]> {
  const path = 'qiratVideos';
  try {
    const statuses: QiratModerationStatus[] = includeFlagged ? ['active', 'flagged'] : ['active'];
    const q = query(
      collection(db, 'qiratVideos'),
      where('status', 'in', statuses),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapVideoDoc(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function submitQiratRating(
  videoId: string,
  uid: string,
  voiceRating: number,
  correctnessRating: number
): Promise<{
  voiceRatingSum: number;
  voiceRatingCount: number;
  correctnessRatingSum: number;
  correctnessRatingCount: number;
}> {
  const safeVoice = Math.min(5, Math.max(1, Math.round(voiceRating)));
  const safeCorrectness = Math.min(5, Math.max(1, Math.round(correctnessRating)));
  const ratingPath = `qiratVideos/${videoId}/ratings/${uid}`;

  try {
    return await runTransaction(db, async (tx) => {
      const videoRef = doc(db, 'qiratVideos', videoId);
      const ratingRef = doc(db, 'qiratVideos', videoId, 'ratings', uid);

      const [videoSnap, ratingSnap] = await Promise.all([tx.get(videoRef), tx.get(ratingRef)]);
      if (!videoSnap.exists()) {
        throw new Error('Recitation not found.');
      }
      const v = videoSnap.data();
      let voiceSum = Number(v.voiceRatingSum || 0);
      let voiceCount = Number(v.voiceRatingCount || 0);
      let corrSum = Number(v.correctnessRatingSum || 0);
      let corrCount = Number(v.correctnessRatingCount || 0);

      if (ratingSnap.exists()) {
        const old = ratingSnap.data();
        voiceSum = voiceSum - Number(old.voiceRating || 0) + safeVoice;
        corrSum = corrSum - Number(old.correctnessRating || 0) + safeCorrectness;
        tx.update(ratingRef, {
          voiceRating: safeVoice,
          correctnessRating: safeCorrectness,
          updatedAt: serverTimestamp(),
        });
      } else {
        voiceSum += safeVoice;
        voiceCount += 1;
        corrSum += safeCorrectness;
        corrCount += 1;
        tx.set(ratingRef, {
          ownerId: uid,
          videoId,
          voiceRating: safeVoice,
          correctnessRating: safeCorrectness,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(videoRef, {
        voiceRatingSum: voiceSum,
        voiceRatingCount: voiceCount,
        correctnessRatingSum: corrSum,
        correctnessRatingCount: corrCount,
        updatedAt: serverTimestamp(),
      });

      return {
        voiceRatingSum: voiceSum,
        voiceRatingCount: voiceCount,
        correctnessRatingSum: corrSum,
        correctnessRatingCount: corrCount,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, ratingPath);
  }
}

export async function toggleQiratLike(
  videoId: string,
  uid: string
): Promise<{ liked: boolean; likesCount: number }> {
  const likePath = `qiratVideos/${videoId}/likes/${uid}`;
  try {
    return await runTransaction(db, async (tx) => {
      const videoRef = doc(db, 'qiratVideos', videoId);
      const likeRef = doc(db, 'qiratVideos', videoId, 'likes', uid);
      const [videoSnap, likeSnap] = await Promise.all([tx.get(videoRef), tx.get(likeRef)]);
      if (!videoSnap.exists()) throw new Error('Recitation not found.');
      const currentLikes = Number(videoSnap.data().likesCount || 0);
      if (likeSnap.exists()) {
        const nextCount = Math.max(0, currentLikes - 1);
        tx.delete(likeRef);
        tx.update(videoRef, { likesCount: nextCount, updatedAt: serverTimestamp() });
        return { liked: false, likesCount: nextCount };
      }
      const nextCount = currentLikes + 1;
      tx.set(likeRef, { ownerId: uid, videoId, createdAt: serverTimestamp() });
      tx.update(videoRef, { likesCount: nextCount, updatedAt: serverTimestamp() });
      return { liked: true, likesCount: nextCount };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, likePath);
  }
}

export async function checkUserLikedVideo(videoId: string, uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'qiratVideos', videoId, 'likes', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function recordQiratMetric(
  videoId: string,
  qariOwnerId: string,
  metric: 'view' | 'completion' | 'share'
): Promise<void> {
  const path = `qiratVideos/${videoId}`;
  try {
    const videoRef = doc(db, 'qiratVideos', videoId);
    const field =
      metric === 'view' ? 'viewsCount' : metric === 'completion' ? 'completionsCount' : 'sharesCount';
    await updateDoc(videoRef, {
      [field]: increment(1),
      updatedAt: serverTimestamp(),
    });
    if (metric === 'view' && qariOwnerId) {
      const profRef = doc(db, 'qiratProfiles', qariOwnerId);
      const profSnap = await getDoc(profRef);
      if (profSnap.exists()) {
        await updateDoc(profRef, {
          totalViews: increment(1),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch {
    // Non-blocking telemetry failure should not interrupt playback
  }
}

export async function fetchVideoComments(videoId: string): Promise<QiratComment[]> {
  const path = `qiratVideos/${videoId}/comments`;
  try {
    const q = query(
      collection(db, 'qiratVideos', videoId, 'comments'),
      where('status', 'in', ['active', 'flagged']),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || ''),
          videoId: String(data.videoId || videoId),
          authorName: String(data.authorName || 'Member'),
          text: String(data.text || ''),
          status: (data.status as QiratModerationStatus) || 'active',
          createdAt: toIsoString(data.createdAt),
        };
      })
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function postQiratComment(
  videoId: string,
  uid: string,
  authorName: string,
  text: string
): Promise<QiratComment> {
  const cleanText = text.trim().slice(0, 500);
  if (!cleanText) throw new Error('Comment cannot be empty.');
  const commentId = `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `qiratVideos/${videoId}/comments/${commentId}`;
  try {
    await setDoc(doc(db, 'qiratVideos', videoId, 'comments', commentId), {
      ownerId: uid,
      videoId,
      authorName: authorName.trim().slice(0, 60) || 'Member',
      text: cleanText,
      status: 'active',
      createdAt: serverTimestamp(),
    });
    return {
      id: commentId,
      ownerId: uid,
      videoId,
      authorName: authorName.trim().slice(0, 60) || 'Member',
      text: cleanText,
      status: 'active',
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function flagQiratComment(videoId: string, commentId: string): Promise<void> {
  const path = `qiratVideos/${videoId}/comments/${commentId}`;
  try {
    await updateDoc(doc(db, 'qiratVideos', videoId, 'comments', commentId), {
      status: 'flagged',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function moderateQiratComment(
  videoId: string,
  commentId: string,
  status: QiratModerationStatus
): Promise<void> {
  const path = `qiratVideos/${videoId}/comments/${commentId}`;
  try {
    await updateDoc(doc(db, 'qiratVideos', videoId, 'comments', commentId), { status });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function submitMistakeReport(
  videoId: string,
  uid: string,
  ayahNumber: number,
  timestampSec: number,
  description: string
): Promise<QiratMistakeReport> {
  const cleanDesc = description.trim().slice(0, 600);
  if (cleanDesc.length < 5) {
    throw new Error('Please provide at least 5 characters describing the recitation mistake.');
  }
  const safeAyah = Math.min(286, Math.max(1, Math.floor(ayahNumber)));
  const safeTime = Math.min(900, Math.max(0, Math.floor(timestampSec)));
  const reportId = `mr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `qiratVideos/${videoId}/mistakeReports/${reportId}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'qiratVideos', videoId, 'mistakeReports', reportId), {
      ownerId: uid,
      videoId,
      ayahNumber: safeAyah,
      timestampSec: safeTime,
      description: cleanDesc,
      status: 'open',
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'qiratVideos', videoId), {
      mistakesCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return {
      id: reportId,
      ownerId: uid,
      videoId,
      ayahNumber: safeAyah,
      timestampSec: safeTime,
      description: cleanDesc,
      status: 'open',
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchMistakeReports(videoId: string): Promise<QiratMistakeReport[]> {
  const path = `qiratVideos/${videoId}/mistakeReports`;
  try {
    const q = query(collection(db, 'qiratVideos', videoId, 'mistakeReports'), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || ''),
        videoId: String(data.videoId || videoId),
        ayahNumber: Number(data.ayahNumber || 1),
        timestampSec: Number(data.timestampSec || 0),
        description: String(data.description || ''),
        status: (data.status as 'open' | 'resolved' | 'dismissed') || 'open',
        createdAt: toIsoString(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateMistakeReportStatus(
  videoId: string,
  reportId: string,
  status: 'open' | 'resolved' | 'dismissed'
): Promise<void> {
  const path = `qiratVideos/${videoId}/mistakeReports/${reportId}`;
  try {
    await updateDoc(doc(db, 'qiratVideos', videoId, 'mistakeReports', reportId), { status });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchReviewerNotes(videoId: string): Promise<QiratReviewerNote[]> {
  const path = `qiratVideos/${videoId}/reviewerNotes`;
  try {
    const q = query(
      collection(db, 'qiratVideos', videoId, 'reviewerNotes'),
      where('videoId', '==', videoId),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || ''),
        reviewerName: String(data.reviewerName || 'Verified Reviewer'),
        videoId: String(data.videoId || videoId),
        ayahNumber: Number(data.ayahNumber || 1),
        timestampSec: Number(data.timestampSec || 0),
        note: String(data.note || ''),
        createdAt: toIsoString(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addReviewerNote(
  videoId: string,
  uid: string,
  reviewerName: string,
  ayahNumber: number,
  timestampSec: number,
  note: string
): Promise<QiratReviewerNote> {
  const cleanNote = note.trim().slice(0, 800);
  if (cleanNote.length < 5) {
    throw new Error('Correction note must be at least 5 characters.');
  }
  const safeAyah = Math.min(286, Math.max(1, Math.floor(ayahNumber)));
  const safeTime = Math.min(900, Math.max(0, Math.floor(timestampSec)));
  const noteId = `rn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `qiratVideos/${videoId}/reviewerNotes/${noteId}`;

  try {
    await setDoc(doc(db, 'qiratVideos', videoId, 'reviewerNotes', noteId), {
      ownerId: uid,
      reviewerName: reviewerName.trim().slice(0, 60) || 'Verified Reviewer',
      videoId,
      ayahNumber: safeAyah,
      timestampSec: safeTime,
      note: cleanNote,
      createdAt: serverTimestamp(),
    });
    return {
      id: noteId,
      ownerId: uid,
      reviewerName: reviewerName.trim().slice(0, 60) || 'Verified Reviewer',
      videoId,
      ayahNumber: safeAyah,
      timestampSec: safeTime,
      note: cleanNote,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchUserFollowIds(uid: string): Promise<string[]> {
  const path = 'qiratFollows';
  try {
    const q = query(collection(db, 'qiratFollows'), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => String(d.data().qariId || '')).filter(Boolean);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function toggleFollowQari(followerUid: string, qariId: string): Promise<boolean> {
  const followId = `${followerUid}_${qariId}`;
  const path = `qiratFollows/${followId}`;
  try {
    return await runTransaction(db, async (tx) => {
      const followRef = doc(db, 'qiratFollows', followId);
      const profRef = doc(db, 'qiratProfiles', qariId);
      const [followSnap, profSnap] = await Promise.all([tx.get(followRef), tx.get(profRef)]);
      if (followSnap.exists()) {
        tx.delete(followRef);
        if (profSnap.exists()) {
          const cur = Number(profSnap.data().followersCount || 0);
          tx.update(profRef, {
            followersCount: Math.max(0, cur - 1),
            updatedAt: serverTimestamp(),
          });
        }
        return false;
      }
      tx.set(followRef, {
        ownerId: followerUid,
        qariId,
        createdAt: serverTimestamp(),
      });
      if (profSnap.exists()) {
        const cur = Number(profSnap.data().followersCount || 0);
        tx.update(profRef, {
          followersCount: cur + 1,
          updatedAt: serverTimestamp(),
        });
      }
      return true;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchBlockedUserIds(uid: string): Promise<string[]> {
  const path = `users/${uid}/blockedUsers`;
  try {
    const q = query(
      collection(db, 'users', uid, 'blockedUsers'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.id);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function blockQariUser(uid: string, blockedUserId: string): Promise<void> {
  const path = `users/${uid}/blockedUsers/${blockedUserId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'blockedUsers', blockedUserId), {
      ownerId: uid,
      blockedUserId,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function unblockQariUser(uid: string, blockedUserId: string): Promise<void> {
  const path = `users/${uid}/blockedUsers/${blockedUserId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'blockedUsers', blockedUserId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function moderateVideoStatus(
  videoId: string,
  status: QiratModerationStatus
): Promise<void> {
  const path = `qiratVideos/${videoId}`;
  try {
    await updateDoc(doc(db, 'qiratVideos', videoId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function setProfileVerification(
  targetUid: string,
  patch: { isVerifiedQari?: boolean; isVerifiedReviewer?: boolean }
): Promise<void> {
  const path = `qiratProfiles/${targetUid}`;
  try {
    const profRef = doc(db, 'qiratProfiles', targetUid);
    const snap = await getDoc(profRef);
    if (!snap.exists()) {
      throw new Error('Qari profile does not exist yet for this user ID.');
    }
    const existingData = snap.data();
    await updateDoc(profRef, {
      isVerifiedQari: patch.isVerifiedQari ?? Boolean(existingData.isVerifiedQari),
      isVerifiedReviewer: patch.isVerifiedReviewer ?? Boolean(existingData.isVerifiedReviewer),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}
