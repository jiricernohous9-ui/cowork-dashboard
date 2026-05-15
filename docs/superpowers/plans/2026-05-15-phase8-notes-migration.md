# Phase 8 — Notes Migration to MarkdownStore

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Route all notes read/write through MarkdownStore when `storeEnabled`, storing notes as `.md` files inside `<vault>/notes/`.

**Architecture:** Notes become first-class vault citizens alongside tasks. Each note = one file in `<vault>/notes/<id>.md` with YAML frontmatter (`type: note`, `id`, `area`, `title`, `tags`, `created`, `updated`) and raw markdown body below the frontmatter block. Parser gets a `body` field; MarkdownStore gets a full notes CRUD API; notes.js view branches on `state.storeEnabled`.

**Tech Stack:** Node.js fs/promises, gray-matter (already used), existing `parseFile`/`parseFrontmatter` from `parser.js`, Vitest unit tests, vanilla JS renderer.

---

## File map

| File | Change |
|------|--------|
| `src/main/markdown/parser.js` | Add `body` field to `parseFile` return value |
| `src/main/markdown/markdown-store.js` | Add `getAllNotes`, `createNote`, `updateNote`, `removeNote` + private helpers |
| `src/main/ipc.js` | Add 4 `store:*notes*` IPC handlers |
| `src/preload/index.js` | Expose `window.api.store.getAllNotes/createNote/updateNote/removeNote` |
| `src/renderer/js/state.js` | Add `storeNotes: []`; populate in `refreshAll` |
| `src/renderer/js/views/notes.js` | Branch on `state.storeEnabled` for reads and mutations |
| `tests/unit/markdown-store.test.js` | 8+ new tests for notes CRUD |

---

## Task 1 — Extend `parseFile` to expose `body`

**Files:**
- Modify: `src/main/markdown/parser.js`

`parseFrontmatter` already returns `body` (the content after the `---` block). `parseFile` discards it. We just need to thread it through.

- [ ] **Step 1: Read** `src/main/markdown/parser.js` (specifically the `parseFile` function at the bottom).

- [ ] **Step 2: Change `parseFile`** — destructure `body` from `parseFrontmatter` and include it in the return object:

```js
export function parseFile(text) {
  const { frontmatter, body } = parseFrontmatter(text);   // was: const { frontmatter } = …
  const tasks = parseTasks(text);
  const rawLines = text.split('\n');

  const sections = [];
  for (const line of rawLines) {
    const m = line.match(/^## (.+)$/);
    if (m) sections.push(m[1].trim());
  }

  return {
    frontmatter,
    body,        // ← new field — content after the frontmatter block
    tasks,
    sections,
    rawLines,
  };
}
```

- [ ] **Step 3: Run tests** — `npm rebuild better-sqlite3 && npx vitest run`
  Expected: all existing tests still pass (no consumer of `parseFile` breaks — they ignore extra fields).

- [ ] **Step 4: Commit**
```bash
git add src/main/markdown/parser.js
git commit -m "feat: parseFile returns body (content after frontmatter)"
```

---

## Task 2 — Notes CRUD in MarkdownStore

**Files:**
- Modify: `src/main/markdown/markdown-store.js`

**Note file format:**
```
---
type: note
id: note-lx3kq-2f8av
area: work
title: My note title
tags:
  - '#productivity'
created: 2026-05-15T10:30:00.000Z
updated: 2026-05-15T10:30:00.000Z
---

Raw body content here.
Second line.
```

- [ ] **Step 1: Add private helpers** inside the class (near the bottom, before the closing `}`):

```js
/** @private — extract #hashtags from note body */
_extractNoteTags(body) {
  const matches = [...(body || '').matchAll(/#[\wčďéěíňóřšťúůýž]+/giu)];
  return [...new Set(matches.map(m => m[0]))];
}

/** @private — serialise note metadata + body into a file string */
_buildNoteFile(meta, body) {
  const fm = [
    '---',
    `type: note`,
    `id: ${meta.id}`,
    meta.area  ? `area: ${meta.area}`   : `area: null`,
    `title: ${JSON.stringify(meta.title || '')}`,
  ];
  const tags = meta.tags ?? [];
  if (tags.length) {
    fm.push('tags:');
    for (const t of tags) fm.push(`  - ${JSON.stringify(t)}`);
  } else {
    fm.push('tags: []');
  }
  fm.push(`created: ${meta.created}`);
  fm.push(`updated: ${meta.updated}`);
  fm.push('---');
  fm.push('');
  return fm.join('\n') + '\n' + (body ?? '');
}

/** @private — find the absolute path for a note by id */
_noteFilePath(id) {
  return path.join(this._vaultDir, 'notes', `${id}.md`);
}
```

- [ ] **Step 2: Add `getAllNotes()`** in the Query API section:

