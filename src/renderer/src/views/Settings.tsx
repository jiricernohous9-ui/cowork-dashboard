import { showToast, confirmDialog, promptDialog } from '../utils/dialogs';
import React, { useState } from 'react';
import { useStore } from '../store';
import { GripVertical, Pencil, X, Bug, Tag } from 'lucide-react';

import { escapeHtml } from '../utils/helpers';
import { useTranslation } from '../i18n';

const CalendarRow = ({ cal, hidden, onToggleVis, onRename, onDelete, index, onDragStart, onDragEnter, onDragEnd }: any) => {
  const { t } = useTranslation();
  const isVisible = !hidden.includes(cal.id);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameVal, setRenameVal] = useState(cal.summary);

  const handleRenameSave = async () => {
    if (renameVal.trim() && renameVal !== cal.summary) {
      await onRename(cal.id, renameVal.trim());
    }
    setIsRenaming(false);
  };

  return (
    <div 
      className={`area-row ${!isVisible ? 'is-hidden' : ''}`} 
      style={{ opacity: isVisible ? 1 : 0.45 }} 
      draggable
      onDragStart={(e) => onDragStart(e, index)}
      onDragEnter={(e) => onDragEnter(e, index)}
      onDragEnd={onDragEnd}
      onDragOver={(e) => e.preventDefault()}
    >
      <span className="area-row__handle" title={t('settings_areas_desc')}><GripVertical size={14} /></span>
      <span className="area-row__dot" style={{background: cal.backgroundColor}}></span>
      <span className="area-row__name">
        {isRenaming ? (
          <input 
            className="input area-row__input" 
            value={renameVal} 
            onChange={e => setRenameVal(e.target.value)}
            onBlur={handleRenameSave}
            onKeyDown={e => { if (e.key === 'Enter') handleRenameSave(); if (e.key === 'Escape') { setRenameVal(cal.summary); setIsRenaming(false); } }}
            autoFocus
          />
        ) : (
          <span className="area-row__name-text">{escapeHtml(cal.summary)}</span>
        )}
        {!cal.owned && <span className="area-row__badge" title="Sdílený kalendář">sdílený</span>}
      </span>
      <label style={{display:'flex', alignItems:'center', cursor:'pointer', flexShrink:0}}>
        <input type="checkbox" className="s-cal-vis" checked={isVisible} onChange={(e) => onToggleVis(cal.id, e.target.checked)} style={{width:15, height:15, cursor:'pointer'}} />
      </label>
      <div className="area-row__actions">
        {cal.owned && !isRenaming && (
          <button className="btn btn--ghost btn--sm area-row__rename" onClick={() => setIsRenaming(true)}><Pencil size={14} /></button>
        )}
        <button className="btn btn--ghost btn--sm area-row__delete" style={{color:'var(--urgency-red)'}} onClick={() => onDelete(cal)}><X size={14} /></button>
      </div>
    </div>
  );
};

