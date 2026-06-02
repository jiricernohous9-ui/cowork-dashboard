with open('src/renderer/src/views/Notes.tsx', 'r') as f:
    content = f.read()

# 1. Update the sidebar header
old_sidebar_header = """        <div style={{ padding: '16px', borderBottom: '1px solid var(--border-item)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0, fontSize: '18px' }}>Poznámky</h2>
            <button className="btn btn--sm" onClick={handleAdd}>📝 Nová</button>
          </div>
          <input 
            type="text" 
            className="input" 
            placeholder="Hledat v poznámkách..." 
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            style={{ width: '100%' }}
          />
        </div>"""

new_sidebar_header = """        <div style={{ padding: '16px', borderBottom: '1px solid var(--border-item)', display: 'flex', gap: '8px', alignItems: 'center' }}>
          <input 
            type="text" 
            className="input" 
            placeholder="Hledat..." 
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            style={{ flex: 1, padding: '6px 12px', fontSize: '13px', borderRadius: '6px' }}
          />
          <button 
            onClick={handleAdd} 
            title="Nová poznámka"
            style={{ 
              width: '32px', height: '32px', padding: 0, 
              display: 'flex', alignItems: 'center', justifyContent: 'center', 
              fontSize: '20px', fontWeight: 300, 
              color: 'var(--text-secondary)', background: 'transparent', 
              border: '1px solid var(--border-item)', borderRadius: '6px', cursor: 'pointer' 
            }}
            onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'}
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
          >
            +
          </button>
        </div>"""
content = content.replace(old_sidebar_header, new_sidebar_header)

# 2. Update list items to be rounded and modern (like Apple Notes / macOS)
old_list_item = """                  style={{
                    padding: '12px 16px',
                    borderBottom: '1px solid var(--border-item)',
                    cursor: 'pointer',
                    background: isActive ? 'var(--bg-item)' : 'transparent',
                    borderLeft: isActive ? '3px solid var(--cal-blue)' : '3px solid transparent'
                  }}"""

new_list_item = """                  style={{
                    padding: '12px 14px',
                    margin: '6px 8px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    background: isActive ? 'var(--bg-item)' : 'transparent',
                    border: 'none',
                    boxShadow: isActive ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
                  }}"""
content = content.replace(old_list_item, new_list_item)

with open('src/renderer/src/views/Notes.tsx', 'w') as f:
    f.write(content)

