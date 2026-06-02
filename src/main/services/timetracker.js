// src/main/services/timetracker.js
import { randomUUID } from 'node:crypto';

export class TimeTracker {
  constructor(storage) {
    this.storage = storage;
  }

  async getAllLogs() {
    const data = await this.storage.readJson('time_logs.json', { logs: [] });
    return data.logs ?? [];
  }

  async saveLog(logEntry) {
    const data = await this.storage.readJson('time_logs.json', { logs: [] });
    if (!logEntry.id) {
      logEntry.id = randomUUID();
      logEntry.createdAt = new Date().toISOString();
      data.logs.push(logEntry);
    } else {
      const idx = data.logs.findIndex(l => l.id === logEntry.id);
      if (idx !== -1) {
        data.logs[idx] = { ...data.logs[idx], ...logEntry, updatedAt: new Date().toISOString() };
      } else {
        data.logs.push(logEntry);
      }
    }
    await this.storage.writeJson('time_logs.json', data);
    return logEntry;
  }

  async deleteLog(id) {
    const data = await this.storage.readJson('time_logs.json', { logs: [] });
    data.logs = (data.logs ?? []).filter(l => l.id !== id);
    await this.storage.writeJson('time_logs.json', data);
  }
}
