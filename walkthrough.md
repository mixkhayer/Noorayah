# Security Summary

**Reviewed Files**: 26
**Issues Resolved**: 7

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Automatic Server Sync of Personal Data | `src/contexts/AppContext.tsx` | 228 | Signing in automatically uploaded private reading progress, bookmarks, highlights, notes, and routine logs to Firestore without explicit opt-in. | Medium | Fixed | Added an opt-in `cloudSyncEnabled` flag (defaulting to `false`) so personal workspace data stays strictly on-device or in the user's own Google Drive unless enabled in Settings. |
| Exposed Account Identifiers in UI & Errors | `src/components/QiratView.tsx` | 613 | Raw user email addresses and phone numbers were rendered in account banners and Qari profile fallbacks, and included in auth error logs. | Medium | Fixed | Applied `maskContactLabel` across account headers, replaced the Qari profile email fallback with a neutral label, and omitted account emails from auth error strings. |
| Permissive Firestore Update Rules | `firestore.rules` | 12 | Several document update paths lacked strict changed-key allowlists, ownership validation, or role boundaries between owners, reviewers, and admins. | High | Fixed | Restricted updates with explicit `affectedKeys().hasOnly(...)` allowlists, owner/admin/reviewer role checks, value range bounds, and verified-user gating, then linted and deployed the updated rules. |
| Orphaned Storage Files on Failed Upload | `src/components/QiratUploadModal.tsx` | 290 | If Firestore metadata creation failed after uploading a recitation video/audio blob, the media file remained orphaned in Firebase Storage; uploaded files also skipped duration bounds checks. | Medium | Fixed | Added `[5s, 900s]` decoded media duration validation and wrapped publish in cleanup logic calling `deleteQiratStorageObject` whenever metadata creation fails. |
| Stale Google OAuth Tokens & Incomplete Sync Merges | `src/services/driveSyncService.ts` | 48 | Expired Workspace access tokens could be reused until request failure, and Drive backup restores/merges dropped `readLater` and `errorReports` collections. | Medium | Fixed | Added pre-flight expiry checks with automatic disconnect state cleanup, preserved `readLater` and `errorReports` during Drive backup/merge, and applied merged state cleanly in `WorkspaceHubSection`. |
| Unvalidated Cache Parsing & Storage Quota Exhaustion | `src/services/quranApi.ts` | 18 | API responses lacked request timeouts, cached `localStorage` JSON lacked defensive try/catch checks, and unbounded cache entries could throw `QuotaExceededError`. | Low | Fixed | Added `AbortController` timeouts (`fetchWithTimeout`), safe JSON cache parsing with automatic corrupt-entry eviction, and `pruneLocalStorageCacheByPrefix` caps. |
| Partial Offline Downloads & App Shell Cache Deletion | `src/services/storageService.ts` | 115 | Clearing app caches could disturb Workbox precache buckets, and offline Surah downloads marked incomplete audio track sets as available offline. | Low | Fixed | Scoped cache deletion strictly to `noorayah-*` runtime caches and aborted offline Surah saving if any track download fails. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Firebase Auth & Access Control | `firestore.rules` | Enforces `isSignedIn()` and email/phone verification checks, strict document `ownerId == request.auth.uid` checks, bounded string/integer fields, and server-side rule validation on all collections. |
| Local-First Personal Privacy | `src/contexts/AppContext.tsx` | Stores reading state, bookmarks, highlights, notes, and routine logs exclusively in device storage (or user-initiated Google Drive backups) unless `cloudSyncEnabled` is explicitly enabled. |
| Google Workspace OAuth Handling | `src/services/driveSyncService.ts` | Keeps Workspace access tokens strictly in memory (never written to `localStorage`), checks token expiration timestamps with a safety buffer, and requests only user-consented scopes. |
| External API & HTML Rendering | `src/components/ReadView.tsx` | Strips external HTML footnotes/tags via `stripHtmlTags`, renders only deterministic React text/span nodes (zero raw HTML injection), and reads scholarly reliability levels solely from reviewed catalog data. |

---

## PoC Verification

