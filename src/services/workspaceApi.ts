import { getAccessToken, authorizeWorkspaceScopes } from './firebase';
import { driveSyncService } from './driveSyncService';
import { createDefaultWorkspace } from './storageService';
import { parseDriveBackupPayload } from '../utils/quranHelpers';

export interface WorkspaceServiceDefinition {
  id: string;
  name: string;
  scope: string;
  description: string;
}

export const WORKSPACE_SERVICES: WorkspaceServiceDefinition[] = [
  {
    id: 'drive',
    name: 'Google Drive',
    scope: 'https://www.googleapis.com/auth/drive.file',
    description: 'Back up and restore your Noorayah bookmarks, notes, and routine JSON.',
  },
  {
    id: 'picker',
    name: 'Google Picker / Drive Files',
    scope: 'https://www.googleapis.com/auth/drive.readonly',
    description: 'Browse and select backup files from your Google Drive.',
  },
  {
    id: 'sheets',
    name: 'Google Sheets',
    scope: 'https://www.googleapis.com/auth/spreadsheets',
    description: 'Export your Khatam progress logs and bookmarks into a spreadsheet.',
  },
  {
    id: 'docs',
    name: 'Google Docs',
    scope: 'https://www.googleapis.com/auth/documents',
    description: 'Export personal ayah notes and reflections to a formatted document.',
  },
  {
    id: 'gmail',
    name: 'Gmail',
    scope: 'https://www.googleapis.com/auth/gmail.send',
    description: 'Email selected ayahs or routine summaries with confirmation.',
  },
  {
    id: 'calendar',
    name: 'Google Calendar',
    scope: 'https://www.googleapis.com/auth/calendar.events',
    description: 'Schedule your daily Quran reading reminder on Google Calendar.',
  },
  {
    id: 'tasks',
    name: 'Google Tasks',
    scope: 'https://www.googleapis.com/auth/tasks',
    description: 'Create Surah study or Khatam milestone tasks.',
  },
  {
    id: 'contacts',
    name: 'Google Contacts',
    scope: 'https://www.googleapis.com/auth/contacts.readonly',
    description: 'Pick contacts when sharing an ayah reflection via Gmail.',
  },
  {
    id: 'slides',
    name: 'Google Slides',
    scope: 'https://www.googleapis.com/auth/presentations',
    description: 'Create study slide decks from bookmarked verses.',
  },
  {
    id: 'keep',
    name: 'Google Keep',
    scope: 'https://www.googleapis.com/auth/keep.readonly',
    description: 'View connected reflection notes.',
  },
  {
    id: 'meet',
    name: 'Google Meet',
    scope: 'https://www.googleapis.com/auth/meetings.space.created',
    description: 'Create study circle meeting links.',
  },
  {
    id: 'chat',
    name: 'Google Chat',
    scope: 'https://www.googleapis.com/auth/chat.spaces.readonly',
    description: 'Read study group Chat spaces.',
  },
  {
    id: 'forms',
    name: 'Google Forms',
    scope: 'https://www.googleapis.com/auth/forms.responses.readonly',
    description: 'Read Quran study quiz or survey responses.',
  },
  {
    id: 'classroom',
    name: 'Google Classroom',
    scope: 'https://www.googleapis.com/auth/classroom.courses.readonly',
    description: 'Connect Quran study classes and rosters.',
  },
];

