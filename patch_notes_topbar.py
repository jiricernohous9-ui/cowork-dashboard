with open('src/renderer/src/views/Notes.tsx', 'r') as f:
    content = f.read()

old_icons = """              <div style={{ display: 'flex', gap: '4px' }}>
                <button className="btn btn--ghost btn--sm" onClick={handleSave} disabled={isSaving} title="Uložit (Cmd+S)" style={{ padding: '4px 8px', fontSize: '16px' }}>💾</button>
                <button className="btn btn--ghost btn--sm" onClick={handleArchive} title="Archivovat" style={{ padding: '4px 8px', fontSize: '16px' }}>📥</button>
                <button className="btn btn--ghost btn--sm" onClick={handleDelete} title="Smazat" style={{ padding: '4px 8px', fontSize: '16px', color: 'var(--urgency-red)' }}>🗑</button>
              </div>"""

new_icons = """              <div style={{ display: 'flex', gap: '4px' }}>
                <button onClick={handleSave} disabled={isSaving} title="Uložit (Cmd+S)" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px', opacity: isSaving ? 0.5 : 1 }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>💾</button>
                <button onClick={handleArchive} title="Archivovat" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>📥</button>
                <button onClick={handleDelete} title="Smazat" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px', color: 'var(--urgency-red)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>🗑</button>
              </div>"""

content = content.replace(old_icons, new_icons)

with open('src/renderer/src/views/Notes.tsx', 'w') as f:
    f.write(content)

