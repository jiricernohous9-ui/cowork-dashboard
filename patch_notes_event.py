with open('src/renderer/src/views/Notes.tsx', 'r') as f:
    content = f.read()

event_listener_code = """
  // Global event listener for opening a note from a task
  useEffect(() => {
    const handleOpenNoteForTask = async (e: any) => {
      const { title, area } = e.detail;
      // Find existing note
      const existing = notesSource.find((n: any) => n.title === title);
      if (existing) {
        setActiveNoteId(existing.id);
      } else {
        // Create new note
        try {
          let created;
          if (storeEnabled && window.api?.store) {
            created = await window.api.store.createNote({ title, area: area || null, body: `# ${title}\\n\\n` });
          } else {
            created = await window.api.notes.add({ title, area: area || null, body: `# ${title}\\n\\n` });
          }
          await refreshAll();
          setActiveNoteId(created.id);
        } catch (err: any) {
          showToast(err.message, 'error');
        }
      }
    };
    window.addEventListener('open-note-for-task', handleOpenNoteForTask);
    return () => window.removeEventListener('open-note-for-task', handleOpenNoteForTask);
  }, [notesSource, storeEnabled, refreshAll]);
"""

# Insert right before // Sync editor data when active note changes
if "const handleOpenNoteForTask" not in content:
    content = content.replace("// Sync editor data when active note changes", event_listener_code + "\n  // Sync editor data when active note changes")

with open('src/renderer/src/views/Notes.tsx', 'w') as f:
    f.write(content)
