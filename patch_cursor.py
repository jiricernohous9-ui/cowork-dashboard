with open('src/renderer/src/views/Notes.tsx', 'r') as f:
    content = f.read()

old_str = "dangerouslySetInnerHTML={{ __html: editorData.body || '' }}"
new_str = ""
content = content.replace(old_str, new_str)

with open('src/renderer/src/views/Notes.tsx', 'w') as f:
    f.write(content)

