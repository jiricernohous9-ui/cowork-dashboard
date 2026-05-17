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
    data.log[date][habitId] = { ...(data.log[date][habitId] || {}), ...entry, completedAt: nowIso() };
    await this.storage.writeJson('habits-log.json', data);
  }

  // Soft-deletes: sets archivedAt so history is preserved; keeps the record in habits.json.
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