### Automatic Personal Data Sync Without Explicit Consent

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unintended Cloud Data Synchronization |
| Impact | Medium |
| Affected File | `src/contexts/AppContext.tsx:228` |
| Test Scenario | Sign in with a verified account when `cloudSyncEnabled` is `false` (default) and save a new bookmark or reading location. |

#### How It Was Fixed
Added an explicit `cloudSyncEnabled` boolean defaulting to `false` across workspace initialization and cloud-merge helpers, gating both initial Firestore reads/merges and debounced background writes behind `workspace.cloudSyncEnabled`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | User signs in via `AuthModal` or saves a bookmark/note in `ReadView` | State updates locally via `storageService.saveWorkspace` |
| 2 | Debounced cloud sync effect runs in `AppContext.tsx` | Checks `if (!user || !isVerified || !workspace.cloudSyncEnabled) return;` |
| 3 | Single-item cloud write helpers (`toggleBookmark`, `saveAyahNote`, `setHighlight`, `setAyahStudyStatus`) run | Guard `if (user && isVerified && workspaceRef.current.cloudSyncEnabled)` short-circuits before calling Firestore |
| 4 | Final result | **Handled Safely** — personal reading data remains local/Drive-only until the user opts in via Settings |

#### Conclusion
**Fix Verified** - Verified sign-ins and personal workspace edits no longer send personal reading data to Firestore unless the user explicitly enables Cloud Sync.

---

### Unauthorized Role Escalation on Qari Profile Documents

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Field-Level Access Control in Security Rules |
| Impact | High |
| Affected File | `firestore.rules` |
| Test Scenario | An authenticated non-admin user submits an `update` request to `/qiratProfiles/{uid}` setting `isVerifiedReviewer: true` or `isVerifiedQari: true`. |

#### How It Was Fixed
Restricted self-updates on `/qiratProfiles/{uid}` in `firestore.rules` so owners may only modify profile bio/display fields (`displayName`, `bio`, `updatedAt`) or safe aggregate view/upload increments, while verification flags (`isVerifiedQari`, `isVerifiedReviewer`) are reserved exclusively for verified admin accounts (`isBootstrapAdmin()`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Client sends `updateDoc` targeting `qiratProfiles/{uid}` with `{ isVerifiedReviewer: true }` | Request reaches Firestore security evaluation |
| 2 | Rules check `isBootstrapAdmin()` vs owner self-update branch | Non-admin fails admin check and enters owner branch |
| 3 | Owner branch enforces `request.resource.data.diff(resource.data).affectedKeys().hasOnly(['displayName', 'bio', 'updatedAt', 'totalUploads', 'totalViews'])` and preserves unchanged verification booleans | `isVerifiedReviewer` is outside allowed keys |
| 4 | Final result | **Blocked by Firestore Rules** |

#### Conclusion
**Fix Verified** - Non-admin accounts cannot self-assign `isVerifiedQari` or `isVerifiedReviewer` badges through direct Firestore writes.

---

### Orphaned Storage Media After Failed Recitation Publish

#### Summary
| Field | Value |
|---|---|
| Issue Type | Uncleaned File Upload on Failed Metadata Write |
| Impact | Medium |
| Affected File | `src/components/QiratUploadModal.tsx:318` |
| Test Scenario | User uploads a valid audio/video recitation file to Firebase Storage, then the subsequent `createQiratVideoDoc` Firestore transaction fails (e.g., network drop or rejected rule). |

#### How It Was Fixed
Tracked the uploaded download URL in `uploadedUrl` and added an automatic rollback call to `deleteQiratStorageObject(uploadedUrl)` in the `catch` block whenever Firestore document creation throws, alongside pre-upload `[5s, 900s]` duration validation.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `handleFileChange` or `MediaRecorder.onstop` inspects media duration | Rejects clips outside `[5s, 900s]` before upload starts |
| 2 | `handlePublish` uploads blob via `uploadQiratMediaToStorage` and stores `uploadedUrl` | Media upload completes |
| 3 | `createQiratVideoDoc` throws an error during Firestore write | Execution enters `catch (err)` block |
| 4 | `if (uploadedUrl) await deleteQiratStorageObject(uploadedUrl)` runs | Orphaned Storage object is deleted cleanly |

#### Conclusion
**Fix Verified** - Failed recitation publishes automatically clean up the uploaded Storage media instead of leaving orphaned files.
