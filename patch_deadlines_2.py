import re

with open('src/renderer/src/views/Deadlines.tsx', 'r') as f:
    content = f.read()

# Replace filters
filter_find = """        <div className="kanban__filters" style={{ marginBottom: 0 }}>
          <span className={`chip ${prioFilter === 'all' ? 'is-active' : ''}`} onClick={() => setPrioFilter('all')}>Vše</span>
          <span className={`chip ${prioFilter === 'urgent' ? 'is-active' : ''}`} onClick={() => setPrioFilter('urgent')}>
            🔴 Urgent{counts.urgent > 0 && <b> {counts.urgent}</b>}
          </span>
          <span className={`chip ${prioFilter === 'high' ? 'is-active' : ''}`} onClick={() => setPrioFilter('high')}>
            🟡 Důl.{counts.high > 0 && <b> {counts.high}</b>}
          </span>
          <span className={`chip ${prioFilter === 'normal' ? 'is-active' : ''}`} onClick={() => setPrioFilter('normal')}>
            ⚪ Norm.{counts.normal > 0 && <b> {counts.normal}</b>}
          </span>
          
          <div style={{ width: '1px', height: '24px', background: 'var(--border-item)', margin: '0 8px' }}></div>
          
          <span className={`chip ${sortMode === 'chrono' ? 'is-active' : ''}`} onClick={() => setSortMode('chrono')}>🕒 Chronologicky</span>
          <span className={`chip ${sortMode === 'priority' ? 'is-active' : ''}`} onClick={() => setSortMode('priority')}>🔥 Podle priority</span>
        </div>"""

filter_repl = """        <div className="kanban__filters" style={{ marginBottom: 0 }}>
          <span className={`chip ${prioFilter === 'all' ? 'is-active' : ''}`} onClick={() => setPrioFilter('all')} title="Vše">Vše</span>
          <span className={`chip ${prioFilter === 'urgent' ? 'is-active' : ''}`} onClick={() => setPrioFilter('urgent')} title="Urgentní">
            🔴{counts.urgent > 0 && <b> {counts.urgent}</b>}
          </span>
          <span className={`chip ${prioFilter === 'high' ? 'is-active' : ''}`} onClick={() => setPrioFilter('high')} title="Důležité">
            🟡{counts.high > 0 && <b> {counts.high}</b>}
          </span>
          <span className={`chip ${prioFilter === 'normal' ? 'is-active' : ''}`} onClick={() => setPrioFilter('normal')} title="Normální">
            ⚪{counts.normal > 0 && <b> {counts.normal}</b>}
          </span>
          
          <div style={{ width: '1px', height: '24px', background: 'var(--border-item)', margin: '0 8px' }}></div>
          
          <span className={`chip ${sortMode === 'chrono' ? 'is-active' : ''}`} onClick={() => setSortMode('chrono')} title="Chronologicky">🕒</span>
          <span className={`chip ${sortMode === 'priority' ? 'is-active' : ''}`} onClick={() => setSortMode('priority')} title="Podle priority">🔥</span>
        </div>"""

content = content.replace(filter_find, filter_repl)

# Replace grids
grid_find = "gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))'"
grid_repl = "gridTemplateColumns: '1fr'"
content = content.replace(grid_find, grid_repl)

with open('src/renderer/src/views/Deadlines.tsx', 'w') as f:
    f.write(content)

