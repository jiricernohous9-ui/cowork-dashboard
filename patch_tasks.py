import os

def patch_file(filepath):
    with open(filepath, 'r') as f:
        content = f.read()

    # Add imports
    lucide_imports = "import { Inbox, RefreshCw, CheckCircle2, RotateCcw, Archive as ArchiveIcon, Trash2, FileText, CheckSquare } from 'lucide-react';"
    if "lucide-react" not in content:
        content = content.replace("import { useStore } from '../store';", "import { useStore } from '../store';\n" + lucide_imports)

    # Replace column emojis
    content = content.replace('label="📥 To Do"', 'label={<div style={{display:"flex", alignItems:"center", gap:"6px"}}><Inbox size={16}/> To Do</div>}')
    content = content.replace('label="🔄 Doing"', 'label={<div style={{display:"flex", alignItems:"center", gap:"6px"}}><RefreshCw size={16}/> Doing</div>}')
    content = content.replace('label="✅ Done"', 'label={<div style={{display:"flex", alignItems:"center", gap:"6px"}}><CheckCircle2 size={16}/> Done</div>}')

    # Add handleOpenNote
    open_note_fn = """
  const handleOpenNote = (e: React.MouseEvent, r: any) => {
    e.stopPropagation();
    window.dispatchEvent(new CustomEvent('open-note-for-task', { detail: { title: r.title, area: r.area } }));
  };
"""
    if "handleOpenNote" not in content:
        content = content.replace("const handleQuickArchive =", open_note_fn + "\n  const handleQuickArchive =")

    # Replace hover buttons
    old_buttons = """<button className="hover-action-btn hover-action-btn--success" onClick={(e) => toggleDone(e, r)} title={isDone ? 'Vrátit zpět' : 'Dokončit'}>{isDone ? '↺' : '✅'}</button>
                  <button className="hover-action-btn" onClick={(e) => handleQuickArchive(e, r)} title="Archivovat">📥</button>
                  <button className="hover-action-btn hover-action-btn--danger" onClick={(e) => handleQuickDelete(e, r)} title="Smazat">🗑</button>"""

    new_buttons = """<button className="hover-action-btn hover-action-btn--success" onClick={(e) => toggleDone(e, r)} title={isDone ? 'Vrátit zpět' : 'Dokončit'}>{isDone ? <RotateCcw size={14}/> : <CheckCircle2 size={14}/>}</button>
                  <button className="hover-action-btn" onClick={(e) => handleOpenNote(e, r)} title="Otevřít poznámku"><FileText size={14}/></button>
                  <button className="hover-action-btn" onClick={(e) => handleQuickArchive(e, r)} title="Archivovat"><ArchiveIcon size={14}/></button>
                  <button className="hover-action-btn hover-action-btn--danger" onClick={(e) => handleQuickDelete(e, r)} title="Smazat"><Trash2 size={14}/></button>"""
    
    content = content.replace(old_buttons, new_buttons)

    # Subtasks icon
    content = content.replace('☑', '<CheckSquare size={10} style={{marginRight: "4px"}}/>')

    with open(filepath, 'w') as f:
        f.write(content)

patch_file('src/renderer/src/views/Reminders.tsx')
patch_file('src/renderer/src/views/Deadlines.tsx')

EOF
