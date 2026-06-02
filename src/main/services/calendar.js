import path from 'node:path';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import { google } from 'googleapis';

const CONFIG_DIR = path.join(os.homedir(), '.config', 'cowork-dashboard');
const CREDENTIALS_FILE = path.join(CONFIG_DIR, 'credentials.json');
const TOKEN_FILE = path.join(CONFIG_DIR, 'token.json');

const SCOPES = [
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/tasks',
];

// ── Auth helpers ─────────────────────────────────────────────────────────────

const BUNDLED_CREDS = {
  "installed": {
    "client_id": "866019351099-9eb6ipge1nhdp44jhhbi959s6l6jdoil.apps.googleusercontent.com",
    "project_id": "project-d043705a-265b-46f1-a45",
    "auth_uri": "https://accounts.google.com/o/oauth2/auth",
    "token_uri": "https://oauth2.googleapis.com/token",
    "auth_provider_x509_cert_url": "https://www.googleapis.com/oauth2/v1/certs",
    "client_secret": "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",
    "redirect_uris": ["http://localhost"]
  }
};

async function loadOAuth(redirectUri = null) {
  const creds = BUNDLED_CREDS;
  const { client_id, client_secret, redirect_uris } = creds.installed || creds.web;
  const uri = redirectUri ?? redirect_uris[0];
  const oAuth2 = new google.auth.OAuth2(client_id, client_secret, uri);
  try {
    const token = JSON.parse(await fs.readFile(TOKEN_FILE, 'utf8'));
    oAuth2.setCredentials(token);
    return { oAuth2, hasToken: true };
  } catch {
    return { oAuth2, hasToken: false };
  }
}

// Returns an authenticated OAuth2 client. Registers token auto-persist.
export async function getAuthClient() {
  const { oAuth2, hasToken } = await loadOAuth();
  if (!hasToken) throw new Error('NOT_CONNECTED');
  // Persist refreshed tokens automatically (googleapis refreshes before expiry)
  oAuth2.on('tokens', async (tokens) => {
    try {
      let existing = {};
      try { existing = JSON.parse(await fs.readFile(TOKEN_FILE, 'utf8')); } catch { /* ok */ }
      await fs.writeFile(TOKEN_FILE, JSON.stringify({ ...existing, ...tokens }, null, 2));
    } catch (err) {
      console.error('[calendar] token persist failed:', err.message);
    }
  });
  return oAuth2;
}

// ── OAuth connect flow ────────────────────────────────────────────────────────

export async function disconnect() {
  try {
    await fs.unlink(TOKEN_FILE);
  } catch (err) {}
}

export async function connectWithCallback() {
  return new Promise(async (resolve, reject) => {
    let REDIRECT = '';
    const server = http.createServer(async (req, res) => {
      if (!req.url || (!req.url.startsWith('/?') && req.url !== '/')) {
        res.writeHead(204); res.end(); return;
      }
      const qs = new URL(req.url, REDIRECT).searchParams;
      const code  = qs.get('code');
      const error = qs.get('error');

      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!DOCTYPE html><html><body style="font-family:-apple-system,sans-serif;text-align:center;padding:60px;background:#1c1c1e;color:#f5f5f7"><h2>✅ Hotovo!</h2><p>Zavři tuto kartu a vrať se do appky.</p></body></html>');
      server.close();

      if (error) { reject(new Error(error)); return; }
      if (!code)  { reject(new Error('No code received')); return; }

      try {
        const { oAuth2 } = await loadOAuth(REDIRECT);
        const { tokens } = await oAuth2.getToken(code);
        await fs.mkdir(CONFIG_DIR, { recursive: true });
        await fs.writeFile(TOKEN_FILE, JSON.stringify(tokens, null, 2));
        resolve(true);
      } catch (err) {
        reject(err);
      }
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', async () => {
      const port = server.address().port;
      REDIRECT = `http://localhost:${port}`;
      try {
        const { oAuth2 } = await loadOAuth(REDIRECT);
        const authUrl = oAuth2.generateAuthUrl({
          access_type: 'offline', scope: SCOPES, prompt: 'consent',
        });
        const { shell } = await import('electron');
        shell.openExternal(authUrl);
      } catch (err) {
        server.close(); reject(err);
      }
    });
    const authTimeout = setTimeout(() => { server.close(); reject(new Error('Auth timeout')); }, 5 * 60_000);
    server.once('close', () => clearTimeout(authTimeout));
  });
}

export async function isConnected() {
  try {
    const { hasToken } = await loadOAuth();
    return hasToken;
  } catch {
    return false;
  }
}

export async function getAuthUrl() {
  const { oAuth2 } = await loadOAuth();
  return oAuth2.generateAuthUrl({ access_type: 'offline', scope: SCOPES });
}

