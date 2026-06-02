with open('src/renderer/src/views/Notes.tsx', 'r') as f:
    content = f.read()

# 1. Update activeNoteId sync to prevent overwriting active editor
old_sync = """  // Sync editor data when active note changes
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

new_sync = """  // Sync editor data when active note changes
  useEffect(() => {
    if (activeNoteId) {
      setEditorData((prev: any) => {
        if (prev && prev.id === activeNoteId) return prev; // Do not overwrite active note on refresh
        const found = notesSource.find((n: any) => n.id === activeNoteId);
        if (found) {
          if (bodyRef.current && bodyRef.current.innerHTML !== found.body) {
             bodyRef.current.innerHTML = found.body || '';
          }
          return found;
        } else {
          setActiveNoteId(null);
          return null;
        }
      });
    } else {
      setEditorData(null);
    }
  }, [activeNoteId, notesSource]);

  // Auto-save logic
  useEffect(() => {
    if (!editorData || !editorData.id) return;
    const sourceData = notesSource.find((n: any) => n.id === editorData.id);
    if (!sourceData) return;
    
    // Only save if content actually changed
    if (sourceData.title === editorData.title && sourceData.body === editorData.body && sourceData.area === editorData.area) {
      return;
    }

    const timer = setTimeout(async () => {
      setIsSaving(true);
      try {
        if (storeEnabled && window.api?.store) {
          await window.api.store.updateNote(editorData.id, editorData);
        } else {
          await window.api.notes.update(editorData.id, editorData);
        }
        await refreshAll();
      } catch (e) {
        console.error("Autosave failed", e);
      } finally {
        setIsSaving(false);
      }
    }, 1000);

    return () => clearTimeout(timer);
  }, [editorData, notesSource, storeEnabled, refreshAll]);"""
content = content.replace(old_sync, new_sync)

# 2. Remove the Save button from topbar
old_save_btn = """<button onClick={handleSave} disabled={isSaving} title="Uložit (Cmd+S)" style={{ background: 'transparent', border: 'none', borderRadius: '6px', cursor: 'pointer', padding: '6px', fontSize: '18px', opacity: isSaving ? 0.5 : 1 }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-item)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>💾</button>"""
content = content.replace(old_save_btn, "")

with open('src/renderer/src/views/Notes.tsx', 'w') as f:
    f.write(content)

