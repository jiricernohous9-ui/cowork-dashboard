import re

with open('src/renderer/src/views/Notes.tsx', 'r') as f:
    content = f.read()

editor_props_code = """
    editorProps: {
      handleDrop: function(view, event, slice, moved) {
        if (!moved && event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0]) {
          const file = event.dataTransfer.files[0];
          if (file.type.startsWith('image/')) {
            const reader = new FileReader();
            reader.onload = async (e) => {
              try {
                const base64 = e.target.result.split(',')[1];
                let url;
                if (window.api?.notes?.saveImage) {
                   url = await window.api.notes.saveImage({ filename: file.name, data: base64 });
                }
                if (url) {
                   // Ensure url points to the correct local path for markdown preview if needed,
                   // but usually the main process returns a relative path like 'assets/xxx.png'
                   // For the renderer to display it, we might need a custom protocol like 'asset://' or absolute path.
                   // Wait, the existing markdown viewer just uses standard img tags. Let's insert the absolute path for now.
                   // Actually, if it's 'assets/xxx.png', we might need to prepend the vault path.
                   // Let's just insert what saveImage returns.
                   const { schema } = view.state;
                   const coordinates = view.posAtCoords({ left: event.clientX, top: event.clientY });
                   const node = schema.nodes.image.create({ src: url });
                   const transaction = view.state.tr.insert(coordinates.pos, node);
                   view.dispatch(transaction);
                }
              } catch (err) {
                console.error("Image upload failed", err);
              }
            };
            reader.readAsDataURL(file);
            return true; // handled
          }
        }
        return false;
      },
      handlePaste: function(view, event, slice) {
        if (event.clipboardData && event.clipboardData.files && event.clipboardData.files[0]) {
          const file = event.clipboardData.files[0];
          if (file.type.startsWith('image/')) {
            const reader = new FileReader();
            reader.onload = async (e) => {
              try {
                const base64 = e.target.result.split(',')[1];
                let url;
                if (window.api?.notes?.saveImage) {
                   url = await window.api.notes.saveImage({ filename: file.name || 'pasted-image.png', data: base64 });
                }
                if (url) {
                   const { schema } = view.state;
                   const node = schema.nodes.image.create({ src: url });
                   const transaction = view.state.tr.replaceSelectionWith(node);
                   view.dispatch(transaction);
                }
              } catch (err) {
                console.error("Image paste failed", err);
              }
            };
            reader.readAsDataURL(file);
            return true; // handled
          }
        }
        return false;
      }
    },
"""

# Find the useEditor configuration and insert editorProps
if "editorProps:" not in content:
    content = content.replace("content: '',\n    onUpdate: ({ editor }) => {", "content: '',\n" + editor_props_code + "    onUpdate: ({ editor }) => {")

with open('src/renderer/src/views/Notes.tsx', 'w') as f:
    f.write(content)
