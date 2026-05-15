import { ipcMain } from 'electron';
import * as calendar from './services/calendar.js';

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

  ipcMain.handle('calendar:isConnected',          () => calendar.isConnected());
  ipcMain.handle('calendar:connect',              () => calendar.connectWithCallback());
  ipcMain.handle('calendar:getAuthUrl',           () => calendar.getAuthUrl());
  ipcMain.handle('calendar:saveCode',             (_e, code) => calendar.saveCode(code));
  ipcMain.handle('calendar:todayEvents',          () => calendar.todayEvents());
  ipcMain.handle('calendar:upcomingEvents',       (_e, days) => calendar.upcomingEvents(days));
  ipcMain.handle('calendar:createDeadlineEvent',  (_e, data) => calendar.createDeadlineEvent(data));
  ipcMain.handle('calendar:deleteDeadlineEvent',  (_e, id)   => calendar.deleteDeadlineEvent(id));
}
