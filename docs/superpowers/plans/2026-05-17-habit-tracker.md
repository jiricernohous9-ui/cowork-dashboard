# Habit Tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a fully functional Habit Tracker page to Cowork Dashboard with daily check-ins, streaks, heatmap statistics, and configurable habits stored in local JSON files.

**Architecture:** Two JSON files (`habits.json` + `habits-log.json`) in the Electron user-data dir, accessed via IPC handlers that mirror the existing reminders/deadliny pattern. The renderer view (`habits.js`) mounts at route `habits` and renders two tabs — Dnes (today) and Statistiky (stats) — plus an add/edit modal.

**Tech Stack:** Electron IPC, SortableJS (already bundled as `vendor/sortable.min.js`), Electron `Notification` API, Vitest for unit tests.

---

## File Map

**Create:**
- `src/main/services/habits.js` — HabitsStore CRUD (main process)
- `src/renderer/js/views/habits.js` — full habits view (renderer)
- `src/renderer/css/habits.css` — all habits-related styles
- `tests/unit/habits.test.js` — unit tests for HabitsStore

**Modify:**
- `src/main/ipc.js` — add `habits:*` IPC handlers
- `src/main/index.js` — instantiate HabitsStore, pass to registerIpc, schedule notifications
- `src/preload/index.js` — expose `window.api.habits`
- `src/renderer/js/state.js` — add `habits` + `habitsLog` to state, load in `refreshAll`
- `src/renderer/js/components/sidebar.js` — add Habits tab to `TABS` array
- `src/renderer/js/app.js` — import + register `habits` route
- `src/renderer/index.html` — link `habits.css`

---

## Task 1: HabitsStore service + tests

**Files:**
- Create: `src/main/services/habits.js`
- Create: `tests/unit/habits.test.js`

- [ ] **Step 1: Write the failing tests**

```js
// tests/unit/habits.test.js
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Storage } from '../../src/main/services/storage.js';
import { Habits } from '../../src/main/services/habits.js';

let tmpDir, storage, habits;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cwd-hab-'));
  storage = new Storage(tmpDir);
  habits = new Habits(storage);
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('Habits.getAll', () => {
  it('returns empty defaults when files missing', async () => {
    const { habits: h, log } = await habits.getAll();
    expect(h).toEqual([]);
    expect(log).toEqual({});
  });
});

describe('Habits.saveHabits', () => {
  it('persists habit array and getAll returns it', async () => {
    const arr = [{ id: 'h1', name: 'Test', order: 0, archivedAt: null }];
    await habits.saveHabits(arr);
    const { habits: h } = await habits.getAll();
    expect(h).toEqual(arr);
  });
});

describe('Habits.saveLogEntry', () => {
  it('saves entry and getAll returns it under date+habitId', async () => {
    await habits.saveLogEntry('2026-05-17', 'h1', { status: 'done', value: null, note: 'good' });
    const { log } = await habits.getAll();
    expect(log['2026-05-17']['h1'].status).toBe('done');
    expect(log['2026-05-17']['h1'].note).toBe('good');
    expect(log['2026-05-17']['h1'].completedAt).toBeTruthy();
  });

  it('merges multiple entries on same date', async () => {
    await habits.saveLogEntry('2026-05-17', 'h1', { status: 'done', value: null, note: '' });
    await habits.saveLogEntry('2026-05-17', 'h2', { status: 'skipped', value: null, note: '' });
    const { log } = await habits.getAll();
    expect(log['2026-05-17']['h1'].status).toBe('done');
    expect(log['2026-05-17']['h2'].status).toBe('skipped');
  });
});

describe('Habits.deleteHabit', () => {
  it('soft-deletes by setting archivedAt', async () => {
    await habits.saveHabits([{ id: 'h1', name: 'X', order: 0, archivedAt: null }]);
    await habits.deleteHabit('h1');
    const { habits: h } = await habits.getAll();
    expect(h[0].archivedAt).toBeTruthy();
  });

  it('throws for unknown id', async () => {
    await habits.saveHabits([]);
    await expect(habits.deleteHabit('nope')).rejects.toThrow(/not found/i);
  });
});

describe('Habits.reorder', () => {
  it('updates order field on each habit', async () => {
    await habits.saveHabits([
      { id: 'h1', name: 'A', order: 0, archivedAt: null },
      { id: 'h2', name: 'B', order: 1, archivedAt: null },
    ]);
    await habits.reorder(['h2', 'h1']);
    const { habits: h } = await habits.getAll();
    const h1 = h.find(x => x.id === 'h1');
    const h2 = h.find(x => x.id === 'h2');
    expect(h2.order).toBe(0);
    expect(h1.order).toBe(1);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd /Users/jiricernohous/Developer/cowork-dashboard
npm test -- --reporter=verbose 2>&1 | tail -30
```
Expected: FAIL with "Cannot find module '../../src/main/services/habits.js'"

- [ ] **Step 3: Implement HabitsStore**

```js
// src/main/services/habits.js

function nowIso() {
  return new Date().toISOString();
}

export class Habits {
  constructor(storage) {
    this.storage = storage;
  }

  async getAll() {
    const habitsData = await this.storage.readJson('habits.json', { habits: [] });
    const logData    = await this.storage.readJson('habits-log.json', { log: {} });
    return {
      habits: habitsData.habits ?? [],
      log:    logData.log    ?? {},
    };
  }

  async saveHabits(habitsArray) {
    await this.storage.writeJson('habits.json', { habits: habitsArray });
  }

  async saveLogEntry(date, habitId, entry) {
    const data = await this.storage.readJson('habits-log.json', { log: {} });
    if (!data.log) data.log = {};
    if (!data.log[date]) data.log[date] = {};
    data.log[date][habitId] = { ...entry, completedAt: nowIso() };
    await this.storage.writeJson('habits-log.json', data);
  }

  async deleteHabit(id) {
    const data = await this.storage.readJson('habits.json', { habits: [] });
    const idx = (data.habits ?? []).findIndex(h => h.id === id);
    if (idx === -1) throw new Error(`Habit ${id} not found`);
    data.habits[idx].archivedAt = nowIso();
    await this.storage.writeJson('habits.json', data);
  }

  async reorder(orderedIds) {
    const data = await this.storage.readJson('habits.json', { habits: [] });
    const arr = data.habits ?? [];
    for (const h of arr) {
      const idx = orderedIds.indexOf(h.id);
      h.order = idx === -1 ? 9999 : idx;
    }
    await this.storage.writeJson('habits.json', { habits: arr });
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm test -- --reporter=verbose 2>&1 | tail -30
```
Expected: All habits.test.js tests PASS, no regressions in other tests.

- [ ] **Step 5: Commit**

```bash
git add src/main/services/habits.js tests/unit/habits.test.js
git commit -m "feat: add HabitsStore service with CRUD and log entry tracking"
```

---

## Task 2: IPC handlers + preload + state integration

**Files:**
- Modify: `src/main/ipc.js`
- Modify: `src/main/index.js`
- Modify: `src/preload/index.js`
- Modify: `src/renderer/js/state.js`

- [ ] **Step 1: Add habits IPC handlers to `src/main/ipc.js`**

