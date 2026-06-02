import re

with open('/tmp/deadlines_backup.tsx', 'r') as f:
    content = f.read()

# Replace KanbanCol with DeadlineCard and GcalCard
kanban_col_start = content.find('const KanbanCol =')
kanban_col_end = content.find('export default function Deadlines() {')

cards_code = """
const GcalCard = ({ entry, onAddGcal, onDismissGcal }: any) => {
  const time = entry.isAllDay ? 'Celý den' : (entry.start || '').slice(11, 16);
  return (
    <div className="reminder-card reminder-card--gcal">
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', gap: '8px' }}>
          <div style={{ width: '4px', borderRadius: '2px', background: entry.calendarColor || 'var(--cal-blue)', flexShrink: 0 }}></div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 500, fontSize: '14px', color: 'var(--text-primary)', textDecoration: 'none' }}>
              {entry.summary}
            </div>
            <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{time}</span>
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px', marginTop: '12px' }}>
          <button className="btn btn--sm" onClick={() => onAddGcal(entry)} style={{ padding: '2px 8px', fontSize: '13px' }}>+ deadline</button>
          <button className="btn btn--sm" onClick={() => onDismissGcal(entry)} style={{ padding: '2px 7px', fontSize: '14px', opacity: 0.55 }}>×</button>
        </div>
      </div>
    </div>
  );
};

const DeadlineCard = ({ entry, area, dFmt, urg, onCardClick, toggleDone, handleQuickArchive, handleQuickDelete }: any) => {
  return (
    <div 
      className={`reminder-card hover-actions-container ${entry.status === 'done' ? 'done' : ''}`} 
      onClick={() => onCardClick(entry)} 
      data-id={entry.id}
    >
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="reminder-card__title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div 
              className={`task-row__check ${entry.status === 'done' ? 'is-done' : ''}`}
              onClick={(e) => toggleDone(e, entry)}
              style={{ marginRight: '2px', flexShrink: 0 }}
            >
              {entry.status === 'done' && <span style={{ color: '#1c1c1e', fontSize: '12px' }}>✓</span>}
            </div>
            <div className={`prio-dot prio-dot--${entry.priority || 'normal'}`}></div>
            <span style={{ textDecoration: entry.status === 'done' ? 'line-through' : 'none', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{entry.title}</span>
          </div>
          <div className="reminder-card__meta" style={{ marginTop: '8px', display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            {area && <span>{area.label}</span>}
            {entry.googleTaskId && <span className="badge badge--tasks" title="Synced to Google Tasks">✓</span>}
            {dFmt ? (
              <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                <span style={{ fontSize: '12px', color: 'var(--text-dimmed)', opacity: 0.85 }}>{dFmt.date}</span>
                <span className={`badge badge--${urg}`} style={{ fontWeight: 600 }}>{dFmt.daysStr}</span>
              </div>
            ) : (
              <span style={{ color: 'var(--text-ghost)', fontSize: '12px' }}>bez data</span>
            )}
            {entry.subtasks && entry.subtasks.length > 0 && (
              <span style={{ fontSize: '11px', color: 'var(--text-dimmed)', background: 'var(--bg-body)', padding: '2px 6px', borderRadius: '4px' }}>
                ☑ {entry.subtasks.filter((s: any) => s.done).length}/{entry.subtasks.length}
              </span>
            )}
          </div>
        </div>
        <div className="hover-actions" style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: '6px', marginTop: '12px', marginRight: '-4px', marginBottom: '-4px' }}>
          <button className="hover-action-btn" onClick={(e) => handleQuickArchive(e, entry)} title="Archivovat">📥</button>
          <button className="hover-action-btn hover-action-btn--danger" onClick={(e) => handleQuickDelete(e, entry)} title="Smazat">🗑</button>
        </div>
      </div>
    </div>
  );
};

"""

content = content[:kanban_col_start] + cards_code + content[kanban_col_end:]

# Replace the state to include sort mode
state_find = "const [prioFilter, setPrioFilter] = useState(() => localStorage.getItem('deadliny-prio-filter') || 'all');"
state_repl = """const [prioFilter, setPrioFilter] = useState(() => localStorage.getItem('deadliny-prio-filter') || 'all');
  const [sortMode, setSortMode] = useState(() => localStorage.getItem('deadliny-sort') || 'chrono');
  useEffect(() => localStorage.setItem('deadliny-sort', sortMode), [sortMode]);"""
content = content.replace(state_find, state_repl)

