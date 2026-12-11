import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  History,
  ListChecks,
  Mail,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { driveSyncService } from '../services/driveSyncService';
import {
  authorizeWorkspaceScopes,
  getAccessToken,
  hasGrantedScope,
} from '../services/firebase';
import {
  createDailyQuranCalendarEvent,
  createQuranStudyTask,
  exportBookmarksToGoogleSheet,
  exportNotesToGoogleDoc,
  listGoogleContacts,
  sendEmailViaGmail,
  WORKSPACE_SERVICES,
} from '../services/workspaceApi';
import type { DriveBackupFile, DriveBackupSummary } from '../types/quran';
import { formatBytes, maskContactLabel } from '../utils/quranHelpers';

type ConfirmAction =
  | null
  | { type: 'drive_sync' }
  | { type: 'drive_snapshot' }
  | { type: 'drive_restore'; fileId: string; fileName: string }
  | { type: 'drive_delete'; fileId: string; fileName: string }
  | { type: 'sheets_export' }
  | { type: 'docs_export' }
  | { type: 'gmail_send'; to: string; subject: string; body: string }
  | { type: 'calendar_event'; summary: string; time: string }
  | { type: 'tasks_create'; title: string; notes: string };

export const WorkspaceHubSection: React.FC = () => {
  const { workspace, user, pushToast, restoreWorkspaceSnapshot } = useApp();
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [showAllServices, setShowAllServices] = useState(false);

  // Results & form inputs
  const [driveFiles, setDriveFiles] = useState<DriveBackupFile[]>([]);
  const [lastDriveSync, setLastDriveSync] = useState<DriveBackupSummary | null>(() =>
    driveSyncService.getLastSyncMeta()
  );
  const [contacts, setContacts] = useState<Array<{ name: string; email: string }>>([]);
  const [gmailTo, setGmailTo] = useState('');
  const defaultGmailDraft = `Assalamu Alaikum,\n\nSharing my current Quran reading place from Noorayah: ${workspace.lastRead.surahName} (Ayah ${workspace.lastRead.ayahNumber}).`;
  const [gmailNote, setGmailNote] = useState(defaultGmailDraft);
  const gmailNoteDirtyRef = useRef(false);
  const [scopeRefreshTick, setScopeRefreshTick] = useState(0);

  useEffect(() => {
    if (!gmailNoteDirtyRef.current) {
      setGmailNote(defaultGmailDraft);
    }
  }, [defaultGmailDraft]);

  const hasToken = Boolean(getAccessToken());

  const handleAuthorizeAllBase = async () => {
    setBusyAction('auth');
    try {
      await authorizeWorkspaceScopes([]);
      setScopeRefreshTick((n) => n + 1);
      pushToast('Google Workspace permissions updated for this session.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Authorization cancelled', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleGrantServiceScope = async (scope: string, name: string) => {
    setBusyAction(scope);
    try {
      await authorizeWorkspaceScopes([scope]);
      setScopeRefreshTick((n) => n + 1);
      pushToast(`${name} permission granted.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : `Could not authorize ${name}`, 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleListDrive = async () => {
    setBusyAction('drive_list');
    try {
      const files = await driveSyncService.listBackups();
      setDriveFiles(files);
      pushToast(`Found ${files.length} Noorayah backup file(s) in Drive.`, 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Drive lookup failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleLoadContacts = async () => {
    setBusyAction('contacts');
    try {
      const list = await listGoogleContacts();
      setContacts(list);
      pushToast(`Loaded ${list.length} Google Contact(s).`, 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Contacts lookup failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    const action = confirmAction;
    setConfirmAction(null);
    setBusyAction(action.type);
    try {
      if (action.type === 'drive_sync') {
        const result = await driveSyncService.syncWorkspaceToDrive(workspace, { asSnapshot: false });
        if (result.mergedWorkspace) {
          restoreWorkspaceSnapshot(result.mergedWorkspace);
        }
        setLastDriveSync(result.summary);
        setDriveFiles((prev) => [
          result.file,
          ...prev.filter((f) => f.id !== result.file.id),
        ]);
        pushToast(
          result.mergedWorkspace
            ? `Merged newer Drive backup and synced "${result.file.name}".`
            : `Synced progress & notes to "${result.file.name}" in Google Drive.`,
          'success'
        );
      } else if (action.type === 'drive_snapshot') {
        const result = await driveSyncService.syncWorkspaceToDrive(workspace, { asSnapshot: true });
        setLastDriveSync(result.summary);
        setDriveFiles((prev) => [result.file, ...prev]);
        pushToast(`Saved dated snapshot "${result.file.name}" to Google Drive.`, 'success');
      } else if (action.type === 'drive_restore') {
        const restored = await driveSyncService.restoreFromDriveBackup(
          action.fileId,
          action.fileName,
          workspace,
          'merge'
        );
        restoreWorkspaceSnapshot(restored.workspace);
        setLastDriveSync(restored.summary);
        pushToast(`Merged & restored backup from "${action.fileName}".`, 'success');
      } else if (action.type === 'drive_delete') {
        await driveSyncService.deleteBackupFile(action.fileId);
        setDriveFiles((prev) => prev.filter((f) => f.id !== action.fileId));
        setLastDriveSync(driveSyncService.getLastSyncMeta());
        pushToast(`Deleted "${action.fileName}" from Google Drive.`, 'info');
      } else if (action.type === 'sheets_export') {
        const rows: string[][] = [
          ['Verse Key', 'Surah', 'Ayah', 'Saved At'],
          ...workspace.bookmarks.map((b) => [
            b.verseKey,
            b.surahName,
            String(b.ayahNumber),
            b.createdAt,
          ]),
        ];
        if (rows.length === 1) {
          rows.push([
            `${workspace.lastRead.surahId}:${workspace.lastRead.ayahNumber}`,
            workspace.lastRead.surahName,
            String(workspace.lastRead.ayahNumber),
            workspace.lastRead.updatedAt,
          ]);
        }
        await exportBookmarksToGoogleSheet(`Noorayah Quran Log (${new Date().toISOString().slice(0, 10)})`, rows);
        pushToast('Exported bookmarks to a new Google Sheet.', 'success');
      } else if (action.type === 'docs_export') {
        const body =
          workspace.notes.length > 0
            ? workspace.notes
                .map((n) => `Surah ${n.surahId}, Ayah ${n.ayahNumber} (${n.verseKey}):\n${n.text}\n`)
                .join('\n---\n\n')
            : `Noorayah Reading Reflection\nLast Read: ${workspace.lastRead.surahName}, Ayah ${workspace.lastRead.ayahNumber}`;
        const doc = await exportNotesToGoogleDoc(
          `Noorayah Reflections (${new Date().toISOString().slice(0, 10)})`,
          body
        );
        pushToast(`Created Google Doc "${doc.title}".`, 'success');
      } else if (action.type === 'gmail_send') {
        await sendEmailViaGmail(action.to, action.subject, action.body);
        pushToast(`Email sent to ${action.to}.`, 'success');
        setGmailTo('');
      } else if (action.type === 'calendar_event') {
        await createDailyQuranCalendarEvent(action.summary, action.time);
        pushToast('Daily Quran reminder event added to Google Calendar.', 'success');
      } else if (action.type === 'tasks_create') {
        await createQuranStudyTask(action.title, action.notes);
        pushToast('Study task added to Google Tasks.', 'success');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Google Workspace action failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-4" data-scope-tick={scopeRefreshTick}>
      {/* Connection Status Row */}
      <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
          <div>
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              {hasToken
                ? `Google Workspace Active${
                    user?.email || user?.phoneNumber
                      ? ` · ${maskContactLabel(user.email || user.phoneNumber)}`
                      : ''
                  }`
                : 'Google Workspace Not Connected'}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
              OAuth tokens are kept strictly in memory for your active session and never stored in browser storage.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={busyAction === 'auth'}
          onClick={() => void handleAuthorizeAllBase()}
          className="min-h-[44px] rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 whitespace-nowrap"
        >
          {busyAction === 'auth'
            ? 'Connecting...'
            : hasToken
            ? 'Refresh Google Permissions'
            : 'Connect Google Account'}
        </button>
      </div>

      {/* Dedicated Google Drive Progress, Bookmarks & Notes Sync Card */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              Google Drive Sync & Backup (Noorayah Backups)
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
              {lastDriveSync
                ? `Last synced ${new Date(lastDriveSync.syncedAt).toLocaleString()} · ${lastDriveSync.bookmarksCount} bookmarks · ${lastDriveSync.notesCount} notes · ${lastDriveSync.lastReadLabel}`
                : 'Synchronize your reading progress, bookmarks, highlights, and notes directly to your Google Drive.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => setConfirmAction({ type: 'drive_sync' })}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
          >
            <CloudUpload className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Sync Progress & Notes</span>
          </button>

          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => setConfirmAction({ type: 'drive_snapshot' })}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <History className="h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
            <span>Save Dated Snapshot</span>
          </button>

          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => void handleListDrive()}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <FolderOpen className="h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
            <span>Browse Drive Backups</span>
          </button>
        </div>

        {driveFiles.length > 0 && (
          <ul className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            {driveFiles.map((f) => (
              <li
                key={f.id}
                className="flex flex-col gap-2 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-medium text-[var(--text-primary)]">{f.name}</span>
                    {f.kind && (
                      <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                        {f.kind === 'sync' ? 'Sync File' : 'Snapshot'}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] tabular-nums text-[var(--text-muted)]">
                    {f.modifiedTime ? f.modifiedTime.slice(0, 10) : 'Drive File'}
                    {typeof f.sizeBytes === 'number' ? ` · ${formatBytes(f.sizeBytes)}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() =>
                      setConfirmAction({ type: 'drive_restore', fileId: f.id, fileName: f.name })
                    }
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                    <span>Merge & Restore</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() =>
                      setConfirmAction({ type: 'drive_delete', fileId: f.id, fileName: f.name })
                    }
                    aria-label={`Delete ${f.name}`}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 text-[11px] font-medium text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Other Workspace Workflows */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          disabled={Boolean(busyAction)}
          onClick={() => setConfirmAction({ type: 'sheets_export' })}
          className="flex min-h-[48px] items-center gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
        >
          <FileSpreadsheet className="h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
          <span>Export Log to Sheets</span>
        </button>

        <button
          type="button"
          disabled={Boolean(busyAction)}
          onClick={() => setConfirmAction({ type: 'docs_export' })}
          className="flex min-h-[48px] items-center gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
        >
          <FileText className="h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
          <span>Export Notes to Docs</span>
        </button>

        <button
          type="button"
          disabled={Boolean(busyAction)}
          onClick={() =>
            setConfirmAction({
              type: 'calendar_event',
              summary: 'Daily Quran Reading (Noorayah)',
              time: workspace.settings.reminderTime || '06:30',
            })
          }
          className="flex min-h-[48px] items-center gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
        >
          <CalendarPlus className="h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
          <span>Schedule Calendar Reminder</span>
        </button>

        <button
          type="button"
          disabled={Boolean(busyAction)}
          onClick={() =>
            setConfirmAction({
              type: 'tasks_create',
              title: `Read ${workspace.lastRead.surahName} from Ayah ${workspace.lastRead.ayahNumber}`,
              notes: 'Created from Noorayah Routine',
            })
          }
          className="flex min-h-[48px] items-center gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
        >
          <ListChecks className="h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
          <span>Add Task in Google Tasks</span>
        </button>
      </div>

      {/* Share via Gmail + Google Contacts */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Share Reflection via Gmail
            </span>
          </div>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => void handleLoadContacts()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Load Contacts</span>
          </button>
        </div>

        {contacts.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {contacts.map((c) => (
              <button
                key={c.email}
                type="button"
                onClick={() => setGmailTo(c.email)}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {c.name} ({c.email})
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <input
            type="email"
            value={gmailTo}
            onChange={(e) => setGmailTo(e.target.value)}
            placeholder="Recipient email"
            aria-label="Recipient email"
            className="min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
          />
          <input
            type="text"
            value={gmailNote}
            onChange={(e) => {
              gmailNoteDirtyRef.current = true;
              setGmailNote(e.target.value);
            }}
            aria-label="Email reflection message"
            className="sm:col-span-2 min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
          />
        </div>
        <button
          type="button"
          disabled={!gmailTo.includes('@') || Boolean(busyAction)}
          onClick={() =>
            setConfirmAction({
              type: 'gmail_send',
              to: gmailTo.trim(),
              subject: `Quran Reflection — ${workspace.lastRead.surahName}`,
              body: gmailNote,
            })
          }
          className="min-h-[40px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
        >
          Review & Send Email
        </button>
      </div>

      {/* Expandable directory of all Google Workspace scopes */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
        <button
          type="button"
          onClick={() => setShowAllServices((v) => !v)}
          className="flex min-h-[44px] w-full items-center justify-between px-4 py-2 text-xs font-medium text-[var(--text-primary)]"
        >
          <span>Manage All Supported Google Workspace Scopes ({WORKSPACE_SERVICES.length})</span>
          {showAllServices ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
        {showAllServices && (
          <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
            {WORKSPACE_SERVICES.map((svc) => {
              const granted = hasGrantedScope(svc.scope);
              return (
                <div
                  key={svc.id}
                  className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-xs font-semibold text-[var(--text-primary)]">{svc.name}</p>
                    <p className="text-[11px] text-[var(--text-secondary)]">{svc.description}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction === svc.scope}
                    onClick={() => void handleGrantServiceScope(svc.scope, svc.name)}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 text-[11px] font-medium whitespace-nowrap ${
                      granted
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    {granted && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                    <span>{granted ? 'Granted (Session)' : 'Authorize Scope'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Explicit Write/Send/Restore/Delete Confirmation Dialog */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="workspace-confirm-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-xl space-y-4">
            <h3 id="workspace-confirm-title" className="text-base font-bold text-[var(--text-primary)]">
              Confirm Google Workspace Action
            </h3>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              {confirmAction.type === 'drive_sync' &&
                'Sync your Noorayah reading progress, bookmarks, highlights, and notes into "noorayah-cloud-backup.json" inside your "Noorayah Backups" Google Drive folder?'}
              {confirmAction.type === 'drive_snapshot' &&
                'Save a dated JSON snapshot of your reading progress, bookmarks, highlights, and notes to your "Noorayah Backups" Google Drive folder?'}
              {confirmAction.type === 'drive_restore' &&
                `Download "${confirmAction.fileName}" from Google Drive and merge its reading progress, bookmarks, highlights, and notes with your current workspace?`}
              {confirmAction.type === 'drive_delete' &&
                `Permanently delete backup file "${confirmAction.fileName}" from your Google Drive? Local data on this device will not be removed.`}
              {confirmAction.type === 'sheets_export' &&
                'Create a new Google Sheet in your account containing your Quran bookmarks?'}
              {confirmAction.type === 'docs_export' &&
                'Create a new Google Doc in your account containing your personal ayah notes?'}
              {confirmAction.type === 'gmail_send' &&
                `Send an email via your Gmail account to "${confirmAction.to}" with subject "${confirmAction.subject}"?`}
              {confirmAction.type === 'calendar_event' &&
                `Add a daily recurring "${confirmAction.summary}" reminder at ${confirmAction.time} to your primary Google Calendar?`}
              {confirmAction.type === 'tasks_create' &&
                `Create task "${confirmAction.title}" in your default Google Tasks list?`}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="min-h-[44px] rounded-xl border border-[var(--border-hairline)] px-4 text-xs font-medium text-[var(--text-primary)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedAction()}
                className={`min-h-[44px] rounded-xl px-4 text-xs font-medium text-white ${
                  confirmAction.type === 'drive_delete'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)]'
                }`}
              >
                {confirmAction.type === 'drive_delete' ? 'Delete File' : 'Confirm & Continue'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

