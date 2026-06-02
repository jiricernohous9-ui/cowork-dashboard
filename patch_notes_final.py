with open('src/renderer/src/views/Notes.tsx', 'r') as f:
    content = f.read()

# 1. Better getPreview
old_preview = """function getPreview(html: string) {
  if (!html) return { title: 'Nová poznámka', preview: 'Žádný text' };
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  const text = tmp.textContent || tmp.innerText || '';
  const lines = text.split('\\n').map(l => l.trim()).filter(Boolean);
  const title = lines[0] || 'Nová poznámka';
  const preview = lines.slice(1).join(' ').slice(0, 120);
  return { title, preview };
}"""
new_preview = """function getPreview(html: string) {
  if (!html) return { title: 'Nová poznámka', preview: 'Žádný text' };
  let text = html.replace(/<br[^>]*>/gi, '\\n');
  text = text.replace(/<\\/(div|p|h1|h2|h3|h4|h5|h6|li)>/gi, '\\n');
  text = text.replace(/<[^>]+>/g, '');
  text = text.replace(/&nbsp;/g, ' ');
  const lines = text.split('\\n').map(l => l.trim()).filter(Boolean);
  const title = lines[0] || 'Nová poznámka';
  const preview = lines.slice(1).join(' ').slice(0, 120);
  return { title, preview };
}"""
content = content.replace(old_preview, new_preview)

# 2. Remove formatting toolbar completely
old_toolbar = """                  <div style={{ display: 'flex', gap: '4px', padding: '0 16px', marginBottom: '8px', opacity: 0.7 }}>
                    <button onClick={() => applyFormat('bold')} title="Tučně" style={{ fontWeight: 'bold', width: '32px', height: '32px', padding: 0, background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '14px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>B</button>
                    <button onClick={() => applyFormat('italic')} title="Kurzíva" style={{ fontStyle: 'italic', fontFamily: 'serif', width: '32px', height: '32px', padding: 0, background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '15px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>I</button>
                    <button onClick={() => applyFormat('underline')} title="Podtržené" style={{ textDecoration: 'underline', width: '32px', height: '32px', padding: 0, background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '14px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>U</button>
                    <button onClick={() => applyFormat('insertUnorderedList')} title="Odrážka" style={{ width: '32px', height: '32px', padding: 0, background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '16px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>•</button>
                    <button onClick={() => applyFormat('formatBlock', 'BLOCKQUOTE')} title="Citace" style={{ width: '32px', height: '32px', padding: 0, background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '16px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>“</button>
                  </div>"""
content = content.replace(old_toolbar, "")

# 3. Update topbar: remove Edit/Náhled, add Bullet list
old_topbar = """              <div style={{ display: 'flex', gap: '2px', background: 'var(--bg-card)', padding: '2px', borderRadius: '8px', border: '1px solid var(--border)' }}>
                <button 
                  onClick={() => setIsPreviewMode(false)}
                  style={{ background: !isPreviewMode ? 'var(--bg-item)' : 'transparent', color: !isPreviewMode ? 'var(--text-primary)' : 'var(--text-ghost)', border: 'none', padding: '4px 12px', borderRadius: '6px', fontSize: '13px', cursor: 'pointer', transition: 'all 0.2s' }}
                >
                  ✏️ Edit
                </button>
                <button 
                  onClick={() => setIsPreviewMode(true)}
                  style={{ background: isPreviewMode ? 'var(--bg-item)' : 'transparent', color: isPreviewMode ? 'var(--text-primary)' : 'var(--text-ghost)', border: 'none', padding: '4px 12px', borderRadius: '6px', fontSize: '13px', cursor: 'pointer', transition: 'all 0.2s' }}
                >
                  👁 Náhled
                </button>
              </div>"""
# the div wrapper containing edit/nahled:
content = content.replace(old_topbar, "")

# Update the right icons block
old_right_icons = """              <div style={{ display: 'flex', gap: '4px' }}>
                <button onClick={handleSave} disabled={isSaving} title="Uložit (Cmd+S)" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px', opacity: isSaving ? 0.5 : 1 }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>💾</button>
                <button onClick={handleArchive} title="Archivovat" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>📥</button>
                <button onClick={handleDelete} title="Smazat" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px', color: 'var(--urgency-red)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>🗑</button>
              </div>"""

new_right_icons = """              <div style={{ display: 'flex', gap: '4px' }}>
                <button onClick={() => applyFormat('insertUnorderedList')} title="Odrážka" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px 12px', fontSize: '16px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>• Odrážka</button>
                <div style={{ width: '1px', background: 'var(--border-item)', margin: '4px' }}></div>
                <button onClick={handleSave} disabled={isSaving} title="Uložit (Cmd+S)" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px', opacity: isSaving ? 0.5 : 1 }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>💾</button>
                <button onClick={handleArchive} title="Archivovat" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>📥</button>
                <button onClick={handleDelete} title="Smazat" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px', color: 'var(--urgency-red)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>🗑</button>
              </div>"""
content = content.replace(old_right_icons, new_right_icons)

# 4. Auto-open first note and H1 styling
old_use_effect_notes = """  // Sync editor data when active note changes
  useEffect(() => {
    if (activeNoteId) {"""

new_use_effect_notes = """  // Auto-select first note if none selected
  useEffect(() => {
    if (!activeNoteId && filtered.length > 0) {
      setActiveNoteId(filtered[0].id);
    }
  }, [filtered, activeNoteId]);

  // Sync editor data when active note changes
  useEffect(() => {
    if (activeNoteId) {"""
content = content.replace(old_use_effect_notes, new_use_effect_notes)

# 5. H1 CSS class for the editor so the title looks distinct
old_editor = """                  <div 
                    id="note-editor-body"
                    ref={bodyRef}
                    contentEditable
                    onInput={e => setEditorData({ ...editorData, body: e.currentTarget.innerHTML })}
                    placeholder="Začni psát..."
                    style={{ flex: 1, padding: '16px', fontSize: '15px', lineHeight: 1.6, border: 'none', background: 'transparent', outline: 'none', overflowY: 'auto', color: 'var(--text-primary)' }}
                  />"""

new_editor = """                  <div 
                    id="note-editor-body"
                    ref={bodyRef}
                    contentEditable
                    onInput={e => setEditorData({ ...editorData, body: e.currentTarget.innerHTML })}
                    placeholder="Začni psát..."
                    className="rich-editor"
                    style={{ flex: 1, padding: '16px', fontSize: '15px', lineHeight: 1.6, border: 'none', background: 'transparent', outline: 'none', overflowY: 'auto', color: 'var(--text-primary)' }}
                  />"""
content = content.replace(old_editor, new_editor)

with open('src/renderer/src/views/Notes.tsx', 'w') as f:
    f.write(content)

