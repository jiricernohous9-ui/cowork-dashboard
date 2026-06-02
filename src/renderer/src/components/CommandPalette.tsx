import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Command } from 'cmdk';
import { useStore } from '../store';
import './CommandPalette.css';
import { CheckSquare, Clock as ClockIcon, LayoutDashboard, Calendar as CalendarIcon, FileText, Activity, Timer, Archive as ArchiveIcon, Settings as SettingsIcon } from 'lucide-react';
import { showToast } from '../utils/dialogs';
import { useTranslation } from '../i18n';

export default function CommandPalette({ isOpen, onClose }: { isOpen: boolean, onClose: () => void }) {
  const { getAreas, storeEnabled, refreshAll, storeTasks, storeNotes, notes, reminders, deadliny, habits } = useStore();
  const { t } = useTranslation();
  const [inputValue, setInputValue] = useState('');
  const areas = getAreas();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        if (isOpen) onClose();
        else {
          // Fire a custom event that App.tsx can listen to if needed, or just let App.tsx handle the state.
          // Wait, App.tsx should handle the isOpen state. We just listen here to focus if needed.
        }
      }
      if (e.key === 'Escape' && isOpen) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const parseSmartInput = (text: string) => {
    let title = text;
    let deadline = null;
    let areaKey = null;

    // Extract hashtags for area
    const hashMatch = text.match(/#(\w+)/);
    if (hashMatch) {
      const matchedStr = hashMatch[1].toLowerCase();
      const area = areas.find(a => a.label.toLowerCase().includes(matchedStr) || a.key.toLowerCase().includes(matchedStr));
      if (area) {
        areaKey = area.key;
        title = title.replace(hashMatch[0], '').trim();
      }
    }

    // Extract date (e.g. "zitra", "dnes", or "YYYY-MM-DD")
    const words = title.split(' ');
    const today = new Date();
    
    if (words.includes('zitra') || words.includes('zítra')) {
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);
      deadline = tomorrow.toISOString().slice(0, 10);
      title = title.replace(/\bzitra\b|\bzítra\b/gi, '').trim();
    } else if (words.includes('dnes')) {
      deadline = today.toISOString().slice(0, 10);
      title = title.replace(/\bdnes\b/gi, '').trim();
    } else {
      const dateMatch = title.match(/\b\d{4}-\d{2}-\d{2}\b/);
      if (dateMatch) {
        deadline = dateMatch[0];
        title = title.replace(dateMatch[0], '').trim();
      }
    }

    return { title: title.replace(/\s+/g, ' '), deadline, areaKey };
  };

  const handleCreateReminder = async () => {
    if (!inputValue.trim()) return;
    const { title, deadline, areaKey } = parseSmartInput(inputValue);
    try {
      if (storeEnabled && window.api?.store) {
        await window.api.store.createTask({ title, deadline, area: areaKey, type: 'reminder', status: 'todo' });
      } else {
        await window.api.reminders.add({ title, deadline, area: areaKey, status: 'todo' });
      }
      setInputValue('');
      onClose();
      refreshAll();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleCreateDeadline = async () => {
    if (!inputValue.trim()) return;
    const { title, deadline, areaKey } = parseSmartInput(inputValue);
    try {
      const finalDate = deadline || new Date().toISOString().slice(0, 10); // Deadlines require a date
      if (storeEnabled && window.api?.store) {
        const { id } = await window.api.store.createTask({ title, deadline: finalDate, area: areaKey, type: 'deadline', status: 'todo' });
        const area = areas.find((a: any) => a.key === areaKey);
        const gcalId = await window.api.calendar.createDeadlineEvent({
          id, title, date: finalDate, priority: 'normal',
          areaLabel: area?.label || '', calendarId: area?.calendarId || 'primary'
        }).catch(() => null);
        if (gcalId) await window.api.store.updateTask(id, { gcalEventId: gcalId });
      } else {
        const created = await window.api.deadliny.add({ title, date: finalDate, area: areaKey, priority: 'normal' });
        const area = areas.find((a: any) => a.key === created.area);
        const gcalId = await window.api.calendar.createDeadlineEvent({
          id: created.id, title: created.title, date: created.date, priority: created.priority,
          areaLabel: area?.label || '', calendarId: area?.calendarId || 'primary'
        }).catch(() => null);
        if (gcalId) await window.api.deadliny.update(created.id, { gcalEventId: gcalId });
      }
      setInputValue('');
      onClose();
      refreshAll();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const parsed = parseSmartInput(inputValue);

  const allTasks = storeEnabled ? storeTasks || [] : [...(reminders || []), ...(deadliny || [])];
  const allNotes = storeEnabled ? storeNotes || [] : notes || [];
  const allHabits = habits || [];

  const q = inputValue.toLowerCase().trim();
  const foundTasks = !q ? [] : allTasks.filter((t: any) => t.title.toLowerCase().includes(q)).slice(0, 4);
  const foundNotes = !q ? [] : allNotes.filter((n: any) => (n.title || '').toLowerCase().includes(q) || (n.body || '').toLowerCase().includes(q)).slice(0, 4);
  const foundHabits = !q ? [] : allHabits.filter((h: any) => h.name.toLowerCase().includes(q)).slice(0, 2);
  const hasResults = foundTasks.length > 0 || foundNotes.length > 0 || foundHabits.length > 0;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div 
          className="cmdk-backdrop" 
          onClick={(e) => e.target === e.currentTarget && onClose()}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', damping: 25, stiffness: 400 }}
            style={{ width: '100%', display: 'flex', justifyContent: 'center' }}
          >
            <Command className="cmdk-dialog" label="Command Palette" shouldFilter={false}>
              <Command.Input 
                autoFocus 
                placeholder={t('cmd_placeholder')} 
                value={inputValue}
                onValueChange={setInputValue}
              />
              <Command.List>
                {inputValue.length > 0 && (
                  <Command.Group heading={t('cmd_smart_add')}>
                    <Command.Item onSelect={handleCreateReminder}>
                      <span className="cmdk-icon" style={{ display: "inline-flex", verticalAlign: "middle" }}><CheckSquare size={16} /></span> 
                      <span dangerouslySetInnerHTML={{ __html: t('cmd_add_reminder').replace('{title}', `<strong>${parsed.title}</strong>`) }} /> 
                      {parsed.deadline && <span className="cmdk-badge">📅 {parsed.deadline}</span>}
                      {parsed.areaKey && <span className="cmdk-badge">📌 {parsed.areaKey}</span>}
                    </Command.Item>
                    <Command.Item onSelect={handleCreateDeadline}>
                      <span className="cmdk-icon" style={{ display: "inline-flex", verticalAlign: "middle" }}><ClockIcon size={16} /></span> 
                      <span dangerouslySetInnerHTML={{ __html: t('cmd_add_deadline').replace('{title}', `<strong>${parsed.title}</strong>`) }} />
                      {parsed.deadline && <span className="cmdk-badge">📅 {parsed.deadline}</span>}
                      {parsed.areaKey && <span className="cmdk-badge">📌 {parsed.areaKey}</span>}
                    </Command.Item>
                  </Command.Group>
                )}

                {hasResults && (
                  <Command.Group heading={t('cmd_search_results')}>
                    {foundTasks.map((tItem: any) => (
                      <Command.Item key={tItem.id} onSelect={() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: tItem.deadline ? '4' : '3', metaKey: true })); onClose(); }}>
                        <span className="cmdk-icon" style={{ display: "inline-flex", verticalAlign: "middle" }}>{tItem.deadline ? <ClockIcon size={16}/> : <CheckSquare size={16}/>}</span>
                        {tItem.title} <span style={{ color: 'var(--text-ghost)', fontSize: 12, marginLeft: 8 }}>{tItem.deadline ? 'Deadline' : 'Reminder'}</span>
                      </Command.Item>
                    ))}
                    {foundNotes.map((n: any) => (
                      <Command.Item key={n.id} onSelect={() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: '5', metaKey: true })); onClose(); }}>
                        <span className="cmdk-icon" style={{ display: "inline-flex", verticalAlign: "middle" }}><FileText size={16}/></span>
                        {n.title || t('cmd_untitled_note')} <span style={{ color: 'var(--text-ghost)', fontSize: 12, marginLeft: 8 }}>{t('cmd_note_label')}</span>
                      </Command.Item>
                    ))}
                    {foundHabits.map((h: any) => (
                      <Command.Item key={h.id} onSelect={() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: '6', metaKey: true })); onClose(); }}>
                        <span className="cmdk-icon" style={{ display: "inline-flex", verticalAlign: "middle" }}><Activity size={16}/></span>
                        {h.name} <span style={{ color: 'var(--text-ghost)', fontSize: 12, marginLeft: 8 }}>{t('cmd_habit_label')}</span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}
                
                <Command.Group heading="Navigace">
                  <Command.Item onSelect={() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: '1', metaKey: true })); onClose(); }}>
                    <span className="cmdk-icon" style={{ display: "inline-flex", verticalAlign: "middle" }}><LayoutDashboard size={16} /></span> Dashboard
                  </Command.Item>
                  <Command.Item onSelect={() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: '2', metaKey: true })); onClose(); }}>
                    <span className="cmdk-icon" style={{ display: "inline-flex", verticalAlign: "middle" }}><CalendarIcon size={16} /></span> {t('cmd_nav_calendar')}
                  </Command.Item>
                  <Command.Item onSelect={() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: '3', metaKey: true })); onClose(); }}>
                    <span className="cmdk-icon" style={{ display: "inline-flex", verticalAlign: "middle" }}><CheckSquare size={16} /></span> Reminders
                  </Command.Item>
                  <Command.Item onSelect={() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: '4', metaKey: true })); onClose(); }}>
                    <span className="cmdk-icon" style={{ display: "inline-flex", verticalAlign: "middle" }}><ClockIcon size={16} /></span> Deadlines
                  </Command.Item>
                  <Command.Item onSelect={() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: '5', metaKey: true })); onClose(); }}>
                    <span className="cmdk-icon" style={{ display: "inline-flex", verticalAlign: "middle" }}><FileText size={16} /></span> {t('cmd_nav_notes')}
                  </Command.Item>
                  <Command.Item onSelect={() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: '6', metaKey: true })); onClose(); }}>
                    <span className="cmdk-icon" style={{ display: "inline-flex", verticalAlign: "middle" }}><Activity size={16} /></span> {t('cmd_nav_habits')}
                  </Command.Item>
                  <Command.Item onSelect={() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: '7', metaKey: true })); onClose(); }}>
                    <span className="cmdk-icon" style={{ display: "inline-flex", verticalAlign: "middle" }}><Timer size={16} /></span> Time Tracker
                  </Command.Item>
                  <Command.Item onSelect={() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: '8', metaKey: true })); onClose(); }}>
                    <span className="cmdk-icon" style={{ display: "inline-flex", verticalAlign: "middle" }}><ArchiveIcon size={16} /></span> Archiv
                  </Command.Item>
                  <Command.Item onSelect={() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: '9', metaKey: true })); onClose(); }}>
                    <span className="cmdk-icon" style={{ display: "inline-flex", verticalAlign: "middle" }}><SettingsIcon size={16} /></span> {t('cmd_nav_settings')}
                  </Command.Item>
                </Command.Group>
              </Command.List>
            </Command>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
