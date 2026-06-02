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

const VIEW_URLS = {
  day:   'https://calendar.google.com/calendar/r/day',
  week:  'https://calendar.google.com/calendar/r/week',
  month: 'https://calendar.google.com/calendar/r/month',
};

// CSS injected into Google Calendar after the DOM is ready.
// Best-effort — if Google changes their markup this fails silently,
// and the full Google Calendar UI shows instead (still perfectly usable).
const INJECTED_CSS = `
  /* ── Hide Google Workspace right side-panel (Tasks / Keep / Maps icons) ── */
  /* Multiple selectors covering different GCal release versions            */
  .bpbK0c,          /* icon strip container                                 */
  .nB3Hdb,          /* outer side-panel wrapper                             */
  .aT3Td,           /* workspace sidebar                                    */
  .P0kkdd,          /* another known wrapper class                          */
  [data-panelid],   /* panel containers                                     */
  [data-ved] ~ div[class][jsname]:last-of-type { display: none !important; }

  /* ── Reclaim horizontal space freed by hiding the right panel ─────────── */
  [role="main"] { right: 0 !important; }

  /* ── Hide GCal's own top toolbar (date nav + built-in view switcher) ─── */
  /* We show our own Den/Týden/Měsíc bar above the webview instead          */
  .VG3hNb,          /* primary header bar (recent GCal)                    */
  [jsname="YS01Ge"],/* header container variant                             */
  .TKoKHb,          /* another header variant                               */
  .K0iAic,          /* top bar wrapper used in some versions                */
  #topNavigation    /* id-based selector (older GCal)                       */
  { display: none !important; }
`;

