import { navigate } from '../router.js';
import { state, subscribe } from '../state.js';

const TABS = [
  { key: 'dashboard', label: 'Dashboard', icon: '📊' },
  { key: 'daily',     label: 'Denní',     icon: '🗓' },
  { key: 'search',    label: 'Hledat',    icon: '🔍' },
  { key: 'reminders', label: 'Reminders', icon: '📋' },
  { key: 'deadliny',  label: 'Deadliny',  icon: '📅' },
  { key: 'notes',     label: 'Poznámky',  icon: '📝' },
  { key: 'settings',  label: 'Nastavení', icon: '⚙' },
];

function formatDateCs(iso) {
  const d = new Date(iso + 'T00:00:00');
  const days = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];
  const months = ['ledna', 'února', 'března', 'dubna', 'května', 'června',
    'července', 'srpna', 'září', 'října', 'listopadu', 'prosince'];
  return `${days[d.getDay()]} ${d.getDate()}. ${months[d.getMonth()]} ${d.getFullYear()}`;
}

function areaCount(areaKey) {
  if (state.storeEnabled) {
    return state.storeTasks.filter(t => t.area === areaKey && t.status !== 'done').length;
  }
  const { reminders, deadliny } = state;
  return reminders.filter(r => r.area === areaKey && r.status !== 'done').length
       + deadliny.filter(d => d.area === areaKey).length;
}

export function renderSidebar() {
  const sidebar = document.getElementById('sidebar');

  const render = () => {
    sidebar.innerHTML = '';

    const title = document.createElement('div');
    title.className = 'sidebar__title';
    title.textContent = 'Cowork OS';
    sidebar.appendChild(title);

    for (const tab of TABS) {
      const btn = document.createElement('button');
      btn.className = 'sidebar__item' + (state.currentView === tab.key ? ' is-active' : '');
      btn.innerHTML = `<span>${tab.icon}</span><span>${tab.label}</span>`;
      btn.addEventListener('click', () => navigate(tab.key));
      sidebar.appendChild(btn);
    }

    const areas = state.config?.areas || [];
    if (areas.length) {
      const label = document.createElement('div');
      label.className = 'sidebar__section-label';
      label.textContent = 'OBLASTI';
      sidebar.appendChild(label);

      for (const area of areas) {
        const item = document.createElement('div');
        item.className = 'sidebar__area-item';
        const count = areaCount(area.key);
        item.innerHTML = `
          <span style="color:var(--text-secondary);font-size:13px">${area.label}</span>
          <span class="sidebar__area-count">${count || ''}</span>
        `;
        sidebar.appendChild(item);
      }
    }

    if (state.calendarConnected !== null) {
      const calEl = document.createElement('div');
      calEl.style.cssText = 'display:flex;align-items:center;gap:6px;padding:8px 12px 0;font-size:11px;color:var(--text-muted)';
      const dot = document.createElement('span');
      dot.style.cssText = `width:6px;height:6px;border-radius:50%;display:inline-block;flex-shrink:0;background:${state.calendarConnected ? 'var(--urgency-green)' : 'var(--urgency-yellow)'}`;
      calEl.appendChild(dot);
      calEl.appendChild(document.createTextNode('Google Calendar'));
      sidebar.appendChild(calEl);
    }

    const dateEl = document.createElement('div');
    dateEl.className = 'sidebar__date';
    dateEl.textContent = formatDateCs(state.todayIso);
    sidebar.appendChild(dateEl);
  };

  render();
  subscribe(render);
}
