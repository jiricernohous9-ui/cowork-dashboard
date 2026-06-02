import { showToast, confirmDialog, promptDialog } from '../utils/dialogs';
import React, { useState, KeyboardEvent, useEffect, useRef } from 'react';
import { useStore } from '../store';
import { LayoutDashboard, CheckCircle2, List, Play, CheckSquare, Sparkles, AlertTriangle, Flame } from 'lucide-react';

import { daysUntil } from '../utils/helpers';
import { useTranslation } from '../i18n';

function urgencyBadgeClass(days: number) {
  if (days <= 1) return 'badge--red';
  if (days <= 7) return 'badge--yellow';
  return 'badge--green';
}
import SpotifyWidget from '../components/SpotifyWidget';

const ProgressRing = ({ radius, stroke, progress, children }: { radius: number, stroke: number, progress: number, children: React.ReactNode }) => {
  const normalizedRadius = radius - stroke * 2;
  const circumference = normalizedRadius * 2 * Math.PI;
  const strokeDashoffset = circumference - (progress / 100) * circumference;

  return (
    <div style={{ position: 'relative', width: radius * 2, height: radius * 2, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <svg height={radius * 2} width={radius * 2} style={{ position: 'absolute', transform: 'rotate(-90deg)' }}>
        <circle
          stroke="var(--bg-item)"
          fill="transparent"
          strokeWidth={stroke}
          r={normalizedRadius}
          cx={radius}
          cy={radius}
        />
        <circle
          stroke="var(--accent)"
          fill="transparent"
          strokeWidth={stroke}
          strokeDasharray={circumference + ' ' + circumference}
          style={{ strokeDashoffset, transition: 'stroke-dashoffset 0.5s ease-out' }}
          strokeLinecap="round"
          r={normalizedRadius}
          cx={radius}
          cy={radius}
        />
      </svg>
      {children}
    </div>
  );
};

export default function Dashboard() {
  const { 
    todayIso, config, reminders, deadliny, storeEnabled, storeTasks, getAreas, calendarEvents, calendarConnected, refreshAll, habits, habitsLog, startTimer
  } = useStore();
  
  const [quickText, setQuickText] = useState('');
  const areas = getAreas();
  const scrollRef = useRef<HTMLDivElement>(null);
  const { t } = useTranslation();

  useEffect(() => {
    if (calendarConnected) {
      setTimeout(() => {
        if (scrollRef.current) {
          const todayEl = scrollRef.current.querySelector('.is-today') as HTMLDivElement;
          if (todayEl) {
            const containerCenter = scrollRef.current.clientWidth / 2;
            const elCenter = todayEl.offsetLeft + todayEl.clientWidth / 2;
            scrollRef.current.scrollTo({ left: elCenter - containerCenter, behavior: 'instant' });
          }
        }
      }, 50);
    }
  }, [todayIso, calendarConnected]);

  // Urgent Items
  const urgent: any[] = [];
  const overdue: any[] = [];
  
  const processTask = (title: string, date: string) => {
    if (!date) return;
    const d = daysUntil(date, todayIso);
    if (d === 0 || d === 1) urgent.push({ title, date, days: d });
    else if (d < 0) overdue.push({ title, date, days: d });
  };

  if (storeEnabled) {
    storeTasks.forEach(t => {
      if (t.status !== 'done' && t.status !== 'archived') processTask(t.title, t.deadline);
    });
  } else {
    reminders.forEach(r => {
      if (r.status !== 'done' && r.status !== 'archived') processTask(r.title, r.deadline);
    });
    deadliny.forEach(d => {
      if (d.status !== 'done' && d.status !== 'archived') processTask(d.title, d.date);
    });
  }
  urgent.sort((a, b) => a.days - b.days);
  overdue.sort((a, b) => b.days - a.days); // least overdue first (-1 before -10)

  const getUrgentText = (count: number) => {
    if (count === 1) return `1 ${t('dash_urgent_deadlines')}`; // Fallback simple text for grammar
    return `${count} ${t('dash_urgent_deadlines')}`;
  };

  // Top 3
  let top: any[] = [];
  if (storeEnabled) {
    const doing = storeTasks.filter(t => t.status === 'doing');
    const todayDue = storeTasks.filter(t => t.status === 'todo' && t.deadline === todayIso);
    top.push(...doing, ...todayDue);
    if (top.length < 3) {
      const more = storeTasks
        .filter(t => t.status === 'todo' && t.deadline && daysUntil(t.deadline, todayIso) >= 0 && !top.includes(t))
        .sort((a, b) => a.deadline.localeCompare(b.deadline));
      top.push(...more);
    }
  } else {
    const doing = reminders.filter(r => r.status === 'doing');
    const todayTodo = reminders.filter(r => r.status === 'todo' && r.deadline === todayIso);
    top.push(...doing, ...todayTodo);
    if (top.length < 3) {
      const more = reminders
        .filter(r => r.status === 'todo' && r.deadline && daysUntil(r.deadline, todayIso) >= 0 && !top.includes(r))
        .sort((a, b) => a.deadline.localeCompare(b.deadline));
      top.push(...more);
    }
  }
  top = top.slice(0, 3); // Ensure exactly up to 3 items

  // Doing Now
  const doing = storeEnabled 
    ? storeTasks.filter(t => t.status === 'doing')
    : reminders.filter(r => r.status === 'doing');

  const hiddenIds = JSON.parse(localStorage.getItem('cal-hidden-ids') || '[]');

  // Calendar: 2 days back, today, 7 days forward (total 10 days)
  const todayDateObj = new Date(todayIso + 'T12:00:00');
  const dayNames = [t('day_sunday'), t('day_monday'), t('day_tuesday'), t('day_wednesday'), t('day_thursday'), t('day_friday'), t('day_saturday')];
  const weekDays = Array.from({ length: 10 }).map((_, idx) => {
    const i = idx - 2; // -2, -1, 0, 1, ..., 7
    const d = new Date(todayDateObj);
    d.setDate(d.getDate() + i);
    const iso = d.toISOString().slice(0, 10);
    const events = calendarEvents.filter(e => {
      if (hiddenIds.includes(e.calendarId)) return false;
      if (e.isAllDay) {
        if (e.start && e.end) {
          return iso >= e.start && iso < e.end;
        }
        return e.start === iso;
      }
      return (e.start || '').startsWith(iso);
    });
    
    // Sort events to maintain consistent horizontal alignment (like Google Calendar):
    events.sort((a, b) => {
      // 1. All-day (and multi-day) events ALWAYS go before timed events
      if (a.isAllDay && !b.isAllDay) return -1;
      if (!a.isAllDay && b.isAllDay) return 1;

      if (a.isAllDay && b.isAllDay) {
        // a) Earliest start date first (keeps multi-day events in consistent vertical order)
        const cmpStart = (a.start || '').localeCompare(b.start || '');
        if (cmpStart !== 0) return cmpStart;
        
        // b) Longer duration first
        const getDuration = (e) => {
          if (!e.start || !e.end) return 0;
          return new Date(e.end).getTime() - new Date(e.start).getTime();
        };
        const durA = getDuration(a);
        const durB = getDuration(b);
        if (durA !== durB) return durB - durA;
        
        // c) Alphabetical tie-breaker
        return (a.summary || '').localeCompare(b.summary || '');
      }

      // 2. Timed events
      // a) Earliest start time first
      const cmpTime = (a.start || '').localeCompare(b.start || '');
      if (cmpTime !== 0) return cmpTime;
      
      // b) Alphabetical tie-breaker
      return (a.summary || '').localeCompare(b.summary || '');
    });

    let label = dayNames[d.getDay()];
    if (i === 0) label = `${t('date_today')} (${d.getDate()}.${d.getMonth() + 1}.)`;
    else if (i === 1) label = `${t('date_tomorrow')} (${d.getDate()}.${d.getMonth() + 1}.)`;
    else if (i === -1) label = `${t('dash_yesterday')} (${d.getDate()}.${d.getMonth() + 1}.)`;
    else label = `${dayNames[d.getDay()]} (${d.getDate()}.${d.getMonth() + 1}.)`;

    return { iso, label, events, isToday: i === 0 };
  });

  // Daily Progress
  let todayTasksCount = 0;
  let todayDoneCount = 0;
  if (storeEnabled) {
    const todayTs = storeTasks.filter(t => t.deadline === todayIso || (t.status === 'done' && t.completedAt?.startsWith(todayIso)));
    todayTasksCount = todayTs.length;
    todayDoneCount = todayTs.filter(t => t.status === 'done').length;
  } else {
    const todayRem = reminders.filter(r => r.deadline === todayIso);
    todayTasksCount += todayRem.length;
    todayDoneCount += todayRem.filter(r => r.status === 'done').length;
    const todayDdl = deadliny.filter(d => d.date === todayIso);
    todayTasksCount += todayDdl.length;
    todayDoneCount += todayDdl.filter(d => d.status === 'done').length;
  }
  const progressPercent = todayTasksCount > 0 ? Math.round((todayDoneCount / todayTasksCount) * 100) : 0;

  // Heatmap Data (last 14 days)
  const heatmapDays = [];
  const todayObj = new Date(todayIso + 'T12:00:00');
  for (let i = 13; i >= 0; i--) {
    const d = new Date(todayObj);
    d.setDate(d.getDate() - i);
    const iso = d.toISOString().slice(0, 10);
    const activeHabits = habits.filter(h => !h.archivedAt || h.archivedAt > iso);
    const total = activeHabits.length;
    let done = 0;
    if (habitsLog[iso]) {
      done = Object.values(habitsLog[iso]).filter((l: any) => l.status === 'done').length;
    }
    const score = total > 0 ? done / total : 0;
    heatmapDays.push({ iso, score, total, done, dateObj: d });
  }

  const handleQuickCapture = async (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && quickText.trim()) {
      try {
        const title = quickText.trim();
        let area = null;
        const lower = title.toLowerCase();
        
        const validAreas = areas.map(a => a.key);
        const keywords = config?.areaKeywords || {};
        for (const [key, kws] of Object.entries(keywords)) {
           if (validAreas.includes(key) && (kws as string[]).some(kw => lower.includes(kw.toLowerCase()))) {
             area = key;
             break;
           }
        }
        
        if (storeEnabled && window.api.store) {
          await window.api.store.createTask({ title, area, type: 'reminder' });
        } else {
          await window.api.notes.add({ body: title });
        }
        setQuickText('');
        refreshAll();
      } catch (err: any) {
        showToast('Chyba: ' + err.message, 'error');
      }
    }
  };

  const handleConnectCalendar = async () => {
    try {
      const url = await window.api.calendar.getAuthUrl();
      showToast(t('google_cal_auth_msg') + url, 'error');
      const code = await promptDialog(t('google_cal_auth_prompt'));
      if (code) { 
        await window.api.calendar.saveCode(code.trim()); 
        refreshAll(); 
      }
    } catch (err: any) {
      showToast(err.message === 'NO_CREDENTIALS' ? t('google_cal_no_credentials') : err.message, 'error');
    }
  };

  return (
    <div style={{ maxWidth: '800px', margin: '0 auto' }}>
      {/* Morning Briefing */}
      <div style={{ 
        background: 'linear-gradient(135deg, var(--bg-item) 0%, var(--bg-elevated) 100%)', 
        border: '1px solid var(--border-item)', 
        borderRadius: 'var(--radius-card)', 
        padding: '24px', 
        marginBottom: '24px', 
        display: 'flex', 
        alignItems: 'center', 
        gap: '20px',
        boxShadow: '0 4px 20px rgba(0,0,0,0.08)'
      }}>
        <div style={{ color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <ProgressRing radius={32} stroke={4} progress={progressPercent}>
            <Sparkles size={28} />
          </ProgressRing>
        </div>
        <div style={{ flex: 1 }}>
          <h3 style={{ margin: '0 0 6px 0', fontSize: '20px', color: 'var(--text-primary)', fontWeight: 600 }}>{t('dash_greeting')}</h3>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '14px', lineHeight: 1.5 }}>
            {t('dash_today_tasks_1')} <strong style={{ color: 'var(--text-primary)' }}>{todayTasksCount} {t('dash_today_tasks_2')}</strong>
            {calendarEvents.filter(e => (e.start || '').startsWith(todayIso)).length > 0 
              ? ` ${t('dash_cal_events')} ${calendarEvents.filter(e => (e.start || '').startsWith(todayIso)).length} ${t('dash_cal_events_2')}` 
              : '.'} 
            {urgent.length > 0 ? (
              <span> {t('dash_focus')} <Flame size={14} style={{ display: 'inline', verticalAlign: '-2px', color: 'var(--urgency-red)' }} /> <strong style={{ color: 'var(--urgency-red)' }}>{urgent.length} {t('dash_urgent_deadlines')}</strong>.</span>
            ) : (
              <span> <CheckCircle2 size={14} style={{ display: 'inline', verticalAlign: '-2px', color: 'var(--urgency-green)' }} /> {t('dash_clean_desk')}</span>
            )}
            {overdue.length > 0 && (
              <span style={{ display: 'block', marginTop: '6px', color: 'var(--urgency-yellow)' }}>
                <AlertTriangle size={14} style={{ display: 'inline', verticalAlign: '-2px' }} /> {t('dash_overdue_reminders')} {overdue.length} {t('dash_overdue_reminders_2')}
              </span>
            )}
          </p>
          <div style={{ marginTop: '12px', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)' }}>{progressPercent}% hotovo</span>
          </div>
        </div>
        <div style={{ flexShrink: 0 }}>
          <button className="btn btn--primary" style={{ padding: '10px 20px', fontSize: '14px', borderRadius: 'var(--radius-btn)' }} onClick={() => startTimer(t('dash_new_work'), undefined)}>
            <Play size={14} style={{marginRight: "6px"}} /> {t('dash_btn_start_work')}
          </button>
        </div>
      </div>
      
      {/* Horizontal Calendar */}
      <div style={{ marginBottom: '24px' }}>
        <div className="section-label">{t('dash_cal_this_week')}</div>
        {!calendarConnected ? (
          <div className="card" style={{ padding: '12px 16px' }}>
            <button className="btn btn--ghost btn--sm" onClick={handleConnectCalendar}>{t('dash_btn_connect_gcal')}</button>
          </div>
        ) : (
          <div style={{ position: 'relative', marginBottom: '20px' }}>
            <div 
              ref={scrollRef}
              style={{ 
                display: 'flex', 
                overflowX: 'auto', 
                gap: '12px', 
                paddingBottom: '12px',
                alignItems: 'stretch',
                WebkitOverflowScrolling: 'touch',
                scrollSnapType: 'x mandatory',
                scrollBehavior: 'smooth'
              }}>
              {weekDays.map((day, i) => (
                <div key={i} data-istoday={day.isToday} className={`card ${day.isToday ? 'is-today' : ''}`} style={{ 
                  flex: '0 0 calc(33.333% - 8px)', 
                  minWidth: '160px', 
                  scrollSnapAlign: 'start',
                  padding: 0, 
                  marginTop: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  height: '180px',
                  border: day.isToday ? '2px solid var(--accent)' : '1px solid var(--border-item)',
                  borderRadius: 'var(--radius-card)',
                  boxSizing: 'border-box',
                  overflow: 'hidden',
                  boxShadow: day.isToday ? '0 4px 12px rgba(10, 132, 255, 0.15)' : 'none',
                }}>
                  <div style={{ 
                    padding: '10px 14px', 
                    fontSize: '11px', 
                    fontWeight: day.isToday ? 700 : 600, 
                    letterSpacing: '0.5px',
                    textTransform: 'uppercase',
                    color: day.isToday ? 'var(--accent)' : 'var(--text-dimmed)', 
                    background: day.isToday ? 'rgba(10, 132, 255, 0.08)' : 'var(--bg-item)',
                    borderBottom: '1px solid var(--border-item)'
                  }}>
                    {day.label}
                  </div>
                  <div style={{ 
                    flex: 1, 
                    overflowY: 'auto', 
                    background: day.isToday ? 'rgba(10, 132, 255, 0.02)' : 'transparent',
                    padding: '4px 0'
                  }}>
                    {day.events.length === 0 ? (
                      <div style={{ padding: '8px 12px', fontSize: '12px', color: 'var(--text-ghost)' }}>{t('dash_nothing_planned')}</div>
                    ) : (
                      day.events.map((e, ei) => (
                        <div key={ei} style={{ 
                          padding: e.isAllDay ? '4px 12px' : '6px 12px', 
                          fontSize: e.isAllDay ? '12px' : '13px', 
                          display: 'flex', 
                          gap: '8px', 
                          alignItems: e.isAllDay ? 'center' : 'flex-start',
                          opacity: e.isAllDay ? 0.85 : 1
                        }}>
                          <div style={{ 
                            width: e.isAllDay ? '2px' : '3px', 
                            height: e.isAllDay ? '10px' : '14px', 
                            marginTop: e.isAllDay ? '0' : '2px',
                            borderRadius: '2px', 
                            background: e.calendarColor || 'var(--cal-blue)', 
                            flexShrink: 0 
                          }}></div>
                          <div style={{ flex: 1, minWidth: 0, lineHeight: 1.3 }}>
                            <div style={{ 
                              color: e.isAllDay ? 'var(--text-secondary)' : 'var(--text-primary)', 
                              whiteSpace: 'nowrap', 
                              overflow: 'hidden', 
                              textOverflow: 'ellipsis',
                              fontWeight: e.isAllDay ? 400 : 500
                            }}>
                              {e.summary}
                            </div>
                            {!e.isAllDay && (
                              <div style={{ color: 'var(--text-dimmed)', fontSize: '11px', marginTop: '2px' }}>
                                {(e.start || '').slice(11, 16)}
                              </div>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="dash-grid">
        <div id="dash-left" style={{ minWidth: 0 }}>

        {/* Top 3 Focus Cards */}
        <div style={{ marginBottom: '18px' }}>
          <div className="section-label">{t('dash_focus_today')}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {top.length === 0 ? (
              <div className="card empty" style={{ padding: '24px', textAlign: 'center', color: 'var(--text-ghost)' }}>
                {t('dash_all_done')}
              </div>
            ) : (
              top.map((r, i) => {
                const days = (r.deadline || r.date) ? daysUntil(r.deadline || r.date, todayIso) : null;
                const areaObj = areas.find(a => a.key === r.area);
                
                return (
                  <div key={i} className="card" style={{ 
                    padding: '16px', 
                    display: 'flex', 
                    alignItems: 'center', 
                    gap: '16px',
                    position: 'relative',
                    overflow: 'hidden',
                    transition: 'all 0.2s ease',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.04)'
                  }}>
                    <button 
                      className="kanban-card__check" 
                      style={{ flexShrink: 0, width: '24px', height: '24px', margin: 0 }}
                      onClick={async () => {
                        if (storeEnabled) {
                          await window.api.store.updateTask(r.id, { status: 'done', completedAt: todayIso });
                        } else {
                          if (r.date !== undefined) {
                            await window.api.deadliny.saveDeadliny(deadliny.map(d => d.id === r.id ? { ...d, status: 'done' } : d));
                          } else {
                            await window.api.reminders.saveReminders(reminders.map(rem => rem.id === r.id ? { ...rem, status: 'done' } : rem));
                          }
                        }
                        refreshAll();
                      }}
                    >
                      <CheckCircle2 size={16} />
                    </button>

                    <div style={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={() => {
                      const tab = storeEnabled ? 'reminders' : (r.date !== undefined ? 'deadliny' : 'reminders');
                      window.dispatchEvent(new CustomEvent('change-tab', { detail: tab }));
                    }}>
                      <div style={{ color: 'var(--text-primary)', fontSize: '15px', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {r.title}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                        {days !== null && (
                          <span className={`badge ${urgencyBadgeClass(days)}`} style={{ fontSize: '10px', padding: '2px 6px' }}>
                            {days === 0 ? t('date_today').toLowerCase() : days === 1 ? t('date_tomorrow').toLowerCase() : (() => { const [y,m,d] = (r.deadline || r.date).split('-'); return `${d}/${m}/${y}`; })()}
                          </span>
                        )}
                        {areaObj && (
                          <span style={{ color: 'var(--text-dimmed)', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            {areaObj.icon} {areaObj.label}
                          </span>
                        )}
                      </div>
                    </div>
                    
                    <button 
                      className="btn btn--sm" 
                      style={{ 
                        flexShrink: 0, 
                        background: 'var(--bg-elevated)', 
                        border: '1px solid var(--border-item)', 
                        color: 'var(--text-primary)' 
                      }} 
                      onClick={() => startTimer(r.title, r.area)}
                    >
                      <Play size={12} style={{marginRight: "4px"}} /> {r.status === 'doing' ? t('dash_btn_continue') : t('dash_btn_start')}
                    </button>
                  </div>
                )
              })
            )}
          </div>
        </div>

        {/* Spotify Widget */}
        <SpotifyWidget />

      </div>

      <div id="dash-right" style={{ minWidth: 0 }}>

        {/* Doing teď */}
        <div style={{ marginBottom: '18px' }}>
          <div className="section-label">{t('dash_doing_now')}</div>
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            {doing.length === 0 ? (
              <div className="empty" style={{ padding: '16px', fontSize: '13px' }}>{t('dash_not_working')}</div>
            ) : (
              doing.map((r, i) => (
                <div key={i} style={{ padding: '12px 16px', borderBottom: i < doing.length - 1 ? '1px solid var(--border-item)' : 'none', display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--accent)', flexShrink: 0, boxShadow: '0 0 8px var(--accent)' }}></div>
                  <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)', flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.title}</div>
                  <button className="btn btn--ghost btn--sm" style={{ flexShrink: 0 }} onClick={() => startTimer(r.title, r.area)}><Play size={12} style={{marginRight: "4px"}} /> {t('dash_btn_start')}</button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Habits Heatmap */}
        <div style={{ marginBottom: '18px' }}>
          <div className="section-label">{t('dash_habit_activity')}</div>
          <div className="card" style={{ padding: '16px' }}>
            <div style={{ display: 'flex', gap: '4px', justifyContent: 'space-between' }}>
              {heatmapDays.map((day, i) => {
                let bg = 'var(--bg-item)';
                if (day.score > 0) bg = `rgba(48,209,88,${0.2 + (day.score * 0.8)})`; // Map 0-1 to 0.2-1.0 opacity green
                
                const dayName = [t('day_su'), t('day_mo'), t('day_tu'), t('day_we'), t('day_th'), t('day_fr'), t('day_sa')][day.dateObj.getDay()];
                
                return (
                  <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', flex: 1 }}>
                    <div 
                      title={`${day.iso}: ${day.done}/${day.total} hotovo`}
                      style={{ 
                        width: '100%', 
                        aspectRatio: '1/1', 
                        background: bg, 
                        borderRadius: '4px',
                        border: day.iso === todayIso ? '2px solid var(--accent)' : '1px solid var(--border-item)'
                      }}
                    ></div>
                    <span style={{ fontSize: '9px', color: 'var(--text-dimmed)', opacity: day.iso === todayIso ? 1 : 0.6, fontWeight: day.iso === todayIso ? 700 : 400 }}>
                      {dayName}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

      </div>
    </div>
  </div>
  );
}
