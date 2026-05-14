# Cowork Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Postavit Electron desktop aplikaci `Cowork Dashboard` která slouží jako centrum pro Jiřího Cowork OS — kanban reminders, deadliny, notes s auto-tříděním, dashboard overview, migrace ze `_DNES.md`, volitelně Google Calendar.

**Architecture:** Electron main process s Node services pro storage/CRUD a renderer s vanilla HTML/CSS/JS + Sortable.js. Data jako JSON+markdown v `Cowork OS/Dashboard/data/`. IPC mezi main a renderer přes contextBridge. Test-first pro services (Vitest), E2E pro UI (Playwright).

**Tech Stack:**
- Electron 30+
- Node.js (built-in fs/promises, path)
- Vanilla HTML/CSS/JS v rendereru
- `sortablejs` pro drag-drop
- `marked` pro markdown rendering
- `js-yaml` pro frontmatter parsing
- `googleapis` pro Google Calendar (Phase 10)
- Vitest pro unit testy
- Playwright pro E2E testy
- electron-builder pro distribuci

**Důležité absolutní cesty:**
- Repo root: `/Users/jiricernohous/Library/CloudStorage/GoogleDrive-jiricernohous9@gmail.com/My Drive/Archiv/Cloude Code/Dashboard`
- Cowork OS root: `/Users/jiricernohous/Library/CloudStorage/GoogleDrive-jiricernohous9@gmail.com/My Drive/Cowork OS`
- Data dir (runtime): `<Cowork OS>/Dashboard/data/`

---

## Phase 1 — Foundation

Cíl: Spustitelná prázdná Electron app, otevře okno se "Cowork Dashboard" titulkem. Git repo inicializovaný.

### Task 1: Project init + git

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `README.md`

- [ ] **Step 1: cd do repo a init git**

```bash
cd "/Users/jiricernohous/Library/CloudStorage/GoogleDrive-jiricernohous9@gmail.com/My Drive/Archiv/Cloude Code/Dashboard"
git init
```

- [ ] **Step 2: napsat `.gitignore`**

```
node_modules/
dist/
.DS_Store
*.log
.env
.superpowers/
src/main/services/__data-test/
data-test/
```

- [ ] **Step 3: napsat `package.json`**

```json
{
  "name": "cowork-dashboard",
  "version": "0.1.0",
  "description": "Desktop dashboard pro Cowork OS (poznámky, deadliny, reminders, kalendář)",
  "main": "src/main/index.js",
  "type": "module",
  "scripts": {
    "dev": "electron .",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:e2e": "playwright test",
    "build": "electron-builder",
    "build:mac": "electron-builder --mac"
  },
  "devDependencies": {
    "electron": "^30.0.0",
    "electron-builder": "^24.13.0",
    "vitest": "^1.6.0",
    "@playwright/test": "^1.44.0"
  },
  "dependencies": {
    "sortablejs": "^1.15.0",
    "marked": "^12.0.0",
    "js-yaml": "^4.1.0"
  }
}
```

- [ ] **Step 4: install deps**

Run: `npm install`
Expected: úspěšný install, `node_modules/` vznikne, žádné errory.

- [ ] **Step 5: napsat minimal `README.md`**

```markdown
# Cowork Dashboard

Desktop aplikace pro Cowork OS — kanban reminders, deadliny, poznámky s auto-tříděním.

## Dev

\`\`\`bash
npm install
npm run dev
\`\`\`

## Test

\`\`\`bash
npm test
\`\`\`

Spec: [docs/superpowers/specs/2026-05-14-cowork-dashboard-design.md](docs/superpowers/specs/2026-05-14-cowork-dashboard-design.md)
```

- [ ] **Step 6: commit**

```bash
git add package.json package-lock.json .gitignore README.md
git commit -m "chore: init project, electron + vitest + playwright deps"
```

---

### Task 2: Electron main + window

**Files:**
- Create: `src/main/index.js`
- Create: `src/preload/index.js`
- Create: `src/renderer/index.html`

- [ ] **Step 1: napsat `src/main/index.js`**

```javascript
import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'Cowork Dashboard',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
```

- [ ] **Step 2: napsat `src/preload/index.js` (zatím prázdný API)**

```javascript
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('api', {
  ping: () => 'pong',
});
```

Pozn.: preload je CommonJS protože Electron preload neumí ESM nativně v některých verzích — necháme CJS.

- [ ] **Step 3: napsat `src/renderer/index.html`**

```html
<!DOCTYPE html>
<html lang="cs">
<head>
  <meta charset="UTF-8">
  <title>Cowork Dashboard</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; margin: 0; padding: 20px; background: #fafafa; }
    h1 { color: #2563eb; }
  </style>
</head>
<body>
  <h1>Cowork Dashboard</h1>
  <p>Foundation OK. <span id="ping"></span></p>
  <script>
    document.getElementById('ping').textContent = window.api?.ping?.() ?? 'no api';
  </script>
</body>
</html>
```

- [ ] **Step 4: spustit dev**

Run: `npm run dev`
Expected: Otevře se Electron okno s titulkem "Cowork Dashboard", uvidíš "Foundation OK. pong".
Zavři okno (Cmd+Q).

- [ ] **Step 5: commit**

```bash
git add src/
git commit -m "feat(foundation): minimal electron app boots and shows window"
```

---

### Task 3: Paths service (resolve Cowork OS dir)

**Files:**
- Create: `src/main/paths.js`
- Create: `tests/unit/paths.test.js`
- Create: `vitest.config.js`

- [ ] **Step 1: napsat `vitest.config.js`**

```javascript
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.js', 'tests/migration/**/*.test.js'],
  },
});
```

- [ ] **Step 2: napsat failing test `tests/unit/paths.test.js`**

```javascript
import { describe, it, expect, vi } from 'vitest';
import { resolveCoworkRoot, resolveDataDir, resolveNotesDir } from '../../src/main/paths.js';

describe('paths', () => {
  it('resolveCoworkRoot returns Google Drive Cowork OS path by default', () => {
    const root = resolveCoworkRoot();
    expect(root).toContain('Cowork OS');
    expect(root).toContain('Google');
  });

  it('resolveDataDir is <coworkRoot>/Dashboard/data', () => {
    expect(resolveDataDir('/tmp/x')).toBe('/tmp/x/Dashboard/data');
  });

  it('resolveNotesDir is <dataDir>/notes', () => {
    expect(resolveNotesDir('/tmp/x/Dashboard/data')).toBe('/tmp/x/Dashboard/data/notes');
  });

  it('honors COWORK_ROOT env var', () => {
    const original = process.env.COWORK_ROOT;
    process.env.COWORK_ROOT = '/custom/path';
    expect(resolveCoworkRoot()).toBe('/custom/path');
    process.env.COWORK_ROOT = original;
  });
});
```

- [ ] **Step 3: run, expect fail**

Run: `npm test -- tests/unit/paths.test.js`
Expected: FAIL — module nebo functions neexistují.

- [ ] **Step 4: implement `src/main/paths.js`**

```javascript
import path from 'node:path';
import os from 'node:os';

const DEFAULT_COWORK_ROOT = path.join(
  os.homedir(),
  'Library/CloudStorage/GoogleDrive-jiricernohous9@gmail.com/My Drive/Cowork OS'
);

export function resolveCoworkRoot() {
  return process.env.COWORK_ROOT || DEFAULT_COWORK_ROOT;
}

export function resolveDataDir(coworkRoot = resolveCoworkRoot()) {
  return path.join(coworkRoot, 'Dashboard', 'data');
}

export function resolveNotesDir(dataDir = resolveDataDir()) {
  return path.join(dataDir, 'notes');
}

export function resolveArchiveDir(coworkRoot = resolveCoworkRoot()) {
  return path.join(coworkRoot, '_archiv');
}

export function resolveDnesPath(coworkRoot = resolveCoworkRoot()) {
  return path.join(coworkRoot, '_DNES.md');
}
```

- [ ] **Step 5: run, expect pass**

Run: `npm test -- tests/unit/paths.test.js`
Expected: PASS, 4 testy.

- [ ] **Step 6: commit**

```bash
git add src/main/paths.js tests/unit/paths.test.js vitest.config.js
git commit -m "feat(paths): resolve Cowork OS / data / notes paths with env override"
```

---

## Phase 2 — Core Services

Cíl: Pure-function urgency calculator, storage layer pro JSON/markdown, plus area-detection helper. Vše TDD.

### Task 4: Urgency calculator (pure function)

**Files:**
- Create: `src/main/services/urgency.js`
- Create: `tests/unit/urgency.test.js`

- [ ] **Step 1: napsat failing test**

```javascript
import { describe, it, expect } from 'vitest';
import { calcUrgency, daysUntil } from '../../src/main/services/urgency.js';

const TODAY = '2026-05-14';

describe('daysUntil', () => {
  it('returns 0 for today', () => {
    expect(daysUntil('2026-05-14', TODAY)).toBe(0);
  });
  it('returns 1 for tomorrow', () => {
    expect(daysUntil('2026-05-15', TODAY)).toBe(1);
  });
  it('returns negative for past', () => {
    expect(daysUntil('2026-05-13', TODAY)).toBe(-1);
  });
  it('handles 30 days ahead', () => {
    expect(daysUntil('2026-06-13', TODAY)).toBe(30);
  });
});

describe('calcUrgency', () => {
  const thresholds = { red: 1, yellow: 7, green: 30 };

  it('returns "red" for today and tomorrow', () => {
    expect(calcUrgency('2026-05-14', TODAY, thresholds)).toBe('red');
    expect(calcUrgency('2026-05-15', TODAY, thresholds)).toBe('red');
  });
  it('returns "yellow" for 2-7 days', () => {
    expect(calcUrgency('2026-05-16', TODAY, thresholds)).toBe('yellow');
    expect(calcUrgency('2026-05-21', TODAY, thresholds)).toBe('yellow');
  });
  it('returns "green" for 8-30 days', () => {
    expect(calcUrgency('2026-05-22', TODAY, thresholds)).toBe('green');
    expect(calcUrgency('2026-06-13', TODAY, thresholds)).toBe('green');
  });
  it('returns "none" beyond 30 days', () => {
    expect(calcUrgency('2026-06-14', TODAY, thresholds)).toBe('none');
  });
  it('returns "overdue" for past dates', () => {
    expect(calcUrgency('2026-05-10', TODAY, thresholds)).toBe('overdue');
  });
  it('returns "none" for null deadline', () => {
    expect(calcUrgency(null, TODAY, thresholds)).toBe('none');
  });
});
```

- [ ] **Step 2: run, expect fail**

Run: `npm test -- tests/unit/urgency.test.js`
Expected: FAIL — module neexistuje.

- [ ] **Step 3: implement `src/main/services/urgency.js`**

```javascript
function parseDateOnly(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function daysUntil(targetIso, todayIso) {
  const target = parseDateOnly(targetIso);
  const today = parseDateOnly(todayIso);
  const ms = target.getTime() - today.getTime();
  return Math.round(ms / 86_400_000);
}

export function calcUrgency(deadlineIso, todayIso, thresholds) {
  if (!deadlineIso) return 'none';
  const d = daysUntil(deadlineIso, todayIso);
  if (d < 0) return 'overdue';
  if (d <= thresholds.red) return 'red';
  if (d <= thresholds.yellow) return 'yellow';
  if (d <= thresholds.green) return 'green';
  return 'none';
}

export function todayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
```

- [ ] **Step 4: run, expect pass**

Run: `npm test -- tests/unit/urgency.test.js`
Expected: PASS, 10 assertions.

- [ ] **Step 5: commit**

```bash
git add src/main/services/urgency.js tests/unit/urgency.test.js
git commit -m "feat(urgency): pure urgency calculator with thresholds"
```

---

### Task 5: Storage service (JSON read/write)

**Files:**
- Create: `src/main/services/storage.js`
- Create: `tests/unit/storage.test.js`

- [ ] **Step 1: napsat failing test**

```javascript
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Storage } from '../../src/main/services/storage.js';

let tmpDir;
let storage;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cwd-storage-'));
  storage = new Storage(tmpDir);
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('Storage JSON', () => {
  it('writes and reads JSON', async () => {
    await storage.writeJson('test.json', { hello: 'world' });
    const read = await storage.readJson('test.json');
    expect(read).toEqual({ hello: 'world' });
  });

  it('readJson returns default when file missing', async () => {
    const result = await storage.readJson('missing.json', []);
    expect(result).toEqual([]);
  });

  it('readJson throws for corrupt JSON, quarantines original', async () => {
    const filePath = path.join(tmpDir, 'broken.json');
    await fs.writeFile(filePath, '{invalid json}');
    await expect(storage.readJson('broken.json', [])).rejects.toThrow();
    const files = await fs.readdir(tmpDir);
    expect(files.some(f => f.startsWith('broken.broken-'))).toBe(true);
  });

  it('ensureDataDir creates directory recursively', async () => {
    const sub = path.join(tmpDir, 'a', 'b', 'c');
    const subStorage = new Storage(sub);
    await subStorage.ensureDataDir();
    const stat = await fs.stat(sub);
    expect(stat.isDirectory()).toBe(true);
  });
});

describe('Storage Markdown', () => {
  it('writes and reads markdown file', async () => {
    await storage.writeText('note.md', '# Hello');
    const text = await storage.readText('note.md');
    expect(text).toBe('# Hello');
  });

  it('lists files in subdir', async () => {
    await fs.mkdir(path.join(tmpDir, 'notes'), { recursive: true });
    await fs.writeFile(path.join(tmpDir, 'notes', 'a.md'), 'A');
    await fs.writeFile(path.join(tmpDir, 'notes', 'b.md'), 'B');
    const files = await storage.listFiles('notes');
    expect(files.sort()).toEqual(['a.md', 'b.md']);
  });

  it('deletes a file', async () => {
    await storage.writeText('gone.md', 'bye');
    await storage.deleteFile('gone.md');
    await expect(fs.access(path.join(tmpDir, 'gone.md'))).rejects.toThrow();
  });
});
```

- [ ] **Step 2: run, expect fail**

Run: `npm test -- tests/unit/storage.test.js`
Expected: FAIL — Storage neexistuje.

- [ ] **Step 3: implement `src/main/services/storage.js`**

