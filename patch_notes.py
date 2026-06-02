with open('src/renderer/src/views/Notes.tsx', 'r') as f:
    content = f.read()

# 1. Narrow sidebar
content = content.replace("width: '280px'", "width: '180px', flexShrink: 0")

# 2. Top bar buttons aesthetic
old_buttons = """              <div style={{ display: 'flex', gap: '8px' }}>
                <button className="btn btn--ghost btn--sm" onClick={handleArchive} title="Archivovat">📥</button>
                <button className="btn btn--ghost btn--sm" onClick={handleDelete} title="Smazat" style={{ color: 'var(--urgency-red)' }}>🗑</button>
                <button className="btn btn--sm" onClick={handleSave} disabled={isSaving}>
                  {isSaving ? 'Ukládání...' : 'Uložit (Cmd+S)'}
                </button>
              </div>"""

new_buttons = """              <div style={{ display: 'flex', gap: '4px' }}>
                <button className="btn btn--ghost btn--sm" onClick={handleSave} disabled={isSaving} title="Uložit (Cmd+S)" style={{ padding: '4px 8px', fontSize: '16px' }}>💾</button>
                <button className="btn btn--ghost btn--sm" onClick={handleArchive} title="Archivovat" style={{ padding: '4px 8px', fontSize: '16px' }}>📥</button>
                <button className="btn btn--ghost btn--sm" onClick={handleDelete} title="Smazat" style={{ padding: '4px 8px', fontSize: '16px', color: 'var(--urgency-red)' }}>🗑</button>
              </div>"""
content = content.replace(old_buttons, new_buttons)

# 3. Add formatting toolbar
# First, insert the applyFormat function inside Notes component
insert_pos = content.find("const handleAdd = async () => {")
apply_format_func = """
  const applyFormat = (syntaxPrefix: string, syntaxSuffix: string) => {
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
  };

"""
content = content[:insert_pos] + apply_format_func + content[insert_pos:]

# Then insert the toolbar above the title input
old_input = """                  <input 
                    className="input" 
                    value={editorData.title || ''} """

new_toolbar_and_input = """                  <div style={{ display: 'flex', gap: '8px', padding: '0 16px', marginBottom: '8px', opacity: 0.6 }}>
                    <button className="btn btn--ghost btn--sm" onClick={() => applyFormat('**', '**')} title="Tučně" style={{ fontWeight: 'bold', width: '28px', height: '28px', padding: 0 }}>B</button>
                    <button className="btn btn--ghost btn--sm" onClick={() => applyFormat('*', '*')} title="Kurzíva" style={{ fontStyle: 'italic', fontFamily: 'serif', width: '28px', height: '28px', padding: 0 }}>I</button>
                    <button className="btn btn--ghost btn--sm" onClick={() => applyFormat('<u>', '</u>')} title="Podtržené" style={{ textDecoration: 'underline', width: '28px', height: '28px', padding: 0 }}>U</button>
                    <button className="btn btn--ghost btn--sm" onClick={() => applyFormat('- ', '')} title="Odrážka" style={{ width: '28px', height: '28px', padding: 0 }}>•</button>
                    <button className="btn btn--ghost btn--sm" onClick={() => applyFormat('> ', '')} title="Citace" style={{ width: '28px', height: '28px', padding: 0 }}>“</button>
                  </div>
                  <input 
                    className="input" 
                    value={editorData.title || ''} """
content = content.replace(old_input, new_toolbar_and_input)

# Add id to textarea
content = content.replace("<textarea \n                    className=\"input\"", "<textarea \n                    id=\"note-editor-body\"\n                    className=\"input\"")

# Add missing allowHtml to ReactMarkdown (so <u> works)
content = content.replace("<ReactMarkdown remarkPlugins={[remarkGfm]}>", "import rehypeRaw from 'rehype-raw';\n... \n<ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeRaw]}>")
# Actually, the file uses top level imports. Let's fix that.
if "import rehypeRaw from" not in content:
    content = content.replace("import remarkGfm from 'remark-gfm';", "import remarkGfm from 'remark-gfm';\nimport rehypeRaw from 'rehype-raw';")
    content = content.replace("<ReactMarkdown remarkPlugins={[remarkGfm]}>", "<ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeRaw]}>")


with open('src/renderer/src/views/Notes.tsx', 'w') as f:
    f.write(content)