export function renderCalendarWebview(root) {
  // Tell the router this view owns its own layout (no padding, no overflow)
  root.classList.add('view--webview');

  // ── View-switcher toolbar ────────────────────────────────────────────────────
  // Sits above the webview so the user can switch Day/Week/Month without needing
  // to interact with Google's own toolbar (which may be hidden or hard to reach).
  let activeView = localStorage.getItem('gcal-view') || 'week';

  const toolbar = document.createElement('div');
  toolbar.className = 'gcal-toolbar';
  toolbar.innerHTML = `
    <span class="gcal-toolbar__label">Pohled:</span>
    <button class="gcal-view-btn" data-view="day">Den</button>
    <button class="gcal-view-btn" data-view="week">Týden</button>
    <button class="gcal-view-btn" data-view="month">Měsíc</button>
  `;
  root.appendChild(toolbar);

  const syncToolbarState = () => {
    toolbar.querySelectorAll('.gcal-view-btn').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.view === activeView);
    });
  };
  syncToolbarState();

  toolbar.querySelectorAll('.gcal-view-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      activeView = btn.dataset.view;
      localStorage.setItem('gcal-view', activeView);
      syncToolbarState();
      wv.loadURL(VIEW_URLS[activeView]);
    });
  });

  // ── Webview element ─────────────────────────────────────────────────────────
  // Rendered immediately and visible — loader floats on top as an overlay.
  const wv = document.createElement('webview');
  // Start at the user's last-used view (default: week)
  wv.setAttribute('src', VIEW_URLS[activeView] || GCAL_URL);
  // persist: keeps cookies/session across app restarts — user logs in once
  wv.setAttribute('partition', 'persist:gcal');
  // No allowpopups — Google sign-in does inline full-page redirects.
  // Explicit new-window handler below catches any remaining popups and
  // redirects them inside this webview instead of opening a new OS window.
  wv.style.cssText = 'flex:1;width:100%;min-height:0;';
  root.appendChild(wv);

  // ── Loading overlay (sits on top of webview while page is loading) ───────────
  const loader = document.createElement('div');
  loader.className = 'gcal-wv-loader';
  loader.innerHTML = `
    <div class="gcal-wv-loader__spinner"></div>
    <p class="gcal-wv-loader__text">Načítání Google Calendaru…</p>
    <p class="gcal-wv-loader__hint">Pokud se zobrazí přihlašovací stránka, přihlaš se svým Google účtem — session se uloží a příště se přihlásí automaticky.</p>
  `;
  root.appendChild(loader);

  // ── Dismiss helper ──────────────────────────────────────────────────────────
  let dismissed = false;
  function dismissLoader() {
    if (dismissed) return;
    dismissed = true;
    // Fade out the loader so there's no jarring jump
    loader.style.transition = 'opacity 0.3s';
    loader.style.opacity = '0';
    setTimeout(() => loader.remove(), 320);
  }

  // ── Event handlers ─────────────────────────────────────────────────────────

  // dom-ready: DOM is available → inject CSS, dismiss loader, collapse sidebar.
  // This fires before full resource load so the calendar frame appears quickly.
  wv.addEventListener('dom-ready', () => {
    dismissLoader();
    wv.insertCSS(INJECTED_CSS).catch(() => {});

    // Collapse left sidebar + hide right Workspace panel on first open.
    // GCal persists sidebar state in its own localStorage (persist:gcal partition),
    // so after the first click it stays collapsed across app restarts.
    // We wait 900 ms to let GCal's own JS finish rendering the toolbar.
    wv.executeJavaScript(`
      setTimeout(function() {

        // ── 1. Collapse LEFT sidebar ────────────────────────────────────────
        var leftBtn =
          document.querySelector('button[data-tooltip="Main menu"]') ||
          document.querySelector('button[aria-label="Main menu"]')   ||
          document.querySelector('[jsname="Bz112c"]')                ||
          document.querySelector('[data-ved] button:first-child');
        if (leftBtn) {
          var nav = document.querySelector('[role="navigation"]') ||
                    document.querySelector('nav');
          var navW = nav ? nav.getBoundingClientRect().width : 999;
          if (navW > 100) leftBtn.click();
        }

        // ── 2. Hide TOP toolbar (date nav + built-in view switcher) ───────
        var topBar =
          document.querySelector('.VG3hNb')           ||
          document.querySelector('[jsname="YS01Ge"]') ||
          document.querySelector('.TKoKHb')           ||
          document.querySelector('#topNavigation');
        if (topBar) topBar.style.display = 'none';

        // ── 3. Close RIGHT Workspace side panel (Tasks/Keep/Maps icons) ────
        // Try clicking a close/hide button for the right panel first
        var rightClose =
          document.querySelector('[data-tooltip="Close side panel"]')  ||
          document.querySelector('button[aria-label*="side panel"]')   ||
          document.querySelector('button[aria-label*="Side panel"]')   ||
          document.querySelector('[jsname*="panel"] button:last-child');
        if (rightClose) {
          rightClose.click();
        } else {
          // Fallback: inject a style rule that hides the strip by its
          // structural position — rightmost sibling of the calendar grid
          var s = document.createElement('style');
          s.id = 'cwd-hide-right-panel';
          s.textContent =
            '.bpbK0c,.nB3Hdb,.aT3Td,.P0kkdd,[data-panelid]' +
            '{display:none!important}' +
            '[role="main"]{right:0!important}';
          if (!document.getElementById('cwd-hide-right-panel'))
            document.head.appendChild(s);
        }

      }, 900);
    `).catch(() => {});
  });

  // Backup dismiss triggers for different Electron versions
  wv.addEventListener('did-stop-loading', dismissLoader);
  wv.addEventListener('did-finish-load',  dismissLoader);

  // Hard fallback: dismiss after 12 s regardless (handles very slow networks)
  const fallbackTimer = setTimeout(dismissLoader, 12_000);
  wv.addEventListener('dom-ready', () => clearTimeout(fallbackTimer), { once: true });

  // Intercept any window.open() calls from the page.
  // Instead of opening a new OS window, load the URL inside this webview —
  // this keeps the Google sign-in flow and any calendar popups contained.
  wv.addEventListener('new-window', (e) => {
    const url = e.url || '';
    if (!url) return;
    // Google auth and calendar URLs → load inside the webview
    if (url.includes('google.com') || url.includes('accounts.google.com')) {
      wv.loadURL(url);
      return;
    }
    // External URLs → silently drop (could add shell.openExternal via IPC here)
  });
}

// Opt out of automatic state-change re-renders (sidebar area filter, etc.)
// so the webview isn't destroyed and recreated on every filter click.
renderCalendarWebview.skipStateRerender = true;
