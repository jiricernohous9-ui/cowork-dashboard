import re

with open('src/renderer/src/App.tsx', 'r') as f:
    content = f.read()

event_listener_code = """
  useEffect(() => {
    const handleOpenNote = () => setActiveTab('notes');
    window.addEventListener('open-note-for-task', handleOpenNote);
    return () => window.removeEventListener('open-note-for-task', handleOpenNote);
  }, []);
"""

if "handleOpenNote" not in content:
    content = content.replace("const [activeTab, setActiveTab] = useState<string>('dashboard');", "const [activeTab, setActiveTab] = useState<string>('dashboard');\n" + event_listener_code)

with open('src/renderer/src/App.tsx', 'w') as f:
    f.write(content)