```js
/**
 * Returns all Note objects loaded from <vault>/notes/*.md files.
 * A "note file" is identified by frontmatter.type === 'note'.
 * Sorted newest-first by `created`.
 */
getAllNotes() {
  const notes = [];
  for (const [absPath, parsed] of this._files.entries()) {
    if (parsed.frontmatter.type !== 'note') continue;
    const fm = parsed.frontmatter;
    notes.push({
      id:      fm.id,
      title:   fm.title   ?? '',
      area:    fm.area    ?? null,
      tags:    fm.tags    ?? [],
      created: fm.created ?? null,
      updated: fm.updated ?? null,
      body:    parsed.body ?? '',
    });
  }
  return notes.sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')));
}
```

- [ ] **Step 3: Add `createNote()`** in the Mutation API section:

```js
/**
 * Create a new note in <vault>/notes/<id>.md.
 * @param {{ body?:string, area?:string|null, title?:string|null }} options
 * @returns {Promise<{ id:string, title:string, area:string|null, tags:string[], created:string, updated:string, body:string }>}
 */
async createNote({ body = '', area = null, title = null } = {}) {
  const id = `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();
  const effectiveTitle = title || (body.split('\n')[0].trim()) || '(bez názvu)';
  const tags = this._extractNoteTags(body);
  const meta = { id, area, title: effectiveTitle, tags, created: now, updated: now };
  const filePath = this._noteFilePath(id);
  const text = this._buildNoteFile(meta, body);

  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await this._writeFile(filePath, text);
  return { ...meta, body };
}
```

- [ ] **Step 4: Add `updateNote()`** in the Mutation API section:

```js
/**
 * Update a note's body and/or area.
 * @param {string} id
 * @param {{ body?:string, area?:string|null, title?:string|null }} changes
 */
async updateNote(id, changes) {
  const filePath = this._noteFilePath(id);
  const existing = this._files.get(filePath);
  if (!existing) return; // note not found — no-op

  return this._enqueueWrite(filePath, async () => {
    const fm = existing.frontmatter;
    const nextBody  = changes.body  !== undefined ? changes.body  : (existing.body ?? '');
    const nextArea  = changes.area  !== undefined ? changes.area  : (fm.area  ?? null);
    const nextTitle = changes.title !== undefined ? changes.title
      : (fm.title || (nextBody.split('\n')[0].trim()) || '(bez názvu)');
    const nextTags  = this._extractNoteTags(nextBody);
    const meta = {
      id,
      area:    nextArea,
      title:   nextTitle,
      tags:    nextTags,
      created: fm.created ?? new Date().toISOString(),
      updated: new Date().toISOString(),
    };
    const text = this._buildNoteFile(meta, nextBody);
    await this._writeFile(filePath, text);
  });
}
```

- [ ] **Step 5: Add `removeNote()`** in the Mutation API section:

```js
/**
 * Permanently delete a note file.
 * @param {string} id
 */