export default function Settings() {
  const { config, storeTasks, storeNotes, calendarConnected, calendars, refreshAll, language, setLanguage } = useStore();
  const { t } = useTranslation();
  const [migrateStatus, setMigrateStatus] = useState({ text: '', color: '' });
  const [calSyncStatus, setCalSyncStatus] = useState('');
  const [newAreaName, setNewAreaName] = useState('');
  const [showNewArea, setShowNewArea] = useState(false);
  
  const vaultPath = config?.vaultPath ?? '~/Cowork OS (výchozí)';
  const hiddenIds = JSON.parse(localStorage.getItem('cal-hidden-ids') || '[]');

  const handleOpenVault = async () => {
    try { await window.api.system.openPath(vaultPath); } catch {}
  };

  const handleChangeVault = async (e: React.MouseEvent<HTMLButtonElement>) => {
    const result = await window.api.system.selectVaultPath();
    if (result) {
      e.currentTarget.textContent = 'Restartování…';
      e.currentTarget.disabled = true;
    }
  };

  const handleMigrate = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.disabled = true;
    setMigrateStatus({ text: 'Probíhá…', color: 'var(--text-muted)' });
    try {
      const res = await window.api.store.migrateJson();
      await refreshAll();
      setMigrateStatus({ text: `✓ Hotovo — ${res.filesWritten} souborů`, color: 'var(--urgency-green)' });
    } catch (err: any) {
      setMigrateStatus({ text: 'Chyba: ' + err.message, color: 'var(--urgency-red)' });
      e.currentTarget.disabled = false;
    }
  };

  const handleCalConnect = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.textContent = 'Otevírám prohlížeč…';
    e.currentTarget.disabled = true;
    try {
      await window.api.calendar.connect();
      await refreshAll();
    } catch {
      e.currentTarget.textContent = 'Připojit Google Calendar';
      e.currentTarget.disabled = false;
    }
  };

  const handleCalSync = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.disabled = true;
    setCalSyncStatus('Synchronizuji…');
    await window.api.calendar.syncNow().catch(() => {});
    setCalSyncStatus(`Hotovo ${new Date().toLocaleTimeString('cs-CZ')}`);
    e.currentTarget.disabled = false;
  };

  const handleNotifChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const min = parseInt(e.target.value, 10);
    await window.api.calendar.saveNotifMinutes(min).catch(() => {});
  };

  const handleToggleVis = async (calId: string, visible: boolean) => {
    const hidden = [...hiddenIds];
    if (visible) {
      const i = hidden.indexOf(calId);
      if (i !== -1) hidden.splice(i, 1);
    } else {
      if (!hidden.includes(calId)) hidden.push(calId);
    }
    localStorage.setItem('cal-hidden-ids', JSON.stringify(hidden));
    const visibleIds = calendars.map(c => c.id).filter(id => !hidden.includes(id));
    await window.api.calendar.saveVisibility(visibleIds).catch(() => {});
    useStore.setState({ calendars: [...calendars] }); // trigger refresh
  };

  const handleRename = async (calId: string, newName: string) => {
    await window.api.calendar.rename(calId, newName);
    await refreshAll();
  };

  const handleDelete = async (cal: any) => {
    if (!(await confirmDialog(cal.owned ? `Smazat oblast "${cal.summary}"?` : `Odebrat "${cal.summary}"?`))) return;
    await window.api.calendar.deleteFromList(cal.id);
    const newCals = calendars.filter(c => c.id !== cal.id);
    const newOrder = newCals.map(a => a.id);
    localStorage.setItem('area-order', JSON.stringify(newOrder));
    await window.api.calendar.saveAreaOrder(newOrder).catch(() => {});
    if (config?.calendar) config.calendar.areaOrder = newOrder;
    await refreshAll();
  };

  const handleCreateArea = async () => {
    if (!newAreaName.trim()) return;
    await window.api.calendar.create(newAreaName.trim());
    setNewAreaName('');
    setShowNewArea(false);
    await refreshAll();
  };

  const doing = storeTasks?.filter(t => t.status === 'doing').length || 0;
  const ddl = storeTasks?.filter(t => t.deadline).length || 0;
  const totalTasks = storeTasks?.length || 0;
  const totalNotes = storeNotes?.length || 0;

  const dragItem = React.useRef<number | null>(null);
  const dragOverItem = React.useRef<number | null>(null);
  const [localCals, setLocalCals] = useState<any[]>([]);

  React.useEffect(() => {
    const savedOrder = (() => {
      try { return JSON.parse(localStorage.getItem('area-order') || '[]'); } catch { return []; }
    })();
    const sortedCals = [...(calendars || [])];
    if (savedOrder.length) {
      sortedCals.sort((a, b) => {
        const ai = savedOrder.indexOf(a.id);
        const bi = savedOrder.indexOf(b.id);
        return (ai === -1 ? Infinity : ai) - (bi === -1 ? Infinity : bi);
      });
    }
    setLocalCals(sortedCals);
  }, [calendars]);

  const handleDragStart = (e: React.DragEvent, position: number) => {
    dragItem.current = position;
  };

  const handleDragEnter = (e: React.DragEvent, position: number) => {
    dragOverItem.current = position;
  };

  const handleDragEnd = async () => {
    if (dragItem.current !== null && dragOverItem.current !== null && dragItem.current !== dragOverItem.current) {
      const copyListItems = [...localCals];
      const dragItemContent = copyListItems[dragItem.current];
      copyListItems.splice(dragItem.current, 1);
      copyListItems.splice(dragOverItem.current, 0, dragItemContent);
      dragItem.current = null;
      dragOverItem.current = null;
      setLocalCals(copyListItems);
      
      const newOrder = copyListItems.map(c => c.id);
      localStorage.setItem('area-order', JSON.stringify(newOrder));
      if (window.api?.calendar?.saveAreaOrder) {
        await window.api.calendar.saveAreaOrder(newOrder);
      }
      await refreshAll();
    }
  };

  return (
    <div>
      <h2 style={{ margin: '0 0 24px 0' }}>{t('settings_title')}</h2>

      <section className="card" style={{ marginBottom: 20, padding: '18px 20px' }}>
        <div className="section-label" style={{ marginBottom: 10 }}>{t('settings_language')}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <select 
            className="input" 
            value={language} 
            onChange={(e) => setLanguage(e.target.value as 'cs' | 'en')}
            style={{ minWidth: '150px' }}
          >
            <option value="cs">Čeština</option>
            <option value="en">English</option>
          </select>
        </div>
      </section>

      <section className="card" style={{ marginBottom: 20, padding: '18px 20px' }}>
        <div className="section-label" style={{ marginBottom: 10 }}>{t('settings_vault')}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <code style={{ flex: 1, background: 'var(--bg-secondary)', padding: '6px 10px', borderRadius: 7, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {escapeHtml(vaultPath)}
          </code>
          <button className="btn btn--ghost btn--sm" onClick={handleOpenVault}>{t('settings_vault_open')}</button>
          <button className="btn btn--ghost btn--sm" onClick={handleChangeVault}>{t('settings_vault_change')}</button>
        </div>
        <div style={{ color: 'var(--text-ghost)', fontSize: 11 }}>
          {t('settings_vault_desc')}
        </div>
      </section>

      <section className="card" style={{ marginBottom: 20, padding: '18px 20px' }}>
        <div className="section-label" style={{ marginBottom: 10 }}>{t('settings_migrate')}</div>
        <div style={{ color: 'var(--text-secondary)', fontSize: 13, marginBottom: 14 }}>
          {t('settings_migrate_desc')}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button className="btn" onClick={handleMigrate}>{t('settings_migrate_btn')}</button>
          <span style={{ fontSize: 13, color: migrateStatus.color }}>{migrateStatus.text}</span>
        </div>
      </section>

      <section className="card" style={{ marginBottom: 20, padding: '18px 20px' }}>
        <div className="section-label" style={{ marginBottom: 10 }}>{t('settings_dev_tools')}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button className="btn btn--ghost btn--sm" onClick={() => window.api.openDevTools()}>
            <Bug size={14} style={{ marginRight: 6 }} /> {t('settings_dev_tools_open')}
          </button>
        </div>
      </section>

      <section className="card" style={{ padding: '18px 20px' }}>
        <div className="section-label" style={{ marginBottom: 10 }}>{t('settings_stats')}</div>
        <div style={{ color: 'var(--text-secondary)', fontSize: 13 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12 }}>
            <div><div style={{ fontSize: 22, fontWeight: 600, color: 'var(--text-primary)' }}>{totalTasks}</div><div>{t('settings_stats_tasks')}</div></div>
            <div><div style={{ fontSize: 22, fontWeight: 600, color: 'var(--cal-blue)' }}>{doing}</div><div>{t('settings_stats_doing')}</div></div>
            <div><div style={{ fontSize: 22, fontWeight: 600, color: 'var(--urgency-red)' }}>{ddl}</div><div>{t('settings_stats_deadlines')}</div></div>
            <div><div style={{ fontSize: 22, fontWeight: 600, color: 'var(--text-muted)' }}>{totalNotes}</div><div>{t('settings_stats_notes')}</div></div>
          </div>
        </div>
      </section>

      <section className="card" style={{ marginTop: 20, padding: '18px 20px' }}>
        <div className="section-label" style={{ marginBottom: 14 }}>{t('settings_gcal')}</div>
        {!calendarConnected ? (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--urgency-yellow)', flexShrink: 0, display: 'inline-block' }}></span>
              <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{t('settings_gcal_not_connected')}</span>
            </div>
            <button className="btn btn--sm" onClick={handleCalConnect}>{t('settings_gcal_connect')}</button>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--urgency-green)', flexShrink: 0, display: 'inline-block' }}></span>
                <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{t('settings_gcal_connected').replace('{count}', String(calendars?.length || 0))}</span>
              </div>
              <button className="btn btn--sm" onClick={async () => {
                await window.api.calendar.disconnect();
                useStore.setState({ calendarConnected: false, calendars: [] });
              }}>{t('settings_gcal_disconnect')}</button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 12, color: 'var(--text-dimmed)' }}>{calSyncStatus}</span>
                <button className="btn btn--ghost btn--sm" onClick={handleCalSync}>{t('settings_gcal_sync')}</button>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderTop: '1px solid var(--border-item)' }}>
              <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{t('settings_gcal_notif')}</span>
              <select className="select" style={{ width: 'auto', fontSize: 13 }} defaultValue={config?.calendar?.notificationMinutesBefore ?? 10} onChange={handleNotifChange}>
                {[5,10,15,30].map(m => <option key={m} value={m}>{t('settings_gcal_notif_min').replace('{min}', String(m))}</option>)}
              </select>
            </div>
          </>
        )}
      </section>

      {calendarConnected && (
        <section className="card" style={{ marginTop: 20, padding: '18px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <div className="section-label" style={{ marginBottom: 0 }}>{t('settings_areas')}</div>
            <button className="btn btn--sm" onClick={() => setShowNewArea(true)}>{t('settings_areas_new')}</button>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-ghost)', marginBottom: 12 }}>{t('settings_areas_desc')}</div>
          
          <div>
            {showNewArea && (
              <div className="s-area-new-row" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0', borderBottom: '1px solid var(--border-item)' }}>
                <Tag size={16} style={{ flexShrink: 0, color: 'var(--text-ghost)' }} />
                <input className="input" placeholder={t('settings_areas_new_placeholder')} style={{ flex: 1, fontSize: 13, height: 30, padding: '0 8px' }} value={newAreaName} onChange={e => setNewAreaName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') handleCreateArea(); if (e.key === 'Escape') setShowNewArea(false); }} autoFocus />
                <button className="btn btn--sm" onClick={handleCreateArea}>{t('settings_areas_create')}</button>
                <button className="btn btn--ghost btn--sm" onClick={() => setShowNewArea(false)}>{t('action_cancel')}</button>
              </div>
            )}
            
            {localCals.map((cal, i) => (
              <CalendarRow key={cal.id} cal={cal} index={i} hidden={hiddenIds} onToggleVis={handleToggleVis} onRename={handleRename} onDelete={handleDelete} onDragStart={handleDragStart} onDragEnter={handleDragEnter} onDragEnd={handleDragEnd} />
            ))}
          </div>
        </section>
      )}

      <section className="card" style={{ marginTop: 20, padding: '18px 20px', marginBottom: 40 }}>
        <div className="section-label" style={{ marginBottom: 14 }}>{t('settings_shortcuts')}</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid var(--border-item)' }}>
            <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>{t('settings_shortcut_cmd')}</span>
            <kbd style={{ background: 'var(--bg-item)', padding: '2px 6px', borderRadius: 4, fontSize: 11, fontFamily: 'monospace' }}>⌘ K</kbd>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid var(--border-item)' }}>
            <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>{t('settings_shortcut_home')}</span>
            <kbd style={{ background: 'var(--bg-item)', padding: '2px 6px', borderRadius: 4, fontSize: 11, fontFamily: 'monospace' }}>⌘ 1</kbd>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid var(--border-item)' }}>
            <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>{t('settings_shortcut_gcal')}</span>
            <kbd style={{ background: 'var(--bg-item)', padding: '2px 6px', borderRadius: 4, fontSize: 11, fontFamily: 'monospace' }}>⌘ 2</kbd>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid var(--border-item)' }}>
            <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>{t('settings_shortcut_reminders')}</span>
            <kbd style={{ background: 'var(--bg-item)', padding: '2px 6px', borderRadius: 4, fontSize: 11, fontFamily: 'monospace' }}>⌘ 3</kbd>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid var(--border-item)' }}>
            <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>{t('settings_shortcut_deadlines')}</span>
            <kbd style={{ background: 'var(--bg-item)', padding: '2px 6px', borderRadius: 4, fontSize: 11, fontFamily: 'monospace' }}>⌘ 4</kbd>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid var(--border-item)' }}>
            <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>{t('settings_shortcut_notes')}</span>
            <kbd style={{ background: 'var(--bg-item)', padding: '2px 6px', borderRadius: 4, fontSize: 11, fontFamily: 'monospace' }}>⌘ 5</kbd>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid var(--border-item)' }}>
            <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>{t('settings_shortcut_habits')}</span>
            <kbd style={{ background: 'var(--bg-item)', padding: '2px 6px', borderRadius: 4, fontSize: 11, fontFamily: 'monospace' }}>⌘ 6</kbd>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid var(--border-item)' }}>
            <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>{t('settings_shortcut_time')}</span>
            <kbd style={{ background: 'var(--bg-item)', padding: '2px 6px', borderRadius: 4, fontSize: 11, fontFamily: 'monospace' }}>⌘ 7</kbd>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid var(--border-item)' }}>
            <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>{t('settings_shortcut_archive')}</span>
            <kbd style={{ background: 'var(--bg-item)', padding: '2px 6px', borderRadius: 4, fontSize: 11, fontFamily: 'monospace' }}>⌘ 8</kbd>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid var(--border-item)' }}>
            <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>{t('settings_shortcut_settings')}</span>
            <kbd style={{ background: 'var(--bg-item)', padding: '2px 6px', borderRadius: 4, fontSize: 11, fontFamily: 'monospace' }}>⌘ 9</kbd>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid var(--border-item)' }}>
            <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>{t('settings_shortcut_new_note')}</span>
            <kbd style={{ background: 'var(--bg-item)', padding: '2px 6px', borderRadius: 4, fontSize: 11, fontFamily: 'monospace' }}>⌘ ⇧ N</kbd>
          </div>
        </div>
      </section>
    </div>
  );
}
