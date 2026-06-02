with open('src/renderer/src/views/Notes.tsx', 'r') as f:
    content = f.read()

# Make the toolbar buttons even cleaner by removing btn class and adding simple styles
old_toolbar_start = """                  <div style={{ display: 'flex', gap: '8px', padding: '0 16px', marginBottom: '8px', opacity: 0.6 }}>"""
new_toolbar_start = """                  <div style={{ display: 'flex', gap: '4px', padding: '0 16px', marginBottom: '8px', opacity: 0.7 }}>"""
content = content.replace(old_toolbar_start, new_toolbar_start)

# Replace the buttons
content = content.replace(
    """<button className="btn btn--ghost btn--sm" onClick={() => applyFormat('**', '**')} title="Tučně" style={{ fontWeight: 'bold', width: '28px', height: '28px', padding: 0 }}>B</button>""",
    """<button onClick={() => applyFormat('**', '**')} title="Tučně" style={{ fontWeight: 'bold', width: '32px', height: '32px', padding: 0, background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '14px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>B</button>"""
)

content = content.replace(
    """<button className="btn btn--ghost btn--sm" onClick={() => applyFormat('*', '*')} title="Kurzíva" style={{ fontStyle: 'italic', fontFamily: 'serif', width: '28px', height: '28px', padding: 0 }}>I</button>""",
    """<button onClick={() => applyFormat('*', '*')} title="Kurzíva" style={{ fontStyle: 'italic', fontFamily: 'serif', width: '32px', height: '32px', padding: 0, background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '15px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>I</button>"""
)

content = content.replace(
    """<button className="btn btn--ghost btn--sm" onClick={() => applyFormat('<u>', '</u>')} title="Podtržené" style={{ textDecoration: 'underline', width: '28px', height: '28px', padding: 0 }}>U</button>""",
    """<button onClick={() => applyFormat('<u>', '</u>')} title="Podtržené" style={{ textDecoration: 'underline', width: '32px', height: '32px', padding: 0, background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '14px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>U</button>"""
)

content = content.replace(
    """<button className="btn btn--ghost btn--sm" onClick={() => applyFormat('- ', '')} title="Odrážka" style={{ width: '28px', height: '28px', padding: 0 }}>•</button>""",
    """<button onClick={() => applyFormat('- ', '')} title="Odrážka" style={{ width: '32px', height: '32px', padding: 0, background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '16px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>•</button>"""
)

content = content.replace(
    """<button className="btn btn--ghost btn--sm" onClick={() => applyFormat('> ', '')} title="Citace" style={{ width: '28px', height: '28px', padding: 0 }}>“</button>""",
    """<button onClick={() => applyFormat('> ', '')} title="Citace" style={{ width: '32px', height: '32px', padding: 0, background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '16px', color: 'var(--text-primary)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>“</button>"""
)

with open('src/renderer/src/views/Notes.tsx', 'w') as f:
    f.write(content)