export async function saveCode(code) {
  const { oAuth2 } = await loadOAuth();
  const { tokens } = await oAuth2.getToken(code);
  await fs.mkdir(CONFIG_DIR, { recursive: true });
  await fs.writeFile(TOKEN_FILE, JSON.stringify(tokens, null, 2));
}

// ── Calendar list ─────────────────────────────────────────────────────────────

export async function listCalendars() {
  const oAuth2 = await getAuthClient();
  const cal    = google.calendar({ version: 'v3', auth: oAuth2 });
  const res    = await cal.calendarList.list({ minAccessRole: 'reader' });
  const items  = res.data.items || [];

  // ── Auto-clean stale summaryOverrides (fire-and-forget, non-blocking) ──────
  // When a user renames a calendar in Google Calendar, the rename updates
  // `summary` but any existing `summaryOverride` would shadow it forever.
  // We clear overrides for calendars that have a human-readable `summary`
  // so renames, new calendars, and deletions always propagate automatically.
  // Calendars whose `summary` is a raw identifier (email, ID) keep their
  // override — those are the intentional human labels (e.g. "❤️ Linda").
  for (const c of items) {
    if (!c.summaryOverride) continue;
    const summaryIsRaw = !c.summary || c.summary.includes('@') || c.summary === c.id;
    if (!summaryIsRaw) {
      cal.calendarList.patch({ calendarId: c.id, requestBody: { summaryOverride: '' } })
        .catch(() => {}); // silent — never block the response
    }
  }

  return items.map(c => {
    // Prefer the actual calendar name (summary) unless it looks like a raw
    // identifier (e-mail address, UUID, etc.) — in that case fall back to
    // summaryOverride which the user has set as a human-readable label.
    const summaryIsRaw = !c.summary || c.summary.includes('@') || c.summary === c.id;
    const displayName  = summaryIsRaw
      ? (c.summaryOverride || c.summary || c.id)
      : (c.summary || c.id);
    return {
      id:              c.id,
      summary:         displayName,
      backgroundColor: c.backgroundColor  || '#4285F4',
      foregroundColor: c.foregroundColor  || '#ffffff',
      primary:         !!c.primary,
      selected:        c.selected !== false,
      owned:           c.accessRole === 'owner',  // true = user can rename/delete
      accessRole:      c.accessRole || 'reader',
    };
  });
}

// ── Area / calendar management ────────────────────────────────────────────────

// Rename a calendar you own (changes the name for everyone with access).
export async function renameCalendar(calendarId, newName) {
  const oAuth2 = await getAuthClient();
  const cal    = google.calendar({ version: 'v3', auth: oAuth2 });
  await cal.calendars.patch({ calendarId, requestBody: { summary: newName } });
}

// Create a brand-new Google Calendar owned by the current user.
// Returns the new calendar's ID so CalendarSync can pick it up.
export async function createCalendar(name) {
  const oAuth2 = await getAuthClient();
  const cal    = google.calendar({ version: 'v3', auth: oAuth2 });
  const { data } = await cal.calendars.insert({ requestBody: { summary: name } });
  return data.id;
}

// Remove a calendar from the user's list.
// For owned calendars this permanently deletes it (and all events).
// For subscribed calendars this just unsubscribes (reversible in GCal).
export async function deleteCalendarFromList(calendarId) {
  const oAuth2 = await getAuthClient();
  const cal    = google.calendar({ version: 'v3', auth: oAuth2 });
  
  try {
    const c = await cal.calendarList.get({ calendarId });
    if (c.data.accessRole === 'owner' && !c.data.primary) {
      await cal.calendars.delete({ calendarId });
    } else {
      await cal.calendarList.delete({ calendarId });
    }
  } catch (err) {
    // Fallback if the above logic fails for some reason
    await cal.calendarList.delete({ calendarId }).catch(() => { throw err; });
  }
}

// ── Event queries ─────────────────────────────────────────────────────────────

