import { state, notify } from './state.js';

const routes = {};

export function registerRoute(name, render) {
  routes[name] = render;
}

export function navigate(name) {
  state.currentView = name;
  notify();
  const root = document.getElementById('view');
  root.innerHTML = '';
  if (routes[name]) routes[name](root);
}
