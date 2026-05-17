import { navigate } from '../router.js';
import { state, subscribe, notify, getAreas } from '../state.js';

function esc(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

/** Shorten calendar display name: strip email domain, trim long strings */
function calDisplayName(summary) {
  let name = summary;
  if (name.includes('@')) name = name.split('@')[0];
  if (name.length > 18) name = name.slice(0, 17) + '…';
  return name;
}

const TABS = [
  { key: 'dashboard', label: 'Dashboard', icon: '📊' },
  { key: 'calendar',  label: 'Calendar',  icon: '🗓'  },
  { key: 'reminders', label: 'Reminders', icon: '📋'  },
  { key: 'deadliny',  label: 'Deadlines', icon: '⏰'  },
  { key: 'notes',     label: 'Notes',     icon: '📝'  },
  { key: 'habits',    label: 'Návyky',    icon: '🏃'  },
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
  const mins  = String(now.getMinutes()).padStart(2, '0');
  const secs  = String(now.getSeconds()).padStart(2, '0');
  el.textContent = `${dayNames[now.getDay()]} ${d}/${m}/${y}  ${hours}:${mins}:${secs}`;
}

let clockStarted = false;
let isCollapsed = localStorage.getItem('sidebar-collapsed') === '1';

export function renderSidebar() {
  const sidebar = document.getElementById('sidebar');

  if (!clockStarted) {
    clockStarted = true;
    setInterval(updateTopbarDate, 1_000);
  }

  const render = () => {
    sidebar.innerHTML = '';
    sidebar.classList.toggle('is-collapsed', isCollapsed);

    // ── Title row + collapse toggle ────────────────────────────────────────
    const title = document.createElement('div');
    title.className = 'sidebar__title';
    title.innerHTML = `
      <span class="sidebar__title-text">Cowork OS</span>
      <button class="sidebar__toggle" title="${isCollapsed ? 'Rozbalit sidebar' : 'Sbalit sidebar'}">
        ${isCollapsed ? '›' : '‹'}
      </button>
    `;
    title.querySelector('.sidebar__toggle').addEventListener('click', (e) => {
      e.stopPropagation();
      isCollapsed = !isCollapsed;
      localStorage.setItem('sidebar-collapsed', isCollapsed ? '1' : '0');
      render();
    });
    sidebar.appendChild(title);

    // ── Main nav tabs ──────────────────────────────────────────────────────
    for (const tab of TABS) {
      const btn = document.createElement('button');
      btn.className = 'sidebar__item' + (state.currentView === tab.key ? ' is-active' : '');
      btn.title = isCollapsed ? tab.label : '';
      btn.innerHTML = `
        <span class="sidebar__item-icon">${tab.icon}</span>
        <span class="sidebar__item-label">${tab.label}</span>
      `;
      btn.addEventListener('click', () => navigate(tab.key));
      sidebar.appendChild(btn);
    }

    // ── Bottom section — pushed down by flex spacer ────────────────────────
    const bottom = document.createElement('div');
    bottom.className = 'sidebar__bottom';

    // ── OBLASTI ────────────────────────────────────────────────────────────
    const areas = getAreas();
    if (areas.length) {
      const label = document.createElement('div');
      label.className = 'sidebar__section-label';
      label.textContent = 'OBLASTI';
      bottom.appendChild(label);

      // "All" row
      const allItem = document.createElement('div');
      allItem.className = 'sidebar__cal-item' + (state.filters.area === 'all' ? ' is-active' : '');
      allItem.title = isCollapsed ? 'Vše' : '';
      allItem.style.cssText = 'cursor:pointer';
      const allDot = document.createElement('span');
      allDot.className = 'sidebar__cal-dot';
      allDot.style.background = 'var(--text-muted)';
      const allName = document.createElement('span');
      allName.className = 'sidebar__cal-name';
      allName.textContent = 'All';
      allItem.appendChild(allDot);
      allItem.appendChild(allName);
      allItem.addEventListener('click', () => {
        state.filters = { ...state.filters, area: 'all' };
        notify();
      });
      bottom.appendChild(allItem);

      const hiddenIds = JSON.parse(localStorage.getItem('cal-hidden-ids') || '[]');

      for (const area of areas) {
        const isHidden = hiddenIds.includes(area.calendarId);
        const count = areaCount(area.key);
        const isSelected = state.filters.area === area.key;

        const item = document.createElement('div');
        item.className = 'sidebar__cal-item'
          + (isHidden   ? ' is-hidden'  : '')
          + (isSelected ? ' is-active'  : '');
        item.title = isCollapsed ? area.label : '';

        // Coloured dot — click toggles GCal calendar visibility
        const dot = document.createElement('span');
        dot.className = 'sidebar__cal-dot';
        dot.style.background = area.color;
        dot.title = isHidden ? 'Zobrazit v kalendáři' : 'Skrýt v kalendáři';
        dot.addEventListener('click', (e) => {
          e.stopPropagation();
          const hidden = JSON.parse(localStorage.getItem('cal-hidden-ids') || '[]');
          const idx = hidden.indexOf(area.calendarId);
          if (idx === -1) hidden.push(area.calendarId);
          else hidden.splice(idx, 1);
          localStorage.setItem('cal-hidden-ids', JSON.stringify(hidden));
          const visible = (state.calendars || []).map(c => c.id).filter(id => !hidden.includes(id));
          window.api?.calendar?.saveVisibility(visible).catch(() => {});
          item.classList.toggle('is-hidden', hidden.includes(area.calendarId));
        });

        // Area name
        const nameSpan = document.createElement('span');
        nameSpan.className = 'sidebar__cal-name';
        nameSpan.textContent = calDisplayName(area.label);
        nameSpan.title = area.label;

        // Task count badge
        const countSpan = document.createElement('span');
        countSpan.className = 'sidebar__area-count';
        if (count) countSpan.textContent = count;

        item.appendChild(dot);
        item.appendChild(nameSpan);
        item.appendChild(countSpan);

        item.addEventListener('click', () => {
          state.filters = { ...state.filters, area: area.key };
          notify();
        });

        bottom.appendChild(item);
      }
    } else if (!state.calendarConnected) {
      if (!isCollapsed) {
        const hint = document.createElement('div');
        hint.style.cssText = 'display:flex;align-items:center;gap:6px;padding:6px 12px 2px;font-size:11px;color:var(--text-muted)';
        const dot = document.createElement('span');
        dot.style.cssText = 'width:6px;height:6px;border-radius:50%;display:inline-block;flex-shrink:0;background:var(--urgency-yellow)';
        hint.appendChild(dot);
        hint.appendChild(document.createTextNode('Připoj Google Calendar'));
        bottom.appendChild(hint);
      } else {
        const dot = document.createElement('div');
        dot.style.cssText = 'width:8px;height:8px;border-radius:50%;background:var(--urgency-yellow);margin:8px auto 0';
        dot.title = 'Připoj Google Calendar';
        bottom.appendChild(dot);
      }
    }

    // Thin separator before archive/settings
    const sep = document.createElement('div');
    sep.style.cssText = 'height:1px;background:var(--border-item);margin:8px 0 6px';
    bottom.appendChild(sep);

    const archiveBtn = document.createElement('button');
    archiveBtn.className = 'sidebar__item' + (state.currentView === 'archive' ? ' is-active' : '');
    archiveBtn.style.cssText = 'font-size:13px;color:var(--text-dimmed)';
    archiveBtn.title = isCollapsed ? 'Archiv' : '';
    archiveBtn.innerHTML = '<span class="sidebar__item-icon">🗂</span><span class="sidebar__item-label">Archiv</span>';
    archiveBtn.addEventListener('click', () => navigate('archive'));
    bottom.appendChild(archiveBtn);

    const settingsBtn = document.createElement('button');
    settingsBtn.className = 'sidebar__item' + (state.currentView === 'settings' ? ' is-active' : '');
    settingsBtn.style.cssText = 'font-size:13px;color:var(--text-dimmed)';
    settingsBtn.title = isCollapsed ? 'Nastavení' : '';
    settingsBtn.innerHTML = '<span class="sidebar__item-icon">⚙</span><span class="sidebar__item-label">Nastavení</span>';
    settingsBtn.addEventListener('click', () => navigate('settings'));
    bottom.appendChild(settingsBtn);

    sidebar.appendChild(bottom);
    updateTopbarDate();
  };

  render();
  subscribe(render);
}
