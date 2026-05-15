/**
 * One-time script: rename Google Calendar calendars to match dashboard areas.
 * Run: node scripts/rename-calendars.mjs
 */
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { google } from 'googleapis';

const CONFIG_DIR = path.join(os.homedir(), '.config', 'cowork-dashboard');
const CRED_FILE  = path.join(CONFIG_DIR, 'credentials.json');
const TOKEN_FILE = path.join(CONFIG_DIR, 'token.json');

const creds = JSON.parse(await fs.readFile(CRED_FILE, 'utf8'));
const token = JSON.parse(await fs.readFile(TOKEN_FILE, 'utf8'));

const { client_id, client_secret, redirect_uris } = creds.installed ?? creds.web;
const oAuth2 = new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);
oAuth2.setCredentials(token);

const cal = google.calendar({ version: 'v3', auth: oAuth2 });

// Calendars to rename:
// - User-owned ones → rename the actual calendar (calendars.patch)
// - Classroom/read-only ones → set local summaryOverride (calendarList.patch)
const renames = [
  // User's primary calendar
  {
    calendarId: 'jiricernohous9@gmail.com',
    newName: 'Osobní',
    ownedCalendar: true,
  },
  // "Investing in me" → Invest  (user-created)
  {
    calendarId: '28a9cc14b90dd1f50a93decc061ac2d0c2e4902659ce929771882ac6d1ee53ca@group.calendar.google.com',
    newName: 'Invest',
    ownedCalendar: true,
  },
  // "doucuji.eu" → Tutoring  (user-created)
  {
    calendarId: '0960ef0f8df4e76e9e001b5a3b1fc97124358794eee0fb46e23441f89e006205@group.calendar.google.com',
    newName: 'Tutoring',
    ownedCalendar: true,
  },
  // "CVUT" (Classroom calendar) → ČVUT  (summaryOverride)
  {
    calendarId: 'classroom105270555613216220252@group.calendar.google.com',
    newName: 'ČVUT',
    ownedCalendar: false,
  },
];

for (const { calendarId, newName, ownedCalendar } of renames) {
  try {
    if (ownedCalendar) {
      await cal.calendars.patch({
        calendarId,
        requestBody: { summary: newName },
      });
      console.log(`✓ Renamed calendar → ${newName}  (${calendarId.slice(0, 20)}…)`);
    } else {
      await cal.calendarList.patch({
        calendarId,
        requestBody: { summaryOverride: newName },
      });
      console.log(`✓ Set display name → ${newName}  (${calendarId.slice(0, 20)}…)`);
    }
  } catch (err) {
    console.error(`✗ Failed ${calendarId.slice(0, 30)}…: ${err.message}`);
    // Fallback: try calendarList summaryOverride
    if (ownedCalendar) {
      try {
        await cal.calendarList.patch({
          calendarId,
          requestBody: { summaryOverride: newName },
        });
        console.log(`  ↩ Fallback to summaryOverride → ${newName}`);
      } catch (e2) {
        console.error(`  ✗ Fallback also failed: ${e2.message}`);
      }
    }
  }
}

console.log('\nDone. Restart the app or press Sync to reload calendar names.');
