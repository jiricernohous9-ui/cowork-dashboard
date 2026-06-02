with open('src/renderer/src/App.tsx', 'r') as f:
    content = f.read()

# I will insert <GlobalDialogs /> inside the root div of App.tsx
old_root_start = """  return (
    <div className={`app-container ${isCollapsed ? 'sidebar-collapsed' : ''}`}>"""

new_root_start = """  return (
    <div className={`app-container ${isCollapsed ? 'sidebar-collapsed' : ''}`}>
      <GlobalDialogs />"""
content = content.replace(old_root_start, new_root_start)

with open('src/renderer/src/App.tsx', 'w') as f:
    f.write(content)