```javascript
import fs from 'node:fs/promises';
import path from 'node:path';

export class Storage {
  constructor(rootDir) {
    this.root = rootDir;
  }

  async ensureDataDir() {
    await fs.mkdir(this.root, { recursive: true });
  }

  resolve(relPath) {
    return path.join(this.root, relPath);
  }

  async readJson(relPath, defaultValue = undefined) {
    const full = this.resolve(relPath);
    let raw;
    try {
      raw = await fs.readFile(full, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT' && defaultValue !== undefined) return defaultValue;
      throw err;
    }
    try {
      return JSON.parse(raw);
    } catch (err) {
      const broken = full.replace(/\.json$/, `.broken-${Date.now()}.json`);
      await fs.rename(full, broken);
      throw new Error(`Corrupt JSON at ${full}, moved to ${broken}: ${err.message}`);
    }
  }

  async writeJson(relPath, data) {
    const full = this.resolve(relPath);
    await fs.mkdir(path.dirname(full), { recursive: true });
    const tmp = `${full}.tmp-${Date.now()}`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(tmp, full);
  }

  async readText(relPath) {
    return await fs.readFile(this.resolve(relPath), 'utf8');
  }

  async writeText(relPath, text) {
    const full = this.resolve(relPath);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, text, 'utf8');
  }

  async listFiles(subdir = '') {
    const dir = this.resolve(subdir);
    try {
      return await fs.readdir(dir);
    } catch (err) {
      if (err.code === 'ENOENT') return [];
      throw err;
    }
  }

  async deleteFile(relPath) {
    await fs.unlink(this.resolve(relPath));
  }

  async exists(relPath) {
    try {
      await fs.access(this.resolve(relPath));
      return true;
    } catch {
      return false;
    }
  }
}
```

- [ ] **Step 4: run, expect pass**

Run: `npm test -- tests/unit/storage.test.js`
Expected: PASS, 7 assertions.

- [ ] **Step 5: commit**

```bash
git add src/main/services/storage.js tests/unit/storage.test.js
git commit -m "feat(storage): JSON+markdown read/write with atomic writes and corrupt-quarantine"
```

---

### Task 6: Config service (defaults + load/save)

**Files:**
- Create: `src/main/services/config.js`
- Create: `src/main/services/config-defaults.js`
- Create: `tests/unit/config.test.js`

- [ ] **Step 1: napsat failing test**

```javascript
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Storage } from '../../src/main/services/storage.js';
import { Config } from '../../src/main/services/config.js';

let tmpDir, storage, config;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cwd-config-'));
  storage = new Storage(tmpDir);
  config = new Config(storage);
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('Config', () => {
  it('returns defaults when no file exists', async () => {
    const cfg = await config.load();
    expect(cfg.areas).toBeInstanceOf(Array);
    expect(cfg.areas.length).toBeGreaterThan(0);
    expect(cfg.urgencyThresholds).toEqual({ red: 1, yellow: 7, green: 30 });
    expect(cfg.calendar.enabled).toBe(false);
    expect(cfg.areaKeywords.RWTH).toContain('massivbau');
  });

  it('writes defaults on first load', async () => {
    await config.load();
    expect(await storage.exists('config.json')).toBe(true);
  });

  it('persists changes', async () => {
    const cfg = await config.load();
    cfg.calendar.enabled = true;
    await config.save(cfg);
    const reloaded = await config.load();
    expect(reloaded.calendar.enabled).toBe(true);
  });

  it('areas have key, label, color', async () => {
    const cfg = await config.load();
    for (const area of cfg.areas) {
      expect(area).toHaveProperty('key');
      expect(area).toHaveProperty('label');
      expect(area).toHaveProperty('color');
    }
  });
});
```

- [ ] **Step 2: run, expect fail**

Run: `npm test -- tests/unit/config.test.js`
Expected: FAIL.

- [ ] **Step 3: implement `src/main/services/config-defaults.js`**

```javascript
export const DEFAULT_CONFIG = {
  areas: [
    { key: 'RWTH',     label: '🎓 RWTH',      color: '#3b82f6' },
    { key: 'CVUT',     label: '🎓 ČVUT',      color: '#6366f1' },
    { key: 'Invest',   label: '💼 Invest',    color: '#10b981' },
    { key: 'Tutoring', label: '👨‍🏫 Tutoring', color: '#f59e0b' },
    { key: 'Projekty', label: '🏗 Projekty',  color: '#ef4444' },
    { key: 'GMVV',     label: '🤖 GMVV',      color: '#8b5cf6' },
    { key: 'Osobni',   label: '❤️ Osobní',    color: '#ec4899' },
  ],
  calendar: {
    enabled: false,
    calendarIds: [],
  },
  urgencyThresholds: {
    red: 1,
    yellow: 7,
    green: 30,
  },
  areaKeywords: {
    RWTH:     ['massivbau', 'stahlbau', 'hausmann', 'rwth', 'aachen'],
    CVUT:     ['čvut', 'cvut', 'diplomka', 'diplomová'],
    Invest:   ['portfolio', 'dividenda', 'akcie', 'etf', 'broker', 't212', 'xtb'],
    Tutoring: ['doučování', 'doucovani', 'student', 'matika', 'fyzika', 'fakturace'],
    Projekty: ['projekce', 'mvp', 'mac mini', 'cowork'],
    GMVV:     ['gmvv', 'šíma', 'sima', 'zuzi', 'míra', 'mira'],
    Osobni:   ['linda', 'rodina', 'táta', 'tata', 'brácha', 'bracha', 'terapeut'],
  },
};
```

- [ ] **Step 4: implement `src/main/services/config.js`**

```javascript
import { DEFAULT_CONFIG } from './config-defaults.js';

export class Config {
  constructor(storage) {
    this.storage = storage;
    this.file = 'config.json';
  }

  async load() {
    if (!(await this.storage.exists(this.file))) {
      await this.storage.writeJson(this.file, DEFAULT_CONFIG);
      return structuredClone(DEFAULT_CONFIG);
    }
    return await this.storage.readJson(this.file);
  }

  async save(cfg) {
    await this.storage.writeJson(this.file, cfg);
  }
}
```

- [ ] **Step 5: run, expect pass**

Run: `npm test -- tests/unit/config.test.js`
Expected: PASS, 4 assertions.

- [ ] **Step 6: commit**

```bash
git add src/main/services/config.js src/main/services/config-defaults.js tests/unit/config.test.js
git commit -m "feat(config): defaults + persistence with areas and keywords"
```

---

### Task 7: Area detection (auto-classify notes)

**Files:**
- Create: `src/main/services/area-detection.js`
- Create: `tests/unit/area-detection.test.js`

- [ ] **Step 1: napsat failing test**

```javascript
import { describe, it, expect } from 'vitest';
import { detectArea } from '../../src/main/services/area-detection.js';
import { DEFAULT_CONFIG } from '../../src/main/services/config-defaults.js';

const KEYWORDS = DEFAULT_CONFIG.areaKeywords;
const AREAS = DEFAULT_CONFIG.areas.map(a => a.key);

describe('detectArea', () => {
  it('returns null for empty content', () => {
    expect(detectArea('', KEYWORDS, AREAS)).toBe(null);
  });

  it('detects via [[wikilink]] prefix', () => {
    expect(detectArea('vidět [[RWTH/Massivbau]]', KEYWORDS, AREAS)).toBe('RWTH');
    expect(detectArea('koukni do [[Investice/portfolio]]', KEYWORDS, AREAS)).toBe('Invest');
  });

  it('detects via #hashtag', () => {
    expect(detectArea('něco #RWTH něco', KEYWORDS, AREAS)).toBe('RWTH');
    expect(detectArea('#invest dnes', KEYWORDS, AREAS)).toBe('Invest');
  });

  it('detects via keyword case-insensitive', () => {
    expect(detectArea('Massivbau 4 zkouška', KEYWORDS, AREAS)).toBe('RWTH');
    expect(detectArea('koupil jsem ETF', KEYWORDS, AREAS)).toBe('Invest');
    expect(detectArea('Linda mi volala', KEYWORDS, AREAS)).toBe('Osobni');
  });

  it('returns null when no match', () => {
    expect(detectArea('random text bez klíčových slov', KEYWORDS, AREAS)).toBe(null);
  });

  it('wikilink mapping: Investice → Invest, Osobní → Osobni', () => {
    expect(detectArea('[[Investice/X]]', KEYWORDS, AREAS)).toBe('Invest');
    expect(detectArea('[[Osobní/X]]', KEYWORDS, AREAS)).toBe('Osobni');
  });
});
```

- [ ] **Step 2: run, expect fail**

Run: `npm test -- tests/unit/area-detection.test.js`

- [ ] **Step 3: implement `src/main/services/area-detection.js`**

```javascript
const WIKILINK_MAP = {
  'rwth': 'RWTH',
  'čvut': 'CVUT',
  'cvut': 'CVUT',
  'investice': 'Invest',
  'invest': 'Invest',
  'doučování': 'Tutoring',
  'doucovani': 'Tutoring',
  'tutoring': 'Tutoring',
  'projekty': 'Projekty',
  'projekce': 'Projekty',
  'gmvv': 'GMVV',
  'osobní': 'Osobni',
  'osobni': 'Osobni',
  'rodina': 'Osobni',
};

export function detectArea(text, keywords, validAreas) {
  if (!text) return null;
  const lower = text.toLowerCase();

  const wikiMatch = lower.match(/\[\[([^/\]|#]+)/);
  if (wikiMatch) {
    const key = WIKILINK_MAP[wikiMatch[1].toLowerCase()];
    if (key && validAreas.includes(key)) return key;
  }

  const hashMatches = [...lower.matchAll(/#(\w+)/g)];
  for (const m of hashMatches) {
    const tag = m[1];
    const matchedArea = validAreas.find(a => a.toLowerCase() === tag);
    if (matchedArea) return matchedArea;
    const viaMap = WIKILINK_MAP[tag];
    if (viaMap && validAreas.includes(viaMap)) return viaMap;
  }

  for (const [area, keywordList] of Object.entries(keywords)) {
    if (!validAreas.includes(area)) continue;
    for (const kw of keywordList) {
      const pattern = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (pattern.test(text)) return area;
    }
  }

  return null;
}
```

- [ ] **Step 4: run, expect pass**

Run: `npm test -- tests/unit/area-detection.test.js`
Expected: PASS, 6 assertions.

- [ ] **Step 5: commit**

```bash
git add src/main/services/area-detection.js tests/unit/area-detection.test.js
git commit -m "feat(notes): auto-detect area from wikilinks, hashtags, keywords"
```

---

### Task 8: Reminders service (CRUD)

**Files:**
- Create: `src/main/services/reminders.js`
- Create: `tests/unit/reminders.test.js`

- [ ] **Step 1: napsat failing test**

```javascript
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Storage } from '../../src/main/services/storage.js';
import { Reminders } from '../../src/main/services/reminders.js';

let tmpDir, storage, reminders;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cwd-rem-'));
  storage = new Storage(tmpDir);
  reminders = new Reminders(storage);
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('Reminders.list', () => {
  it('returns empty array when file missing', async () => {
    expect(await reminders.list()).toEqual([]);
  });
});

describe('Reminders.add', () => {
  it('creates new reminder with id, timestamps, todo status', async () => {
    const r = await reminders.add({ title: 'Test', area: 'RWTH', deadline: '2026-05-20' });
    expect(r.id).toMatch(/^rem-/);
    expect(r.status).toBe('todo');
    expect(r.title).toBe('Test');
    expect(r.created).toBeTruthy();
    expect(r.updated).toBe(r.created);
    expect(r.completedAt).toBe(null);
  });

  it('persists to disk', async () => {
    await reminders.add({ title: 'A' });
    const list = await reminders.list();
    expect(list).toHaveLength(1);
    expect(list[0].title).toBe('A');
  });

  it('requires title', async () => {
    await expect(reminders.add({ title: '' })).rejects.toThrow(/title/i);
  });

  it('defaults: area null, deadline null, notes empty', async () => {
    const r = await reminders.add({ title: 'X' });
    expect(r.area).toBe(null);
    expect(r.deadline).toBe(null);
    expect(r.notes).toBe('');
  });
});

describe('Reminders.update', () => {
  it('updates allowed fields and sets updated timestamp', async () => {
    const r = await reminders.add({ title: 'X' });
    await new Promise(res => setTimeout(res, 10));
    const updated = await reminders.update(r.id, { title: 'Y', status: 'doing' });
    expect(updated.title).toBe('Y');
    expect(updated.status).toBe('doing');
    expect(updated.updated).not.toBe(r.updated);
  });

  it('sets completedAt when status -> done', async () => {
    const r = await reminders.add({ title: 'X' });
    const u = await reminders.update(r.id, { status: 'done' });
    expect(u.completedAt).toBeTruthy();
  });

  it('clears completedAt when status -> todo from done', async () => {
    const r = await reminders.add({ title: 'X' });
    await reminders.update(r.id, { status: 'done' });
    const u = await reminders.update(r.id, { status: 'todo' });
    expect(u.completedAt).toBe(null);
  });

  it('throws for unknown id', async () => {
    await expect(reminders.update('nope', { title: 'X' })).rejects.toThrow(/not found/i);
  });

  it('throws for invalid status', async () => {
    const r = await reminders.add({ title: 'X' });
    await expect(reminders.update(r.id, { status: 'bogus' })).rejects.toThrow(/status/i);
  });
});

describe('Reminders.remove', () => {
  it('removes by id', async () => {
    const r = await reminders.add({ title: 'X' });
    await reminders.remove(r.id);
    expect(await reminders.list()).toEqual([]);
  });

  it('throws for unknown id', async () => {
    await expect(reminders.remove('nope')).rejects.toThrow(/not found/i);
  });
});
```

- [ ] **Step 2: run, expect fail**

Run: `npm test -- tests/unit/reminders.test.js`

- [ ] **Step 3: implement `src/main/services/reminders.js`**

```javascript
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
```

- [ ] **Step 4: run, expect pass**

Run: `npm test -- tests/unit/reminders.test.js`
Expected: PASS.

- [ ] **Step 5: commit**

```bash
git add src/main/services/reminders.js tests/unit/reminders.test.js
git commit -m "feat(reminders): CRUD with status transitions and completedAt tracking"
```

