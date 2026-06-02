import { showToast, confirmDialog } from '../utils/dialogs';
import React, { useState } from 'react';
import { useStore } from '../store';
import { Clock } from 'lucide-react';
import { useTranslation } from '../i18n';

export default function TimeTracker() {
  const { timeLogs, refreshAll, getAreas } = useStore();
  const { t } = useTranslation();
  const areas = getAreas();
  const [showAdd, setShowAdd] = useState(false);
  const [editLogId, setEditLogId] = useState<string | null>(null);
  
  const [taskName, setTaskName] = useState('');
  const [durationStr, setDurationStr] = useState('');
  const [dateStr, setDateStr] = useState(new Date().toISOString().slice(0, 10));
  const [area, setArea] = useState('');

  const parseDurationToMs = (str: string) => {
    let ms = 0;
    const hMatch = str.match(/(\d+)\s*h/);
    const mMatch = str.match(/(\d+)\s*m/);
    if (hMatch) ms += parseInt(hMatch[1], 10) * 3600000;
    if (mMatch) ms += parseInt(mMatch[1], 10) * 60000;
    if (!hMatch && !mMatch) {
       // if they just type a number, treat as minutes
       const justNum = str.match(/^(\d+)$/);
       if (justNum) ms += parseInt(justNum[1], 10) * 60000;
    }
    return ms;
  };

  const formatMs = (ms: number) => {
    const totalSec = Math.floor(ms / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m`;
    return `${s}s`;
  };

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskName || !durationStr) return;
    
    const durationMs = parseDurationToMs(durationStr);
    if (durationMs <= 0) {
      showToast(t('time_invalid_duration'), 'error');
      return;
    }

    let start = new Date(`${dateStr}T12:00:00.000Z`);
    let end = new Date(start.getTime() + durationMs);

    // Keep actual start time if editing
    if (editLogId) {
      const originalLog = timeLogs.find(l => l.id === editLogId);
      if (originalLog) {
         const oldStart = new Date(originalLog.startTime);
         start = new Date(`${dateStr}T${oldStart.toISOString().slice(11)}`);
         end = new Date(start.getTime() + durationMs);
      }
    }

    try {
      if (window.api?.timetracker) {
        if (editLogId) {
          const originalLog = timeLogs.find(l => l.id === editLogId);
          await window.api.timetracker.save({
            ...originalLog,
            taskName,
            area,
            startTime: start.toISOString(),
            endTime: end.toISOString()
          });
        } else {
          await window.api.timetracker.save({
            id: crypto.randomUUID(),
            taskName,
            area,
            startTime: start.toISOString(),
            endTime: end.toISOString()
          });
        }
        await refreshAll();
        cancelEdit();
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const cancelEdit = () => {
    setEditLogId(null);
    setTaskName('');
    setDurationStr('');
    setDateStr(new Date().toISOString().slice(0, 10));
    setArea('');
    setShowAdd(false);
  };

  const openEdit = (log: any) => {
    if (!log.endTime) {
      showToast(t('time_ongoing_error'), 'error');
      return;
    }
    setEditLogId(log.id);
    setTaskName(log.taskName);
    setArea(log.area || '');
    setDateStr(log.startTime.slice(0, 10));
    const ms = new Date(log.endTime).getTime() - new Date(log.startTime).getTime();
    setDurationStr(formatMs(ms));
    setShowAdd(true);
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!(await confirmDialog(t('time_delete_confirm')))) return;
    if (window.api?.timetracker) {
      await window.api.timetracker.delete(id);
      await refreshAll();
      if (editLogId === id) cancelEdit();
    }
  };

  const logs = [...(timeLogs || [])].sort((a, b) => b.startTime.localeCompare(a.startTime));
  
  const grouped: Record<string, typeof logs> = {};
  logs.forEach(log => {
    const date = log.startTime.slice(0, 10);
    if (!grouped[date]) grouped[date] = [];
    grouped[date].push(log);
  });

  const getStartOfWeek = () => {
    const d = new Date();
    d.setHours(0,0,0,0);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    return new Date(d.setDate(diff));
  }

  const startOfWeek = getStartOfWeek();
  let weeklyTotalMs = 0;
  logs.forEach(l => {
    if (new Date(l.startTime) >= startOfWeek && l.endTime) {
      weeklyTotalMs += new Date(l.endTime).getTime() - new Date(l.startTime).getTime();
    }
  });

  return (
    <div className="view-container" style={{ maxWidth: '700px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px' }}>
        <h1 style={{ margin: 0, fontSize: '28px', fontWeight: 700 }}>{t('time_title')}</h1>
        <button 
          className="btn btn--primary btn--sm" 
          onClick={() => { if(showAdd) cancelEdit(); else setShowAdd(true); }}
          style={{ borderRadius: '20px', padding: '6px 16px', fontWeight: 600 }}
        >
          {showAdd ? t('time_cancel') : t('time_add_manual')}
        </button>
      </div>

      <div style={{ background: 'var(--bg-item)', padding: '16px 24px', borderRadius: '12px', marginBottom: '32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', border: '1px solid var(--border-item)' }}>
        <div style={{ fontSize: '14px', color: 'var(--text-secondary)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          {t('time_worked_week')}
        </div>
        <div style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-primary)' }}>
          {formatMs(weeklyTotalMs)}
        </div>
      </div>

      {showAdd && (
        <div style={{ background: 'var(--bg-card)', padding: '24px', borderRadius: '16px', marginBottom: '32px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
          <h3 style={{ margin: '0 0 16px 0', fontSize: '18px', color: 'var(--text-primary)' }}>{editLogId ? t('time_edit_log') : t('time_new_log')}</h3>
          <form onSubmit={handleManualAdd} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'flex', gap: '16px' }}>
              <div style={{ flex: 2 }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>{t('time_what_did_you_do')}</label>
                <input className="input" style={{ width: '100%' }} value={taskName} onChange={e => setTaskName(e.target.value)} placeholder={t('time_what_placeholder')} autoFocus />
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>{t('time_area')}</label>
                <select className="input" style={{ width: '100%' }} value={area} onChange={e => setArea(e.target.value)}>
                  <option value="">{t('time_no_area')}</option>
                  {areas.map(a => <option key={a.key} value={a.key}>{a.label}</option>)}
                </select>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '16px' }}>
              <div style={{ flex: 1 }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>{t('time_date')}</label>
                <input type="date" className="input" style={{ width: '100%' }} value={dateStr} onChange={e => setDateStr(e.target.value)} />
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>{t('time_duration')}</label>
                <input className="input" style={{ width: '100%' }} value={durationStr} onChange={e => setDurationStr(e.target.value)} placeholder={t('time_duration_placeholder')} />
              </div>
            </div>
            <button className="btn btn--primary" type="submit" style={{ alignSelf: 'flex-end', padding: '8px 24px', borderRadius: 'var(--radius-btn)' }}>{t('time_save_log')}</button>
          </form>
        </div>
      )}

      {Object.keys(grouped).length === 0 ? (
        <div className="empty-state">
          <Clock size={32} />
          {t('time_empty')}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '40px' }}>
          {Object.entries(grouped).map(([date, dayLogs]) => {
            let dayTotalMs = 0;
            dayLogs.forEach(l => {
              if (l.endTime) {
                dayTotalMs += new Date(l.endTime).getTime() - new Date(l.startTime).getTime();
              }
            });
            
            const [y, m, d] = date.split('-');
            const formattedDate = `${d}. ${m}. ${y}`;

            return (
              <div key={date}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderBottom: '1px solid var(--border-item)', paddingBottom: '12px', marginBottom: '16px' }}>
                  <h2 style={{ fontSize: '18px', fontWeight: 600, margin: 0 }}>{formattedDate}</h2>
                  <span style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {formatMs(dayTotalMs)}
                  </span>
                </div>
                
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {dayLogs.map((log, i) => {
                    let diffMs = 0;
                    const isRunning = !log.endTime;
                    if (!isRunning) {
                      diffMs = new Date(log.endTime).getTime() - new Date(log.startTime).getTime();
                    }
                    
                    const areaObj = areas.find(a => a.key === log.area);
                    
                    return (
                      <div key={log.id} style={{ 
                        padding: '14px 12px', 
                        display: 'flex', 
                        alignItems: 'center', 
                        justifyContent: 'space-between', 
                        borderBottom: i < dayLogs.length - 1 ? '1px solid var(--border-item)' : 'none',
                        cursor: isRunning ? 'default' : 'pointer',
                        borderRadius: '8px',
                        background: editLogId === log.id ? 'var(--bg-item)' : 'transparent',
                        transition: 'background 0.2s ease'
                      }}
                      onClick={() => !isRunning && openEdit(log)}
                      onMouseEnter={e => !isRunning && (e.currentTarget.style.background = 'var(--bg-hover)')}
                      onMouseLeave={e => !isRunning && editLogId !== log.id && (e.currentTarget.style.background = 'transparent')}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          <span style={{ 
                            fontSize: '15px', 
                            fontWeight: 500, 
                            color: isRunning ? 'var(--cal-green)' : 'var(--text-primary)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px'
                          }}>
                            {isRunning && <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', backgroundColor: 'var(--cal-green)', animation: 'pulse 2s infinite' }}></span>}
                            {log.taskName}
                            {areaObj && <span style={{ fontSize: '11px', color: areaObj.color, border: `1px solid ${areaObj.color}40`, padding: '0 6px', borderRadius: '12px', background: `${areaObj.color}10` }}>{areaObj.label}</span>}
                          </span>
                          <span style={{ fontSize: '13px', color: 'var(--text-dimmed)', fontVariantNumeric: 'tabular-nums' }}>
                            {new Date(log.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            {isRunning ? ` – ${t('time_now')}` : ` – ${new Date(log.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
                          </span>
                        </div>
                        
                        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                          <span style={{ fontSize: '16px', fontWeight: 600, color: isRunning ? 'var(--cal-green)' : 'var(--text-primary)' }}>
                            {isRunning ? t('time_ongoing') : formatMs(diffMs)}
                          </span>
                          <button 
                            className="btn btn--ghost" 
                            style={{ padding: '6px', color: 'var(--text-ghost)', borderRadius: '8px' }} 
                            onClick={(e) => handleDelete(log.id, e)}
                            title={t('time_delete_title')}
                            onMouseEnter={e => e.currentTarget.style.color = 'var(--urgency-red)'}
                            onMouseLeave={e => e.currentTarget.style.color = 'var(--text-ghost)'}
                          >
                            🗑
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
