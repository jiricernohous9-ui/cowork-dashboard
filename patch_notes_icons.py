import re

with open('src/renderer/src/views/Notes.tsx', 'r') as f:
    content = f.read()

# Add Lucide imports
if "import { Pin, Archive, Trash2, List } from 'lucide-react';" not in content:
    content = content.replace("import React, { useState, useEffect, useRef } from 'react';", "import React, { useState, useEffect, useRef } from 'react';\nimport { Pin, Archive, Trash2, List } from 'lucide-react';")

old_buttons = """              <div style={{ display: 'flex', gap: '4px' }}>
                <button onMouseDown={e => { e.preventDefault(); applyFormat('insertUnorderedList'); }} title="Odrážka" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>•</button>
                <div style={{ width: '1px', background: 'var(--border-item)', margin: '4px' }}></div>
                
                <button onClick={handleTogglePin} title={editorData.pinned ? "Odepnout" : "Připnout"} style={{ background: editorData.pinned ? 'var(--bg-item)' : 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = editorData.pinned ? 'var(--bg-item)' : 'transparent'}>📌</button>
                <button onClick={handleArchive} title="Archivovat" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>📥</button>
                <button onClick={handleDelete} title="Smazat" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px', color: 'var(--urgency-red)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>🗑</button>
              </div>"""

new_buttons = """              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <div style={{ display: 'flex', background: 'var(--bg-item)', border: '1px solid var(--border-item)', borderRadius: '8px', overflow: 'hidden' }}>
                  <button onMouseDown={e => { e.preventDefault(); applyFormat('insertUnorderedList'); }} title="Odrážka" style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '6px 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-primary)', borderRight: '1px solid var(--border-item)' }} onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,0,0,0.05)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}><List size={16} /></button>
                  <button onClick={handleTogglePin} title={editorData.pinned ? "Odepnout" : "Připnout"} style={{ background: editorData.pinned ? 'rgba(0,0,0,0.1)' : 'transparent', border: 'none', cursor: 'pointer', padding: '6px 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: editorData.pinned ? 'var(--text-primary)' : 'var(--text-secondary)' }} onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,0,0,0.05)'} onMouseLeave={e => e.currentTarget.style.background = editorData.pinned ? 'rgba(0,0,0,0.1)' : 'transparent'}><Pin size={16} fill={editorData.pinned ? 'currentColor' : 'none'} /></button>
                  <button onClick={handleArchive} title="Archivovat" style={{ background: 'transparent', border: 'none', borderLeft: '1px solid var(--border-item)', cursor: 'pointer', padding: '6px 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)' }} onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,0,0,0.05)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}><Archive size={16} /></button>
                  <button onClick={handleDelete} title="Smazat" style={{ background: 'transparent', border: 'none', borderLeft: '1px solid var(--border-item)', cursor: 'pointer', padding: '6px 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--urgency-red)' }} onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,59,48,0.1)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}><Trash2 size={16} /></button>
                </div>
              </div>"""

content = content.replace(old_buttons, new_buttons)

# Also update the Pin icon in the sidebar from emoji to SVG Pin
content = content.replace("{n.pinned && <span style={{ marginRight: '4px' }}>📌</span>}", "{n.pinned && <span style={{ marginRight: '6px', color: 'var(--text-dimmed)', display: 'inline-flex', verticalAlign: 'text-bottom' }}><Pin size={14} fill=\"currentColor\" /></span>}")

with open('src/renderer/src/views/Notes.tsx', 'w') as f:
    f.write(content)