In `src/main/ipc.js`, change the function signature on line 29 to add `habits`:
```js
export function registerIpc({ reminders, deadliny, notes, config, store, calendarSync, tasksSync, habits }) {
```

Then after the existing `ipcMain.handle('reminders:list', ...)` block (after line 33), add:
```js
  ipcMain.handle('habits:get-all',        ()                       => habits.getAll());
  ipcMain.handle('habits:save-habits',    (_e, arr)                => habits.saveHabits(arr));
  ipcMain.handle('habits:save-log-entry', (_e, date, habitId, entry) => habits.saveLogEntry(date, habitId, entry));
  ipcMain.handle('habits:delete-habit',   (_e, id)                 => habits.deleteHabit(id));
  ipcMain.handle('habits:reorder',        (_e, orderedIds)         => habits.reorder(orderedIds));
```

- [ ] **Step 2: Instantiate HabitsStore in `src/main/index.js`**

Add import at top of `src/main/index.js` (after line 13, after the existing imports):
```js
import { Habits } from './services/habits.js';
```

In the `bootstrap()` function, after the `const notes = new Notes(storage, cfg);` line (line 44), add:
```js
  const habits = new Habits(storage);
```

Change the `registerIpc(...)` call (line 73) to:
```js
  registerIpc({ reminders, deadliny, notes, config, store, calendarSync, tasksSync, habits });
```

- [ ] **Step 3: Expose `window.api.habits` in `src/preload/index.js`**

In `src/preload/index.js`, after the closing `},` of the `tasks` object (after line 58), add:
```js
  habits: {
    getAll:       ()                         => invoke('habits:get-all'),
    saveHabits:   (arr)                      => invoke('habits:save-habits', arr),
    saveLogEntry: (date, habitId, entry)     => invoke('habits:save-log-entry', date, habitId, entry),
    deleteHabit:  (id)                       => invoke('habits:delete-habit', id),
    reorder:      (ids)                      => invoke('habits:reorder', ids),
  },
```

- [ ] **Step 4: Add habits to state in `src/renderer/js/state.js`**

In `src/renderer/js/state.js`, add two fields to the `state` object (after line 16, before the closing `}`):
```js
  habits: [],
  habitsLog: {},
```

In the `refreshAll()` function, after the `await refreshCalendar();` line (before `notify()`), add:
```js
  try {
    const { habits: h, log } = await window.api.habits.getAll();
    state.habits    = h;
    state.habitsLog = log;
  } catch { /* habits not wired yet */ }
```

- [ ] **Step 5: Run app to verify no crash**

```bash
npm run dev
```
Expected: App opens normally. Check DevTools console — no errors about habits IPC.

- [ ] **Step 6: Commit**

```bash
git add src/main/ipc.js src/main/index.js src/preload/index.js src/renderer/js/state.js
git commit -m "feat: wire habits IPC, preload, and state integration"
```

---

## Task 3: CSS, HTML, sidebar tab, router registration

**Files:**
- Create: `src/renderer/css/habits.css`
- Modify: `src/renderer/index.html`
- Modify: `src/renderer/js/components/sidebar.js`
- Modify: `src/renderer/js/app.js`
- Create: `src/renderer/js/views/habits.js` (stub)

- [ ] **Step 1: Create `src/renderer/css/habits.css`**

