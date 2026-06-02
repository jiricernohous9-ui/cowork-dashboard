const FILE = 'deadliny.json';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_PRIORITIES = ['urgent', 'high', 'normal'];

function genId() {
  return `ddl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export class Deadliny {
  constructor(storage) {
    this.storage = storage;
  }

  async list() {
    return await this.storage.readJson(FILE, []);
  }

  async add({ title, date, area = null, notes = '', linkedReminderId = null, priority = 'normal', gcalEventId = null, googleTaskId = null }) {
    if (!title || !title.trim()) throw new Error('Deadline title is required');
    if (!date) throw new Error('Deadline date is required');
    if (!DATE_RE.test(date)) throw new Error('Deadline date must be YYYY-MM-DD');
    if (!VALID_PRIORITIES.includes(priority)) throw new Error(`Invalid priority: must be one of ${VALID_PRIORITIES.join(', ')}`);
    const deadline = {
      id: genId(),
      title: title.trim(),
      date,
      area,
      notes,
      linkedReminderId,
      priority,
      status: 'todo',
      gcalEventId,
      googleTaskId,
    };
    const list = await this.list();
    list.push(deadline);
    await this.storage.writeJson(FILE, list);
    return deadline;
  }

  async update(id, patch) {
    const list = await this.list();
    const idx = list.findIndex(d => d.id === id);
    if (idx === -1) throw new Error(`Deadline ${id} not found`);

    if (patch.date !== undefined && !DATE_RE.test(patch.date)) {
      throw new Error('Deadline date must be YYYY-MM-DD');
    }
    if (patch.priority !== undefined && !VALID_PRIORITIES.includes(patch.priority)) {
      throw new Error(`Invalid priority: must be one of ${VALID_PRIORITIES.join(', ')}`);
    }

    const allowed = ['title', 'date', 'area', 'notes', 'linkedReminderId', 'priority', 'status', 'gcalEventId', 'googleTaskId'];
    const next = { ...list[idx] };
    for (const key of allowed) {
      if (patch[key] !== undefined) next[key] = patch[key];
    }
    list[idx] = next;
    await this.storage.writeJson(FILE, list);
    return next;
  }

  async remove(id) {
    const list = await this.list();
    const idx = list.findIndex(d => d.id === id);
    if (idx === -1) throw new Error(`Deadline ${id} not found`);
    list.splice(idx, 1);
    await this.storage.writeJson(FILE, list);
  }
}
