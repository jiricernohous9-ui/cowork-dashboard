with open('src/renderer/src/views/Notes.tsx', 'r') as f:
    content = f.read()

# Fix the missing closing div at the end
old_end = "        )}\n    </div>\n  );\n}"
new_end = "        )}\n      </div>\n    </div>\n  );\n}"
content = content.replace(old_end, new_end)

with open('src/renderer/src/views/Notes.tsx', 'w') as f:
    f.write(content)