```css
/* ── Habits layout ────────────────────────────────────────────── */
.habits-view {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 0;
}

.habits-tabs {
  display: flex;
  gap: 2px;
  padding: 14px 20px 0;
  border-bottom: 1px solid var(--border-item);
  flex-shrink: 0;
}

.habits-tab {
  padding: 7px 16px;
  font-size: 13px;
  font-weight: 500;
  color: var(--text-muted);
  background: none;
  border: none;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
  cursor: pointer;
  transition: color 0.15s, border-color 0.15s;
}

.habits-tab:hover { color: var(--text-primary); }
.habits-tab.is-active {
  color: var(--text-primary);
  border-bottom-color: var(--accent);
}

.habits-body {
  flex: 1;
  overflow-y: auto;
  padding: 16px 20px 32px;
}

/* ── Today header ─────────────────────────────────────────────── */
.habits-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}

.habits-header__date {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.habits-header__add {
  font-size: 12px;
  padding: 5px 12px;
}

.habits-score {
  margin-bottom: 18px;
}

.habits-score__label {
  font-size: 12px;
  color: var(--text-muted);
  margin-bottom: 5px;
}

.habits-score__bar {
  height: 5px;
  background: var(--bg-card);
  border-radius: 3px;
  overflow: hidden;
}

.habits-score__fill {
  height: 100%;
  background: var(--accent);
  border-radius: 3px;
  transition: width 0.4s ease;
}

/* ── Section labels (Ráno / Odpoledne / Večer) ────────────────── */
.habits-section-label {
  font-size: 10px;
  font-weight: 600;
  color: var(--text-muted);
  letter-spacing: 0.8px;
  text-transform: uppercase;
  padding: 12px 0 6px;
}

/* ── Habit row ────────────────────────────────────────────────── */
.habits-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 0;
  border-bottom: 1px solid var(--border-item);
  cursor: default;
}

.habits-row:last-child { border-bottom: none; }

.habits-row__check {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 2px solid var(--border-item);
  background: none;
  cursor: pointer;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  transition: background 0.15s, border-color 0.15s;
  color: transparent;
}

.habits-row__check:hover { border-color: var(--accent); }
.habits-row__check.is-done {
  background: var(--accent);
  border-color: var(--accent);
  color: #000;
}
.habits-row__check.is-skipped {
  background: #ff9f0a33;
  border-color: #ff9f0a;
  color: #ff9f0a;
  font-size: 11px;
}
.habits-row__check.is-paused {
  background: var(--bg-card);
  border-color: var(--border-item);
  color: var(--text-muted);
  font-size: 11px;
  cursor: default;
}

.habits-row__counter {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 30px;
  flex-shrink: 0;
  gap: 2px;
}

.habits-row__counter-val {
  font-size: 10px;
  font-weight: 700;
  color: var(--text-primary);
  line-height: 1;
}

.habits-row__counter-btn {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 1px solid var(--border-item);
  background: none;
  cursor: pointer;
  font-size: 14px;
  color: var(--text-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  transition: background 0.12s, color 0.12s;
}
.habits-row__counter-btn:hover { background: var(--accent); color: #000; border-color: var(--accent); }

.habits-row__dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  flex-shrink: 0;
}

.habits-row__content {
  flex: 1;
  min-width: 0;
}

.habits-row__name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.habits-row__name.is-done { color: var(--text-muted); }

.habits-row__sub {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 1px;
}

.habits-row__milestone {
  font-size: 10px;
  margin-left: 4px;
  vertical-align: middle;
}

/* ── Mini bars (7-day) ────────────────────────────────────────── */
.habits-row__bars {
  display: flex;
  gap: 2px;
  align-items: flex-end;
  flex-shrink: 0;
}

.habits-row__bar {
  width: 5px;
  border-radius: 2px;
  flex-shrink: 0;
}

/* ── Skip button ──────────────────────────────────────────────── */
.habits-row__skip {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 1px solid var(--border-item);
  background: none;
  cursor: pointer;
  color: var(--text-muted);
  font-size: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: background 0.12s, border-color 0.12s;
}

.habits-row__skip:hover { background: #ff9f0a33; border-color: #ff9f0a; color: #ff9f0a; }
.habits-row__skip.is-used { background: #ff9f0a22; border-color: #ff9f0a88; color: #ff9f0a; cursor: default; }

/* ── Statistics tab ───────────────────────────────────────────── */
.habits-stats-summary {
  display: flex;
  gap: 24px;
  padding: 12px 0 20px;
  border-bottom: 1px solid var(--border-item);
  margin-bottom: 16px;
}

.habits-stats-summary__item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.habits-stats-summary__val {
  font-size: 22px;
  font-weight: 700;
  color: var(--text-primary);
}

.habits-stats-summary__label {
  font-size: 11px;
  color: var(--text-muted);
}

.habits-stat {
  border-bottom: 1px solid var(--border-item);
}

.habits-stat:last-child { border-bottom: none; }

.habits-stat__header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 0;
  cursor: pointer;
  user-select: none;
}

.habits-stat__toggle {
  font-size: 10px;
  color: var(--text-muted);
  flex-shrink: 0;
  width: 14px;
  text-align: center;
  transition: transform 0.15s;
}
.habits-stat__toggle.is-open { transform: rotate(90deg); }

.habits-stat__dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  flex-shrink: 0;
}

.habits-stat__name {
  flex: 1;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
}

.habits-stat__streak {
  font-size: 11px;
  color: var(--text-muted);
  flex-shrink: 0;
}

.habits-stat__mini-heat {
  display: flex;
  gap: 2px;
  flex-shrink: 0;
}

.habits-stat__mini-cell {
  width: 6px;
  height: 6px;
  border-radius: 1px;
}

.habits-stat__rate {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-muted);
  flex-shrink: 0;
  min-width: 32px;
  text-align: right;
}

.habits-stat__body {
  padding: 0 0 14px 24px;
}

.habits-heatmap {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.habits-heatmap__labels {
  display: flex;
  gap: 3px;
  margin-bottom: 2px;
}

.habits-heatmap__month-label {
  font-size: 9px;
  color: var(--text-muted);
  width: 12px;
  text-align: center;
}

.habits-heatmap__row {
  display: flex;
  gap: 3px;
  align-items: center;
}

.habits-heatmap__day-label {
  font-size: 9px;
  color: var(--text-muted);
  width: 16px;
  text-align: right;
  flex-shrink: 0;
}

.habits-heatmap__cell {
  width: 12px;
  height: 12px;
  border-radius: 2px;
  flex-shrink: 0;
}

/* ── Add/Edit modal form ──────────────────────────────────────── */
.habits-modal-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.habits-modal-row {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.habits-modal-row label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.habits-modal-row .input {
  width: 100%;
  box-sizing: border-box;
}

.habits-radio-group {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.habits-radio-option {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 13px;
  color: var(--text-primary);
  cursor: pointer;
}

.habits-color-swatches {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.habits-color-swatch {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  cursor: pointer;
  border: 2px solid transparent;
  transition: border-color 0.12s, transform 0.12s;
}

.habits-color-swatch.is-selected {
  border-color: var(--text-primary);
  transform: scale(1.15);
}

.habits-time-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.habits-danger-btn {
  margin-top: 8px;
  background: none;
  border: 1px solid #ff453a;
  color: #ff453a;
  font-size: 12px;
  padding: 6px 12px;
  border-radius: 6px;
  cursor: pointer;
}

.habits-danger-btn:hover { background: #ff453a22; }

/* ── Note popover ─────────────────────────────────────────────── */
.habits-note-popover {
  position: fixed;
  z-index: 1000;
  background: var(--bg-card);
  border: 1px solid var(--border-item);
  border-radius: 10px;
  padding: 10px;
  box-shadow: 0 8px 24px rgba(0,0,0,0.4);
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 220px;
}

.habits-note-popover textarea {
  width: 100%;
  box-sizing: border-box;
  resize: none;
  font-size: 12px;
  background: var(--bg-hover);
  border: 1px solid var(--border-item);
  border-radius: 6px;
  color: var(--text-primary);
  padding: 6px 8px;
  font-family: inherit;
}

.habits-note-popover__actions {
  display: flex;
  gap: 6px;
  justify-content: flex-end;
}
```

- [ ] **Step 2: Link `habits.css` in `src/renderer/index.html`**

After the `<link rel="stylesheet" href="css/calendar.css">` line (line 9), add:
```html
  <link rel="stylesheet" href="css/habits.css">
```

- [ ] **Step 3: Add Habits tab to `TABS` in `src/renderer/js/components/sidebar.js`**

In `src/renderer/js/components/sidebar.js`, find the `TABS` array (lines 17–23). Add the habits entry after the notes entry:
```js
const TABS = [
  { key: 'dashboard', label: 'Dashboard', icon: '📊' },
  { key: 'calendar',  label: 'Calendar',  icon: '🗓'  },
  { key: 'reminders', label: 'Reminders', icon: '📋'  },
  { key: 'deadliny',  label: 'Deadlines', icon: '⏰'  },
  { key: 'notes',     label: 'Notes',     icon: '📝'  },
  { key: 'habits',    label: 'Návyky',    icon: '🏃'  },
];
```

- [ ] **Step 4: Create stub `src/renderer/js/views/habits.js`**

```js
// src/renderer/js/views/habits.js
export function renderHabits(root) {
  root.innerHTML = '<div class="habits-view"><div class="habits-body"><p style="color:var(--text-muted);padding:20px">Habits loading…</p></div></div>';
}
```

- [ ] **Step 5: Register route in `src/renderer/js/app.js`**

Add import after the last import line (after line 17):
```js
import { renderHabits } from './views/habits.js';
```

Add route registration after the last `registerRoute` call (after line 25):
```js
registerRoute('habits', renderHabits);
```

- [ ] **Step 6: Run app, navigate to Návyky, verify stub renders**

```bash
npm run dev
```
Expected: Click "🏃 Návyky" in sidebar → see "Habits loading…" text in main content area.

- [ ] **Step 7: Commit**

```bash
git add src/renderer/css/habits.css src/renderer/index.html src/renderer/js/components/sidebar.js src/renderer/js/views/habits.js src/renderer/js/app.js
git commit -m "feat: add habits route scaffold, CSS, and sidebar tab"
```

---

## Task 4: Dnes tab — full implementation (display + check-in + drag/drop)

**Files:**
- Modify: `src/renderer/js/views/habits.js` (replace stub with full implementation)

This is the largest task. Replace the entire `habits.js` with the full implementation below.

- [ ] **Step 1: Write the complete `src/renderer/js/views/habits.js`**

