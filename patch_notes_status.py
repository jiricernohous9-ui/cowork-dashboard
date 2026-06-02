with open('src/main/services/notes.js', 'r') as f:
    content = f.read()

old_next_meta = """    const nextMeta = {
      ...meta,
      updated: nowIso(),
      area: patch.area !== undefined ? patch.area : meta.area,
      title: patch.title !== undefined ? patch.title : meta.title,
      tags: extractTags(nextBody),
    };"""

new_next_meta = """    const nextMeta = {
      ...meta,
      updated: nowIso(),
      area: patch.area !== undefined ? patch.area : meta.area,
      title: patch.title !== undefined ? patch.title : meta.title,
      status: patch.status !== undefined ? patch.status : meta.status,
      tags: extractTags(nextBody),
    };"""

content = content.replace(old_next_meta, new_next_meta)

with open('src/main/services/notes.js', 'w') as f:
    f.write(content)

