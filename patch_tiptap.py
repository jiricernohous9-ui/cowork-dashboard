import re

with open('src/renderer/src/views/Notes.tsx', 'r') as f:
    content = f.read()

# 1. Imports
tiptap_imports = """import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import { Bold, Italic, Strikethrough, CheckSquare as CheckSquareIcon } from 'lucide-react';
"""

if "import { useEditor" not in content:
    content = content.replace("import { Pin, Archive, Trash2, List } from 'lucide-react';", "import { Pin, Archive, Trash2, List } from 'lucide-react';\n" + tiptap_imports)


# 2. Add useEditor
editor_code = """
  const editor = useEditor({
    extensions: [
      StarterKit,
      TaskList,
      TaskItem.configure({ nested: true }),
      Image,
      Placeholder.configure({ placeholder: 'Začni psát obsah poznámky...' })
    ],
    content: '',
    onUpdate: ({ editor }) => {
      setEditorData((prev: any) => ({ ...prev, body: editor.getHTML() }));
    }
  });
"""

if "const editor = useEditor(" not in content:
    content = content.replace("const bodyRef = useRef<HTMLDivElement>(null);", "const bodyRef = useRef<HTMLDivElement>(null);\n" + editor_code)


# 3. Replace useEffect
old_use_effect = """          if (bodyRef.current && bodyRef.current.innerHTML !== found.body) {
             bodyRef.current.innerHTML = found.body || '';
          }"""

new_use_effect = """          if (editor && editor.getHTML() !== found.body) {
             editor.commands.setContent(found.body || '');
          }"""

content = content.replace(old_use_effect, new_use_effect)

# Update dependencies array of that useEffect
content = content.replace("}, [activeNoteId, notesSource]);", "}, [activeNoteId, notesSource, editor]);")

# 4. Replace Toolbar buttons
old_toolbar_buttons = """                  <button onMouseDown={e => { e.preventDefault(); applyFormat('insertUnorderedList'); }} title="Odrážka" style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '6px 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-primary)', borderRight: '1px solid var(--border-item)' }} onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,0,0,0.05)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}><List size={16} /></button>"""

new_toolbar_buttons = """                  <button onMouseDown={e => { e.preventDefault(); editor?.chain().focus().toggleBold().run(); }} title="Tučně" style={{ background: editor?.isActive('bold') ? 'rgba(0,0,0,0.1)' : 'transparent', border: 'none', cursor: 'pointer', padding: '6px 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: editor?.isActive('bold') ? 'var(--text-primary)' : 'var(--text-secondary)', borderRight: '1px solid var(--border-item)' }} onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,0,0,0.05)'} onMouseLeave={e => e.currentTarget.style.background = editor?.isActive('bold') ? 'rgba(0,0,0,0.1)' : 'transparent'}><Bold size={16} /></button>
                  <button onMouseDown={e => { e.preventDefault(); editor?.chain().focus().toggleItalic().run(); }} title="Kurzíva" style={{ background: editor?.isActive('italic') ? 'rgba(0,0,0,0.1)' : 'transparent', border: 'none', cursor: 'pointer', padding: '6px 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: editor?.isActive('italic') ? 'var(--text-primary)' : 'var(--text-secondary)', borderRight: '1px solid var(--border-item)' }} onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,0,0,0.05)'} onMouseLeave={e => e.currentTarget.style.background = editor?.isActive('italic') ? 'rgba(0,0,0,0.1)' : 'transparent'}><Italic size={16} /></button>
                  <button onMouseDown={e => { e.preventDefault(); editor?.chain().focus().toggleBulletList().run(); }} title="Odrážka" style={{ background: editor?.isActive('bulletList') ? 'rgba(0,0,0,0.1)' : 'transparent', border: 'none', cursor: 'pointer', padding: '6px 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: editor?.isActive('bulletList') ? 'var(--text-primary)' : 'var(--text-secondary)', borderRight: '1px solid var(--border-item)' }} onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,0,0,0.05)'} onMouseLeave={e => e.currentTarget.style.background = editor?.isActive('bulletList') ? 'rgba(0,0,0,0.1)' : 'transparent'}><List size={16} /></button>
                  <button onMouseDown={e => { e.preventDefault(); editor?.chain().focus().toggleTaskList().run(); }} title="Úkoly" style={{ background: editor?.isActive('taskList') ? 'rgba(0,0,0,0.1)' : 'transparent', border: 'none', cursor: 'pointer', padding: '6px 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: editor?.isActive('taskList') ? 'var(--text-primary)' : 'var(--text-secondary)', borderRight: '1px solid var(--border-item)' }} onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,0,0,0.05)'} onMouseLeave={e => e.currentTarget.style.background = editor?.isActive('taskList') ? 'rgba(0,0,0,0.1)' : 'transparent'}><CheckSquareIcon size={16} /></button>"""

content = content.replace(old_toolbar_buttons, new_toolbar_buttons)


# 5. Replace Editor component
old_editor = """                <div 
                  id="note-editor-body"
                  ref={bodyRef}
                  contentEditable
                  onInput={e => setEditorData({ ...editorData, body: e.currentTarget.innerHTML })}
                  placeholder=""
                  className="rich-editor"
                  style={{ flex: 1, fontSize: '15px', lineHeight: 1.6, border: 'none', background: 'transparent', outline: 'none', overflowY: 'visible', color: 'var(--text-primary)' }}
                />"""

new_editor = """                <EditorContent 
                  editor={editor} 
                  id="note-editor-body"
                  className="rich-editor tiptap-editor"
                  style={{ flex: 1, fontSize: '15px', lineHeight: 1.6, overflowY: 'visible', color: 'var(--text-primary)', outline: 'none' }}
                />"""

content = content.replace(old_editor, new_editor)

with open('src/renderer/src/views/Notes.tsx', 'w') as f:
    f.write(content)