```js
// src/renderer/js/views/habits.js
import { state } from '../state.js';
import { openModal } from '../components/modal.js';

const COLORS = ['#30d158', '#0a84ff', '#ff9f0a', '#ff453a', '#bf5af2', '#64d2ff', '#ffd60a', '#ff6b6b'];

const TIME_OF_DAY_ORDER = ['morning', 'afternoon', 'evening', 'none'];
const TIME_LABELS = { morning: 'RÁNO', afternoon: 'ODPOLEDNE', evening: 'VEČER', none: 'OSTATNÍ' };

// ── Helpers ──────────────────────────────────────────────────────────────────

function esc(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function genId() {
  return `hab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function prevDay(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

function daysAgo(dateStr, n) {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

// ── Streak calculation ────────────────────────────────────────────────────────

function calcStreak(habit, log, todayIso) {
  if (habit.frequency?.type === 'weekly') {
    return calcWeeklyStreak(habit, log, todayIso);
  }
  return calcDailyStreak(habit, log, todayIso);
}

function calcDailyStreak(habit, log, todayIso) {
  const allowance = habit.skipAllowance ?? 1;
  let streak = 0;
  let skipsUsed = 0;

  // Include today only if done
  const todayEntry = log[todayIso]?.[habit.id];
  let date = todayEntry?.status === 'done' ? todayIso : prevDay(todayIso);

  for (let i = 0; i < 400; i++) {
    const entry = log[date]?.[habit.id];
    const status = entry?.status;

    if (!status || status === 'missed') break;

    if (status === 'done') {
      streak++;
      skipsUsed = 0;
    } else if (status === 'skipped') {
      if (skipsUsed < allowance) {
        skipsUsed++;
        streak++;
      } else {
        break;
      }
    }
    // 'paused' — skip day silently

    date = prevDay(date);
  }
  return streak;
}

function calcWeeklyStreak(habit, log, todayIso) {
  const weekGoal = habit.frequency?.goal ?? 1;
  let streak = 0;

  // Find start of current week (Monday)
  function weekStart(dateStr) {
    const d = new Date(dateStr + 'T12:00:00');
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    return d.toISOString().slice(0, 10);
  }

  let ws = weekStart(todayIso);

  for (let w = 0; w < 52; w++) {
    // Count done days in this week
    let doneCount = 0;
    for (let d = 0; d < 7; d++) {
      const ds = daysAgo(ws, -d); // ws + d days
      const entry = log[ds]?.[habit.id];
      if (entry?.status === 'done') doneCount++;
    }
    if (doneCount >= weekGoal) {
      streak++;
    } else if (ws < todayIso.slice(0, 10)) {
      // Past week didn't meet goal → stop
      break;
    }
    // Go to previous week
    const prev = new Date(ws + 'T12:00:00');
    prev.setDate(prev.getDate() - 7);
    ws = prev.toISOString().slice(0, 10);
  }
  return streak;
}

function calcRecord(habit, log, todayIso) {
  // Walk entire log for this habit and find max streak
  // Simplified: track best streak seen
  let best = 0;
  const sorted = Object.keys(log).sort();
  let cur = 0;

  for (const date of sorted) {
    const status = log[date]?.[habit.id]?.status;
    if (status === 'done') {
      cur++;
      best = Math.max(best, cur);
    } else if (status === 'skipped' || status === 'paused') {
      // Don't break
    } else {
      cur = 0;
    }
  }
  return best;
}

// ── Mini 7-day bars ───────────────────────────────────────────────────────────

function renderMiniBars(habit, log, todayIso) {
  const bars = document.createElement('div');
  bars.className = 'habits-row__bars';

  for (let i = 6; i >= 0; i--) {
    const date = daysAgo(todayIso, i);
    const entry = log[date]?.[habit.id];
    const status = entry?.status;

    const bar = document.createElement('div');
    bar.className = 'habits-row__bar';

    const height = i === 0 ? 14 : (12 - i);
    bar.style.height = Math.max(4, height) + 'px';

    if (status === 'done') {
      bar.style.background = habit.color || '#30d158';
    } else if (status === 'skipped' || status === 'paused') {
      bar.style.background = '#ff9f0a66';
    } else if (status === 'missed') {
      bar.style.background = '#ff453a55';
    } else {
      bar.style.background = 'var(--border-item)';
    }

    bars.appendChild(bar);
  }
  return bars;
}

// ── Milestone badge ───────────────────────────────────────────────────────────

function getMilestoneBadge(streak) {
  if (streak >= 100) return '🏅 100 dní';
  if (streak >= 30)  return '🏅 30 dní';
  if (streak >= 7)   return '🏅 7 dní';
  return null;
}

// ── Today tab ────────────────────────────────────────────────────────────────

function renderToday(container, habits, log, todayIso) {
  container.innerHTML = '';

  // Header: date + add button
  const active = habits.filter(h => !h.archivedAt);
  const doneToday = active.filter(h => log[todayIso]?.[h.id]?.status === 'done').length;

  const header = document.createElement('div');
  header.className = 'habits-header';
  const dateEl = document.createElement('div');
  dateEl.className = 'habits-header__date';
  const now = new Date();
  const dayNames = ['Neděle', 'Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota'];
  const monthNames = ['ledna', 'února', 'března', 'dubna', 'května', 'června', 'července', 'srpna', 'září', 'října', 'listopadu', 'prosince'];
  dateEl.textContent = `${dayNames[now.getDay()]} ${now.getDate()}. ${monthNames[now.getMonth()]}`;

  const addBtn = document.createElement('button');
  addBtn.className = 'btn btn--sm habits-header__add';
  addBtn.textContent = '+ Přidat habit';
  addBtn.addEventListener('click', () => openHabitModal(null, container, habits, log, todayIso));

  header.appendChild(dateEl);
  header.appendChild(addBtn);
  container.appendChild(header);

  // Score bar
  const score = document.createElement('div');
  score.className = 'habits-score';
  const pct = active.length ? Math.round((doneToday / active.length) * 100) : 0;
  score.innerHTML = `
    <div class="habits-score__label">${doneToday} / ${active.length} habitů splněno dnes</div>
    <div class="habits-score__bar"><div class="habits-score__fill" style="width:${pct}%"></div></div>
  `;
  container.appendChild(score);

  if (!active.length) {
    const empty = document.createElement('p');
    empty.style.cssText = 'color:var(--text-muted);font-size:13px;padding-top:20px';
    empty.textContent = 'Žádné habity. Přidej svůj první habit výše.';
    container.appendChild(empty);
    return;
  }

  // Group by timeOfDay if any habit has a non-'none' value
  const useGroups = active.some(h => h.timeOfDay && h.timeOfDay !== 'none');
  const sorted = [...active].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  const listEl = document.createElement('div');
  listEl.id = 'habits-sortable-list';

  if (useGroups) {
    const grouped = {};
    for (const tod of TIME_OF_DAY_ORDER) grouped[tod] = [];
    for (const h of sorted) grouped[h.timeOfDay || 'none'].push(h);

    for (const tod of TIME_OF_DAY_ORDER) {
      if (!grouped[tod].length) continue;
      const labelEl = document.createElement('div');
      labelEl.className = 'habits-section-label';
      labelEl.textContent = TIME_LABELS[tod];
      listEl.appendChild(labelEl);
      for (const h of grouped[tod]) {
        listEl.appendChild(buildHabitRow(h, log, todayIso, listEl, container, habits));
      }
    }
  } else {
    for (const h of sorted) {
      listEl.appendChild(buildHabitRow(h, log, todayIso, listEl, container, habits));
    }
  }

  container.appendChild(listEl);

  // Drag & drop reorder with SortableJS
  if (typeof Sortable !== 'undefined') {
    Sortable.create(listEl, {
      animation: 150,
      handle: '.habits-row',
      filter: '.habits-section-label',
      ghostClass: 'kanban-card--ghost',
      onEnd: async () => {
        const ids = [...listEl.querySelectorAll('.habits-row')].map(el => el.dataset.id);
        await window.api.habits.reorder(ids).catch(() => {});
        const activeH = (state.habits || []).filter(h => !h.archivedAt);
        for (const h of activeH) {
          const idx = ids.indexOf(h.id);
          if (idx !== -1) h.order = idx;
        }
      },
    });
  }
}

function buildHabitRow(habit, log, todayIso, listEl, container, habits) {
  const entry = log[todayIso]?.[habit.id];
  const status = entry?.status ?? null;
  const streak = calcStreak(habit, log, todayIso);
  const record = calcRecord(habit, log, todayIso);
  const milestone = getMilestoneBadge(streak);

  const row = document.createElement('div');
  row.className = 'habits-row';
  row.dataset.id = habit.id;

  // ── Check / counter ────────────────────────────────────────────
  if (habit.type === 'counter') {
    const value = entry?.value ?? 0;
    const goal  = habit.goal ?? 1;
    const isDone = value >= goal;

    const counterWrap = document.createElement('div');
    counterWrap.className = 'habits-row__counter';

    const val = document.createElement('div');
    val.className = 'habits-row__counter-val';
    val.textContent = `${value}/${goal}`;

    const btn = document.createElement('button');
    btn.className = 'habits-row__counter-btn';
    btn.textContent = '+';
    btn.disabled = isDone;
    btn.addEventListener('click', async () => {
      const newVal = Math.min(value + 1, goal);
      const newStatus = newVal >= goal ? 'done' : 'pending';
      await window.api.habits.saveLogEntry(todayIso, habit.id, {
        status: newVal >= goal ? 'done' : (entry?.status === 'done' ? 'pending' : entry?.status ?? 'pending'),
        value: newVal,
        note: entry?.note ?? '',
      });
      const { habits: h, log: l } = await window.api.habits.getAll();
      state.habits = h;
      state.habitsLog = l;
      renderToday(container, h.filter(x => !x.archivedAt), l, todayIso);
    });

    counterWrap.appendChild(val);
    counterWrap.appendChild(btn);
    row.appendChild(counterWrap);
  } else {
    const check = document.createElement('button');
    check.className = 'habits-row__check';
    if (status === 'done')    { check.classList.add('is-done');    check.textContent = '✓'; }
    if (status === 'skipped') { check.classList.add('is-skipped'); check.textContent = '⏸'; }
    if (status === 'paused')  { check.classList.add('is-paused');  check.textContent = '💤'; }

    check.addEventListener('click', async () => {
      if (status === 'paused') return;
      const newStatus = status === 'done' ? null : 'done';
      if (newStatus) {
        await window.api.habits.saveLogEntry(todayIso, habit.id, { status: 'done', value: null, note: '' });
      } else {
        await window.api.habits.saveLogEntry(todayIso, habit.id, { status: 'missed', value: null, note: '' });
      }
      const { habits: h, log: l } = await window.api.habits.getAll();
      state.habits = h;
      state.habitsLog = l;
      renderToday(container, h.filter(x => !x.archivedAt), l, todayIso);
    });

    // Long-press / right-click for note
    let pressTimer = null;
    check.addEventListener('mousedown', () => {
      pressTimer = setTimeout(() => openNotePopover(check, habit, entry, todayIso, container, habits, log), 600);
    });
    check.addEventListener('mouseup',   () => clearTimeout(pressTimer));
    check.addEventListener('mouseleave',() => clearTimeout(pressTimer));
    check.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openNotePopover(check, habit, entry, todayIso, container, habits, log);
    });

    row.appendChild(check);
  }

  // ── Dot ───────────────────────────────────────────────────────
  const dot = document.createElement('span');
  dot.className = 'habits-row__dot';
  dot.style.background = habit.color || '#30d158';
  row.appendChild(dot);

  // ── Content ───────────────────────────────────────────────────
  const content = document.createElement('div');
  content.className = 'habits-row__content';

  const nameEl = document.createElement('div');
  nameEl.className = 'habits-row__name' + (status === 'done' ? ' is-done' : '');
  nameEl.textContent = `${habit.icon || ''} ${habit.name}`;
  if (milestone) {
    const badge = document.createElement('span');
    badge.className = 'habits-row__milestone';
    badge.textContent = milestone;
    nameEl.appendChild(badge);
  }

  const sub = document.createElement('div');
  sub.className = 'habits-row__sub';
  if (streak > 0) {
    const weekDone = _countThisWeek(habit, log, todayIso);
    const weekTotal = habit.frequency?.type === 'weekly' ? habit.frequency.goal ?? 1 : 7;
    sub.textContent = `🔥 ${streak} v řadě · nejdéle: ${record} · ${weekDone}/${weekTotal} týden`;
  } else {
    sub.textContent = 'Začni dnes!';
  }

  content.appendChild(nameEl);
  content.appendChild(sub);
  row.appendChild(content);

  // ── Mini bars ─────────────────────────────────────────────────
  row.appendChild(renderMiniBars(habit, log, todayIso));

  // ── Skip button ───────────────────────────────────────────────
  const skip = document.createElement('button');
  skip.className = 'habits-row__skip';
  skip.title = 'Přeskočit dnes';
  skip.textContent = '⏸';
  if (status === 'skipped') skip.classList.add('is-used');

  skip.addEventListener('click', async () => {
    if (status === 'skipped') return;
    await window.api.habits.saveLogEntry(todayIso, habit.id, { status: 'skipped', value: null, note: '' });
    const { habits: h, log: l } = await window.api.habits.getAll();
    state.habits = h;
    state.habitsLog = l;
    renderToday(container, h.filter(x => !x.archivedAt), l, todayIso);
  });

  row.appendChild(skip);

  // Edit on name double-click
  nameEl.addEventListener('dblclick', () => openHabitModal(habit, container, habits, log, todayIso));

  return row;
}

