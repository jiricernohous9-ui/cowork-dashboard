import { ipcMain, shell, app, dialog, BrowserWindow } from 'electron';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import * as calendar from './services/calendar.js';
import matter from 'gray-matter';
import { buildFileMap, writeFiles } from './migration/json-to-markdown.js';

async function _loadJsonArray(filePath) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

async function _loadNoteFiles(notesDir) {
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

export function registerIpc({ reminders, deadliny, notes, config, store, calendarSync, tasksSync, habits, timeTracker }) {
  ipcMain.handle('reminders:list',   () => reminders.list());
  ipcMain.handle('reminders:add',    (_e, data) => reminders.add(data));
  ipcMain.handle('reminders:update', (_e, id, patch) => reminders.update(id, patch));
  ipcMain.handle('reminders:remove', (_e, id) => reminders.remove(id));

  ipcMain.handle('habits:get-all',        ()                             => habits.getAll());
  ipcMain.handle('habits:save-habits',    (_e, arr)                      => habits.saveHabits(arr));
  ipcMain.handle('habits:save-log-entry', (_e, date, habitId, entry)     => habits.saveLogEntry(date, habitId, entry));
  ipcMain.handle('habits:delete-habit',   (_e, id)                       => habits.deleteHabit(id));
  ipcMain.handle('habits:reorder',        (_e, orderedIds)               => habits.reorder(orderedIds));

  // ── TimeTracker ────────────────────────────────────────────────────────────
  ipcMain.handle('timetracker:get-all',   ()           => timeTracker.getAllLogs());
  ipcMain.handle('timetracker:save',      (_e, log)    => timeTracker.saveLog(log));
  ipcMain.handle('timetracker:delete',    (_e, id)     => timeTracker.deleteLog(id));

  ipcMain.handle('deadliny:list',   () => deadliny.list());
  ipcMain.handle('deadliny:add',    (_e, data) => deadliny.add(data));
  ipcMain.handle('deadliny:update', (_e, id, patch) => deadliny.update(id, patch));
  ipcMain.handle('deadliny:remove', (_e, id) => deadliny.remove(id));

  // ── Google Tasks sync ──────────────────────────────────────────────────────
  ipcMain.handle('tasks:isConnected',    () => tasksSync?.isConnected() ?? false);
  ipcMain.handle('tasks:syncDeadline',   (_e, deadline) => tasksSync?.syncDeadline(deadline));
  ipcMain.handle('tasks:unsyncDeadline', (_e, taskId)   => tasksSync?.unsyncDeadline(taskId));

  
  ipcMain.handle('notes:saveImage', async (_e, { filename, data }) => {
    // data is a base64 string
    try {
      const buffer = Buffer.from(data, 'base64');
      const assetsDir = path.join(store.config.vaultPath, 'assets');
      await fs.mkdir(assetsDir, { recursive: true });
      const safeName = filename.replace(/[^a-zA-Z0-9.-]/g, '_');
      const ext = path.extname(safeName) || '.png';
      const base = path.basename(safeName, ext);
      const uniqueName = `${base}-${Date.now()}${ext}`;
      const filePath = path.join(assetsDir, uniqueName);
      await fs.writeFile(filePath, buffer);
      return `assets/${uniqueName}`; // relative path for markdown
    } catch (e) {
      console.error('Failed to save image', e);
      throw e;
    }
  });

  ipcMain.handle('notes:list',          () => notes.list());
  ipcMain.handle('notes:groupByArea',   () => notes.groupByArea());
  ipcMain.handle('notes:add',           (_e, data) => notes.add(data));
  ipcMain.handle('notes:update',        (_e, id, patch) => notes.update(id, patch));
  ipcMain.handle('notes:remove',        (_e, id) => notes.remove(id));

  ipcMain.handle('notes:exportPdf', async (e, id) => {
    try {
      const { canceled, filePath } = await dialog.showSaveDialog(BrowserWindow.getFocusedWindow(), {
        title: 'Exportovat poznámku jako PDF',
        defaultPath: `poznamka-${Date.now()}.pdf`,
        filters: [{ name: 'PDF', extensions: ['pdf'] }]
      });
      if (canceled || !filePath) return null;

      // Print the current focused window to PDF
      const win = BrowserWindow.getFocusedWindow();
      const pdfBuffer = await win.webContents.printToPDF({
        printBackground: true,
        pageSize: 'A4',
        margins: { marginType: 'default' }
      });

      await fs.writeFile(filePath, pdfBuffer);
      return filePath;
    } catch (err) {
      console.error('Failed to export PDF', err);
      throw err;
    }
  });

  ipcMain.handle('notes:exportMarkdown', async (e, id) => {
    try {
      const allNotes = await notes.list();
      const note = allNotes.find(n => n.id === id);
      if (!note) throw new Error('Poznámka nebyla nalezena');

      const { canceled, filePath } = await dialog.showSaveDialog(BrowserWindow.getFocusedWindow(), {
        title: 'Exportovat poznámku jako Markdown',
        defaultPath: `${note.title || 'poznamka'}.md`,
        filters: [{ name: 'Markdown', extensions: ['md'] }]
      });
      if (canceled || !filePath) return null;

      // Extract raw text and clean HTML tags if needed, or just save the raw Markdown body.
      // Note: body is HTML if it comes from Tiptap, but notes service might hold markdown in the db (or HTML).
      // Since we just need to save what's in the DB:
      let contentToSave = note.body || '';
      
      // Basic HTML to MD for Tiptap (very simple conversion, ideally we use turndown)
      contentToSave = contentToSave
        .replace(/<h1>(.*?)<\/h1>/gi, '# $1\n\n')
        .replace(/<h2>(.*?)<\/h2>/gi, '## $1\n\n')
        .replace(/<h3>(.*?)<\/h3>/gi, '### $1\n\n')
        .replace(/<p>(.*?)<\/p>/gi, '$1\n\n')
        .replace(/<strong>(.*?)<\/strong>/gi, '**$1**')
        .replace(/<em>(.*?)<\/em>/gi, '*$1*')
        .replace(/<ul>/gi, '').replace(/<\/ul>/gi, '')
        .replace(/<li>(.*?)<\/li>/gi, '- $1\n')
        .replace(/<br>/gi, '\n')
        .replace(/<[^>]+>/g, '');

      const fileContent = `# ${note.title || 'Bez názvu'}\n\n${contentToSave}`;
      await fs.writeFile(filePath, fileContent);
      return filePath;
    } catch (err) {
      console.error('Failed to export Markdown', err);
      throw err;
    }
  });

  ipcMain.handle('config:load', () => config.load());
  ipcMain.handle('config:save', (_e, cfg) => config.save(cfg));

  ipcMain.handle('calendar:isConnected',          () => calendar.isConnected());
  ipcMain.handle('calendar:connect', async () => {
    const result = await calendar.connectWithCallback();
    // Both syncs are self-healing — just kick an immediate poll so the UI
    // updates right away instead of waiting up to 60s / 5min for the next tick.
    calendarSync?.pollNow().catch(() => {});
    tasksSync?.pollNow().catch(() => {});
    return result;
  });
  ipcMain.handle('calendar:getAuthUrl',           () => calendar.getAuthUrl());
  ipcMain.handle('calendar:saveCode',             (_e, code) => calendar.saveCode(code));
  ipcMain.handle('calendar:todayEvents',          () => calendar.todayEvents());
  ipcMain.handle('calendar:upcomingEvents',       (_e, days) => calendar.upcomingEvents(days));
  ipcMain.handle('calendar:createDeadlineEvent',  (_e, data) => calendar.createDeadlineEvent(data));
  ipcMain.handle('calendar:deleteDeadlineEvent',  (_e, id)   => calendar.deleteDeadlineEvent(id));
  ipcMain.handle('calendar:disconnect',           async () => {
    await calendar.disconnect();
    calendarSync.pollNow();
  });
  
  // ── Full-calendar handlers ───────────────────────────────────────────────
  ipcMain.handle('calendar:listCalendars', () => JSON.parse(JSON.stringify(calendarSync.getCalendars())));
  ipcMain.handle('calendar:getCached',     () => JSON.parse(JSON.stringify({
    calendars: calendarSync.getCalendars(),
    events:    calendarSync.getEvents(),
  })));
  ipcMain.handle('calendar:syncNow', async () => {
    await calendarSync.pollNow();
    return { ok: true };
  });
  ipcMain.handle('calendar:createEvent', async (_e, calId, data) => {
    const id = await calendar.createEvent(calId, data);
    calendarSync.pollNow().catch(err => console.error('[CalendarSync] re-poll failed:', err.message));   // fire-and-forget re-poll
    return id;
  });
  ipcMain.handle('calendar:updateEvent', async (_e, calId, evId, patch) => {
    await calendar.updateEvent(calId, evId, patch);
    calendarSync.pollNow().catch(err => console.error('[CalendarSync] re-poll failed:', err.message));
  });
  ipcMain.handle('calendar:deleteEvent', async (_e, calId, evId) => {
    await calendar.deleteEvent(calId, evId);
    calendarSync.pollNow().catch(err => console.error('[CalendarSync] re-poll failed:', err.message));
  });
  ipcMain.handle('calendar:moveEvent', async (_e, calId, evId, start, end, allDay) => {
    await calendar.moveEvent(calId, evId, start, end, allDay);
    calendarSync.pollNow().catch(err => console.error('[CalendarSync] re-poll failed:', err.message));
  });
  // ── Area / calendar management ─────────────────────────────────────────────
  ipcMain.handle('calendar:rename', async (_e, calendarId, newName) => {
    await calendar.renameCalendar(calendarId, newName);
    calendarSync?.pollNow().catch(() => {});
  });
  ipcMain.handle('calendar:create', async (_e, name) => {
    const id = await calendar.createCalendar(name);
    calendarSync?.pollNow().catch(() => {});
    return id;
  });
  ipcMain.handle('calendar:deleteFromList', async (_e, calendarId) => {
    await calendar.deleteCalendarFromList(calendarId);
    calendarSync?.pollNow().catch(() => {});
  });
  ipcMain.handle('calendar:saveAreaOrder', async (_e, order) => {
    const cfg = await config.load();
    if (!cfg.calendar) cfg.calendar = {};
    cfg.calendar.areaOrder = order;
    await config.save(cfg);
  });

  ipcMain.handle('calendar:saveVisibility', async (_e, visibleIds) => {
    const cfg = await config.load();
    if (!cfg.calendar) cfg.calendar = {};
    cfg.calendar.visibleCalendarIds = visibleIds;
    await config.save(cfg);
    calendarSync.setVisibility(visibleIds);
    await calendarSync.pollNow();
  });
  ipcMain.handle('calendar:saveNotifMinutes', async (_e, minutes) => {
    const cfg = await config.load();
    if (!cfg.calendar) cfg.calendar = {};
    cfg.calendar.notificationMinutesBefore = minutes;
    await config.save(cfg);
    calendarSync.setNotifMinutes(minutes);
  });

  // Store-backed handlers (markdown-based API)
  if (store) {
    ipcMain.handle('store:getAllTasks',     ()                       => store.getAllTasks());
    ipcMain.handle('store:getDeadlines',   ()                       => store.getDeadlines());
    ipcMain.handle('store:getTasksByArea', (_e, area)               => store.getTasksByArea(area));
    ipcMain.handle('store:updateTask',     (_e, id, changes)        => store.updateTask(id, changes));
    ipcMain.handle('store:addTask', (_e, filePath, section, taskLine) => {
      const vaultDir = path.resolve(store.vaultDir);
      const resolved = path.resolve(filePath);
      if (resolved !== vaultDir && !resolved.startsWith(vaultDir + path.sep)) {
        throw new Error(`store:addTask path outside vault: ${filePath}`);
      }
      return store.addTask(resolved, section, taskLine);
    });
    ipcMain.handle('store:removeTask',     (_e, id)                 => store.removeTask(id));
    ipcMain.handle('store:searchTasks',    (_e, query)              => store.searchTasks(query));
    ipcMain.handle('store:getDailyNote',    (_e, date)               => store.getDailyNote(date));
    ipcMain.handle('store:getProjectNote', (_e, area)               => store.getProjectNote(area));
    ipcMain.handle('store:createDailyNote',(_e, date)               => store.createDailyNote(date));
    ipcMain.handle('store:createTask',     (_e, options)            => store.createTask(options));
    ipcMain.handle('store:getAllNotes',     ()                  => store.getAllNotes());
    ipcMain.handle('store:createNote',  (_e, options)       => store.createNote(options));
    ipcMain.handle('store:updateNote',  (_e, id, changes)   => store.updateNote(id, changes));
    ipcMain.handle('store:removeNote',  (_e, id)            => store.removeNote(id));

    ipcMain.handle('store:migrateJson', async () => {
      try {
        const dataDir = path.join(os.homedir(), '.config', 'cowork-dashboard');
        const reminders = await _loadJsonArray(path.join(dataDir, 'reminders.json'));
        const deadlines  = await _loadJsonArray(path.join(dataDir, 'deadliny.json'));
        const notes      = await _loadNoteFiles(path.join(dataDir, 'notes'));
        const fileMap      = buildFileMap(reminders, deadlines, notes);
        const filesWritten = await writeFiles(store.vaultDir, fileMap);
        return {
          filesWritten,
          remindersCount: reminders.length,
          deadlinesCount:  deadlines.length,
          notesCount:      notes.length,
        };
      } catch (err) {
        throw new Error(`Migrace selhala: ${err.message}`);
      }
    });
  }

  ipcMain.handle('system:openPath', (_e, p) => shell.openPath(p));
  ipcMain.handle('system:openDevTools', (e) => e.sender.openDevTools());

  ipcMain.handle('system:selectVaultPath', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      properties: ['openDirectory', 'createDirectory'],
      title: 'Vyber složku vaultu (Cowork OS)',
      buttonLabel: 'Vybrat',
    });
    if (canceled || !filePaths.length) return null;
    const newPath = filePaths[0];
    // Persist the new vault path
    const cfg = await config.load();
    cfg.vaultPath = newPath;
    await config.save(cfg);
    // Relaunch so the new MarkdownStore path takes effect
    app.relaunch();
    app.quit();
    return newPath;
  });
}