// Fetch events from all (or specified) calendars in a time window.
// Returns normalised event objects with calendarId attached.
export async function getAllEvents(timeMin, timeMax, calendarIds = null) {
  const oAuth2 = await getAuthClient();
  const cal = google.calendar({ version: 'v3', auth: oAuth2 });

  let ids = calendarIds;
  if (!ids) {
    const listRes = await cal.calendarList.list({ minAccessRole: 'reader' });
    ids = (listRes.data.items || [])
      .filter(c => c.selected !== false)
      .map(c => c.id);
  }

  const minISO = timeMin instanceof Date ? timeMin.toISOString() : timeMin;
  const maxISO = timeMax instanceof Date ? timeMax.toISOString() : timeMax;

  const results = await Promise.allSettled(
    ids.map(calId =>
      cal.events.list({
        calendarId: calId,
        timeMin: minISO,
        timeMax: maxISO,
        singleEvents: true,
        orderBy: 'startTime',
        maxResults: 2500,
      }),
    ),
  );

  const events = [];
  for (let i = 0; i < ids.length; i++) {
    const r = results[i];
    if (r.status === 'rejected') {
      console.warn(`[calendar] getAllEvents: calendar ${ids[i]} fetch failed:`, r.reason?.message);
      continue;
    }
    for (const e of r.value.data.items || []) {
      if (e.status === 'cancelled') continue;
      events.push({
        id: e.id,
        calendarId: ids[i],
        calendarColor: '#4285F4',  // overwritten by CalendarSync with real color
        calendarName: '',
        summary: e.summary || '(bez názvu)',
        description: e.description || '',
        location: e.location || '',
        start: e.start?.dateTime || e.start?.date || '',
        end:   e.end?.dateTime   || e.end?.date   || '',
        isAllDay: !!e.start?.date && !e.start?.dateTime,
        recurrence: e.recurrence || null,
        recurringEventId: e.recurringEventId || null,
        status: e.status || 'confirmed',
        colorId: e.colorId || null,
      });
    }
  }
  return events;
}

// ── Event CRUD ────────────────────────────────────────────────────────────────

export async function createEvent(calendarId, { summary, description, location, start, end, isAllDay, recurrence }) {
  const oAuth2 = await getAuthClient();
  const cal = google.calendar({ version: 'v3', auth: oAuth2 });
  const body = {
    summary,
    ...(description && { description }),
    ...(location && { location }),
    start: isAllDay ? { date: start } : { dateTime: start },
    end:   isAllDay ? { date: end }   : { dateTime: end },
    ...(recurrence?.length ? { recurrence } : {}),
  };
  const res = await cal.events.insert({ calendarId, requestBody: body });
  return res.data.id;
}

export async function updateEvent(calendarId, eventId, patch) {
  const oAuth2 = await getAuthClient();
  const cal = google.calendar({ version: 'v3', auth: oAuth2 });
  const body = {};
  if (patch.summary     !== undefined) body.summary     = patch.summary;
  if (patch.description !== undefined) body.description = patch.description;
  if (patch.location    !== undefined) body.location    = patch.location;
  if (patch.recurrence  !== undefined) body.recurrence  = patch.recurrence;
  if (patch.start !== undefined) {
    const allDay = patch.isAllDay ?? false;
    body.start = allDay ? { date: patch.start } : { dateTime: patch.start };
  }
  if (patch.end !== undefined) {
    const allDay = patch.isAllDay ?? false;
    body.end = allDay ? { date: patch.end } : { dateTime: patch.end };
  }
  await cal.events.patch({ calendarId, eventId, requestBody: body });
}

export async function deleteEvent(calendarId, eventId) {
  const oAuth2 = await getAuthClient();
  const cal = google.calendar({ version: 'v3', auth: oAuth2 });
  await cal.events.delete({ calendarId, eventId });
}

// Optimised for drag & drop — updates only timing
export async function moveEvent(calendarId, eventId, newStart, newEnd, isAllDay = false) {
  const oAuth2 = await getAuthClient();
  const cal = google.calendar({ version: 'v3', auth: oAuth2 });
  const body = {
    start: isAllDay ? { date: newStart } : { dateTime: newStart },
    end:   isAllDay ? { date: newEnd }   : { dateTime: newEnd },
  };
  await cal.events.patch({ calendarId, eventId, requestBody: body });
}

// ── Legacy helpers (keep for backward compat with deadliny view) ──────────────

export async function todayEvents() {
  try {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const end   = new Date(); end.setHours(23, 59, 59, 999);
    return await getAllEvents(start, end);
  } catch { return []; }
}

export async function upcomingEvents(days = 30) {
  try {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const end   = new Date(start); end.setDate(end.getDate() + days);
    const events = await getAllEvents(start, end);
    return events.map(e => ({
      id: e.id,
      summary: e.summary,
      start: e.start,
      isAllDay: e.isAllDay,
      isOwned: false,
    }));
  } catch { return []; }
}

export async function createDeadlineEvent({ id, title, date, area, priority = 'normal', areaLabel = '', calendarId = 'primary' }) {
  try {
    return await createEvent(calendarId, {
      summary: areaLabel ? `${areaLabel} ${title}` : title,
      start: date,
      end:   new Date(new Date(date).getTime() + 86_400_000).toISOString().slice(0, 10),
      isAllDay: true,
    });
  } catch { return null; }
}

export async function deleteDeadlineEvent(gcalEventId) {
  if (!gcalEventId) return;
  try { await deleteEvent('primary', gcalEventId); } catch { /* ignore */ }
}