function _countThisWeek(habit, log, todayIso) {
  let count = 0;
  for (let i = 0; i < 7; i++) {
    const date = daysAgo(todayIso, i);
    if (log[date]?.[habit.id]?.status === 'done') count++;
  }
  return count;
}

// ── Note popover ──────────────────────────────────────────────────────────────

function openNotePopover(anchorEl, habit, entry, todayIso, container, habits, log) {
  // Remove any existing popover
  document.querySelectorAll('.habits-note-popover').forEach(el => el.remove());

  const pop = document.createElement('div');
  pop.className = 'habits-note-popover';

  const ta = document.createElement('textarea');
  ta.rows = 3;
  ta.placeholder = 'Přidat poznámku…';
  ta.value = entry?.note ?? '';

  const actions = document.createElement('div');
  actions.className = 'habits-note-popover__actions';

  const saveBtn = document.createElement('button');
  saveBtn.className = 'btn btn--sm';
  saveBtn.textContent = 'Uložit';
  saveBtn.addEventListener('click', async () => {
    await window.api.habits.saveLogEntry(todayIso, habit.id, {
      status: entry?.status ?? 'done',
      value: entry?.value ?? null,
      note: ta.value.trim(),
    });
    pop.remove();
    const { habits: h, log: l } = await window.api.habits.getAll();
    state.habits = h;
    state.habitsLog = l;
    renderToday(container, h.filter(x => !x.archivedAt), l, todayIso);
  });

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'btn btn--sm';
  cancelBtn.style.cssText = 'background:none;border:1px solid var(--border-item);color:var(--text-muted)';
  cancelBtn.textContent = 'Zrušit';
  cancelBtn.addEventListener('click', () => pop.remove());

  actions.appendChild(cancelBtn);
  actions.appendChild(saveBtn);
  pop.appendChild(ta);
  pop.appendChild(actions);

  // Position near anchor
  const rect = anchorEl.getBoundingClientRect();
  pop.style.top  = (rect.bottom + 6) + 'px';
  pop.style.left = Math.max(8, rect.left - 80) + 'px';

  document.body.appendChild(pop);
  ta.focus();

  const dismiss = (e) => {
    if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener('mousedown', dismiss); }
  };
  setTimeout(() => document.addEventListener('mousedown', dismiss), 50);
}

