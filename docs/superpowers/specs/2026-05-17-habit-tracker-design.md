# Habit Tracker Design Spec

**Date:** 2026-05-17  
**Status:** Approved

---

## Goal

Add a Habit Tracker page to Cowork Dashboard. Users can define habits, check them off daily, track streaks, view history via heatmaps, and access detailed statistics — all stored locally as JSON files.

---

## Architecture

### Storage

Two JSON files in the Electron user-data directory (same folder as `config.json`):

**`habits.json`** — habit definitions:
```json
{
  "habits": [
    {
      "id": "uuid-v4",
      "name": "Posilování",
      "icon": "💪",
      "color": "#30d158",
      "type": "boolean",
      "goal": null,
      "frequency": { "type": "daily" },
      "skipAllowance": 1,
      "timeOfDay": "morning",
      "category": "Zdraví",
      "reminderEnabled": false,
      "reminderTime": null,
      "order": 0,
      "createdAt": "2026-05-17T10:00:00Z",
      "archivedAt": null
    },
    {
      "id": "uuid-v4-2",
      "name": "Voda",
      "icon": "💧",
      "color": "#0a84ff",
      "type": "counter",
      "goal": 8,
      "frequency": { "type": "daily" },
      "skipAllowance": 1,
      "timeOfDay": "none",
      "category": "Zdraví",
      "reminderEnabled": false,
      "reminderTime": null,
      "order": 1,
      "createdAt": "2026-05-17T10:00:00Z",
      "archivedAt": null
    }
  ]
}
```

**`habits-log.json`** — daily records:
```json
{
  "log": {
    "2026-05-17": {
      "uuid-v4": {
        "status": "done",
        "value": null,
        "note": "Bench press + pull-ups",
        "completedAt": "2026-05-17T08:30:00Z"
      },
      "uuid-v4-2": {
        "status": "done",
        "value": 8,
        "note": null,
        "completedAt": "2026-05-17T21:00:00Z"
      }
    }
  }
}
```

**Entry statuses:** `"done"` | `"skipped"` | `"missed"` | `"paused"`

- `"done"` — completed (boolean: checked; counter: reached goal)
- `"skipped"` — user explicitly skipped (uses skip allowance)
- `"missed"` — day passed without any action (streak-breaking)
- `"paused"` — habit was paused on this day (does not break streak, does not consume skip allowance)

---

## IPC API (main process ↔ renderer)

All data access goes through Electron IPC, identical pattern to `config.json` handling.

| Channel | Direction | Description |
|---------|-----------|-------------|
| `habits:get-all` | renderer→main | Returns `{ habits, log }` |
| `habits:save-habits` | renderer→main | Saves full habits array |
| `habits:save-log-entry` | renderer→main | Saves single entry `{ date, habitId, entry }` |
| `habits:delete-habit` | renderer→main | Soft-deletes habit by setting `archivedAt` |
| `habits:reorder` | renderer→main | Saves updated `order` values for all habits |

---

## Views / Tabs

The Habit Tracker page has two tabs — **Dnes** and **Statistiky** — plus a global **+ Přidat** button.

### Tab: Dnes (Today)

**Header bar:**
- Left: date "Pondělí 19. května"
- Center: progress bar `3 / 5 habitů splněno` with percentage
- Right: `+ Přidat habit` button

**Habit list (layout B — compact rows):**

Each row: `[check button] | [color dot] | [name + subtitle] | [7-day mini bars] | [⏸ skip]`

- Check button: circle, clicking marks `"done"`. For counter habits: shows `2/8` with `+` button.
- Color dot: left accent, habit's custom color
- Name: habit name in bold
- Subtitle: `🔥 12 v řadě · nejdéle: 34` — current streak + record
- For counter habits: subtitle shows `2 / 8 dnes`
- 7-day mini bars: last 7 days as small colored vertical bars (green=done, amber=skipped/paused, gray=missed/future)
- Skip button `⏸`: marks `"skipped"` for today, consumes skip allowance. Shows remaining allowance `⏸1` when used.

**States a row can be in:**
- Default (pending): white circle, gray subtitle
- Done: green filled circle with ✓, name slightly muted
- Skipped: amber ⏸ icon
- Paused: gray with 💤 icon, no skip button

**Grouping by time of day:**  
If any habit has `timeOfDay` set to morning/afternoon/evening, habits are grouped under section headers: `RÁNO`, `ODPOLEDNE`, `VEČER`, `OSTATNÍ`. If no habit has timeOfDay set, no headers shown.

**Note on check-in:**  
Long-press (or right-click) on check button opens a small popover with a text field for an optional note. Short-press just marks done.

**Milestone badges:**  
When a habit reaches 7, 30, or 100 consecutive days, a micro-animation fires and a badge `🏅 100 dní` appears beside the habit name, permanently displayed.

---

### Tab: Statistiky (Statistics)

**Top summary bar:**
- Total habits active, average completion rate (last 30 days), longest streak across all habits

**Per-habit statistics section (collapsible):**

