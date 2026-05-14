import { refreshAll } from './state.js';
import { renderNav } from './components/nav.js';
import { registerRoute, navigate } from './router.js';
import { renderReminders } from './views/reminders.js';
import { renderDeadliny } from './views/deadliny.js';
import { renderNotes } from './views/notes.js';

const placeholder = (name) => (root) => {
  root.innerHTML = `<div class="empty">View <b>${name}</b> ještě není implementován</div>`;
};

registerRoute('dashboard', placeholder('Dashboard'));
registerRoute('reminders', renderReminders);
registerRoute('deadliny',  renderDeadliny);
registerRoute('notes',     renderNotes);

(async () => {
  await refreshAll();
  renderNav();
  navigate('dashboard');
})();