// ── Stats tab ─────────────────────────────────────────────────────────────────

function renderStats(container, habits, log, todayIso) {
  container.innerHTML = '';

  const active = habits.filter(h => !h.archivedAt);
  if (!active.length) {
    container.innerHTML = '<p style="color:var(--text-muted);font-size:13px;padding-top:20px">Žádné habity.</p>';
    return;
  }

  // Summary bar
  let totalRate = 0;
  let bestStreak = 0;
  for (const h of active) {
    const streak = calcStreak(h, log, todayIso);
    bestStreak = Math.max(bestStreak, streak);
    // 30-day completion rate
    let done = 0;
    for (let i = 0; i < 30; i++) {
      const d = daysAgo(todayIso, i);
      if (log[d]?.[h.id]?.status === 'done') done++;
    }
    totalRate += done / 30;
  }
  const avgRate = Math.round((totalRate / active.length) * 100);

  const summary = document.createElement('div');
  summary.className = 'habits-stats-summary';
  summary.innerHTML = `
    <div class="habits-stats-summary__item">
      <div class="habits-stats-summary__val">${active.length}</div>
      <div class="habits-stats-summary__label">aktivní habity</div>
    </div>
    <div class="habits-stats-summary__item">
      <div class="habits-stats-summary__val">${avgRate}%</div>
      <div class="habits-stats-summary__label">průměr 30 dní</div>
    </div>
    <div class="habits-stats-summary__item">
      <div class="habits-stats-summary__val">${bestStreak}</div>
      <div class="habits-stats-summary__label">nejdelší série</div>
    </div>
  `;
  container.appendChild(summary);

  const sorted = [...active].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  for (const habit of sorted) {
    container.appendChild(buildStatBlock(habit, log, todayIso));
  }
}

function buildStatBlock(habit, log, todayIso) {
  const streak = calcStreak(habit, log, todayIso);
  let done30 = 0;
  for (let i = 0; i < 30; i++) {
    const d = daysAgo(todayIso, i);
    if (log[d]?.[habit.id]?.status === 'done') done30++;
  }
  const rate30 = Math.round((done30 / 30) * 100);

  const block = document.createElement('div');
  block.className = 'habits-stat';

  // Header (always visible)
  const header = document.createElement('div');
  header.className = 'habits-stat__header';

  const toggle = document.createElement('span');
  toggle.className = 'habits-stat__toggle';
  toggle.textContent = '▶';

  const dot = document.createElement('span');
  dot.className = 'habits-stat__dot';
  dot.style.background = habit.color || '#30d158';

  const name = document.createElement('span');
  name.className = 'habits-stat__name';
  name.textContent = `${habit.icon || ''} ${habit.name}`;

  const streakEl = document.createElement('span');
  streakEl.className = 'habits-stat__streak';
  streakEl.textContent = streak > 0 ? `🔥 ${streak}` : '—';

  // Mini 14-cell preview heatmap
  const miniHeat = document.createElement('div');
  miniHeat.className = 'habits-stat__mini-heat';
  for (let i = 13; i >= 0; i--) {
    const d = daysAgo(todayIso, i);
    const s = log[d]?.[habit.id]?.status;
    const cell = document.createElement('div');
    cell.className = 'habits-stat__mini-cell';
    cell.style.background = _heatColor(s, habit.color);
    miniHeat.appendChild(cell);
  }

  const rateEl = document.createElement('span');
  rateEl.className = 'habits-stat__rate';
  rateEl.textContent = `${rate30}%`;

  header.appendChild(toggle);
  header.appendChild(dot);
  header.appendChild(name);
  header.appendChild(streakEl);
  header.appendChild(miniHeat);
  header.appendChild(rateEl);

  // Collapsible body
  const body = document.createElement('div');
  body.className = 'habits-stat__body';
  body.style.display = 'none';
  body.appendChild(buildHeatmap(habit, log, todayIso));

  header.addEventListener('click', () => {
    const isOpen = body.style.display !== 'none';
    body.style.display = isOpen ? 'none' : 'block';
    toggle.classList.toggle('is-open', !isOpen);
  });

  block.appendChild(header);
  block.appendChild(body);
  return block;
}

function _heatColor(status, habitColor) {
  if (status === 'done')    return habitColor || '#30d158';
  if (status === 'skipped') return '#ff9f0a55';
  if (status === 'missed')  return '#ff453a44';
  return 'var(--border-item)';
}

function buildHeatmap(habit, log, todayIso) {
  // 91 days = 13 weeks, starting from 90 days ago
  const heatmap = document.createElement('div');
  heatmap.className = 'habits-heatmap';

  const days = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];

  // Build rows: 7 day-rows, each with 13 cells + label
  const rows = Array.from({ length: 7 }, () => []);

  for (let i = 90; i >= 0; i--) {
    const date = daysAgo(todayIso, i);
    const d = new Date(date + 'T12:00:00');
    const dayOfWeek = (d.getDay() + 6) % 7; // 0=Mon, 6=Sun
    rows[dayOfWeek].push(date);
  }

  // Pad shorter rows at start so all rows align
  const maxLen = Math.max(...rows.map(r => r.length));
  for (const row of rows) {
    while (row.length < maxLen) row.unshift(null);
  }

  for (let d = 0; d < 7; d++) {
    const rowEl = document.createElement('div');
    rowEl.className = 'habits-heatmap__row';

    const dayLabel = document.createElement('span');
    dayLabel.className = 'habits-heatmap__day-label';
    dayLabel.textContent = d % 2 === 0 ? days[d] : '';
    rowEl.appendChild(dayLabel);

    for (const date of rows[d]) {
      const cell = document.createElement('div');
      cell.className = 'habits-heatmap__cell';
      if (!date) {
        cell.style.background = 'transparent';
      } else {
        const status = log[date]?.[habit.id]?.status;
        cell.style.background = _heatColor(status, habit.color);
        cell.title = date;
      }
      rowEl.appendChild(cell);
    }

    heatmap.appendChild(rowEl);
  }

  return heatmap;
}

