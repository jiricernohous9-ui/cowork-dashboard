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

// Returns area calendars only — excludes shared user calendars (email-format IDs)
// and utility calendars (holidays etc.) that shouldn't appear as dashboard areas.
function isAreaCalendar(cal) {
  const id = cal.id;
  // exclude holiday/utility calendars (contain #holiday@ in ID)
  if (id.includes('#holiday@')) return false;
  // exclude foreign shared calendars (email format but not primary, e.g. linda@gmail.com)
  if (!cal.primary && /^[^@]+@[^.]+\.[^.@]+$/.test(id) && !id.includes('calendar.google.com')) return false;
  return true;
}

// Returns areas derived from the current GCal calendar list.
// Falls back to an empty array if GCal not connected.
export function getAreas() {
  return (state.calendars || []).filter(isAreaCalendar).map(calendarToArea);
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
