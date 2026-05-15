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
              title: ev.summary,
              body:  `Za ${this._notifMinutes} minut`,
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
