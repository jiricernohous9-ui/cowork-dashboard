import re

with open('src/renderer/src/views/Notes.tsx', 'r') as f:
    content = f.read()

# Add logic to handle pinning
# Let's insert handlePin after handleArchive
old_handle_archive = """  const handleArchive = async () => {
    if (!editorData || !editorData.id) return;
    try {
      const updated = { ...editorData, status: 'archived' };
      if (storeEnabled && window.api?.store) {
        await window.api.store.updateNote(editorData.id, updated);
      } else {
        await window.api.notes.update(editorData.id, updated);
      }
      setActiveNoteId(null);
      refreshAll();
      showToast('Archivováno', 'success');
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };"""

new_handle_archive = """  const handleArchive = async () => {
    if (!editorData || !editorData.id) return;
    try {
      const updated = { ...editorData, status: 'archived' };
      if (storeEnabled && window.api?.store) {
        await window.api.store.updateNote(editorData.id, updated);
      } else {
        await window.api.notes.update(editorData.id, updated);
      }
      setActiveNoteId(null);
      refreshAll();
      showToast('Archivováno', 'success');
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleTogglePin = async () => {
    if (!editorData || !editorData.id) return;
    try {
      const updated = { ...editorData, pinned: !editorData.pinned };
      if (storeEnabled && window.api?.store) {
        await window.api.store.updateNote(editorData.id, updated);
      } else {
        await window.api.notes.update(editorData.id, updated);
      }
      setEditorData(updated);
      refreshAll();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };"""

content = content.replace(old_handle_archive, new_handle_archive)


# Add pin button in the topbar
old_topbar_buttons = """                <button onClick={handleArchive} title="Archivovat" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>📥</button>
                <button onClick={handleDelete} title="Smazat" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px', color: 'var(--urgency-red)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>🗑</button>"""

new_topbar_buttons = """                <button onClick={handleTogglePin} title={editorData.pinned ? "Odepnout" : "Připnout"} style={{ background: editorData.pinned ? 'var(--bg-item)' : 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = editorData.pinned ? 'var(--bg-item)' : 'transparent'}>📌</button>
                <button onClick={handleArchive} title="Archivovat" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>📥</button>
                <button onClick={handleDelete} title="Smazat" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px', color: 'var(--urgency-red)' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>🗑</button>"""

content = content.replace(old_topbar_buttons, new_topbar_buttons)

# Write back before doing the complex rendering change
with open('src/renderer/src/views/Notes.tsx', 'w') as f:
    f.write(content)

