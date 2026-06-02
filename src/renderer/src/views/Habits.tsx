import { showToast, confirmDialog, promptDialog } from '../utils/dialogs';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useStore } from '../store';
import { useTranslation } from '../i18n';
import { Trash2, Activity, Flame, Trophy } from 'lucide-react';
import Sortable from 'sortablejs';

const COLORS = [
  '#30d158', '#34c759', '#00c7be', '#32ade6',
  '#0a84ff', '#007aff', '#5ac8fa', '#64d2ff',
  '#bf5af2', '#9b59b6', '#ff2d55', '#ff6b9d',
  '#ff453a', '#ff6b6b', '#ff9f0a', '#ff6820',
  '#ffd60a', '#ffc300', '#a2845e', '#8e8e93',
];

const TIME_OF_DAY_ORDER = ['morning', 'afternoon', 'evening', 'none'];
const TIME_LABELS: Record<string, string> = { morning: 'habits_morning', afternoon: 'habits_afternoon', evening: 'habits_evening', none: 'habits_other' };

const EMOJIS = [
  // Sport & Zdraví
  '💪', '🏃', '🚶', '🚴', '🏊', '🧘', '🤸', '🧗', '🏄', '🏋️', '⚽', '🏀', '🎾', '🏐', '🥋', '🥊', '💧', '💊', '🩹', '🧼', '🪥', '🛌', '😴',
  // Jídlo & Pití
  '🥗', '🍎', '🍌', '🍉', '🥑', '🥦', '🥕', '🥩', '🍗', '🍔', '🍕', '🍣', '🍝', '🍞', '🥚', '🥛', '☕', '🍵', '🍺', '🍷', '🥂', '🥤',
  // Práce & Studium
  '📚', '📖', '📝', '✏️', '💼', '💻', '🖥️', '📱', '🎧', '🎙️', '📊', '📈', '📅', '🗓️', '⏰', '⏳', '🧠', '💡', '🎨', '🎬', '📸', '🎵',
  // Život & Příroda
  '🧹', '🧺', '🗑️', '🚿', '🌱', '🌿', '🌲', '🌺', '🌻', '🌞', '🌤️', '🌧️', '❄️', '🐶', '🐱', '🦋', '❤️', '🫂', '🤝', '🙏', '🗣️',
  // Cestování & Doprava
  '🚗', '🚌', '🚑', '🚒', '🚲', '🛴', '🚂', '✈️', '🚀', '⛵',
  // Symboly & Nálady
  '✅', '❌', '🚫', '⚠️', '💯', '🔝', '🎯', '🏁', '😀', '😎', '🥳', '🤬', '🤯', '🤔', '🥶', '🥵', '🤑', '👻', '🤖', '💩'
];

