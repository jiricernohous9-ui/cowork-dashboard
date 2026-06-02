import re

with open('src/renderer/src/views/Notes.tsx', 'r') as f:
    content = f.read()

# 1. Replace `preview` function with `getPreview`
old_preview = """function preview(body: string) {
  return (body || '').replace(/\\n/g, ' ').slice(0, 120);
}"""
new_preview = """function getPreview(html: string) {
  if (!html) return { title: 'Nová poznámka', preview: 'Žádný text' };
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  const text = tmp.textContent || tmp.innerText || '';
  const lines = text.split('\\n').map(l => l.trim()).filter(Boolean);
  const title = lines[0] || 'Nová poznámka';
  const preview = lines.slice(1).join(' ').slice(0, 120);
  return { title, preview };
}"""
content = content.replace(old_preview, new_preview)

# 2. Update filtering to use derived title
old_filter = """  const filtered = !searchQuery 
    ? areaFiltered
    : areaFiltered.filter(n => 
        (n.title || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (n.body || '').toLowerCase().includes(searchQuery.toLowerCase())
      );"""
new_filter = """  const filtered = !searchQuery 
    ? areaFiltered
    : areaFiltered.filter(n => {
        const p = getPreview(n.body);
        return p.title.toLowerCase().includes(searchQuery.toLowerCase()) || (n.body || '').toLowerCase().includes(searchQuery.toLowerCase());
      });"""
content = content.replace(old_filter, new_filter)

# 3. Update sidebar rendering
old_sidebar_render = """                  <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {n.title || 'Nová poznámka'}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '6px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                    {preview(n.body) || 'Žádný text'}
                  </div>"""
new_sidebar_render = """                  <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {getPreview(n.body).title}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '6px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', minHeight: '16px' }}>
                    {getPreview(n.body).preview || 'Žádný text'}
                  </div>"""
content = content.replace(old_sidebar_render, new_sidebar_render)

# 4. Update the applyFormat function to use execCommand
old_apply_format = """  const applyFormat = (syntaxPrefix: string, syntaxSuffix: string) => {
    const textarea = document.getElementById('note-editor-body') as HTMLTextAreaElement;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const text = editorData.body || '';
    const before = text.substring(0, start);
    const selected = text.substring(start, end) || 'text';
    const after = text.substring(end);
    const newText = before + syntaxPrefix + selected + syntaxSuffix + after;
    setEditorData({ ...editorData, body: newText });
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + syntaxPrefix.length, start + syntaxPrefix.length + selected.length);
    }, 0);
  };"""
new_apply_format = """  const applyFormat = (cmd: string, val: string = '') => {
    document.execCommand(cmd, false, val);
    const editor = document.getElementById('note-editor-body');
    if (editor) {
      setEditorData((prev: any) => ({ ...prev, body: editor.innerHTML }));
    }
  };"""
content = content.replace(old_apply_format, new_apply_format)

# 5. Add useRef and update useEffect
if "useRef" not in content:
    content = content.replace("useState, useEffect", "useState, useEffect, useRef")

insert_ref = "  const [isPreviewMode, setIsPreviewMode] = useState(false);\n  const bodyRef = useRef<HTMLDivElement>(null);\n"
content = content.replace("  const [isPreviewMode, setIsPreviewMode] = useState(false);\n", insert_ref)

old_use_effect = """  // Sync editor data when active note changes
  useEffect(() => {
    if (activeNoteId) {
      const found = notesSource.find(n => n.id === activeNoteId);
      if (found) {
        setEditorData(found);
        setIsPreviewMode(false);
      } else {
        setEditorData(null);
        setActiveNoteId(null);
      }
    } else {
      setEditorData(null);
    }
  }, [activeNoteId, notesSource]);"""

new_use_effect = """  // Sync editor data when active note changes
  useEffect(() => {
    if (activeNoteId) {
      const found = notesSource.find(n => n.id === activeNoteId);
      if (found) {
        setEditorData(found);
        if (bodyRef.current && bodyRef.current.innerHTML !== found.body) {
           bodyRef.current.innerHTML = found.body || '';
        }
        setIsPreviewMode(false);
      } else {
        setEditorData(null);
        setActiveNoteId(null);
      }
    } else {
      setEditorData(null);
    }
  }, [activeNoteId, notesSource]);"""
