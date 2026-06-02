import { showToast, confirmDialog, promptDialog } from '../utils/dialogs';
import React, { useState } from 'react';
import { useStore } from '../store';
import { CheckCircle2, FileText, RotateCcw, ChevronRight, Inbox, Clock } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';

import { escapeHtml } from '../utils/helpers';
function isoToDisplay(iso: string) {
  if (!iso) return '';
  const [y, m, d] = iso.substring(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export default function Archive() {
  const { storeTasks, storeNotes, habits, reminders, deadliny, notes: legacyNotes, storeEnabled, getAreas, refreshAll } = useStore();
  const areas = getAreas();

  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    reminders: true,
    deadlines: true,
    habits: true,
    notes: true
  });

  const toggle = (key: string) => setExpanded(p => ({ ...p, [key]: !p[key] }));

  if (!storeEnabled) {
    return (
      <div>
        <h2 style={{ margin: '0 0 6px 0' }}>Archiv</h2>
        <div className="empty">Archiv je dostupný pouze s markdown vaultem.</div>
      </div>
    );
  }

  const allReminders = storeEnabled ? (storeTasks || []).filter((t: any) => !t.deadline) : (reminders || []);
  const allDeadlines = storeEnabled ? (storeTasks || []).filter((t: any) => t.deadline) : (deadliny || []);
  const notes = storeEnabled ? (storeNotes || []) : (legacyNotes || []);
  const allHabits = habits || [];

  const archivedReminders = allReminders.filter((t: any) => t.status === 'archived');
  const archivedDeadlines = allDeadlines.filter((t: any) => t.status === 'archived');
  const archivedHabits = allHabits.filter((h: any) => h.archivedAt);
  const archivedNotes = notes.filter((n: any) => n.status === 'archived');

  const unarchiveTask = async (task: any) => {
    try {
      if (storeEnabled && window.api?.store) {
        await window.api.store.updateTask(task.id, { status: 'todo' });
      } else {
        if (task.deadline) {
          await window.api.deadliny.update(task.id, { status: 'todo' });
        } else {
          await window.api.reminders.update(task.id, { status: 'todo' });
        }
      }
      refreshAll();
    } catch (err: any) { showToast(err.message, 'error'); }
  };

  const unarchiveNote = async (note: any) => {
    try {
      if (storeEnabled && window.api?.store) {
        await window.api.store.updateNote(note.id, { status: 'active' });
      } else {
        await window.api.notes.update(note.id, { status: 'active' });
      }
      refreshAll();
    } catch (err: any) { showToast(err.message, 'error'); }
  };
  
  const unarchiveHabit = async (habit: any) => {
    try {
      if (window.api?.habits) {
        await window.api.habits.update(habit.id, { archivedAt: null });
        refreshAll();
      }
    } catch (err: any) { showToast(err.message, 'error'); }
  };

  const renderSection = (key: string, title: string, items: any[], renderItem: (item: any) => React.ReactNode) => {
    if (items.length === 0) return null;
    const isEx = expanded[key];

    return (
      <div style={{ marginBottom: '16px' }} className="card">
        <div 
          onClick={() => toggle(key)}
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', padding: '0 4px' }}
        >
          <div className="section-label" style={{ marginBottom: 0, color: isEx ? 'var(--text-primary)' : 'var(--text-secondary)' }}>
            {title} ({items.length})
          </div>
          <span style={{ transform: isEx ? 'rotate(90deg)' : 'rotate(0)', transition: 'transform 0.2s', color: 'var(--text-muted)' }}>
            <ChevronRight size={16} />
          </span>
        </div>
        
        <AnimatePresence>
          {isEx && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              style={{ overflow: 'hidden' }}
            >
              <div style={{ paddingTop: '16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {items.map(renderItem)}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  };

  return (
    <div>
      <h2 style={{ margin: '0 0 20px 0' }}>Archiv</h2>
      
      {archivedReminders.length === 0 && archivedDeadlines.length === 0 && archivedHabits.length === 0 && archivedNotes.length === 0 ? (
        <div className="empty">Archiv je prázdný.</div>
      ) : (
        <div>
          {renderSection('reminders', 'Reminders', archivedReminders, (task) => {
            const area = areas.find(a => a.key === task.area);
            return (
              <div key={task.id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 14px', background: 'var(--bg-item)', borderRadius: '8px' }}>
                <span style={{ fontSize: '16px', display: 'flex', alignItems: 'center' }}><Inbox size={16} /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ color: 'var(--text-primary)', fontWeight: 500, opacity: 0.8 }}>{escapeHtml(task.title)}</div>
                  {area && <div style={{ color: 'var(--text-dimmed)', fontSize: 12 }}>{escapeHtml(area.label)}</div>}
                </div>
                <button className="btn btn--ghost btn--sm" onClick={() => unarchiveTask(task)}>Obnovit</button>
              </div>
            );
          })}
          
          {renderSection('deadlines', 'Deadlines', archivedDeadlines, (task) => {
            const area = areas.find(a => a.key === task.area);
            return (
              <div key={task.id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 14px', background: 'var(--bg-item)', borderRadius: '8px' }}>
                <span style={{ fontSize: '16px', display: 'flex', alignItems: 'center' }}><Clock size={16} /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ color: 'var(--text-primary)', fontWeight: 500, opacity: 0.8 }}>{escapeHtml(task.title)}</div>
                  {area && <div style={{ color: 'var(--text-dimmed)', fontSize: 12 }}>{escapeHtml(area.label)}</div>}
                </div>
                {task.deadline ? <span className="badge badge--gray">{isoToDisplay(task.deadline)}</span> : (task.date && <span className="badge badge--gray">{isoToDisplay(task.date)}</span>)}
                <button className="btn btn--ghost btn--sm" onClick={() => unarchiveTask(task)}>Obnovit</button>
              </div>
            );
          })}
          
          {renderSection('habits', 'Habits', archivedHabits, (habit) => {
            return (
              <div key={habit.id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 14px', background: 'var(--bg-item)', borderRadius: '8px' }}>
                <span style={{ fontSize: '16px' }}>{habit.icon || '🏃'}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ color: 'var(--text-primary)', fontWeight: 500, opacity: 0.8 }}>{escapeHtml(habit.name)}</div>
                  {habit.archivedAt && <div style={{ color: 'var(--text-dimmed)', fontSize: 12 }}>Archivováno: {isoToDisplay(habit.archivedAt)}</div>}
                </div>
                <button className="btn btn--ghost btn--sm" onClick={() => unarchiveHabit(habit)}>Obnovit</button>
              </div>
            );
          })}
          
          {renderSection('notes', 'Poznámky', archivedNotes, (note) => {
            const area = areas.find(a => a.key === note.area);
            return (
              <div key={note.id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 14px', background: 'var(--bg-item)', borderRadius: '8px' }}>
                <span style={{ fontSize: '16px' }}><FileText size={16} /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ color: 'var(--text-primary)', fontWeight: 500, opacity: 0.8 }}>{escapeHtml(note.title || '(bez názvu)')}</div>
                  {area && <div style={{ color: 'var(--text-dimmed)', fontSize: 12 }}>{escapeHtml(area.label)}</div>}
                </div>
                <button className="btn btn--ghost btn--sm" onClick={() => unarchiveNote(note)}>Obnovit</button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
