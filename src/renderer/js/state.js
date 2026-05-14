export const state = {
  config: null,
  reminders: [],
  deadliny: [],
  notes: [],
  notesGrouped: { _none: [] },
  currentView: 'dashboard',
  filters: { area: 'all' },
  todayIso: new Date().toISOString().slice(0, 10),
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
  notify();
}
