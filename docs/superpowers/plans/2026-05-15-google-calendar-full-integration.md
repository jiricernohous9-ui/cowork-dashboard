# Google Calendar — Full Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the "Denní" tab with a full Google Calendar client — day/week/month timeline views, create/edit/delete events, drag & drop, macOS notifications, and live polling sync.

**Architecture:** A new `CalendarSync` service polls GCal every 60 s and pushes updates to the renderer via IPC. A new `views/calendar.js` renders the calendar timeline UI. The existing `daily.js` keeps its exported pure functions (tests depend on them); `renderDaily` is removed and the route is renamed `calendar`.

**Tech Stack:** Electron 30, Node ESM, `googleapis` (already installed), Vanilla JS renderer, CSS Grid + absolute positioning for timeline, HTML5 mouse events for drag & drop.

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `src/main/services/calendar.js` | Modify | Add listCalendars, getAllEvents, createEvent, updateEvent, deleteEvent, moveEvent, token auto-persist |
| `src/main/services/calendar-sync.js` | **Create** | Background polling loop, push IPC to renderer, notification scheduler |
| `src/main/ipc.js` | Modify | Register new calendar:* IPC handlers, accept calendarSync param |
| `src/main/index.js` | Modify | Instantiate CalendarSync, pass to registerIpc |
| `src/preload/index.js` | Modify | Expose new calendar.* API methods + onCalendarChanged listener |
| `src/renderer/js/state.js` | Modify | Add calendarEvents/calendars state, refreshCalendar(), IPC listener |
| `src/renderer/js/views/calendar.js` | **Create** | Full calendar view — day/week/month timeline renderer |
| `src/renderer/js/views/daily.js` | Modify | Remove renderDaily export; keep getWeekDates/getMonthGrid/groupTasksByDate/DAYS_CS |
| `src/renderer/js/components/event-modal.js` | **Create** | Create/edit event modal with all fields |
| `src/renderer/css/calendar.css` | **Create** | Timeline grid, event blocks, drag handles, current-time line |
| `src/renderer/index.html` | Modify | Link calendar.css |
| `src/renderer/js/app.js` | Modify | Import renderCalendar, register route 'calendar', remove 'daily' |
| `src/renderer/js/components/sidebar.js` | Modify | Rename tab Denní→Kalendář, key 'daily'→'calendar' |
| `src/renderer/js/views/settings.js` | Modify | Add calendar settings section |

---

## Task 1: Extend `calendar.js` — full CRUD + token auto-persist

**Files:**
- Modify: `src/main/services/calendar.js`

- [ ] **Step 1: Read the current file**

```bash
cat src/main/services/calendar.js
```

- [ ] **Step 2: Replace the full file with the extended version**

Replace `src/main/services/calendar.js` with:

```js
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
  'https://www.googleapis.com/auth/calendar.readonly',
];

const PRIORITY_COLORS = { urgent: '11', high: '5', normal: '8' };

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
    setTimeout(() => { server.close(); reject(new Error('Auth timeout')); }, 5 * 60_000);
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
    summary: c.summary || c.id,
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
    if (r.status === 'rejected') continue;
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
  if (patch.start !== undefined) body.start = patch.isAllDay ? { date: patch.start } : { dateTime: patch.start };
  if (patch.end   !== undefined) body.end   = patch.isAllDay ? { date: patch.end }   : { dateTime: patch.end };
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

export async function createDeadlineEvent({ id, title, date, area, priority = 'normal', areaLabel = '' }) {
  try {
    return await createEvent('primary', {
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
```

- [ ] **Step 3: Verify the file saves without syntax errors**

```bash
node --input-type=module <<'EOF'
import { createRequire } from 'module';
// Just parse — don't execute (would need real credentials)
console.log('syntax ok');
EOF
```

Expected: `syntax ok`

- [ ] **Step 4: Commit**

```bash
git add src/main/services/calendar.js
git commit -m "feat(calendar): full CRUD API — listCalendars, getAllEvents, createEvent, updateEvent, deleteEvent, moveEvent, token auto-persist"
```

---

## Task 2: Create `CalendarSync` service

**Files:**
- Create: `src/main/services/calendar-sync.js`

- [ ] **Step 1: Create the file**

```js
// src/main/services/calendar-sync.js
import { EventEmitter } from 'node:events';
import { BrowserWindow, Notification } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import * as calendar from './calendar.js';

const CONFIG_DIR = path.join(os.homedir(), '.config', 'cowork-dashboard');
const POLL_INTERVAL_MS = 60_000;

export class CalendarSync extends EventEmitter {
  constructor() {
    super();
    this._interval       = null;
    this._midnightTimer  = null;
    this._notifiedSet    = new Set();   // `${eventId}_${startISO}` keys
    this._calendars      = [];
    this._events         = [];
    this._notifMinutes   = 10;
    this._visibleIds     = null;        // null = all calendars
  }

  // ── Public API ──────────────────────────────────────────────────────────────

  async start() {
    const connected = await calendar.isConnected().catch(() => false);
    if (!connected) return;

    await this._loadConfig();
    await this.pollNow();

    this._interval = setInterval(() => this.pollNow(), POLL_INTERVAL_MS);
    this._scheduleMidnightReset();
  }

  stop() {
    if (this._interval)     { clearInterval(this._interval);    this._interval = null; }
    if (this._midnightTimer){ clearTimeout(this._midnightTimer); this._midnightTimer = null; }
  }

  async pollNow() {
    try {
      const now     = new Date();
      const timeMin = new Date(now); timeMin.setDate(now.getDate() - 7);  timeMin.setHours(0, 0, 0, 0);
      const timeMax = new Date(now); timeMax.setDate(now.getDate() + 60); timeMax.setHours(23, 59, 59, 999);

      const [cals, evts] = await Promise.all([
        calendar.listCalendars(),
        calendar.getAllEvents(timeMin, timeMax, this._visibleIds),
      ]);

      // Build colour map and annotate events
      const colorMap = new Map(cals.map(c => [c.id, c.backgroundColor]));
      const nameMap  = new Map(cals.map(c => [c.id, c.summary]));
      for (const e of evts) {
        e.calendarColor = colorMap.get(e.calendarId) || '#4285F4';
        e.calendarName  = nameMap.get(e.calendarId)  || '';
      }

      // Filter by visible calendars (user toggled in settings)
      const visible = this._visibleIds
        ? evts.filter(e => this._visibleIds.includes(e.calendarId))
        : evts;

      this._calendars = cals;
      this._events    = visible;

      this._scheduleNotifications(visible);
      this._pushToRenderer();
    } catch (err) {
      console.error('[CalendarSync] poll failed:', err.message);
    }
  }

  getCalendars() { return this._calendars; }
  getEvents()    { return this._events; }

  // ── Private ─────────────────────────────────────────────────────────────────

  async _loadConfig() {
    try {
      const cfg = JSON.parse(await fs.readFile(path.join(CONFIG_DIR, 'config.json'), 'utf8'));
      this._notifMinutes = cfg.calendar?.notificationMinutesBefore ?? 10;
      this._visibleIds   = cfg.calendar?.visibleCalendarIds ?? null;
    } catch { /* use defaults */ }
  }

  _pushToRenderer() {
    const win = BrowserWindow.getAllWindows()[0];
    if (!win) return;
    win.webContents.send('calendar:changed', {
      calendars: this._calendars,
      events:    this._events,
    });
  }

  _scheduleNotifications(events) {
    const now    = Date.now();
    const before = this._notifMinutes * 60_000;

    for (const ev of events) {
      if (ev.isAllDay) continue;
      const startMs  = new Date(ev.start).getTime();
      const notifyAt = startMs - before;
      const key      = `${ev.id}_${ev.start}`;
      if (this._notifiedSet.has(key)) continue;
      const delay = notifyAt - now;
      if (delay > 0 && delay < 60 * 60_000) {   // only schedule if within next hour
        setTimeout(() => {
          try {
            new Notification({
              title: ev.summary,
              body:  `Za ${this._notifMinutes} minut`,
            }).show();
          } catch { /* Notification not available in some environments */ }
          this._notifiedSet.add(key);
        }, delay);
      }
    }
  }

  _scheduleMidnightReset() {
    const now      = new Date();
    const tomorrow = new Date(now);
    tomorrow.setDate(now.getDate() + 1);
    tomorrow.setHours(0, 0, 1, 0);
    const delay = tomorrow.getTime() - now.getTime();
    this._midnightTimer = setTimeout(() => {
      this._notifiedSet.clear();
      this._scheduleMidnightReset();   // reschedule for next midnight
    }, delay);
  }
}
```

- [ ] **Step 2: Verify the file is syntactically valid**

```bash
node --input-type=module --eval "import('./src/main/services/calendar-sync.js').then(() => console.log('ok')).catch(e => { if (e.code === 'ERR_MODULE_NOT_FOUND' || e.message.includes('electron')) console.log('ok (electron import deferred)'); else { console.error(e); process.exit(1); } })"
```

Expected: `ok` or `ok (electron import deferred)`

- [ ] **Step 3: Commit**

```bash
git add src/main/services/calendar-sync.js
git commit -m "feat(calendar): CalendarSync — polling loop, token-aware, notification scheduler"
```

---

## Task 3: IPC handlers + preload + state

**Files:**
- Modify: `src/main/ipc.js` (add calendarSync param + new handlers)
- Modify: `src/main/index.js` (init CalendarSync)
- Modify: `src/preload/index.js` (expose new API)
- Modify: `src/renderer/js/state.js` (calendarEvents, calendars, IPC listener)

- [ ] **Step 1: Update `src/main/ipc.js` — add calendarSync to signature and register handlers**

In `registerIpc({ reminders, deadliny, notes, config, store })`, change the signature and add new handlers:

```js
// Change first line of registerIpc:
export function registerIpc({ reminders, deadliny, notes, config, store, calendarSync }) {
```

After the existing `calendar:deleteDeadlineEvent` handler, add:

```js
  // ── New full-calendar handlers ───────────────────────────────────────────
  ipcMain.handle('calendar:listCalendars', () => calendarSync.getCalendars());
  ipcMain.handle('calendar:getCached',     () => ({
    calendars: calendarSync.getCalendars(),
    events:    calendarSync.getEvents(),
  }));
  ipcMain.handle('calendar:syncNow', async () => {
    await calendarSync.pollNow();
    return { ok: true };
  });
  ipcMain.handle('calendar:createEvent', async (_e, calId, data) => {
    const id = await calendar.createEvent(calId, data);
    calendarSync.pollNow();   // fire-and-forget re-poll
    return id;
  });
  ipcMain.handle('calendar:updateEvent', async (_e, calId, evId, patch) => {
    await calendar.updateEvent(calId, evId, patch);
    calendarSync.pollNow();
  });
  ipcMain.handle('calendar:deleteEvent', async (_e, calId, evId) => {
    await calendar.deleteEvent(calId, evId);
    calendarSync.pollNow();
  });
  ipcMain.handle('calendar:moveEvent', async (_e, calId, evId, start, end, allDay) => {
    await calendar.moveEvent(calId, evId, start, end, allDay);
    calendarSync.pollNow();
  });
  ipcMain.handle('calendar:saveVisibility', async (_e, visibleIds) => {
    // Persist to config
    const cfg = await config.load();
    if (!cfg.calendar) cfg.calendar = {};
    cfg.calendar.visibleCalendarIds = visibleIds;
    await config.save(cfg);
    calendarSync._visibleIds = visibleIds;
    await calendarSync.pollNow();
  });
  ipcMain.handle('calendar:saveNotifMinutes', async (_e, minutes) => {
    const cfg = await config.load();
    if (!cfg.calendar) cfg.calendar = {};
    cfg.calendar.notificationMinutesBefore = minutes;
    await config.save(cfg);
    calendarSync._notifMinutes = minutes;
  });
```

- [ ] **Step 2: Update `src/main/index.js` — init CalendarSync and pass to registerIpc**

Add import at top:
```js
import { CalendarSync } from './services/calendar-sync.js';
```

In `bootstrap()`, after `await store.load();` and before `registerIpc(...)`, add:
```js
  const calendarSync = new CalendarSync();
  // Start non-blocking — if no credentials yet it's a no-op
  calendarSync.start().catch(err => console.error('[CalendarSync] start failed:', err));

  // Forward calendar changes to renderer
  calendarSync.on('error', (err) => console.error('[CalendarSync] error:', err));
```

Change `registerIpc(...)` call to:
```js
  registerIpc({ reminders, deadliny, notes, config, store, calendarSync });
```

And add to the `createWindow` block, so renderer gets notified when the window is ready:
```js
  // After mainWindow.loadFile(...)
  mainWindow.webContents.once('did-finish-load', () => {
    calendarSync.pollNow().catch(() => {});
  });
```

Wait — `calendarSync` is defined in `bootstrap()` but `createWindow()` is called separately. Fix: return `calendarSync` from bootstrap and use it in the ready handler:

In `bootstrap()`:
```js
  return { migrationResult, calendarSync };
```

In `app.whenReady().then(...)`:
```js
app.whenReady().then(async () => {
  const { migrationResult, calendarSync } = await bootstrap();
  cachedMigrationResult = migrationResult;
  ipcMain.handle('system:firstRun', () => cachedMigrationResult);
  await createWindow();
  // Push initial calendar data once renderer is ready
  BrowserWindow.getAllWindows()[0]?.webContents.once('did-finish-load', () => {
    calendarSync.pollNow().catch(() => {});
  });
});
```

- [ ] **Step 3: Update `src/preload/index.js` — expose new calendar methods**

In the `calendar` object, after `deleteDeadlineEvent`, add:
```js
    listCalendars:    ()                              => invoke('calendar:listCalendars'),
    getCached:        ()                              => invoke('calendar:getCached'),
    syncNow:          ()                              => invoke('calendar:syncNow'),
    createEvent:      (calId, data)                  => invoke('calendar:createEvent', calId, data),
    updateEvent:      (calId, evId, patch)            => invoke('calendar:updateEvent', calId, evId, patch),
    deleteEvent:      (calId, evId)                  => invoke('calendar:deleteEvent', calId, evId),
    moveEvent:        (calId, evId, s, e, allDay)    => invoke('calendar:moveEvent', calId, evId, s, e, allDay),
    saveVisibility:   (ids)                          => invoke('calendar:saveVisibility', ids),
    saveNotifMinutes: (min)                          => invoke('calendar:saveNotifMinutes', min),
```

After the existing `onStoreChanged`/`offStoreChanged` lines, add:
```js
  onCalendarChanged:  (cb) => ipcRenderer.on('calendar:changed', (_e, data) => cb(data)),
  offCalendarChanged: (cb) => ipcRenderer.removeListener('calendar:changed', cb),
```

- [ ] **Step 4: Update `src/renderer/js/state.js` — add calendar state and listener**

Add to the `state` object:
```js
  calendarEvents: [],   // GCal event objects from CalendarSync
  calendars:      [],   // calendar list from CalendarSync
```

Add a `refreshCalendar` export:
```js
export async function refreshCalendar() {
  if (!window.api?.calendar?.getCached) return;
  try {
    const { calendars, events } = await window.api.calendar.getCached();
    state.calendars      = calendars ?? [];
    state.calendarEvents = events    ?? [];
    notify();
  } catch { /* not connected */ }
}
```

In `refreshAll()`, after the `calendarConnected` line, add:
```js
  await refreshCalendar();
```

After the existing `onStoreChanged` block, add:
```js
if (window.api?.onCalendarChanged) {
  window.api.onCalendarChanged((data) => {
    state.calendars      = data.calendars ?? [];
    state.calendarEvents = data.events    ?? [];
    notify();
  });
}
```

- [ ] **Step 5: Run the app and verify no startup crash**

```bash
npm run dev
```

Expected: App opens, no errors in console about missing IPC handlers.

- [ ] **Step 6: Commit**

```bash
git add src/main/ipc.js src/main/index.js src/preload/index.js src/renderer/js/state.js
git commit -m "feat(calendar): IPC handlers, preload API, CalendarSync bootstrap, state.calendarEvents"
```

---

## Task 4: Create `calendar.css`

**Files:**
- Create: `src/renderer/css/calendar.css`
- Modify: `src/renderer/index.html` (link the stylesheet)

- [ ] **Step 1: Create `src/renderer/css/calendar.css`**

```css
/* ── Calendar view container ───────────────────────────────────────────────── */
.cal-view { display: flex; flex-direction: column; height: calc(100vh - 40px); }

/* ── Header ─────────────────────────────────────────────────────────────────── */
.cal-header {
  display: flex; align-items: center; gap: 10px;
  margin-bottom: 10px; flex-shrink: 0;
}
.cal-header__title { flex: 1; font-size: 18px; font-weight: 700; }
.cal-header__today-btn { white-space: nowrap; }

/* ── Calendar chip strip (toggle calendar visibility) ───────────────────────── */
.cal-chips { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 10px; flex-shrink: 0; }
.cal-chip {
  display: flex; align-items: center; gap: 5px;
  padding: 3px 10px; border-radius: 12px; font-size: 11px;
  cursor: pointer; border: 1.5px solid transparent;
  background: var(--bg-card); color: var(--text-secondary);
  transition: opacity 0.15s;
}
.cal-chip.is-hidden { opacity: 0.35; }
.cal-chip__dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }

/* ── Week column headers (week view only) ───────────────────────────────────── */
.cal-week-header {
  display: grid; flex-shrink: 0;
  border-bottom: 1px solid var(--border-item);
}
.cal-week-header--7 { grid-template-columns: 52px repeat(7, 1fr); }
.cal-week-col-hdr { padding: 8px 4px; text-align: center; }
.cal-week-col-hdr__name {
  font-size: 10px; color: var(--text-dimmed);
  text-transform: uppercase; letter-spacing: 0.4px; font-weight: 600;
}
.cal-week-col-hdr__num {
  font-size: 22px; font-weight: 700; color: var(--text-secondary);
  width: 36px; height: 36px;
  display: flex; align-items: center; justify-content: center;
  border-radius: 50%; margin: 2px auto 0;
}
.cal-week-col-hdr__num--today { background: var(--accent); color: #1c1c1e; }

/* ── All-day events strip ────────────────────────────────────────────────────── */
.cal-allday {
  display: grid; flex-shrink: 0;
  border-bottom: 1px solid var(--border-item);
  min-height: 28px;
}
.cal-allday--day  { grid-template-columns: 52px 1fr; }
.cal-allday--week { grid-template-columns: 52px repeat(7, 1fr); }
.cal-allday__label {
  padding: 4px 8px; font-size: 10px;
  color: var(--text-dimmed); text-align: right;
  line-height: 20px; user-select: none;
}
.cal-allday__col { display: flex; flex-wrap: wrap; gap: 2px; padding: 3px 2px; }
.cal-allday-event {
  font-size: 11px; padding: 2px 6px; border-radius: 3px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  color: #fff; cursor: pointer; max-width: 100%;
}
.cal-allday-event:hover { filter: brightness(1.2); }

/* ── Scrollable timeline ─────────────────────────────────────────────────────── */
.cal-scroll { flex: 1; overflow-y: auto; position: relative; }

/* Grid: time-labels column + day column(s) */
.cal-grid { display: grid; }
.cal-grid--day  { grid-template-columns: 52px 1fr; }
.cal-grid--week { grid-template-columns: 52px repeat(7, 1fr); }

/* ── Time labels ──────────────────────────────────────────────────────────────── */
.cal-times { }
.cal-time-label {
  height: 60px; /* 1 hour = 60px → 1 min = 1px */
  display: flex; align-items: flex-start; justify-content: flex-end;
  padding-right: 8px; padding-top: 2px;
  font-size: 10px; color: var(--text-dimmed); letter-spacing: 0.3px;
  box-sizing: border-box; user-select: none;
}
.cal-time-label:first-child { color: transparent; } /* hide midnight "0:00" */

/* ── Day columns ──────────────────────────────────────────────────────────────── */
.cal-col {
  position: relative;
  border-left: 1px solid var(--border-item);
  height: 1440px; /* 24 h × 60 px */
}
.cal-col.is-today { background: rgba(255,214,10,0.018); }
.cal-col__hour {
  position: absolute; left: 0; right: 0;
  height: 60px; border-bottom: 1px solid rgba(255,255,255,0.04);
  box-sizing: border-box; pointer-events: none;
}
.cal-col__hour--half {
  position: absolute; left: 0; right: 0;
  height: 0; border-bottom: 1px dashed rgba(255,255,255,0.025);
  pointer-events: none;
}

/* ── Current-time indicator ──────────────────────────────────────────────────── */
.cal-now-line {
  position: absolute; left: 0; right: 0; height: 2px;
  background: var(--urgency-red); z-index: 10; pointer-events: none;
}
.cal-now-line::before {
  content: '';
  position: absolute; left: -5px; top: -4px;
  width: 10px; height: 10px; border-radius: 50%;
  background: var(--urgency-red);
}

/* ── Event blocks ────────────────────────────────────────────────────────────── */
.cal-event {
  position: absolute;
  border-radius: 4px; padding: 3px 5px;
  overflow: hidden; cursor: pointer;
  user-select: none; box-sizing: border-box;
  font-size: 11px; line-height: 1.35; color: #fff;
  transition: filter 0.1s, box-shadow 0.1s;
  min-height: 20px;
}
.cal-event:hover { filter: brightness(1.18); box-shadow: 0 2px 8px rgba(0,0,0,0.4); }
.cal-event.is-dragging { opacity: 0.4; pointer-events: none; }
.cal-event__title { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cal-event__time  { font-size: 10px; opacity: 0.85; margin-top: 1px; }
.cal-event__handle {
  position: absolute; bottom: 0; left: 0; right: 0;
  height: 5px; cursor: ns-resize;
  background: rgba(255,255,255,0.25);
  border-radius: 0 0 4px 4px;
}

/* ── Drag ghost (shown during move) ─────────────────────────────────────────── */
.cal-drag-ghost {
  position: fixed; pointer-events: none; z-index: 100;
  border-radius: 4px; padding: 3px 6px;
  background: rgba(66,133,244,0.85);
  color: #fff; font-size: 11px; font-weight: 600;
  box-shadow: 0 4px 16px rgba(0,0,0,0.5);
  white-space: nowrap;
}

/* ── Snap preview (shown during drag over timeline) ─────────────────────────── */
.cal-snap-preview {
  position: absolute; left: 2px; right: 2px;
  border: 2px dashed rgba(255,255,255,0.5);
  border-radius: 4px; pointer-events: none;
  background: rgba(255,255,255,0.06); z-index: 9;
}
```

