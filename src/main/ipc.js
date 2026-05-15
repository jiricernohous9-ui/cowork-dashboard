import { ipcMain } from 'electron';
import path from 'node:path';
import * as calendar from './services/calendar.js';

export function registerIpc({ reminders, deadliny, notes, config, store }) {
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

  ipcMain.handle('calendar:isConnected',          () => calendar.isConnected());
  ipcMain.handle('calendar:connect',              () => calendar.connectWithCallback());
  ipcMain.handle('calendar:getAuthUrl',           () => calendar.getAuthUrl());
  ipcMain.handle('calendar:saveCode',             (_e, code) => calendar.saveCode(code));
  ipcMain.handle('calendar:todayEvents',          () => calendar.todayEvents());
  ipcMain.handle('calendar:upcomingEvents',       (_e, days) => calendar.upcomingEvents(days));
  ipcMain.handle('calendar:createDeadlineEvent',  (_e, data) => calendar.createDeadlineEvent(data));
  ipcMain.handle('calendar:deleteDeadlineEvent',  (_e, id)   => calendar.deleteDeadlineEvent(id));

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
  }
}