# Replace the return block
return_start = content.find('  return (\n    <>')
if return_start == -1:
    return_start = content.find('  return (\n    <>\n')

return_end = content.find('      {isModalOpen && (')

new_render = """  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
        <div className="kanban__filters" style={{ marginBottom: 0 }}>
          <span className={`chip ${prioFilter === 'all' ? 'is-active' : ''}`} onClick={() => setPrioFilter('all')}>Vše</span>
          <span className={`chip ${prioFilter === 'urgent' ? 'is-active' : ''}`} onClick={() => setPrioFilter('urgent')}>
            🔴 Urgent{counts.urgent > 0 && <b> {counts.urgent}</b>}
          </span>
          <span className={`chip ${prioFilter === 'high' ? 'is-active' : ''}`} onClick={() => setPrioFilter('high')}>
            🟡 Důl.{counts.high > 0 && <b> {counts.high}</b>}
          </span>
          <span className={`chip ${prioFilter === 'normal' ? 'is-active' : ''}`} onClick={() => setPrioFilter('normal')}>
            ⚪ Norm.{counts.normal > 0 && <b> {counts.normal}</b>}
          </span>
          
          <div style={{ width: '1px', height: '24px', background: 'var(--border-item)', margin: '0 8px' }}></div>
          
          <span className={`chip ${sortMode === 'chrono' ? 'is-active' : ''}`} onClick={() => setSortMode('chrono')}>🕒 Chronologicky</span>
          <span className={`chip ${sortMode === 'priority' ? 'is-active' : ''}`} onClick={() => setSortMode('priority')}>🔥 Podle priority</span>
        </div>
        <button className="btn btn--sm" onClick={handleAdd}>+ Nový deadline</button>
      </div>

      <div className="reminders-list" style={{ maxWidth: '800px', margin: '0 auto' }}>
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
            
            if (items.length === 0 && gcalForGroup.length === 0) return null;
            
            return (
              <div key={key} style={{ marginBottom: '24px' }}>
                <div className="section-label" style={{ marginBottom: '12px' }}>{DATE_GROUP_LABELS[key]}</div>
                <div style={{ display: 'grid', gap: '8px', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
                  {gcalForGroup.map(e => (
                    <GcalCard key={e.id} entry={e} onAddGcal={onAddGcal} onDismissGcal={onDismissGcal} />
                  ))}
                  {items.map(entry => {
                    const area = areas.find(a => a.key === entry.area);
                    const days = entry.date ? daysUntil(entry.date, todayIso) : null;
                    const urg = days !== null ? urgencyClass(days) : 'gray';
                    const dFmt = entry.date ? formatDate(entry.date, todayIso) : null;
                    return <DeadlineCard key={entry.id} entry={entry} area={area} urg={urg} dFmt={dFmt} onCardClick={handleEdit} toggleDone={toggleDone} handleQuickArchive={handleQuickArchive} handleQuickDelete={handleQuickDelete} />
                  })}
                </div>
              </div>
            );
          })
        ) : (
          ['urgent', 'high', 'normal'].map(prio => {
            const items = filtered.filter(d => (d.priority || 'normal') === prio);
            if (items.length === 0) return null;
            
            const PRIO_LABELS = { urgent: '🔴 Urgentní', high: '🟡 Důležité', normal: '⚪ Normální' };
            return (
              <div key={prio} style={{ marginBottom: '24px' }}>
                <div className="section-label" style={{ marginBottom: '12px' }}>{PRIO_LABELS[prio]}</div>
                <div style={{ display: 'grid', gap: '8px', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
                  {items.map(entry => {
                    const area = areas.find(a => a.key === entry.area);
                    const days = entry.date ? daysUntil(entry.date, todayIso) : null;
                    const urg = days !== null ? urgencyClass(days) : 'gray';
                    const dFmt = entry.date ? formatDate(entry.date, todayIso) : null;
                    return <DeadlineCard key={entry.id} entry={entry} area={area} urg={urg} dFmt={dFmt} onCardClick={handleEdit} toggleDone={toggleDone} handleQuickArchive={handleQuickArchive} handleQuickDelete={handleQuickDelete} />
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {(!filtered.length && !visibleGcal.length) && (
        <div className="empty">
          {prioFilter === 'all' ? 'Žádné deadliny. Klikni na "+ Přidat".' : 'Žádné deadliny s touto prioritou.'}
        </div>
      )}

"""

content = content[:return_start] + new_render + content[return_end:]

with open('/tmp/patched.tsx', 'w') as f:
    f.write(content)