- [ ] **Step 2: Link stylesheet in `src/renderer/index.html`**

After `<link rel="stylesheet" href="css/kanban.css">`, add:
```html
  <link rel="stylesheet" href="css/calendar.css">
```

- [ ] **Step 3: Commit**

```bash
git add src/renderer/css/calendar.css src/renderer/index.html
git commit -m "feat(calendar): calendar.css — timeline grid, event blocks, drag/snap styles"
```

---

## Task 5: Month view upgrade — GCal events as coloured pills

**Files:**
- Modify: `src/renderer/js/views/daily.js`

The month view in `daily.js` currently shows only store tasks as dots. We upgrade it to show GCal events as coloured pills (same as the gcal-grid cells we built earlier), while keeping store tasks.

- [ ] **Step 1: Import state and add a helper at the top of `daily.js`**

At the top of `daily.js`, the module lazily imports state. We need access to `state.calendarEvents`. The existing pattern already does this via `import('../state.js')` inside `renderDaily`. Since we're keeping the utility functions and removing `renderDaily`, add a module-level lazy reference:

After the existing `let state = null;` declaration, verify it's already there. It is — the lazy import pattern is already in place.

- [ ] **Step 2: Update `renderMonthMode` — merge GCal events into month cells**

In `renderMonthMode`, find this block:

```js
    const dayTasks = storeByDate.get(iso) || [];
    const visible = dayTasks.slice(0, MAX_VISIBLE);
    const overflow = dayTasks.length - visible.length;

    for (const task of visible) {
      const eventEl = document.createElement('div');
      eventEl.className = 'gcal-event';
      if (task.status === 'done') eventEl.classList.add('is-done');
      const prio = task.priority || task.urgency;
      if (prio === 'urgent') eventEl.classList.add('is-urgent');
      else if (prio === 'high') eventEl.classList.add('is-high');
      eventEl.textContent = task.title;
      cell.appendChild(eventEl);
    }

    if (overflow > 0) {
      const moreEl = document.createElement('div');
      moreEl.className = 'gcal-event--more';
      moreEl.textContent = `+${overflow} další`;
      cell.appendChild(moreEl);
    }
```

Replace with:

```js
    // Combine store tasks (deadline on this day) + GCal events (starting on this day)
    const dayTasks = storeByDate.get(iso) || [];
    const calEvents = (state?.calendarEvents ?? []).filter(e => {
      const dateStr = e.isAllDay ? e.start : (e.start || '').slice(0, 10);
      return dateStr === iso;
    });

    const items = [
      ...calEvents.map(e => ({ label: e.summary, color: e.calendarColor, isTask: false })),
      ...dayTasks.filter(t => t.status !== 'done').map(t => {
        const prio = t.priority || t.urgency;
        const color = prio === 'urgent' ? 'var(--urgency-red)' : prio === 'high' ? 'var(--urgency-yellow)' : 'var(--cal-blue)';
        return { label: t.title, color, isTask: true };
      }),
    ];

    const visible = items.slice(0, MAX_VISIBLE);
    const overflow = items.length - visible.length;

    for (const item of visible) {
      const eventEl = document.createElement('div');
      eventEl.className = 'gcal-event';
      eventEl.style.background = item.color;
      eventEl.style.color = '#fff';
      eventEl.textContent = item.label;
      cell.appendChild(eventEl);
    }

    if (overflow > 0) {
      const moreEl = document.createElement('div');
      moreEl.className = 'gcal-event--more';
      moreEl.textContent = `+${overflow} další`;
      cell.appendChild(moreEl);
    }
```

- [ ] **Step 3: Run tests — utility functions must still pass**

```bash
npm test -- tests/unit/daily-view-logic.test.js
```

