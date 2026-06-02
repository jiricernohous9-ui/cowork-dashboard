// src/main/services/tasks.js
import { google } from 'googleapis';
import { getAuthClient } from './calendar.js';

const TASK_LIST_NAME = 'Cowork';
const PRIORITY_EMOJI = { urgent: '🔴', high: '🟡' };

// ── Task list management ───────────────────────────────────────────────────────

export async function isConnected() {
  try {
    const auth = await getAuthClient();
    const api = google.tasks({ version: 'v1', auth });
    await api.tasklists.list({ maxResults: 1 });
    return true;
  } catch {
    return false;
  }
}

export async function getOrCreateTaskList() {
  const auth = await getAuthClient();
  const api = google.tasks({ version: 'v1', auth });
  const { data } = await api.tasklists.list({ maxResults: 100 });
  const existing = (data.items || []).find(l => l.title === TASK_LIST_NAME);
  if (existing) return existing.id;
  const { data: created } = await api.tasklists.insert({
    requestBody: { title: TASK_LIST_NAME },
  });
  return created.id;
}

// ── Conversion helpers ─────────────────────────────────────────────────────────

export function deadlineToTask(deadline) {
  const emoji = PRIORITY_EMOJI[deadline.priority];
  const title = emoji ? `${emoji} ${deadline.title}` : deadline.title;
  const meta  = JSON.stringify({
    id:       deadline.id,
    priority: deadline.priority || 'normal',
    area:     deadline.area || null,
  });
  const notesBody = deadline.notes ? `\n${deadline.notes}` : '';
  return {
    title,
    notes: `[cowork:${meta}]${notesBody}`,
    due:   deadline.date ? `${deadline.date}T00:00:00.000Z` : undefined,
    status: deadline.done ? 'completed' : 'needsAction',
  };
}

export function taskToDeadlinePatch(task) {
  const notesRaw = task.notes || '';
  const m = notesRaw.match(/\[cowork:(\{.*?\})\]/s);
  let meta = {};
  try { if (m) meta = JSON.parse(m[1]); } catch { /* ignore */ }

  // Strip emoji prefix and cowork metadata from title/notes
  const titleClean = (task.title || '').replace(/^[🔴🟡]\s*/, '');
  const notesClean = notesRaw.replace(/\[cowork:\{.*?\}\]\n?/s, '');

  return {
    title:        titleClean,
    date:         task.due ? task.due.slice(0, 10) : null,
    priority:     meta.priority || 'normal',
    area:         meta.area     || null,
    notes:        notesClean,
    googleTaskId: task.id,
    localId:      meta.id || null,   // our local deadline ID
  };
}

// ── CRUD ───────────────────────────────────────────────────────────────────────

export async function listTasks(listId) {
  const auth = await getAuthClient();
  const api = google.tasks({ version: 'v1', auth });
  const { data } = await api.tasks.list({
    tasklist:      listId,
    showCompleted: true,
    showHidden:    false,
    maxResults:    500,
  });
  return data.items || [];
}

export async function createTask(listId, deadline) {
  const auth = await getAuthClient();
  const api = google.tasks({ version: 'v1', auth });
  const { data } = await api.tasks.insert({
    tasklist:    listId,
    requestBody: deadlineToTask(deadline),
  });
  return data.id;
}

export async function updateTask(listId, taskId, deadline) {
  const auth = await getAuthClient();
  const api = google.tasks({ version: 'v1', auth });
  await api.tasks.update({
    tasklist:    listId,
    task:        taskId,
    requestBody: { ...deadlineToTask(deadline), id: taskId },
  });
}

export async function deleteTask(listId, taskId) {
  const auth = await getAuthClient();
  const api = google.tasks({ version: 'v1', auth });
  await api.tasks.delete({ tasklist: listId, task: taskId });
}
