import React, { useState, useEffect } from 'react';
import { useStore } from './store';
import { motion, AnimatePresence } from 'framer-motion';
import { LayoutDashboard, Calendar as CalendarIcon, CheckSquare, Clock as ClockIcon, FileText, Activity, Timer, Archive as ArchiveIcon, Settings as SettingsIcon, Search as SearchIcon, Eye, Ban, Bell } from 'lucide-react';
import Dashboard from './views/Dashboard';
import Reminders from './views/Reminders';
import Notes from './views/Notes';
import Deadlines from './views/Deadlines';
import Calendar from './views/Calendar';
import Habits from './views/Habits';
import Archive from './views/Archive';
import Settings from './views/Settings';
import TimeTracker from './views/TimeTracker';
import CommandPalette from './components/CommandPalette';
import ActiveTimerBar from './components/ActiveTimerBar';
import GlobalDialogs from './components/GlobalDialogs';
import Clock from './components/Clock';
import { useTranslation, dict } from './i18n';

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [isCmdkOpen, setIsCmdkOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(() => localStorage.getItem('sidebar-collapsed') === '1');
  const { refreshDate, refreshAll, getAreas, todayIso, calendars, config, storeEnabled, storeTasks, reminders, deadliny, calendarConnected, areaFilterMode, toggleAreaFilterMode, selectedAreas, toggleSelectedArea, clearSelectedAreas } = useStore();
  const [hiddenIds, setHiddenIds] = useState<string[]>(JSON.parse(localStorage.getItem('cal-hidden-ids') || '[]'));
  const { t } = useTranslation();

  useEffect(() => {
    refreshAll();

    const interval = setInterval(() => {
      refreshDate();
      
      // Deadline notifications
      const now = new Date();
      const allTasks = storeEnabled ? storeTasks.filter((t: any) => t.type === 'deadline') : deadliny;
      allTasks.forEach((d: any) => {
        if (d.status !== 'done' && d.date && d.date.includes('T') && d.notifyBefore && d.notifyBefore !== 'none') {
          const dTime = new Date(d.date).getTime();
          if (!isNaN(dTime)) {
            const notifyAt = dTime - (parseInt(d.notifyBefore) * 60000);
            if (now.getTime() >= notifyAt && now.getTime() < notifyAt + 60000) {
              const minutes = parseInt(d.notifyBefore);
              const t = useStore.getState().language === 'en' ? dict.en : dict.cs;
              
              const timeStr = minutes === 0 ? t.app_notif_now 
                            : minutes >= 1440 ? t.app_notif_days.replace('{count}', (minutes/1440).toString()) 
                            : minutes >= 60 ? t.app_notif_hours.replace('{count}', (minutes/60).toString()) 
                            : t.app_notif_mins.replace('{count}', minutes.toString());
                            
              new window.Notification(`⏳ Deadline: ${d.title}`, { body: t.app_notif_expires.replace('{time}', timeStr) });
            }
          }
        }
      });
    }, 60000); // Check every minute

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshDate();
        refreshAll();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const handleSwitchTab = (e: any) => {
      if (e.detail && e.detail.tab) setActiveTab(e.detail.tab);
    };
    window.addEventListener('switch-tab', handleSwitchTab);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('switch-tab', handleSwitchTab);
    };
  }, [refreshAll, refreshDate, storeEnabled, storeTasks, deadliny]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is typing in an input or textarea
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName)) return;

      if (e.metaKey || e.ctrlKey) {
        if (e.shiftKey && e.key.toLowerCase() === 'n') {
          e.preventDefault();
          if (window.api && window.api.notes) {
             window.api.notes.add({ body: '' }).then(() => {
                setActiveTab('notes');
                // trigger refresh
                refreshAll();
             });
          }
          return;
        }

        switch (e.key.toLowerCase()) {
          case 'f':
          case 'k':
          case 'n': e.preventDefault(); setIsCmdkOpen(true); break;
          case '1': e.preventDefault(); setActiveTab('dashboard'); break;
          case '2': e.preventDefault(); setActiveTab('calendar'); break;
          case '3': e.preventDefault(); setActiveTab('reminders'); break;
          case '4': e.preventDefault(); setActiveTab('deadliny'); break;
          case '5': e.preventDefault(); setActiveTab('notes'); break;
          case '6': e.preventDefault(); setActiveTab('habits'); break;
          case '7': e.preventDefault(); setActiveTab('timetracker'); break;
          case '8': e.preventDefault(); setActiveTab('archive'); break;
          case '9': e.preventDefault(); setActiveTab('settings'); break;
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const toggleSidebar = () => {
    const next = !isCollapsed;
    setIsCollapsed(next);
    localStorage.setItem('sidebar-collapsed', next ? '1' : '0');
  };

  const navItems = [
    { id: 'dashboard',  label: t('sidebar_dashboard'), icon: <LayoutDashboard size={18} /> },
    { id: 'calendar',   label: t('sidebar_calendar'),  icon: <CalendarIcon size={18} /> },
    { id: 'notes',      label: t('sidebar_notes'),     icon: <FileText size={18} /> },
    { id: 'deadliny',   label: t('sidebar_deadlines'), icon: <CheckSquare size={18} /> },
    { id: 'reminders',  label: t('sidebar_reminders'), icon: <Bell size={18} /> },
    { id: 'habits',     label: t('sidebar_habits'),    icon: <Activity size={18} /> },
    { id: 'timetracker',label: t('sidebar_timer'),     icon: <Timer size={18} /> },
  ];

  const areas = getAreas();

  const toggleCalVisibility = (area: any, e: React.MouseEvent) => {
    e.stopPropagation();
    const hidden = JSON.parse(localStorage.getItem('cal-hidden-ids') || '[]');
    const idx = hidden.indexOf(area.calendarId);
    if (idx === -1) hidden.push(area.calendarId);
    else hidden.splice(idx, 1);
    localStorage.setItem('cal-hidden-ids', JSON.stringify(hidden));
    setHiddenIds(hidden);
    
    // trigger state update
    useStore.setState({ calendars: [...calendars] });
    
    const visible = calendars.map(c => c.id).filter(id => !hidden.includes(id));
    if (window.api?.calendar) {
      window.api.calendar.saveVisibility(visible).catch(() => {});
    }
  };

  const areaCount = (areaKey: string) => {
    if (storeEnabled) {
      return storeTasks.filter(t => t.area === areaKey && t.status !== 'done').length;
    }
    return reminders.filter(r => r.area === areaKey && r.status !== 'done').length
         + deadliny.filter(d => d.area === areaKey).length;
  };

  const calDisplayName = (summary: string) => {
    let name = summary;
    if (name.includes('@')) name = name.split('@')[0];
    if (name.length > 18) name = name.slice(0, 17) + '…';
    return name;
  };

  return (
    <div className={`app ${isCollapsed ? 'sidebar-collapsed' : ''}`}>
      <GlobalDialogs />
      <aside className={`sidebar ${isCollapsed ? 'is-collapsed' : ''}`} id="sidebar">
        <div className="sidebar__title">
          <span className="sidebar__title-text">Cowork OS</span>
          <button className="sidebar__toggle" title={isCollapsed ? t('app_expand_sidebar') : t('app_collapse_sidebar')} onClick={toggleSidebar}>
            {isCollapsed ? '›' : '‹'}
          </button>
        </div>

        {navItems.map(item => (
          <button 
            key={item.id}
            className={`sidebar__item ${activeTab === item.id ? 'is-active' : ''}`}
            title={isCollapsed ? item.label : ''}
            onClick={() => setActiveTab(item.id)}
          >
            <span className="sidebar__item-icon">{item.icon}</span>
            <span className="sidebar__item-label">{item.label}</span>
          </button>
        ))}

        <div className="sidebar__bottom">
          {areas.length > 0 ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingRight: '12px', marginBottom: '8px' }}>
                <div className="sidebar__section-label" style={{ marginBottom: 0 }}>{t('app_areas')}</div>
                {!isCollapsed && (
                  <div style={{ display: 'flex', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border)', borderRadius: '14px', padding: '2px', cursor: 'pointer', gap: '2px', flexShrink: 0 }} onClick={toggleAreaFilterMode} title={areaFilterMode === 'inclusive' ? t('app_filter_inclusive') : t('app_filter_exclusive')}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '3px 8px', borderRadius: '12px', background: areaFilterMode === 'inclusive' ? 'var(--bg-item)' : 'transparent', boxShadow: areaFilterMode === 'inclusive' ? '0 1px 4px rgba(0,0,0,0.3)' : 'none', color: areaFilterMode === 'inclusive' ? '#fff' : 'var(--text-ghost)', opacity: areaFilterMode === 'inclusive' ? 1 : 0.4, transition: 'all 0.2s ease-out' }}><Eye size={14} /></div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '3px 8px', borderRadius: '12px', background: areaFilterMode === 'exclusive' ? 'var(--bg-item)' : 'transparent', boxShadow: areaFilterMode === 'exclusive' ? '0 1px 4px rgba(0,0,0,0.3)' : 'none', color: areaFilterMode === 'exclusive' ? '#fff' : 'var(--text-ghost)', opacity: areaFilterMode === 'exclusive' ? 1 : 0.4, transition: 'all 0.2s ease-out' }}><Ban size={14} /></div>
                  </div>
                )}
              </div>
              
              <div 
                className={`sidebar__cal-item ${selectedAreas.length === 0 ? 'is-active' : ''}`} 
                title={isCollapsed ? t('app_all_areas') : ''}
                onClick={clearSelectedAreas}
              >
                <span className="sidebar__cal-dot" style={{ background: 'var(--text-muted)' }}></span>
                <span className="sidebar__cal-name" style={{ color: 'var(--text-primary)' }}>{t('app_all_areas')}</span>
              </div>

              {areas.map((area, idx) => {
                const isHidden = hiddenIds.includes(area.calendarId);
                const count = areaCount(area.key);
                const isSelected = selectedAreas.includes(area.key);

                return (
                  <div 
                    key={`${area.key}-${idx}`}
                    className={`sidebar__cal-item ${isHidden ? 'is-hidden' : ''} ${isSelected ? 'is-active' : ''}`}
                    title={isCollapsed ? area.label : ''}
                    onClick={() => toggleSelectedArea(area.key)}
                  >
                    <span 
                      className="sidebar__cal-dot" 
                      style={{ background: area.color }}
                      title={isHidden ? t('app_show_cal') : t('app_hide_cal')}
                      onClick={(e) => toggleCalVisibility(area, e)}
                    ></span>
                    <span className="sidebar__cal-name" title={area.label} style={{ textDecoration: (areaFilterMode === 'exclusive' && isSelected) ? 'line-through' : 'none', opacity: (areaFilterMode === 'exclusive' && isSelected) ? 0.6 : 1 }}>{calDisplayName(area.label)}</span>
                    {count > 0 && <span className="sidebar__area-count">{count}</span>}
                  </div>
                )
              })}
            </>
          ) : !calendarConnected ? (
            !isCollapsed ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px 2px', fontSize: '11px', color: 'var(--text-muted)' }}>
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', display: 'inline-block', flexShrink: 0, background: 'var(--urgency-yellow)' }}></span>
                {t('app_connect_gcal')}
              </div>
            ) : (
              <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--urgency-yellow)', margin: '8px auto 0' }} title={t('app_connect_gcal')}></div>
            )
          ) : null}

          <div style={{ height: '1px', background: 'var(--border-item)', margin: '8px 0 6px' }}></div>

          <button className={`sidebar__item ${activeTab === 'archive' ? 'is-active' : ''}`} style={{ fontSize: '13px', color: 'var(--text-dimmed)' }} title={isCollapsed ? t('sidebar_archive') : ''} onClick={() => setActiveTab('archive')}>
            <span className="sidebar__item-icon"><ArchiveIcon size={18} /></span><span className="sidebar__item-label">{t('sidebar_archive')}</span>
          </button>
          
          <button className={`sidebar__item ${activeTab === 'settings' ? 'is-active' : ''}`} style={{ fontSize: '13px', color: 'var(--text-dimmed)' }} title={isCollapsed ? t('sidebar_settings') : ''} onClick={() => setActiveTab('settings')}>
            <span className="sidebar__item-icon"><SettingsIcon size={18} /></span><span className="sidebar__item-label">{t('sidebar_settings')}</span>
          </button>
        </div>
      </aside>

      <div className="app__content">
        <div className="topbar">
          <button className="topbar__search" id="topbar-search" onClick={() => setIsCmdkOpen(true)}>
            <SearchIcon size={16} /> {t('search_placeholder')} (Cmd+F)
          </button>
          <div style={{ flex: 1 }} />
          <ActiveTimerBar />
          <Clock />
        </div>

        <div className="view" id="view" style={{ display: activeTab === 'calendar' ? 'none' : 'block' }}>
          <AnimatePresence mode="wait">
            {activeTab !== 'calendar' && (
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 10, scale: 0.99 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.99 }}
                transition={{ type: 'spring', damping: 22, stiffness: 350 }}
                style={{ height: '100%' }}
              >
                {activeTab === 'dashboard' ? (
                  <Dashboard />
                ) : activeTab === 'reminders' ? (
                  <Reminders />
                ) : activeTab === 'notes' ? (
                  <Notes />
                ) : activeTab === 'deadliny' ? (
                  <Deadlines />
                ) : activeTab === 'habits' ? (
                  <Habits />
                ) : activeTab === 'timetracker' ? (
                  <TimeTracker />
                ) : activeTab === 'archive' ? (
                  <Archive />
                ) : activeTab === 'settings' ? (
                  <Settings />
                ) : (
                  <div className="empty">
                    (Tento pohled čeká na přepis z Vanilla JS.)
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Webview Calendar is rendered alongside views but hidden via CSS if not active */}
        <div className="view view--webview" id="view-calendar" style={{ display: activeTab === 'calendar' ? 'flex' : 'none' }}>
          <Calendar />
        </div>
        
        <CommandPalette isOpen={isCmdkOpen} onClose={() => setIsCmdkOpen(false)} />
      </div>
    </div>
  );
}
