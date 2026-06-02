import re

app_css_path = 'src/renderer/css/app.css'
with open(app_css_path, 'r') as f:
    content = f.read()

# Make Dashboard cards prettier
old_dash_card = """.dashboard__card {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 20px;
  display: flex;
  flex-direction: column;
}"""

new_dash_card = """.dashboard__card {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: 16px;
  padding: 24px;
  display: flex;
  flex-direction: column;
  transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
  box-shadow: 0 4px 6px rgba(0,0,0,0.1), inset 0 1px 0 rgba(255,255,255,0.02);
}
.dashboard__card:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 15px rgba(0,0,0,0.2), inset 0 1px 0 rgba(255,255,255,0.05);
  border-color: rgba(255,255,255,0.1);
}"""

content = content.replace(old_dash_card, new_dash_card)

# Update sidebar item to be rounded
old_sidebar_cal = """.sidebar__cal-item {
  display: flex; align-items: center; gap: 8px;
  padding: 6px 12px; border-radius: 6px; margin-bottom: 2px;
  cursor: pointer; border: none; background: transparent;
  width: 100%; text-align: left;
  color: var(--text-dimmed); font-size: 13px; font-family: inherit;
  transition: opacity 0.2s;
}"""
new_sidebar_cal = """.sidebar__cal-item {
  display: flex; align-items: center; gap: 8px;
  padding: 6px 12px; border-radius: 10px; margin-bottom: 2px;
  cursor: pointer; border: none; background: transparent;
  width: 100%; text-align: left;
  color: var(--text-dimmed); font-size: 13px; font-family: inherit;
  transition: all 0.2s;
}
.sidebar__cal-item:hover {
  color: var(--text-secondary);
  background: rgba(255,255,255,0.03);
}"""

content = content.replace(old_sidebar_cal, new_sidebar_cal)

with open(app_css_path, 'w') as f:
    f.write(content)

print("More CSS updated successfully.")
