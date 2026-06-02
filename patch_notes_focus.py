with open('src/renderer/src/views/Notes.tsx', 'r') as f:
    content = f.read()

old_handle_add = """  const handleAdd = async () => {
    const newNote = { title: 'Nová poznámka', body: '', area: selectedAreas[0] || '' };
    const created = await window.api.invoke('add-note', newNote);
    if (created && created.id) {
      refreshAll();
      setActiveNoteId(created.id);
      setTimeout(() => {
        const titleInput = document.getElementById('note-editor-title');
        if (titleInput) {
          titleInput.focus();
        }
      }, 50);
    }
  };"""

new_handle_add = """  const handleAdd = async () => {
    const newNote = { title: 'Nová poznámka', body: '', area: selectedAreas[0] || '' };
    const created = await window.api.invoke('add-note', newNote);
    if (created && created.id) {
      setEditorData(created);
      setActiveNoteId(created.id);
      refreshAll();
      setTimeout(() => {
        const titleInput = document.getElementById('note-editor-title') as HTMLInputElement;
        if (titleInput) {
          titleInput.focus();
          titleInput.setSelectionRange(titleInput.value.length, titleInput.value.length);
        }
      }, 50);
    }
  };"""

content = content.replace(old_handle_add, new_handle_add)

with open('src/renderer/src/views/Notes.tsx', 'w') as f:
    f.write(content)

