import { state } from '../state.js';

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function isoToDisplay(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function daysAgo(iso) {
  if (!iso) return null;
  return Math.round((Date.now() - new Date(iso + 'T00:00:00')) / 86_400_000);
}

export function renderArchive(root) {
  const tasks = state.storeTasks ?? [];
  const areas = state.config?.areas ?? [];

  // Archived = done tasks with completedAt older than 7 days OR done tasks without completedAt
  // Show ALL done tasks (the kanban only shows recent 7-day ones)
  const cutoff = Date.now() - 7 * 86_400_000;
  const archived = tasks.filter(t => {
    if (t.status !== 'done') return false;
    if (!t.completedAt) return true; // no timestamp → show in archive (not in kanban)
    return new Date(t.completedAt).getTime() <= cutoff;
  }).sort((a, b) => {
    // Most recently completed first
    const aTime = a.completedAt ? new Date(a.completedAt).getTime() : 0;
    const bTime = b.completedAt ? new Date(b.completedAt).getTime() : 0;
    return bTime - aTime;
  });

  root.innerHTML = `
    <div style="max-width:680px">
      <h2 style="margin:0 0 6px 0">Archiv</h2>
      <div style="color:var(--text-muted);font-size:13px;margin-bottom:20px">
        Dokončené úkoly starší než 7 dní · ${archived.length} položek
      </div>
      <div id="arch-list"></div>
    </div>
  `;

  if (!state.storeEnabled) {
    root.querySelector('#arch-list').innerHTML =
      '<div class="empty">Archiv je dostupný pouze s markdown vaultem.</div>';
    return;
  }

  const listEl = root.querySelector('#arch-list');

  if (archived.length === 0) {
    listEl.innerHTML = '<div class="empty">Žádné archivované úkoly.</div>';
    return;
  }

  for (const task of archived) {
    const area = areas.find(a => a.key === task.area);
    const ago = task.completedAt ? daysAgo(task.completedAt.slice(0, 10)) : null;
    const item = document.createElement('div');
    item.className = 'card';
    item.style.cssText = 'margin-bottom:8px;padding:12px 16px;display:flex;align-items:center;gap:12px;opacity:0.75';
    item.innerHTML = `
      <span style="color:var(--urgency-green);font-size:14px">✓</span>
      <div style="flex:1;min-width:0">
        <div style="color:var(--text-primary);font-weight:500;text-decoration:line-through;text-decoration-color:var(--text-dimmed)">${escapeHtml(task.title)}</div>
        ${area ? `<div style="color:var(--text-muted);font-size:12px;margin-top:2px">${escapeHtml(area.label)}</div>` : ''}
      </div>
      <div style="text-align:right;flex-shrink:0">
        ${task.deadline ? `<div style="color:var(--text-dimmed);font-size:12px">${isoToDisplay(task.deadline)}</div>` : ''}
        ${ago !== null ? `<div style="color:var(--text-dimmed);font-size:11px;margin-top:2px">před ${ago}d</div>` : ''}
      </div>
    `;
    listEl.appendChild(item);
  }
}
