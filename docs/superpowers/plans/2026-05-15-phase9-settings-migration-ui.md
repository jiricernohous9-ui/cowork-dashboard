# Phase 9 — Settings View + In-App Migration UI

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Add a Settings view where the user can see their vault path, open it in Finder, and run a one-click migration from the old JSON data into the vault.

**Architecture:** New `settings` route; new IPC handler `store:migrateJson` that wraps the existing `buildFileMap`+`writeFiles` from `json-to-markdown.js`; sidebar gets a ⚙ link at the bottom. After migration, chokidar automatically picks up the new vault files and fires `store:changed`, so the renderer refreshes without any extra wiring.

**Tech Stack:** Same stack as the rest of the app — vanilla JS, Electron IPC, existing `json-to-markdown.js` pure functions.

---

## File map

| File | Change |
|------|--------|
| `src/main/ipc.js` | Add `store:migrateJson` and `system:openPath` IPC handlers |
| `src/preload/index.js` | Expose `window.api.store.migrateJson()` and `window.api.system.openPath(p)` |
| `src/renderer/js/views/settings.js` | New file — Settings view |
| `src/renderer/js/app.js` | Register `settings` route |
| `src/renderer/js/components/sidebar.js` | Add ⚙ Nastavení link at bottom |

---

## Task 1 — IPC handlers: `store:migrateJson` + `system:openPath`

**Files:**
- Modify: `src/main/ipc.js`
- Modify: `src/preload/index.js`

### `store:migrateJson`

This handler:
1. Resolves the data dir (where JSON files live): `path.join(os.homedir(), '.config', 'cowork-dashboard')`
2. Loads `reminders.json`, `deadliny.json`, notes from `notes/` subdir
3. Calls `buildFileMap(reminders, deadlines, notes)` from `json-to-markdown.js`
4. Calls `writeFiles(store.vaultDir, fileMap)` — already exported from `json-to-markdown.js`
5. Returns `{ filesWritten, remindersCount, deadlinesCount, notesCount }`

The handler does NOT need to explicitly reload the store — chokidar will detect the new files in the vault directory and fire `store:changed` events, triggering a renderer refresh automatically.

- [ ] **Step 1: Read `src/main/ipc.js`** to understand current imports and handler structure.

- [ ] **Step 2: Add imports** at the top of `ipc.js`:

```js
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import { shell } from 'electron';
import matter from 'gray-matter';
import { buildFileMap, writeFiles } from '../migration/json-to-markdown.js';
```

Note: `path` is already imported — don't add it twice. Check current imports first.

- [ ] **Step 3: Add helper functions** in `ipc.js` (or inline in the handler):

```js
async function loadJsonArray(filePath) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

async function loadNoteFiles(notesDir) {
  try {
    const entries = await fs.readdir(notesDir);
    return await Promise.all(
      entries.filter(e => e.endsWith('.md')).map(async (name) => {
        const raw = await fs.readFile(path.join(notesDir, name), 'utf8');
        return matter(raw);
      })
    );
  } catch { return []; }
}
```

- [ ] **Step 4: Add the IPC handler** inside `if (store)` block:

```js
ipcMain.handle('store:migrateJson', async () => {
  const dataDir = path.join(os.homedir(), '.config', 'cowork-dashboard');
  const reminders = await loadJsonArray(path.join(dataDir, 'reminders.json'));
  const deadlines  = await loadJsonArray(path.join(dataDir, 'deadliny.json'));
  const notes      = await loadNoteFiles(path.join(dataDir, 'notes'));

  const fileMap      = buildFileMap(reminders, deadlines, notes);
  const filesWritten = await writeFiles(store.vaultDir, fileMap);

  return {
    filesWritten,
    remindersCount: reminders.length,
    deadlinesCount:  deadlines.length,
    notesCount:      notes.length,
  };
});
```

- [ ] **Step 5: Add `system:openPath` handler** (outside the `if (store)` block, with the other system handlers):

```js
ipcMain.handle('system:openPath', (_e, p) => shell.openPath(p));
```

- [ ] **Step 6: Expose in preload** `src/preload/index.js`:

Add to `store:` object:
```js
migrateJson: () => invoke('store:migrateJson'),
```

Add to `system:` object:
```js
openPath: (p) => invoke('system:openPath', p),
```

- [ ] **Step 7: Run tests** — `npm rebuild better-sqlite3 && npx vitest run` → 205 pass.

- [ ] **Step 8: Commit**
```bash
git add src/main/ipc.js src/preload/index.js
git commit -m "feat: store:migrateJson and system:openPath IPC handlers"
```

---

## Task 2 — Settings view

**Files:**
- Create: `src/renderer/js/views/settings.js`

This is a read-only display + action view. No external dependencies beyond what's already in the renderer.

- [ ] **Step 1: Create `src/renderer/js/views/settings.js`** with this full content:

