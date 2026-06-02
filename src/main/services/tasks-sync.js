// src/main/services/tasks-sync.js
// Background service: polls Google Tasks every 5 min and syncs with local deadlines.
// Self-healing: the interval always runs; connectivity is checked on every tick.
import { EventEmitter } from 'node:events';
import * as tasksApi from './tasks.js';

const POLL_INTERVAL_MS = 5 * 60_000;

export class TasksSync extends EventEmitter {
  constructor(deadlinyService) {
    super();
    this._deadliny   = deadlinyService;
    this._listId     = null;
    this._interval   = null;
    this._connected  = false;
  }

  // Always sets up the interval regardless of current connectivity.
  // Self-healing: each tick calls _ensureConnected() which will auto-initialize
  // as soon as a valid OAuth token becomes available.
  async start() {
    this.stop(); // clear any existing interval (safe to call repeatedly)
    this._interval = setInterval(
      () => this.pollNow().catch(err => console.error('[TasksSync] poll error:', err)),
      POLL_INTERVAL_MS,
    );
    await this.pollNow(); // run immediately
  }

  stop() {
    if (this._interval) { clearInterval(this._interval); this._interval = null; }
  }

  isConnected() { return this._connected; }
  getListId()   { return this._listId; }

  // ── Internal: ensure we have a working connection ───────────────────────────
  // Returns true if (now) connected; false if no token or API unreachable.
  // Caches the result in this._connected / this._listId so subsequent calls
  // are a no-op (just a boolean check).
  async _ensureConnected() {
    if (this._connected && this._listId) return true;
    const ok = await tasksApi.isConnected().catch(() => false);
    if (!ok) return false;
    try {
      this._listId = await tasksApi.getOrCreateTaskList();
      this._connected = true;
      console.log('[TasksSync] connected, list:', this._listId);
      return true;
    } catch (err) {
      console.error('[TasksSync] connect failed:', err.message);
      return false;
    }
  }

  // ── Push single deadline to Google Tasks ────────────────────────────────────

  async syncDeadline(deadline) {
    if (!await this._ensureConnected()) return null;
    try {
      if (deadline.googleTaskId) {
        await tasksApi.updateTask(this._listId, deadline.googleTaskId, deadline);
        return deadline.googleTaskId;
      } else {
        const taskId = await tasksApi.createTask(this._listId, deadline);
        // Persist the link: store googleTaskId in local deadline
        await this._deadliny.update(deadline.id, { googleTaskId: taskId });
        return taskId;
      }
    } catch (err) {
      console.error('[TasksSync] syncDeadline failed:', err.message);
      return null;
    }
  }

  async unsyncDeadline(googleTaskId) {
    if (!await this._ensureConnected() || !googleTaskId) return;
    try {
      await tasksApi.deleteTask(this._listId, googleTaskId);
    } catch (err) {
      // 404 = already deleted on Google side — that's fine
      if (!err.message?.includes('404')) {
        console.error('[TasksSync] unsyncDeadline failed:', err.message);
      }
    }
  }

  // ── Poll: pull changes from Google Tasks → local ────────────────────────────

  async pollNow() {
    if (!await this._ensureConnected()) return;
    try {
      const [remoteTasks, localDeadlines] = await Promise.all([
        tasksApi.listTasks(this._listId),
        this._deadliny.list(),
      ]);

      // Index local deadlines by googleTaskId
      const byTaskId = new Map(
        localDeadlines.filter(d => d.googleTaskId).map(d => [d.googleTaskId, d])
      );
      // Index local deadlines by local ID (for tasks that reference a local id)
      const byLocalId = new Map(localDeadlines.map(d => [d.id, d]));

      let changed = false;

      for (const task of remoteTasks) {
        const patch = tasksApi.taskToDeadlinePatch(task);

        // Find the matching local deadline
        let local = byTaskId.get(task.id);
        if (!local && patch.localId) local = byLocalId.get(patch.localId);

        if (local) {
          // Update local if remote has newer data (compare title + date as simple heuristic)
          const titleChanged = patch.title !== local.title;
          const dateChanged  = patch.date  !== local.date;
          if (titleChanged || dateChanged) {
            await this._deadliny.update(local.id, {
              title:        patch.title,
              date:         patch.date,
              googleTaskId: task.id,
            });
            changed = true;
          }
          // Ensure googleTaskId is saved if it was missing
          if (!local.googleTaskId) {
            await this._deadliny.update(local.id, { googleTaskId: task.id });
            changed = true;
          }
        } else {
          // New task created directly in Google Calendar/Tasks → create local deadline
          // Only import tasks that have our cowork metadata (to avoid importing unrelated tasks)
          if (patch.localId) {
            // The local deadline was deleted but the task still exists — skip (don't re-create)
          } else if (task.notes?.includes('[cowork:') && !patch.localId) {
            // Has our metadata but no local ID → truly new, import it
            await this._deadliny.add({
              title:        patch.title,
              date:         patch.date || new Date().toISOString().slice(0, 10),
              area:         patch.area,
              priority:     patch.priority,
              notes:        patch.notes,
              googleTaskId: task.id,
            });
            changed = true;
          }
        }
      }

      if (changed) this.emit('changed');
    } catch (err) {
      console.error('[TasksSync] pollNow failed:', err.message);
    }
  }
}
