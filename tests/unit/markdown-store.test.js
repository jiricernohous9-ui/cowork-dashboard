/**
 * markdown-store.test.js
 * Phase 3 — TDD tests for MarkdownStore.
 *
 * Uses real filesystem (tmpdir) + in-memory SQLite (:memory:).
 * Does NOT rely on real vault files or chokidar internals.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { MarkdownStore } from '../../src/main/markdown/markdown-store.js';

// ---------------------------------------------------------------------------
// Fixture markdown content
// ---------------------------------------------------------------------------

const RWTH_MD = `---
type: project
area: RWTH
---

# RWTH

## Open tasks

- [ ] Odevzdat diplomku >2026-09-15 #RWTH ⚡urgent <!-- id:task-rwth-001 -->

- [/] Zkouška Statika II >2026-07-10 #RWTH 🔥high <!-- id:task-rwth-002 -->

- [x] Hotová věc #RWTH <!-- id:task-rwth-003 -->
`;

const INBOX_MD = `---
type: inbox
---

# Inbox

## Tasks

- [ ] Podat daňové přiznání >2026-07-01 ⚡urgent <!-- id:task-inbox-001 -->

- [ ] Zaregistrovat se na letní školu <!-- id:task-inbox-002 -->
  - 📝 Deadline přihlášky je konec června

- [ ] Zavolat účetní #Invest <!-- id:task-inbox-003 -->

## Notes
`;

const DAILY_MD = `---
type: daily
date: 2026-05-22
---

# 2026-05-22

## Tasks

- [ ] Ranní rutina <!-- id:task-daily-001 -->
`;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Create a temp vault directory with fixture files, return { tmpDir }.
 */