Each habit has a collapsible row:
- **Collapsed state:** `[▶] [dot] [name]  [streak badge]  [mini 14-cell heatmap inline]  [30d rate]`
- **Expanded state:** Full 91-cell GitHub-style heatmap grid (13 weeks × 7 days), with week labels (`Po Út St Čt Pá So Ne`) along the left axis, month labels along top.

Clicking the row header toggles expand/collapse. Each habit starts collapsed. The expanded heatmap can be scrolled within its container if the page is narrow.

**Heatmap color scale:**
- `#3a3a3c` (dark gray) — no data / future
- `#1a4731` — done (low opacity / counter < 50%)
- `#1e7a45` — done (counter 50–80%)
- `#30d158` — done (full / boolean ✓)
- `#ff9f0a55` — skipped
- `#ff453a55` — missed (visible break in streak)

---

### Modal: Přidat / Upravit Habit

Full-screen modal (or slide-in panel on wider screens).

**Fields:**

| Field | Type | Notes |
|-------|------|-------|
| Ikona | emoji picker (text input) | defaults to first emoji typed |
| Název | text | required |
| Typ | radio: `Ano/ne` vs `Počítadlo` | counter reveals goal field |
| Cíl | number | only visible when type=counter, e.g. 8 |
| Frekvence | radio: `Každý den` vs `X× týdně` | weekly reveals number input (1–6) |
| Přeskočení | radio: 0 / 1 / 2 dní | skip allowance |
| Barva | 8 color swatches | selected swatch has white check |
| Čas dne | radio: `Ráno` / `Odpoledne` / `Večer` / `Žádný` | for grouping only |
| Kategorie | text | free text, used for display only |
| Připomínka | toggle | reveals time input `HH:MM` when on |

**Buttons:** `Uložit` (primary, yellow) · `Zrušit` (secondary)

**Edit mode:** Same form pre-filled; adds `Archivovat habit` danger button at bottom.

---

## Streak Calculation

For a **daily** habit:

```
streak = 0
walk backwards from yesterday (today counts only if already done)
  - "done" → streak++
  - "skipped" within allowance → streak++ (counts remaining allowance)
  - "paused" → skip day (no streak change, no allowance cost)
  - "missed" → stop
```

For a **weekly (Nx/week)** habit:

```
streak = 0 (counted in weeks)
walk backwards week by week
  count "done" entries in the week
  if count >= goal → streak++
  else → stop
```

**Skip allowance tracking:** `skipsUsedThisStreak` counter resets to 0 when streak breaks or a `"done"` day follows a skip.

**Record streak:** stored in `habits.json` per habit as `recordStreak: N`.

---

## Electron Main Process

### File: `src/main/habits-store.js`

Mirrors `src/main/config-store.js` pattern:
- Reads/writes `habits.json` and `habits-log.json` from `app.getPath('userData')`
- Emits `'changed'` event (same pattern as MarkdownStore)
- Initializes with empty `{ habits: [] }` and `{ log: {} }` if files don't exist

### File: `src/main/index.js` (modified)

- Import and instantiate `HabitsStore`
- Register all `habits:*` IPC handlers in `bootstrap()`
- Add `'error'` listener on habits store

---

## Renderer

### File: `src/renderer/js/views/habits.js` (new)

- `init(container)` — called by nav when tab switches to habits
- `renderToday(habits, log)` — renders the "Dnes" tab content
- `renderStats(habits, log)` — renders the "Statistiky" tab content
- `openHabitModal(habit?)` — opens add/edit modal; `habit` param = edit mode

### File: `src/renderer/js/components/sidebar.js` (modified)

- Add habits entry to sidebar nav array with icon `🏃` and label `Návyky`

### File: `src/renderer/js/state.js` (modified)

- Add `habits` and `habitsLog` to state object
- Subscribe to `habits:changed` IPC event to update state and re-render

### CSS: `src/renderer/css/app.css` (modified)

- Add habit tracker styles: `.habits-*` namespace
- Habit row, mini bars, heatmap cells, milestone badge animation
- Modal overlay + form styles

---

## Notifications (Reminders)

Electron `Notification` API (via `new Notification(...)` in main process) — no external library needed.

In `src/main/index.js`:
- On app start and after habits save: schedule reminders for today using `setTimeout`
- Each enabled habit with `reminderTime` gets one notification per day at the set time
- Message: `"${habit.icon} ${habit.name} — nezapomeň dnes!"`
- Only fires if habit is not yet `"done"` for today

---

## Drag & Drop (Reorder)

Use **SortableJS** (already a dependency from Kanban) on the habit list in the "Dnes" tab. On `onEnd`, call `habits:reorder` IPC with updated order array.

---

## Tech Stack

- Electron IPC (same pattern as config, calendar)
- SortableJS (existing dependency)
- Electron `Notification` API
- No new npm packages required

---

## Out of Scope

- Export to CSV/JSON (deferred)
- Cloud sync
- Multiple users
- Widgets / home screen integration