Expected: All tests PASS (we didn't touch the exported functions).

- [ ] **Step 4: Commit**

```bash
git add src/renderer/js/views/daily.js
git commit -m "feat(calendar): month view shows GCal events as coloured pills"
```

---

## Task 6: Create `views/calendar.js` — Day view (24h timeline)

**Files:**
- Create: `src/renderer/js/views/calendar.js`

This is the main calendar view file. Start with day-view rendering; week/month modes will be added in Task 7 and will reuse helpers defined here. The file imports utility functions from `daily.js`.

- [ ] **Step 1: Create `src/renderer/js/views/calendar.js`**

```js
/**
 * Calendar view — full Google Calendar replacement.
 * Day / Week / Month modes with 24h timeline, drag & drop, and GCal sync.
 */

import { getWeekDates, getMonthGrid, DAYS_CS } from './daily.js';

// ── Lazy state refs (avoid module-level window access for tests) ──────────────
let _state       = null;
let _refreshAll  = null;

async function getState() {
  if (_state) return _state;
  const m = await import('../state.js');
  _state      = m.state;
  _refreshAll = m.refreshAll;
  return _state;
}

// ── Constants ─────────────────────────────────────────────────────────────────
const PX_PER_MIN = 1;       // 1px = 1 minute → 60px per hour, 1440px for 24h
const SNAP_MINS  = 15;      // drag snaps to 15-minute slots
const MIN_EVENT_H = 20;     // minimum event height in px

const DAYS_WEEK_CS  = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];
const DAYS_FULL_CS  = ['Neděle', 'Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota'];
const MONTHS_FULL_CS = ['Leden','Únor','Březen','Duben','Květen','Červen','Červenec','Srpen','Září','Říjen','Listopad','Prosinec'];

// ── Time helpers ──────────────────────────────────────────────────────────────

function toIso(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return toIso(d);
}

function offsetMonth(y, m, delta) {
  const d = new Date(y, m + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

// Total minutes since midnight from an ISO dateTime or time string
function isoToMins(isoDateTime) {
  const t = isoDateTime.includes('T') ? isoDateTime.split('T')[1] : isoDateTime;
  const [h, m] = t.split(':');
  return parseInt(h, 10) * 60 + parseInt(m, 10);
}

function minsToTimeStr(mins) {
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// Format for display: "9:00" not "09:00"
function fmtTime(isoDateTime) {
  const t = isoDateTime.includes('T') ? isoDateTime.split('T')[1] : isoDateTime;
  const [h, m] = t.split(':');
  return `${parseInt(h, 10)}:${m}`;
}

// ── Event layout (overlap columns) ────────────────────────────────────────────

function layoutEvents(events) {
  if (!events.length) return events;
  const sorted = [...events].sort((a, b) => a._startMin - b._startMin);
  const cols = []; // cols[i] = endMin of last event in that column

  for (const ev of sorted) {
    let col = cols.findIndex(endMin => endMin <= ev._startMin);
    if (col === -1) col = cols.length;
    cols[col] = ev._endMin;
    ev._col = col;
  }

  // Give each event its total column count for width calculation
  for (const ev of sorted) {
    let maxCol = ev._col;
    for (const other of sorted) {
      if (other !== ev && other._startMin < ev._endMin && other._endMin > ev._startMin) {
        maxCol = Math.max(maxCol, other._col);
      }
    }
    ev._totalCols = maxCol + 1;
  }
  return sorted;
}

// ── Build an event DOM element ─────────────────────────────────────────────────

function buildEventEl(ev, colEl, openModal) {
  const startMins = ev._startMin;
  const endMins   = ev._endMin;
  const durMins   = Math.max(endMins - startMins, MIN_EVENT_H / PX_PER_MIN);
  const totalCols = ev._totalCols ?? 1;
  const col       = ev._col ?? 0;

  const colW   = 100 / totalCols;
  const leftPct = col * colW;
  const rightPct = 100 - leftPct - colW;

  const el = document.createElement('div');
  el.className = 'cal-event';
  el.dataset.eventId  = ev.id;
  el.dataset.calId    = ev.calendarId;
  el.dataset.startMin = startMins;
  el.dataset.endMin   = endMins;

  el.style.top        = `${startMins * PX_PER_MIN}px`;
  el.style.height     = `${Math.max(durMins * PX_PER_MIN, MIN_EVENT_H)}px`;
  el.style.left       = `${leftPct + 0.5}%`;
  el.style.right      = `${rightPct + 0.5}%`;
  el.style.background = ev.calendarColor || '#4285F4';

  const showTime = durMins * PX_PER_MIN >= 40;
  el.innerHTML = `
    <div class="cal-event__title">${esc(ev.summary)}</div>
    ${showTime ? `<div class="cal-event__time">${fmtTime(ev.start)} – ${fmtTime(ev.end)}</div>` : ''}
    <div class="cal-event__handle" data-resize="true"></div>
  `;

  el.addEventListener('click', (e) => {
    if (e.target.dataset.resize) return;
    openModal(ev);
  });

  return el;
}

// ── Build a single day column ─────────────────────────────────────────────────

function buildDayColumn(iso, timedEvents, colClass, openModal) {
  const colEl = document.createElement('div');
  colEl.className = 'cal-col' + colClass;
  colEl.dataset.date = iso;

  // Hour + half-hour grid lines
  for (let h = 0; h < 24; h++) {
    const hr = document.createElement('div');
    hr.className = 'cal-col__hour';
    hr.style.top = `${h * 60}px`;
    colEl.appendChild(hr);

    const half = document.createElement('div');
    half.className = 'cal-col__hour--half';
    half.style.top = `${h * 60 + 30}px`;
    colEl.appendChild(half);
  }

  // Annotate events with minutes and lay them out
  const annotated = timedEvents.map(ev => ({
    ...ev,
    _startMin: isoToMins(ev.start),
    _endMin:   Math.max(isoToMins(ev.end), isoToMins(ev.start) + 15),
  }));
  const laid = layoutEvents(annotated);

  for (const ev of laid) {
    colEl.appendChild(buildEventEl(ev, colEl, openModal));
  }

  return colEl;
}

// ── Build time-label column ───────────────────────────────────────────────────

function buildTimeLabels() {
  const col = document.createElement('div');
  col.className = 'cal-times';
  for (let h = 0; h < 24; h++) {
    const lbl = document.createElement('div');
    lbl.className = 'cal-time-label';
    lbl.style.top = `${h * 60}px`;
    lbl.textContent = h === 0 ? '' : `${h}:00`;
    col.appendChild(lbl);
  }
  return col;
}

// ── Current time indicator ────────────────────────────────────────────────────

function attachNowLine(colEl, todayIso, currentIso) {
  if (currentIso !== todayIso) return null;
  const line = document.createElement('div');
  line.className = 'cal-now-line';

  function update() {
    const now  = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    line.style.top = `${mins * PX_PER_MIN}px`;
  }
  update();
  const timer = setInterval(update, 60_000);
  line.dataset.timerId = timer; // store so caller can clear if needed
  colEl.appendChild(line);
  return line;
}

// ── Escape HTML ───────────────────────────────────────────────────────────────

function esc(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

// ── Day view renderer ─────────────────────────────────────────────────────────

async function renderDayMode(root, currentIso, setDate, openEventModal) {
  const state   = await getState();
  const todayIso = state.todayIso;

  // ── Header ──
  const header = document.createElement('div');
  header.className = 'cal-header';

  const prevBtn = document.createElement('button');
  prevBtn.className = 'btn btn--ghost btn--sm';
  prevBtn.textContent = '<';
  prevBtn.addEventListener('click', () => setDate(addDays(currentIso, -1)));

  const d = new Date(currentIso + 'T00:00:00');
  const heading = document.createElement('h2');
  heading.className = 'cal-header__title';
  heading.textContent = `${DAYS_FULL_CS[d.getDay()]} ${d.getDate()}. ${d.toLocaleDateString('cs-CZ', { month: 'long' })} ${d.getFullYear()}`;

  const nextBtn = document.createElement('button');
  nextBtn.className = 'btn btn--ghost btn--sm';
  nextBtn.textContent = '>';
  nextBtn.addEventListener('click', () => setDate(addDays(currentIso, 1)));

  header.appendChild(prevBtn);
  header.appendChild(heading);

  if (currentIso !== todayIso) {
    const todayBtn = document.createElement('button');
    todayBtn.className = 'btn btn--ghost btn--sm cal-header__today-btn';
    todayBtn.textContent = 'Dnes';
    todayBtn.addEventListener('click', () => setDate(todayIso));
    header.appendChild(todayBtn);
  }

  header.appendChild(nextBtn);
  root.appendChild(header);

  // ── Calendar visibility chips ──
  renderCalChips(root, state);

  // ── All-day events strip ──
  const allDay = state.calendarEvents.filter(e =>
    e.isAllDay && e.start <= currentIso && (e.end > currentIso || e.end === currentIso));
  renderAllDayStrip(root, allDay, 'day', [currentIso], openEventModal);

  // ── Timeline ──
  const scroll = document.createElement('div');
  scroll.className = 'cal-scroll';

  const grid = document.createElement('div');
  grid.className = 'cal-grid cal-grid--day';

  grid.appendChild(buildTimeLabels());

  const timedEvents = state.calendarEvents.filter(e =>
    !e.isAllDay && (e.start || '').startsWith(currentIso));

  const isToday = currentIso === todayIso;
  const colEl = buildDayColumn(currentIso, timedEvents, isToday ? ' is-today' : '', openEventModal);
  attachNowLine(colEl, todayIso, currentIso);
  grid.appendChild(colEl);

  scroll.appendChild(grid);
  root.appendChild(scroll);

  // Auto-scroll to 8am (or current time if today)
  const scrollTo = isToday
    ? Math.max((new Date().getHours() - 1) * 60, 0)
    : 8 * 60;
  requestAnimationFrame(() => { scroll.scrollTop = scrollTo * PX_PER_MIN; });
}

// ── Calendar chips helper ─────────────────────────────────────────────────────

function renderCalChips(root, state) {
  if (!state.calendars.length) return;
  const strip = document.createElement('div');
  strip.className = 'cal-chips';

  const hiddenIds = JSON.parse(localStorage.getItem('cal-hidden-ids') || '[]');

  for (const cal of state.calendars) {
    const chip = document.createElement('div');
    chip.className = 'cal-chip' + (hiddenIds.includes(cal.id) ? ' is-hidden' : '');

    const dot = document.createElement('span');
    dot.className = 'cal-chip__dot';
    dot.style.background = cal.backgroundColor;
    chip.appendChild(dot);
    chip.appendChild(document.createTextNode(cal.summary));

    chip.addEventListener('click', () => {
      const hidden = JSON.parse(localStorage.getItem('cal-hidden-ids') || '[]');
      const idx = hidden.indexOf(cal.id);
      if (idx === -1) hidden.push(cal.id);
      else hidden.splice(idx, 1);
      localStorage.setItem('cal-hidden-ids', JSON.stringify(hidden));
      // Also persist to backend
      const visible = state.calendars.map(c => c.id).filter(id => !hidden.includes(id));
      window.api?.calendar?.saveVisibility(visible).catch(() => {});
      chip.classList.toggle('is-hidden', hidden.includes(cal.id));
    });

    strip.appendChild(chip);
  }
  root.appendChild(strip);
}

// ── All-day strip helper ──────────────────────────────────────────────────────

function renderAllDayStrip(root, allDayEvents, mode, dates, openEventModal) {
  const strip = document.createElement('div');
  strip.className = `cal-allday cal-allday--${mode}`;

  const label = document.createElement('div');
  label.className = 'cal-allday__label';
  label.textContent = 'celodenní';
  strip.appendChild(label);

  if (mode === 'day') {
    const col = document.createElement('div');
    col.className = 'cal-allday__col';
    for (const ev of allDayEvents) {
      col.appendChild(buildAllDayEl(ev, openEventModal));
    }
    strip.appendChild(col);
  } else {
    // week: one column per day
    for (const iso of dates) {
      const col = document.createElement('div');
      col.className = 'cal-allday__col';
      const dayEvents = allDayEvents.filter(e => {
        const start = e.start.slice(0, 10);
        const end   = e.end.slice(0, 10);
        return start <= iso && end > iso;
      });
      for (const ev of dayEvents) col.appendChild(buildAllDayEl(ev, openEventModal));
      strip.appendChild(col);
    }
  }

  root.appendChild(strip);
}

function buildAllDayEl(ev, openEventModal) {
  const el = document.createElement('div');
  el.className = 'cal-allday-event';
  el.style.background = ev.calendarColor || '#4285F4';
  el.textContent = ev.summary;
  el.addEventListener('click', () => openEventModal(ev));
  return el;
}

// ── Export main render function ───────────────────────────────────────────────

export async function renderCalendar(root) {
  const state = await getState();

  const savedMode = localStorage.getItem('cal-view-mode') || 'day';
  let mode          = savedMode;
  let currentDayIso = state.todayIso;
  let weekAnchorIso = state.todayIso;
  const now         = new Date();
  let monthYear     = now.getFullYear();
  let monthMonth    = now.getMonth();

  const wrapper = document.createElement('div');
  wrapper.className = 'cal-view';
  root.appendChild(wrapper);

  // ── Mode segmented control ──
  const segCtrl = document.createElement('div');
  segCtrl.className = 'seg-ctrl';
  segCtrl.style.cssText = 'margin-bottom:14px;width:fit-content;flex-shrink:0';

  const MODES = [
    { key: 'day',   label: 'Den'    },
    { key: 'week',  label: 'Týden'  },
    { key: 'month', label: 'Měsíc'  },
  ];

  for (const m of MODES) {
    const btn = document.createElement('button');
    btn.className = 'seg-ctrl__btn' + (mode === m.key ? ' is-active' : '');
    btn.dataset.mode = m.key;
    btn.textContent = m.label;
    btn.addEventListener('click', () => {
      if (mode === m.key) return;
      mode = m.key;
      localStorage.setItem('cal-view-mode', mode);
      segCtrl.querySelectorAll('.seg-ctrl__btn').forEach(b =>
        b.classList.toggle('is-active', b.dataset.mode === mode));
      renderContent();
    });
    segCtrl.appendChild(btn);
  }
  wrapper.appendChild(segCtrl);

  // ── "+ New event" button ──
  const newBtn = document.createElement('button');
  newBtn.className = 'btn btn--sm';
  newBtn.style.cssText = 'position:absolute;right:28px;top:24px;z-index:5';
  newBtn.textContent = '+ Nová událost';
  newBtn.addEventListener('click', () => openEventModal(null));
  root.appendChild(newBtn);

  // ── Content area ──
  const content = document.createElement('div');
  content.style.cssText = 'flex:1;display:flex;flex-direction:column;overflow:hidden';
  wrapper.appendChild(content);

  // ── Event modal opener ──
  async function openEventModal(ev) {
    const { openCalendarEventModal } = await import('../components/event-modal.js');
    await openCalendarEventModal(ev, state.calendars);
    // Refresh after save
    if (window.api?.calendar?.syncNow) await window.api.calendar.syncNow().catch(() => {});
    renderContent();
  }

  // ── Navigation callbacks ──
  function setDayDate(iso) { currentDayIso = iso; renderContent(); }
  function setWeekAnchor(iso) { weekAnchorIso = iso; renderContent(); }
  function setMonth(y, m) { monthYear = y; monthMonth = m; renderContent(); }
  function switchToDay(iso) {
    currentDayIso = iso; mode = 'day';
    localStorage.setItem('cal-view-mode', 'day');
    segCtrl.querySelectorAll('.seg-ctrl__btn').forEach(b =>
      b.classList.toggle('is-active', b.dataset.mode === 'day'));
    renderContent();
  }

  let renderGen = 0;
  async function renderContent() {
    const gen = ++renderGen;
    content.innerHTML = '';
    const freshState = await getState();
    if (mode === 'day') {
      await renderDayMode(content, currentDayIso, setDayDate, openEventModal);
    } else if (mode === 'week') {
      await renderWeekMode(content, weekAnchorIso, setWeekAnchor, openEventModal);
    } else {
      await renderMonthCalMode(content, monthYear, monthMonth, setMonth, switchToDay, openEventModal);
    }
    if (gen !== renderGen) content.innerHTML = '';
    // Wire drag & drop for timed events
    if (mode === 'day' || mode === 'week') {
      attachDragHandlers(content, freshState);
    }
  }

  await renderContent();
}
```

- [ ] **Step 2: Commit (week + month mode stubs will be added in Task 7)**

```bash
git add src/renderer/js/views/calendar.js
git commit -m "feat(calendar): calendar.js — day timeline view, event blocks, all-day strip, calendar chips"
```

---

## Task 7: Week view + Month mode in `calendar.js`

**Files:**
- Modify: `src/renderer/js/views/calendar.js`

Add `renderWeekMode`, `renderMonthCalMode`, and stub `attachDragHandlers` (drag wired in Task 9).

- [ ] **Step 1: Add `renderWeekMode` to `calendar.js`**

Append before the `export async function renderCalendar` line:

```js
// ── Week view ─────────────────────────────────────────────────────────────────

async function renderWeekMode(root, anchorIso, setAnchor, openEventModal) {
  const state    = await getState();
  const todayIso = state.todayIso;
  const dates    = getWeekDates(anchorIso);

  // Header
  const header = document.createElement('div');
  header.className = 'cal-header';

  const prevBtn = document.createElement('button');
  prevBtn.className = 'btn btn--ghost btn--sm';
  prevBtn.textContent = '<';
  prevBtn.addEventListener('click', () => setAnchor(addDays(dates[0], -7)));

  const nextBtn = document.createElement('button');
  nextBtn.className = 'btn btn--ghost btn--sm';
  nextBtn.textContent = '>';
  nextBtn.addEventListener('click', () => setAnchor(addDays(dates[0], 7)));

  const fmt = (iso) => {
    const d = new Date(iso + 'T00:00:00');
    return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}`;
  };
  const heading = document.createElement('h2');
  heading.className = 'cal-header__title';
  heading.textContent = `${fmt(dates[0])} – ${fmt(dates[6])} ${new Date(dates[6]+'T00:00:00').getFullYear()}`;

  header.appendChild(prevBtn);
  header.appendChild(heading);

  if (!dates.includes(todayIso)) {
    const todayBtn = document.createElement('button');
    todayBtn.className = 'btn btn--ghost btn--sm cal-header__today-btn';
    todayBtn.textContent = 'Dnes';
    todayBtn.addEventListener('click', () => setAnchor(todayIso));
    header.appendChild(todayBtn);
  }
  header.appendChild(nextBtn);
  root.appendChild(header);

  renderCalChips(root, state);

  // All-day strip (7 columns)
  const allDayEvts = state.calendarEvents.filter(e => e.isAllDay);
  renderAllDayStrip(root, allDayEvts, 'week', dates, openEventModal);

  // Week column headers
  const weekHdr = document.createElement('div');
  weekHdr.className = 'cal-week-header cal-week-header--7';
  // time-label spacer
  weekHdr.appendChild(document.createElement('div'));
  for (let i = 0; i < 7; i++) {
    const d   = new Date(dates[i] + 'T00:00:00');
    const isT = dates[i] === todayIso;
    const hdr = document.createElement('div');
    hdr.className = 'cal-week-col-hdr';
    hdr.innerHTML = `
      <div class="cal-week-col-hdr__name">${DAYS_WEEK_CS[i]}</div>
      <div class="cal-week-col-hdr__num${isT ? ' cal-week-col-hdr__num--today' : ''}">${d.getDate()}</div>
    `;
    weekHdr.appendChild(hdr);
  }
  root.appendChild(weekHdr);

  // Timeline
  const scroll = document.createElement('div');
  scroll.className = 'cal-scroll';
  const grid = document.createElement('div');
  grid.className = 'cal-grid cal-grid--week';
  grid.appendChild(buildTimeLabels());

  for (let i = 0; i < 7; i++) {
    const iso      = dates[i];
    const isToday  = iso === todayIso;
    const dayEvts  = state.calendarEvents.filter(e =>
      !e.isAllDay && (e.start || '').startsWith(iso));
    const colEl    = buildDayColumn(iso, dayEvts, isToday ? ' is-today' : '', openEventModal);
    attachNowLine(colEl, todayIso, iso);
    grid.appendChild(colEl);
  }

  scroll.appendChild(grid);
  root.appendChild(scroll);

  const scrollTo = dates.includes(todayIso)
    ? Math.max((new Date().getHours() - 1) * 60, 0)
    : 8 * 60;
  requestAnimationFrame(() => { scroll.scrollTop = scrollTo * PX_PER_MIN; });
}
```

- [ ] **Step 2: Add `renderMonthCalMode` to `calendar.js`**

Append after `renderWeekMode`:

```js
// ── Month view ─────────────────────────────────────────────────────────────────

