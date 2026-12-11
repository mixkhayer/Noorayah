import { authorizeWorkspaceScopes, getAccessToken, invalidateAccessToken } from './firebase';
import {
  buildDriveBackupPayload,
  DRIVE_SYNC_FILE_NAME,
  mergeGuestAndCloudWorkspaces,
  parseDriveBackupPayload,
} from '../utils/quranHelpers';
import type {
  DriveBackupFile,
  DriveBackupSummary,
  GuestWorkspace,
} from '../types/quran';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const DRIVE_SYNC_META_KEY = 'noorayah_drive_sync_meta_v1';
const DRIVE_FOLDER_NAME = 'Noorayah Backups';

const SCOPE_DRIVE_FILE = 'https://www.googleapis.com/auth/drive.file';
const SCOPE_DRIVE_READONLY = 'https://www.googleapis.com/auth/drive.readonly';

function assertOnlineForDrive(): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('You appear to be offline. Connect to the internet to sync with Google Drive.');
  }
}

async function requireDriveToken(requiredScopes: string[]): Promise<string> {
  assertOnlineForDrive();
  let token = getAccessToken();
  if (!token) {
    token = await authorizeWorkspaceScopes(requiredScopes);
  }
  if (!token) {
    throw new Error('Google sign-in is required to sync backups with Google Drive.');
  }
  return token;
}

async function driveFetchWithRetry(
  url: string,
  init: RequestInit,
  requiredScopes: string[]
): Promise<Response> {
  assertOnlineForDrive();
  let token = await requireDriveToken(requiredScopes);

  const runFetch = async (bearer: string): Promise<Response> => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? window.setTimeout(() => controller.abort(), 20_000) : null;
    try {
      return await fetch(url, {
        ...init,
        signal: controller?.signal,
        headers: {
          Authorization: `Bearer ${bearer}`,
          ...(init.headers || {}),
        },
      });
    } finally {
      if (timer !== null) window.clearTimeout(timer);
    }
  };

  let res = await runFetch(token);

  if (res.status === 401 || res.status === 403) {
    invalidateAccessToken();
    const refreshedToken = await authorizeWorkspaceScopes(requiredScopes);
    if (!refreshedToken) {
      throw new Error('Permission is required to access Google Drive.');
    }
    res = await runFetch(refreshedToken);
  }

  return res;
}

async function driveJsonFetch<T>(url: string, init: RequestInit, requiredScopes: string[]): Promise<T> {
  const res = await driveFetchWithRetry(url, init, requiredScopes);

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const msg = errBody?.error?.message || `Google Drive request failed (${res.status}).`;
    throw new Error(msg);
  }

  if (res.status === 204) {
    return {} as T;
  }
  return res.json() as Promise<T>;
}

async function driveTextFetch(url: string, requiredScopes: string[]): Promise<string> {
  const res = await driveFetchWithRetry(url, { method: 'GET' }, requiredScopes);
  if (!res.ok) {
    throw new Error(`Could not download Drive backup (${res.status}).`);
  }
  return res.text();
}

