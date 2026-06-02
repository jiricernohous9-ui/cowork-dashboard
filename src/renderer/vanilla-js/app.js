import { refreshAll } from './state.js';
import { renderSidebar } from './components/sidebar.js';
import { registerRoute, navigate } from './router.js';
import { renderReminders } from './views/reminders.js';
import { renderDeadliny } from './views/deadliny.js';
import { renderNotes } from './views/notes.js';
import { renderDashboard } from './views/dashboard.js';
// Variant A — Google Calendar embedded as webview
import { renderCalendarWebview as renderCalendar } from './views/calendar-webview.js';
// Variant B — custom built calendar (switch the two lines above to revert)
// import { renderCalendar } from './views/calendar.js';
import { toast } from './components/toast.js';
import { renderSettings } from './views/settings.js';
import { renderSearch } from './views/search.js';
import { renderArchive } from './views/archive.js';
import { registerShortcuts } from './shortcuts.js';
import { renderHabits } from './views/habits.js';

registerRoute('dashboard', renderDashboard);
registerRoute('calendar', renderCalendar);
registerRoute('reminders', renderReminders);
registerRoute('deadliny',  renderDeadliny);
registerRoute('notes',     renderNotes);
registerRoute('settings',  renderSettings);
registerRoute('search',    renderSearch);
registerRoute('archive',   renderArchive);
registerRoute('habits',    renderHabits);

(async () => {
  await refreshAll();
  renderSidebar();
  navigate('dashboard');
  registerShortcuts();

  // Wire topbar search button
  document.getElementById('topbar-search').addEventListener('click', async () => {
    await navigate('search');
    document.querySelector('#view .input')?.focus();
  });

  try {
    const mig = await window.api.system.firstRun();
    if (mig && mig.migrated) {
      toast(`Migrace: ${mig.remindersCount} reminders, ${mig.deadlinyCount} deadlinů`, 5000);
    }
  } catch (err) {
    toast(`Chyba při startu: ${err.message}`);
  }
})();
