/**
 * Calendar view — Variant A: Google Calendar embedded via <webview>.
 *
 * The webview loads calendar.google.com in a persistent Chromium session
 * (partition "persist:gcal") so the user only needs to sign in once.
 *
 * skipStateRerender = true tells the router NOT to destroy + recreate this
 * view on sidebar area-filter changes — that would wipe out the loaded page.
 */

const GCAL_URL = 'https://calendar.google.com/calendar/r';

// Stable CSS injected into Google Calendar after the DOM is ready.
// Goal: remove Google's own left sidebar (mini-calendar + calendar list)
// since our app already has a sidebar.  We use attribute selectors and
// role-based selectors which are considerably more stable than hashed classes.
const INJECTED_CSS = `
  /* Hide Google Calendar's left navigation drawer */
  [data-calid] + [jsname] aside,
  div[data-drawer],
  div[data-view="list"] + aside { display: none !important; }

  /* Nudge the main content to use the full width */
  div[jscontroller] > div[class]:first-child { margin-left: 0 !important; }
`;

export function renderCalendarWebview(root) {
  // Tell the router this view owns its own layout (no padding, no overflow)
  root.classList.add('view--webview');

  // ── Loading indicator shown until dom-ready fires ──────────────────────────
  const loader = document.createElement('div');
  loader.className = 'gcal-wv-loader';
  loader.innerHTML = `
    <div class="gcal-wv-loader__spinner"></div>
    <p class="gcal-wv-loader__text">Načítání Google Calendaru…</p>
    <p class="gcal-wv-loader__hint">Pokud se zobrazí přihlašovací stránka, přihlaš se svým Google účtem — session se uloží a příště se přihlásí automaticky.</p>
  `;
  root.appendChild(loader);

  // ── Webview element ────────────────────────────────────────────────────────
  const wv = document.createElement('webview');
  wv.setAttribute('src', GCAL_URL);

  // persist: keeps cookies/session across app restarts — user logs in once
  wv.setAttribute('partition', 'persist:gcal');

  // allowpopups: needed so Google's OAuth sign-in window can open
  wv.setAttribute('allowpopups', '');

  // Start hidden to avoid a white flash before the page loads
  wv.style.cssText = 'flex:1;width:100%;height:100%;display:flex;visibility:hidden;';
  root.appendChild(wv);

  // ── Event handlers ─────────────────────────────────────────────────────────

  // Show loader while navigating (initial load + hard navigations like sign-in)
  wv.addEventListener('did-start-loading', () => {
    loader.style.display = '';
    wv.style.visibility = 'hidden';
  });

  // Page (or SPA shell) is fully loaded — reveal webview, hide loader
  wv.addEventListener('did-stop-loading', () => {
    loader.style.display = 'none';
    wv.style.visibility = 'visible';
  });

  // DOM is ready — inject cleanup CSS (fires on every full page load / SPA init)
  wv.addEventListener('dom-ready', () => {
    // Best-effort: if Google changes their markup this fails silently
    // and the full Google Calendar UI shows instead (perfectly usable)
    wv.insertCSS(INJECTED_CSS).catch(() => {});
  });

  // Open links that leave Google Calendar in the system browser,
  // not inside our app's webview
  wv.addEventListener('new-window', (e) => {
    const url = e.url;
    // Allow Google auth flows to open as popups (handled by allowpopups above)
    if (url.includes('accounts.google.com') || url.includes('google.com/calendar')) return;
    // Everything else → system browser
    e.preventDefault?.();
    // Use shell.openExternal via IPC if needed in the future
  });
}

// Opt out of automatic state-change re-renders (sidebar area filter, etc.)
// so the webview isn't destroyed and recreated on every filter click.
renderCalendarWebview.skipStateRerender = true;
