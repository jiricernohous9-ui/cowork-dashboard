import { app, BrowserWindow, ipcMain, screen, Notification } from 'electron';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { resolveDataDir, resolveArchiveDir, resolveDnesPath } from './paths.js';
import { Storage } from './services/storage.js';
import { Config } from './services/config.js';
import { Reminders } from './services/reminders.js';
import { Deadliny } from './services/deadliny.js';
import { Notes } from './services/notes.js';
import { migrate } from './services/migration.js';
import { registerIpc } from './ipc.js';
import { MarkdownStore } from './markdown/markdown-store.js';
import { CalendarSync } from './services/calendar-sync.js';
import { TasksSync } from './services/tasks-sync.js';
import { Habits } from './services/habits.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow;
let cachedMigrationResult = null;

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
  const habits = new Habits(storage);

  const vaultDir = cfg.vaultPath ?? path.join(os.homedir(), 'Cowork OS');
  const store = new MarkdownStore(vaultDir, {
    sqliteDbPath: path.join(vaultDir, '.cowork-os', 'index.sqlite'),
  });
  await store.load();

  // Forward external vault changes to renderer
  store.on('changed', () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win) win.webContents.send('store:changed');
  });

  // Without an 'error' listener, Node's EventEmitter will throw the error and
  // crash the Electron main process if chokidar reports a filesystem error.
  store.on('error', (err) => {
    console.error('[MarkdownStore] watcher error:', err);
  });

  scheduleHabitReminders(habits);

  const calendarSync = new CalendarSync();
  // Start non-blocking — if no credentials yet it's a no-op
  calendarSync.start().catch(err => console.error('[CalendarSync] start failed:', err));
  calendarSync.on('error', (err) => console.error('[CalendarSync] error:', err));

  const tasksSync = new TasksSync(deadliny);
  tasksSync.start().catch(err => console.error('[TasksSync] start failed:', err));
  tasksSync.on('error', (err) => console.error('[TasksSync] error:', err));

  registerIpc({ reminders, deadliny, notes, config, store, calendarSync, tasksSync, habits });
  return { migrationResult, calendarSync };
}

function scheduleHabitReminders(habitsService) {
  const now = new Date();
  const y   = now.getFullYear();
  const m   = String(now.getMonth() + 1).padStart(2, '0');
  const d   = String(now.getDate()).padStart(2, '0');
  const todayIso = `${y}-${m}-${d}`;

  habitsService.getAll().then(({ habits }) => {
    for (const h of habits) {
      if (h.archivedAt) continue;
      if (!h.reminderEnabled || !h.reminderTime) continue;

      const fireAt = new Date(`${todayIso}T${h.reminderTime}:00`);
      const delay  = fireAt.getTime() - now.getTime();
      if (delay < 0) continue;

      setTimeout(async () => {
        const { log } = await habitsService.getAll();
        if (log[todayIso]?.[h.id]?.status === 'done') return;

        const notif = new Notification({
          title: `${h.icon || '🏃'} ${h.name}`,
          body:  'Nezapomeň dnes!',
          silent: false,
        });
        notif.show();
      }, delay);
    }
  }).catch(err => console.error('[Habits] reminder scheduling failed:', err));
}

async function createWindow() {
  const { width: sw, height: sh } = screen.getPrimaryDisplay().workAreaSize;
  const winW = Math.floor(sw / 2);

  mainWindow = new BrowserWindow({
    width: winW, height: sh, x: sw - winW, y: 0,
    minWidth: 680, minHeight: 500,
    title: 'Cowork Dashboard',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true, nodeIntegration: false,
      webviewTag: true,   // required for <webview> (Google Calendar embed)
    },
  });
  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  // ── Dev: auto-reload renderer on file changes ──
  if (!app.isPackaged) {
    const { watch } = await import('chokidar');
    const rendererDir = path.join(__dirname, '..', 'renderer');
    watch(rendererDir, { ignoreInitial: true })
      .on('change', () => mainWindow?.webContents?.reload());
  }
}

app.whenReady().then(async () => {
  const { migrationResult, calendarSync } = await bootstrap();
  cachedMigrationResult = migrationResult;
  // macOS 10.14+: notification permission is requested automatically by Electron
  // when the first Notification.show() is called — no explicit requestPermission needed.
  ipcMain.handle('system:firstRun', () => cachedMigrationResult);
  createWindow();

  // Push initial calendar data once renderer is ready
  const wins = BrowserWindow.getAllWindows();
  if (wins[0]) {
    wins[0].webContents.once('did-finish-load', () => {
      calendarSync.pollNow().catch(() => {});
    });
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
