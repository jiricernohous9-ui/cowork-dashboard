import { showToast, confirmDialog, promptDialog } from '../utils/dialogs';
import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useStore } from '../store';
import { Inbox, RefreshCw, CheckCircle2, RotateCcw, Archive as ArchiveIcon, Trash2, FileText, CheckSquare, AlertTriangle, Calendar, CalendarDays, CalendarClock, Clock, Flag, Target, Plus, EyeOff, Pencil } from 'lucide-react';
import Sortable from 'sortablejs';

import { daysUntil } from '../utils/helpers';
import { useTranslation } from '../i18n';

function urgencyClass(days: number) {
  if (days < 0) return 'red';
  if (days <= 2) return 'red';
  if (days <= 7) return 'yellow';
  if (days <= 30) return 'green';
  return 'gray';
}

function formatDate(iso: string, today: string, t: any) {
  const days = daysUntil(iso, today);
  const dateObj = new Date(iso + 'T12:00:00');
  const y = iso.substring(0, 4);
  const m = iso.substring(5, 7);
  const d = iso.substring(8, 10);
  const dateStr = `${parseInt(d)}. ${parseInt(m)}.`;
  
  if (days < 0) {
    const pastDaysStr = days === -1 ? `${t('date_ago')} 1 ${t('date_day_ago')}` : `${t('date_ago')} ${-days} ${t('date_days_ago')}`;
    return { date: dateStr, daysStr: pastDaysStr };
  }
  if (days === 0) return { date: dateStr, daysStr: t('date_today').toLowerCase() };
  if (days === 1) return { date: dateStr, daysStr: t('date_tomorrow').toLowerCase() };
  
  const futureDaysStr = (days >= 2 && days <= 4) ? `${t('date_in')} ${days} ${t('date_days_few')}` : `${t('date_in')} ${days} ${t('date_days')}`;
  
  if (days <= 7) {
    const dayNames = ['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So'];
    // Assuming simple DOW translation might be needed, but let's stick to simple
    return { date: `${dayNames[dateObj.getDay()]} ${dateStr}`, daysStr: futureDaysStr };
  }
  return { date: `${dateStr} ${y}`, daysStr: futureDaysStr };
}

const getDateGroupLabels = (t: any): Record<string, React.ReactNode> => ({
  overdue:   <div style={{display:'flex', gap:'6px', alignItems:'center', color: 'var(--urgency-red)'}}><AlertTriangle size={16}/> {t('group_overdue')}</div>,
  today:     <div style={{display:'flex', gap:'6px', alignItems:'center'}}><Calendar size={16}/> {t('group_today')}</div>,
  tomorrow:  <div style={{display:'flex', gap:'6px', alignItems:'center'}}><Calendar size={16}/> {t('group_tomorrow')}</div>,
  thisWeek:  <div style={{display:'flex', gap:'6px', alignItems:'center'}}><CalendarDays size={16}/> {t('group_thisWeek')}</div>,
  later:     <div style={{display:'flex', gap:'6px', alignItems:'center'}}><CalendarClock size={16}/> {t('group_later')}</div>,
  noDate:    <div style={{display:'flex', gap:'6px', alignItems:'center'}}><Inbox size={16}/> {t('group_noDate')}</div>,
});


const GcalCard = ({ entry, onAddGcal, onDismissGcal, t }: any) => {
  const time = entry.isAllDay ? t('gcal_allday') : (entry.start || '').slice(11, 16);
  return (
    <div className="reminder-card reminder-card--gcal">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
          <Calendar size={14} style={{ color: entry.calendarColor || 'var(--cal-blue)', flexShrink: 0 }} />
          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--text-primary)', fontWeight: 500 }}>{entry.summary}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexShrink: 0 }}>
          <span style={{ fontSize: '12px', color: 'var(--text-dimmed)' }}>{time}</span>
          <span className="badge" style={{ background: 'var(--bg-body)', color: entry.calendarColor || 'var(--cal-blue)' }}>Google Calendar</span>
          <div className="hover-actions" style={{ flexDirection: 'row', alignItems: 'center', gap: '6px', marginLeft: '8px' }}>
            <button className="hover-action-btn hover-action-btn--success" onClick={() => onAddGcal(entry)} title={t('gcal_add_deadline')}><Plus size={14}/></button>
            <button className="hover-action-btn" onClick={() => onDismissGcal(entry)} title={t('gcal_hide')}><EyeOff size={14}/></button>
          </div>
        </div>
      </div>
    </div>
  );
};

