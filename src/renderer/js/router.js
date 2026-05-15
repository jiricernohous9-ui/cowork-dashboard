import { state, notify, subscribe } from './state.js';

const routes = {};
let unsubCurrentView = null;

export function registerRoute(name, render) {
  routes[name] = render;
}

export async function navigate(name) {
  // Unsubscribe previous view's auto-refresh
  if (unsubCurrentView) { unsubCurrentView(); unsubCurrentView = null; }

  state.currentView = name;
  notify();
  const root = document.getElementById('view');

  // Remove webview-mode overrides from any previously active route
  root.classList.remove('view--webview');

  root.innerHTML = '';
  if (routes[name]) await routes[name](root);

  // Re-render current view on state changes (e.g. area filter change from sidebar).
  // Routes that set `render.skipStateRerender = true` opt out — used by webview-based
  // routes where destroying and recreating the element would lose the page state.
  if (routes[name] && !routes[name].skipStateRerender) {
    let rendering = false;
    unsubCurrentView = subscribe(async () => {
      if (state.currentView !== name || rendering) return;
      rendering = true;
      root.innerHTML = '';
      await routes[name](root);
      rendering = false;
    });
  }
}
