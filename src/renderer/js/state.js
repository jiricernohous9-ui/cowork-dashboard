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
