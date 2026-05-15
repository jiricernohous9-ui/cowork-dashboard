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
];

// ── Auth helpers ─────────────────────────────────────────────────────────────

async function loadOAuth(redirectUri = null) {
  let creds;
  try {
    creds = JSON.parse(await fs.readFile(CREDENTIALS_FILE, 'utf8'));
  } catch {
    throw new Error('NO_CREDENTIALS');
  }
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
async function getAuthClient() {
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

export async function connectWithCallback() {
  const PORT = 3000;
  const REDIRECT = `http://localhost:${PORT}`;

  return new Promise(async (resolve, reject) => {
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
    server.listen(PORT, '127.0.0.1', async () => {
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
  const cal = google.calendar({ version: 'v3', auth: oAuth2 });
  const res = await cal.calendarList.list({ minAccessRole: 'reader' });
  return (res.data.items || []).map(c => ({
    id: c.id,
    // summaryOverride takes precedence — set by calendarList.patch for classroom calendars
    summary: c.summaryOverride || c.summary || c.id,
    backgroundColor: c.backgroundColor || '#4285F4',
    foregroundColor: c.foregroundColor || '#ffffff',
    primary: !!c.primary,
    selected: c.selected !== false,
  }));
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