---

### Task 9: Deadliny service (CRUD)

**Files:**
- Create: `src/main/services/deadliny.js`
- Create: `tests/unit/deadliny.test.js`

- [ ] **Step 1: napsat failing test**

```javascript
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Storage } from '../../src/main/services/storage.js';
import { Deadliny } from '../../src/main/services/deadliny.js';

let tmpDir, storage, deadliny;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cwd-ddl-'));
  storage = new Storage(tmpDir);
  deadliny = new Deadliny(storage);
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('Deadliny', () => {
  it('list empty by default', async () => {
    expect(await deadliny.list()).toEqual([]);
  });

  it('add requires title and date', async () => {
    await expect(deadliny.add({ date: '2026-05-20' })).rejects.toThrow(/title/i);
    await expect(deadliny.add({ title: 'X' })).rejects.toThrow(/date/i);
  });

  it('add creates with id', async () => {
    const d = await deadliny.add({ title: 'Massivbau', date: '2026-05-15', area: 'RWTH' });
    expect(d.id).toMatch(/^ddl-/);
    expect(d.title).toBe('Massivbau');
  });

  it('add validates date format YYYY-MM-DD', async () => {
    await expect(deadliny.add({ title: 'X', date: '15.5.2026' })).rejects.toThrow(/date/i);
  });

  it('update changes fields', async () => {
    const d = await deadliny.add({ title: 'X', date: '2026-05-20' });
    const u = await deadliny.update(d.id, { title: 'Y', date: '2026-05-21' });
    expect(u.title).toBe('Y');
    expect(u.date).toBe('2026-05-21');
  });

  it('remove deletes', async () => {
    const d = await deadliny.add({ title: 'X', date: '2026-05-20' });
    await deadliny.remove(d.id);
    expect(await deadliny.list()).toEqual([]);
  });
});
```

- [ ] **Step 2: run, expect fail**

Run: `npm test -- tests/unit/deadliny.test.js`

- [ ] **Step 3: implement `src/main/services/deadliny.js`**

```javascript
const FILE = 'deadliny.json';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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

  async add({ title, date, area = null, notes = '', linkedReminderId = null }) {
    if (!title || !title.trim()) throw new Error('Deadline title is required');
    if (!date) throw new Error('Deadline date is required');
    if (!DATE_RE.test(date)) throw new Error('Deadline date must be YYYY-MM-DD');
    const deadline = {
      id: genId(),
      title: title.trim(),
      date,
      area,
      notes,
      linkedReminderId,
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

    const allowed = ['title', 'date', 'area', 'notes', 'linkedReminderId'];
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
```

- [ ] **Step 4: run, expect pass**

Run: `npm test -- tests/unit/deadliny.test.js`

- [ ] **Step 5: commit**

```bash
git add src/main/services/deadliny.js tests/unit/deadliny.test.js
git commit -m "feat(deadliny): CRUD with date validation"
```

---

### Task 10: Notes service (markdown files + frontmatter)

**Files:**
- Create: `src/main/services/notes.js`
- Create: `tests/unit/notes.test.js`

- [ ] **Step 1: napsat failing test**

```javascript
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Storage } from '../../src/main/services/storage.js';
import { Notes } from '../../src/main/services/notes.js';
import { DEFAULT_CONFIG } from '../../src/main/services/config-defaults.js';

let tmpDir, storage, notes;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cwd-notes-'));
  storage = new Storage(tmpDir);
  notes = new Notes(storage, DEFAULT_CONFIG);
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('Notes', () => {
  it('list empty initially', async () => {
    expect(await notes.list()).toEqual([]);
  });

  it('add creates markdown file with frontmatter', async () => {
    const n = await notes.add({ body: 'Hello world' });
    expect(n.id).toMatch(/\.md$/);
    expect(n.body).toBe('Hello world');
    expect(n.area).toBe(null);

    const fileContent = await storage.readText(`notes/${n.id}`);
    expect(fileContent).toContain('---');
    expect(fileContent).toContain('Hello world');
  });

  it('auto-detects area from content when not provided', async () => {
    const n = await notes.add({ body: 'Massivbau zkouška za týden' });
    expect(n.area).toBe('RWTH');
  });

  it('respects explicit area over detection', async () => {
    const n = await notes.add({ body: 'Massivbau text', area: 'Osobni' });
    expect(n.area).toBe('Osobni');
  });

  it('title falls back to first line', async () => {
    const n = await notes.add({ body: 'První řádek\ndruhý řádek' });
    expect(n.title).toBe('První řádek');
  });

  it('extracts hashtag tags', async () => {
    const n = await notes.add({ body: 'něco #zkouška #TODO ahoj' });
    expect(n.tags).toEqual(expect.arrayContaining(['#zkouška', '#TODO']));
  });

  it('list returns notes sorted by created desc', async () => {
    await notes.add({ body: 'A' });
    await new Promise(r => setTimeout(r, 5));
    await notes.add({ body: 'B' });
    const list = await notes.list();
    expect(list[0].body).toBe('B');
    expect(list[1].body).toBe('A');
  });

  it('update changes body and area', async () => {
    const n = await notes.add({ body: 'A' });
    const u = await notes.update(n.id, { body: 'B', area: 'Invest' });
    expect(u.body).toBe('B');
    expect(u.area).toBe('Invest');
  });

  it('remove deletes file', async () => {
    const n = await notes.add({ body: 'A' });
    await notes.remove(n.id);
    expect(await notes.list()).toEqual([]);
  });

  it('groupByArea returns map area→notes', async () => {
    await notes.add({ body: 'Massivbau' });
    await notes.add({ body: 'něco bez oblasti random text' });
    const grouped = await notes.groupByArea();
    expect(grouped.RWTH).toHaveLength(1);
    expect(grouped['_none']).toHaveLength(1);
  });
});
```

- [ ] **Step 2: run, expect fail**

Run: `npm test -- tests/unit/notes.test.js`

- [ ] **Step 3: implement `src/main/services/notes.js`**

```javascript
import yaml from 'js-yaml';
import { detectArea } from './area-detection.js';

function nowIso() {
  return new Date().toISOString();
}

function timestampSlug(iso, body) {
  const date = iso.slice(0, 10);
  const time = iso.slice(11, 16).replace(':', '');
  const firstLine = (body || '').split('\n')[0].toLowerCase()
    .replace(/[^a-z0-9čďéěíňóřšťúůýž ]+/gi, '').trim()
    .replace(/\s+/g, '-').slice(0, 30);
  return `${date}-${time}${firstLine ? '-' + firstLine : ''}.md`;
}

function extractTags(text) {
  const matches = [...(text || '').matchAll(/#[\wčďéěíňóřšťúůýž]+/giu)];
  return [...new Set(matches.map(m => m[0]))];
}

function buildFrontmatter(meta) {
  return `---\n${yaml.dump(meta, { lineWidth: -1 }).trim()}\n---\n\n`;
}

function parseFile(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: text };
  return { meta: yaml.load(m[1]) || {}, body: m[2] };
}

export class Notes {
  constructor(storage, config) {
    this.storage = storage;
    this.config = config;
    this.subdir = 'notes';
  }

  _detectArea(body) {
    const keywords = this.config.areaKeywords;
    const validAreas = this.config.areas.map(a => a.key);
    return detectArea(body, keywords, validAreas);
  }

  async add({ body, area, title }) {
    const created = nowIso();
    const effectiveArea = area !== undefined ? area : this._detectArea(body);
    const firstLine = (body || '').split('\n')[0].trim();
    const effectiveTitle = title || firstLine || '(bez názvu)';
    const tags = extractTags(body);
    const id = timestampSlug(created, body);

    const meta = {
      created,
      updated: created,
      area: effectiveArea,
      title: effectiveTitle,
      tags,
    };
    const fileContent = buildFrontmatter(meta) + (body || '');
    await this.storage.writeText(`${this.subdir}/${id}`, fileContent);
    return { id, ...meta, body: body || '' };
  }

  async list() {
    const files = (await this.storage.listFiles(this.subdir)).filter(f => f.endsWith('.md'));
    const result = [];
    for (const file of files) {
      const text = await this.storage.readText(`${this.subdir}/${file}`);
      const { meta, body } = parseFile(text);
      result.push({ id: file, ...meta, body });
    }
    result.sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')));
    return result;
  }

  async update(id, patch) {
    const text = await this.storage.readText(`${this.subdir}/${id}`);
    const { meta, body } = parseFile(text);
    const nextBody = patch.body !== undefined ? patch.body : body;
    const nextMeta = {
      ...meta,
      updated: nowIso(),
      area: patch.area !== undefined ? patch.area : meta.area,
      title: patch.title !== undefined ? patch.title : meta.title,
      tags: extractTags(nextBody),
    };
    const fileContent = buildFrontmatter(nextMeta) + nextBody;
    await this.storage.writeText(`${this.subdir}/${id}`, fileContent);
    return { id, ...nextMeta, body: nextBody };
  }

  async remove(id) {
    await this.storage.deleteFile(`${this.subdir}/${id}`);
  }

  async groupByArea() {
    const all = await this.list();
    const grouped = { _none: [] };
    for (const area of this.config.areas) grouped[area.key] = [];
    for (const note of all) {
      const key = note.area && grouped[note.area] ? note.area : '_none';
      grouped[key].push(note);
    }
    return grouped;
  }
}
```

- [ ] **Step 4: run, expect pass**

Run: `npm test -- tests/unit/notes.test.js`

- [ ] **Step 5: commit**

```bash
git add src/main/services/notes.js tests/unit/notes.test.js
git commit -m "feat(notes): markdown notes with frontmatter, auto-area detection, grouping"
```

---

## Phase 3 — IPC Layer

Cíl: Vystavit služby do rendereru přes contextBridge. Bootstrapping všech services při startu.

### Task 11: Service bootstrap + IPC registration

**Files:**
- Modify: `src/main/index.js`
- Create: `src/main/ipc.js`
- Modify: `src/preload/index.js`

- [ ] **Step 1: napsat `src/main/ipc.js`**

```javascript
import { ipcMain } from 'electron';

export function registerIpc({ reminders, deadliny, notes, config }) {
  ipcMain.handle('reminders:list',   () => reminders.list());
  ipcMain.handle('reminders:add',    (_e, data) => reminders.add(data));
  ipcMain.handle('reminders:update', (_e, id, patch) => reminders.update(id, patch));
  ipcMain.handle('reminders:remove', (_e, id) => reminders.remove(id));

  ipcMain.handle('deadliny:list',   () => deadliny.list());
  ipcMain.handle('deadliny:add',    (_e, data) => deadliny.add(data));
  ipcMain.handle('deadliny:update', (_e, id, patch) => deadliny.update(id, patch));
  ipcMain.handle('deadliny:remove', (_e, id) => deadliny.remove(id));

  ipcMain.handle('notes:list',          () => notes.list());
  ipcMain.handle('notes:groupByArea',   () => notes.groupByArea());
  ipcMain.handle('notes:add',           (_e, data) => notes.add(data));
  ipcMain.handle('notes:update',        (_e, id, patch) => notes.update(id, patch));
  ipcMain.handle('notes:remove',        (_e, id) => notes.remove(id));

  ipcMain.handle('config:load', () => config.load());
  ipcMain.handle('config:save', (_e, cfg) => config.save(cfg));
}
```

- [ ] **Step 2: rewrite `src/main/index.js` to bootstrap services**

```javascript
import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveDataDir } from './paths.js';
import { Storage } from './services/storage.js';
import { Config } from './services/config.js';
import { Reminders } from './services/reminders.js';
import { Deadliny } from './services/deadliny.js';
import { Notes } from './services/notes.js';
import { registerIpc } from './ipc.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow;

async function bootstrap() {
  const dataDir = resolveDataDir();
  const storage = new Storage(dataDir);
  await storage.ensureDataDir();
  const config = new Config(storage);
  const cfg = await config.load();

  const reminders = new Reminders(storage);
  const deadliny = new Deadliny(storage);
  const notes = new Notes(storage, cfg);

  registerIpc({ reminders, deadliny, notes, config });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200, height: 800, minWidth: 900, minHeight: 600,
    title: 'Cowork Dashboard',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true, nodeIntegration: false,
    },
  });
  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

app.whenReady().then(async () => {
  await bootstrap();
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
```

- [ ] **Step 3: rewrite `src/preload/index.js` to expose API**

```javascript
const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('api', {
  reminders: {
    list:   ()         => invoke('reminders:list'),
    add:    (data)     => invoke('reminders:add', data),
    update: (id, patch) => invoke('reminders:update', id, patch),
    remove: (id)       => invoke('reminders:remove', id),
  },
  deadliny: {
    list:   ()         => invoke('deadliny:list'),
    add:    (data)     => invoke('deadliny:add', data),
    update: (id, patch) => invoke('deadliny:update', id, patch),
    remove: (id)       => invoke('deadliny:remove', id),
  },
  notes: {
    list:        ()         => invoke('notes:list'),
    groupByArea: ()         => invoke('notes:groupByArea'),
    add:         (data)     => invoke('notes:add', data),
    update:      (id, patch) => invoke('notes:update', id, patch),
    remove:      (id)       => invoke('notes:remove', id),
  },
  config: {
    load: () => invoke('config:load'),
    save: (cfg) => invoke('config:save', cfg),
  },
});
```

- [ ] **Step 4: smoke test — spustit dev, ověřit že okno se otevře**

Run: `npm run dev`
Expected: Okno se otevře. V DevTools console (View → Toggle Developer Tools): `await window.api.reminders.list()` vrátí `[]`. Cmd+Q.

- [ ] **Step 5: commit**

```bash
git add src/main/index.js src/main/ipc.js src/preload/index.js
git commit -m "feat(ipc): bootstrap services and expose api via contextBridge"
```

---

## Phase 4 — Renderer Shell

Cíl: HTML/CSS scaffolding, top nav, router pro view switching, modal komponenta.

### Task 12: HTML shell + base CSS

**Files:**
- Modify: `src/renderer/index.html`
- Create: `src/renderer/css/reset.css`
- Create: `src/renderer/css/app.css`

- [ ] **Step 1: napsat `src/renderer/css/reset.css`**