function genId() {
  return `hab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function prevDay(dateStr: string) {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

function daysAgo(dateStr: string, n: number) {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

function calcStreak(habit: any, log: any, todayIso: string) {
  if (habit.frequency?.type === 'weekly') {
    const weekGoal = habit.frequency?.goal ?? 1;
    let streak = 0;
    let ws = (() => {
      const d = new Date(todayIso + 'T12:00:00');
      const day = d.getDay();
      d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
      return d.toISOString().slice(0, 10);
    })();
    for (let w = 0; w < 52; w++) {
      let doneCount = 0;
      for (let d = 0; d < 7; d++) {
        if (log[daysAgo(ws, -d)]?.[habit.id]?.status === 'done') doneCount++;
      }
      if (doneCount >= weekGoal) streak++;
      else if (ws < todayIso) break;
      const prev = new Date(ws + 'T12:00:00');
      prev.setDate(prev.getDate() - 7);
      ws = prev.toISOString().slice(0, 10);
    }
    return streak;
  }
  
  const allowance = habit.skipAllowance ?? 1;
  let streak = 0;
  let skipsUsed = 0;
  const todayEntry = log[todayIso]?.[habit.id];
  let date = todayEntry?.status === 'done' ? todayIso : prevDay(todayIso);

  for (let i = 0; i < 400; i++) {
    const status = log[date]?.[habit.id]?.status;
    if (!status || status === 'missed') break;
    if (status === 'done') {
      streak++;
      skipsUsed = 0;
    } else if (status === 'skipped') {
      if (skipsUsed < allowance) {
        skipsUsed++;
        streak++;
      } else break;
    }
    date = prevDay(date);
  }
  return streak;
}

function calcRecord(habit: any, log: any) {
  let best = 0;
  let cur = 0;
  for (const date of Object.keys(log).sort()) {
    const status = log[date]?.[habit.id]?.status;
    if (status === 'done') {
      cur++;
      best = Math.max(best, cur);
    } else if (status !== 'skipped' && status !== 'paused') {
      cur = 0;
    }
  }
  return best;
}

function getMilestoneBadge(streak: number, t: any) {
  if (streak >= 100) return t('habits_100_days');
  if (streak >= 30)  return t('habits_30_days');
  if (streak >= 7)   return t('habits_7_days');
  return null;
}

const HabitRow = ({ habit, log, todayIso, onEdit }: { habit: any, log: any, todayIso: string, onEdit: (h: any) => void }) => {
  const { refreshAll } = useStore();
  const { t } = useTranslation();
  const entry = log[todayIso]?.[habit.id];
  const status = entry?.status ?? null;
  const streak = calcStreak(habit, log, todayIso);
  const record = calcRecord(habit, log);
  const milestone = getMilestoneBadge(streak, t);
  
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [noteText, setNoteText] = useState(entry?.note ?? '');
  const pressTimer = useRef<any>(null);

  const toggleCheck = async () => {
    if (status === 'paused') return;
    try {
      const newStatus = status === 'done' ? 'missed' : 'done';
      await window.api.habits.saveLogEntry(todayIso, habit.id, { status: newStatus, value: null, note: entry?.note ?? '' });
      refreshAll();
    } catch (err: any) { showToast(err.message, 'error'); }
  };

  const handleSkip = async () => {
    if (status === 'skipped') return;
    try {
      await window.api.habits.saveLogEntry(todayIso, habit.id, { status: 'skipped', value: null, note: '' });
      refreshAll();
    } catch (err: any) { showToast(err.message, 'error'); }
  };

  const handleQuickDelete = async () => {
    if (!(await confirmDialog(`Smazat habit "${habit.name}"?`))) return;
    try {
      await window.api.habits.deleteHabit(habit.id);
      refreshAll();
    } catch (err: any) { showToast(err.message, 'error'); }
  };

  const handleCounterAdd = async () => {
    const goal = habit.goal ?? 1;
    const value = typeof entry?.value === 'number' ? entry.value : 0;
    if (value >= goal) return;
    try {
      const newVal = value + 1;
      const newStatus = newVal >= goal ? 'done' : null;
      await window.api.habits.saveLogEntry(todayIso, habit.id, {
        status: newStatus, value: newVal, note: entry?.note ?? ''
      });
      refreshAll();
    } catch (err: any) { showToast(err.message, 'error'); }
  };

  const handleSaveNote = async () => {
    try {
      await window.api.habits.saveLogEntry(todayIso, habit.id, {
        status: entry?.status ?? 'done',
        value: entry?.value ?? null,
        note: noteText.trim(),
      });
      setPopoverOpen(false);
      refreshAll();
    } catch (err: any) { showToast(err.message, 'error'); }
  };

  let weekDone = 0;
  for (let i = 0; i < 7; i++) {
    if (log[daysAgo(todayIso, i)]?.[habit.id]?.status === 'done') weekDone++;
  }
  const weekTotal = habit.frequency?.type === 'weekly' ? (habit.frequency.goal ?? 1) : 7;

  return (
    <div className="habits-row hover-actions-container" data-id={habit.id} style={{ '--habit-color': habit.color || '#30d158' } as any}>
      {habit.type === 'counter' ? (
        <div className="habits-row__counter">
          <div className="habits-row__counter-val">{typeof entry?.value === 'number' ? entry.value : 0}/{habit.goal ?? 1}</div>
          <button className="habits-row__counter-btn" disabled={(typeof entry?.value === 'number' ? entry.value : 0) >= (habit.goal ?? 1)} onClick={handleCounterAdd}>+</button>
        </div>
      ) : (
        <div style={{position:'relative'}}>
          <button 
            className={`habits-row__check ${status === 'done' ? 'is-done' : ''} ${status === 'skipped' ? 'is-skipped' : ''} ${status === 'paused' ? 'is-paused' : ''}`}
            onClick={toggleCheck}
            onMouseDown={() => { pressTimer.current = setTimeout(() => setPopoverOpen(true), 600); }}
            onMouseUp={() => clearTimeout(pressTimer.current)}
            onMouseLeave={() => clearTimeout(pressTimer.current)}
            onContextMenu={(e) => { e.preventDefault(); setPopoverOpen(true); }}
          >
            {status === 'done' ? '✓' : status === 'skipped' ? '⏸' : status === 'paused' ? '💤' : ''}
          </button>
          
          {popoverOpen && (
            <div className="habits-note-popover" style={{top: 40, left: 0, zIndex:100}}>
              <textarea rows={3} placeholder={t('habits_note_placeholder')} value={noteText} onChange={e => setNoteText(e.target.value)} autoFocus />
              <div className="habits-note-popover__actions">
                <button className="btn btn--sm" style={{background:'none', border:'1px solid var(--border-item)', color:'var(--text-muted)'}} onClick={() => setPopoverOpen(false)}>{t('action_cancel')}</button>
                <button className="btn btn--sm" onClick={handleSaveNote}>{t('action_save')}</button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="habits-row__content">
        <div className={`habits-row__name ${status === 'done' ? 'is-done' : ''}`}>
          {habit.icon} {habit.name}
          {milestone && <span className="habits-row__milestone"> {milestone}</span>}
        </div>
        <div className="habits-row__sub" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          {streak > 0 ? <><Flame size={12} style={{ color: 'var(--urgency-red)' }} /> {t('habits_streak').replace('{streak}', String(streak)).replace('{record}', String(record)).replace('{done}', String(weekDone)).replace('{total}', String(weekTotal))}</> : t('habits_start_today')}
        </div>
      </div>

      <div className="habits-row__bars">
        {Array.from({length: 7}).map((_, i) => {
          const d = daysAgo(todayIso, 6 - i);
          const s = log[d]?.[habit.id]?.status;
          let bg = 'var(--border-item)';
          if (s === 'done') bg = habit.color || '#30d158';
          else if (s === 'skipped' || s === 'paused') bg = '#ff9f0a66';
          else if (s === 'missed') bg = '#ff453a55';
          return <div key={i} className="habits-row__bar" style={{height: Math.max(4, 14 - (6-i) * 1.5), background: bg}}></div>;
        })}
      </div>

      <div className="hover-actions" style={{ marginLeft: '12px' }}>
        <button className="hover-action-btn" title={t('habits_skip_today')} onClick={handleSkip}>⏸</button>
        <button className="hover-action-btn" title={t('action_edit')} onClick={() => onEdit(habit)}>✏️</button>
        <button className="hover-action-btn hover-action-btn--danger" title={t('action_delete')} onClick={handleQuickDelete}><Trash2 size={14} /></button>
      </div>
    </div>
  );
};

const HabitModal = ({ habit, onClose, habits, todayIso }: { habit: any, onClose: () => void, habits: any[], todayIso: string }) => {
  const { refreshAll } = useStore();
  const { t } = useTranslation();
  const isNew = !habit;
  const [name, setName] = useState(habit?.name || '');
  const [icon, setIcon] = useState(habit?.icon || '');
  const [color, setColor] = useState(habit?.color || COLORS[0]);
  const [type, setType] = useState(habit?.type || 'boolean');
  const [goal, setGoal] = useState(habit?.goal || 8);
  const [freqType, setFreqType] = useState(habit?.frequency?.type || 'daily');
  const [freqGoal, setFreqGoal] = useState(habit?.frequency?.goal || 3);
  const [skipAllowance, setSkipAllowance] = useState(habit?.skipAllowance ?? 1);
  const [timeOfDay, setTimeOfDay] = useState(habit?.timeOfDay || 'none');
  const [category, setCategory] = useState(habit?.category || '');
  const [reminderEnabled, setReminderEnabled] = useState(!!habit?.reminderEnabled);
  const [reminderTime, setReminderTime] = useState(habit?.reminderTime || '08:00');
  
  const [pickerOpen, setPickerOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async () => {
    if (!name.trim()) return;
    setIsSaving(true);
    try {
      const updated = {
        ...(habit || { id: genId(), order: habits.length }),
        name: name.trim(), icon, color, type,
        goal: type === 'counter' ? parseInt(goal as any, 10) || 1 : null,
        frequency: freqType === 'weekly' ? { type: 'weekly', goal: parseInt(freqGoal as any, 10) || 3 } : { type: 'daily' },
        skipAllowance: parseInt(skipAllowance as any, 10),
        timeOfDay, category: category.trim(), reminderEnabled,
        reminderTime: reminderEnabled ? reminderTime : null,
      };
      const newList = isNew ? [...habits, updated] : habits.map(x => x.id === updated.id ? updated : x);
      await window.api.habits.saveHabits(newList);
      refreshAll();
      onClose();
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleArchive = async () => {
    if (isNew) return;
    try {
      await window.api.habits.deleteHabit(habit.id);
      refreshAll();
      onClose();
    } catch (err: any) { showToast(err.message, 'error'); }
  };

  return (
    <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" style={{ width: '500px', maxHeight: '90vh', overflowY: 'auto' }}>
        <h3 className="modal__title">{isNew ? t('habits_new') : t('habits_edit')}</h3>
        
        <div className="modal__row" style={{ alignItems: 'flex-start' }}>
          <label style={{ width: '100px', flexShrink: 0, marginTop: '16px' }}>{t('habits_name')}</label>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button 
                style={{ fontSize: '28px', background: 'var(--bg-item)', border: '1px solid var(--border-item)', borderRadius: '10px', padding: '0', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '50px', height: '50px', flexShrink: 0, transition: '0.2s' }}
                onClick={() => setPickerOpen(!pickerOpen)}
                onMouseEnter={(e) => e.currentTarget.style.borderColor = color}
                onMouseLeave={(e) => e.currentTarget.style.borderColor = 'var(--border-item)'}
              >
                {icon || '✦'}
              </button>
              <input 
                className="input" 
                style={{ flex: 1, fontSize: '16px' }} 
                value={name} 
                onChange={e => setName(e.target.value)} 
                placeholder={t('habits_name_placeholder')} 
                autoFocus
              />
            </div>
            
            {pickerOpen && (
              <div style={{ background: 'var(--bg-item)', padding: '16px', borderRadius: '12px', marginTop: '12px', display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '10px', border: '1px solid var(--border-item)', maxHeight: '240px', overflowY: 'auto' }}>
                {EMOJIS.map(emoji => (
                  <button 
                    key={emoji} 
                    onClick={() => { setIcon(emoji); setPickerOpen(false); }}
                    style={{ fontSize: '28px', background: 'none', border: 'none', cursor: 'pointer', padding: '4px', textAlign: 'center', borderRadius: '8px', transition: '0.2s' }}
                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.08)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'none'}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="modal__row">
          <label style={{ width: '100px', flexShrink: 0 }}>{t('habits_type')}</label>
          <select className="select" style={{ flex: 1 }} value={type} onChange={e => setType(e.target.value)}>
            <option value="boolean">{t('habits_type_boolean')}</option>
            <option value="counter">{t('habits_type_counter')}</option>
          </select>
        </div>

        {type === 'counter' && (
          <div className="modal__row">
            <label style={{ width: '100px', flexShrink: 0 }}>{t('habits_goal')}</label>
            <input type="number" className="input" style={{ flex: 1 }} value={goal} onChange={e => setGoal(e.target.value as any)} min={1} />
          </div>
        )}

        <div className="modal__row">
          <label style={{ width: '100px', flexShrink: 0 }}>{t('habits_time')}</label>
          <select className="select" style={{ flex: 1 }} value={timeOfDay} onChange={e => setTimeOfDay(e.target.value)}>
            <option value="morning">{t('habits_time_morning')}</option>
            <option value="afternoon">{t('habits_time_afternoon')}</option>
            <option value="evening">{t('habits_time_evening')}</option>
            <option value="none">{t('habits_time_any')}</option>
          </select>
        </div>

        <div className="modal__row">
          <label style={{ width: '100px', flexShrink: 0 }}>{t('habits_frequency')}</label>
          <select className="select" style={{ flex: 1 }} value={freqType} onChange={e => setFreqType(e.target.value)}>
            <option value="daily">{t('habits_freq_daily')}</option>
            <option value="weekly">{t('habits_freq_weekly')}</option>
          </select>
        </div>

        <div className="modal__row" style={{ alignItems: 'flex-start' }}>
           <label style={{ width: '100px', flexShrink: 0, marginTop: '8px' }}>{t('habits_color')}</label>
           <div style={{ flex: 1, display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              {COLORS.map(c => (
                <button 
                  key={c} 
                  style={{ width: '32px', height: '32px', borderRadius: '50%', background: c, border: c === color ? '3px solid #fff' : '1px solid rgba(255,255,255,0.1)', cursor: 'pointer', opacity: c === color ? 1 : 0.4, transition: '0.2s' }}
                  onClick={() => setColor(c)}
                  onMouseEnter={e => e.currentTarget.style.opacity = '1'}
                  onMouseLeave={e => { if (c !== color) e.currentTarget.style.opacity = '0.4'; }}
                />
              ))}
           </div>
        </div>

        <div className="modal__actions" style={{ marginTop: '32px' }}>
          {!isNew && <button className="btn btn--danger btn--ghost" onClick={handleArchive}>{t('habits_archive_btn')}</button>}
          <button className="btn btn--ghost" onClick={onClose} disabled={isSaving}>{t('action_cancel')}</button>
          <button className="btn btn--primary" style={{ background: color, borderColor: color }} onClick={handleSave} disabled={isSaving}>{isSaving ? t('action_saving') : (isNew ? t('action_add') : t('action_save'))}</button>
        </div>
      </div>
    </div>
  );
};

export default function Habits() {
  const { habits, habitsLog, todayIso } = useStore();
  const { t } = useTranslation();
  const [tab, setTab] = useState<'today' | 'stats'>('today');
  const [editHabit, setEditHabit] = useState<any>(null);
  const [showSheet, setShowSheet] = useState(false);
  const sortableRef = useRef<HTMLDivElement>(null);

  const activeHabits = habits.filter(h => !h.archivedAt).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const doneToday = activeHabits.filter(h => habitsLog[todayIso]?.[h.id]?.status === 'done').length;
  const pct = activeHabits.length ? Math.round((doneToday / activeHabits.length) * 100) : 0;

  const statsData = useMemo(() => {
    const statsHeatmap = [];
    let totalExpected30d = 0;
    let totalDone30d = 0;
    const todayObj = new Date(todayIso + 'T12:00:00');

    for (let i = 29; i >= 0; i--) {
      const d = new Date(todayObj);
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      
      const activeAtDay = habits.filter(h => !h.archivedAt || h.archivedAt > iso);
      const total = activeAtDay.length;
      let done = 0;
      if (habitsLog[iso]) {
        done = Object.values(habitsLog[iso]).filter((l: any) => l.status === 'done').length;
      }
      
      totalExpected30d += total;
      totalDone30d += done;
      statsHeatmap.push({ iso, score: total > 0 ? done / total : 0, total, done, dateObj: d });
    }

    const successRate30d = totalExpected30d > 0 ? Math.round((totalDone30d / totalExpected30d) * 100) : 0;

    const habitStats = activeHabits.map(h => {
      let done30d = 0;
      for (let i = 29; i >= 0; i--) {
        const d = new Date(todayObj);
        d.setDate(d.getDate() - i);
        const iso = d.toISOString().slice(0, 10);
        if (habitsLog[iso]?.[h.id]?.status === 'done') done30d++;
      }
      return {
        habit: h,
        done30d,
        rate: Math.round((done30d / 30) * 100),
        streak: calcStreak(h, habitsLog, todayIso),
        record: calcRecord(h, habitsLog)
      };
    });

    return { statsHeatmap, successRate30d, habitStats };
  }, [habits, habitsLog, todayIso, activeHabits]);

  useEffect(() => {
    if (tab === 'today' && sortableRef.current) {
      const sortable = Sortable.create(sortableRef.current, {
        animation: 150,
        filter: '.habits-section-label',
        ghostClass: 'kanban-card--ghost',
        onEnd: async () => {
          if (!sortableRef.current) return;
          const ids = Array.from(sortableRef.current.querySelectorAll('.habits-row')).map((el: any) => el.dataset.id);
          await window.api.habits.reorder(ids).catch(() => {});
        }
      });
      return () => sortable.destroy();
    }
  }, [tab, activeHabits.length]);

  return (
    <div className="habits-view">
      <div className="habits-tabs">
        <button className={`habits-tab ${tab === 'today' ? 'is-active' : ''}`} onClick={() => setTab('today')}>{t('habits_tab_today')}</button>
        <button className={`habits-tab ${tab === 'stats' ? 'is-active' : ''}`} onClick={() => setTab('stats')}>{t('habits_tab_stats')}</button>
      </div>
      <div className="habits-body">
        {tab === 'today' && (
          <div>
            <div className="habits-header">
              <div className="habits-header__date">{t('date_today')}</div>
              <button className="btn btn--sm habits-header__add" onClick={() => { setEditHabit(null); setShowSheet(true); }}>{t('habits_add_btn')}</button>
            </div>
            <div className="habits-score">
              <div className="habits-score__label">{t('habits_score').replace('{done}', String(doneToday)).replace('{total}', String(activeHabits.length))}</div>
              <div className="habits-score__bar"><div className="habits-score__fill" style={{width: `${pct}%`}}></div></div>
            </div>
            
            <div id="habits-sortable-list" ref={sortableRef}>
              {TIME_OF_DAY_ORDER.map(tod => {
                const group = activeHabits.filter(h => (h.timeOfDay || 'none') === tod);
                if (!group.length) return null;
                return (
                  <React.Fragment key={tod}>
                    <div className="habits-section-label">{t(TIME_LABELS[tod])}</div>
                    {group.map(h => (
                      <HabitRow key={h.id} habit={h} log={habitsLog} todayIso={todayIso} onEdit={(h) => { setEditHabit(h); setShowSheet(true); }} />
                    ))}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        )}
        {tab === 'stats' && (
          <div style={{ animation: 'hm-fade-in 0.3s ease' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              
              {/* Summary Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px' }}>
                <div className="card" style={{ padding: '20px', textAlign: 'center' }}>
                  <div style={{ fontSize: '32px', fontWeight: 700, color: 'var(--text-primary)' }}>{statsData.successRate30d}%</div>
                  <div style={{ fontSize: '13px', color: 'var(--text-dimmed)', marginTop: '4px' }}>{t('habits_stats_success')}</div>
                </div>
                <div className="card" style={{ padding: '20px', textAlign: 'center' }}>
                  <div style={{ fontSize: '32px', fontWeight: 700, color: 'var(--text-primary)' }}>{statsData.statsHeatmap.reduce((acc, d) => acc + d.done, 0)}</div>
                  <div style={{ fontSize: '13px', color: 'var(--text-dimmed)', marginTop: '4px' }}>{t('habits_stats_done')}</div>
                </div>
                <div className="card" style={{ padding: '20px', textAlign: 'center' }}>
                  <div style={{ fontSize: '32px', fontWeight: 700, color: 'var(--text-primary)' }}>{activeHabits.length}</div>
                  <div style={{ fontSize: '13px', color: 'var(--text-dimmed)', marginTop: '4px' }}>{t('habits_stats_active')}</div>
                </div>
              </div>

              {/* Heatmap */}
              <div className="card" style={{ padding: '20px' }}>
                <div style={{ fontSize: '14px', fontWeight: 600, marginBottom: '16px', color: 'var(--text-primary)' }}>{t('habits_stats_activity')}</div>
                <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '8px' }}>
                  {statsData.statsHeatmap.map((day, i) => {
                    let bg = 'var(--bg-item)';
                    if (day.score > 0) bg = `rgba(48,209,88,${0.2 + (day.score * 0.8)})`;
                    
                    return (
                      <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', minWidth: '24px' }}>
                        <div 
                          style={{ width: '24px', height: '24px', borderRadius: '6px', background: bg }}
                          title={`${day.iso}: ${day.done}/${day.total} splněno`}
                        />
                        {i % 7 === 0 && <div style={{ fontSize: '10px', color: 'var(--text-dimmed)' }}>{day.dateObj.getDate()}.{day.dateObj.getMonth()+1}</div>}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Per Habit Stats */}
              <div className="card" style={{ padding: '20px' }}>
                <div style={{ fontSize: '14px', fontWeight: 600, marginBottom: '16px', color: 'var(--text-primary)' }}>{t('habits_stats_per_habit')}</div>
                {statsData.habitStats.map((h, i) => (
                  <div key={h.habit.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 0', borderBottom: i < statsData.habitStats.length - 1 ? '1px solid var(--border-item)' : 'none' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div style={{ fontSize: '24px' }}>{h.habit.icon}</div>
                      <div>
                        <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)' }}>{h.habit.name}</div>
                        <div style={{ fontSize: '12px', color: 'var(--text-dimmed)', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <Flame size={12} style={{ color: 'var(--urgency-red)' }} /> {t('habits_stats_streak').replace('{streak}', String(h.streak))} <span style={{ opacity: 0.5 }}>·</span> <Trophy size={12} style={{ color: 'var(--accent)' }} /> {t('habits_stats_record').replace('{record}', String(h.record))}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{t('habits_stats_rate').replace('{rate}', String(h.rate))}</div>
                      <div style={{ width: '60px', height: '6px', borderRadius: '3px', background: 'var(--bg-app)', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${h.rate}%`, background: h.habit.color || 'var(--accent)', borderRadius: '3px' }} />
                      </div>
                    </div>
                  </div>
                ))}
                {statsData.habitStats.length === 0 && <div className="empty-state"><Activity size={32} />{t('habits_empty')}</div>}
              </div>

            </div>
          </div>
        )}
      </div>

      {showSheet && <HabitModal habit={editHabit} habits={habits} todayIso={todayIso} onClose={() => setShowSheet(false)} />}
    </div>
  );
}
