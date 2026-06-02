import re
import os

app_css_path = 'src/renderer/css/app.css'
with open(app_css_path, 'r') as f:
    content = f.read()

# 1. Update CSS Variables
old_vars = """:root {
  --bg-primary:      #1c1c1e;
  --bg-sidebar:      #262626;
  --bg-card:         #2c2c2e;
  --bg-item:         #3a3a3c;
  --bg-item-hover:   #48484a;
  --bg-hover:        #48484a;
  --bg-elevated:     #232325;
  --border:          rgba(255,255,255,0.07);
  --border-item:     rgba(255,255,255,0.05);
  --text-primary:    #f5f5f7;
  --text-secondary:  #8e8e93;
  --text-muted:      #86868b;
  --text-dimmed:     #6d6d72;
  --text-ghost:      #505053;
  --accent:          #ffd60a;
  --accent-bg:       rgba(255,214,10,0.18);
  --urgency-red:     #ff453a;
  --urgency-red-bg:  rgba(255,69,58,0.13);
  --urgency-yellow:  #ffd60a;
  --urgency-yellow-bg: rgba(255,214,10,0.11);
  --urgency-green:   #30d158;
  --urgency-green-bg: rgba(48,209,88,0.10);
  --urgency-gray:    #3a3a3c;
  --cal-blue:        #0a84ff;
  --cal-blue-bg:     rgba(10,132,255,0.04);
  font-family: -apple-system, 'SF Pro Text', sans-serif;
  font-size: 14px;
  color: var(--text-primary);
}"""

new_vars = """:root {
  /* Sleek, cooler dark grays */
  --bg-primary:      #121214;
  --bg-sidebar:      #18181b;
  --bg-card:         #1f1f22;
  --bg-item:         #27272a;
  --bg-item-hover:   #3f3f46;
  --bg-hover:        #3f3f46;
  --bg-elevated:     #27272a;
  
  --border:          rgba(255,255,255,0.06);
  --border-item:     rgba(255,255,255,0.04);
  --border-highlight: rgba(255,255,255,0.09);
  
  --text-primary:    #fafafa;
  --text-secondary:  #a1a1aa;
  --text-muted:      #71717a;
  --text-dimmed:     #52525b;
  --text-ghost:      #3f3f46;
  
  /* Modern pastel accents */
  --accent:          #fde047;
  --accent-bg:       rgba(253, 224, 71, 0.15);
  --urgency-red:     #f87171;
  --urgency-red-bg:  rgba(248, 113, 113, 0.15);
  --urgency-yellow:  #facc15;
  --urgency-yellow-bg: rgba(250, 204, 21, 0.12);
  --urgency-green:   #4ade80;
  --urgency-green-bg: rgba(74, 222, 128, 0.12);
  --urgency-gray:    #3f3f46;
  --cal-blue:        #60a5fa;
  --cal-blue-bg:     rgba(96, 165, 250, 0.1);
  
  font-family: 'Inter', -apple-system, sans-serif;
  font-size: 14px;
  color: var(--text-primary);
  line-height: 1.5;
}"""

content = content.replace(old_vars, new_vars)

# Enhance input elements
old_input = """.input, .select, .textarea {
  background: var(--bg-item); border: 1px solid var(--border);
  color: var(--text-primary); font-family: inherit; font-size: 14px;
  padding: 8px 12px; border-radius: 6px; width: 100%; box-sizing: border-box;
  outline: none; transition: border-color 0.2s;
}"""

new_input = """.input, .select, .textarea {
  background: rgba(255,255,255,0.03); border: 1px solid var(--border);
  color: var(--text-primary); font-family: inherit; font-size: 14px;
  padding: 10px 14px; border-radius: 12px; width: 100%; box-sizing: border-box;
  outline: none; transition: all 0.25s ease;
  box-shadow: inset 0 2px 4px rgba(0,0,0,0.1);
}
.input:focus, .select:focus, .textarea:focus {
  border-color: rgba(255,255,255,0.2);
  background: rgba(255,255,255,0.06);
}"""
content = content.replace(old_input, new_input)

# Modals
old_modal = """.modal {
  background: var(--bg-card); border-radius: 12px;
  width: 480px; max-width: 90%; padding: 24px;
  box-shadow: 0 20px 40px rgba(0,0,0,0.4);
  border: 1px solid var(--border);
  display: flex; flex-direction: column; gap: 16px;
}"""