```css
*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; height: 100%; }
body {
  font-family: -apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif;
  font-size: 14px; line-height: 1.5; color: #1e293b; background: #f8fafc;
}
button, input, select, textarea { font: inherit; color: inherit; }
button { cursor: pointer; }
a { color: #2563eb; text-decoration: none; }
ul { list-style: none; padding: 0; margin: 0; }
```

- [ ] **Step 2: napsat `src/renderer/css/app.css`**

```css
.app { display: flex; flex-direction: column; height: 100%; }

.nav {
  display: flex; align-items: center; gap: 24px;
  padding: 12px 24px; background: white; border-bottom: 1px solid #e5e7eb;
}
.nav__tab {
  background: none; border: none; padding: 6px 10px; border-radius: 6px;
  color: #64748b; font-size: 14px;
}
.nav__tab.is-active { background: #dbeafe; color: #1d4ed8; font-weight: 600; }
.nav__date { margin-left: auto; color: #64748b; font-size: 13px; }

.view { flex: 1; overflow: auto; padding: 20px 24px; }

.btn {
  background: #2563eb; color: white; border: none; padding: 6px 12px;
  border-radius: 6px; font-size: 13px;
}
.btn--ghost { background: transparent; color: #64748b; border: 1px solid #cbd5e1; }
.btn--danger { background: #dc2626; }

.input, .select {
  border: 1px solid #cbd5e1; padding: 6px 8px; border-radius: 6px;
  background: white;
}

.card { background: white; border: 1px solid #e5e7eb; border-radius: 8px; padding: 12px; }
.card + .card { margin-top: 8px; }

.modal-backdrop {
  position: fixed; inset: 0; background: rgba(15, 23, 42, 0.5);
  display: flex; align-items: center; justify-content: center; z-index: 50;
}
.modal {
  background: white; border-radius: 12px; padding: 20px; max-width: 600px; width: 90%;
  max-height: 90vh; overflow: auto;
}
.modal__title { margin: 0 0 12px 0; }
.modal__row { display: flex; gap: 8px; margin-bottom: 10px; align-items: center; }
.modal__row label { min-width: 80px; color: #64748b; font-size: 13px; }
.modal__row .input, .modal__row .select { flex: 1; }
.modal__actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }

.urgency-red    { color: #991b1b; background: #fee2e2; }
.urgency-yellow { color: #92400e; background: #fef3c7; }
.urgency-green  { color: #166534; background: #dcfce7; }
.urgency-overdue{ color: white;   background: #dc2626; }
.urgency-none   { color: #475569; background: #f1f5f9; }
.urgency-stripe { border-left: 4px solid currentColor; }

.empty {
  padding: 40px; text-align: center; color: #94a3b8; font-style: italic;
}

.toast {
  position: fixed; bottom: 20px; right: 20px; background: #1e293b; color: white;
  padding: 10px 16px; border-radius: 8px; z-index: 100;
}
```

- [ ] **Step 3: rewrite `src/renderer/index.html`**

```html
<!DOCTYPE html>
<html lang="cs">
<head>
  <meta charset="UTF-8">
  <title>Cowork Dashboard</title>
  <link rel="stylesheet" href="css/reset.css">
  <link rel="stylesheet" href="css/app.css">
</head>
<body>
  <div class="app">
    <nav class="nav" id="nav"></nav>
    <main class="view" id="view"></main>
  </div>

  <script src="vendor/sortable.min.js"></script>
  <script type="module" src="js/app.js"></script>
</body>
</html>
```