async removeNote(id) {
  const filePath = this._noteFilePath(id);
  this._files.delete(filePath);
  this._removeFromIndex(filePath);
  try {
    await fs.unlink(filePath);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  this.emit('changed', filePath);
}
```

- [ ] **Step 6: Run tests** — `npm rebuild better-sqlite3 && npx vitest run`
  Expected: all 197 tests still pass.

- [ ] **Step 7: Commit**
```bash
git add src/main/markdown/markdown-store.js
git commit -m "feat: MarkdownStore notes CRUD (getAllNotes/createNote/updateNote/removeNote)"
```

---

## Task 3 — IPC + Preload wiring

**Files:**
- Modify: `src/main/ipc.js`
- Modify: `src/preload/index.js`

- [ ] **Step 1: Read both files.**

- [ ] **Step 2: Add 4 IPC handlers** in `ipc.js`, inside the `if (store)` block, after the existing `store:createTask` handler:

```js
ipcMain.handle('store:getAllNotes',  ()                  => store.getAllNotes());
ipcMain.handle('store:createNote',   (_e, options)       => store.createNote(options));
ipcMain.handle('store:updateNote',   (_e, id, changes)   => store.updateNote(id, changes));
ipcMain.handle('store:removeNote',   (_e, id)            => store.removeNote(id));
```

- [ ] **Step 3: Expose in preload** `src/preload/index.js` — add to the `store:` object:

```js
getAllNotes:  ()               => invoke('store:getAllNotes'),
createNote:  (options)        => invoke('store:createNote', options),
updateNote:  (id, changes)    => invoke('store:updateNote', id, changes),
removeNote:  (id)             => invoke('store:removeNote', id),
```

- [ ] **Step 4: Run tests** — `npm rebuild better-sqlite3 && npx vitest run`
  Expected: 197 pass.

- [ ] **Step 5: Commit**
```bash
git add src/main/ipc.js src/preload/index.js
git commit -m "feat: wire store notes CRUD through IPC + preload"
```

---

## Task 4 — State + notes.js view

**Files:**
- Modify: `src/renderer/js/state.js`
- Modify: `src/renderer/js/views/notes.js`

### state.js changes

- [ ] **Step 1: Read `src/renderer/js/state.js`.**

- [ ] **Step 2: Add `storeNotes: []`** to initial state (after `storeTasks: []`).

- [ ] **Step 3: Populate `storeNotes` in `refreshAll()`** inside the `if (window.api.store)` block:

```js
if (window.api.store) {
  state.storeEnabled = true;
  state.storeTasks = await window.api.store.getAllTasks().catch(() => []);
  state.storeNotes = await window.api.store.getAllNotes().catch(() => []);
}
```

### notes.js changes

- [ ] **Step 4: Read `src/renderer/js/views/notes.js`.**

The current view uses `state.notes` (list) and `state.notesGrouped` (grouped by area). When `state.storeEnabled`:
- Use `state.storeNotes` as the source list instead of `state.notes`
- Group by area manually (same logic, different source)
- Route all mutations through `window.api.store.createNote/updateNote/removeNote`

- [ ] **Step 5: Update `openNoteModal` submit/delete handlers** — add `storeEnabled` branches:

In the `onSubmit` handler:
```js
onSubmit: async (modal) => {
  const data = {
    body: modal.querySelector('#n-body').value,
    area: modal.querySelector('#n-area').value || null,
  };
  if (isNew) {
    if (state.storeEnabled && window.api.store) {
      await window.api.store.createNote(data);
    } else {
      await window.api.notes.add(data);
    }
  } else {
    if (state.storeEnabled && window.api.store) {
      await window.api.store.updateNote(n.id, data);
    } else {
      await window.api.notes.update(n.id, data);
    }
  }
  resolve('saved');
},
```

In the `onDelete` handler:
```js
onDelete: isNew ? null : async () => {
  if (state.storeEnabled && window.api.store) {
    await window.api.store.removeNote(n.id);
  } else {
    await window.api.notes.remove(n.id);
  }
  resolve('deleted');
},
```

- [ ] **Step 6: Update `renderNotes` to use `storeNotes`** — at the top of the function, change the data source:

```js
export function renderNotes(root) {
  const { config, storeNotes, storeEnabled } = state;
  // Use store notes when vault is active; fall back to JSON notes
  const notes    = storeEnabled ? storeNotes : state.notes;
  const areas    = config.areas;
  const filtered = filterNotes(notes, searchQuery);
  // ... rest of function unchanged — it already works with any `notes` array ...
```

The `noteCard` click handler passes the note back to `openNoteModal`. The note object from storeNotes has `{ id, title, body, area, tags, created }` — the same fields the view uses. No other changes needed in rendering logic.

- [ ] **Step 7: Run tests** — `npm rebuild better-sqlite3 && npx vitest run`
  Expected: 197 pass (notes.js has no unit tests).

- [ ] **Step 8: Commit**
```bash
git add src/renderer/js/state.js src/renderer/js/views/notes.js
git commit -m "feat: notes view reads/writes through MarkdownStore when storeEnabled"
```

---

## Task 5 — Tests for notes CRUD

**Files:**
- Modify: `tests/unit/markdown-store.test.js`

Add a `describe('Notes CRUD', ...)` block with these 8 tests:

1. **`createNote` creates file in `<vault>/notes/<id>.md`** — call `createNote({ body: 'Hello', area: 'work' })`, verify file exists at the expected path.

2. **`createNote` returns correct shape** — id starts with `'note-'`, `title` = first line of body, `area` = 'work', `tags` is array, `body` = 'Hello'.

3. **`createNote` extracts hashtags into tags** — body `'Note with #productivity tag'`, tags contains `'#productivity'`.

4. **`createNote` is loaded into memory** — after create, `getAllNotes()` returns the note.

5. **`updateNote` changes body** — create then `updateNote(id, { body: 'Updated body' })`, then `getAllNotes()` shows updated body.

6. **`updateNote` changes area** — create with `area: 'work'`, update to `area: 'home'`, verify via `getAllNotes()`.

7. **`removeNote` deletes file and removes from memory** — create then `removeNote(id)`, verify `getAllNotes()` is empty and file no longer exists on disk.

8. **`getAllNotes` only returns files with `type: note`** — create a regular task (via `createTask`) and a note; `getAllNotes()` returns only the note, not the task.

Use the same tmp-vault pattern already used in the existing tests (create a temp dir with `fs.mkdtemp`, instantiate a fresh `MarkdownStore`, call `load()`, run the test, call `close()`).

- [ ] **Step 1: Run current tests to get baseline** — `npm rebuild better-sqlite3 && npx vitest run`

- [ ] **Step 2: Write the 8 tests** in a new `describe('Notes CRUD', ...)` block.

- [ ] **Step 3: Run tests** — all 8 new tests must pass, existing 197 still pass (total: 205).

- [ ] **Step 4: Commit**
```bash
git add tests/unit/markdown-store.test.js
git commit -m "test: 8 unit tests for MarkdownStore notes CRUD"
```
