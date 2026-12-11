# Noorayah Firestore Security Specification

## 1. Data Invariants
1. Every document in `/users/{userId}` and its subcollections (`bookmarks`, `highlights`, `notes`, `readLater`, `routineLogs`, `errorReports`, `blockedUsers`) belongs strictly to `userId` (`ownerId == request.auth.uid == userId`), and personal workspace sync to Firestore is strictly opt-in (`cloudSyncEnabled`).
2. Only verified accounts (`email_verified == true` or verified `phone_number`) may create or mutate cloud sync or Qirat community documents.
3. No non-admin user may self-assign `isVerifiedQari`, `isVerifiedReviewer`, or admin roles in `/qiratProfiles/{userId}` or `/admins/{userId}`.
4. Every Qirat upload must strictly span **5 to 10 ayahs** (`endAyah >= startAyah && (endAyah - startAyah + 1) >= 5 && (endAyah - startAyah + 1) <= 10`) and start with `status == 'active'` and zeroed engagement counters.
5. Follow, like, and rating counter mutations on `/qiratProfiles/{userId}` and `/qiratVideos/{videoId}` are bounded to +/-1 and tied via `exists`/`existsAfter` to the caller's `/qiratFollows/{uid}_{qariId}`, `/likes/{uid}`, or `/ratings/{uid}` document.
6. Verified Reviewer notes (`/qiratVideos/{videoId}/reviewerNotes/{noteId}`) may only be authored by users whose `/qiratProfiles/{uid}.isVerifiedReviewer == true` or admins.
7. Immutable fields (`ownerId`, `createdAt`, `videoId`, `verseKey`, `surahId`, `ayahNumber`, `dateKey`) cannot be modified after creation.
8. Server timestamps (`request.time`) are enforced for `createdAt` on create and `updatedAt` on create/update.
9. All string lengths, integer bounds, enum values, URL prefixes, and document IDs are strictly validated to prevent injection or resource exhaustion.

## 2. The "Dirty Dozen" Adversarial Payloads
1. Unauthenticated read/write to `/users/uid1` or create on `/qiratVideos/v1`.
2. Unverified email user (`email_verified: false`, no phone) attempting to upload a Qirat video or post a rating.
3. Cross-user read/list/write: `uid2` attempting to read `/users/uid1/notes/note1` or `/users/uid1/blockedUsers/b1`.
4. Identity spoofing: `uid1` creating `/qiratVideos/v1` with `ownerId: "uid2"`.
5. Privilege escalation: `uid1` creating `/qiratProfiles/uid1` with `isVerifiedReviewer: true` or `isVerifiedQari: true`.
6. Ayah range policy bypass: `uid1` creating `/qiratVideos/v1` with `startAyah: 1, endAyah: 2` (< 5 ayahs) or `endAyah: 15` (> 10 ayahs).
7. Counter tampering on upload: `uid1` uploading a Qirat video with pre-seeded `likesCount: 9999` or `correctnessRatingSum: 500`.
8. Reviewer note impersonation: regular user without `isVerifiedReviewer` attempting to write to `/qiratVideos/v1/reviewerNotes/n1`.
9. Rating bounds abuse: viewer submitting `voiceRating: 10` or `correctnessRating: 0` (outside 1..5).
10. Client timestamp tampering (`createdAt` or `updatedAt` forged instead of `request.time`).
11. Terminal moderation lock bypass: creator trying to flip `status` from `'removed'` back to `'active'`.
12. Shadow field injection: adding extra unexpected fields like `isAdmin: true` or `donationUrl` on any document.
