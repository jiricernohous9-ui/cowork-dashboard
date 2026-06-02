with open('src/renderer/src/views/Notes.tsx', 'r') as f:
    content = f.read()

old_sidebar = """          {filtered.length === 0 ? (
            <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-ghost)', fontSize: '13px' }}>
              Žádné poznámky
            </div>
          ) : (
            filtered.map(n => {
              const isActive = n.id === activeNoteId;
              const noteData = isActive && editorData ? editorData : n;
              const p = getPreview(noteData.body);
              const liveTitle = noteData.title && noteData.title !== 'Nová poznámka' ? noteData.title : p.title;
              const area = areas.find(a => a.key === n.area);
              return (
                <div 
                  key={n.id}
                  onClick={() => setActiveNoteId(n.id)}
                  style={{
                    padding: '12px 14px',
                    margin: '6px 8px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    background: isActive ? 'var(--bg-item)' : 'transparent',
                    border: 'none',
                    boxShadow: isActive ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
                  }}
                >
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {liveTitle}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '6px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', minHeight: '16px' }}>
                    {(p.title !== 'Nová poznámka' ? p.title + ' ' : '') + (p.preview || '') || 'Žádný text'}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-dimmed)' }}>
                    <span>{fmtDate(n.date)}</span>
                    {area && <span style={{ color: area.color }}>{area.label}</span>}
                  </div>
                </div>
              );
            })
          )}"""

new_sidebar = """          {(() => {
            if (filtered.length === 0) {
              return (
                <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-ghost)', fontSize: '13px' }}>
                  Žádné poznámky
                </div>
              );
            }

            const now = new Date();
            const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
            const yesterday = today - 86400000;
            const previous7Days = today - 7 * 86400000;

            const groupedNotes = { pinned: [], today: [], yesterday: [], previous7Days: [], older: [] };

            const sortedFiltered = [...filtered].sort((a, b) => {
              const aTime = new Date(a.updated || a.created || a.date).getTime();
              const bTime = new Date(b.updated || b.created || b.date).getTime();
              return bTime - aTime;
            });

            sortedFiltered.forEach(n => {
              if (n.pinned) {
                groupedNotes.pinned.push(n);
              } else {
                const time = new Date(n.updated || n.created || n.date).getTime();
                if (time >= today) groupedNotes.today.push(n);
                else if (time >= yesterday) groupedNotes.yesterday.push(n);
                else if (time >= previous7Days) groupedNotes.previous7Days.push(n);
                else groupedNotes.older.push(n);
              }
            });

            const renderNoteItem = (n: any) => {
              const isActive = n.id === activeNoteId;
              const noteData = isActive && editorData ? editorData : n;
              const p = getPreview(noteData.body);
              const liveTitle = noteData.title && noteData.title !== 'Nová poznámka' ? noteData.title : p.title;
              const area = areas.find(a => a.key === n.area);
              return (
                <div 
                  key={n.id}
                  onClick={() => setActiveNoteId(n.id)}
                  style={{
                    padding: '12px 14px',
                    margin: '2px 8px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    background: isActive ? 'var(--bg-item)' : 'transparent',
                    border: 'none',
                    boxShadow: isActive ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
                  }}
                >
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {n.pinned && <span style={{ marginRight: '4px' }}>📌</span>}
                    {liveTitle}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '6px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', minHeight: '16px' }}>
                    {(p.title !== 'Nová poznámka' ? p.title + ' ' : '') + (p.preview || '') || 'Žádný text'}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-dimmed)' }}>
                    <span>{fmtDate(n.updated || n.created || n.date)}</span>
                    {area && <span style={{ color: area.color }}>{area.label}</span>}
                  </div>
                </div>
              );
            };

            const renderGroup = (title: string, items: any[]) => {
              if (items.length === 0) return null;
              return (
                <div key={title} style={{ marginBottom: '16px' }}>
                  <div style={{ padding: '8px 16px 4px', fontSize: '11px', fontWeight: 600, color: 'var(--text-ghost)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    {title}
                  </div>
                  {items.map(n => renderNoteItem(n))}
                </div>
              );
            };

            return (
              <>
                {renderGroup('Připnuté', groupedNotes.pinned)}
                {renderGroup('Dnes', groupedNotes.today)}
                {renderGroup('Včera', groupedNotes.yesterday)}
                {renderGroup('Předchozích 7 dní', groupedNotes.previous7Days)}
                {renderGroup('Starší', groupedNotes.older)}
              </>
            );
          })()}"""

content = content.replace(old_sidebar, new_sidebar)

with open('src/renderer/src/views/Notes.tsx', 'w') as f:
    f.write(content)

