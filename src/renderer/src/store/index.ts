import { create } from 'zustand';

export interface Reminder { id: string; name: string; date: string | null; urgency: number; [key: string]: any; }
export interface Deadline { id: string; name: string; date: string | null; urgency: number; [key: string]: any; }
export interface Note { id: string; title: string; body: string; created: string; updated: string; area?: string; }
export interface StoreTask { id: string; title: string; status: string; deadline?: string; completedAt?: string; [key: string]: any; }
export interface CalendarEvent { id: string; title: string; start: string; end: string; allDay: boolean; [key: string]: any; }
export interface Habit { id: string; name: string; type: string; [key: string]: any; }
export interface TimeLog { id: string; taskName: string; startTime: string; endTime?: string; duration?: number; area?: string; }
export interface Config { areas?: string[]; vaultPath?: string; [key: string]: any; }

export interface AppState {
  config: Config | null;
  reminders: Reminder[];
  deadliny: Deadline[];
  notes: Note[];
  notesGrouped: Record<string, Note[]>;
  storeTasks: StoreTask[];
  storeNotes: Note[];
  storeEnabled: boolean;
  todayIso: string;
  calendarConnected: boolean | null;
  calendarEvents: CalendarEvent[];
  calendars: any[];
  habits: Habit[];
  habitsLog: Record<string, Record<string, any>>;
  timeLogs: TimeLog[];
  activeTimer: { id: string, taskName: string, startTime: string, area?: string } | null;
  
  areaFilterMode: 'inclusive' | 'exclusive';
  selectedAreas: string[];
  
  language: 'cs' | 'en';
  setLanguage: (lang: 'cs' | 'en') => void;
  
  refreshAll: () => Promise<void>;
  refreshCalendar: () => Promise<void>;
  getAreas: () => any[];
  startTimer: (taskName: string, area?: string) => void;
  stopTimer: () => Promise<void>;
  refreshDate: () => void;
  
  toggleAreaFilterMode: () => void;
  toggleSelectedArea: (areaKey: string) => void;
  clearSelectedAreas: () => void;
}

