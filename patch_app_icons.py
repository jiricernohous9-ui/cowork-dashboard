with open('src/renderer/src/App.tsx', 'r') as f:
    content = f.read()

# Remove 'search' from navItems
old_nav_items = """  const navItems = [
    { id: 'dashboard',  label: 'Přehled',    icon: '📊' },
    { id: 'calendar',   label: 'Kalendář',   icon: '🗓' },
    { id: 'reminders',  label: 'Připomínky', icon: '📋' },
    { id: 'deadliny',   label: 'Deadliny',   icon: '⏰' },
    { id: 'notes',      label: 'Poznámky',   icon: '📝' },
    { id: 'habits',     label: 'Návyky',     icon: '🏃' },
    { id: 'timetracker',label: 'Výkazy',     icon: '⏱' },
    { id: 'search',     label: 'Hledat',     icon: '🔍' },
  ];"""

new_nav_items = """  const navItems = [
    { id: 'dashboard',  label: 'Přehled',    icon: <LayoutDashboard size={18} /> },
    { id: 'calendar',   label: 'Kalendář',   icon: <CalendarIcon size={18} /> },
    { id: 'reminders',  label: 'Připomínky', icon: <CheckSquare size={18} /> },
    { id: 'deadliny',   label: 'Deadliny',   icon: <ClockIcon size={18} /> },
    { id: 'notes',      label: 'Poznámky',   icon: <FileText size={18} /> },
    { id: 'habits',     label: 'Návyky',     icon: <Activity size={18} /> },
    { id: 'timetracker',label: 'Výkazy',     icon: <Timer size={18} /> },
  ];"""

content = content.replace(old_nav_items, new_nav_items)

# Add imports for icons
lucide_imports = "import { LayoutDashboard, Calendar as CalendarIcon, CheckSquare, Clock as ClockIcon, FileText, Activity, Timer, Archive as ArchiveIcon, Settings as SettingsIcon, Search as SearchIcon } from 'lucide-react';"
if "lucide-react" not in content:
    content = content.replace("import './App.css';", "import './App.css';\n" + lucide_imports)

# Update Archive and Settings icons in the sidebar bottom
old_bottom_archive = """<span className="sidebar__item-icon">🗂</span><span className="sidebar__item-label">Archiv</span>"""
new_bottom_archive = """<span className="sidebar__item-icon"><ArchiveIcon size={18} /></span><span className="sidebar__item-label">Archiv</span>"""
content = content.replace(old_bottom_archive, new_bottom_archive)

old_bottom_settings = """<span className="sidebar__item-icon">⚙</span><span className="sidebar__item-label">Nastavení</span>"""
new_bottom_settings = """<span className="sidebar__item-icon"><SettingsIcon size={18} /></span><span className="sidebar__item-label">Nastavení</span>"""
content = content.replace(old_bottom_settings, new_bottom_settings)

# Update topbar search icon
old_search_icon = """<span>🔍</span> Hledat… (Cmd+F)"""
new_search_icon = """<SearchIcon size={16} /> Hledat… (Cmd+F)"""
content = content.replace(old_search_icon, new_search_icon)

# Remove the 'search' view
old_search_view = """: activeTab === 'search' ? (
                  <Search />
                ) """
content = content.replace(old_search_view, "")

with open('src/renderer/src/App.tsx', 'w') as f:
    f.write(content)