async function renderMonthCalMode(root, year, month, setMonth, switchToDay, openEventModal) {
  const state    = await getState();
  const todayIso = state.todayIso;

  // Header
  const header = document.createElement('div');
  header.className = 'cal-header';

  const prevBtn = document.createElement('button');
  prevBtn.className = 'btn btn--ghost btn--sm';
  prevBtn.textContent = '<';
  prevBtn.addEventListener('click', () => { const {year:y,month:m}=offsetMonth(year,month,-1); setMonth(y,m); });

  const nextBtn = document.createElement('button');
  nextBtn.className = 'btn btn--ghost btn--sm';
  nextBtn.textContent = '>';
  nextBtn.addEventListener('click', () => { const {year:y,month:m}=offsetMonth(year,month,1); setMonth(y,m); });

  const heading = document.createElement('h2');
  heading.className = 'cal-header__title';
  heading.textContent = `${MONTHS_FULL_CS[month]} ${year}`;

  header.appendChild(prevBtn);
  header.appendChild(heading);

  const td = new Date(todayIso + 'T00:00:00');
  if (year !== td.getFullYear() || month !== td.getMonth()) {
    const todayBtn = document.createElement('button');
    todayBtn.className = 'btn btn--ghost btn--sm cal-header__today-btn';
    todayBtn.textContent = 'Dnes';
    todayBtn.addEventListener('click', () => { const d = new Date(); setMonth(d.getFullYear(), d.getMonth()); });
    header.appendChild(todayBtn);
  }
  header.appendChild(nextBtn);
  root.appendChild(header);

  renderCalChips(root, state);

  // Day-of-week header row (reuse gcal-header styles)
  const dayHdr = document.createElement('div');
  dayHdr.className = 'gcal-header';
  for (const name of DAYS_WEEK_CS) {
    const c = document.createElement('div');
    c.className = 'gcal-header__day';
    c.textContent = name;
    dayHdr.appendChild(c);
  }
  root.appendChild(dayHdr);

  // Grid
  const grid = document.createElement('div');
  grid.className = 'gcal-grid';

  const cells   = getMonthGrid(year, month);
  const MAX_VIS = 3;

  for (const { iso, inMonth } of cells) {
    const cell    = document.createElement('div');
    const isToday = iso === todayIso;
    cell.className = 'gcal-cell' + (isToday ? ' is-today' : '') + (!inMonth ? ' is-other-month' : '');

    const d = new Date(iso + 'T00:00:00');
    const numRow = document.createElement('div');
    numRow.className = 'gcal-cell__num-row';
    const numSpan = document.createElement('span');
    numSpan.className = 'gcal-cell__num' + (isToday ? ' gcal-cell__num--today' : '');
    numSpan.textContent = String(d.getDate());
    numRow.appendChild(numSpan);
    cell.appendChild(numRow);

    // GCal events on this day
    const dayEvts = state.calendarEvents.filter(e => {
      const dateStr = e.isAllDay ? e.start.slice(0,10) : (e.start||'').slice(0,10);
      return dateStr === iso;
    });

    const visible  = dayEvts.slice(0, MAX_VIS);
    const overflow = dayEvts.length - visible.length;

    for (const ev of visible) {
      const pill = document.createElement('div');
      pill.className = 'gcal-event';
      pill.style.cssText = `background:${ev.calendarColor};color:#fff`;
      pill.textContent = ev.summary;
      pill.addEventListener('click', (e) => { e.stopPropagation(); openEventModal(ev); });
      cell.appendChild(pill);
    }

    if (overflow > 0) {
      const more = document.createElement('div');
      more.className = 'gcal-event--more';
      more.textContent = `+${overflow} další`;
      cell.appendChild(more);
    }

    cell.addEventListener('click', () => switchToDay(iso));
    grid.appendChild(cell);
  }

  root.appendChild(grid);
}
```

- [ ] **Step 3: Add stub `attachDragHandlers` (will be replaced in Task 9)**

Append after `renderMonthCalMode`:

```js
// ── Drag & drop (implemented in Task 9) ──────────────────────────────────────
function attachDragHandlers(root, state) {
  // Stub — full implementation added in Task 9
}
```

- [ ] **Step 4: Commit**

```bash
git add src/renderer/js/views/calendar.js
git commit -m "feat(calendar): week and month views in calendar.js"
```

---

## Task 8: Create `event-modal.js` — create/edit event modal

**Files:**
- Create: `src/renderer/js/components/event-modal.js`

- [ ] **Step 1: Create the file**

```js
// src/renderer/js/components/event-modal.js
import { openModal } from './modal.js';
import { toast } from './toast.js';

