import { app, BrowserWindow, ipcMain, screen, Notification, globalShortcut, Tray, nativeImage } from 'electron';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';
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
import { TimeTracker } from './services/timetracker.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow;
let cachedMigrationResult = null;

process.on('uncaughtException', (err) => {
  if (err.code === 'EPIPE') {
    // Ignore EPIPE errors which occur when stdout/stderr is closed (e.g. by Electron or terminal)
    return;
  }
  console.error('Uncaught Exception:', err);
});

async function bootstrap() {
  try {
    const dataDir = resolveDataDir();
    // Try to trigger MacOS permission dialog by reading the parent dir
    try { await fs.readdir(path.dirname(dataDir)); } catch (e) {}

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
    const timeTracker = new TimeTracker(storage);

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
    scheduleDeadlineReminders(deadliny, store, cfg.vaultPath ? true : false);

    const calendarSync = new CalendarSync(store);
    // Start non-blocking — if no credentials yet it's a no-op
    calendarSync.start().catch(err => console.error('[CalendarSync] start failed:', err));
    calendarSync.on('error', (err) => console.error('[CalendarSync] error:', err));

    const tasksSync = new TasksSync(deadliny);
    tasksSync.start().catch(err => console.error('[TasksSync] start failed:', err));
    tasksSync.on('error', (err) => console.error('[TasksSync] error:', err));

    registerIpc({ reminders, deadliny, notes, config, store, calendarSync, tasksSync, habits, timeTracker });
    return { migrationResult, calendarSync };
  } catch (err) {
    console.error('Bootstrap error:', err);
    throw err;
  }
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
          sound: 'Ping'
        });
        notif.show();
      }, delay);
    }
  }).catch(err => console.error('[Habits] reminder scheduling failed:', err));
}

function scheduleDeadlineReminders(deadlinyService, storeService, storeEnabled) {
  setTimeout(async () => {
    try {
      let list = [];
      if (storeEnabled && storeService) {
        list = await storeService.getAllTasks().catch(() => []);
        list = list.filter(t => t.type === 'deadline' || t.deadline);
      } else {
        list = await deadlinyService.list();
      }
      
      const now = new Date();
      const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      
      const active = list.filter(d => d.status !== 'done' && (d.date || d.deadline));
      const overdue = active.filter(d => (d.date || d.deadline) < todayIso);
      const today = active.filter(d => (d.date || d.deadline) === todayIso);
      
      if (today.length > 0 || overdue.length > 0) {
        const notif = new Notification({
          title: '⏰ Blíží se deadliny!',
          body: `Dnes: ${today.length} | Prošlé: ${overdue.length}`,
          silent: false,
          sound: 'Ping'
        });
        notif.show();
      }
    } catch (err) {
      console.error('[Deadlines] notification scheduling failed:', err);
    }
  }, 10000); // Wait 10 seconds after boot to not overwhelm user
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
  // Vite dev server URL or built index.html
  if (!app.isPackaged && process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'dist', 'index.html'));
  }
}

app.setAppUserModelId('com.cowork.dashboard');

let tray = null;

app.whenReady().then(async () => {
  try {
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

  // Global Shortcut
  globalShortcut.register('CommandOrControl+Option+N', () => {
    if (mainWindow) {
      if (mainWindow.isVisible()) {
        mainWindow.hide();
      } else {
        mainWindow.show();
        mainWindow.focus();
      }
    }
  });
  } catch (err) {
    dialog.showErrorBox('Kritická chyba při spouštění', err.stack || err.message);
    app.quit();
  }

  ipcMain.on('timer:update', (_e, timeLeftStr) => {
    if (!timeLeftStr || timeLeftStr === 'Cowork') {
      if (tray) {
        tray.destroy();
        tray = null;
      }
    } else {
      if (!tray) {
        const emptyIcon = nativeImage.createEmpty();
        emptyIcon.resize({ width: 16, height: 16 });
        tray = new Tray(emptyIcon);
        tray.setToolTip('Cowork Dashboard - Aktivní úkol');
        tray.on('click', () => {
          if (mainWindow) {
            mainWindow.show();
            mainWindow.focus();
          }
        });
      }
      tray.setTitle('⏳ ' + timeLeftStr);
    }
  });

});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('spotify:now-playing', () => {
  return new Promise((resolve) => {
    const script = `
      tell application "System Events"
        set isRunning to (count of (every process whose name is "Spotify")) > 0
      end tell
      if isRunning then
        tell application "Spotify"
          if player state is playing then
            return name of current track & " - " & artist of current track
          else
            return "paused"
          end if
        end tell
      else
        return "not_running"
      end if
    `;
    exec(`osascript -e '${script}'`, (err, stdout) => {
      if (err) resolve('not_running');
      else resolve(stdout.trim());
    });
  });
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