- [ ] **Step 4: zkopírovat sortable.min.js do vendor/**

```bash
mkdir -p "src/renderer/vendor"
cp node_modules/sortablejs/Sortable.min.js src/renderer/vendor/sortable.min.js
```

- [ ] **Step 5: commit**

```bash
git add src/renderer/css src/renderer/index.html src/renderer/vendor
git commit -m "feat(renderer): HTML shell + base CSS + vendored sortable"
```

---

### Task 13: Router + Nav component + State store

**Files:**
- Create: `src/renderer/js/app.js`
- Create: `src/renderer/js/router.js`
- Create: `src/renderer/js/components/nav.js`
- Create: `src/renderer/js/state.js`

- [ ] **Step 1: napsat `src/renderer/js/state.js`**

```javascript
export const state = {
  config: null,
  reminders: [],
  deadliny: [],
  notes: [],
  notesGrouped: { _none: [] },
  currentView: 'dashboard',
  filters: { area: 'all' },
  todayIso: new Date().toISOString().slice(0, 10),
};

const listeners = new Set();

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notify() {
  for (const fn of listeners) fn(state);
}

export async function refreshAll() {
  state.config = await window.api.config.load();
  state.reminders = await window.api.reminders.list();
  state.deadliny = await window.api.deadliny.list();
  state.notes = await window.api.notes.list();
  state.notesGrouped = await window.api.notes.groupByArea();
  notify();
}
```

- [ ] **Step 2: napsat `src/renderer/js/router.js`**

```javascript
import { state, notify } from './state.js';

const routes = {};

export function registerRoute(name, render) {
  routes[name] = render;
}

export function navigate(name) {
  state.currentView = name;
  notify();
  const root = document.getElementById('view');
  root.innerHTML = '';
  if (routes[name]) routes[name](root);
}
```

- [ ] **Step 3: napsat `src/renderer/js/components/nav.js`**

```javascript
import { navigate } from '../router.js';
import { state, subscribe } from '../state.js';

const TABS = [
  { key: 'dashboard', label: '📊 Dashboard' },
  { key: 'reminders', label: '📋 Reminders' },
  { key: 'deadliny',  label: '📅 Deadliny' },
  { key: 'notes',     label: '📝 Poznámky' },
];

function formatDateCs(iso) {
  const d = new Date(iso + 'T00:00:00');
  const days = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];
  const months = ['ledna', 'února', 'března', 'dubna', 'května', 'června', 'července', 'srpna', 'září', 'října', 'listopadu', 'prosince'];
  return `${days[d.getDay()]} ${d.getDate()}. ${months[d.getMonth()]} ${d.getFullYear()}`;
}

export function renderNav() {
  const nav = document.getElementById('nav');
  const render = () => {
    nav.innerHTML = '';
    for (const tab of TABS) {
      const btn = document.createElement('button');
      btn.className = 'nav__tab' + (state.currentView === tab.key ? ' is-active' : '');
      btn.textContent = tab.label;
      btn.addEventListener('click', () => navigate(tab.key));
      nav.appendChild(btn);
    }
    const date = document.createElement('span');
    date.className = 'nav__date';
    date.textContent = '🗓 ' + formatDateCs(state.todayIso);
    nav.appendChild(date);
  };
  render();
  subscribe(render);
}
```

- [ ] **Step 4: napsat `src/renderer/js/app.js`**

```javascript
import { refreshAll } from './state.js';
import { renderNav } from './components/nav.js';
import { registerRoute, navigate } from './router.js';

const placeholder = (name) => (root) => {
  root.innerHTML = `<div class="empty">View <b>${name}</b> ještě není implementován</div>`;
};

registerRoute('dashboard', placeholder('Dashboard'));
registerRoute('reminders', placeholder('Reminders'));
registerRoute('deadliny',  placeholder('Deadliny'));
registerRoute('notes',     placeholder('Poznámky'));

(async () => {
  await refreshAll();
  renderNav();
  navigate('dashboard');
})();
```

- [ ] **Step 5: smoke test**

Run: `npm run dev`
Expected: Otevře okno, nahoře 4 taby (Dashboard / Reminders / Deadliny / Poznámky) + dnešní datum vpravo. Klikání na tab přepíná aktivní stav. V hlavní oblasti placeholder text.

- [ ] **Step 6: commit**

```bash
git add src/renderer/js
git commit -m "feat(renderer): router, nav with tabs, central state store"
```

---

### Task 14: Modal component + toast helper

**Files:**
- Create: `src/renderer/js/components/modal.js`
- Create: `src/renderer/js/components/toast.js`

- [ ] **Step 1: napsat `src/renderer/js/components/modal.js`**

```javascript
export function openModal({ title, body, onSubmit, submitLabel = 'Uložit', onDelete = null }) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';

  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.innerHTML = `<h3 class="modal__title">${title}</h3>`;

  const bodyContainer = document.createElement('div');
  if (typeof body === 'string') bodyContainer.innerHTML = body;
  else bodyContainer.appendChild(body);
  modal.appendChild(bodyContainer);

  const actions = document.createElement('div');
  actions.className = 'modal__actions';
  actions.innerHTML = `
    ${onDelete ? '<button class="btn btn--danger" data-action="delete">Smazat</button>' : ''}
    <button class="btn btn--ghost" data-action="cancel">Zrušit</button>
    <button class="btn" data-action="submit">${submitLabel}</button>
  `;
  modal.appendChild(actions);

  const close = () => backdrop.remove();
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
  actions.querySelector('[data-action="cancel"]').addEventListener('click', close);
  actions.querySelector('[data-action="submit"]').addEventListener('click', async () => {
    try {
      await onSubmit(modal);
      close();
    } catch (err) {
      alert('Chyba: ' + err.message);
    }
  });
  if (onDelete) {
    actions.querySelector('[data-action="delete"]').addEventListener('click', async () => {
      if (confirm('Opravdu smazat?')) {
        await onDelete();
        close();
      }
    });
  }

  document.addEventListener('keydown', function escHandler(e) {
    if (e.key === 'Escape') { close(); document.removeEventListener('keydown', escHandler); }
  });

  backdrop.appendChild(modal);
  document.body.appendChild(backdrop);
  return { modal, close };
}
```

- [ ] **Step 2: napsat `src/renderer/js/components/toast.js`**

```javascript
export function toast(message, duration = 2500) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), duration);
}
```

- [ ] **Step 3: commit**

```bash
git add src/renderer/js/components/modal.js src/renderer/js/components/toast.js
git commit -m "feat(renderer): modal and toast components"
```

---

## Phase 5 — Reminders View (Kanban)

Cíl: Plně funkční Kanban — render 3 sloupců, add bar, filter, drag-drop, edit/delete modal, archiv done >30d.

### Task 15: Reminders view — render kanban (read-only)

**Files:**
- Create: `src/renderer/js/views/reminders.js`
- Create: `src/renderer/css/kanban.css`
- Modify: `src/renderer/index.html` (link CSS)
- Modify: `src/renderer/js/app.js` (register route)

- [ ] **Step 1: napsat `src/renderer/css/kanban.css`**

```css
.kanban__topbar {
  display: flex; gap: 8px; margin-bottom: 12px; align-items: center;
}
.kanban__topbar .input { flex: 1; }

.kanban__filters {
  display: flex; gap: 6px; margin-bottom: 16px; flex-wrap: wrap;
}
.chip {
  padding: 4px 10px; border-radius: 12px; border: 1px solid #cbd5e1;
  font-size: 12px; background: white; cursor: pointer;
}
.chip.is-active { background: #e0e7ff; color: #3730a3; border-color: #c7d2fe; }

.kanban__cols {
  display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px;
}
.kanban__col {
  background: #f1f5f9; border-radius: 8px; padding: 10px; min-height: 200px;
}
.kanban__col--doing { background: #fef3c7; }
.kanban__col--done  { background: #dcfce7; }
.kanban__col-header {
  display: flex; justify-content: space-between; margin-bottom: 8px;
  font-weight: 600; font-size: 13px;
}

.reminder-card {
  background: white; border-radius: 6px; padding: 8px 10px;
  margin-bottom: 6px; cursor: grab; border-left: 3px solid #94a3b8;
  font-size: 13px;
}
.reminder-card[data-urgency="red"]    { border-left-color: #dc2626; }
.reminder-card[data-urgency="yellow"] { border-left-color: #f59e0b; }
.reminder-card[data-urgency="green"]  { border-left-color: #10b981; }
.reminder-card[data-urgency="overdue"]{ border-left-color: #991b1b; background: #fef2f2; }
.reminder-card.done { opacity: 0.6; }
.reminder-card.done .reminder-card__title { text-decoration: line-through; }
.reminder-card__title { font-weight: 600; margin-bottom: 4px; }
.reminder-card__meta {
  display: flex; justify-content: space-between; font-size: 11px; color: #64748b;
}
```

- [ ] **Step 2: napsat `src/renderer/js/views/reminders.js`**

```javascript
import { state, refreshAll, subscribe } from '../state.js';
import { openModal } from '../components/modal.js';
import { toast } from '../components/toast.js';

function calcUrgency(deadline, today, thresholds) {
  if (!deadline) return 'none';
  const days = Math.round((new Date(deadline + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86_400_000);
  if (days < 0) return 'overdue';
  if (days <= thresholds.red) return 'red';
  if (days <= thresholds.yellow) return 'yellow';
  if (days <= thresholds.green) return 'green';
  return 'none';
}

function findArea(key, areas) { return areas.find(a => a.key === key); }

function renderCard(r, areas, thresholds, today) {
  const urgency = calcUrgency(r.deadline, today, thresholds);
  const area = findArea(r.area, areas);
  const card = document.createElement('div');
  card.className = 'reminder-card' + (r.status === 'done' ? ' done' : '');
  card.dataset.id = r.id;
  card.dataset.urgency = urgency;
  card.innerHTML = `
    <div class="reminder-card__title">${escapeHtml(r.title)}</div>
    <div class="reminder-card__meta">
      <span>${area ? area.label : ''}</span>
      <span>${r.deadline ? formatDeadline(r.deadline, today) : ''}</span>
    </div>
  `;
  return card;
}

function formatDeadline(deadline, today) {
  const days = Math.round((new Date(deadline + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86_400_000);
  if (days === 0) return 'dnes';
  if (days === 1) return 'zítra';
  if (days < 0) return `prošlo o ${-days}d`;
  if (days < 7) return `za ${days}d`;
  return deadline;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

export function renderReminders(root) {
  const { reminders, config, todayIso, filters } = state;
  const areas = config.areas;
  const thresholds = config.urgencyThresholds;

  const filtered = filters.area === 'all'
    ? reminders
    : reminders.filter(r => r.area === filters.area);

  root.innerHTML = `
    <div class="kanban">
      <div class="kanban__topbar">
        <input class="input" id="rem-title" placeholder="+ nová reminder (Enter)">
        <select class="select" id="rem-area">
          <option value="">📌 Bez oblasti</option>
          ${areas.map(a => `<option value="${a.key}">${a.label}</option>`).join('')}
        </select>
        <input class="input" type="date" id="rem-date" style="max-width:160px">
        <button class="btn" id="rem-add">Přidat</button>
      </div>
      <div class="kanban__filters" id="rem-filters"></div>
      <div class="kanban__cols">
        <div class="kanban__col" data-status="todo"><div class="kanban__col-header"><span>📥 To Do</span><span data-count></span></div><div data-list></div></div>
        <div class="kanban__col kanban__col--doing" data-status="doing"><div class="kanban__col-header"><span>🔄 Doing</span><span data-count></span></div><div data-list></div></div>
        <div class="kanban__col kanban__col--done" data-status="done"><div class="kanban__col-header"><span>✅ Done</span><span data-count></span></div><div data-list></div></div>
      </div>
    </div>
  `;

  const filtersEl = root.querySelector('#rem-filters');
  const allChip = document.createElement('span');
  allChip.className = 'chip' + (filters.area === 'all' ? ' is-active' : '');
  allChip.textContent = 'Vše';
  allChip.addEventListener('click', () => { state.filters.area = 'all'; renderReminders(root); });
  filtersEl.appendChild(allChip);
  for (const a of areas) {
    const chip = document.createElement('span');
    chip.className = 'chip' + (filters.area === a.key ? ' is-active' : '');
    chip.textContent = a.label;
    chip.addEventListener('click', () => { state.filters.area = a.key; renderReminders(root); });
    filtersEl.appendChild(chip);
  }

  for (const colEl of root.querySelectorAll('.kanban__col')) {
    const status = colEl.dataset.status;
    let items = filtered.filter(r => r.status === status);
    if (status === 'done') {
      const cutoff = Date.now() - 30 * 86_400_000;
      items = items.filter(r => !r.completedAt || new Date(r.completedAt).getTime() > cutoff);
    }
    items.sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));
    colEl.querySelector('[data-count]').textContent = items.length;
    const list = colEl.querySelector('[data-list]');
    for (const r of items) list.appendChild(renderCard(r, areas, thresholds, todayIso));
  }
}
```

- [ ] **Step 3: link CSS in index.html**

```html
  <link rel="stylesheet" href="css/reset.css">
  <link rel="stylesheet" href="css/app.css">
  <link rel="stylesheet" href="css/kanban.css">
```

- [ ] **Step 4: register route in `app.js`**

```javascript
import { refreshAll } from './state.js';
import { renderNav } from './components/nav.js';
import { registerRoute, navigate } from './router.js';
import { renderReminders } from './views/reminders.js';

const placeholder = (name) => (root) => {
  root.innerHTML = `<div class="empty">View <b>${name}</b> ještě není implementován</div>`;
};

registerRoute('dashboard', placeholder('Dashboard'));
registerRoute('reminders', renderReminders);
registerRoute('deadliny',  placeholder('Deadliny'));
registerRoute('notes',     placeholder('Poznámky'));

(async () => {
  await refreshAll();
  renderNav();
  navigate('dashboard');
})();
```

- [ ] **Step 5: smoke test**

Run: `npm run dev`
Klik na "Reminders" tab. V DevTools console:
```javascript
await window.api.reminders.add({ title: 'Test 1', area: 'RWTH', deadline: '2026-05-20' });
await window.api.reminders.add({ title: 'Test 2', deadline: '2026-05-15' });
```
Zavři okno, otevři znova. Měly by se ukázat 2 kartičky v To Do sloupci.

- [ ] **Step 6: commit**

```bash
git add src/renderer/css/kanban.css src/renderer/js/views/reminders.js src/renderer/index.html src/renderer/js/app.js
git commit -m "feat(reminders-view): render kanban columns with filters and urgency colors"
```

---

### Task 16: Reminders — add via topbar form

**Files:**
- Modify: `src/renderer/js/views/reminders.js`

- [ ] **Step 1: do `renderReminders` přidat handler na "Přidat" button a Enter v inputu**

Na konec funkce `renderReminders` přidej:

```javascript
  async function addFromForm() {
    const titleEl = root.querySelector('#rem-title');
    const areaEl = root.querySelector('#rem-area');
    const dateEl = root.querySelector('#rem-date');
    const title = titleEl.value.trim();
    if (!title) return;
    try {
      await window.api.reminders.add({
        title,
        area: areaEl.value || null,
        deadline: dateEl.value || null,
      });
      titleEl.value = '';
      dateEl.value = '';
      await refreshAll();
      renderReminders(root);
      toast('Přidáno');
    } catch (err) {
      alert(err.message);
    }
  }
  root.querySelector('#rem-add').addEventListener('click', addFromForm);
  root.querySelector('#rem-title').addEventListener('keydown', e => {
    if (e.key === 'Enter') addFromForm();
  });
```

- [ ] **Step 2: smoke test**

Run: `npm run dev`
Reminders tab → napsat "Nová položka" + Enter. Mělo by se objevit v To Do sloupci.

- [ ] **Step 3: commit**

```bash
git add src/renderer/js/views/reminders.js
git commit -m "feat(reminders-view): add reminder via topbar form"
```

---

### Task 17: Reminders — drag-drop via Sortable.js

**Files:**
- Modify: `src/renderer/js/views/reminders.js`

- [ ] **Step 1: do `renderReminders` přidat Sortable init**

Na konec funkce, po render všech sloupců:

```javascript
  for (const colEl of root.querySelectorAll('.kanban__col')) {
    const list = colEl.querySelector('[data-list]');
    Sortable.create(list, {
      group: 'kanban',
      animation: 150,
      onEnd: async (evt) => {
        const id = evt.item.dataset.id;
        const newStatus = evt.to.closest('.kanban__col').dataset.status;
        try {
          await window.api.reminders.update(id, { status: newStatus });
          await refreshAll();
          renderReminders(root);
        } catch (err) {
          alert('Chyba: ' + err.message);
          await refreshAll();
          renderReminders(root);
        }
      },
    });
  }
```

- [ ] **Step 2: smoke test**

Run: `npm run dev`
Přidej 1 reminder, přetáhni z To Do do Doing. Měl by zůstat v Doing po reloadu okna.

- [ ] **Step 3: commit**

```bash
git add src/renderer/js/views/reminders.js
git commit -m "feat(reminders-view): drag-drop between columns updates status"
```

---

### Task 18: Reminders — edit/delete modal

**Files:**
- Modify: `src/renderer/js/views/reminders.js`

- [ ] **Step 1: přidat openReminderModal helper + klik handler**

Před `export function renderReminders` přidej:

```javascript
function openReminderModal(reminder, areas) {
  const isNew = !reminder;
  const r = reminder || { title: '', area: null, deadline: null, status: 'todo', notes: '' };

  const body = document.createElement('div');
  body.innerHTML = `
    <div class="modal__row"><label>Název</label><input class="input" id="m-title" value="${escapeHtml(r.title)}"></div>
    <div class="modal__row"><label>Oblast</label>
      <select class="select" id="m-area">
        <option value="">📌 Bez oblasti</option>
        ${areas.map(a => `<option value="${a.key}" ${a.key === r.area ? 'selected' : ''}>${a.label}</option>`).join('')}
      </select>
    </div>
    <div class="modal__row"><label>Deadline</label><input class="input" type="date" id="m-date" value="${r.deadline || ''}"></div>
    <div class="modal__row"><label>Status</label>
      <select class="select" id="m-status">
        <option value="todo"  ${r.status === 'todo'  ? 'selected' : ''}>📥 To Do</option>
        <option value="doing" ${r.status === 'doing' ? 'selected' : ''}>🔄 Doing</option>
        <option value="done"  ${r.status === 'done'  ? 'selected' : ''}>✅ Done</option>
      </select>
    </div>
    <div class="modal__row"><label>Poznámky</label><textarea class="input" id="m-notes" rows="4">${escapeHtml(r.notes)}</textarea></div>
  `;

  return new Promise((resolve) => {
    openModal({
      title: isNew ? 'Nová reminder' : 'Upravit reminder',
      body,
      submitLabel: isNew ? 'Přidat' : 'Uložit',
      onSubmit: async (modal) => {
        const data = {
          title: modal.querySelector('#m-title').value.trim(),
          area: modal.querySelector('#m-area').value || null,
          deadline: modal.querySelector('#m-date').value || null,
          status: modal.querySelector('#m-status').value,
          notes: modal.querySelector('#m-notes').value,
        };
        if (isNew) await window.api.reminders.add(data);
        else await window.api.reminders.update(r.id, data);
        resolve('saved');
      },
      onDelete: isNew ? null : async () => {
        await window.api.reminders.remove(r.id);
        resolve('deleted');
      },
    });
  });
}
```

- [ ] **Step 2: přidat klik handler na kartičky v `renderReminders`**

V `renderReminders` po renderování karet:

```javascript
  for (const cardEl of root.querySelectorAll('.reminder-card')) {
    cardEl.addEventListener('click', async (e) => {
      if (e.target.closest('.sortable-dragging')) return;
      const id = cardEl.dataset.id;
      const r = state.reminders.find(x => x.id === id);
      if (!r) return;
      await openReminderModal(r, areas);
      await refreshAll();
      renderReminders(root);
    });
  }
```

- [ ] **Step 3: smoke test**

Run: `npm run dev`
Klik na reminder → otevře modal → změnit title, uložit → karta se přepíše. Smazat → karta zmizí.

- [ ] **Step 4: commit**

```bash
git add src/renderer/js/views/reminders.js
git commit -m "feat(reminders-view): edit/delete reminder via modal"
```

---

## Phase 6 — Deadliny View

Cíl: List deadlinů seskupený podle období (Dnes / Tento týden / Tento měsíc / Později), s add/edit/delete.

### Task 19: Deadliny view

**Files:**
- Create: `src/renderer/js/views/deadliny.js`
- Modify: `src/renderer/js/app.js`

- [ ] **Step 1: napsat `src/renderer/js/views/deadliny.js`**

```javascript
import { state, refreshAll } from '../state.js';
import { openModal } from '../components/modal.js';
import { toast } from '../components/toast.js';

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }

function daysUntil(iso, today) {
  return Math.round((new Date(iso + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86_400_000);
}

function group(deadliny, today) {
  const groups = { overdue: [], today: [], thisWeek: [], thisMonth: [], later: [] };
  for (const d of deadliny) {
    const days = daysUntil(d.date, today);
    if (days < 0) groups.overdue.push(d);
    else if (days === 0) groups.today.push(d);
    else if (days <= 7) groups.thisWeek.push(d);
    else if (days <= 30) groups.thisMonth.push(d);
    else groups.later.push(d);
  }
  for (const k of Object.keys(groups)) groups[k].sort((a, b) => a.date.localeCompare(b.date));
  return groups;
}

const GROUP_LABELS = {
  overdue:   '⚠ Prošlé',
  today:     '🔴 Dnes',
  thisWeek:  '🟡 Tento týden',
  thisMonth: '🟢 Tento měsíc',
  later:     '⚪ Později',
};

function openDeadlineModal(deadline, areas) {
  const isNew = !deadline;
  const d = deadline || { title: '', date: '', area: null, notes: '' };
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="modal__row"><label>Název</label><input class="input" id="d-title" value="${escapeHtml(d.title)}"></div>
    <div class="modal__row"><label>Datum</label><input class="input" type="date" id="d-date" value="${d.date}"></div>
    <div class="modal__row"><label>Oblast</label>
      <select class="select" id="d-area">
        <option value="">📌 Bez oblasti</option>
        ${areas.map(a => `<option value="${a.key}" ${a.key === d.area ? 'selected' : ''}>${a.label}</option>`).join('')}
      </select>
    </div>
    <div class="modal__row"><label>Poznámky</label><textarea class="input" id="d-notes" rows="3">${escapeHtml(d.notes || '')}</textarea></div>
  `;
  return new Promise((resolve) => {
    openModal({
      title: isNew ? 'Nový deadline' : 'Upravit deadline',
      body,
      submitLabel: isNew ? 'Přidat' : 'Uložit',
      onSubmit: async (modal) => {
        const data = {
          title: modal.querySelector('#d-title').value.trim(),
          date: modal.querySelector('#d-date').value,
          area: modal.querySelector('#d-area').value || null,
          notes: modal.querySelector('#d-notes').value,
        };
        if (isNew) await window.api.deadliny.add(data);
        else await window.api.deadliny.update(d.id, data);
        resolve('saved');
      },
      onDelete: isNew ? null : async () => {
        await window.api.deadliny.remove(d.id);
        resolve('deleted');
      },
    });
  });
}

export function renderDeadliny(root) {
  const { deadliny, config, todayIso } = state;
  const areas = config.areas;
  const groups = group(deadliny, todayIso);

  root.innerHTML = `
    <div style="display:flex;justify-content:space-between;margin-bottom:12px">
      <h2 style="margin:0">Deadliny</h2>
      <button class="btn" id="d-new">+ Nový deadline</button>
    </div>
    <div id="d-groups"></div>
  `;

  const container = root.querySelector('#d-groups');
  let totalShown = 0;
  for (const [key, label] of Object.entries(GROUP_LABELS)) {
    const items = groups[key];
    if (!items.length) continue;
    totalShown += items.length;
    const section = document.createElement('section');
    section.style.marginBottom = '20px';
    section.innerHTML = `<h3 style="font-size:14px;color:#475569;margin:0 0 8px 0">${label} (${items.length})</h3>`;
    for (const d of items) {
      const area = areas.find(a => a.key === d.area);
      const days = daysUntil(d.date, todayIso);
      const card = document.createElement('div');
      card.className = 'card';
      card.style.borderLeft = '4px solid ' + (days < 0 ? '#991b1b' : days <= 1 ? '#dc2626' : days <= 7 ? '#f59e0b' : days <= 30 ? '#10b981' : '#94a3b8');
      card.style.cursor = 'pointer';
      card.innerHTML = `
        <div style="display:flex;justify-content:space-between">
          <strong>${escapeHtml(d.title)}</strong>
          <span style="color:#64748b;font-size:12px">${d.date} · ${days < 0 ? `prošlo o ${-days}d` : days === 0 ? 'dnes' : `za ${days}d`}</span>
        </div>
        ${area ? `<div style="font-size:12px;color:#64748b;margin-top:4px">${area.label}</div>` : ''}
        ${d.notes ? `<div style="font-size:12px;margin-top:6px">${escapeHtml(d.notes)}</div>` : ''}
      `;
      card.addEventListener('click', async () => {
        await openDeadlineModal(d, areas);
        await refreshAll();
        renderDeadliny(root);
      });
      section.appendChild(card);
    }
    container.appendChild(section);
  }
  if (totalShown === 0) {
    container.innerHTML = '<div class="empty">Žádné deadliny. Klikni na "+ Nový deadline".</div>';
  }

  root.querySelector('#d-new').addEventListener('click', async () => {
    await openDeadlineModal(null, areas);
    await refreshAll();
    renderDeadliny(root);
  });
}
```

- [ ] **Step 2: registrovat route v `app.js`**

Změň import a registraci:

```javascript
import { renderDeadliny } from './views/deadliny.js';
// ...
registerRoute('deadliny',  renderDeadliny);
```

- [ ] **Step 3: smoke test**

Run: `npm run dev`
Deadliny tab → "+ Nový deadline" → vyplnit, uložit → objeví se v adekvátní skupině. Klik na kartu → upravit → uložit.

- [ ] **Step 4: commit**

```bash
git add src/renderer/js/views/deadliny.js src/renderer/js/app.js
git commit -m "feat(deadliny-view): grouped list with add/edit/delete"
```

---

## Phase 7 — Notes View

Cíl: Plnohodnotné poznámky — 2 módy (by area / chronologicky), add/edit/delete, full editor modal, fulltext filter.

### Task 20: Notes view — by area / chronological tabs

**Files:**
- Create: `src/renderer/js/views/notes.js`
- Modify: `src/renderer/js/app.js`

- [ ] **Step 1: napsat `src/renderer/js/views/notes.js`**

```javascript
import { state, refreshAll } from '../state.js';
import { openModal } from '../components/modal.js';
import { toast } from '../components/toast.js';

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }

function preview(body) {
  return (body || '').replace(/\n/g, ' ').slice(0, 120);
}

function fmtDate(iso) {
  if (!iso) return '';
  return iso.slice(0, 10);
}

let viewMode = 'byArea';
let searchQuery = '';

function openNoteModal(note, areas) {
  const isNew = !note;
  const n = note || { body: '', area: null, title: '' };
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="modal__row"><label>Oblast</label>
      <select class="select" id="n-area">
        <option value="">📌 Bez oblasti</option>
        ${areas.map(a => `<option value="${a.key}" ${a.key === n.area ? 'selected' : ''}>${a.label}</option>`).join('')}
      </select>
    </div>
    <div class="modal__row" style="flex-direction:column;align-items:stretch">
      <textarea class="input" id="n-body" rows="14" style="font-family:'SF Mono',Menlo,monospace;font-size:13px" placeholder="Markdown, [[wikilinks]], #hashtags...">${escapeHtml(n.body)}</textarea>
    </div>
  `;
  return new Promise((resolve) => {
    openModal({
      title: isNew ? 'Nová poznámka' : 'Upravit poznámku',
      body,
      submitLabel: isNew ? 'Přidat' : 'Uložit',
      onSubmit: async (modal) => {
        const data = {
          body: modal.querySelector('#n-body').value,
          area: modal.querySelector('#n-area').value || null,
        };
        if (isNew) await window.api.notes.add(data);
        else await window.api.notes.update(n.id, data);
        resolve('saved');
      },
      onDelete: isNew ? null : async () => {
        await window.api.notes.remove(n.id);
        resolve('deleted');
      },
    });
  });
}

function noteCard(note, areas) {
  const area = areas.find(a => a.key === note.area);
  const card = document.createElement('div');
  card.className = 'card';
  card.style.cursor = 'pointer';
  card.innerHTML = `
    <div style="display:flex;justify-content:space-between">
      <strong>${escapeHtml(note.title || '(bez názvu)')}</strong>
      <span style="color:#64748b;font-size:11px">${fmtDate(note.created)}</span>
    </div>
    <div style="color:#475569;font-size:12px;margin-top:4px">${escapeHtml(preview(note.body))}</div>
    <div style="margin-top:6px;display:flex;gap:6px">
      ${area ? `<span style="font-size:11px;color:#64748b">${area.label}</span>` : ''}
      ${(note.tags || []).map(t => `<span style="font-size:11px;color:#3730a3;background:#e0e7ff;padding:1px 6px;border-radius:8px">${escapeHtml(t)}</span>`).join('')}
    </div>
  `;
  card.addEventListener('click', async () => {
    await openNoteModal(note, areas);
    await refreshAll();
    renderNotes(document.getElementById('view'));
  });
  return card;
}

function filterNotes(notes, query) {
  if (!query) return notes;
  const q = query.toLowerCase();
  return notes.filter(n =>
    (n.title || '').toLowerCase().includes(q) ||
    (n.body || '').toLowerCase().includes(q)
  );
}

export function renderNotes(root) {
  const { notes, notesGrouped, config } = state;
  const areas = config.areas;
  const filtered = filterNotes(notes, searchQuery);

  root.innerHTML = `
    <div style="display:flex;justify-content:space-between;margin-bottom:12px;align-items:center">
      <h2 style="margin:0">Poznámky</h2>
      <button class="btn" id="n-new">+ Nová poznámka</button>
    </div>
    <div style="display:flex;gap:8px;margin-bottom:12px">
      <button class="chip ${viewMode === 'byArea' ? 'is-active' : ''}" id="n-mode-area">Po oblastech</button>
      <button class="chip ${viewMode === 'chrono' ? 'is-active' : ''}" id="n-mode-chrono">Chronologicky</button>
      <input class="input" id="n-search" placeholder="🔍 hledat..." style="margin-left:auto;max-width:240px" value="${escapeHtml(searchQuery)}">
    </div>
    <div id="n-list"></div>
  `;

  root.querySelector('#n-mode-area').addEventListener('click', () => { viewMode = 'byArea'; renderNotes(root); });
  root.querySelector('#n-mode-chrono').addEventListener('click', () => { viewMode = 'chrono'; renderNotes(root); });
  const search = root.querySelector('#n-search');
  search.addEventListener('input', () => { searchQuery = search.value; renderNotes(root); search.focus(); });
  root.querySelector('#n-new').addEventListener('click', async () => {
    await openNoteModal(null, areas);
    await refreshAll();
    renderNotes(root);
  });

  const listEl = root.querySelector('#n-list');
  if (filtered.length === 0) {
    listEl.innerHTML = '<div class="empty">Žádné poznámky.</div>';
    return;
  }

  if (viewMode === 'chrono') {
    for (const note of filtered) listEl.appendChild(noteCard(note, areas));
  } else {
    for (const area of areas) {
      const group = filtered.filter(n => n.area === area.key);
      if (group.length === 0) continue;
      const section = document.createElement('section');
      section.style.marginBottom = '18px';
      section.innerHTML = `<h3 style="font-size:14px;color:#475569;margin:0 0 8px 0">${area.label} (${group.length})</h3>`;
      for (const n of group) section.appendChild(noteCard(n, areas));
      listEl.appendChild(section);
    }
    const noArea = filtered.filter(n => !n.area || !areas.find(a => a.key === n.area));
    if (noArea.length) {
      const section = document.createElement('section');
      section.innerHTML = `<h3 style="font-size:14px;color:#475569;margin:0 0 8px 0">📥 Bez oblasti (${noArea.length})</h3>`;
      for (const n of noArea) section.appendChild(noteCard(n, areas));
      listEl.appendChild(section);
    }
  }
}
```

- [ ] **Step 2: registrovat route v `app.js`**

```javascript
import { renderNotes } from './views/notes.js';
// ...
registerRoute('notes', renderNotes);
```

- [ ] **Step 3: smoke test**

Run: `npm run dev`
Poznámky tab → "+ Nová poznámka" → napsat "Massivbau zkouška za týden" bez explicitní area → uložit → mělo by se automaticky zařadit pod RWTH. Přepnout "Chronologicky" → flat list. Search "Massivbau" → filtruje.

- [ ] **Step 4: commit**

```bash
git add src/renderer/js/views/notes.js src/renderer/js/app.js
git commit -m "feat(notes-view): by-area + chronological tabs, search, add/edit/delete with auto-area"
```

---

## Phase 8 — Dashboard View

Cíl: Overview stránka s urgent banner, Top 3 dnes, tento týden, oblasti rozcestník, quick capture.

### Task 21: Dashboard view

**Files:**
- Create: `src/renderer/js/views/dashboard.js`
- Modify: `src/renderer/js/app.js`

- [ ] **Step 1: napsat `src/renderer/js/views/dashboard.js`**

```javascript
import { state, refreshAll } from '../state.js';
import { navigate } from '../router.js';
import { toast } from '../components/toast.js';

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }
function daysUntil(iso, today) {
  return Math.round((new Date(iso + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86_400_000);
}

function urgentItems() {
  const { reminders, deadliny, todayIso } = state;
  const u = [];
  for (const r of reminders) {
    if (!r.deadline || r.status === 'done') continue;
    const d = daysUntil(r.deadline, todayIso);
    if (d <= 1) u.push({ type: 'reminder', title: r.title, date: r.deadline, days: d });
  }
  for (const d of deadliny) {
    const days = daysUntil(d.date, todayIso);
    if (days <= 1) u.push({ type: 'deadline', title: d.title, date: d.date, days });
  }
  return u.sort((a, b) => a.days - b.days);
}

function top3() {
  const { reminders, todayIso } = state;
  const doing = reminders.filter(r => r.status === 'doing');
  const todayTodo = reminders.filter(r => r.status === 'todo' && r.deadline === todayIso);
  const result = [...doing, ...todayTodo].slice(0, 3);
  if (result.length < 3) {
    const more = reminders.filter(r => r.status === 'todo' && r.deadline && daysUntil(r.deadline, todayIso) >= 0 && !result.includes(r))
      .sort((a, b) => a.deadline.localeCompare(b.deadline));
    result.push(...more.slice(0, 3 - result.length));
  }
  return result;
}

function thisWeek() {
  const { reminders, deadliny, todayIso } = state;
  const items = [];
  for (const r of reminders) {
    if (!r.deadline || r.status === 'done') continue;
    const d = daysUntil(r.deadline, todayIso);
    if (d >= 0 && d <= 7) items.push({ title: r.title, date: r.deadline, days: d, area: r.area });
  }
  for (const d of deadliny) {
    const days = daysUntil(d.date, todayIso);
    if (days >= 0 && days <= 7) items.push({ title: d.title, date: d.date, days, area: d.area });
  }
  return items.sort((a, b) => a.days - b.days);
}

function areaSummary(area) {
  const { reminders, deadliny } = state;
  const remCount = reminders.filter(r => r.area === area.key && r.status !== 'done').length;
  const ddlCount = deadliny.filter(d => d.area === area.key).length;
  return { remCount, ddlCount };
}

export function renderDashboard(root) {
  const { config, todayIso } = state;
  const areas = config.areas;
  const urgent = urgentItems();
  const top = top3();
  const week = thisWeek();

  root.innerHTML = `
    <div style="display:grid;grid-template-columns:2fr 1fr;gap:16px">
      <div>
        ${urgent.length ? `
          <div class="card" style="background:#fee2e2;border-left:4px solid #dc2626">
            <strong style="color:#991b1b">⚠ Urgent — dnes / zítra</strong>
            <ul style="margin-top:6px">
              ${urgent.map(u => `<li style="color:#7f1d1d">${u.days === 0 ? 'Dnes' : 'Zítra'}: ${escapeHtml(u.title)}</li>`).join('')}
            </ul>
          </div>
        ` : ''}

        <div class="card" style="margin-top:12px">
          <p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;color:#94a3b8;letter-spacing:0.5px">🎯 Top 3 dnes</p>
          ${top.length ? `<ol style="padding-left:20px;margin:0">${top.map(r => `<li style="padding:3px 0">${escapeHtml(r.title)}</li>`).join('')}</ol>` : '<div style="color:#94a3b8;font-style:italic">Nic na dnes</div>'}
        </div>

        <div class="card" style="margin-top:12px">
          <p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;color:#94a3b8;letter-spacing:0.5px">📅 Tento týden</p>
          ${week.length ? `<table style="width:100%;font-size:13px">${week.map(w => `<tr><td>${w.days === 0 ? '🔴' : w.days === 1 ? '🟠' : '🟡'} ${w.date} ${escapeHtml(w.title)}</td><td style="text-align:right;color:#64748b">${w.days === 0 ? 'dnes' : `za ${w.days}d`}</td></tr>`).join('')}</table>` : '<div style="color:#94a3b8;font-style:italic">Nic v tomto týdnu</div>'}
        </div>

        <div class="card" style="margin-top:12px">
          <p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;color:#94a3b8;letter-spacing:0.5px">🗂 Oblasti</p>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px" id="d-areas"></div>
        </div>
      </div>

      <aside>
        <div class="card">
          <p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;color:#94a3b8;letter-spacing:0.5px">✏️ Rychlá poznámka</p>
          <input class="input" id="d-quick" placeholder="Zapiš a Enter..." style="width:100%">
          <div style="font-size:10px;color:#94a3b8;margin-top:4px">Uloží se s area auto-detekcí</div>
        </div>

        <div class="card" style="margin-top:12px">
          <p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;color:#94a3b8;letter-spacing:0.5px">📋 Doing teď</p>
          <div id="d-doing"></div>
        </div>
      </aside>
    </div>
  `;

  const areasEl = root.querySelector('#d-areas');
  for (const a of areas) {
    const sum = areaSummary(a);
    const tile = document.createElement('div');
    tile.style.cssText = 'padding:8px;background:#f8fafc;border-radius:6px;text-align:center;cursor:pointer;font-size:12px';
    tile.innerHTML = `${a.label}<br><span style="color:#64748b;font-size:11px">${sum.remCount} reminder, ${sum.ddlCount} deadline</span>`;
    tile.addEventListener('click', () => {
      state.filters.area = a.key;
      navigate('reminders');
    });
    areasEl.appendChild(tile);
  }

  const doingEl = root.querySelector('#d-doing');
  const doing = state.reminders.filter(r => r.status === 'doing');
  if (doing.length === 0) doingEl.innerHTML = '<div style="color:#94a3b8;font-size:12px;font-style:italic">Nic se právě nedělá</div>';
  else for (const r of doing) {
    const li = document.createElement('div');
    li.style.cssText = 'padding:4px 0;font-size:12px;border-bottom:1px solid #f1f5f9';
    li.textContent = '• ' + r.title;
    doingEl.appendChild(li);
  }

  const quick = root.querySelector('#d-quick');
  quick.addEventListener('keydown', async (e) => {
    if (e.key === 'Enter' && quick.value.trim()) {
      try {
        await window.api.notes.add({ body: quick.value.trim() });
        quick.value = '';
        await refreshAll();
        toast('Poznámka uložena');
        renderDashboard(root);
      } catch (err) {
        alert(err.message);
      }
    }
  });
}
```

- [ ] **Step 2: registrovat route v `app.js`**

```javascript
import { renderDashboard } from './views/dashboard.js';
// ...
registerRoute('dashboard', renderDashboard);
```

- [ ] **Step 3: smoke test**

Run: `npm run dev`
Dashboard tab → měli bys vidět urgent banner (pokud máš deadliny dnes/zítra), Top 3, Tento týden, Oblasti grid, Quick capture v sidebaru. Napsat "Test note RWTH" do quick capture + Enter → toast, poznámka se uloží. Přepnout na Notes tab → vidět ji v RWTH sekci.

- [ ] **Step 4: commit**

```bash
git add src/renderer/js/views/dashboard.js src/renderer/js/app.js
git commit -m "feat(dashboard-view): urgent, top3, week, areas grid, quick capture, doing sidebar"
```

---

## Phase 9 — Migration from _DNES.md

Cíl: První spuštění detekuje absenci `data/` a migruje `_DNES.md` do `reminders.json` + `deadliny.json`, pak archivuje původní soubor.

### Task 22: Migration parser (úkoly per oblast)

**Files:**
- Create: `src/main/services/migration.js`
- Create: `tests/migration/migration.test.js`
- Create: `tests/migration/fixtures/_DNES-sample.md`

- [ ] **Step 1: napsat fixture `tests/migration/fixtures/_DNES-sample.md`**

```markdown
# _DNES

_Aktualizováno: 2026-05-13_

---

## Aktivní úkoly per oblast

### Studium / RWTH
- Hausmann follow-up — draft v Gmail Drafts, zkontrolovat a odeslat (📅 2026-05-13)
- Massivbau 4 cvičení 5 (📅 2026-05-15) — vysoká priorita
- Vyplnit Online Learning Agreement (📅 2026-05-20)

### Studium / ČVUT
- Diplomka — definovat téma (📅 2026-06-30) — vysoká priorita

### Projekty
- [[Projekty/Mac Mini]] — research plán + rozhodnout o koupi
- Projekce na 50. rovnoběžce MVP definovat (📅 2026-05-20)

---

## Nejbližší deadliny

| Datum | Co | Oblast |
|---|---|---|
| 13.5. | Hausmann odeslat | Studium/RWTH |
| 15.5. | Massivbau 4 cv 5 | Studium/RWTH |
| 20.5. | Learning Agreement | Studium |
| 20.5. | Projekce 50r MVP | Projekty |
| 30.6. | Diplomka téma | Studium/ČVUT |
```

- [ ] **Step 2: napsat failing test `tests/migration/migration.test.js`**

```javascript
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseDnes } from '../../src/main/services/migration.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe('parseDnes', () => {
  it('parses úkoly per area', async () => {
    const text = await fs.readFile(path.join(__dirname, 'fixtures', '_DNES-sample.md'), 'utf8');
    const { reminders, deadliny } = parseDnes(text);

    expect(reminders.length).toBeGreaterThanOrEqual(6);
    const rwth = reminders.filter(r => r.area === 'RWTH');
    expect(rwth.length).toBe(3);

    const massivbau = reminders.find(r => r.title.includes('Massivbau 4 cvičení 5'));
    expect(massivbau).toBeDefined();
    expect(massivbau.deadline).toBe('2026-05-15');

    const macMini = reminders.find(r => r.title.includes('Mac Mini'));
    expect(macMini.area).toBe('Projekty');
    expect(macMini.deadline).toBe(null);
  });

  it('parses deadliny table with year inference', async () => {
    const text = await fs.readFile(path.join(__dirname, 'fixtures', '_DNES-sample.md'), 'utf8');
    const { deadliny } = parseDnes(text, { year: 2026 });

    expect(deadliny.length).toBeGreaterThanOrEqual(5);
    const massivbau = deadliny.find(d => d.title === 'Massivbau 4 cv 5');
    expect(massivbau.date).toBe('2026-05-15');
    expect(massivbau.area).toBe('RWTH');
  });

  it('maps Studium/ČVUT to CVUT', async () => {
    const text = await fs.readFile(path.join(__dirname, 'fixtures', '_DNES-sample.md'), 'utf8');
    const { deadliny } = parseDnes(text, { year: 2026 });
    const dip = deadliny.find(d => d.title === 'Diplomka téma');
    expect(dip.area).toBe('CVUT');
  });
});
```

- [ ] **Step 3: run, expect fail**

Run: `npm test -- tests/migration/migration.test.js`

- [ ] **Step 4: implement `src/main/services/migration.js`**

```javascript
import path from 'node:path';
import fs from 'node:fs/promises';

const AREA_HEADING_MAP = {
  'studium / rwth': 'RWTH',
  'studium/rwth':   'RWTH',
  'rwth':           'RWTH',
  'studium / čvut': 'CVUT',
  'studium/čvut':   'CVUT',
  'studium':        'CVUT',
  'čvut':           'CVUT',
  'investice':      'Invest',
  'invest':         'Invest',
  'doučování':      'Tutoring',
  'tutoring':       'Tutoring',
  'projekty':       'Projekty',
  'projekty/mac mini': 'Projekty',
  'gmvv':           'GMVV',
  'osobní':         'Osobni',
  'osobní / inbox': 'Osobni',
  'osobní/inbox':   'Osobni',
};

function mapHeadingToArea(headingText) {
  const norm = headingText.trim().toLowerCase().replace(/^#+\s*/, '');
  if (AREA_HEADING_MAP[norm]) return AREA_HEADING_MAP[norm];
  for (const [k, v] of Object.entries(AREA_HEADING_MAP)) {
    if (norm.startsWith(k)) return v;
  }
  return null;
}