const DeadlineCard = ({ entry, area, dFmt, urg, onCardClick, toggleDone, handleQuickArchive, handleQuickDelete, handleOpenNote, t }: any) => {
  return (
    <div 
      className={`reminder-card hover-actions-container ${entry.status === 'done' ? 'done' : ''}`} 
      onClick={() => onCardClick(entry)} 
      data-id={entry.id}
      style={{
        borderLeft: urg === 'urgent' ? '4px solid var(--urgency-red)' 
                  : urg === 'high' ? '4px solid var(--urgency-yellow)' 
                  : urg === 'normal' ? '4px solid var(--border-focus)' 
                  : '4px solid transparent',
        position: 'relative',
        overflow: 'hidden'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
          <div 
            className={`task-row__check ${entry.status === 'done' ? 'is-done' : ''}`}
            onClick={(e) => toggleDone(e, entry)}
            style={{ marginRight: '2px', flexShrink: 0 }}
          >
            {entry.status === 'done' && <span style={{ color: '#1c1c1e', fontSize: '12px' }}>✓</span>}
          </div>
          <div className={`prio-dot prio-dot--${entry.priority || 'normal'}`}></div>
          <span style={{ textDecoration: entry.status === 'done' ? 'line-through' : 'none', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: 500, color: 'var(--text-primary)' }}>{entry.title}</span>
        </div>
        
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexShrink: 0 }}>
          {entry.subtasks && entry.subtasks.length > 0 && (
            <span style={{ fontSize: '11px', color: 'var(--text-dimmed)', background: 'var(--bg-body)', padding: '2px 6px', borderRadius: '4px', display: 'flex', alignItems: 'center' }}>
              <CheckSquare size={10} style={{marginRight: "4px"}}/> {entry.subtasks.filter((s: any) => s.done).length}/{entry.subtasks.length}
            </span>
          )}
          {area && <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>{area.label}</span>}
          {entry.googleTaskId && <span className="badge badge--tasks" title="Synced to Google Tasks">✓</span>}
          {dFmt ? (
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-dimmed)', opacity: 0.85 }}>{dFmt.date}</span>
              <span className={`badge badge--${urg}`} style={{ fontWeight: 600 }}>{dFmt.daysStr}</span>
            </div>
          ) : (
            <span style={{ color: 'var(--text-ghost)', fontSize: '12px' }}>{t('badge_no_date')}</span>
          )}
          
          <div className="hover-actions" style={{ flexDirection: 'row', alignItems: 'center', gap: '6px', marginLeft: '8px' }}>
            <button className="hover-action-btn" onClick={(e) => { e.stopPropagation(); onCardClick(entry); }} title={t('action_edit')}><Pencil size={14}/></button>
            <button className="hover-action-btn" onClick={(e) => handleQuickArchive(e, entry)} title={t('action_archive')}><ArchiveIcon size={14}/></button>
            <button className="hover-action-btn hover-action-btn--danger" onClick={(e) => handleQuickDelete(e, entry)} title={t('action_delete')}><Trash2 size={14}/></button>
          </div>
        </div>
      </div>
    </div>
  );
};