async function callGoogleApi(url: string, init: RequestInit = {}, requiredScope?: string): Promise<any> {
  let token = getAccessToken();
  if (!token) {
    token = await authorizeWorkspaceScopes(requiredScope ? [requiredScope] : []);
  }
  if (!token) {
    throw new Error('Google sign-in is required to access this Workspace service.');
  }

  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });

  if (res.status === 401 || res.status === 403) {
    const errBody = await res.json().catch(() => ({}));
    const msg = errBody?.error?.message || `Permission needed for this Workspace scope (${res.status}).`;
    throw new Error(msg);
  }
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google API error (${res.status}): ${errText.slice(0, 200)}`);
  }
  return res.json();
}

export async function listDriveBackups(): Promise<Array<{ id: string; name: string; modifiedTime?: string }>> {
  return driveSyncService.listBackups();
}

export async function uploadBackupToDrive(_filename: string, jsonContent: string): Promise<{ id: string; name: string }> {
  const parsed = parseDriveBackupPayload(jsonContent);
  const base = createDefaultWorkspace();
  const ws = parsed ? { ...base, ...parsed.data } : base;
  const res = await driveSyncService.syncWorkspaceToDrive(ws, { asSnapshot: true });
  return { id: res.file.id, name: res.file.name };
}

export async function exportBookmarksToGoogleSheet(
  title: string,
  rows: string[][]
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const created = await callGoogleApi(
    'https://sheets.googleapis.com/v4/spreadsheets',
    {
      method: 'POST',
      body: JSON.stringify({ properties: { title } }),
    },
    'https://www.googleapis.com/auth/spreadsheets'
  );

  await callGoogleApi(
    `https://sheets.googleapis.com/v4/spreadsheets/${created.spreadsheetId}/values/A1:append?valueInputOption=USER_ENTERED`,
    {
      method: 'POST',
      body: JSON.stringify({ values: rows }),
    },
    'https://www.googleapis.com/auth/spreadsheets'
  );

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
  };
}

export async function exportNotesToGoogleDoc(
  title: string,
  bodyText: string
): Promise<{ documentId: string; title: string }> {
  const doc = await callGoogleApi(
    'https://docs.googleapis.com/v1/documents',
    {
      method: 'POST',
      body: JSON.stringify({ title }),
    },
    'https://www.googleapis.com/auth/documents'
  );

  await callGoogleApi(
    `https://docs.googleapis.com/v1/documents/${doc.documentId}:batchUpdate`,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            insertText: {
              location: { index: 1 },
              text: bodyText,
            },
          },
        ],
      }),
    },
    'https://www.googleapis.com/auth/documents'
  );

  return { documentId: doc.documentId, title: doc.title };
}

export async function sendEmailViaGmail(
  toEmail: string,
  subject: string,
  bodyText: string
): Promise<{ id: string }> {
  const rawMessage = [
    `To: ${toEmail}`,
    `Subject: ${subject}`,
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    bodyText,
  ].join('\r\n');

  const encoded = btoa(unescape(encodeURIComponent(rawMessage)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  return callGoogleApi(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      body: JSON.stringify({ raw: encoded }),
    },
    'https://www.googleapis.com/auth/gmail.send'
  );
}

export async function createDailyQuranCalendarEvent(
  summary: string,
  timeHHMM: string
): Promise<{ id: string; htmlLink: string }> {
  const [h, m] = timeHHMM.split(':').map(Number);
  const start = new Date();
  start.setHours(h || 6, m || 30, 0, 0);
  if (start.getTime() < Date.now()) {
    start.setDate(start.getDate() + 1);
  }
  const end = new Date(start.getTime() + 20 * 60_000);

  return callGoogleApi(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    {
      method: 'POST',
      body: JSON.stringify({
        summary,
        description: 'Daily Quran reading routine from Noorayah',
        start: { dateTime: start.toISOString() },
        end: { dateTime: end.toISOString() },
        recurrence: ['RRULE:FREQ=DAILY'],
      }),
    },
    'https://www.googleapis.com/auth/calendar.events'
  );
}

export async function createQuranStudyTask(title: string, notes: string): Promise<{ id: string }> {
  return callGoogleApi(
    'https://tasks.googleapis.com/tasks/v1/lists/@default/tasks',
    {
      method: 'POST',
      body: JSON.stringify({ title, notes }),
    },
    'https://www.googleapis.com/auth/tasks'
  );
}

export async function listGoogleContacts(): Promise<Array<{ name: string; email: string }>> {
  const data = await callGoogleApi(
    'https://people.googleapis.com/v1/people/me/connections?personFields=names,emailAddresses&pageSize=15',
    {},
    'https://www.googleapis.com/auth/contacts.readonly'
  );
  const connections = data.connections || [];
  return connections
    .map((c: any) => ({
      name: c.names?.[0]?.displayName || 'Contact',
      email: c.emailAddresses?.[0]?.value || '',
    }))
    .filter((c: { email: string }) => Boolean(c.email));
}