content = content.replace(old_use_effect, new_use_effect)

# 6. Replace toolbar buttons to call applyFormat with execCommand params
old_toolbar = """                  <div style={{ display: 'flex', gap: '4px', padding: '0 16px', marginBottom: '8px', opacity: 0.7 }}>
                    <button onClick={() => applyFormat('**', '**')} title="Tučně" style={{ fontWeight: 'bold', width: '32px', height: '32px', padding: 0, background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '14px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>B</button>
                    <button onClick={() => applyFormat('*', '*')} title="Kurzíva" style={{ fontStyle: 'italic', fontFamily: 'serif', width: '32px', height: '32px', padding: 0, background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '15px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>I</button>
                    <button onClick={() => applyFormat('<u>', '</u>')} title="Podtržené" style={{ textDecoration: 'underline', width: '32px', height: '32px', padding: 0, background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '14px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>U</button>
                    <button onClick={() => applyFormat('- ', '')} title="Odrážka" style={{ width: '32px', height: '32px', padding: 0, background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '16px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>•</button>
                    <button onClick={() => applyFormat('> ', '')} title="Citace" style={{ width: '32px', height: '32px', padding: 0, background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '16px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>“</button>
                  </div>"""

new_toolbar = """                  <div style={{ display: 'flex', gap: '4px', padding: '0 16px', marginBottom: '8px', opacity: 0.7 }}>
                    <button onClick={() => applyFormat('bold')} title="Tučně" style={{ fontWeight: 'bold', width: '32px', height: '32px', padding: 0, background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '14px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>B</button>
                    <button onClick={() => applyFormat('italic')} title="Kurzíva" style={{ fontStyle: 'italic', fontFamily: 'serif', width: '32px', height: '32px', padding: 0, background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '15px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>I</button>
                    <button onClick={() => applyFormat('underline')} title="Podtržené" style={{ textDecoration: 'underline', width: '32px', height: '32px', padding: 0, background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '14px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>U</button>
                    <button onClick={() => applyFormat('insertUnorderedList')} title="Odrážka" style={{ width: '32px', height: '32px', padding: 0, background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '16px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>•</button>
                    <button onClick={() => applyFormat('formatBlock', 'BLOCKQUOTE')} title="Citace" style={{ width: '32px', height: '32px', padding: 0, background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '16px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>“</button>
                  </div>"""
content = content.replace(old_toolbar, new_toolbar)

# 7. Remove title input and replace textarea with contentEditable
old_editor = """                  <input 
                    className="input" 
                    value={editorData.title || ''} 
                    onChange={e => setEditorData({ ...editorData, title: e.target.value })}
                    placeholder="Název poznámky..."
                    style={{ fontSize: '24px', fontWeight: 'bold', padding: '12px 16px', border: 'none', background: 'transparent', borderBottom: '1px solid var(--border-item)', borderRadius: 0, marginBottom: '16px' }}
                  />
                  <textarea 
                    id="note-editor-body"
                    className="input" 
                    value={editorData.body || ''} 
                    onChange={e => setEditorData({ ...editorData, body: e.target.value })}
                    placeholder="Tady začni psát (podporuje Markdown)..."
                    style={{ flex: 1, resize: 'none', padding: '16px', fontSize: '15px', lineHeight: 1.6, border: 'none', background: 'transparent', outline: 'none' }}
                  />"""

new_editor = """                  <div 
                    id="note-editor-body"
                    ref={bodyRef}
                    contentEditable
                    onInput={e => setEditorData({ ...editorData, body: e.currentTarget.innerHTML })}
                    placeholder="Začni psát..."
                    style={{ flex: 1, padding: '16px', fontSize: '15px', lineHeight: 1.6, border: 'none', background: 'transparent', outline: 'none', overflowY: 'auto', color: 'var(--text-primary)' }}
                    dangerouslySetInnerHTML={{ __html: editorData.body || '' }}
                  />"""
content = content.replace(old_editor, new_editor)

with open('src/renderer/src/views/Notes.tsx', 'w') as f:
    f.write(content)

