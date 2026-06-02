const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

const calendarChangedListeners = new Map();
const storeChangedListeners = new Map();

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
    list:         ()      => invoke('notes:list'),
    add:          (note)  => invoke('notes:add', note),
    update:       (id, n) => invoke('notes:update', id, n),
    remove:       (id)    => invoke('notes:remove', id),
    groupByArea:  ()      => invoke('notes:groupByArea'),
    saveImage:    (img)   => invoke('notes:saveImage', img),
    exportPdf:    (id)    => invoke('notes:exportPdf', id),
    exportMarkdown: (id)  => invoke('notes:exportMarkdown', id),
  },
  config: {
    load: () => invoke('config:load'),
    save: (cfg) => invoke('config:save', cfg),
  },
  calendar: {
    isConnected:         () => invoke('calendar:isConnected'),
    connect:             () => invoke('calendar:connect'),
    disconnect:          () => invoke('calendar:disconnect'),
    getAuthUrl:          () => invoke('calendar:getAuthUrl'),
    saveCode:            (code) => invoke('calendar:saveCode', code),
    todayEvents:         () => invoke('calendar:todayEvents'),
    upcomingEvents:      (days) => invoke('calendar:upcomingEvents', days),
    createDeadlineEvent: (data) => invoke('calendar:createDeadlineEvent', data),
    deleteDeadlineEvent: (id)   => invoke('calendar:deleteDeadlineEvent', id),
    listCalendars:    ()                           => invoke('calendar:listCalendars'),
    getCached:        ()                           => invoke('calendar:getCached'),
    syncNow:          ()                           => invoke('calendar:syncNow'),
    createEvent:      (calId, data)               => invoke('calendar:createEvent', calId, data),
    updateEvent:      (calId, evId, patch)         => invoke('calendar:updateEvent', calId, evId, patch),
    deleteEvent:      (calId, evId)               => invoke('calendar:deleteEvent', calId, evId),
    moveEvent:        (calId, evId, s, e, allDay) => invoke('calendar:moveEvent', calId, evId, s, e, allDay),
    saveVisibility:   (ids)                       => invoke('calendar:saveVisibility', ids),
    saveNotifMinutes: (min)                       => invoke('calendar:saveNotifMinutes', min),
    rename:           (id, name)                  => invoke('calendar:rename', id, name),
    create:           (name)                      => invoke('calendar:create', name),
    deleteFromList:   (id)                        => invoke('calendar:deleteFromList', id),
    saveAreaOrder:    (order)                     => invoke('calendar:saveAreaOrder', order),
  },
  tasks: {
    isConnected:    ()              => invoke('tasks:isConnected'),
    syncDeadline:   (deadline)      => invoke('tasks:syncDeadline', deadline),
    unsyncDeadline: (googleTaskId)  => invoke('tasks:unsyncDeadline', googleTaskId),
  },
  habits: {
    getAll:       ()                          => invoke('habits:get-all'),
    saveHabits:   (arr)                       => invoke('habits:save-habits', arr),
    saveLogEntry: (date, habitId, entry)      => invoke('habits:save-log-entry', date, habitId, entry),
    deleteHabit:  (id)                        => invoke('habits:delete-habit', id),
    reorder:      (ids)                       => invoke('habits:reorder', ids),
  },
  timetracker: {
    getAll:       ()           => invoke('timetracker:get-all'),
    save:         (log)        => invoke('timetracker:save', log),
    delete:       (id)         => invoke('timetracker:delete', id),
  },
  system: {
    firstRun: () => invoke('system:firstRun'),
    openPath: (p) => invoke('system:openPath', p),
    selectVaultPath: () => invoke('system:selectVaultPath'),
    updateTimer: (t) => ipcRenderer.send('timer:update', t),
    spotifyNowPlaying: () => invoke('spotify:now-playing'),
  },
  openDevTools: () => invoke('system:openDevTools'),
  store: {
    getAllTasks:     ()                           => invoke('store:getAllTasks'),
    getDeadlines:   ()                           => invoke('store:getDeadlines'),
    getTasksByArea: (area)                       => invoke('store:getTasksByArea', area),
    updateTask:     (id, changes)                => invoke('store:updateTask', id, changes),
    addTask:        (filePath, section, line)    => invoke('store:addTask', filePath, section, line),
    removeTask:     (id)                         => invoke('store:removeTask', id),
    searchTasks:    (query)                      => invoke('store:searchTasks', query),
    getDailyNote:    (date)                      => invoke('store:getDailyNote', date),
    getProjectNote:  (area)                      => invoke('store:getProjectNote', area),
    createDailyNote: (date)                      => invoke('store:createDailyNote', date),
    createTask:      (options)                   => invoke('store:createTask', options),
    getAllNotes: ()               => invoke('store:getAllNotes'),
    createNote:  (options)       => invoke('store:createNote', options),
    updateNote:  (id, changes)   => invoke('store:updateNote', id, changes),
    removeNote:  (id)            => invoke('store:removeNote', id),
    migrateJson: () => invoke('store:migrateJson'),
  },
  onStoreChanged:  (cb) => {
    const wrapper = (_e, data) => cb(data);
    storeChangedListeners.set(cb, wrapper);
    ipcRenderer.on('store:changed', wrapper);
  },
  offStoreChanged: (cb) => {
    const wrapper = storeChangedListeners.get(cb);
    if (wrapper) {
      ipcRenderer.removeListener('store:changed', wrapper);
      storeChangedListeners.delete(cb);
    }
  },
  onCalendarChanged:  (cb) => {
    const wrapper = (_e, data) => cb(data);
    calendarChangedListeners.set(cb, wrapper);
    ipcRenderer.on('calendar:changed', wrapper);
  },
  offCalendarChanged: (cb) => {
    const wrapper = calendarChangedListeners.get(cb);
    if (wrapper) {
      ipcRenderer.removeListener('calendar:changed', wrapper);
      calendarChangedListeners.delete(cb);
    }
  },
});