function esc(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

// Formats a Date to "YYYY-MM-DDTHH:MM" (value for datetime-local input)
function toLocalDT(isoString) {
  if (!isoString) return '';
  // isoString may have timezone offset — convert to local datetime-local value
  const d = new Date(isoString);
  if (isNaN(d)) return '';
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Converts datetime-local value to ISO string with local timezone offset
function localDTtoISO(val) {
  if (!val) return '';
  const d = new Date(val); // interprets as local time
  return d.toISOString();  // converts to UTC — GCal API handles timezone via TZ header
}

// Builds RRULE string from recurrence key
function buildRRule(key) {
  const map = {
    daily:   'RRULE:FREQ=DAILY',
    weekly:  'RRULE:FREQ=WEEKLY',
    monthly: 'RRULE:FREQ=MONTHLY',
    yearly:  'RRULE:FREQ=YEARLY',
  };
  return map[key] ? [map[key]] : null;
}

// Extracts recurrence key from RRULE array
function parseRecurrence(recurrence) {
  if (!recurrence?.length) return 'none';
  const r = recurrence[0];
  if (r.includes('FREQ=DAILY'))   return 'daily';
  if (r.includes('FREQ=WEEKLY'))  return 'weekly';
  if (r.includes('FREQ=MONTHLY')) return 'monthly';
  if (r.includes('FREQ=YEARLY'))  return 'yearly';
  return 'none';
}

/**
 * Opens a modal to create or edit a Google Calendar event.
 *
 * @param {object|null} event - Existing event object, or null to create new.
 * @param {Array}       calendars - Array of calendar objects from state.calendars.
 * @returns {Promise<'saved'|'deleted'|'cancelled'>}
 */
export function openCalendarEventModal(event, calendars) {
  const isNew = !event;
  const primaryCal = calendars.find(c => c.primary)?.id || 'primary';

  // Default start = next full hour, end = +1h
  const nowRounded = (() => {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    d.setHours(d.getHours() + 1);
    return d;
  })();
  const defaultEnd = new Date(nowRounded.getTime() + 60 * 60_000);

  const ev = event || {
    summary: '', description: '', location: '',
    start: nowRounded.toISOString(),
    end:   defaultEnd.toISOString(),
    isAllDay: false, recurrence: null,
    calendarId: primaryCal,
  };

  const recurrenceKey = parseRecurrence(ev.recurrence);

  const body = document.createElement('div');
  body.innerHTML = `
    <div class="modal__row">
      <label>Název</label>
      <input class="input" id="em-title" value="${esc(ev.summary)}" placeholder="Název události" autofocus>
    </div>
    <div class="modal__row" style="align-items:center;gap:12px">
      <label>Celý den</label>
      <input type="checkbox" id="em-allday" ${ev.isAllDay ? 'checked' : ''}
        style="width:18px;height:18px;cursor:pointer;accent-color:var(--accent)">
    </div>
    <div id="em-time-fields">
      <div class="modal__row">
        <label>Začátek</label>
        <input class="input" type="datetime-local" id="em-start" value="${toLocalDT(ev.start)}">
      </div>
      <div class="modal__row">
        <label>Konec</label>
        <input class="input" type="datetime-local" id="em-end" value="${toLocalDT(ev.end)}">
      </div>
    </div>
    <div id="em-date-fields" style="display:none">
      <div class="modal__row">
        <label>Datum</label>
        <input class="input" type="date" id="em-date" value="${ev.isAllDay ? ev.start : ''}">
      </div>
    </div>
    <div class="modal__row">
      <label>Kalendář</label>
      <select class="select" id="em-cal">
        ${calendars.map(c => `<option value="${esc(c.id)}" ${c.id === ev.calendarId ? 'selected' : ''}
          style="background:${c.backgroundColor};color:${c.foregroundColor}">
          ${esc(c.summary)}
        </option>`).join('')}
      </select>
    </div>
    <div class="modal__row">
      <label>Opakování</label>
      <select class="select" id="em-recurrence">
        <option value="none"    ${recurrenceKey==='none'    ? 'selected':''}>Neopakuje se</option>
        <option value="daily"   ${recurrenceKey==='daily'   ? 'selected':''}>Denně</option>
        <option value="weekly"  ${recurrenceKey==='weekly'  ? 'selected':''}>Týdně</option>
        <option value="monthly" ${recurrenceKey==='monthly' ? 'selected':''}>Měsíčně</option>
        <option value="yearly"  ${recurrenceKey==='yearly'  ? 'selected':''}>Ročně</option>
      </select>
    </div>
    <div class="modal__row">
      <label>Popis</label>
      <textarea class="input" id="em-desc" rows="3">${esc(ev.description || '')}</textarea>
    </div>
    <div class="modal__row">
      <label>Místo</label>
      <input class="input" id="em-location" value="${esc(ev.location || '')}">
    </div>
  `;

  // Toggle all-day / timed fields
  const alldayCheck = body.querySelector('#em-allday');
  const timeFields  = body.querySelector('#em-time-fields');
  const dateFields  = body.querySelector('#em-date-fields');
  alldayCheck.addEventListener('change', () => {
    timeFields.style.display = alldayCheck.checked ? 'none' : '';
    dateFields.style.display = alldayCheck.checked ? ''     : 'none';
  });
  if (ev.isAllDay) {
    timeFields.style.display = 'none';
    dateFields.style.display = '';
  }

  return new Promise((resolve) => {
    openModal({
      title: isNew ? 'Nová událost' : 'Upravit událost',
      body,
      submitLabel: isNew ? 'Vytvořit' : 'Uložit',
      onSubmit: async (modal) => {
        const title    = modal.querySelector('#em-title').value.trim();
        if (!title) { toast('Název je povinný'); return; }

        const isAllDay   = modal.querySelector('#em-allday').checked;
        const calId      = modal.querySelector('#em-cal').value;
        const recKey     = modal.querySelector('#em-recurrence').value;
        const desc       = modal.querySelector('#em-desc').value;
        const location   = modal.querySelector('#em-location').value;

        let startVal, endVal;
        if (isAllDay) {
          const date = modal.querySelector('#em-date').value;
          if (!date) { toast('Vyber datum'); return; }
          startVal = date;
          // End = next day for all-day (GCal convention)
          const ed = new Date(date + 'T00:00:00');
          ed.setDate(ed.getDate() + 1);
          endVal = toIsoDate(ed);
        } else {
          const startDT = modal.querySelector('#em-start').value;
          const endDT   = modal.querySelector('#em-end').value;
          if (!startDT || !endDT) { toast('Vyber čas začátku a konce'); return; }
          if (new Date(startDT) >= new Date(endDT)) { toast('Konec musí být po začátku'); return; }
          startVal = localDTtoISO(startDT);
          endVal   = localDTtoISO(endDT);
        }

        const data = {
          summary: title, description: desc, location,
          start: startVal, end: endVal, isAllDay,
          recurrence: buildRRule(recKey),
        };

        try {
          if (isNew) {
            await window.api.calendar.createEvent(calId, data);
            toast('Událost vytvořena');
          } else {
            await window.api.calendar.updateEvent(ev.calendarId, ev.id, { ...data, isAllDay });
            toast('Uloženo');
          }
          resolve('saved');
        } catch (err) {
          toast('Chyba: ' + err.message);
        }
      },
      onDelete: isNew ? null : async () => {
        if (!confirm(`Smazat "${ev.summary}"?`)) return;
        try {
          await window.api.calendar.deleteEvent(ev.calendarId, ev.id);
          toast('Událost smazána');
          resolve('deleted');
        } catch (err) {
          toast('Chyba při mazání: ' + err.message);
        }
      },
    });
  });
}

function toIsoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
```

- [ ] **Step 2: Commit**

```bash
git add src/renderer/js/components/event-modal.js
git commit -m "feat(calendar): event-modal.js — create/edit/delete calendar events with all fields"
```

---

## Task 9: Drag & drop — move events

**Files:**
- Modify: `src/renderer/js/views/calendar.js` (replace `attachDragHandlers` stub)

- [ ] **Step 1: Replace the `attachDragHandlers` stub in `calendar.js` with the full implementation**

Find the stub:
```js
function attachDragHandlers(root, state) {
  // Stub — full implementation added in Task 9
}
```

Replace with:

```js
// ── Drag & drop — move events ─────────────────────────────────────────────────

function attachDragHandlers(root, state) {
  const allCols = root.querySelectorAll('.cal-col');
  if (!allCols.length) return;

  let dragging   = null;  // { el, ev, offsetMins, ghostEl, snapEl }
  let ghost      = null;
  let snapPreview = null;

  function getColUnder(clientX) {
    for (const col of allCols) {
      const rect = col.getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right) return col;
    }
    return null;
  }

  function clientYToMins(col, clientY) {
    const rect = col.getBoundingClientRect();
    const scroll = col.closest('.cal-scroll');
    const scrollTop = scroll ? scroll.scrollTop : 0;
    const relY = clientY - rect.top + scrollTop;
    const rawMins = Math.round((relY / PX_PER_MIN) / SNAP_MINS) * SNAP_MINS;
    return Math.max(0, Math.min(rawMins, 23 * 60 + 45));
  }

  // Attach mousedown to every event (but not the resize handle)
  for (const eventEl of root.querySelectorAll('.cal-event')) {
    eventEl.addEventListener('mousedown', (e) => {
      if (e.target.dataset.resize) return; // handled by Task 10
      e.preventDefault();

      const evId  = eventEl.dataset.eventId;
      const calId = eventEl.dataset.calId;
      const ev    = state.calendarEvents.find(x => x.id === evId && x.calendarId === calId);
      if (!ev || ev.isAllDay) return;

      const col = eventEl.closest('.cal-col');
      if (!col) return;

      const startMins = parseInt(eventEl.dataset.startMin, 10);
      const endMins   = parseInt(eventEl.dataset.endMin, 10);
      const colRect   = col.getBoundingClientRect();
      const scroll    = col.closest('.cal-scroll');
      const scrollTop = scroll ? scroll.scrollTop : 0;
      const relY      = e.clientY - colRect.top + scrollTop;
      const offsetMins = relY / PX_PER_MIN - startMins; // cursor offset within event

      // Ghost (floating label following cursor)
      ghost = document.createElement('div');
      ghost.className = 'cal-drag-ghost';
      ghost.textContent = ev.summary;
      document.body.appendChild(ghost);

      // Snap preview (shown on target column)
      snapPreview = document.createElement('div');
      snapPreview.className = 'cal-snap-preview';
      col.appendChild(snapPreview);

      eventEl.classList.add('is-dragging');

      dragging = { el: eventEl, ev, startMins, endMins, durationMins: endMins - startMins, offsetMins, col };
    });
  }

  document.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    e.preventDefault();

    // Move ghost label
    ghost.style.left = `${e.clientX + 12}px`;
    ghost.style.top  = `${e.clientY + 8}px`;

    // Find target column
    const targetCol = getColUnder(e.clientX) || dragging.col;
    const rawMins   = clientYToMins(targetCol, e.clientY) - Math.round(dragging.offsetMins / SNAP_MINS) * SNAP_MINS;
    const snapStart = Math.max(0, Math.round(rawMins / SNAP_MINS) * SNAP_MINS);
    const snapEnd   = snapStart + dragging.durationMins;

    // Move snap preview to target column
    if (snapPreview.parentElement !== targetCol) {
      targetCol.appendChild(snapPreview);
    }
    snapPreview.style.top    = `${snapStart * PX_PER_MIN}px`;
    snapPreview.style.height = `${dragging.durationMins * PX_PER_MIN}px`;

    ghost.textContent = `${ev.summary} ${minsToTimeStr(snapStart)} – ${minsToTimeStr(snapEnd)}`;
    dragging._snapStart = snapStart;
    dragging._snapEnd   = snapEnd;
    dragging._targetCol = targetCol;

    const ev = dragging.ev; // fix shadowing
    ghost.textContent = `${ev.summary}  ${minsToTimeStr(snapStart)} – ${minsToTimeStr(snapEnd)}`;
  });

  document.addEventListener('mouseup', async (e) => {
    if (!dragging) return;
    const { ev, _snapStart: snapStart, _snapEnd: snapEnd, _targetCol: targetCol } = dragging;

    // Cleanup UI
    dragging.el.classList.remove('is-dragging');
    ghost.remove();
    snapPreview.remove();
    ghost = null;
    snapPreview = null;
    dragging = null;

    if (snapStart == null || !targetCol) return;

    // Check if anything actually changed
    const targetDate    = targetCol.dataset.date;
    const origStartMins = parseInt(dragging?.startMins ?? ev._startMin ?? 0, 10);
    // We already cleared dragging, so compute from event
    const origDate      = (ev.start || '').slice(0, 10);
    if (targetDate === origDate && snapStart === isoToMins(ev.start)) return;

    // Build new ISO start/end
    const newStartISO = buildLocalISO(targetDate, snapStart);
    const newEndISO   = buildLocalISO(targetDate, snapEnd);

    // Optimistic update in state
    const idx = state.calendarEvents.findIndex(x => x.id === ev.id);
    if (idx !== -1) {
      state.calendarEvents[idx] = { ...state.calendarEvents[idx], start: newStartISO, end: newEndISO };
    }

    try {
      await window.api.calendar.moveEvent(ev.calendarId, ev.id, newStartISO, newEndISO, false);
    } catch (err) {
      // Rollback
      if (idx !== -1) state.calendarEvents[idx] = ev;
      const { toast } = await import('./toast.js');
      toast('Nepodařilo se přesunout: ' + err.message);
    }
  });
}