async function createTmpVault() {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cowork-test-'));
  await fs.mkdir(path.join(tmpDir, 'projects'), { recursive: true });
  await fs.mkdir(path.join(tmpDir, 'daily'), { recursive: true });
  await fs.mkdir(path.join(tmpDir, '.cowork-os'), { recursive: true });

  await fs.writeFile(path.join(tmpDir, 'projects', 'RWTH.md'), RWTH_MD, 'utf8');
  await fs.writeFile(path.join(tmpDir, 'inbox.md'), INBOX_MD, 'utf8');
  await fs.writeFile(path.join(tmpDir, 'daily', '2026-05-22.md'), DAILY_MD, 'utf8');

  return tmpDir;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('MarkdownStore — load', () => {
  let tmpDir;
  let store;

  beforeEach(async () => {
    tmpDir = await createTmpVault();
    store = new MarkdownStore(tmpDir, { sqliteDbPath: ':memory:' });
    await store.load();
  });

  afterEach(async () => {
    await store.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('getAllTasks() returns tasks from all files', () => {
    const tasks = store.getAllTasks();
    const ids = tasks.map(t => t.id);
    expect(ids).toContain('task-rwth-001');
    expect(ids).toContain('task-inbox-001');
    expect(ids).toContain('task-daily-001');
    // Total: 3 RWTH + 3 inbox + 1 daily = 7
    expect(tasks.length).toBe(7);
  });

  it('getDeadlines() returns only tasks with deadline set', () => {
    const deadlines = store.getDeadlines();
    // task-rwth-001: >2026-09-15, task-rwth-002: >2026-07-10, task-inbox-001: >2026-07-01
    const ids = deadlines.map(t => t.id);
    expect(ids).toContain('task-rwth-001');
    expect(ids).toContain('task-rwth-002');
    expect(ids).toContain('task-inbox-001');
    // task-rwth-003, task-inbox-002, task-inbox-003, task-daily-001 have no deadline
    expect(deadlines.every(t => t.deadline !== null)).toBe(true);
  });

  it('getTasksByArea("RWTH") returns only RWTH tasks', () => {
    const tasks = store.getTasksByArea('RWTH');
    expect(tasks.length).toBe(3);
    expect(tasks.every(t => t.area === 'RWTH')).toBe(true);
  });

  it('getTasksByArea(null) returns tasks with no area', () => {
    const tasks = store.getTasksByArea(null);
    // task-inbox-001 (no area), task-inbox-002 (no area), task-daily-001 (no area)
    const ids = tasks.map(t => t.id);
    expect(ids).toContain('task-inbox-001');
    expect(ids).toContain('task-inbox-002');
    expect(ids).toContain('task-daily-001');
    expect(tasks.every(t => t.area === null)).toBe(true);
  });

  it('getDailyNote("2026-05-22") returns ParsedFile for that date', () => {
    const note = store.getDailyNote('2026-05-22');
    expect(note).not.toBeNull();
    expect(note.frontmatter.type).toBe('daily');
    expect(note.tasks.length).toBeGreaterThan(0);
  });

  it('getDailyNote("2099-01-01") returns null if not exists', () => {
    const note = store.getDailyNote('2099-01-01');
    expect(note).toBeNull();
  });

  it('getProjectNote("RWTH") returns ParsedFile for projects/RWTH.md', () => {
    const note = store.getProjectNote('RWTH');
    expect(note).not.toBeNull();
    expect(note.frontmatter.area).toBe('RWTH');
  });

  it('getProjectNote("NonExistent") returns null', () => {
    const note = store.getProjectNote('NonExistent');
    expect(note).toBeNull();
  });
});

// ---------------------------------------------------------------------------

describe('MarkdownStore — mutations', () => {
  let tmpDir;
  let store;

  beforeEach(async () => {
    tmpDir = await createTmpVault();
    store = new MarkdownStore(tmpDir, { sqliteDbPath: ':memory:' });
    await store.load();
  });

  afterEach(async () => {
    await store.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('updateTask: status change writes correct checkbox to file', async () => {
    await store.updateTask('task-rwth-001', { status: 'done' });
    const text = await fs.readFile(path.join(tmpDir, 'projects', 'RWTH.md'), 'utf8');
    expect(text).toMatch(/- \[x\].*task-rwth-001/);
    // In-memory should also be updated
    const tasks = store.getAllTasks();
    const task = tasks.find(t => t.id === 'task-rwth-001');
    expect(task.status).toBe('done');
  });

  it('updateTask: title change preserves other markers', async () => {
    await store.updateTask('task-rwth-001', { title: 'Nový název práce' });
    const text = await fs.readFile(path.join(tmpDir, 'projects', 'RWTH.md'), 'utf8');
    // Title changed
    expect(text).toContain('Nový název práce');
    // Deadline preserved
    expect(text).toContain('>2026-09-15');
    // Area preserved
    expect(text).toContain('#RWTH');
    // Priority preserved
    expect(text).toContain('⚡urgent');
    // ID preserved
    expect(text).toContain('id:task-rwth-001');
  });

  it('updateTask: unknown id does not throw, file unchanged', async () => {
    const textBefore = await fs.readFile(path.join(tmpDir, 'projects', 'RWTH.md'), 'utf8');
    await expect(store.updateTask('nonexistent-id', { status: 'done' })).resolves.not.toThrow();
    const textAfter = await fs.readFile(path.join(tmpDir, 'projects', 'RWTH.md'), 'utf8');
    expect(textAfter).toBe(textBefore);
  });

  it('removeTask: task line removed from file', async () => {
    await store.removeTask('task-rwth-003');
    const text = await fs.readFile(path.join(tmpDir, 'projects', 'RWTH.md'), 'utf8');
    expect(text).not.toContain('task-rwth-003');
    // Other tasks still present
    expect(text).toContain('task-rwth-001');
    // In-memory updated
    const tasks = store.getAllTasks();
    expect(tasks.find(t => t.id === 'task-rwth-003')).toBeUndefined();
  });

  it('addTask: task line appears in correct section', async () => {
    const newTaskLine = '- [ ] Nový task <!-- id:task-rwth-new -->';
    await store.addTask(path.join(tmpDir, 'projects', 'RWTH.md'), 'Open tasks', newTaskLine);
    const text = await fs.readFile(path.join(tmpDir, 'projects', 'RWTH.md'), 'utf8');
    expect(text).toContain('Nový task');
    expect(text).toContain('task-rwth-new');
    // Should appear in Open tasks section
    const openTasksIdx = text.indexOf('## Open tasks');
    const newTaskIdx = text.indexOf('task-rwth-new');
    expect(newTaskIdx).toBeGreaterThan(openTasksIdx);
  });
});

// ---------------------------------------------------------------------------

describe('MarkdownStore — search', () => {
  let tmpDir;
  let store;

  beforeEach(async () => {
    tmpDir = await createTmpVault();
    store = new MarkdownStore(tmpDir, { sqliteDbPath: ':memory:' });
    await store.load();
  });

  afterEach(async () => {
    await store.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('searchTasks("diplomku") returns tasks containing "diplomku"', () => {
    const results = store.searchTasks('diplomku');
    expect(results.length).toBeGreaterThan(0);
    expect(results.some(t => t.id === 'task-rwth-001')).toBe(true);
  });

  it('searchTasks("") or empty query returns all tasks', () => {
    const results = store.searchTasks('');
    expect(results.length).toBe(store.getAllTasks().length);
  });

  it('searchTasks("nonexistent_xyz_abc") returns empty array', () => {
    const results = store.searchTasks('nonexistent_xyz_abc');
    expect(results).toEqual([]);
  });
});

// ---------------------------------------------------------------------------

describe('MarkdownStore — file watcher', () => {
  let tmpDir;
  let store;

  beforeEach(async () => {
    tmpDir = await createTmpVault();
    store = new MarkdownStore(tmpDir, { sqliteDbPath: ':memory:' });
    await store.load();
    // Give chokidar time to establish its watch after load()
    await new Promise(r => setTimeout(r, 300));
  }, 10000);

  afterEach(async () => {
    await store.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('external file change triggers "changed" event', async () => {
    const changedFiles = [];
    store.on('changed', filePath => changedFiles.push(filePath));

    // Write external change to file
    const rwthPath = path.join(tmpDir, 'projects', 'RWTH.md');
    const newContent = RWTH_MD + '\n- [ ] Externally added task <!-- id:task-ext-001 -->\n';
    await fs.writeFile(rwthPath, newContent, 'utf8');

    // Wait for chokidar to detect the change (up to 5 seconds)
    await new Promise((resolve) => {
      const interval = setInterval(() => {
        if (changedFiles.length > 0) {
          clearInterval(interval);
          resolve();
        }
      }, 100);
      setTimeout(() => { clearInterval(interval); resolve(); }, 5000);
    });

    expect(changedFiles.length).toBeGreaterThan(0);
  }, 10000);

  it('after "changed", getAllTasks() reflects updated file content', async () => {
    const rwthPath = path.join(tmpDir, 'projects', 'RWTH.md');
    const newContent = RWTH_MD + '\n- [ ] Externally added task <!-- id:task-ext-002 -->\n';

    // Wait for changed event to fire and in-memory update to complete
    await new Promise((resolve) => {
      store.once('changed', async () => {
        // Small buffer for async _loadFile to complete
        await new Promise(r => setTimeout(r, 50));
        resolve();
      });
      fs.writeFile(rwthPath, newContent, 'utf8');
      // Fallback: resolve after 5s regardless
      setTimeout(resolve, 5000);
    });

    const tasks = store.getAllTasks();
    // Should now contain the externally added task
    expect(tasks.some(t => t.id === 'task-ext-002')).toBe(true);
  }, 10000);
});

// ---------------------------------------------------------------------------

describe('MarkdownStore — createTask', () => {
  let tmpDir;
  let store;

  beforeEach(async () => {
    tmpDir = await createTmpVault();
    store = new MarkdownStore(tmpDir, { sqliteDbPath: ':memory:' });
    await store.load();
  });

  afterEach(async () => {
    await store.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('reminder creates in inbox.md under Tasks section', async () => {
    const { id, filePath } = await store.createTask({ title: 'Test reminder', type: 'reminder' });
    expect(filePath).toBe(path.join(tmpDir, 'inbox.md'));
    const text = await fs.readFile(filePath, 'utf8');
    expect(text).toContain('Test reminder');
    expect(text).toContain(`id:${id}`);
    // Should appear after the Tasks heading
    const tasksIdx = text.indexOf('## Tasks');
    const taskIdx = text.indexOf(`id:${id}`);
    expect(taskIdx).toBeGreaterThan(tasksIdx);
  });

  it('deadline with area creates in projects/<area>.md under Open tasks', async () => {
    const { id, filePath } = await store.createTask({
      title: 'Area deadline',
      type: 'deadline',
      area: 'RWTH',
      deadline: '2026-12-31',
    });
    expect(filePath).toBe(path.join(tmpDir, 'projects', 'RWTH.md'));
    const text = await fs.readFile(filePath, 'utf8');
    expect(text).toContain('Area deadline');
    expect(text).toContain(`id:${id}`);
    const openTasksIdx = text.indexOf('## Open tasks');
    const taskIdx = text.indexOf(`id:${id}`);
    expect(taskIdx).toBeGreaterThan(openTasksIdx);
  });

  it('deadline without area creates in inbox.md', async () => {
    const { id, filePath } = await store.createTask({
      title: 'No-area deadline',
      type: 'deadline',
      deadline: '2026-11-01',
    });
    expect(filePath).toBe(path.join(tmpDir, 'inbox.md'));
    const text = await fs.readFile(filePath, 'utf8');
    expect(text).toContain('No-area deadline');
    expect(text).toContain(`id:${id}`);
  });

  it('returned id has rem- prefix for reminders', async () => {
    const { id } = await store.createTask({ title: 'Rem prefix test', type: 'reminder' });
    expect(id).toMatch(/^rem-/);
  });

  it('returned id has ddl- prefix for deadlines', async () => {
    const { id } = await store.createTask({ title: 'Ddl prefix test', type: 'deadline' });
    expect(id).toMatch(/^ddl-/);
  });

  it('task line contains deadline date when provided', async () => {
    const { id, filePath } = await store.createTask({
      title: 'Task with date',
      type: 'reminder',
      deadline: '2026-09-01',
    });
    const text = await fs.readFile(filePath, 'utf8');
    expect(text).toContain('>2026-09-01');
    expect(text).toContain(`id:${id}`);
  });

  it('task line contains area when provided', async () => {
    const { id, filePath } = await store.createTask({
      title: 'Task with area',
      type: 'reminder',
      area: 'Invest',
    });
    const text = await fs.readFile(filePath, 'utf8');
    expect(text).toContain('#Invest');
    expect(text).toContain(`id:${id}`);
  });

  it('task line contains gcalEventId in comment when provided', async () => {
    const { id, filePath } = await store.createTask({
      title: 'GCal task',
      type: 'deadline',
      gcalEventId: 'gcal-abc-123',
    });
    const text = await fs.readFile(filePath, 'utf8');
    expect(text).toContain('gcal:gcal-abc-123');
    expect(text).toContain(`id:${id}`);
  });

  it('notes sub-bullet is appended when notes provided', async () => {
    const { id, filePath } = await store.createTask({
      title: 'Task with notes',
      type: 'reminder',
      notes: 'Remember to follow up',
    });
    const text = await fs.readFile(filePath, 'utf8');
    expect(text).toContain('Remember to follow up');
    expect(text).toContain(`id:${id}`);
  });

  it('_ensureProjectFile called when project file missing — creates file with proper structure', async () => {
    const { id, filePath } = await store.createTask({
      title: 'New area task',
      type: 'deadline',
      area: 'NewArea',
    });
    expect(filePath).toBe(path.join(tmpDir, 'projects', 'NewArea.md'));
    const text = await fs.readFile(filePath, 'utf8');
    // Should have frontmatter and Open tasks section
    expect(text).toContain('type: project');
    expect(text).toContain('area: NewArea');
    expect(text).toContain('## Open tasks');
    expect(text).toContain(`id:${id}`);
  });

  it('_ensureInboxFile called when inbox.md missing — creates file with proper structure', async () => {
    // Delete inbox.md so the store does not have it
    await fs.rm(path.join(tmpDir, 'inbox.md'), { force: true });
    await store.close();
    // Recreate store without inbox.md
    store = new MarkdownStore(tmpDir, { sqliteDbPath: ':memory:' });
    await store.load();

    const { id, filePath } = await store.createTask({ title: 'Inbox ensure test', type: 'reminder' });
    expect(filePath).toBe(path.join(tmpDir, 'inbox.md'));
    const text = await fs.readFile(filePath, 'utf8');
    expect(text).toContain('type: inbox');
    expect(text).toContain('## Tasks');
    expect(text).toContain(`id:${id}`);
  });

  it('created task is retrievable via getAllTasks() after creation', async () => {
    const { id } = await store.createTask({ title: 'Retrievable task', type: 'reminder' });
    const tasks = store.getAllTasks();
    const found = tasks.find(t => t.id === id);
    expect(found).toBeDefined();
    expect(found.title).toBe('Retrievable task');
  });

  it('_ensureInboxFile does not overwrite existing inbox.md content', async () => {
    // inbox.md already exists with real content from fixture
    const inboxPath = path.join(tmpDir, 'inbox.md');
    const originalContent = await fs.readFile(inboxPath, 'utf8');
    expect(originalContent).toContain('task-inbox-001');

    // createTask triggers the _ensureInboxFile path (file is already in memory,
    // but let's force the EEXIST path by removing from memory map and keeping disk file)
    store._files.delete(inboxPath);

    const { id } = await store.createTask({ title: 'No-overwrite test', type: 'reminder' });
    const text = await fs.readFile(inboxPath, 'utf8');
    // Original content must still be present
    expect(text).toContain('task-inbox-001');
    // New task must also be present
    expect(text).toContain(`id:${id}`);
  });

  it('_ensureProjectFile does not overwrite existing projects/<area>.md content', async () => {
    // projects/RWTH.md already exists with tasks
    const rwthPath = path.join(tmpDir, 'projects', 'RWTH.md');
    const originalContent = await fs.readFile(rwthPath, 'utf8');
    expect(originalContent).toContain('task-rwth-001');

    // Force re-ensure by removing from memory map while keeping the disk file
    store._files.delete(rwthPath);

    const { id } = await store.createTask({
      title: 'No-overwrite project test',
      type: 'deadline',
      area: 'RWTH',
    });
    const text = await fs.readFile(rwthPath, 'utf8');
    // Existing content preserved
    expect(text).toContain('task-rwth-001');
    // New task added
    expect(text).toContain(`id:${id}`);
  });

  it('createTask strips newlines from title', async () => {
    const { id, filePath } = await store.createTask({
      title: 'Bad\ntitle\nnewline',
      type: 'reminder',
    });
    const text = await fs.readFile(filePath, 'utf8');
    // The line containing our task id must not have a raw newline in the title portion
    const taskLineMatch = text.match(/- \[.\] (.+?) <!-- id:/);
    expect(taskLineMatch).not.toBeNull();
    expect(taskLineMatch[1]).not.toContain('\n');
    expect(taskLineMatch[1]).not.toContain('\r');
    expect(text).toContain(`id:${id}`);
  });

  it('createTask strips newlines from notes', async () => {
    const { id, filePath } = await store.createTask({
      title: 'Task with multiline notes',
      type: 'reminder',
      notes: 'line1\nline2',
    });
    const text = await fs.readFile(filePath, 'utf8');
    // Find the notes sub-bullet line
    const notesMatch = text.match(/📝 (.+)/);
    expect(notesMatch).not.toBeNull();
    // The notes value on that line must not contain a raw newline
    expect(notesMatch[1]).not.toContain('\n');
    expect(notesMatch[1]).not.toContain('\r');
    expect(text).toContain(`id:${id}`);
  });
});

// ---------------------------------------------------------------------------

describe('Notes CRUD', () => {
  let tmpDir;
  let store;

  beforeEach(async () => {
    tmpDir = await createTmpVault();
    store = new MarkdownStore(tmpDir, { sqliteDbPath: ':memory:' });
    await store.load();
  });

  afterEach(async () => {
    await store.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('createNote creates file on disk', async () => {
    const result = await store.createNote({ body: 'Hello world', area: 'work' });
    await expect(fs.access(store._noteFilePath(result.id))).resolves.toBeUndefined();
  });

  it('createNote returns correct shape', async () => {
    const result = await store.createNote({ body: 'Hello world', area: 'work' });
    expect(result.id).toMatch(/^note-/);
    expect(result.title).toBe('Hello world');
    expect(result.area).toBe('work');
    expect(result.body).toBe('Hello world');
    expect(Array.isArray(result.tags)).toBe(true);
    expect(result.created).toBeTruthy();
  });

  it('createNote with explicit title uses that title', async () => {
    const result = await store.createNote({ body: 'body text', title: 'Custom title' });
    expect(result.title).toBe('Custom title');
  });

  it('createNote extracts hashtags into tags', async () => {
    const result = await store.createNote({ body: 'See #productivity and #work' });
    expect(result.tags).toContain('#productivity');
    expect(result.tags).toContain('#work');
  });

  it('getAllNotes returns created note', async () => {
    const result = await store.createNote({ body: 'A note' });
    const notes = store.getAllNotes();
    expect(notes.length).toBe(1);
    expect(notes[0].id).toBe(result.id);
  });

  it('getAllNotes does NOT return task files', async () => {
    await store.createTask({ title: 'A task', type: 'reminder' });
    await store.createNote({ body: 'A note' });
    const notes = store.getAllNotes();
    expect(notes.length).toBe(1);
  });

  it('updateNote changes body', async () => {
    const result = await store.createNote({ body: 'Original body' });
    await store.updateNote(result.id, { body: 'Updated body' });
    const notes = store.getAllNotes();
    expect(notes[0].body.trim()).toBe('Updated body');
  });

  it('removeNote deletes file and removes from memory', async () => {
    const result = await store.createNote({ body: 'To be removed' });
    const filePath = store._noteFilePath(result.id);
    await store.removeNote(result.id);
    expect(store.getAllNotes()).toEqual([]);
    await expect(fs.access(filePath)).rejects.toThrow();
  });
});
