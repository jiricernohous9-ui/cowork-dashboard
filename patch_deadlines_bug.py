with open('src/renderer/src/views/Deadlines.tsx', 'r') as f:
    content = f.read()

find_str = "  const effectiveDeadliny = storeDeadlines ?? deadliny;"
repl_str = "  const effectiveDeadliny = (storeDeadlines ?? deadliny).filter(d => d.status !== 'archived');"

content = content.replace(find_str, repl_str)

find_str2 = "    if (d.status === 'archived') continue;"
repl_str2 = "    // status archived is already filtered out globally"

content = content.replace(find_str2, repl_str2)

with open('src/renderer/src/views/Deadlines.tsx', 'w') as f:
    f.write(content)