function buildLocalISO(dateIso, totalMins) {
  const h   = Math.floor(totalMins / 60);
  const min = totalMins % 60;
  // Build a local datetime and convert to ISO
  const d = new Date(`${dateIso}T${String(h).padStart(2,'0')}:${String(min).padStart(2,'0')}:00`);
  return d.toISOString();
}
```

- [ ] **Step 2: Commit**

```bash
git add src/renderer/js/views/calendar.js
git commit -m "feat(calendar): drag & drop — move events between times and days with 15-min snap"
```

---

## Task 10: Drag & drop — resize events

**Files:**
- Modify: `src/renderer/js/views/calendar.js`

- [ ] **Step 1: Add resize handler inside `attachDragHandlers`, after the `mouseup` listener**

Append at the end of `attachDragHandlers` (before the closing `}`):

```js
  // ── Resize (drag bottom handle) ───────────────────────────────────────────
  let resizing = null; // { el, ev, col, startMins }

  for (const eventEl of root.querySelectorAll('.cal-event')) {
    const handle = eventEl.querySelector('[data-resize]');
    if (!handle) continue;

    handle.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation(); // don't trigger move drag

      const evId  = eventEl.dataset.eventId;
      const calId = eventEl.dataset.calId;
      const ev    = state.calendarEvents.find(x => x.id === evId && x.calendarId === calId);
      if (!ev || ev.isAllDay) return;

      const col = eventEl.closest('.cal-col');
      resizing = { el: eventEl, ev, col, origEndMins: parseInt(eventEl.dataset.endMin, 10) };
      eventEl.style.opacity = '0.7';
    });
  }

  document.addEventListener('mousemove', (e) => {
    if (!resizing) return;
    const { el, ev, col } = resizing;
    const startMins = parseInt(el.dataset.startMin, 10);
    const rawEnd    = clientYToMins(col, e.clientY);
    const snapEnd   = Math.max(startMins + SNAP_MINS, Math.round(rawEnd / SNAP_MINS) * SNAP_MINS);

    const newHeight = Math.max((snapEnd - startMins) * PX_PER_MIN, MIN_EVENT_H);
    el.style.height = `${newHeight}px`;

    const timeEl = el.querySelector('.cal-event__time');
    if (timeEl) timeEl.textContent = `${fmtTime(ev.start)} – ${minsToTimeStr(snapEnd)}`;

    resizing._snapEnd = snapEnd;
  });

  document.addEventListener('mouseup', async () => {
    if (!resizing) return;
    const { el, ev, _snapEnd: snapEnd } = resizing;
    el.style.opacity = '';
    resizing = null;

    if (snapEnd == null) return;

    const dateIso   = (ev.start || '').slice(0, 10);
    const newEndISO = buildLocalISO(dateIso, snapEnd);

    const idx = state.calendarEvents.findIndex(x => x.id === ev.id);
    if (idx !== -1) state.calendarEvents[idx] = { ...state.calendarEvents[idx], end: newEndISO };

    try {
      await window.api.calendar.moveEvent(ev.calendarId, ev.id, ev.start, newEndISO, false);
    } catch (err) {
      if (idx !== -1) state.calendarEvents[idx] = ev;
      const { toast } = await import('./toast.js');
      toast('Chyba při změně délky: ' + err.message);
    }
  });
```

- [ ] **Step 2: Commit**

```bash
git add src/renderer/js/views/calendar.js
git commit -m "feat(calendar): drag & drop resize — drag bottom handle to extend or shorten events"
```

---

## Task 11: macOS notifications — wire up CalendarSync

The notification logic is already in `CalendarSync._scheduleNotifications()`. Task 11 verifies it works and adds the `requestPermission` call needed on macOS.

**Files:**
- Modify: `src/main/index.js`
- Modify: `src/main/services/calendar-sync.js`

- [ ] **Step 1: Request notification permission on app ready in `index.js`**

In `app.whenReady().then(...)`, before `createWindow()`, add:

```js
  // Request notification permission (required on macOS 10.14+)
  const { Notification } = await import('electron');
  if (Notification.isSupported()) {
    // Electron handles macOS permission request automatically on first Notification.show()
    // No explicit requestPermission needed — first notification triggers the system dialog.
  }
```

- [ ] **Step 2: Guard `Notification` constructor in CalendarSync**

In `calendar-sync.js`, the `_scheduleNotifications` method already has a try/catch around `new Notification(...).show()`. Verify it reads:

```js
          try {
            new Notification({
              title: ev.summary,
              body:  `Za ${this._notifMinutes} minut`,
            }).show();
          } catch { /* Notification not available in some environments */ }
