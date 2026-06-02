with open('src/main/services/notes.js', 'r') as f:
    content = f.read()

content = content.replace("updated: nowIso(),", "updated: nowIso(),\\n      pinned: patch.pinned !== undefined ? patch.pinned : meta.pinned,")
content = content.replace("tags,", "tags,\\n      pinned: false,")

with open('src/main/services/notes.js', 'w') as f:
    f.write(content)


with open('src/main/markdown/markdown-store.js', 'r') as f:
    content = f.read()

old_getAllNotes = """      notes.push({
        id:      fm.id      ?? null,
        title:   fm.title   ?? '',
        area:    fm.area    ?? null,
        status:  fm.status  ?? 'active',
        tags:    fm.tags    ?? [],
        created: fm.created ?? null,
        updated: fm.updated ?? null,"""

new_getAllNotes = """      notes.push({
        id:      fm.id      ?? null,
        title:   fm.title   ?? '',
        area:    fm.area    ?? null,
        status:  fm.status  ?? 'active',
        tags:    fm.tags    ?? [],
        created: fm.created ?? null,
        updated: fm.updated ?? null,
        pinned:  fm.pinned  ?? false,"""

content = content.replace(old_getAllNotes, new_getAllNotes)

old_updateNote = """      const meta = {
        id,
        area:    nextArea,
        title:   nextTitle,
        status:  nextStatus,
        tags:    this._extractNoteTags(nextBody),
        created: fm.created ?? new Date().toISOString(),
        updated: new Date().toISOString(),
      };"""

new_updateNote = """      const meta = {
        id,
        area:    nextArea,
        title:   nextTitle,
        status:  nextStatus,
        tags:    this._extractNoteTags(nextBody),
        created: fm.created ?? new Date().toISOString(),
        updated: new Date().toISOString(),
        pinned:  changes.pinned !== undefined ? changes.pinned : (fm.pinned ?? false),
      };"""

content = content.replace(old_updateNote, new_updateNote)

old_buildNoteFile = """      `id: ${meta.id}`,
      `area: ${JSON.stringify(meta.area ?? null)}`,
      `title: ${JSON.stringify(meta.title ?? '')}`,
      `status: ${meta.status}`,
      `created: ${meta.created}`,
      `updated: ${meta.updated}`,
      '---'"""

new_buildNoteFile = """      `id: ${meta.id}`,
      `area: ${JSON.stringify(meta.area ?? null)}`,
      `title: ${JSON.stringify(meta.title ?? '')}`,
      `status: ${meta.status}`,
      `created: ${meta.created}`,
      `updated: ${meta.updated}`,
      `pinned: ${meta.pinned ? 'true' : 'false'}`,
      '---'"""

content = content.replace(old_buildNoteFile, new_buildNoteFile)

with open('src/main/markdown/markdown-store.js', 'w') as f:
    f.write(content)
