/**
 * markdown-store.js
 * Phase 3 — In-memory store over markdown vault files.
 *
 * Loads all .md files at startup into a Map<filePath, ParsedFile>,
 * watches for external changes via chokidar, and maintains a SQLite FTS5
 * index for full-text task search.
 *
 * Pure ESM. File I/O is async; SQLite (better-sqlite3) is synchronous.
 */

import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import chokidar from 'chokidar';
import Database from 'better-sqlite3';

// Czech locale constants for daily note headings
const _DAYS_CS = ['Neděle', 'Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota'];
const _MONTHS_CS = ['ledna', 'února', 'března', 'dubna', 'května', 'června',
  'července', 'srpna', 'září', 'října', 'listopadu', 'prosince'];

function _formatCzechHeading(dateIso) {
  const d = new Date(dateIso + 'T00:00:00');
  return `${_DAYS_CS[d.getDay()]} ${d.getDate()}. ${_MONTHS_CS[d.getMonth()]} ${d.getFullYear()}`;
}

import { parseFile } from './parser.js';
import {
  updateTaskStatus,
  updateTaskField,
  addTask as writerAddTask,
  removeTask as writerRemoveTask,
} from './writer.js';

// ---------------------------------------------------------------------------
// MarkdownStore
// ---------------------------------------------------------------------------

export class MarkdownStore extends EventEmitter {
  /**
   * @param {string} vaultDir      Absolute path to ~/Cowork OS/
   * @param {{ sqliteDbPath: string }} opts
   */
  constructor(vaultDir, { sqliteDbPath } = {}) {
    super();
    this._vaultDir = vaultDir;
    this._sqliteDbPath = sqliteDbPath ?? path.join(vaultDir, '.cowork-os', 'index.sqlite');

    /** @type {Map<string, import('./parser.js').ParsedFile>} */
    this._files = new Map();

    /** @type {Set<string>} Paths currently being written by us — suppress watcher */
    this._writingPaths = new Set();

    /** @type {Map<string, ReturnType<typeof setTimeout>>} Per-path write-suppression timers */
    this._writingTimers = new Map();

    /** @type {Map<string, ReturnType<typeof setTimeout>>} Per-path debounce timers */
    this._debounceTimers = new Map();

    /** @type {Map<string, Promise<void>>} Per-path write queues — serialize concurrent writes */
    this._writeQueues = new Map();

    /** @type {import('chokidar').FSWatcher | null} */
    this._watcher = null;

    /** @type {import('better-sqlite3').Database | null} */
    this._db = null;
  }

  get vaultDir() { return this._vaultDir; }

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  /**
   * Load all .md files, build in-memory map, build SQLite index, start watcher.
   */
  async load() {
    // Ensure the directory exists before opening SQLite
    await fs.mkdir(path.dirname(this._sqliteDbPath), { recursive: true });

    // Open SQLite
    this._db = new Database(this._sqliteDbPath);
    this._initDb();

    // Find all .md files recursively
    const mdPaths = await this._findMarkdownFiles(this._vaultDir);

    // Parse all files in parallel
    await Promise.all(mdPaths.map(p => this._loadFile(p)));

    // Start file watcher
    this._startWatcher();
  }

