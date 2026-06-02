import React, { useState, useEffect } from 'react';

export default function SpotifyWidget() {
  const [nowPlaying, setNowPlaying] = useState<string | null>(null);

  useEffect(() => {
    const fetchSpotify = async () => {
      if (window.api?.system?.spotifyNowPlaying) {
        try {
          const res = await window.api.system.spotifyNowPlaying();
          if (res === 'not_running' || res === 'paused') {
            setNowPlaying(null);
          } else {
            setNowPlaying(res);
          }
        } catch (e) {
          setNowPlaying(null);
        }
      }
    };

    fetchSpotify();
    const interval = setInterval(fetchSpotify, 5000); // Check every 5 seconds
    return () => clearInterval(interval);
  }, []);

  if (!nowPlaying) return null;

  return (
    <div style={{ marginBottom: '18px' }}>
      <div className="section-label">PRÁVĚ HRAJE (SPOTIFY)</div>
      <div className="card" style={{ 
        padding: '12px 16px', 
        display: 'flex', 
        alignItems: 'center', 
        gap: '12px',
        background: 'linear-gradient(135deg, rgba(30,215,96,0.1) 0%, rgba(30,215,96,0.02) 100%)',
        border: '1px solid rgba(30,215,96,0.2)'
      }}>
        <div style={{
          width: '32px', height: '32px', borderRadius: '50%',
          background: '#1DB954', display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: '#fff', fontSize: '18px', flexShrink: 0
        }}>
          ♫
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ color: 'var(--text-primary)', fontSize: '14px', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {nowPlaying.split(' - ')[0]}
          </div>
          <div style={{ color: 'var(--text-dimmed)', fontSize: '12px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {nowPlaying.split(' - ').slice(1).join(' - ')}
          </div>
        </div>
        {/* Animated bars */}
        <div style={{ display: 'flex', gap: '3px', alignItems: 'flex-end', height: '16px' }}>
          <div style={{ width: '3px', background: '#1DB954', animation: 'eq 1s ease-in-out infinite', borderRadius: '2px' }}></div>
          <div style={{ width: '3px', background: '#1DB954', animation: 'eq 1.2s ease-in-out infinite 0.2s', borderRadius: '2px' }}></div>
          <div style={{ width: '3px', background: '#1DB954', animation: 'eq 0.8s ease-in-out infinite 0.4s', borderRadius: '2px' }}></div>
        </div>
      </div>
      <style>{`
        @keyframes eq {
          0% { height: 4px; }
          50% { height: 16px; }
          100% { height: 4px; }
        }
      `}</style>
    </div>
  );
}