// ── Add/Edit Modal ────────────────────────────────────────────────────────────

function openHabitModal(habit, container, habits, log, todayIso) {
  const isNew = !habit;
  const h = habit || {
    id: genId(),
    name: '',
    icon: '',
    color: COLORS[0],
    type: 'boolean',
    goal: null,
    frequency: { type: 'daily' },
    skipAllowance: 1,
    timeOfDay: 'none',
    category: '',
    reminderEnabled: false,
    reminderTime: null,
    order: (habits.filter(x => !x.archivedAt).length),
    archivedAt: null,
  };

  let selectedColor = h.color || COLORS[0];

  const body = document.createElement('div');
  body.className = 'habits-modal-form';
  body.innerHTML = `
    <div class="habits-modal-row">
      <label>Ikona</label>
      <input class="input" id="hm-icon" value="${esc(h.icon || '')}" placeholder="💪" style="width:60px">
    </div>
    <div class="habits-modal-row">
      <label>Název</label>
      <input class="input" id="hm-name" value="${esc(h.name)}" placeholder="Posilování" style="flex:1">
    </div>
    <div class="habits-modal-row">
      <label>Typ</label>
      <div class="habits-radio-group">
        <label class="habits-radio-option"><input type="radio" name="hm-type" value="boolean" ${h.type !== 'counter' ? 'checked' : ''}> Ano/ne</label>
        <label class="habits-radio-option"><input type="radio" name="hm-type" value="counter" ${h.type === 'counter' ? 'checked' : ''}> Počítadlo</label>
      </div>
    </div>
    <div class="habits-modal-row" id="hm-goal-row" style="${h.type === 'counter' ? '' : 'display:none'}">
      <label>Cíl (počet)</label>
      <input class="input" type="number" id="hm-goal" value="${h.goal ?? 8}" min="1" max="100" style="width:80px">
    </div>
    <div class="habits-modal-row">
      <label>Frekvence</label>
      <div class="habits-radio-group">
        <label class="habits-radio-option"><input type="radio" name="hm-freq" value="daily" ${h.frequency?.type !== 'weekly' ? 'checked' : ''}> Každý den</label>
        <label class="habits-radio-option"><input type="radio" name="hm-freq" value="weekly" ${h.frequency?.type === 'weekly' ? 'checked' : ''}> × týdně</label>
        <input class="input" type="number" id="hm-freq-n" value="${h.frequency?.goal ?? 3}" min="1" max="6" style="width:55px;${h.frequency?.type === 'weekly' ? '' : 'display:none'}">
      </div>
    </div>
    <div class="habits-modal-row">
      <label>Přeskočení (dní bez ztráty série)</label>
      <div class="habits-radio-group">
        <label class="habits-radio-option"><input type="radio" name="hm-skip" value="0" ${(h.skipAllowance ?? 1) === 0 ? 'checked' : ''}> 0</label>
        <label class="habits-radio-option"><input type="radio" name="hm-skip" value="1" ${(h.skipAllowance ?? 1) === 1 ? 'checked' : ''}> 1</label>
        <label class="habits-radio-option"><input type="radio" name="hm-skip" value="2" ${(h.skipAllowance ?? 1) === 2 ? 'checked' : ''}> 2</label>
      </div>
    </div>
    <div class="habits-modal-row">
      <label>Barva</label>
      <div class="habits-color-swatches" id="hm-colors">
        ${COLORS.map(c => `<div class="habits-color-swatch ${c === selectedColor ? 'is-selected' : ''}" data-color="${c}" style="background:${c}"></div>`).join('')}
      </div>
    </div>
    <div class="habits-modal-row">
      <label>Čas dne</label>
      <div class="habits-radio-group">
        <label class="habits-radio-option"><input type="radio" name="hm-tod" value="morning"   ${h.timeOfDay === 'morning'   ? 'checked' : ''}> Ráno</label>
        <label class="habits-radio-option"><input type="radio" name="hm-tod" value="afternoon" ${h.timeOfDay === 'afternoon' ? 'checked' : ''}> Odpoledne</label>
        <label class="habits-radio-option"><input type="radio" name="hm-tod" value="evening"   ${h.timeOfDay === 'evening'   ? 'checked' : ''}> Večer</label>
        <label class="habits-radio-option"><input type="radio" name="hm-tod" value="none"      ${(!h.timeOfDay || h.timeOfDay === 'none') ? 'checked' : ''}> Žádný</label>
      </div>
    </div>
    <div class="habits-modal-row">
      <label>Kategorie</label>
      <input class="input" id="hm-cat" value="${esc(h.category || '')}" placeholder="Zdraví">
    </div>
    <div class="habits-modal-row">
      <label>Připomínka</label>
      <div class="habits-time-row">
        <input type="checkbox" id="hm-remind" ${h.reminderEnabled ? 'checked' : ''}>
        <input class="input" type="time" id="hm-remind-time" value="${h.reminderTime || '08:00'}" style="${h.reminderEnabled ? '' : 'display:none'}">
      </div>
    </div>
    ${!isNew ? '<button class="habits-danger-btn" id="hm-archive">Archivovat habit</button>' : ''}
  `;

  // Wire dynamic show/hide
  body.querySelector('[name="hm-type"][value="counter"]').addEventListener('change', () => {
    body.querySelector('#hm-goal-row').style.display = '';
  });
  body.querySelector('[name="hm-type"][value="boolean"]').addEventListener('change', () => {
    body.querySelector('#hm-goal-row').style.display = 'none';
  });
  body.querySelector('[name="hm-freq"][value="weekly"]').addEventListener('change', () => {
    body.querySelector('#hm-freq-n').style.display = '';
  });
  body.querySelector('[name="hm-freq"][value="daily"]').addEventListener('change', () => {
    body.querySelector('#hm-freq-n').style.display = 'none';
  });
  body.querySelector('#hm-remind').addEventListener('change', function() {
    body.querySelector('#hm-remind-time').style.display = this.checked ? '' : 'none';
  });
  for (const swatch of body.querySelectorAll('.habits-color-swatch')) {
    swatch.addEventListener('click', () => {
      body.querySelectorAll('.habits-color-swatch').forEach(s => s.classList.remove('is-selected'));
      swatch.classList.add('is-selected');
      selectedColor = swatch.dataset.color;
    });
  }

  if (!isNew) {
    body.querySelector('#hm-archive').addEventListener('click', async () => {
      await window.api.habits.deleteHabit(h.id);
      const { habits: newH, log: newL } = await window.api.habits.getAll();
      state.habits = newH;
      state.habitsLog = newL;
      renderToday(container, newH.filter(x => !x.archivedAt), newL, todayIso);
      document.querySelector('.modal')?.remove();
    });
  }

  openModal({
    title: isNew ? 'Nový habit' : 'Upravit habit',
    body,
    submitLabel: isNew ? 'Přidat' : 'Uložit',
    onSubmit: async () => {
      const name = body.querySelector('#hm-name').value.trim();
      if (!name) return;

      const typeVal  = body.querySelector('[name="hm-type"]:checked').value;
      const freqVal  = body.querySelector('[name="hm-freq"]:checked').value;
      const skipVal  = parseInt(body.querySelector('[name="hm-skip"]:checked').value, 10);
      const todVal   = body.querySelector('[name="hm-tod"]:checked').value;
      const remindOn = body.querySelector('#hm-remind').checked;

      const updated = {
        ...h,
        name,
        icon: body.querySelector('#hm-icon').value.trim(),
        color: selectedColor,
        type: typeVal,
        goal: typeVal === 'counter' ? parseInt(body.querySelector('#hm-goal').value, 10) || 1 : null,
        frequency: freqVal === 'weekly'
          ? { type: 'weekly', goal: parseInt(body.querySelector('#hm-freq-n').value, 10) || 3 }
          : { type: 'daily' },
        skipAllowance: skipVal,
        timeOfDay: todVal,
        category: body.querySelector('#hm-cat').value.trim(),
        reminderEnabled: remindOn,
        reminderTime: remindOn ? body.querySelector('#hm-remind-time').value : null,
      };

      const current = state.habits || [];
      let newList;
      if (isNew) {
        newList = [...current, updated];
      } else {
        newList = current.map(x => x.id === updated.id ? updated : x);
      }

      await window.api.habits.saveHabits(newList);
      const { habits: newH, log: newL } = await window.api.habits.getAll();
      state.habits = newH;
      state.habitsLog = newL;
      renderToday(container, newH.filter(x => !x.archivedAt), newL, todayIso);
    },
  });
}