function genReminderId() {
  return `rem-mig-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
function genDeadlineId() {
  return `ddl-mig-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function extractDeadline(line) {
  const m = line.match(/\(📅\s*(\d{4}-\d{2}-\d{2})\)/);
  return m ? m[1] : null;
}

function stripDeadline(line) {
  return line.replace(/\s*\(📅[^)]+\)/, '').replace(/\s*—\s*vysoká priorita/i, '').trim();
}

export function parseDnes(text, opts = {}) {
  const year = opts.year || new Date().getFullYear();
  const lines = text.split('\n');
  const reminders = [];
  const deadliny = [];

  let inUkoly = false;
  let inDeadliny = false;
  let currentArea = null;

  for (const line of lines) {
    if (/^##\s+Aktivní úkoly/i.test(line)) { inUkoly = true; inDeadliny = false; continue; }
    if (/^##\s+Nejbližší deadliny/i.test(line)) { inUkoly = false; inDeadliny = true; continue; }
    if (/^##\s/.test(line)) { inUkoly = false; inDeadliny = false; continue; }
    if (/^---\s*$/.test(line)) continue;

    if (inUkoly) {
      const h3 = line.match(/^###\s+(.+)/);
      if (h3) {
        currentArea = mapHeadingToArea(h3[1]);
        continue;
      }
      const item = line.match(/^-\s+(.+)/);
      if (item) {
        const deadline = extractDeadline(item[1]);
        const title = stripDeadline(item[1]);
        if (title) {
          reminders.push({
            id: genReminderId(),
            title,
            status: 'todo',
            area: currentArea,
            deadline,
            notes: '',
            created: new Date().toISOString(),
            updated: new Date().toISOString(),
            completedAt: null,
          });
        }
      }
    }

    if (inDeadliny) {
      const row = line.match(/^\|\s*([0-9]+\.[0-9]+\.)\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|/);
      if (row) {
        const [_, dateStr, title, areaText] = row;
        if (dateStr === 'Datum' || /^---/.test(dateStr)) continue;
        const [d, m] = dateStr.replace(/\.$/, '').split('.').map(Number);
        if (!d || !m) continue;
        const isoDate = `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const area = mapHeadingToArea(areaText) || null;
        deadliny.push({
          id: genDeadlineId(),
          title: title.trim(),
          date: isoDate,
          area,
          notes: '',
          linkedReminderId: null,
        });
      }
    }
  }

  return { reminders, deadliny };
}

export async function migrate({ dnesPath, archiveDir, storage }) {
  let dnesText;
  try {
    dnesText = await fs.readFile(dnesPath, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') {
      return { skipped: true, reason: 'no_DNES_md' };
    }
    throw err;
  }

  const { reminders, deadliny } = parseDnes(dnesText, { year: new Date().getFullYear() });

  await storage.writeJson('reminders.json', reminders);
  await storage.writeJson('deadliny.json', deadliny);

  await fs.mkdir(archiveDir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 10);
  const archivePath = path.join(archiveDir, `${stamp}-_DNES-pre-dashboard.md`);
  await fs.rename(dnesPath, archivePath);

  return { migrated: true, remindersCount: reminders.length, deadlinyCount: deadliny.length, archivePath };
}
```

- [ ] **Step 5: run, expect pass**

Run: `npm test -- tests/migration/migration.test.js`
Expected: PASS, 3 assertions.

- [ ] **Step 6: commit**

```bash
git add src/main/services/migration.js tests/migration
git commit -m "feat(migration): parse _DNES.md sections to reminders + deadliny"
```

---

### Task 23: Migration — first-run hook v main process

**Files:**
- Modify: `src/main/index.js`

- [ ] **Step 1: upravit `src/main/index.js` aby spustila migraci**

Změň `bootstrap` funkci:

```javascript
import { resolveDataDir, resolveArchiveDir, resolveDnesPath } from './paths.js';
import { migrate } from './services/migration.js';

async function bootstrap() {
  const dataDir = resolveDataDir();
  const storage = new Storage(dataDir);

  const isFirstRun = !(await storage.exists('reminders.json'));
  let migrationResult = null;
  if (isFirstRun) {
    await storage.ensureDataDir();
    migrationResult = await migrate({
      dnesPath: resolveDnesPath(),
      archiveDir: resolveArchiveDir(),
      storage,
    });
  } else {
    await storage.ensureDataDir();
  }

  const config = new Config(storage);
  const cfg = await config.load();
  const reminders = new Reminders(storage);
  const deadliny = new Deadliny(storage);
  const notes = new Notes(storage, cfg);

  registerIpc({ reminders, deadliny, notes, config });
  return { migrationResult };
}
```

- [ ] **Step 2: propagovat migrationResult do rendereru přes nový IPC**

V `src/main/index.js`:

```javascript
import { ipcMain } from 'electron';
// ...
let cachedMigrationResult = null;

app.whenReady().then(async () => {
  const { migrationResult } = await bootstrap();
  cachedMigrationResult = migrationResult;
  ipcMain.handle('system:firstRun', () => cachedMigrationResult);
  createWindow();
});
```

V `src/preload/index.js` přidej do exposed api:

```javascript
  system: {
    firstRun: () => invoke('system:firstRun'),
  },
```

- [ ] **Step 3: zobrazit migration toast v rendereru**

V `src/renderer/js/app.js` po `refreshAll()`:

```javascript
import { toast } from './components/toast.js';
// ...
(async () => {
  await refreshAll();
  renderNav();
  navigate('dashboard');

  const mig = await window.api.system.firstRun();
  if (mig && mig.migrated) {
    toast(`Migrace: ${mig.remindersCount} reminders, ${mig.deadlinyCount} deadlinů`, 5000);
  }
})();
```

- [ ] **Step 4: smoke test (BEZ skutečné migrace!)**

Před testem **uložit kopii** skutečného `_DNES.md`:

```bash
cp "/Users/jiricernohous/Library/CloudStorage/GoogleDrive-jiricernohous9@gmail.com/My Drive/Cowork OS/_DNES.md" "/tmp/_DNES-backup.md"
```

Nastav `COWORK_ROOT` na temp dir pro test:

```bash
mkdir -p /tmp/cowork-test
cp "/tmp/_DNES-backup.md" /tmp/cowork-test/_DNES.md
COWORK_ROOT=/tmp/cowork-test npm run dev
```

Otevři okno. Mělo by se zobrazit "Migrace: X reminders, Y deadlinů". Reminders tab → uvidíš seznam s deadliny. Cmd+Q.

Zkontroluj že `/tmp/cowork-test/_DNES.md` neexistuje a `/tmp/cowork-test/_archiv/2026-05-14-_DNES-pre-dashboard.md` existuje.

- [ ] **Step 5: commit**

```bash
git add src/main/index.js src/preload/index.js src/renderer/js/app.js
git commit -m "feat(migration): wire first-run migration hook with toast notification"
```

---

## Phase 10 — Google Calendar (volitelná, lze přeskočit)

Cíl: OAuth2 setup, fetch dnešních eventů, render v Dashboard sidebar.

### Task 24: Calendar service + OAuth setup docs

**Files:**
- Create: `src/main/services/calendar.js`
- Create: `docs/google-calendar-setup.md`
- Modify: `package.json` (add googleapis)

- [ ] **Step 1: install googleapis**

```bash
npm install googleapis
```

- [ ] **Step 2: napsat `docs/google-calendar-setup.md`**

```markdown
# Google Calendar Setup

1. Otevři https://console.cloud.google.com/
2. Vytvoř nový projekt "Cowork Dashboard"
3. APIs & Services → Library → Google Calendar API → Enable
4. APIs & Services → Credentials → Create Credentials → OAuth client ID
5. Application type: Desktop app
6. Stáhni JSON, ulož jako `~/.config/cowork-dashboard/credentials.json`
7. V appce: Dashboard tab → ikona Calendar → "Připojit"
8. Otevře se prohlížeč pro autorizaci. Po souhlasu se vrátí kód, vlož ho do dialogu.
9. Token se uloží do `~/.config/cowork-dashboard/token.json`

Calendar je read-only. Eventy se cachují 5 minut.
```

- [ ] **Step 3: napsat `src/main/services/calendar.js`**

```javascript
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { google } from 'googleapis';

const CONFIG_DIR = path.join(os.homedir(), '.config', 'cowork-dashboard');
const CREDENTIALS_FILE = path.join(CONFIG_DIR, 'credentials.json');
const TOKEN_FILE = path.join(CONFIG_DIR, 'token.json');
const SCOPES = ['https://www.googleapis.com/auth/calendar.readonly'];

let cachedEvents = null;
let cacheExpiry = 0;
const CACHE_TTL_MS = 5 * 60_000;

async function loadOAuth() {
  let creds;
  try {
    creds = JSON.parse(await fs.readFile(CREDENTIALS_FILE, 'utf8'));
  } catch (err) {
    throw new Error('NO_CREDENTIALS');
  }
  const { client_id, client_secret, redirect_uris } = creds.installed || creds.web;
  const oAuth2 = new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);
  try {
    const token = JSON.parse(await fs.readFile(TOKEN_FILE, 'utf8'));
    oAuth2.setCredentials(token);
    return { oAuth2, hasToken: true };
  } catch {
    return { oAuth2, hasToken: false };
  }
}

export async function isConnected() {
  try {
    const { hasToken } = await loadOAuth();
    return hasToken;
  } catch {
    return false;
  }
}

export async function getAuthUrl() {
  const { oAuth2 } = await loadOAuth();
  return oAuth2.generateAuthUrl({ access_type: 'offline', scope: SCOPES });
}

export async function saveCode(code) {
  const { oAuth2 } = await loadOAuth();
  const { tokens } = await oAuth2.getToken(code);
  await fs.mkdir(CONFIG_DIR, { recursive: true });
  await fs.writeFile(TOKEN_FILE, JSON.stringify(tokens, null, 2));
}

export async function todayEvents() {
  if (cachedEvents && Date.now() < cacheExpiry) return cachedEvents;
  const { oAuth2, hasToken } = await loadOAuth();
  if (!hasToken) return [];
  const calendar = google.calendar({ version: 'v3', auth: oAuth2 });
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const end = new Date(); end.setHours(23, 59, 59, 999);
  const res = await calendar.events.list({
    calendarId: 'primary',
    timeMin: start.toISOString(),
    timeMax: end.toISOString(),
    singleEvents: true,
    orderBy: 'startTime',
  });
  cachedEvents = (res.data.items || []).map(e => ({
    id: e.id,
    summary: e.summary || '(bez názvu)',
    start: e.start?.dateTime || e.start?.date,
    end: e.end?.dateTime || e.end?.date,
  }));
  cacheExpiry = Date.now() + CACHE_TTL_MS;
  return cachedEvents;
}
```

- [ ] **Step 4: registrovat IPC v `src/main/ipc.js`**

```javascript
import * as calendar from './services/calendar.js';

export function registerIpc({ reminders, deadliny, notes, config }) {
  // ... existing ...

  ipcMain.handle('calendar:isConnected', () => calendar.isConnected());
  ipcMain.handle('calendar:getAuthUrl',  () => calendar.getAuthUrl());
  ipcMain.handle('calendar:saveCode',    (_e, code) => calendar.saveCode(code));
  ipcMain.handle('calendar:todayEvents', () => calendar.todayEvents());
}
```

- [ ] **Step 5: vystavit v preloadu**

V `src/preload/index.js`:

```javascript
  calendar: {
    isConnected: () => invoke('calendar:isConnected'),
    getAuthUrl:  () => invoke('calendar:getAuthUrl'),
    saveCode:    (code) => invoke('calendar:saveCode', code),
    todayEvents: () => invoke('calendar:todayEvents'),
  },
```

- [ ] **Step 6: smoke test**

Run: `npm run dev`
V DevTools: `await window.api.calendar.isConnected()` → false (zatím bez credentials, OK).

- [ ] **Step 7: commit**

```bash
git add package.json package-lock.json src/main/services/calendar.js src/main/ipc.js src/preload/index.js docs/google-calendar-setup.md
git commit -m "feat(calendar): google calendar service with OAuth flow and 5min cache"
```

---

### Task 25: Calendar UI v Dashboard sidebar

**Files:**
- Modify: `src/renderer/js/views/dashboard.js`

- [ ] **Step 1: přidat sekci "Dnes v kalendáři" do dashboardu**

Do `renderDashboard` v `<aside>` přidat třetí kartu (za "Doing teď"):

```javascript
        <div class="card" style="margin-top:12px">
          <p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;color:#94a3b8;letter-spacing:0.5px">🗓 Dnes v kalendáři</p>
          <div id="d-cal"></div>
        </div>
```

Po render statického HTML přidej:

```javascript
  const calEl = root.querySelector('#d-cal');
  try {
    const connected = await window.api.calendar.isConnected();
    if (!connected) {
      calEl.innerHTML = '<button class="btn btn--ghost" id="d-cal-connect">Připojit Google Calendar</button>';
      calEl.querySelector('#d-cal-connect').addEventListener('click', async () => {
        try {
          const url = await window.api.calendar.getAuthUrl();
          alert('Otevři v prohlížeči:\n' + url + '\n\nPo souhlasu vlož kód:');
          const code = prompt('Kód z prohlížeče:');
          if (code) {
            await window.api.calendar.saveCode(code.trim());
            renderDashboard(root);
          }
        } catch (err) {
          alert(err.message === 'NO_CREDENTIALS' ? 'Chybí credentials.json — viz docs/google-calendar-setup.md' : err.message);
        }
      });
      return;
    }
    const events = await window.api.calendar.todayEvents();
    if (events.length === 0) {
      calEl.innerHTML = '<div style="color:#94a3b8;font-size:12px;font-style:italic">Žádné události dnes</div>';
    } else {
      calEl.innerHTML = events.map(e => {
        const t = e.start && e.start.includes('T') ? e.start.slice(11, 16) : 'celý den';
        return `<div style="padding:4px 0;font-size:12px;border-bottom:1px solid #f1f5f9"><b>${t}</b> ${escapeHtml(e.summary)}</div>`;
      }).join('');
    }
  } catch (err) {
    calEl.innerHTML = `<div style="color:#dc2626;font-size:11px">Chyba: ${err.message}</div>`;
  }
```

Pozn: protože `renderDashboard` teď používá `await`, změň signaturu:

```javascript
export async function renderDashboard(root) {
```

A router musí umět asynchronní renderers — uprav `src/renderer/js/router.js`:

```javascript
export async function navigate(name) {
  state.currentView = name;
  notify();
  const root = document.getElementById('view');
  root.innerHTML = '';
  if (routes[name]) await routes[name](root);
}
```

- [ ] **Step 2: smoke test**

Run: `npm run dev`
Dashboard tab → vidět "Připojit Google Calendar" tlačítko. Klik → pokud chybí `credentials.json`, ukáže info zprávu. Jinak otevře OAuth flow.

- [ ] **Step 3: commit**

```bash
git add src/renderer/js/views/dashboard.js src/renderer/js/router.js
git commit -m "feat(dashboard-view): google calendar today events with connect flow"
```

---

## Phase 11 — Build & Distribute

Cíl: Zabalit jako `.app` přes electron-builder, vytvořit ikonu, ověřit instalaci.

### Task 26: electron-builder config

**Files:**
- Create: `electron-builder.json`
- Create: `build/icon.png` (1024x1024, placeholder OK)
- Modify: `package.json`

- [ ] **Step 1: napsat `electron-builder.json`**

```json
{
  "appId": "com.cowork.dashboard",
  "productName": "Cowork Dashboard",
  "directories": {
    "output": "dist",
    "buildResources": "build"
  },
  "files": [
    "src/**/*",
    "package.json"
  ],
  "mac": {
    "category": "public.app-category.productivity",
    "target": [{ "target": "dir", "arch": ["arm64"] }],
    "icon": "build/icon.png"
  }
}
```

Pozn.: `target: "dir"` = nezabalí do .dmg, jen `.app` ve složce. Pro distribuci jednomu uživateli (Jiří) to stačí. Pokud chceš `.dmg`, změň na `"target": ["dmg"]`.

- [ ] **Step 2: vytvořit placeholder ikonu**

```bash
mkdir -p build
# Použij macOS sips ke generování (nebo manuálně dej obrázek)
sips -s format png --resampleHeightWidth 1024 1024 /System/Library/CoreServices/Finder.app/Contents/Resources/Finder.icns --out build/icon.png 2>/dev/null || echo "Placeholder ikona neúspěšná, použij vlastní"
```

Pokud sips nevrátí ikonu, ulož jakýkoli 1024x1024 PNG do `build/icon.png`. Jiří si může později vyrobit vlastní v Figma/Affinity.

- [ ] **Step 3: build**

```bash
npm run build:mac
```

Expected: `dist/mac-arm64/Cowork Dashboard.app/` vznikne. Build trvá ~30s-1min.

- [ ] **Step 4: spustit zabalenou app**

```bash
open "dist/mac-arm64/Cowork Dashboard.app"
```

Expected: Otevře se okno Cowork Dashboard, plně funkční. Pokud macOS Gatekeeper hází chybu "App is damaged", spusti:

```bash
xattr -cr "dist/mac-arm64/Cowork Dashboard.app"
```

A zkus znovu.

- [ ] **Step 5: přesun do /Applications**

```bash
cp -R "dist/mac-arm64/Cowork Dashboard.app" /Applications/
```

Spustit z Launchpad / Spotlight: "Cowork Dashboard". Pravým klikem na ikonu v docku → Options → Keep in Dock.

Login Items (auto-start): System Settings → General → Login Items → klik + → vybrat `/Applications/Cowork Dashboard.app`.

- [ ] **Step 6: commit**

```bash
git add electron-builder.json build/icon.png package.json
git commit -m "build: electron-builder config for mac arm64 .app"
```

---

### Task 27: Final acceptance check

**Files:** (žádné nové)

- [ ] **Step 1: projít akceptační kritéria ze specu**

Otevřít `docs/superpowers/specs/2026-05-14-cowork-dashboard-design.md` sekci 9 "Akceptační kritéria". Pro každý bod:

1. ✅ Spustit `Cowork Dashboard.app` z docku → Dashboard view do 2s
2. ✅ Přidat reminder s title, area, deadlinem → objeví se v To Do sloupci
3. ✅ Přetáhnout do Doing → uloží se
4. ✅ Smazat přes modal
5. ✅ Urgent banner pro deadliny dnes/zítra
6. ✅ Quick poznámka v sidebar, Enter → uloží jako `Bez oblasti`
7. ✅ Plný editor poznámek s area dropdownem
8. ✅ Auto-detection: napsat "Massivbau zkouška" → area=RWTH
9. ✅ Notes default tab "Po oblastech", lze přepnout na chronologicky
10. ✅ Google Calendar OAuth flow (pokud máš credentials)
11. ✅ První spuštění migruje `_DNES.md` (otestováno v Task 23)
12. ✅ Zavřít a otevřít znovu → data tam
13. ✅ Cowork OS `MEMORY.md`, `MAPA.md` nedotčeny — `git status` v Cowork OS (pokud je to git repo) nebo `diff` před a po

Jakákoli ❌ → otevřít issue v plánu, dodat task na opravu.

- [ ] **Step 2: aktualizovat README**

V `README.md` přidat:

```markdown
## Instalace

1. \`npm install && npm run build:mac\`
2. \`cp -R "dist/mac-arm64/Cowork Dashboard.app" /Applications/\`
3. \`xattr -cr "/Applications/Cowork Dashboard.app"\` (pokud Gatekeeper protestuje)
4. Login Items: System Settings → General → Login Items → +

## Google Calendar

Volitelné. Viz [docs/google-calendar-setup.md](docs/google-calendar-setup.md).
```

- [ ] **Step 3: commit**

```bash
git add README.md
git commit -m "docs: install and calendar setup instructions"
```

- [ ] **Step 4: final tag**

```bash
git tag v0.1.0 -m "MVP: kanban, deadliny, notes, dashboard, migration, calendar"
```

---

## Plan Self-Review

After completing all phases, the app should match every section of the spec:

| Spec sekce | Tasks pokrývající |
|---|---|
| 1. Cíl | Phases 5-8 (Reminders/Deadliny/Notes/Dashboard) |
| 2. Klíčová rozhodnutí | Task 2 (Electron), Task 5 (JSON storage), Task 23 (_DNES migration) |
| 3.1 Architektura | Tasks 2, 11 (main + IPC + preload) |
| 3.2 Komponenty | Tasks 4-10 (všechny services) |
| 3.3 Datové schéma | Tasks 6 (config), 8 (reminders), 9 (deadliny), 10 (notes) |
| 3.4 Data flow | Tasks 11 (IPC) + 13-21 (renderer views) |
| 3.5 Error handling | Task 5 (corrupt JSON quarantine), Task 25 (calendar offline) |
| 3.6 Testing | Tasks 4-10, 22 (Vitest unit + migration) |
| 4. Migration | Task 22 (parser), Task 23 (hook) |
| 5.1 Dashboard | Task 21 |
| 5.2 Reminders | Tasks 15-18 |
| 5.3 Deadliny | Task 19 |
| 5.4 Notes | Task 20 (+ Task 21 quick capture) |
| 6. Setup/build | Task 26 |
| 9. Akceptační kritéria | Task 27 |

**Potential gaps caught and resolved:**
- Renderer needs async navigate after calendar — done in Task 25 step 1
- Notes title fallback to first line — handled in Notes.add
- Migration idempotency (skipping if data/ exists) — Task 23 step 1 `isFirstRun` check
- _DNES.md missing scenario — `migrate()` returns `{ skipped: true }` if ENOENT
- Drag-drop click conflict (klik na kartu během dragu) — Task 18 step 2 `e.target.closest('.sortable-dragging')` guard

---

_Konec implementačního plánu._
