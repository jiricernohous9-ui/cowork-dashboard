import re

with open('src/renderer/src/components/CommandPalette.tsx', 'r') as f:
    content = f.read()

# Add imports
lucide_imports = "import { CheckSquare, Clock as ClockIcon, LayoutDashboard, Calendar as CalendarIcon } from 'lucide-react';"
content = content.replace("import './CommandPalette.css';", "import './CommandPalette.css';\n" + lucide_imports)

# Replace items
content = content.replace('<span className="cmdk-icon">📥</span>', '<span className="cmdk-icon" style={{ display: "inline-flex", verticalAlign: "middle" }}><CheckSquare size={16} /></span>')
content = content.replace('<span className="cmdk-icon">⏰</span>', '<span className="cmdk-icon" style={{ display: "inline-flex", verticalAlign: "middle" }}><ClockIcon size={16} /></span>')
content = content.replace('<span className="cmdk-icon">📊</span>', '<span className="cmdk-icon" style={{ display: "inline-flex", verticalAlign: "middle" }}><LayoutDashboard size={16} /></span>')
content = content.replace('<span className="cmdk-icon">🗓</span>', '<span className="cmdk-icon" style={{ display: "inline-flex", verticalAlign: "middle" }}><CalendarIcon size={16} /></span>')
content = content.replace('<span className="cmdk-icon">📋</span>', '<span className="cmdk-icon" style={{ display: "inline-flex", verticalAlign: "middle" }}><CheckSquare size={16} /></span>')
# '⏰' for deadlines is already handled if we do it globally, but there are two.
# Wait, replacing ⏰ does all of them.

with open('src/renderer/src/components/CommandPalette.tsx', 'w') as f:
    f.write(content)
