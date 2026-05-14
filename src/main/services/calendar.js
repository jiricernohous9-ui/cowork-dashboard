import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { google } from 'googleapis';

const CONFIG_DIR = path.join(os.homedir(), '.config', 'cowork-dashboard');
const CREDENTIALS_FILE = path.join(CONFIG_DIR, 'credentials.json');
const TOKEN_FILE = path.join(CONFIG_DIR, 'token.json');

// Include write scope so we can create/delete deadline events
const SCOPES = [
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/calendar.readonly',
];

// GCal color IDs by priority
const PRIORITY_COLORS = { urgent: '11', high: '5', normal: '8' };

let cachedEvents = null;
let cacheExpiry = 0;
const CACHE_TTL_MS = 5 * 60_000;

async function loadOAuth() {
  let creds;
  try {
    creds = JSON.parse(await fs.readFile(CREDENTIALS_FILE, 'utf8'));
  } catch {
    throw new Error('NO_CREDENTIALS');
  }
  const { client_id, client_secret, redirect_uris } = creds.installed || creds.web;
  const oAuth2 = new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);
  try {
    const token = JSON.parse(await fs.readFile(TOKEN_FILE, 'utf8'));
    oAuth2.setCredentials(token);
    return { oAuth2, hasToken: true };
  } catch {
    return { oAuth2, hasToken: false };
  }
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

export async function todayEvents() {
  if (cachedEvents && Date.now() < cacheExpiry) return cachedEvents;
  const { oAuth2, hasToken } = await loadOAuth();
  if (!hasToken) return [];
  const calendar = google.calendar({ version: 'v3', auth: oAuth2 });
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const end = new Date(); end.setHours(23, 59, 59, 999);
  const res = await calendar.events.list({
    calendarId: 'primary',
    timeMin: start.toISOString(),
    timeMax: end.toISOString(),
    singleEvents: true,
    orderBy: 'startTime',
  });
  cachedEvents = (res.data.items || []).map(e => ({
    id: e.id,
    summary: e.summary || '(bez názvu)',
    start: e.start?.dateTime || e.start?.date,
    end: e.end?.dateTime || e.end?.date,
  }));
  cacheExpiry = Date.now() + CACHE_TTL_MS;
  return cachedEvents;
}

// Returns events for the next `days` days (for Deadlines view)
export async function upcomingEvents(days = 30) {
  let oAuth2, hasToken;
  try {
    ({ oAuth2, hasToken } = await loadOAuth());
  } catch {
    return [];
  }
  if (!hasToken) return [];
  try {
    const calendar = google.calendar({ version: 'v3', auth: oAuth2 });
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const end = new Date(start); end.setDate(end.getDate() + days);
    const res = await calendar.events.list({
      calendarId: 'primary',
      timeMin: start.toISOString(),
      timeMax: end.toISOString(),
      singleEvents: true,
      orderBy: 'startTime',
    });
    return (res.data.items || []).map(e => ({
      id: e.id,
      summary: e.summary || '(bez názvu)',
      start: e.start?.dateTime || e.start?.date,
      isAllDay: !!e.start?.date && !e.start?.dateTime,
      isOwned: !!e.extendedProperties?.private?.coworkDashboardId,
    }));
  } catch {
    return [];
  }
}

// Creates an all-day GCal event for a deadline. Returns the GCal event ID.
// Returns null silently if not connected or no credentials.
export async function createDeadlineEvent({ id, title, date, area, priority = 'normal', areaLabel = '' }) {
  let oAuth2, hasToken;
  try {
    ({ oAuth2, hasToken } = await loadOAuth());
  } catch {
    return null; // NO_CREDENTIALS — silent
  }
  if (!hasToken) return null;

  const cal = google.calendar({ version: 'v3', auth: oAuth2 });
  const summary = areaLabel ? `${areaLabel} ${title}` : title;
  try {
    const res = await cal.events.insert({
      calendarId: 'primary',
      requestBody: {
        summary,
        start: { date },
        end: { date: new Date(new Date(date).getTime() + 86_400_000).toISOString().slice(0, 10) },
        colorId: PRIORITY_COLORS[priority] || '8',
        extendedProperties: { private: { coworkDashboardId: id } },
      },
    });
    return res.data.id;
  } catch {
    return null; // Silently fail (e.g. insufficient scope on old token)
  }
}

// Deletes a GCal event created by this app. Silent on failure.
export async function deleteDeadlineEvent(gcalEventId) {
  if (!gcalEventId) return;
  let oAuth2, hasToken;
  try {
    ({ oAuth2, hasToken } = await loadOAuth());
  } catch {
    return;
  }
  if (!hasToken) return;
  const cal = google.calendar({ version: 'v3', auth: oAuth2 });
  try {
    await cal.events.delete({ calendarId: 'primary', eventId: gcalEventId });
  } catch {
    // Ignore 410 (already deleted) and other errors
  }
}
