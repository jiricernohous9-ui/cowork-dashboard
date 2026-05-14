const VALID_STATUSES = ['todo', 'doing', 'done'];
const FILE = 'reminders.json';

function nowIso() {
  return new Date().toISOString();
}

function genId() {
  return `rem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export class Reminders {
  constructor(storage) {
    this.storage = storage;
  }

  async list() {
    return await this.storage.readJson(FILE, []);
  }

  async add({ title, area = null, deadline = null, notes = '' }) {
    if (!title || !title.trim()) {
      throw new Error('Reminder title is required');
    }
    const reminder = {
      id: genId(),
      title: title.trim(),
      status: 'todo',
      area,
      deadline,
      notes,
      created: nowIso(),
      updated: nowIso(),
      completedAt: null,
    };
    const list = await this.list();
    list.push(reminder);
    await this.storage.writeJson(FILE, list);
    return reminder;
  }

  async update(id, patch) {
    const list = await this.list();
    const idx = list.findIndex(r => r.id === id);
    if (idx === -1) throw new Error(`Reminder ${id} not found`);
    const current = list[idx];

    if (patch.status !== undefined && !VALID_STATUSES.includes(patch.status)) {
      throw new Error(`Invalid status: ${patch.status}`);
    }

    const allowed = ['title', 'status', 'area', 'deadline', 'notes'];
    const next = { ...current };
    for (const key of allowed) {
      if (patch[key] !== undefined) next[key] = patch[key];
    }
    next.updated = nowIso();

    if (patch.status === 'done' && current.status !== 'done') {
      next.completedAt = nowIso();
    } else if (patch.status && patch.status !== 'done' && current.status === 'done') {
      next.completedAt = null;
    }

    list[idx] = next;
    await this.storage.writeJson(FILE, list);
    return next;
  }

  async remove(id) {
    const list = await this.list();
    const idx = list.findIndex(r => r.id === id);
    if (idx === -1) throw new Error(`Reminder ${id} not found`);
    list.splice(idx, 1);
    await this.storage.writeJson(FILE, list);
  }
}