  /**
   * Stop file watcher and close SQLite.
   */
  async close() {
    if (this._watcher) {
      await this._watcher.close();
      this._watcher = null;
    }
    // Clear any pending debounce timers
    for (const timer of this._debounceTimers.values()) {
      clearTimeout(timer);
    }
    this._debounceTimers.clear();

    // Clear any pending write-suppression timers
    for (const timer of this._writingTimers.values()) clearTimeout(timer);
    this._writingTimers.clear();

    if (this._db) {
      this._db.close();
      this._db = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Query API
  // ---------------------------------------------------------------------------

  /** Returns all Task objects from all loaded files. */
  getAllTasks() {
    const tasks = [];
    for (const parsed of this._files.values()) {
      tasks.push(...parsed.tasks);
    }
    return tasks;
  }

  /**
   * Returns Task[] filtered by area.
   * @param {string|null} area
   */
  getTasksByArea(area) {
    return this.getAllTasks().filter(t => t.area === area);
  }

  /** Returns Task[] that have a deadline field set (non-null). */
  getDeadlines() {
    return this.getAllTasks().filter(t => t.deadline !== null);
  }

  /**
   * Returns ParsedFile for daily/<date>.md, or null if not loaded.
   * @param {string} date  YYYY-MM-DD
   */
  getDailyNote(date) {
    const rel = path.join('daily', `${date}.md`);
    const abs = path.join(this._vaultDir, rel);
    return this._files.get(abs) ?? null;
  }

  /**
   * Creates a daily note file for the given date if it doesn't exist yet.
   * Returns the absolute path to the file.
   * @param {string} dateIso  YYYY-MM-DD
   * @returns {Promise<string>} absolute path
   */
  async createDailyNote(dateIso) {
    const rel = path.join('daily', `${dateIso}.md`);
    const abs = path.join(this._vaultDir, rel);

    // Already loaded in memory — file exists, nothing to do
    if (this._files.has(abs)) return abs;

    const heading = _formatCzechHeading(dateIso);
    const text = `---\ndate: ${dateIso}\ntype: daily\n---\n\n# ${heading}\n\n## Tasks\n\n`;

    await fs.mkdir(path.dirname(abs), { recursive: true });
    await this._writeFile(abs, text);
    return abs;
  }

  /**
   * Returns ParsedFile for projects/<area>.md, or null if not loaded.
   * @param {string} area
   */
  getProjectNote(area) {
    const rel = path.join('projects', `${area}.md`);
    const abs = path.join(this._vaultDir, rel);
    return this._files.get(abs) ?? null;
  }

  /**
   * Full-text search via SQLite FTS5. Returns matching Task[].
   * Empty/falsy query returns all tasks.
   * @param {string} query
   * @returns {Task[]}
   */
  searchTasks(query) {
    if (!query || !query.trim()) {
      return this.getAllTasks();
    }

    try {
      // FTS5 MATCH — escape special chars to avoid parse errors
      const sanitized = query.trim().replace(/['"*^()[\]{}\-+~:]/g, ' ').trim();
      if (!sanitized) return this.getAllTasks();

      const rows = this._db
        .prepare(`SELECT id FROM tasks_fts WHERE tasks_fts MATCH ? ORDER BY rank`)
        .all(sanitized);

      const matchingIds = new Set(rows.map(r => r.id));
      return this.getAllTasks().filter(t => matchingIds.has(t.id));
    } catch {
      // FTS query parse error — fall back to simple substring match
      const lower = query.toLowerCase();
      return this.getAllTasks().filter(t =>
        t.title.toLowerCase().includes(lower) ||
        (t.area ?? '').toLowerCase().includes(lower)
      );
    }
  }

  /**
   * Returns all Note objects from files where frontmatter.type === 'note'.
   * Sorted newest-first by `created`.
   */
  getAllNotes() {
    const notes = [];
    for (const [, parsed] of this._files.entries()) {
      if (parsed.frontmatter.type !== 'note') continue;
      const fm = parsed.frontmatter;
      notes.push({
        id:      fm.id      ?? null,
        title:   fm.title   ?? '',
        area:    fm.area    ?? null,
        status:  fm.status  ?? 'active',
        tags:    fm.tags    ?? [],
        created: fm.created ?? null,
        updated: fm.updated ?? null,
        pinned:  fm.pinned  ?? false,
        body:    (parsed.body ?? '').replace(/^\n/, ''),
      });
    }
    return notes.sort((a, b) =>
      String(b.created || '').localeCompare(String(a.created || ''))
    );
  }

  // ---------------------------------------------------------------------------
  // Mutation API
  // ---------------------------------------------------------------------------

  /**
   * Update one or more fields on a task. Finds the task's file, applies writer
   * functions, writes back to disk, updates in-memory map.
   *
   * @param {string} taskId
   * @param {{ status?, title?, deadline?, area?, priority?, gcalEventId?, notes? }} changes
   */
  async updateTask(taskId, changes) {
    const { filePath, task } = this._findTask(taskId);
    if (!filePath || !task) return; // unknown id — no-op

    return this._enqueueWrite(filePath, async () => {
      let text = await fs.readFile(filePath, 'utf8');

      // Apply changes in a stable order
      if (changes.status !== undefined) {
        text = updateTaskStatus(text, taskId, changes.status);
      }
      const fieldOrder = ['title', 'deadline', 'area', 'priority', 'gcalEventId', 'notes'];
      for (const field of fieldOrder) {
        if (changes[field] !== undefined) {
          text = updateTaskField(text, taskId, field, changes[field]);
        }
      }

      await this._writeFile(filePath, text);
    });
  }

  /**
   * Create a new task in the vault and return its ID and file path.
   *
   * @param {{ title:string, area?:string|null, deadline?:string|null, status?:string,
   *           notes?:string|null, priority?:string, gcalEventId?:string|null,
   *           type?:'reminder'|'deadline' }} options
   * @returns {Promise<{ id:string, filePath:string }>}
   */
  async createTask({
    title,
    area = null,
    deadline = null,
    status = 'todo',
    notes = null,
    priority = 'normal',
    gcalEventId = null,
    type = 'reminder',
  }) {
    title    = this._singleLine(title) || 'Untitled';
    if (area)        area        = this._singleLine(area);
    if (gcalEventId) gcalEventId = this._singleLine(gcalEventId);
    if (notes)       notes       = this._singleLine(notes);

    // Generate a unique ID
    const prefix = type === 'deadline' ? 'ddl' : 'rem';
    const id = `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

    // Build task line
    const statusChar = status === 'done' ? 'x' : status === 'doing' ? '/' : ' ';
    let line = `- [${statusChar}] ${title}`;
    if (deadline) line += ` >${deadline}`;
    if (area) line += ` #${area}`;
    if (priority === 'urgent') line += ` ⚡urgent`;
    else if (priority === 'high') line += ` 🔥high`;
    const idPart = gcalEventId ? `id:${id} gcal:${gcalEventId}` : `id:${id}`;
    line += ` <!-- ${idPart} -->`;
    if (notes && notes.trim()) line += `\n  - 📝 ${notes.trim()}`;

    // Determine target file and section
    let filePath;
    let section;
    if (type === 'deadline' && area) {
      filePath = path.join(this._vaultDir, 'projects', `${area}.md`);
      section = 'Open tasks';
      if (!this._files.has(filePath)) {
        await this._ensureProjectFile(filePath, area);
      }
    } else {
      filePath = path.join(this._vaultDir, 'inbox.md');
      section = 'Tasks';
      if (!this._files.has(filePath)) {
        await this._ensureInboxFile(filePath);
      }
    }

    await this.addTask(filePath, section, line);
    return { id, filePath };
  }

  /** @private
   * Write a file only if it does not already exist on disk.
   * Handles watcher suppression and in-memory update.
   */
  async _ensureFileWithContent(filePath, text) {
    this._writingPaths.add(filePath);
    try {
      await fs.writeFile(filePath, text, { encoding: 'utf8', flag: 'wx' }); // exclusive create
      // Written successfully — update in-memory map and SQLite index
      const parsed = parseFile(text);
      this._files.set(filePath, parsed);
      this._indexFile(filePath, parsed);
      // Set watcher-suppression timer
      if (this._writingTimers.has(filePath)) clearTimeout(this._writingTimers.get(filePath));
      this._writingTimers.set(filePath, setTimeout(() => {
        this._writingPaths.delete(filePath);
        this._writingTimers.delete(filePath);
      }, 500));
    } catch (err) {
      // If we failed to write, clear the suppression flag immediately
      this._writingPaths.delete(filePath);
      if (err.code === 'EEXIST') {
        // File exists on disk but wasn't in memory — load it now
        await this._loadFile(filePath);
        return;
      }
      throw err;
    }
  }

  /** @private */
  async _ensureProjectFile(filePath, area) {
    return this._enqueueWrite(filePath, async () => {
      if (this._files.has(filePath)) return; // already loaded by an earlier queue entry
      const text = `---\ntype: project\narea: ${area}\n---\n\n# ${area}\n\n## Open tasks\n\n`;
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await this._ensureFileWithContent(filePath, text);
      this.emit('project-created', area);
    });
  }

  /** @private */
  async _ensureInboxFile(filePath) {
    return this._enqueueWrite(filePath, async () => {
      if (this._files.has(filePath)) return; // already loaded by an earlier queue entry
      const text = `---\ntype: inbox\n---\n\n# Inbox\n\n## Tasks\n\n`;
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await this._ensureFileWithContent(filePath, text);
    });
  }

  /**
   * Add a new task line to a specific file+section.
   *
   * @param {string} filePath   Absolute path
   * @param {string} section    Section heading text (e.g. "Open tasks")
   * @param {string} taskLine   Full task line to insert
   */
  async addTask(filePath, section, taskLine) {
    return this._enqueueWrite(filePath, async () => {
      let text;
      try {
        text = await fs.readFile(filePath, 'utf8');
      } catch {
        text = '';
      }
      const updated = writerAddTask(text, section, taskLine);
      await this._writeFile(filePath, updated);
    });
  }

  /**
   * Remove a task by ID.
   * @param {string} taskId
   */
  async removeTask(taskId) {
    const { filePath } = this._findTask(taskId);
    if (!filePath) return;

    return this._enqueueWrite(filePath, async () => {
      const text = await fs.readFile(filePath, 'utf8');
      const updated = writerRemoveTask(text, taskId);
      await this._writeFile(filePath, updated);
    });
  }

  /**
   * Create a new note file in <vault>/notes/<id>.md.
   * @param {{ body?:string, area?:string|null, title?:string|null }} options
   * @returns {Promise<{ id, title, area, tags, created, updated, body }>}
   */
  async createNote({ body = '', area = null, title = null } = {}) {
    const id = `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const now = new Date().toISOString();
    const effectiveTitle = title || (body.split('\n')[0].trim()) || '(bez názvu)';
    const tags = this._extractNoteTags(body);
    const meta = { id, area, title: effectiveTitle, status: 'active', tags, created: now, updated: now };
    const filePath = this._noteFilePath(id);
    const text = this._buildNoteFile(meta, body);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await this._writeFile(filePath, text);
    return { ...meta, body };
  }

  /**
   * Update a note's body and/or area.
   * @param {string} id
   * @param {{ body?:string, area?:string|null, title?:string|null }} changes
   */
  async updateNote(id, changes) {
    const filePath = this._noteFilePath(id);
    if (!this._files.has(filePath)) return; // quick pre-check outside queue

    return this._enqueueWrite(filePath, async () => {
      const existing = this._files.get(filePath); // re-read inside queue for correctness
      if (!existing) return;
      const fm       = existing.frontmatter;
      const nextBody  = changes.body  !== undefined ? changes.body  : (existing.body ?? '');
      const nextArea  = changes.area  !== undefined ? changes.area  : (fm.area  ?? null);
      const nextTitle = changes.title !== undefined ? changes.title
        : (fm.title || (nextBody.split('\n')[0].trim()) || '(bez názvu)');
      const nextStatus = changes.status !== undefined ? changes.status : (fm.status ?? 'active');
      const meta = {
        id,
        area:    nextArea,
        title:   nextTitle,
        status:  nextStatus,
        tags:    this._extractNoteTags(nextBody),
        created: fm.created ?? new Date().toISOString(),
        updated: new Date().toISOString(),
        pinned:  changes.pinned !== undefined ? changes.pinned : (fm.pinned ?? false),
      };
      const text = this._buildNoteFile(meta, nextBody);
      await this._writeFile(filePath, text);
    });
  }

  /**
   * Delete a note file permanently.
   * @param {string} id
   */
  async removeNote(id) {
    const filePath = this._noteFilePath(id);
    return this._enqueueWrite(filePath, async () => {
      this._files.delete(filePath);
      this._removeFromIndex(filePath);
      try {
        await fs.unlink(filePath);
      } catch (err) {
        if (err.code !== 'ENOENT') throw err;
      }
      this.emit('changed', filePath);
    });
  }

  // ---------------------------------------------------------------------------
  // Internal — file management
  // ---------------------------------------------------------------------------

  /**
   * Parse one file, update in-memory map and SQLite index.
   * @param {string} absPath
   */
  async _loadFile(absPath) {
    try {
      const text = await fs.readFile(absPath, 'utf8');
      const parsed = parseFile(text);
      this._files.set(absPath, parsed);
      this._indexFile(absPath, parsed);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
      // File disappeared between glob and read — ignore
    }
  }

  /**
   * Serialize concurrent writes to the same file path.
   * @param {string} filePath
   * @param {() => Promise<void>} fn
   */
  _enqueueWrite(filePath, fn) {
    const prev = this._writeQueues.get(filePath) ?? Promise.resolve();
    const next = prev.then(fn);
    // Don't let errors block the queue, but do propagate them to the caller
    this._writeQueues.set(filePath, next.catch(() => {}));
    return next;
  }

  /**
   * Write text to file, suppress the watcher for this path, then update
   * in-memory map and SQLite.
   * @param {string} absPath
   * @param {string} text
   */
  async _writeFile(absPath, text) {
    // Mark as writing — watcher will skip this path for 500ms
    this._writingPaths.add(absPath);
    try {
      await fs.writeFile(absPath, text, 'utf8');
    } finally {
      if (this._writingTimers.has(absPath)) clearTimeout(this._writingTimers.get(absPath));
      this._writingTimers.set(absPath, setTimeout(() => {
        this._writingPaths.delete(absPath);
        this._writingTimers.delete(absPath);
      }, 500));
    }

    // Update in-memory store and SQLite synchronously after write
    const parsed = parseFile(text);
    this._files.set(absPath, parsed);
    this._indexFile(absPath, parsed);
  }

  // ---------------------------------------------------------------------------
  // Internal — file watcher
  // ---------------------------------------------------------------------------

  _startWatcher() {
    // Watch the vault directory directly (not a glob) so chokidar's FSEvents
    // fires reliably on all platforms, including macOS temp directories.
    // We filter to .md files in the event handlers below.
    this._watcher = chokidar.watch(this._vaultDir, {
      ignoreInitial: true,
      awaitWriteFinish: { stabilityThreshold: 200, pollInterval: 50 },
    });

    this._watcher.on('change', filePath => {
      if (filePath.endsWith('.md')) this._scheduleExternalChange(filePath);
    });
    this._watcher.on('add', filePath => {
      if (filePath.endsWith('.md')) this._scheduleExternalChange(filePath);
    });
    this._watcher.on('unlink', filePath => {
      if (!filePath.endsWith('.md')) return;
      const parsed = this._files.get(filePath);
      if (parsed && parsed.frontmatter?.type === 'project' && parsed.frontmatter?.area) {
        this.emit('project-deleted', parsed.frontmatter.area);
      }
      this._files.delete(filePath);
      this._removeFromIndex(filePath);
      this.emit('changed', filePath);
    });
    this._watcher.on('error', err => {
      // Propagate to caller — if no 'error' listener, EventEmitter throws and crashes
      this.emit('error', err);
    });
  }

  /**
   * Debounced wrapper around _onExternalChange (200ms per file path).
   * @param {string} filePath
   */
  _scheduleExternalChange(filePath) {
    if (this._writingPaths.has(filePath)) return; // our own write — skip

    if (this._debounceTimers.has(filePath)) {
      clearTimeout(this._debounceTimers.get(filePath));
    }
    const timer = setTimeout(() => {
      this._debounceTimers.delete(filePath);
      this._onExternalChange(filePath);
    }, 200);
    this._debounceTimers.set(filePath, timer);
  }

  /**
   * Called when an external change is detected on a file.
   * @param {string} filePath
   */
  async _onExternalChange(filePath) {
    if (this._writingPaths.has(filePath)) return;
    const oldParsed = this._files.get(filePath);
    const wasProject = oldParsed?.frontmatter?.type === 'project';
    
    await this._loadFile(filePath);
    
    const newParsed = this._files.get(filePath);
    const isProject = newParsed?.frontmatter?.type === 'project' && newParsed?.frontmatter?.area;
    
    if (!wasProject && isProject) {
      this.emit('project-created', newParsed.frontmatter.area);
    }
    
    this.emit('changed', filePath);
  }

  // ---------------------------------------------------------------------------
  // Internal — SQLite
  // ---------------------------------------------------------------------------

  _initDb() {
    this._db.exec(`
      CREATE TABLE IF NOT EXISTS tasks (
        id      TEXT PRIMARY KEY,
        file    TEXT,
        text    TEXT,
        status  TEXT,
        deadline TEXT,
        area    TEXT
      );

      CREATE VIRTUAL TABLE IF NOT EXISTS tasks_fts USING fts5(
        id       UNINDEXED,
        file     UNINDEXED,
        text,
        status   UNINDEXED,
        deadline UNINDEXED,
        area     UNINDEXED,
        content='tasks',
        content_rowid='rowid'
      );
    `);
  }

  /**
   * Re-index all tasks from a parsed file into SQLite.
   * @param {string} filePath
   * @param {import('./parser.js').ParsedFile} parsed
   */
  _indexFile(filePath, parsed) {
    const deleteStmt = this._db.prepare(`DELETE FROM tasks WHERE file = ?`);
    const insertStmt = this._db.prepare(`
      INSERT OR REPLACE INTO tasks (id, file, text, status, deadline, area)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const ftsDeleteStmt = this._db.prepare(`
      DELETE FROM tasks_fts WHERE id = ?
    `);
    const ftsInsertStmt = this._db.prepare(`
      INSERT INTO tasks_fts (id, file, text, status, deadline, area)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const doIndex = this._db.transaction(() => {
      // First remove existing FTS entries for tasks in this file
      const existing = this._db.prepare(`SELECT id FROM tasks WHERE file = ?`).all(filePath);
      for (const row of existing) {
        ftsDeleteStmt.run(row.id);
      }
      deleteStmt.run(filePath);

      // Insert new tasks
      for (const task of parsed.tasks) {
        insertStmt.run(
          task.id,
          filePath,
          task.title,
          task.status,
          task.deadline ?? null,
          task.area ?? null
        );
        ftsInsertStmt.run(
          task.id,
          filePath,
          task.title,
          task.status,
          task.deadline ?? null,
          task.area ?? null
        );
      }
    });

    doIndex();
  }

  /**
   * Remove all tasks from a deleted file from the SQLite index.
   * @param {string} filePath
   */
  _removeFromIndex(filePath) {
    const existing = this._db.prepare(`SELECT id FROM tasks WHERE file = ?`).all(filePath);
    const ftsDelete = this._db.prepare(`DELETE FROM tasks_fts WHERE id = ?`);
    const taskDelete = this._db.prepare(`DELETE FROM tasks WHERE file = ?`);

    const doRemove = this._db.transaction(() => {
      for (const row of existing) {
        ftsDelete.run(row.id);
      }
      taskDelete.run(filePath);
    });
    doRemove();
  }

  // ---------------------------------------------------------------------------
  // Internal — helpers
  // ---------------------------------------------------------------------------

  /**
   * Find which file contains a task with the given ID.
   * @param {string} taskId
   * @returns {{ filePath: string|null, task: object|null }}
   */
  _findTask(taskId) {
    for (const [filePath, parsed] of this._files.entries()) {
      const task = parsed.tasks.find(t => t.id === taskId);
      if (task) return { filePath, task };
    }
    return { filePath: null, task: null };
  }

  /**
   * Recursively find all .md files under a directory.
   * Uses fs.readdir with recursive option (Node 18.17+).
   * @param {string} dir
   * @returns {Promise<string[]>}
   */
  async _findMarkdownFiles(dir) {
    const results = [];
    async function walk(current) {
      let entries;
      try {
        entries = await fs.readdir(current, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const fullPath = path.join(current, entry.name);
        if (entry.isDirectory()) {
          // Skip hidden directories (e.g. .cowork-os, .git)
          if (!entry.name.startsWith('.')) {
            await walk(fullPath);
          }
        } else if (entry.isFile() && entry.name.endsWith('.md')) {
          results.push(fullPath);
        }
      }
    }
    await walk(dir);
    return results;
  }

  /**
   * Returns all Project names (areas) found in files where frontmatter.type === 'project'.
   */
  getAllProjects() {
    const projects = [];
    for (const [id, parsed] of this._files.entries()) {
      if (parsed.frontmatter.type === 'project' && parsed.frontmatter.area) {
        projects.push({ id, area: parsed.frontmatter.area });
      }
    }
    return projects;
  }

  /** @private — strip CR/LF from a value that must stay on one line */
  _singleLine(s) {
    if (s == null) return s;
    return String(s).replace(/[\r\n]/g, ' ').trim();
  }

  /** @private — extract #hashtags from note body */
  _extractNoteTags(body) {
    const matches = [...(body || '').matchAll(/#[\wčďéěíňóřšťúůýž]+/giu)];
    return [...new Set(matches.map(m => m[0]))];
  }

  /** @private — serialise note metadata + body into a file string */
  _buildNoteFile(meta, body) {
    const lines = [
      '---',
      'type: note',
      `id: ${meta.id}`,
      `area: ${JSON.stringify(meta.area ?? null)}`,
      `title: ${JSON.stringify(meta.title || '')}`,
    ];
    const tags = meta.tags ?? [];
    if (tags.length) {
      lines.push('tags:');
      for (const t of tags) lines.push(`  - ${JSON.stringify(t)}`);
    } else {
      lines.push('tags: []');
    }
    lines.push(`created: ${meta.created}`);
    lines.push(`updated: ${meta.updated}`);
    lines.push('---');
    lines.push('');
    return lines.join('\n') + '\n' + (body ?? '');
  }

  /** @private — absolute path to a note file; throws if id format is invalid */
  _noteFilePath(id) {
    if (typeof id !== 'string' || !/^note-[a-z0-9]+-[a-z0-9]+$/i.test(id)) {
      throw new Error(`invalid note id: ${id}`);
    }
    return path.join(this._vaultDir, 'notes', `${id}.md`);
  }
}