const KanbanCol = ({ groupKey, label, items, gcalItems, onAddGcal, onDismissGcal, onCardClick, toggleDone, handleQuickArchive, handleQuickDelete, handleOpenNote, areas, todayIso, t }: any) => {
  const listRef = useRef<HTMLDivElement>(null);
  const { storeEnabled, refreshAll } = useStore();

  useEffect(() => {
    if (!listRef.current) return;
    const sortable = Sortable.create(listRef.current, {
      group: 'deadlines-kanban',
      animation: 250,
      easing: 'cubic-bezier(1, 0, 0, 1)',
      ghostClass: 'kanban-card--ghost',
      dragClass: 'kanban-card--drag',
      delay: window.matchMedia('(pointer: coarse)').matches ? 200 : 0, // touch delay
      delayOnTouchOnly: true,
      dataIdAttr: 'data-id',
      onEnd: async (evt: any) => {
        const itemEl = evt.item;
        const oldParent = evt.from;
        const newParent = evt.to;
        
        if (oldParent && newParent && oldParent !== newParent) {
          if (evt.oldIndex !== undefined) {
            const children = Array.from(oldParent.children);
            if (evt.oldIndex >= children.length) {
              oldParent.appendChild(itemEl);
            } else {
              oldParent.insertBefore(itemEl, children[evt.oldIndex]);
            }
          }
        }

        const id = itemEl.dataset.id;
        const targetCol = newParent.closest('.kanban__col');
        if (!targetCol) return;
        const newGroup = targetCol.dataset.group;
        if (!newGroup || newGroup === groupKey) return;
        
        let newDate: string | null = null;
        const today = new Date(todayIso);
        if (newGroup === 'today') {
           newDate = todayIso;
        } else if (newGroup === 'tomorrow') {
           today.setDate(today.getDate() + 1);
           newDate = today.toISOString().slice(0, 10);
        } else if (newGroup === 'thisWeek') {
           // set to friday of this week, or at least +3 days
           today.setDate(today.getDate() + 3);
           newDate = today.toISOString().slice(0, 10);
        } else if (newGroup === 'later') {
           today.setDate(today.getDate() + 14);
           newDate = today.toISOString().slice(0, 10);
        } else if (newGroup === 'noDate') {
           newDate = null;
        } else if (newGroup === 'overdue') {
           today.setDate(today.getDate() - 1);
           newDate = today.toISOString().slice(0, 10);
        }

        try {
          if (storeEnabled && window.api?.store) {
            await window.api.store.updateTask(id, { deadline: newDate });
          } else if (window.api?.deadliny) {
            await window.api.deadliny.update(id, { date: newDate });
          }
          await refreshAll();
        } catch (err: any) {
          showToast('Chyba: ' + err.message, 'error');
          refreshAll();
        }
      },
    });
    return () => sortable.destroy();
  }, [groupKey, storeEnabled, refreshAll, todayIso]);

  const alwaysShow = ['today', 'tomorrow', 'thisWeek', 'later'].includes(groupKey);
  if (!alwaysShow && items.length === 0 && (!gcalItems || gcalItems.length === 0)) return null;

  let displayDate = '';
  if (['today', 'tomorrow', 'overdue'].includes(groupKey)) {
    const d = new Date(todayIso);
    if (groupKey === 'tomorrow') d.setDate(d.getDate() + 1);
    if (groupKey === 'overdue') d.setDate(d.getDate() - 1);
    displayDate = ` ${d.getDate()}.${d.getMonth() + 1}.`;
  }

  const isEmpty = items.length === 0 && (!gcalItems || gcalItems.length === 0);

  return (
    <div 
      style={{ 
        marginBottom: isEmpty ? '8px' : '16px', 
        minHeight: 'auto', 
        padding: isEmpty ? '10px 12px' : '12px',
        background: 'var(--bg-elevated)',
        border: '1px solid var(--border-item)',
        borderRadius: '12px'
      }} 
      className="kanban__col" 
      data-group={groupKey}
    >
      <div className="section-label" style={{ marginBottom: isEmpty ? '0px' : '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {label} <span style={{ color: 'var(--text-muted)', fontWeight: 'normal', fontSize: '12px' }}>{displayDate}</span>
        </span>
        <span className="kanban__col-count">{items.length + (gcalItems ? gcalItems.length : 0)}</span>
      </div>
      <div 
        ref={listRef} 
        className="kanban-col-list" 
        style={{ minHeight: alwaysShow && isEmpty ? '12px' : '0px', display: 'flex', flexDirection: 'column', gap: '8px' }}
      >
        {gcalItems && gcalItems.map((e: any) => (
          <GcalCard key={e.id} entry={e} onAddGcal={onAddGcal} onDismissGcal={onDismissGcal} t={t} />
        ))}
        {items.map((entry: any) => {
          const area = areas.find((a: any) => a.key === entry.area);
          const days = entry.date ? daysUntil(entry.date, todayIso) : null;
          const urg = days !== null ? urgencyClass(days) : 'gray';
          const dFmt = entry.date ? formatDate(entry.date, todayIso, t) : null;
          return <DeadlineCard key={entry.id} entry={entry} area={area} urg={urg} dFmt={dFmt} onCardClick={onCardClick} toggleDone={toggleDone} handleQuickArchive={handleQuickArchive} handleQuickDelete={handleQuickDelete} handleOpenNote={handleOpenNote} t={t} />;
        })}
      </div>
    </div>
  );
};

export default function Deadlines() {
  const { deadliny, storeTasks, storeEnabled, todayIso, getAreas, refreshAll, areaFilterMode, selectedAreas } = useStore();
  const areas = getAreas();
  const { t } = useTranslation();

  const [isSaving, setIsSaving] = useState(false);
  const [prioFilter, setPrioFilter] = useState(() => localStorage.getItem('deadliny-prio-filter') || 'all');
  const [sortMode, setSortMode] = useState(() => localStorage.getItem('deadliny-sort') || 'chrono');
  useEffect(() => localStorage.setItem('deadliny-sort', sortMode), [sortMode]);
  const [gcalEvents, setGcalEvents] = useState<any[]>([]);
  const [dismissedGcalIds, setDismissedGcalIds] = useState<Set<string>>(
    () => new Set(JSON.parse(localStorage.getItem('dismissed-gcal-ids') || '[]'))
  );
  const [gcalConnected, setGcalConnected] = useState(false);

  const [modalData, setModalData] = useState<any>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    localStorage.setItem('deadliny-prio-filter', prioFilter);
  }, [prioFilter]);

  useEffect(() => {
    async function checkGcal() {
      try {
        const connected = await window.api.calendar.isConnected();
        setGcalConnected(connected);
        if (connected) {
          const all = await window.api.calendar.upcomingEvents(30);
          setGcalEvents(all);
        }
      } catch {
        setGcalConnected(false);
      }
    }
    checkGcal();
  }, []);

  const storeDeadlines = storeEnabled
    ? storeTasks.filter(t => t.deadline).map(t => ({
        ...t,
        date: t.deadline,
        priority: t.priority || 'normal',
        notes: t.notes || '',
      }))
    : null;

  const effectiveDeadliny = (storeDeadlines ?? deadliny).filter(d => d.status !== 'archived');

  // Global area filter logic (from store)
  const areaFiltered = selectedAreas.length === 0
    ? effectiveDeadliny
    : effectiveDeadliny.filter(d => {
        const isSelected = selectedAreas.includes(d.area || '_none');
        return areaFilterMode === 'inclusive' ? isSelected : !isSelected;
      });

  const filtered = prioFilter === 'all'
    ? areaFiltered
    : areaFiltered.filter(d => (d.priority || 'normal') === prioFilter);

  // Group by date
  const groups: Record<string, any[]> = { overdue: [], today: [], tomorrow: [], thisWeek: [], later: [], noDate: [] };
  for (const d of filtered) {
    // status archived is already filtered out globally
    if (!d.date) { groups.noDate.push(d); continue; }
    const days = daysUntil(d.date, todayIso);
    if (days < 0) groups.overdue.push(d);
    else if (days === 0) groups.today.push(d);
    else if (days === 1) groups.tomorrow.push(d);
    else if (days <= 7) groups.thisWeek.push(d);
    else groups.later.push(d);
  }
  for (const k of Object.keys(groups)) {
    groups[k].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  }

  const groupOrder = ['overdue', 'today', 'tomorrow', 'thisWeek', 'later', 'noDate'];

  // Gcal visible logic
  const visibleGcal = prioFilter === 'all' ? gcalEvents.filter(e => !dismissedGcalIds.has(e.id)) : [];

  const handleEdit = (d: any) => {
    setModalData(d);
    setIsModalOpen(true);
  };

  const handleAdd = () => {
    setModalData({ title: '', date: '', area: '', notes: '', priority: 'normal', status: 'todo' });
    setIsModalOpen(true);
  };

  const toggleDone = async (e: React.MouseEvent, entry: any) => {
    e.stopPropagation();
    const newStatus = entry.status === 'done' ? 'todo' : 'done';
    try {
      if (storeEnabled && window.api?.store) {
        await window.api.store.updateTask(entry.id, { status: newStatus });
      } else {
        await window.api.deadliny.update(entry.id, { status: newStatus });
      }
      
      if (newStatus === 'done' && entry.recurrence && entry.recurrence !== 'none') {
        const d = entry.date ? new Date(entry.date) : new Date();
        if (entry.recurrence === 'daily') d.setDate(d.getDate() + 1);
        if (entry.recurrence === 'weekly') d.setDate(d.getDate() + 7);
        if (entry.recurrence === 'monthly') d.setMonth(d.getMonth() + 1);
        if (entry.recurrence === 'yearly') d.setFullYear(d.getFullYear() + 1);
        
        const pad = (n: number) => n.toString().padStart(2, '0');
        const nextDateStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}${entry.date && entry.date.includes('T') ? 'T' + entry.date.split('T')[1] : ''}`;
        
        const nextEntry = {
           ...entry,
           id: crypto.randomUUID(),
           status: 'todo',
           date: nextDateStr,
           subtasks: entry.subtasks ? entry.subtasks.map((st: any) => ({ ...st, done: false })) : [],
           gcalEventId: null,
           googleTaskId: null
        };
        
        if (storeEnabled && window.api?.store) {
           await window.api.store.addTask(nextEntry);
        } else {
           await window.api.deadliny.create(nextEntry);
        }
      }
      
      refreshAll();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleQuickDelete = async (e: React.MouseEvent, entry: any) => {
    e.stopPropagation();
    if (!(await confirmDialog(`Smazat deadline "${entry.title}"?`))) return;
    try {
      if (entry.gcalEventId) {
        try { await window.api.calendar.deleteDeadlineEvent(entry.gcalEventId); } catch { /* silent */ }
      }
      if (window.api.tasks && entry.googleTaskId) {
        window.api.tasks.unsyncDeadline(entry.googleTaskId).catch(() => {});
      }
      if (storeEnabled && window.api?.store) {
        await window.api.store.removeTask(entry.id);
      } else {
        await window.api.deadliny.remove(entry.id);
      }
      refreshAll();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  
  const handleOpenNote = (e: React.MouseEvent, r: any) => {
    e.stopPropagation();
    window.dispatchEvent(new CustomEvent('switch-tab', { detail: { tab: 'notes' } }));
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent('open-note-for-task', { detail: { title: r.title, area: r.area } }));
    }, 50);
  };

  const handleQuickArchive = async (e: React.MouseEvent, entry: any) => {
    e.stopPropagation();
    try {
      if (storeEnabled && window.api?.store) {
        await window.api.store.updateTask(entry.id, { status: 'archived' });
      } else {
        await window.api.deadliny.update(entry.id, { status: 'archived' });
      }
      refreshAll();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const saveModal = async () => {
    if (!modalData.title) {
      showToast(t('deadlines_error_title'), 'error');
      return;
    }
    const isNew = !modalData.id;
    setIsSaving(true);
    try {
      const usingStore = storeEnabled;
      const dataToSave = { ...modalData };
      if (isNew) {
        if (usingStore && window.api?.store) {
          const { id } = await window.api.store.createTask({ ...dataToSave, deadline: dataToSave.date, type: 'deadline' });
          if (dataToSave.date) {
            try {
              const area = areas.find((a: any) => a.key === dataToSave.area);
              const gcalId = await window.api.calendar.createDeadlineEvent({
                id,
                title: dataToSave.title,
                date: dataToSave.date,
                priority: dataToSave.priority,
                areaLabel: area?.label || '',
                calendarId: area?.calendarId || 'primary',
              });
              if (gcalId) await window.api.store.updateTask(id, { gcalEventId: gcalId });
            } catch { /* silent */ }
          }
        } else {
          const created = await window.api.deadliny.add(dataToSave);
          if (created.date) {
            try {
              const area = areas.find((a: any) => a.key === created.area);
              const gcalId = await window.api.calendar.createDeadlineEvent({
                id: created.id,
                title: created.title,
                date: created.date,
                priority: created.priority,
                areaLabel: area?.label || '',
                calendarId: area?.calendarId || 'primary',
              });
              if (gcalId) await window.api.deadliny.update(created.id, { gcalEventId: gcalId });
            } catch { /* silent */ }
          }
          if (window.api.tasks && created) {
            window.api.tasks.syncDeadline(created).catch(() => {});
          }
        }
      } else {
        if (usingStore && window.api?.store) {
          await window.api.store.updateTask(modalData.id, {
            title: dataToSave.title,
            deadline: dataToSave.date,
            area: dataToSave.area,
            notes: dataToSave.notes,
            priority: dataToSave.priority,
            status: dataToSave.status || modalData.status || 'todo',
          });
          try {
            if (modalData.gcalEventId) {
              await window.api.calendar.deleteDeadlineEvent(modalData.gcalEventId);
              await window.api.store.updateTask(modalData.id, { gcalEventId: null });
            }
            if (dataToSave.date) {
              const area = areas.find((a: any) => a.key === dataToSave.area);
              const gcalId = await window.api.calendar.createDeadlineEvent({
                id: modalData.id,
                title: dataToSave.title,
                date: dataToSave.date,
                priority: dataToSave.priority,
                areaLabel: area?.label || '',
                calendarId: area?.calendarId || 'primary',
              });
              if (gcalId) await window.api.store.updateTask(modalData.id, { gcalEventId: gcalId });
            }
          } catch { /* silent */ }
        } else {
          await window.api.deadliny.update(modalData.id, dataToSave);
          try {
            if (modalData.gcalEventId) {
              await window.api.calendar.deleteDeadlineEvent(modalData.gcalEventId);
              await window.api.deadliny.update(modalData.id, { gcalEventId: null });
            }
            if (dataToSave.date) {
              const area = areas.find((a: any) => a.key === dataToSave.area);
              const gcalId = await window.api.calendar.createDeadlineEvent({
                id: modalData.id,
                title: dataToSave.title,
                date: dataToSave.date,
                priority: dataToSave.priority,
                areaLabel: area?.label || '',
                calendarId: area?.calendarId || 'primary',
              });
              if (gcalId) await window.api.deadliny.update(modalData.id, { gcalEventId: gcalId });
            }
          } catch { /* silent */ }
          if (window.api.tasks) {
            const updated = { ...modalData, ...dataToSave };
            window.api.tasks.syncDeadline(updated).catch(() => {});
          }
        }
      }
      setIsModalOpen(false);
      refreshAll();
    } catch (e: any) {
      showToast(e.message, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const deleteModal = async () => {
    if (!modalData.id) return;
    try {
      if (modalData.gcalEventId) {
        try { await window.api.calendar.deleteDeadlineEvent(modalData.gcalEventId); } catch { /* silent */ }
      }
      if (window.api.tasks && modalData.googleTaskId) {
        window.api.tasks.unsyncDeadline(modalData.googleTaskId).catch(() => {});
      }
      if (storeEnabled && window.api?.store) {
        await window.api.store.removeTask(modalData.id);
      } else {
        await window.api.deadliny.remove(modalData.id);
      }
      setIsModalOpen(false);
      refreshAll();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const onDismissGcal = (event: any) => {
    const ids = JSON.parse(localStorage.getItem('dismissed-gcal-ids') || '[]');
    if (!ids.includes(event.id)) ids.push(event.id);
    localStorage.setItem('dismissed-gcal-ids', JSON.stringify(ids));
    setDismissedGcalIds(new Set(ids));
  };

  const onAddGcal = async (event: any) => {
    const dateStr = (event.start || '').slice(0, 10);
    setModalData({ title: event.summary || '', date: dateStr, area: '', notes: '', priority: 'normal' });
    onDismissGcal(event);
    setIsModalOpen(true);
  };

  const connectGcal = async () => {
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

  // Counts for chips
  const counts = { urgent: 0, high: 0, normal: 0 };
  for (const d of effectiveDeadliny) counts[(d.priority as 'urgent'|'high'|'normal') || 'normal']++;

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
        <div className="kanban__filters" style={{ marginBottom: 0 }}>
          <span className={`chip ${prioFilter === 'all' ? 'is-active' : ''}`} onClick={() => setPrioFilter('all')} title={t('filter_all')}>{t('filter_all')}</span>
          <span className={`chip ${prioFilter === 'urgent' ? 'is-active' : ''}`} onClick={() => setPrioFilter('urgent')} title={t('priority_urgent')} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <div className="prio-dot prio-dot--urgent"></div>{counts.urgent > 0 && <b> {counts.urgent}</b>}
          </span>
          <span className={`chip ${prioFilter === 'high' ? 'is-active' : ''}`} onClick={() => setPrioFilter('high')} title={t('priority_high')} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <div className="prio-dot prio-dot--high"></div>{counts.high > 0 && <b> {counts.high}</b>}
          </span>
          <span className={`chip ${prioFilter === 'normal' ? 'is-active' : ''}`} onClick={() => setPrioFilter('normal')} title={t('priority_normal')} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <div className="prio-dot prio-dot--normal"></div>{counts.normal > 0 && <b> {counts.normal}</b>}
          </span>
          
          <div style={{ width: '1px', height: '24px', background: 'var(--border-item)', margin: '0 8px' }}></div>
          
          <span className={`chip ${sortMode === 'chrono' ? 'is-active' : ''}`} onClick={() => setSortMode('chrono')} title={t('sort_chrono')}>
            <Clock size={14} />
          </span>
          <span className={`chip ${sortMode === 'priority' ? 'is-active' : ''}`} onClick={() => setSortMode('priority')} title={t('sort_priority')}>
            <Flag size={14} />
          </span>
        </div>
        <button className="btn btn--sm" onClick={handleAdd}>+ {t('btn_new_deadline')}</button>
      </div>

      <div className="reminders-list" style={{ margin: sortMode === 'chrono' ? '0 auto' : '0 auto', maxWidth: 'none', paddingRight: '16px' }}>
        {sortMode === 'chrono' ? (
          groupOrder.map(key => {
            const items = groups[key];
            const gcalForGroup = visibleGcal.filter(e => {
              if (!e.start) return false;
              const dateStr = e.start.slice(0, 10);
              const days = daysUntil(dateStr, todayIso);
              if (key === 'overdue') return days < 0;
              if (key === 'today') return days === 0;
              if (key === 'tomorrow') return days === 1;
              if (key === 'thisWeek') return days >= 2 && days <= 7;
              if (key === 'later') return days > 7;
              return false;
            });
            
            return (
              <KanbanCol 
                key={key} 
                groupKey={key} 
                label={getDateGroupLabels(t)[key]} 
                items={items} 
                gcalItems={gcalForGroup}
                onAddGcal={onAddGcal}
                onDismissGcal={onDismissGcal}
                onCardClick={handleEdit} 
                toggleDone={toggleDone} 
                handleQuickArchive={handleQuickArchive} 
                handleQuickDelete={handleQuickDelete} 
                handleOpenNote={handleOpenNote} 
                areas={areas} 
                todayIso={todayIso}
                t={t}
              />
            );
          })
        ) : (
          ['urgent', 'high', 'normal'].map(prio => {
            const items = filtered.filter(d => (d.priority || 'normal') === prio);
            if (items.length === 0) return null;
            
            const PRIO_LABELS = { urgent: '🔴 ' + t('prio_urgent'), high: '🟡 ' + t('prio_high'), normal: '⚪ ' + t('prio_normal') };
            return (
              <div key={prio} style={{ marginBottom: '24px' }}>
                <div className="section-label" style={{ marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{
                    display: 'inline-block', width: 8, height: 8, borderRadius: '50%',
                    background: prio === 'urgent' ? 'var(--urgency-red)' : prio === 'high' ? 'var(--urgency-yellow)' : 'var(--text-ghost)'
                  }}></span>
                  {PRIO_LABELS[prio].replace(/[🔴🟡⚪]/g, '').trim()}
                </div>
                <div style={{ display: 'grid', gap: '8px', gridTemplateColumns: '1fr' }}>
                  {items.map(entry => {
                    const area = areas.find(a => a.key === entry.area);
                    const days = entry.date ? daysUntil(entry.date, todayIso) : null;
                    const urg = days !== null ? urgencyClass(days) : 'gray';
                    const dFmt = entry.date ? formatDate(entry.date, todayIso) : null;
                    return <DeadlineCard key={entry.id} entry={entry} area={area} urg={urg} dFmt={dFmt} onCardClick={handleEdit} toggleDone={toggleDone} handleQuickArchive={handleQuickArchive} handleQuickDelete={handleQuickDelete} handleOpenNote={handleOpenNote} />
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {(!filtered.length && !visibleGcal.length) && (
        <div className="empty-state">
          <Target size={32} />
          {prioFilter === 'all' ? t('deadlines_empty_all') : t('deadlines_empty_filter')}
        </div>
      )}

      <AnimatePresence>
        {isModalOpen && (
          <motion.div 
            className="modal-backdrop" 
            onClick={(e) => e.target === e.currentTarget && setIsModalOpen(false)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            <motion.div 
              className="modal"
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ type: 'spring', damping: 25, stiffness: 400 }}
            >
              <h3 className="modal__title">{!modalData.id ? t('deadlines_new') : t('deadlines_edit')}</h3>
            
            <div className="modal__row">
              <label>{t('modal_title')}</label>
              <input 
                className="input" 
                value={modalData.title} 
                onChange={e => setModalData({...modalData, title: e.target.value})}
              />
            </div>
            
            <div className="modal__row">
              <label>{t('modal_datetime')}</label>
              <input 
                type="datetime-local" 
                className="input" 
                value={modalData.date ? (modalData.date.length === 10 ? `${modalData.date}T12:00` : modalData.date) : ''} 
                onChange={e => setModalData({...modalData, date: e.target.value || null})}
              />
              <div style={{ display: 'flex', gap: '4px', marginTop: '6px', flexWrap: 'wrap' }}>
                <button type="button" className="quick-date-btn" onClick={() => {
                  const d = new Date(); d.setHours(12, 0, 0, 0);
                  const pad = (n: number) => n.toString().padStart(2, '0');
                  setModalData({...modalData, date: `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T12:00`});
                }}>Dnes</button>
                <button type="button" className="quick-date-btn" onClick={() => {
                  const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(12, 0, 0, 0);
                  const pad = (n: number) => n.toString().padStart(2, '0');
                  setModalData({...modalData, date: `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T12:00`});
                }}>{t('date_tomorrow')}</button>
                <button type="button" className="quick-date-btn" onClick={() => {
                  const d = new Date(); d.setDate(d.getDate() + 7); d.setHours(12, 0, 0, 0);
                  const pad = (n: number) => n.toString().padStart(2, '0');
                  setModalData({...modalData, date: `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T12:00`});
                }}>{t('date_in_1_week')}</button>
                <button type="button" className="quick-date-btn" onClick={() => {
                  const d = new Date(); d.setDate(d.getDate() + 14); d.setHours(12, 0, 0, 0);
                  const pad = (n: number) => n.toString().padStart(2, '0');
                  setModalData({...modalData, date: `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T12:00`});
                }}>{t('date_in_2_weeks')}</button>
              </div>
            </div>

            <div className="modal__row" style={{ display: 'flex', gap: '16px' }}>
              <div style={{ flex: 1 }}>
                <label>{t('modal_recurrence')}</label>
                <select 
                  className="select" 
                  style={{ width: '100%' }}
                  value={modalData.recurrence || 'none'}
                  onChange={e => setModalData({...modalData, recurrence: e.target.value})}
                >
                  <option value="none">Neopakovat</option>
                  <option value="daily">{t('recur_daily')}</option>
                  <option value="weekly">{t('recur_weekly')}</option>
                  <option value="monthly">{t('recur_monthly')}</option>
                  <option value="yearly">{t('recur_yearly')}</option>
                </select>
              </div>
              <div style={{ flex: 1 }}>
                <label>{t('modal_reminder')}</label>
                <select 
                  className="select" 
                  style={{ width: '100%' }}
                  value={modalData.notifyBefore || 'none'}
                  onChange={e => setModalData({...modalData, notifyBefore: e.target.value})}
                >
                  <option value="none">{t('reminder_none')}</option>
                  <option value="0">{t('reminder_at_time')}</option>
                  <option value="15">{t('reminder_15m')}</option>
                  <option value="60">{t('reminder_1h')}</option>
                  <option value="1440">{t('reminder_1d')}</option>
                </select>
              </div>
            </div>

            <div className="modal__row">
              <label>Priorita</label>
              <div className="prio-picker">
                <button 
                  className={`prio-picker__btn ${modalData.priority === 'urgent' ? 'is-active--urgent' : ''}`}
                  onClick={() => setModalData({...modalData, priority: 'urgent'})}
                ><span style={{display:'inline-block', width:8, height:8, borderRadius:'50%', background:'var(--urgency-red)', marginRight:6}}></span>{t('prio_urgent')}</button>
                <button 
                  className={`prio-picker__btn ${modalData.priority === 'high' ? 'is-active--high' : ''}`}
                  onClick={() => setModalData({...modalData, priority: 'high'})}
                ><span style={{display:'inline-block', width:8, height:8, borderRadius:'50%', background:'var(--urgency-yellow)', marginRight:6}}></span>{t('prio_high')}</button>
                <button 
                  className={`prio-picker__btn ${modalData.priority === 'normal' ? 'is-active--normal' : ''}`}
                  onClick={() => setModalData({...modalData, priority: 'normal'})}
                ><span style={{display:'inline-block', width:8, height:8, borderRadius:'50%', background:'var(--text-ghost)', marginRight:6}}></span>{t('prio_normal')}</button>
              </div>
            </div>

            <div className="modal__row">
              <label>Status</label>
              <select 
                className="select" 
                value={modalData.status || 'todo'}
                onChange={e => setModalData({...modalData, status: e.target.value})}
              >
                <option value="todo">To Do</option>
                <option value="done">Done</option>
              </select>
            </div>
            
            <div className="modal__row">
              <label>Oblast</label>
              <select 
                className="select" 
                value={modalData.area || ''}
                onChange={e => setModalData({...modalData, area: e.target.value || null})}
              >
                <option value="">Bez oblasti</option>
                {areas.map((a: any) => (
                  <option key={a.key} value={a.key}>{a.label}</option>
                ))}
              </select>
            </div>
            
            <div className="modal__row">
              <label>{t('modal_notes')}</label>
              <textarea 
                className="input" 
                rows={3} 
                value={modalData.notes || ''}
                onChange={e => setModalData({...modalData, notes: e.target.value})}
              />
            </div>

            <div className="modal__row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
              <label>{t('modal_subtasks')}</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '8px' }}>
                {(modalData.subtasks || []).map((st: any, i: number) => (
                  <div key={i} style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <input type="checkbox" checked={st.done} onChange={e => {
                      const stNew = modalData.subtasks.map((s: any, idx: number) => idx === i ? { ...s, done: e.target.checked } : s);
                      setModalData({...modalData, subtasks: stNew});
                    }} />
                    <input className="input" style={{ flex: 1, fontSize: '13px', padding: '6px' }} value={st.title} onChange={e => {
                      const stNew = modalData.subtasks.map((s: any, idx: number) => idx === i ? { ...s, title: e.target.value } : s);
                      setModalData({...modalData, subtasks: stNew});
                    }} placeholder={t('subtask_placeholder')} />
                    <button className="btn btn--ghost btn--sm" style={{ padding: '0 8px', color: 'var(--urgency-red)' }} onClick={() => {
                      const stNew = modalData.subtasks.filter((_: any, idx: number) => idx !== i);
                      setModalData({...modalData, subtasks: stNew});
                    }}>✕</button>
                  </div>
                ))}
              </div>
              <button className="btn btn--ghost btn--sm" style={{ alignSelf: 'flex-start' }} onClick={() => {
                setModalData({...modalData, subtasks: [...(modalData.subtasks || []), { id: crypto.randomUUID(), title: '', done: false }]});
              }}>{t('add_subtask')}</button>
            </div>
            
            <div className="modal__actions">
              {modalData.id && <button className="btn btn--danger btn--ghost" onClick={deleteModal}>Smazat</button>}
              <button className="btn btn--ghost" onClick={() => setIsModalOpen(false)} disabled={isSaving}>{t('action_cancel')}</button>
              <button className="btn" onClick={saveModal} disabled={isSaving}>{isSaving ? t('action_saving') : (!modalData.id ? t('action_add') : t('action_save'))}</button>
            </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
