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
  calendar: {
    isConnected:         () => invoke('calendar:isConnected'),
    connect:             () => invoke('calendar:connect'),
    getAuthUrl:          () => invoke('calendar:getAuthUrl'),
    saveCode:            (code) => invoke('calendar:saveCode', code),
    todayEvents:         () => invoke('calendar:todayEvents'),
    upcomingEvents:      (days) => invoke('calendar:upcomingEvents', days),
    createDeadlineEvent: (data) => invoke('calendar:createDeadlineEvent', data),
    deleteDeadlineEvent: (id)   => invoke('calendar:deleteDeadlineEvent', id),
  },
  system: {
    firstRun: () => invoke('system:firstRun'),
    openPath: (p) => invoke('system:openPath', p),
    selectVaultPath: () => invoke('system:selectVaultPath'),
  },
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
  onStoreChanged:  (callback) => ipcRenderer.on('store:changed', callback),
  offStoreChanged: (callback) => ipcRenderer.removeListener('store:changed', callback),
});
