with open('src/renderer/src/views/Notes.tsx', 'r') as f:
    content = f.read()

# Fix 1: Sidebar preview to include the first line of the body
old_sidebar_preview = """                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '6px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', minHeight: '16px' }}>
                    {p.preview || 'Žádný text'}
                  </div>"""

new_sidebar_preview = """                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '6px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', minHeight: '16px' }}>
                    {(p.title !== 'Nová poznámka' ? p.title + ' ' : '') + (p.preview || '') || 'Žádný text'}
                  </div>"""
content = content.replace(old_sidebar_preview, new_sidebar_preview)

# Fix 2: Remove placeholder from title input so nothing is shown
old_input = """                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      document.getElementById('note-editor-body')?.focus();
                    }
                  }}
                  placeholder="Název poznámky\""""
                  
new_input = """                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      document.getElementById('note-editor-body')?.focus();
                    }
                  }}
                  placeholder=\"\""""
content = content.replace(old_input, new_input)

# Fix 3: Also remove the body placeholder for maximum cleanliness
old_body_input = """                  placeholder="Začni psát..."
                  className="rich-editor\""""
new_body_input = """                  placeholder=""
                  className="rich-editor\""""
content = content.replace(old_body_input, new_body_input)

with open('src/renderer/src/views/Notes.tsx', 'w') as f:
    f.write(content)

