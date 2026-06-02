content = """import { showToast, confirmDialog } from '../utils/dialogs';
import React, { useState } from 'react';
import { useStore } from '../store';

export default function TimeTracker() {
  const { timeLogs, refreshAll } = useStore();
  const [showAdd, setShowAdd] = useState(false);
  const [taskName, setTaskName] = useState('');
  const [durationStr, setDurationStr] = useState('');
  const [dateStr, setDateStr] = useState(new Date().toISOString().slice(0, 10));

  const parseDurationToMs = (str: string) => {
    let ms = 0;
    const hMatch = str.match(/(\\d+)\\s*h/);
    const mMatch = str.match(/(\\d+)\\s*m/);
    if (hMatch) ms += parseInt(hMatch[1], 10) * 3600000;
    if (mMatch) ms += parseInt(mMatch[1], 10) * 60000;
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
      showToast("Neplatná délka. Použij formát '2h 30m' nebo '45m'.", 'error');
      return;
    }

    const start = new Date(`${dateStr}T12:00:00.000Z`);
    const end = new Date(start.getTime() + durationMs);

    try {
      if (window.api?.timetracker) {
        await window.api.timetracker.save({
          id: crypto.randomUUID(),
          taskName,
          startTime: start.toISOString(),
          endTime: end.toISOString()
        });
        await refreshAll();
        setShowAdd(false);
        setTaskName('');
        setDurationStr('');
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleDelete = async (id: string) => {
    if (!(await confirmDialog('Opravdu smazat tento záznam?'))) return;
    if (window.api?.timetracker) {
      await window.api.timetracker.delete(id);
      await refreshAll();
    }
  };

  const logs = [...(timeLogs || [])].sort((a, b) => b.startTime.localeCompare(a.startTime));
  
  const grouped: Record<string, typeof logs> = {};
  logs.forEach(log => {
    const date = log.startTime.slice(0, 10);
    if (!grouped[date]) grouped[date] = [];
    grouped[date].push(log);
  });

  return (
    <div className="view-container" style={{ maxWidth: '700px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px' }}>
        <h1 style={{ margin: 0, fontSize: '28px', fontWeight: 700 }}>Výkazy</h1>
        <button 
          className="btn btn--primary btn--sm" 
          onClick={() => setShowAdd(!showAdd)}
          style={{ borderRadius: '20px', padding: '6px 16px', fontWeight: 600 }}
        >
          {showAdd ? 'Zrušit' : '+ Přidat manuálně'}
        </button>
      </div>

      {showAdd && (
        <div style={{ background: 'var(--bg-card)', padding: '24px', borderRadius: '16px', marginBottom: '32px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
          <form onSubmit={handleManualAdd} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'flex', gap: '16px' }}>
              <div style={{ flex: 2 }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Co jsi dělal?</label>
                <input className="input" style={{ width: '100%' }} value={taskName} onChange={e => setTaskName(e.target.value)} placeholder="např. Psaní reportu" autoFocus />
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Datum</label>
                <input type="date" className="input" style={{ width: '100%' }} value={dateStr} onChange={e => setDateStr(e.target.value)} />
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Doba (např. 1h 30m)</label>
                <input className="input" style={{ width: '100%' }} value={durationStr} onChange={e => setDurationStr(e.target.value)} placeholder="např. 1h 30m" />
              </div>
            </div>
            <button className="btn btn--primary" type="submit" style={{ alignSelf: 'flex-end', padding: '8px 24px', borderRadius: '8px' }}>Uložit záznam</button>
          </form>
        </div>
      )}

      {Object.keys(grouped).length === 0 ? (
        <div style={{ textAlign: 'center', color: 'var(--text-ghost)', padding: '40px 0', fontSize: '15px' }}>
          Zatím nemáš žádné záznamy. Spusť stopky na Dashboardu!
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
                    
                    return (
                      <div key={log.id} style={{ 
                        padding: '14px 8px', 
                        display: 'flex', 
                        alignItems: 'center', 
                        justifyContent: 'space-between', 
                        borderBottom: i < dayLogs.length - 1 ? '1px solid var(--border-item)' : 'none'
                      }}>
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
                          </span>
                          <span style={{ fontSize: '13px', color: 'var(--text-dimmed)', fontVariantNumeric: 'tabular-nums' }}>
                            {new Date(log.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            {isRunning ? ' – Nyní' : ` – ${new Date(log.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
                          </span>
                        </div>
                        
                        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                          <span style={{ fontSize: '16px', fontWeight: 600, color: isRunning ? 'var(--cal-green)' : 'var(--text-primary)' }}>
                            {isRunning ? 'Probíhá...' : formatMs(diffMs)}
                          </span>
                          <button 
                            className="btn btn--ghost" 
                            style={{ padding: '6px', color: 'var(--text-ghost)', borderRadius: '8px' }} 
                            onClick={() => handleDelete(log.id)}
                            title="Smazat záznam"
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
"""

with open('src/renderer/src/views/TimeTracker.tsx', 'w') as f:
    f.write(content)