export const useStore = create<AppState>((set, get) => ({
  config: null,
  reminders: [],
  deadliny: [],
  notes: [],
  notesGrouped: { _none: [] },
  storeTasks: [],
  storeNotes: [],
  storeEnabled: false,
  todayIso: new Date().toISOString().slice(0, 10),
  calendarConnected: null,
  calendarEvents: [],
  calendars: [],
  habits: [],
  habitsLog: {},
  timeLogs: [],
  activeTimer: (() => {
    try {
      const stored = localStorage.getItem('activeTimer');
      return stored ? JSON.parse(stored) : null;
    } catch { return null; }
  })(),
  
  areaFilterMode: (localStorage.getItem('areaFilterMode') as 'inclusive' | 'exclusive') || 'inclusive',
  selectedAreas: [],
  
  language: (localStorage.getItem('app-language') as 'cs' | 'en') || 'cs',
  setLanguage: (lang) => {
    localStorage.setItem('app-language', lang);
    set({ language: lang });
  },
  
  toggleAreaFilterMode: () => set((state) => {
    const newMode = state.areaFilterMode === 'inclusive' ? 'exclusive' : 'inclusive';
    localStorage.setItem('areaFilterMode', newMode);
    return { areaFilterMode: newMode };
  }),
  toggleSelectedArea: (areaKey) => set((state) => {
    const isSelected = state.selectedAreas.includes(areaKey);
    if (isSelected) {
      return { selectedAreas: state.selectedAreas.filter(a => a !== areaKey) };
    } else {
      return { selectedAreas: [...state.selectedAreas, areaKey] };
    }
  }),
  clearSelectedAreas: () => {
    set({ selectedAreas: [] });
  },
  
  refreshDate: () => {
    const newIso = new Date().toISOString().slice(0, 10);
    const oldIso = get().todayIso;
    if (newIso !== oldIso) {
      set({ todayIso: newIso });
      get().refreshAll();
    }
  },

  refreshAll: async () => {
    if (!window.api) return;
    
    // Fetch base data concurrently
    const [
      config,
      reminders,
      deadliny,
      notes,
      notesGrouped,
      calendarConnected,
      habitsRes,
      timeLogs
    ] = await Promise.all([
      window.api.config.load(),
      window.api.reminders.list(),
      window.api.deadliny.list(),
      window.api.notes.list(),
      window.api.notes.groupByArea(),
      window.api.calendar.isConnected().catch(() => null),
      window.api.habits.getAll().catch(() => ({ habits: [], log: {} })),
      window.api.timetracker ? window.api.timetracker.getAll().catch(() => []) : Promise.resolve([])
    ]);

    let storeEnabled = false;
    let storeTasks = [];
    let storeNotes = [];
    if (window.api.store) {
      storeEnabled = true;
      const [tasks, nts] = await Promise.all([
        window.api.store.getAllTasks().catch(() => []),
        window.api.store.getAllNotes().catch(() => [])
      ]);
      storeTasks = tasks;
      storeNotes = nts;
    }

    const habits = habitsRes.habits || [];
    const habitsLog = habitsRes.log || {};

    set({
      config,
      reminders,
      deadliny,
      notes,
      notesGrouped,
      storeEnabled,
      storeTasks,
      storeNotes,
      calendarConnected,
      habits,
      habitsLog,
      timeLogs
    });
    
    await get().refreshCalendar();
  },

  refreshCalendar: async () => {
    if (!window.api?.calendar?.getCached) return;
    try {
      const { calendars, events } = await window.api.calendar.getCached();
      set({ calendars: calendars ?? [], calendarEvents: events ?? [] });
    } catch { /* ignore */ }
  },

  startTimer: (taskName: string, area?: string) => {
    const newTimer = {
      id: crypto.randomUUID(),
      taskName,
      area,
      startTime: new Date().toISOString()
    };
    localStorage.setItem('activeTimer', JSON.stringify(newTimer));
    set({ activeTimer: newTimer });
  },

  stopTimer: async () => {
    const { activeTimer } = get();
    if (!activeTimer) return;
    
    if (window.api?.timetracker) {
      await window.api.timetracker.save({
        ...activeTimer,
        endTime: new Date().toISOString()
      });
    }
    
    localStorage.removeItem('activeTimer');
    set({ activeTimer: null });
    await get().refreshAll();
  },

  getAreas: () => {
    const { calendars, config, storeEnabled, storeNotes } = get();
    
    const isAreaCalendar = (cal: any) => !cal.id.includes('#holiday@');
    
    const stripEmojis = (str: string) => {
      return str.replace(/[^\p{L}\p{N}\s_-]/gu, '').trim();
    };

    const calendarToArea = (cal: any) => {
      return { key: stripEmojis(cal.summary), label: cal.summary, color: cal.backgroundColor, calendarId: cal.id };
    };

    const areas = (calendars || []).filter(isAreaCalendar).map(calendarToArea);
    
    // Zahrnout i oblasti ze storu (z úkolů i poznámek)
    if (storeEnabled) {
      const { storeTasks, storeNotes } = get();
      const allItems = [...(storeTasks || []), ...(storeNotes || [])];
      for (const item of allItems) {
        if (item.area) {
          const pureArea = stripEmojis(item.area);
          if (pureArea.toLowerCase() === 'wafsd') continue;
          if (pureArea && !areas.find(a => a.key === pureArea)) {
            areas.push({ key: pureArea, label: pureArea, color: 'var(--cal-blue)', calendarId: '' });
          }
        }
      }
    }

    const order = config?.calendar?.areaOrder ?? [];
    
    if (!order.length) return areas;
    
    return [...areas].sort((a, b) => {
      const ai = order.indexOf(a.calendarId);
      const bi = order.indexOf(b.calendarId);
      return (ai === -1 ? Infinity : ai) - (bi === -1 ? Infinity : bi);
    });
  }
}));

// Setup IPC listeners safely (runs once on import in renderer)
if (typeof window !== 'undefined' && window.api) {
  if (window.api.onStoreChanged) {
    window.api.onStoreChanged(async () => {
      await useStore.getState().refreshAll();
    });
  }

  if (window.api.onCalendarChanged) {
    window.api.onCalendarChanged((data: any) => {
      useStore.setState({
        calendars: data.calendars ?? [],
        calendarEvents: data.events ?? []
      });
    });
  }
}
