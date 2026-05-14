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