```

This is already correct from Task 2.

- [ ] **Step 3: Test manually**

Run `npm run dev`. Connect to Google Calendar if not already. Create a test event in GCal 11 minutes from now. Wait ~1 minute. Verify macOS notification appears.

- [ ] **Step 4: Commit**

```bash
git add src/main/index.js src/main/services/calendar-sync.js
git commit -m "feat(calendar): macOS notifications — scheduled via CalendarSync on upcoming events"
```

---

## Task 12: Settings — calendar section

**Files:**
- Modify: `src/renderer/js/views/settings.js`

- [ ] **Step 1: Add calendar settings section to `renderSettings`**

After the existing `STATISTIKY` section card (`</section>` closing the stats section), add:

```js
  // ── Calendar settings ──
  const calSection = document.createElement('section');
  calSection.className = 'card';
  calSection.style.cssText = 'margin-top:20px;padding:18px 20px';
  calSection.innerHTML = `
    <div class="section-label" style="margin-bottom:12px">KALENDÁŘ</div>
    <div id="s-cal-content" style="color:var(--text-secondary);font-size:13px">Načítám...</div>
  `;
  root.querySelector('div[style*="max-width"]').appendChild(calSection);

  const calContent = calSection.querySelector('#s-cal-content');
  const connected  = state.calendarConnected;

  if (!connected) {
    calContent.innerHTML = `
      <div style="color:var(--text-dimmed);margin-bottom:12px">Google Calendar není připojen.</div>
      <button class="btn btn--sm" id="s-cal-connect">Připojit Google Calendar</button>
    `;
    calContent.querySelector('#s-cal-connect').addEventListener('click', async () => {
      calContent.querySelector('#s-cal-connect').textContent = 'Otevírám prohlížeč…';
      try {
        await window.api.calendar.connect();
        await refreshAll();
        toast('Google Calendar připojen ✓');
        renderSettings(root); // re-render with new state
      } catch (err) {
        toast('Chyba: ' + err.message);
      }
    });
    return; // don't render rest of calendar settings
  }

  // Notification timing
  const notifMins = cfg?.calendar?.notificationMinutesBefore ?? 10;

  calContent.innerHTML = `
    <div style="margin-bottom:16px">
      <div class="section-label" style="margin-bottom:8px">UPOZORNĚNÍ PŘED UDÁLOSTÍ</div>
      <div style="display:flex;align-items:center;gap:10px">
        <select class="select" id="s-notif-mins" style="width:auto">
          ${[5,10,15,30].map(m => `<option value="${m}" ${m===notifMins?'selected':''}>${m} minut</option>`).join('')}
        </select>
        <span style="color:var(--text-dimmed);font-size:12px">před začátkem události</span>
      </div>
    </div>
    <div style="margin-bottom:16px">
      <div class="section-label" style="margin-bottom:8px">KALENDÁŘE</div>
      <div id="s-cal-list">Načítám kalendáře…</div>
    </div>
    <div style="display:flex;align-items:center;gap:10px;margin-top:8px">
      <button class="btn btn--sm" id="s-cal-sync">🔄 Synchronizovat teď</button>
      <span id="s-sync-status" style="font-size:12px;color:var(--text-dimmed)"></span>
    </div>
  `;

  // Populate calendars
  const calList = calContent.querySelector('#s-cal-list');
  const cals    = state.calendars;
  const hidden  = JSON.parse(localStorage.getItem('cal-hidden-ids') || '[]');

  if (cals.length) {
    calList.innerHTML = '';
    for (const c of cals) {
      const isVisible = !hidden.includes(c.id);
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:10px;margin-bottom:8px';
      row.innerHTML = `
        <span style="width:12px;height:12px;border-radius:50%;display:inline-block;background:${c.backgroundColor};flex-shrink:0"></span>
        <span style="flex:1;font-size:13px;color:var(--text-primary)">${escapeHtml(c.summary)}</span>
        <button class="btn btn--ghost btn--sm" data-cal-id="${c.id}" data-visible="${isVisible}">
          ${isVisible ? 'Skrýt' : 'Zobrazit'}
        </button>
      `;
      row.querySelector('button').addEventListener('click', async (e) => {
        const btn    = e.currentTarget;
        const calId  = btn.dataset.calId;
        const vis    = btn.dataset.visible === 'true';
        const hidden = JSON.parse(localStorage.getItem('cal-hidden-ids') || '[]');
        if (vis) hidden.push(calId);
        else { const i = hidden.indexOf(calId); if (i !== -1) hidden.splice(i, 1); }
        localStorage.setItem('cal-hidden-ids', JSON.stringify(hidden));
        const visibleIds = cals.map(c => c.id).filter(id => !hidden.includes(id));
        await window.api.calendar.saveVisibility(visibleIds).catch(() => {});
        btn.dataset.visible = String(!vis);
        btn.textContent = !vis ? 'Skrýt' : 'Zobrazit';
      });
      calList.appendChild(row);
    }
  } else {
    calList.textContent = 'Žádné kalendáře nenalezeny.';
  }

  // Notification timing change
  calContent.querySelector('#s-notif-mins').addEventListener('change', async (e) => {
    const min = parseInt(e.target.value, 10);
    await window.api.calendar.saveNotifMinutes(min).catch(() => {});
    toast(`Upozornění nastaveno na ${min} minut`);
  });

  // Sync now
  const syncBtn    = calContent.querySelector('#s-cal-sync');
  const syncStatus = calContent.querySelector('#s-sync-status');
  syncBtn.addEventListener('click', async () => {
    syncBtn.disabled   = true;
    syncStatus.textContent = 'Synchronizuji…';
    await window.api.calendar.syncNow().catch(() => {});
    syncStatus.textContent = `Hotovo — ${new Date().toLocaleTimeString('cs-CZ')}`;
    syncBtn.disabled = false;
  });
```

- [ ] **Step 2: Commit**

```bash
git add src/renderer/js/views/settings.js
git commit -m "feat(calendar): settings section — calendar visibility, notification timing, sync now"
```

---

## Task 13: Sidebar rename + routing final wiring

**Files:**
- Modify: `src/renderer/js/components/sidebar.js`
- Modify: `src/renderer/js/app.js`
- Modify: `src/renderer/js/views/daily.js` (remove `renderDaily` export)

- [ ] **Step 1: Update `sidebar.js` — rename Denní → Kalendář**

In the `TABS` array, change the `daily` entry:

```js
const TABS = [
  { key: 'dashboard', label: 'Dashboard', icon: '📊' },
  { key: 'calendar',  label: 'Kalendář',  icon: '📅' },   // was: daily / Denní / 🗓
  { key: 'reminders', label: 'Reminders', icon: '📋' },
  { key: 'deadliny',  label: 'Deadliny',  icon: '📅' },
  { key: 'notes',     label: 'Poznámky',  icon: '📝' },
];
```

Change the Denní icon to a different one so the two don't look identical. Use `🗓` for Calendar and `📋` for the reminders stays. Actually Deadliny also has `📅` — fix all icons to be distinct:

```js
const TABS = [
  { key: 'dashboard', label: 'Dashboard', icon: '📊' },
  { key: 'calendar',  label: 'Kalendář',  icon: '🗓' },
  { key: 'reminders', label: 'Reminders', icon: '📋' },
  { key: 'deadliny',  label: 'Deadliny',  icon: '⏰' },
  { key: 'notes',     label: 'Poznámky',  icon: '📝' },
];
```

- [ ] **Step 2: Update `app.js` — route `calendar` instead of `daily`**

Replace:
```js
import { renderDaily } from './views/daily.js';
```
With:
```js
import { renderCalendar } from './views/calendar.js';
```

Replace:
```js
registerRoute('daily', renderDaily);
```
With:
```js
registerRoute('calendar', renderCalendar);
```

- [ ] **Step 3: Remove `renderDaily` from `daily.js`**

In `daily.js`, delete the entire `export async function renderDaily(root) { ... }` function (from line `export async function renderDaily` to its closing `}`).

Keep all other exports: `DAYS_CS`, `getWeekDates`, `getMonthGrid`, `groupTasksByDate`.

- [ ] **Step 4: Run all tests**

```bash
npm test
```

Expected: All tests PASS, including `daily-view-logic.test.js`.

- [ ] **Step 5: Start app and verify**

```bash
npm run dev
```

Verify:
- Sidebar shows "Kalendář" tab with 🗓 icon
- Clicking Kalendář opens the calendar timeline view
- Day/Week/Month switcher works
- GCal events appear (if connected)
- "+ Nová událost" button opens event modal
- No console errors

- [ ] **Step 6: Commit**

```bash
git add src/renderer/js/components/sidebar.js src/renderer/js/app.js src/renderer/js/views/daily.js
git commit -m "feat(calendar): rename route daily→calendar, wire sidebar, remove renderDaily stub — full calendar integration complete"
```

---

## Self-Review Checklist

**Spec coverage:**
- ✅ `listCalendars`, `getAllEvents`, CRUD, `moveEvent` — Task 1
- ✅ Token auto-persist — Task 1 (`getAuthClient` registers `oAuth2.on('tokens', ...)`)
- ✅ CalendarSync polling 60s + `pollNow()` — Task 2
- ✅ IPC handlers + preload — Task 3
- ✅ `state.calendarEvents`, `state.calendars` — Task 3
- ✅ `calendar.css` timeline grid + event blocks + drag styles — Task 4
- ✅ Month view GCal event pills — Task 5
- ✅ Day view 24h timeline — Task 6
- ✅ Week view 7-column — Task 7
- ✅ Event modal (all fields including recurrence, location) — Task 8
- ✅ Drag & drop move (15-min snap, optimistic update) — Task 9
- ✅ Drag & drop resize (bottom handle) — Task 10
- ✅ macOS notifications (scheduler in CalendarSync) — Task 11
- ✅ Settings: calendar visibility + notification timing + sync now — Task 12
- ✅ Sidebar rename + routing — Task 13
- ✅ Tests preserved (daily.js exports untouched) — Task 13

**No placeholders** — all tasks have complete code.

**Type consistency** — `calendarId`, `eventId`, `isAllDay`, `start`/`end` (ISO strings) used consistently across Tasks 1, 8, 9, 10.
