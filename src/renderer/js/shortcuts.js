import { navigate } from './router.js';

function isTyping() {
  const el = document.activeElement;
  return el && (
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT' ||
    el.isContentEditable
  );
}

function isModalOpen() {
  return !!document.querySelector('.modal-backdrop');
}

export function registerShortcuts() {
  document.addEventListener('keydown', async (e) => {
    // Never fire when a modal is open (modal has its own Escape handler)
    if (isModalOpen()) return;
    // Never fire when the user is typing in an input/textarea/select
    if (isTyping()) return;

    const key = e.key;

    if (key === 'n' || key === 'N') {
      e.preventDefault();
      await navigate('reminders');
      // Focus the new reminder input after render
      document.querySelector('#rem-title')?.focus();
    } else if (key === 'd' || key === 'D') {
      e.preventDefault();
      await navigate('daily');
    } else if (key === '/') {
      e.preventDefault();
      await navigate('search');
      // Focus the search input (first .input in the view area)
      document.querySelector('#view .input')?.focus();
    }
  });
}
