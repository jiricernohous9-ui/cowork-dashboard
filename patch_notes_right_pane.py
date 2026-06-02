with open('src/renderer/src/views/Notes.tsx', 'r') as f:
    content = f.read()

import re

# 1. Fix Sidebar rendering to use live data
old_sidebar_map = """            filtered.map(n => {
              const isActive = n.id === activeNoteId;
              const area = areas.find(a => a.key === n.area);
              return (
                <div 
                  key={n.id}"""

new_sidebar_map = """            filtered.map(n => {
              const isActive = n.id === activeNoteId;
              const noteData = isActive && editorData ? editorData : n;
              const p = getPreview(noteData.body);
              const liveTitle = noteData.title && noteData.title !== 'Nová poznámka' ? noteData.title : p.title;
              const area = areas.find(a => a.key === n.area);
              return (
                <div 
                  key={n.id}"""
content = content.replace(old_sidebar_map, new_sidebar_map)

old_sidebar_content = """                  <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {getPreview(n.body).title}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '6px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', minHeight: '16px' }}>
                    {getPreview(n.body).preview || 'Žádný text'}
                  </div>"""
new_sidebar_content = """                  <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {liveTitle}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '6px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', minHeight: '16px' }}>
                    {p.preview || 'Žádný text'}
                  </div>"""
content = content.replace(old_sidebar_content, new_sidebar_content)

# 2. Rewrite Right Pane
# We will use regex to find everything from `<div style={{ flex: 1, display: 'flex', flexDirection: 'column'` to the end of the return statement
right_pane_start = content.find("      {/* RIGHT PANE: Editor */}")
if right_pane_start != -1:
    right_pane_end = content.find("    </div>\n  );\n}")
    
    new_right_pane = """      {/* RIGHT PANE: Editor */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: 'var(--bg-primary)' }}>
        {!editorData ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-ghost)' }}>
            Vyberte poznámku vlevo nebo vytvořte novou
          </div>
        ) : (
          <>
            {/* Topbar */}
            <div style={{ padding: '12px 24px', borderBottom: '1px solid var(--border-item)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-primary)' }}>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                <select 
                  className="input" 
                  value={editorData.area || ''} 
                  onChange={e => setEditorData({ ...editorData, area: e.target.value })}
                  style={{ width: '140px', padding: '4px 8px', fontSize: '13px' }}
                >
                  <option value="">Bez oblasti</option>
                  {areas.map(a => <option key={a.key} value={a.key}>{a.label}</option>)}
                </select>
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-dimmed)', position: 'absolute', left: '50%', transform: 'translateX(-50%)' }}>
                {fmtDate(editorData.date)}
              </div>
              <div style={{ display: 'flex', gap: '4px' }}>
                <button onMouseDown={e => { e.preventDefault(); applyFormat('insertUnorderedList'); }} title="Odrážka" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>•</button>
                <div style={{ width: '1px', background: 'var(--border-item)', margin: '4px' }}></div>
                <button onClick={handleSave} disabled={isSaving} title="Uložit (Cmd+S)" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px', opacity: isSaving ? 0.5 : 1 }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>💾</button>
                <button onClick={handleArchive} title="Archivovat" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>📥</button>
                <button onClick={handleDelete} title="Smazat" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px', color: 'var(--urgency-red)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>🗑</button>
              </div>
            </div>
            
            {/* Editor Area */}
            <div style={{ flex: 1, padding: '32px 48px', overflowY: 'auto' }} onKeyDown={e => { if (e.metaKey && e.key === 's') { e.preventDefault(); handleSave(); } }}>
              <div style={{ maxWidth: '800px', margin: '0 auto', display: 'flex', flexDirection: 'column', height: '100%' }}>
                <input 
                  id="note-editor-title"
                  value={editorData.title === 'Nová poznámka' ? '' : (editorData.title || '')}
                  onChange={e => setEditorData({ ...editorData, title: e.target.value })}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      document.getElementById('note-editor-body')?.focus();
                    }
                  }}
                  placeholder="Název poznámky"
                  style={{ 
                    fontSize: '28px', fontWeight: 700, color: 'var(--text-primary)', 
                    border: 'none', background: 'transparent', outline: 'none', 
                    width: '100%', marginBottom: '8px'
                  }}
                />
                <div 
                  id="note-editor-body"
                  ref={bodyRef}
                  contentEditable
                  onInput={e => setEditorData({ ...editorData, body: e.currentTarget.innerHTML })}
                  placeholder="Začni psát..."
                  className="rich-editor"
                  style={{ flex: 1, fontSize: '15px', lineHeight: 1.6, border: 'none', background: 'transparent', outline: 'none', overflowY: 'visible', color: 'var(--text-primary)' }}
                />
              </div>
            </div>
          </>
        )}
"""
    content = content[:right_pane_start] + new_right_pane + content[right_pane_end:]

# 3. Update handleAdd
old_handle_add = """  const handleAdd = async () => {
    const newNote = { title: 'Nová poznámka', body: '<h1><br></h1>', area: selectedAreas[0] || '' };
    const created = await window.api.invoke('add-note', newNote);
    if (created && created.id) {
      refreshAll();
      setActiveNoteId(created.id);
      setTimeout(() => {
        const editor = document.getElementById('note-editor-body');
        if (editor) {
          editor.focus();
          const sel = window.getSelection();
          if (sel && editor.firstChild) {
            const range = document.createRange();
            range.setStart(editor.firstChild, 0);
            range.collapse(true);
            sel.removeAllRanges();
            sel.addRange(range);
          }
        }
      }, 50);
    }
  };"""

new_handle_add = """  const handleAdd = async () => {
    const newNote = { title: 'Nová poznámka', body: '', area: selectedAreas[0] || '' };
    const created = await window.api.invoke('add-note', newNote);
    if (created && created.id) {
      refreshAll();
      setActiveNoteId(created.id);
      setTimeout(() => {
        const titleInput = document.getElementById('note-editor-title');
        if (titleInput) {
          titleInput.focus();
        }
      }, 50);
    }
  };"""
content = content.replace(old_handle_add, new_handle_add)

with open('src/renderer/src/views/Notes.tsx', 'w') as f:
    f.write(content)

