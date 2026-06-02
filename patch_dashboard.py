import re

with open('src/renderer/src/views/Dashboard.tsx', 'r') as f:
    content = f.read()

lucide_imports = "import { LayoutDashboard, CheckCircle2, List, Play, CheckSquare } from 'lucide-react';"
if "lucide-react" not in content:
    content = content.replace("import { useStore } from '../store';", "import { useStore } from '../store';\n" + lucide_imports)

content = content.replace('<span className="dashboard__card-icon">📊</span>', '<span className="dashboard__card-icon" style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "40px", height: "40px", background: "var(--bg-item)", borderRadius: "12px", color: "var(--text-secondary)" }}><LayoutDashboard size={20} /></span>')
content = content.replace('<span className="dashboard__card-icon">✅</span>', '<span className="dashboard__card-icon" style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "40px", height: "40px", background: "var(--bg-item)", borderRadius: "12px", color: "var(--urgency-green)" }}><CheckCircle2 size={20} /></span>')
content = content.replace('<span className="dashboard__card-icon">📋</span>', '<span className="dashboard__card-icon" style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "40px", height: "40px", background: "var(--bg-item)", borderRadius: "12px", color: "var(--urgency-blue)" }}><List size={20} /></span>')
content = content.replace('▶', '<Play size={12} style={{marginRight: "4px"}} />')
content = content.replace('☑', '<CheckSquare size={10} style={{marginRight: "4px"}} />')

with open('src/renderer/src/views/Dashboard.tsx', 'w') as f:
    f.write(content)

