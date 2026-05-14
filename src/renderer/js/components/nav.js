import { navigate } from '../router.js';
import { state, subscribe } from '../state.js';

const TABS = [
  { key: 'dashboard', label: '📊 Dashboard' },
  { key: 'reminders', label: '📋 Reminders' },
  { key: 'deadliny',  label: '📅 Deadliny' },
  { key: 'notes',     label: '📝 Poznámky' },
];

function formatDateCs(iso) {
  const d = new Date(iso + 'T00:00:00');
  const days = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];
  const months = ['ledna', 'února', 'března', 'dubna', 'května', 'června', 'července', 'srpna', 'září', 'října', 'listopadu', 'prosince'];
  return `${days[d.getDay()]} ${d.getDate()}. ${months[d.getMonth()]} ${d.getFullYear()}`;
}

export function renderNav() {
  const nav = document.getElementById('nav');
  const render = () => {
    nav.innerHTML = '';
    for (const tab of TABS) {
      const btn = document.createElement('button');
      btn.className = 'nav__tab' + (state.currentView === tab.key ? ' is-active' : '');
      btn.textContent = tab.label;
      btn.addEventListener('click', () => navigate(tab.key));
      nav.appendChild(btn);
    }
    const date = document.createElement('span');
    date.className = 'nav__date';
    date.textContent = '🗓 ' + formatDateCs(state.todayIso);
    nav.appendChild(date);
  };
  render();
  subscribe(render);
}
