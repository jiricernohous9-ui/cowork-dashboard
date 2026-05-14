import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { google } from 'googleapis';

const CONFIG_DIR = path.join(os.homedir(), '.config', 'cowork-dashboard');
const CREDENTIALS_FILE = path.join(CONFIG_DIR, 'credentials.json');
const TOKEN_FILE = path.join(CONFIG_DIR, 'token.json');
const SCOPES = ['https://www.googleapis.com/auth/calendar.readonly'];

let cachedEvents = null;
let cacheExpiry = 0;
const CACHE_TTL_MS = 5 * 60_000;

async function loadOAuth() {
  let creds;
  try {
    creds = JSON.parse(await fs.readFile(CREDENTIALS_FILE, 'utf8'));
  } catch (err) {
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