// ── Main export ───────────────────────────────────────────────────────────────

export function renderHabits(root) {
  const habits = (state.habits || []);
  const log    = state.habitsLog || {};
  const todayIso = state.todayIso;

  root.innerHTML = '';

  const view = document.createElement('div');
  view.className = 'habits-view';

  // Tab bar
  const tabs = document.createElement('div');
  tabs.className = 'habits-tabs';

  const tabDnes  = document.createElement('button');
  tabDnes.className  = 'habits-tab is-active';
  tabDnes.textContent = 'Dnes';

  const tabStats = document.createElement('button');
  tabStats.className  = 'habits-tab';
  tabStats.textContent = 'Statistiky';

  tabs.appendChild(tabDnes);
  tabs.appendChild(tabStats);
  view.appendChild(tabs);

  // Body
  const body = document.createElement('div');
  body.className = 'habits-body';
  view.appendChild(body);

  const activeHabits = habits.filter(h => !h.archivedAt);

  const showToday = () => {
    tabDnes.classList.add('is-active');
    tabStats.classList.remove('is-active');
    renderToday(body, activeHabits, log, todayIso);
  };

  const showStats = () => {
    tabStats.classList.add('is-active');
    tabDnes.classList.remove('is-active');
    renderStats(body, activeHabits, log, todayIso);
  };

  tabDnes.addEventListener('click',  showToday);
  tabStats.addEventListener('click', showStats);

  showToday();

  root.appendChild(view);
}
```

- [ ] **Step 2: Run app and test the Dnes tab**

```bash
npm run dev
```

Verify:
1. Navigate to "🏃 Návyky" — see "Dnes" tab with date header and "+ Přidat habit" button
2. Click "+ Přidat habit" — modal opens with all form fields
3. Fill in name "Posilování", icon "💪", select a color, click "Přidat"
4. Habit appears in the list with check button, dot, name, mini bars, skip button
5. Click check button — habit turns green ✓
6. Click skip button — button turns amber
7. Add a counter habit (type=Počítadlo, goal=8) — see count display with + button
8. Navigate to "Statistiky" tab — see summary bar and collapsible per-habit rows
9. Click a habit row in Statistiky — expands to show heatmap grid

- [ ] **Step 3: Run tests to verify no regressions**

```bash
npm test
```
Expected: All tests pass.

- [ ] **Step 4: Commit**

```bash
git add src/renderer/js/views/habits.js
git commit -m "feat: implement habits view — today tab, stats tab, add/edit modal, heatmap"
```

---

## Task 5: Notification scheduling (main process)

**Files:**
- Modify: `src/main/index.js`

- [ ] **Step 1: Add notification scheduler to `src/main/index.js`**

After the `store.on('error', ...)` block (after line 62), add:

```js
  // Schedule habit reminders for today
  scheduleHabitReminders(habits);
```

Then, after the `bootstrap()` function closing `}` (after line 75), add the scheduler function:

```js
function scheduleHabitReminders(habitsService) {
  const now = new Date();
  const todayIso = now.toISOString().slice(0, 10);

  habitsService.getAll().then(({ habits }) => {
    for (const h of habits) {
      if (h.archivedAt) continue;
      if (!h.reminderEnabled || !h.reminderTime) continue;

      const [hh, mm] = h.reminderTime.split(':').map(Number);
      const fireAt = new Date(`${todayIso}T${h.reminderTime}:00`);
      const delay = fireAt.getTime() - now.getTime();

      if (delay < 0) continue; // already past

      setTimeout(async () => {
        // Only notify if not already done today
        const { log } = await habitsService.getAll();
        if (log[todayIso]?.[h.id]?.status === 'done') return;

        const notif = new Notification({
          title: `${h.icon || '🏃'} ${h.name}`,
          body: 'Nezapomeň dnes!',
          silent: false,
        });
        notif.show();
      }, delay);
    }
  }).catch(err => console.error('[Habits] reminder scheduling failed:', err));
}
```

- [ ] **Step 2: Run app and test a reminder**

Add a habit with a reminder time set 2 minutes from now, wait for it to fire. Verify macOS notification appears.

*(If testing is inconvenient, set time to `now+1min`, wait, observe.)*

- [ ] **Step 3: Run tests to verify no regressions**

```bash
npm test
```
Expected: All tests pass.

- [ ] **Step 4: Commit**

```bash
git add src/main/index.js
git commit -m "feat: schedule habit reminder notifications via Electron Notification API"
```

---

## Self-Review Checklist

After all tasks are complete, verify:

- [ ] All 16 features from the spec are present:
  - ✅ Série + rekord → `calcStreak` + `calcRecord` + subtitle display
  - ✅ Heatmapa → `buildHeatmap` in stats tab, 91 cells
  - ✅ Týdenní úspěšnost → `_countThisWeek` in row subtitle
  - ✅ Freeze/skip → skip button + `skipAllowance` in streak calc
  - ✅ Frekvence (weekly) → `calcWeeklyStreak` + modal field
  - ✅ Poznámka → right-click/long-press note popover
  - ✅ Kategorie → modal field
  - ✅ Statistiky → Statistiky tab
  - ✅ Denní skóre → score bar in Dnes header
  - ✅ Drag & drop → SortableJS in `renderToday`
  - ✅ Počítadlo → counter type with +1 button
  - ✅ Pauza habitu → `"paused"` status renders 💤
  - ✅ Milníky/odznaky → `getMilestoneBadge` + badge in row name
  - ✅ Ranní/večerní skupiny → `timeOfDay` grouping with headers
  - ✅ Připomínky → `scheduleHabitReminders` + modal toggle
  - ✅ Vlastní barva → color swatches in modal + dot display
- [ ] `npm test` passes with no failures
- [ ] App launches and navigates to habits without errors in DevTools console
