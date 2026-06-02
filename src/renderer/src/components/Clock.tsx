import React, { useState, useEffect } from 'react';
import { useStore } from '../store';

export default function Clock() {
  const { todayIso } = useStore();
  const [time, setTime] = useState({ h: '', m: '', s: '', day: '', d: '', mo: '' });

  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      const dayNames = ['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So'];
      setTime({
        h: String(now.getHours()).padStart(2, '0'),
        m: String(now.getMinutes()).padStart(2, '0'),
        s: String(now.getSeconds()).padStart(2, '0'),
        day: dayNames[now.getDay()],
        d: String(now.getDate()),
        mo: String(now.getMonth() + 1)
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [todayIso]);

  if (!time.h) return <div className="topbar__date"></div>;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', userSelect: 'none' }}>
      {/* Segmented Clock */}
      <div style={{ 
        display: 'flex', 
        alignItems: 'center', 
        gap: '2px', 
        fontFamily: 'SF Pro Display, Inter, system-ui, sans-serif' 
      }}>
        <div style={{ 
          background: 'var(--bg-elevated)', 
          border: '1px solid var(--border-item)',
          boxShadow: '0 2px 8px rgba(0,0,0,0.2), inset 0 1px 0 rgba(255,255,255,0.05)',
          padding: '2px 6px', 
          borderRadius: '6px', 
          color: 'var(--text-primary)', 
          fontWeight: 700, 
          fontSize: '15px',
          letterSpacing: '0.5px' 
        }}>
          {time.h}
        </div>
        <span style={{ color: 'var(--text-ghost)', fontWeight: 600, paddingBottom: '2px' }}>:</span>
        <div style={{ 
          background: 'var(--bg-elevated)', 
          border: '1px solid var(--border-item)',
          boxShadow: '0 2px 8px rgba(0,0,0,0.2), inset 0 1px 0 rgba(255,255,255,0.05)',
          padding: '2px 6px', 
          borderRadius: '6px', 
          color: 'var(--text-primary)', 
          fontWeight: 700, 
          fontSize: '15px',
          letterSpacing: '0.5px' 
        }}>
          {time.m}
        </div>
        <span style={{ color: 'var(--text-ghost)', fontWeight: 600, paddingBottom: '2px', opacity: 0.6 }}>:</span>
        <div style={{ 
          background: 'var(--bg-elevated)', 
          border: '1px solid var(--border-item)',
          boxShadow: '0 2px 8px rgba(0,0,0,0.2), inset 0 1px 0 rgba(255,255,255,0.05)',
          padding: '2px 6px', 
          borderRadius: '6px', 
          color: 'var(--text-muted)', 
          fontWeight: 700, 
          fontSize: '15px',
          letterSpacing: '0.5px' 
        }}>
          {time.s}
        </div>
      </div>
      
      {/* Date */}
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <span style={{ color: 'var(--text-secondary)', fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', lineHeight: 1 }}>{time.day}</span>
        <span style={{ color: 'var(--text-dimmed)', fontSize: '10px', marginTop: '2px', lineHeight: 1 }}>{time.d}. {time.mo}.</span>
      </div>
    </div>
  );
}
