import re

def patch_archive():
    with open('src/renderer/src/views/Archive.tsx', 'r') as f:
        content = f.read()

    lucide_imports = "import { CheckCircle2, FileText, RotateCcw } from 'lucide-react';"
    if "lucide-react" not in content:
        content = content.replace("import { useStore } from '../store';", "import { useStore } from '../store';\n" + lucide_imports)

    content = content.replace('✅', '<CheckCircle2 size={16} />')
    content = content.replace('📝', '<FileText size={16} />')
    content = content.replace('↺', '<RotateCcw size={16} />')

    with open('src/renderer/src/views/Archive.tsx', 'w') as f:
        f.write(content)

def patch_habits():
    with open('src/renderer/src/views/Habits.tsx', 'r') as f:
        content = f.read()

    lucide_imports = "import { Trash2 } from 'lucide-react';"
    if "lucide-react" not in content:
        content = content.replace("import { useStore } from '../store';", "import { useStore } from '../store';\n" + lucide_imports)

    content = content.replace('🗑', '<Trash2 size={14} />')
    content = content.replace('✖', '✕')

    with open('src/renderer/src/views/Habits.tsx', 'w') as f:
        f.write(content)

def patch_settings():
    with open('src/renderer/src/views/Settings.tsx', 'r') as f:
        content = f.read()
    
    # Remove emoji from Settings
    content = content.replace('⚙', '')
    
    with open('src/renderer/src/views/Settings.tsx', 'w') as f:
        f.write(content)

patch_archive()
patch_habits()
patch_settings()