```js
import { state, refreshAll } from '../state.js';
import { toast } from '../components/toast.js';

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

export async function renderSettings(root) {
  const cfg = state.config;
  const vaultPath = cfg?.vaultPath ?? '~/Cowork OS (výchozí)';

  root.innerHTML = `
    <div style="max-width:640px">
      <h2 style="margin:0 0 24px 0">Nastavení</h2>

      <section class="card" style="margin-bottom:20px;padding:18px 20px">
        <div class="section-label" style="margin-bottom:10px">VAULT</div>
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
          <code style="flex:1;background:var(--bg-secondary);padding:6px 10px;border-radius:7px;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(vaultPath)}</code>
          <button class="btn btn--ghost btn--sm" id="s-open-vault">Otevřít v Finderu</button>
        </div>
        <div style="color:var(--text-ghost);font-size:11px">
          Markdown soubory jsou uloženy v tomto adresáři. Sledovaný přes chokidar — změny se projeví okamžitě.
        </div>
      </section>

      <section class="card" style="margin-bottom:20px;padding:18px 20px">
        <div class="section-label" style="margin-bottom:10px">MIGRACE DAT</div>
        <div style="color:var(--text-secondary);font-size:13px;margin-bottom:14px">
          Importuje stávající JSON data (reminders, deadliny, poznámky) do vaultu jako markdown soubory.
          Existující soubory ve vaultu budou zachovány — data se pouze přidají.
        </div>
        <div style="display:flex;align-items:center;gap:10px">
          <button class="btn" id="s-migrate">Importovat JSON → Vault</button>
          <span id="s-migrate-status" style="font-size:13px;color:var(--text-muted)"></span>
        </div>
      </section>

      <section class="card" style="padding:18px 20px">
        <div class="section-label" style="margin-bottom:10px">STATISTIKY</div>
        <div id="s-stats" style="color:var(--text-secondary);font-size:13px">Načítám…</div>
      </section>
    </div>
  `;

  // ── Open vault in Finder ──
  root.querySelector('#s-open-vault').addEventListener('click', async () => {
    try {
      await window.api.system.openPath(cfg?.vaultPath ?? '');
    } catch (err) {
      toast('Nelze otevřít: ' + err.message);
    }
  });

  // ── Migration ──
  const migrateBtn = root.querySelector('#s-migrate');
  const migrateStatus = root.querySelector('#s-migrate-status');

  migrateBtn.addEventListener('click', async () => {
    migrateBtn.disabled = true;
    migrateStatus.textContent = 'Probíhá…';
    try {
      const result = await window.api.store.migrateJson();
      await refreshAll();
      migrateStatus.style.color = 'var(--urgency-green, #30d158)';
      migrateStatus.textContent =
        `✓ Hotovo — ${result.filesWritten} souborů, ` +
        `${result.remindersCount} rem, ${result.deadlinesCount} ddl, ${result.notesCount} poznámek`;
      renderSettings(root); // refresh stats
    } catch (err) {
      migrateStatus.style.color = 'var(--urgency-red)';
      migrateStatus.textContent = 'Chyba: ' + err.message;
      migrateBtn.disabled = false;
    }
  });

  // ── Stats ──
  const statsEl = root.querySelector('#s-stats');
  try {
    const tasks = state.storeTasks ?? [];
    const notes = state.storeNotes ?? [];
    const todo   = tasks.filter(t => t.status === 'todo').length;
    const doing  = tasks.filter(t => t.status === 'doing').length;
    const done   = tasks.filter(t => t.status === 'done').length;
    const ddl    = tasks.filter(t => t.deadline).length;
    statsEl.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px">
        <div><div style="font-size:22px;font-weight:600;color:var(--text-primary)">${tasks.length}</div><div>úkoly celkem</div></div>
        <div><div style="font-size:22px;font-weight:600;color:var(--cal-blue)">${doing}</div><div>doing</div></div>
        <div><div style="font-size:22px;font-weight:600;color:var(--urgency-red)">${ddl}</div><div>deadliny</div></div>
        <div><div style="font-size:22px;font-weight:600;color:var(--text-muted)">${notes.length}</div><div>poznámky</div></div>
      </div>
    `;
  } catch {
    statsEl.textContent = 'Statistiky nejsou dostupné.';
  }
}
```

- [ ] **Step 2: Run tests** — `npm rebuild better-sqlite3 && npx vitest run` → 205 pass (new view file has no unit tests).

- [ ] **Step 3: Commit**
```bash
git add src/renderer/js/views/settings.js
git commit -m "feat: Settings view with vault info, migration button, and stats"
```

---

## Task 3 — Register route + sidebar link

**Files:**
- Modify: `src/renderer/js/app.js`
- Modify: `src/renderer/js/components/sidebar.js`

- [ ] **Step 1: Read both files.**

- [ ] **Step 2: Register route in `app.js`**

Add import:
```js
import { renderSettings } from './views/settings.js';
```

Add route registration (at the end, after notes):
```js
registerRoute('settings', renderSettings);
```

- [ ] **Step 3: Add sidebar link in `sidebar.js`**

The sidebar currently has a `TABS` array. Read the file and add a settings entry. It should appear at the bottom, separated visually. The sidebar already has a loop that renders tabs — just add the entry.

Add at the end of the TABS array:
```js
{ key: 'settings', label: 'Nastavení', icon: '⚙' },
```

If the sidebar has a visual separator mechanism, use it; otherwise the tab will appear naturally after the others.

- [ ] **Step 4: Run tests** — 205 pass.

- [ ] **Step 5: Commit**
```bash
git add src/renderer/js/app.js src/renderer/js/components/sidebar.js
git commit -m "feat: register settings route and add sidebar link"
```
