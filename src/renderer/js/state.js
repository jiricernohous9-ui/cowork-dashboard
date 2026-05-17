export const state = {
  config: null,
  reminders: [],
  deadliny: [],
  notes: [],
  notesGrouped: { _none: [] },
  storeTasks: [],
  storeNotes: [],
  storeEnabled: false,
  currentView: 'dashboard',
  filters: { area: 'all' },
  todayIso: new Date().toISOString().slice(0, 10),
  calendarConnected: null,
  calendarEvents: [],
  calendars:      [],
  habits: [],
  habitsLog: {},
};

const listeners = new Set();

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notify() {
  for (const fn of listeners) fn(state);
}

export async function refreshAll() {
  state.config = await window.api.config.load();
  state.reminders = await window.api.reminders.list();
  state.deadliny = await window.api.deadliny.list();
  state.notes = await window.api.notes.list();
  state.notesGrouped = await window.api.notes.groupByArea();
  if (window.api.store) {
    state.storeEnabled = true;
    state.storeTasks = await window.api.store.getAllTasks().catch(() => []);
    state.storeNotes = await window.api.store.getAllNotes().catch(() => []);
  }
  state.calendarConnected = await window.api.calendar.isConnected().catch(() => null);
  await refreshCalendar();
  try {
    const { habits: h, log } = await window.api.habits.getAll();
    state.habits    = h;
    state.habitsLog = log;
  } catch { /* habits not available */ }
  notify();
}

export async function refreshCalendar() {
  if (!window.api?.calendar?.getCached) return;
  try {
    const { calendars, events } = await window.api.calendar.getCached();
    state.calendars      = calendars ?? [];
    state.calendarEvents = events    ?? [];
    notify();
  } catch { /* not connected */ }
}

// ── Area helpers — GCal calendars as the single source of areas ───────────────

// Convert a GCal calendar to a dashboard area object.
// Key: emoji + diacritics stripped so "🎓 ČVUT" → "CVUT", "❤️ Personal" → "Personal"
export function calendarToArea(cal) {
  const key = cal.summary
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')   // strip diacritics
    .replace(/[^A-Za-z0-9_\-]/g, ''); // strip emoji, spaces, special chars
  return { key, label: cal.summary, color: cal.backgroundColor, calendarId: cal.id };
}

// Returns area calendars only — excludes utility calendars (holidays etc.)
// Shared user calendars (e.g. girlfriend's calendar) ARE included so they appear
// as toggleable areas in the sidebar.
function isAreaCalendar(cal) {
  // exclude holiday/utility calendars (contain #holiday@ in ID)
  if (cal.id.includes('#holiday@')) return false;
  return true;
}

// Returns areas derived from the current GCal calendar list,
// sorted by the user-defined order saved in config (drag & drop in settings).
export function getAreas() {
  const areas = (state.calendars || []).filter(isAreaCalendar).map(calendarToArea);
  const order = state.config?.calendar?.areaOrder ?? [];
  if (!order.length) return areas;
  return [...areas].sort((a, b) => {
    const ai = order.indexOf(a.calendarId);
    const bi = order.indexOf(b.calendarId);
    // Calendars not in the saved order go to the end
    return (ai === -1 ? Infinity : ai) - (bi === -1 ? Infinity : bi);
  });
}

// Listen for external vault changes and auto-refresh
// Note: refreshAll() already calls notify() — no extra call needed here.
if (window.api.onStoreChanged) {
  window.api.onStoreChanged(async () => {
    await refreshAll();
  });
}

if (window.api?.onCalendarChanged) {
  window.api.onCalendarChanged((data) => {
    state.calendars      = data.calendars ?? [];
    state.calendarEvents = data.events    ?? [];
    notify();
  });
}