new_modal = """.modal {
  background: rgba(31, 31, 34, 0.7); 
  backdrop-filter: blur(24px);
  -webkit-backdrop-filter: blur(24px);
  border-radius: 20px;
  width: 480px; max-width: 90%; padding: 28px;
  box-shadow: 0 24px 48px rgba(0,0,0,0.5), inset 0 1px 1px rgba(255,255,255,0.1);
  border: 1px solid var(--border);
  display: flex; flex-direction: column; gap: 20px;
}"""
content = content.replace(old_modal, new_modal)

# Buttons
old_btn = """.btn {
  background: var(--bg-item); color: var(--text-primary);
  border: 1px solid var(--border); border-radius: 6px;
  padding: 8px 16px; font-size: 13px; font-weight: 500;
  cursor: pointer; transition: background 0.2s, color 0.2s;
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
}"""
new_btn = """.btn {
  background: rgba(255,255,255,0.05); color: var(--text-primary);
  border: 1px solid var(--border); border-radius: 10px;
  padding: 10px 18px; font-size: 13px; font-weight: 500;
  cursor: pointer; transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  box-shadow: 0 2px 5px rgba(0,0,0,0.2), inset 0 1px 0 rgba(255,255,255,0.05);
}
.btn:hover {
  background: rgba(255,255,255,0.1);
  transform: translateY(-1px);
  box-shadow: 0 4px 8px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.1);
}
.btn:active {
  transform: translateY(1px);
}"""
content = content.replace(old_btn, new_btn)

old_sidebar_item = """.sidebar__item {
  display: flex; align-items: center; gap: 10px;
  padding: 8px 12px; border-radius: 8px; margin-bottom: 1px;
  cursor: pointer; border: none; background: transparent;
  width: 100%; text-align: left;
  color: var(--text-secondary); font-size: 14px; font-family: inherit;
  white-space: nowrap;
}"""
new_sidebar_item = """.sidebar__item {
  display: flex; align-items: center; gap: 10px;
  padding: 9px 12px; border-radius: 10px; margin-bottom: 2px;
  cursor: pointer; border: none; background: transparent;
  width: 100%; text-align: left;
  color: var(--text-secondary); font-size: 14px; font-family: inherit;
  white-space: nowrap;
  font-weight: 500;
  transition: all 0.2s ease;
}
.sidebar__item:hover {
  color: var(--text-primary);
  background: rgba(255,255,255,0.03);
}"""
content = content.replace(old_sidebar_item, new_sidebar_item)

with open(app_css_path, 'w') as f:
    f.write(content)

# 2. Update Kanban CSS for modern cards
kanban_css_path = 'src/renderer/css/kanban.css'
with open(kanban_css_path, 'r') as f:
    content_k = f.read()

old_card = """.reminder-card {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 12px 14px;
  margin-bottom: 8px;
  cursor: grab;
  position: relative;
  display: flex;
  flex-direction: column;
  transition: transform 0.2s, box-shadow 0.2s, border-color 0.2s;
}"""
new_card = """.reminder-card {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 14px 16px;
  margin-bottom: 10px;
  cursor: grab;
  position: relative;
  display: flex;
  flex-direction: column;
  transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
  box-shadow: 0 4px 6px rgba(0,0,0,0.1), inset 0 1px 0 rgba(255,255,255,0.03);
}
.reminder-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 15px rgba(0,0,0,0.2), inset 0 1px 0 rgba(255,255,255,0.05);
  border-color: rgba(255,255,255,0.15);
}"""
content_k = content_k.replace(old_card, new_card)

with open(kanban_css_path, 'w') as f:
    f.write(content_k)

# 3. Update cmdk css
cmdk_css_path = 'src/renderer/src/components/CommandPalette.css'
with open(cmdk_css_path, 'r') as f:
    content_c = f.read()

old_cmdk = """  background: #2c2c2e;"""
new_cmdk = """  background: rgba(31, 31, 34, 0.75);
  backdrop-filter: blur(24px);
  -webkit-backdrop-filter: blur(24px);
  box-shadow: 0 30px 60px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.1);"""

content_c = content_c.replace(old_cmdk, new_cmdk)
with open(cmdk_css_path, 'w') as f:
    f.write(content_c)

print("CSS updated successfully.")
