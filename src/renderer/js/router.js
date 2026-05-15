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
  root.innerHTML = '';
  if (routes[name]) await routes[name](root);

  // Re-render current view on state changes (e.g. area filter change from sidebar)
  // Guard: only if the view is still the active one
  if (routes[name]) {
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