async function ensureNoorayahFolder(): Promise<string | null> {
  try {
    const q = encodeURIComponent(
      `name = '${DRIVE_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
    );
    const parsed = await driveJsonFetch<{ files?: Array<{ id: string }> }>(
      `${DRIVE_API_BASE}/files?q=${q}&fields=files(id,name)&pageSize=1`,
      { method: 'GET' },
      [SCOPE_DRIVE_FILE]
    );
    if (parsed.files && parsed.files[0]?.id) {
      return parsed.files[0].id;
    }

    const created = await driveJsonFetch<{ id?: string }>(
      `${DRIVE_API_BASE}/files?fields=id`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: DRIVE_FOLDER_NAME,
          mimeType: 'application/vnd.google-apps.folder',
        }),
      },
      [SCOPE_DRIVE_FILE]
    );
    return created.id || null;
  } catch {
    // Fall back to Drive root if folder lookup fails
  }
  return null;
}

export const driveSyncService = {
  getLastSyncMeta(): DriveBackupSummary | null {
    try {
      const raw = window.localStorage.getItem(DRIVE_SYNC_META_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as DriveBackupSummary;
    } catch {
      return null;
    }
  },

  saveLastSyncMeta(summary: DriveBackupSummary | null): void {
    try {
      if (!summary) {
        window.localStorage.removeItem(DRIVE_SYNC_META_KEY);
      } else {
        window.localStorage.setItem(DRIVE_SYNC_META_KEY, JSON.stringify(summary));
      }
    } catch {
      // Ignore storage quota issues
    }
  },

  async listBackups(): Promise<DriveBackupFile[]> {
    const q = encodeURIComponent(
      "name contains 'noorayah' and mimeType != 'application/vnd.google-apps.folder' and trashed = false"
    );
    const data = await driveJsonFetch<{
      files?: Array<{ id: string; name: string; modifiedTime?: string; size?: string }>;
    }>(
      `${DRIVE_API_BASE}/files?q=${q}&fields=files(id,name,modifiedTime,size)&orderBy=modifiedTime desc&pageSize=15`,
      { method: 'GET' },
      [SCOPE_DRIVE_FILE, SCOPE_DRIVE_READONLY]
    );

    return (data.files || []).map((f) => ({
      id: f.id,
      name: f.name,
      modifiedTime: f.modifiedTime,
      sizeBytes: f.size ? Number(f.size) : undefined,
      kind: f.name === DRIVE_SYNC_FILE_NAME ? 'sync' : 'snapshot',
    }));
  },

  async syncWorkspaceToDrive(
    workspace: GuestWorkspace,
    options: { fileId?: string; asSnapshot?: boolean } = {}
  ): Promise<{ file: DriveBackupFile; summary: DriveBackupSummary; mergedWorkspace?: GuestWorkspace }> {
    await requireDriveToken([SCOPE_DRIVE_FILE]);

    let targetFileId = options.fileId;
    let remoteModifiedTime: string | undefined;
    const fileName = options.asSnapshot
      ? `noorayah-backup-${new Date().toISOString().slice(0, 10)}.json`
      : DRIVE_SYNC_FILE_NAME;

    if (!options.asSnapshot && !targetFileId) {
      const q = encodeURIComponent(
        `name = '${DRIVE_SYNC_FILE_NAME}' and trashed = false`
      );
      try {
        const found = await driveJsonFetch<{
          files?: Array<{ id: string; modifiedTime?: string }>;
        }>(
          `${DRIVE_API_BASE}/files?q=${q}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc&pageSize=1`,
          { method: 'GET' },
          [SCOPE_DRIVE_FILE]
        );
        if (found.files?.[0]?.id) {
          targetFileId = found.files[0].id;
          remoteModifiedTime = found.files[0].modifiedTime;
        }
      } catch {
        // Proceed cleanly to create if search fails
      }
    }

    // If another device wrote to the sync file more recently than our last recorded sync, merge first
    let workspaceToUpload = workspace;
    let mergedWorkspace: GuestWorkspace | undefined;
    if (!options.asSnapshot && targetFileId && remoteModifiedTime) {
      const lastMeta = this.getLastSyncMeta();
      const lastLocalSyncedMs = lastMeta?.syncedAt ? Date.parse(lastMeta.syncedAt) : 0;
      const remoteMs = Date.parse(remoteModifiedTime);
      if (Number.isFinite(remoteMs) && remoteMs > lastLocalSyncedMs + 2000) {
        try {
          const remoteRaw = await driveTextFetch(
            `${DRIVE_API_BASE}/files/${encodeURIComponent(targetFileId)}?alt=media`,
            [SCOPE_DRIVE_FILE, SCOPE_DRIVE_READONLY]
          );
          const remoteParsed = parseDriveBackupPayload(remoteRaw);
          if (remoteParsed) {
            workspaceToUpload = mergeGuestAndCloudWorkspaces(workspace, remoteParsed.data);
            mergedWorkspace = workspaceToUpload;
          }
        } catch {
          // If remote download/parse fails, continue uploading current state cleanly
        }
      }
    }

    const syncedAt = new Date().toISOString();
    const jsonContent = buildDriveBackupPayload(workspaceToUpload, syncedAt);

    let uploaded: { id: string; name: string; modifiedTime?: string; size?: string };

    if (targetFileId && !options.asSnapshot) {
      uploaded = await driveJsonFetch(
        `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(targetFileId)}?uploadType=media&fields=id,name,modifiedTime,size`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: jsonContent,
        },
        [SCOPE_DRIVE_FILE]
      );
    } else {
      const folderId = await ensureNoorayahFolder();
      const metadata: Record<string, unknown> = {
        name: fileName,
        mimeType: 'application/json',
      };
      if (folderId) {
        metadata.parents = [folderId];
      }

      const boundary = 'noorayah_drive_sync_boundary_v1';
      const body = [
        `--${boundary}`,
        'Content-Type: application/json; charset=UTF-8',
        '',
        JSON.stringify(metadata),
        `--${boundary}`,
        'Content-Type: application/json',
        '',
        jsonContent,
        `--${boundary}--`,
      ].join('\r\n');

      uploaded = await driveJsonFetch(
        `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,modifiedTime,size`,
        {
          method: 'POST',
          headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
          body,
        },
        [SCOPE_DRIVE_FILE]
      );
    }

    const file: DriveBackupFile = {
      id: uploaded.id,
      name: uploaded.name || fileName,
      modifiedTime: uploaded.modifiedTime || syncedAt,
      sizeBytes: uploaded.size ? Number(uploaded.size) : jsonContent.length,
      kind: options.asSnapshot ? 'snapshot' : 'sync',
    };

    const summary: DriveBackupSummary = {
      fileId: file.id,
      fileName: file.name,
      syncedAt: file.modifiedTime || syncedAt,
      bookmarksCount: workspaceToUpload.bookmarks.length,
      notesCount: workspaceToUpload.notes.length,
      highlightsCount: workspaceToUpload.highlights.length,
      lastReadLabel: `${workspaceToUpload.lastRead.surahName} · Ayah ${workspaceToUpload.lastRead.ayahNumber}`,
    };

    this.saveLastSyncMeta(summary);
    return { file, summary, ...(mergedWorkspace ? { mergedWorkspace } : {}) };
  },

  async restoreFromDriveBackup(
    fileId: string,
    fileName: string,
    currentWorkspace: GuestWorkspace,
    mode: 'merge' | 'replace' = 'merge'
  ): Promise<{ workspace: GuestWorkspace; summary: DriveBackupSummary }> {
    const rawText = await driveTextFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
      [SCOPE_DRIVE_READONLY, SCOPE_DRIVE_FILE]
    );
    const parsed = parseDriveBackupPayload(rawText);
    if (!parsed) {
      throw new Error('The selected Drive file is not a valid Noorayah backup.');
    }

    const nextWorkspace: GuestWorkspace =
      mode === 'replace'
        ? {
            ...currentWorkspace,
            ...parsed.data,
            cloudSyncEnabled:
              typeof parsed.data.cloudSyncEnabled === 'boolean'
                ? parsed.data.cloudSyncEnabled
                : currentWorkspace.cloudSyncEnabled,
            settings: {
              ...currentWorkspace.settings,
              ...(parsed.data.settings || {}),
            },
            lastRead: parsed.data.lastRead || currentWorkspace.lastRead,
            lastListened: parsed.data.lastListened || currentWorkspace.lastListened,
            routine: parsed.data.routine || currentWorkspace.routine,
            bookmarks: parsed.data.bookmarks || [],
            highlights: parsed.data.highlights || [],
            notes: parsed.data.notes || [],
            readLater: parsed.data.readLater || [],
            routineLogs: parsed.data.routineLogs || [],
            errorReports: parsed.data.errorReports || currentWorkspace.errorReports || [],
          }
        : mergeGuestAndCloudWorkspaces(currentWorkspace, parsed.data);

    const summary: DriveBackupSummary = {
      fileId,
      fileName,
      syncedAt: parsed.syncedAt,
      bookmarksCount: parsed.summary.bookmarksCount,
      notesCount: parsed.summary.notesCount,
      highlightsCount: parsed.summary.highlightsCount,
      lastReadLabel: parsed.summary.lastReadLabel,
    };

    this.saveLastSyncMeta(summary);
    return { workspace: nextWorkspace, summary };
  },

  async deleteBackupFile(fileId: string): Promise<void> {
    await driveJsonFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`,
      { method: 'DELETE' },
      [SCOPE_DRIVE_FILE]
    );
    const last = this.getLastSyncMeta();
    if (last?.fileId === fileId) {
      this.saveLastSyncMeta(null);
    }
  },
};
