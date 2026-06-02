import React, { useState, useEffect } from 'react';
import { useStore } from '../store';

export default function ActiveTimerBar() {
  const { activeTimer, stopTimer } = useStore();
  const [elapsed, setElapsed] = useState('');

  useEffect(() => {
    if (!activeTimer) return;
    
    const start = new Date(activeTimer.startTime).getTime();
    
    const update = () => {
      const now = Date.now();
      const diffMs = now - start;
      const totalSec = Math.floor(diffMs / 1000);
      const h = Math.floor(totalSec / 3600);
      const m = Math.floor((totalSec % 3600) / 60);
      const s = totalSec % 60;
      
      let timeStr = '';
      if (h > 0) {
        timeStr = `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      } else {
        timeStr = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      }
      setElapsed(timeStr);
      if (window.api?.system?.updateTimer) {
        window.api.system.updateTimer(timeStr);
      }
    };

    update();
    const interval = setInterval(update, 1000);
    return () => {
      clearInterval(interval);
      if (window.api?.system?.updateTimer) {
        window.api.system.updateTimer('Cowork');
      }
    };
  }, [activeTimer]);

  if (!activeTimer) return null;

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: '12px',
      background: 'var(--urgency-red)',
      color: '#fff',
      padding: '4px 12px',
      borderRadius: '20px',
      fontSize: '13px',
      fontWeight: 500,
      marginRight: '12px',
      boxShadow: '0 2px 8px rgba(255, 60, 60, 0.2)'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', background: '#fff', animation: 'pulse 2s infinite' }}></span>
        <span>{activeTimer.taskName}</span>
      </div>
      <div style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>{elapsed}</div>
      <button 
        onClick={stopTimer}
        style={{
          background: 'rgba(255,255,255,0.2)',
          border: 'none',
          color: '#fff',
          width: '24px',
          height: '24px',
          borderRadius: '50%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          padding: 0,
        }}
        title="Stop"
      >
        ■
      </button>
      <style>{`
        @keyframes pulse {
          0% { opacity: 1; }
          50% { opacity: 0.4; }
          100% { opacity: 1; }
        }
      `}</style>
    </div>
  );
}
