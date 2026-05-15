import { navigate } from '../router.js';
import { state, subscribe } from '../state.js';

function esc(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

/** Shorten calendar display name: strip email domain, trim long strings */
function calDisplayName(summary) {
  let name = summary;
  if (name.includes('@')) name = name.split('@')[0]; // strip @domain.com
  if (name.length > 18) name = name.slice(0, 17) + '…';
  return name;
}

const TABS = [
  { key: 'dashboard', label: 'Dashboard', icon: '📊' },
  { key: 'calendar',  label: 'Kalendář',  icon: '🗓' },
  { key: 'reminders', label: 'Reminders', icon: '📋' },
  { key: 'deadliny',  label: 'Deadliny',  icon: '⏰' },
  { key: 'notes',     label: 'Poznámky',  icon: '📝' },
];

function areaCount(areaKey) {
  if (state.storeEnabled) {
    return state.storeTasks.filter(t => t.area === areaKey && t.status !== 'done').length;
  }
  const { reminders, deadliny } = state;
  return reminders.filter(r => r.area === areaKey && r.status !== 'done').length
       + deadliny.filter(d => d.area === areaKey).length;
}

function updateTopbarDate() {
  const el = document.getElementById('topbar-date');
  if (!el) return;
  const now = new Date();
  const dayNames = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];
  const [y, m, d] = state.todayIso.split('-');
  const hours = String(now.getHours()).padStart(2, '0');
  const mins = String(now.getMinutes()).padStart(2, '0');
  const secs = String(now.getSeconds()).padStart(2, '0');
  el.textContent = `${dayNames[now.getDay()]} ${d}/${m}/${y}  ${hours}:${mins}:${secs}`;
}

let clockStarted = false;

export function renderSidebar() {
  const sidebar = document.getElementById('sidebar');

  if (!clockStarted) {
    clockStarted = true;
    setInterval(updateTopbarDate, 1_000);
  }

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

    // ── Bottom section — pushed down by flex spacer ──
    const bottom = document.createElement('div');
    bottom.className = 'sidebar__bottom';

    const areas = state.config?.areas || [];
    if (areas.length) {
      const label = document.createElement('div');
      label.className = 'sidebar__section-label';
      label.textContent = 'OBLASTI';
      bottom.appendChild(label);

      for (const area of areas) {
        const item = document.createElement('div');
        item.className = 'sidebar__area-item';
        const count = areaCount(area.key);
        item.innerHTML = `
          <span style="color:var(--text-secondary);font-size:13px">${area.label}</span>
          <span class="sidebar__area-count">${count || ''}</span>
        `;
        bottom.appendChild(item);
      }
    }

    // ── KALENDÁŘE section (calendar visibility toggles) ──────────────────────
    if (state.calendarConnected && state.calendars && state.calendars.length) {
      const calSectionLabel = document.createElement('div');
      calSectionLabel.className = 'sidebar__section-label';
      calSectionLabel.textContent = 'KALENDÁŘE';
      bottom.appendChild(calSectionLabel);

      const hiddenIds = JSON.parse(localStorage.getItem('cal-hidden-ids') || '[]');

      for (const cal of state.calendars) {
        const isHidden = hiddenIds.includes(cal.id);
        const item = document.createElement('div');
        item.className = 'sidebar__cal-item' + (isHidden ? ' is-hidden' : '');
        item.title = cal.summary; // full name on hover

        const dot = document.createElement('span');
        dot.className = 'sidebar__cal-dot';
        dot.style.background = cal.backgroundColor;

        const nameSpan = document.createElement('span');
        nameSpan.className = 'sidebar__cal-name';
        nameSpan.textContent = calDisplayName(cal.summary);

        item.appendChild(dot);
        item.appendChild(nameSpan);

        item.addEventListener('click', () => {
          const hidden = JSON.parse(localStorage.getItem('cal-hidden-ids') || '[]');
          const idx = hidden.indexOf(cal.id);
          if (idx === -1) hidden.push(cal.id);
          else hidden.splice(idx, 1);
          localStorage.setItem('cal-hidden-ids', JSON.stringify(hidden));
          const visible = state.calendars.map(c => c.id).filter(id => !hidden.includes(id));
          window.api?.calendar?.saveVisibility(visible).catch(() => {});
          item.classList.toggle('is-hidden', hidden.includes(cal.id));
        });

        bottom.appendChild(item);
      }
    } else if (state.calendarConnected !== null && !state.calendarConnected) {
      // Show small "connect" hint only when not connected and status is known
      const calEl = document.createElement('div');
      calEl.style.cssText = 'display:flex;align-items:center;gap:6px;padding:6px 12px 2px;font-size:11px;color:var(--text-muted)';
      const dot = document.createElement('span');
      dot.style.cssText = 'width:6px;height:6px;border-radius:50%;display:inline-block;flex-shrink:0;background:var(--urgency-yellow)';
      calEl.appendChild(dot);
      calEl.appendChild(document.createTextNode('Google Calendar'));
      bottom.appendChild(calEl);
    }

    // Thin separator before archive/settings
    const sep = document.createElement('div');
    sep.style.cssText = 'height:1px;background:var(--border-item);margin:8px 0 6px';
    bottom.appendChild(sep);

    const archiveBtn = document.createElement('button');
    archiveBtn.className = 'sidebar__item' + (state.currentView === 'archive' ? ' is-active' : '');
    archiveBtn.style.cssText = 'font-size:13px;color:var(--text-dimmed)';
    archiveBtn.innerHTML = '<span>🗂</span><span>Archiv</span>';
    archiveBtn.addEventListener('click', () => navigate('archive'));
    bottom.appendChild(archiveBtn);

    const settingsBtn = document.createElement('button');
    settingsBtn.className = 'sidebar__item' + (state.currentView === 'settings' ? ' is-active' : '');
    settingsBtn.style.cssText = 'font-size:13px;color:var(--text-dimmed)';
    settingsBtn.innerHTML = '<span>⚙</span><span>Nastavení</span>';
    settingsBtn.addEventListener('click', () => navigate('settings'));
    bottom.appendChild(settingsBtn);

    sidebar.appendChild(bottom);

    updateTopbarDate();
  };

  render();
  subscribe(render);
}
