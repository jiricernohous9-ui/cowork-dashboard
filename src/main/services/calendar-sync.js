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
  constructor(store) {
    super();
    this.store = store;
    this._interval       = null;
    this._midnightTimer  = null;
    this._notifiedSet    = new Set();   // `${eventId}_${startISO}` keys
    this._calendars      = [];
    this._events         = [];
    this._notifMinutes   = 10;
    this._visibleIds     = null;        // null = all calendars
    this._lastKnownCalendars = null;

    if (this.store) {
      this.store.on('project-created', async (area) => {
        try {
          const cals = await calendar.listCalendars().catch(() => []);
          if (!cals.some(c => c.summary === area)) {
            await calendar.createCalendar(area);
            this.pollNow();
          }
        } catch (e) { console.error('Failed to create calendar for project', e); }
      });
      this.store.on('project-deleted', async (area) => {
        try {
          const cals = await calendar.listCalendars().catch(() => []);
          const calToDel = cals.find(c => c.summary === area);
          if (calToDel) {
            await calendar.deleteCalendarFromList(calToDel.id);
            this.pollNow();
          }
        } catch (e) { console.error('Failed to delete calendar for project', e); }
      });
    }
  }

  // ── Public API ──────────────────────────────────────────────────────────────

  // Always sets up the interval regardless of current connectivity.
  // Self-healing: pollNow() checks for a valid token on each tick and
  // starts syncing as soon as one becomes available — no restart needed.
  async start() {
    this.stop(); // clear any existing intervals (safe to call repeatedly)
    await this._loadConfig();
    this._interval = setInterval(() => this.pollNow(), POLL_INTERVAL_MS);
    this._scheduleMidnightReset();
    await this.pollNow(); // run immediately (no-op if not connected)
  }

  stop() {
    if (this._interval)     { clearInterval(this._interval);    this._interval = null; }
    if (this._midnightTimer){ clearTimeout(this._midnightTimer); this._midnightTimer = null; }
  }

  async pollNow() {
    try {
      // Self-healing: silently skip until a valid OAuth token is available.
      const connected = await calendar.isConnected().catch(() => false);
      if (!connected) return;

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

      if (this.store && this._lastKnownCalendars) {
        const oldCals = this._lastKnownCalendars;
        const newCals = cals;
        const added = newCals.filter(c => !oldCals.some(o => o.id === c.id));
        const removed = oldCals.filter(c => !newCals.some(n => n.id === c.id));

        const stripEmojis = (str) => str.replace(/[^\p{L}\p{N}\s_-]/gu, '').trim();

        const projects = this.store.getAllProjects();
        for (const cal of added) {
          if (cal.id.includes('#holiday@')) continue;
          const pureName = stripEmojis(cal.summary);
          if (!projects.some(p => p.area === pureName)) {
            this.store.createNote({ type: 'project', area: pureName });
          }
        }
        for (const cal of removed) {
          if (cal.id.includes('#holiday@')) continue;
          const pureName = stripEmojis(cal.summary);
          const p = projects.find(p => p.area === pureName);
          if (p) {
            this.store.removeNote(p.id);
          }
        }
      }
      this._lastKnownCalendars = cals;

      this._scheduleNotifications(visible);
      this._pushToRenderer();
    } catch (err) {
      if (err.message === 'invalid_grant' || err.response?.data?.error === 'invalid_grant') {
        await calendar.disconnect();
        this._calendars = [];
        this._events = [];
        this._lastKnownCalendars = null;
        this._pushToRenderer();
      }
      try {
        console.error('[CalendarSync] poll failed:', err.message);
      } catch (e) {
        // ignore EPIPE
      }
    }
  }

  getCalendars() { return this._calendars; }
  getEvents()    { return this._events; }

  setVisibility(visibleIds) {
    this._visibleIds = visibleIds;
  }

  setNotifMinutes(minutes) {
    this._notifMinutes = minutes;
  }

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
        this._notifiedSet.add(key);
        setTimeout(() => {
          try {
            new Notification({
              title: '📅 ' + ev.summary,
              body:  `Za ${this._notifMinutes} minut tě čeká tato událost z kalendáře.`,
              silent: false,
              sound: 'Ping'
            }).show();
          } catch { /* Notification not available in some environments */ }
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
