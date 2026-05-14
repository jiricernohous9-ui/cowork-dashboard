import { state, refreshAll } from '../state.js';
import { openModal } from '../components/modal.js';
import { toast } from '../components/toast.js';

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }

function daysUntil(iso, today) {
  return Math.round((new Date(iso + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86_400_000);
}

function group(deadliny, today) {
  const groups = { overdue: [], today: [], thisWeek: [], thisMonth: [], later: [] };
  for (const d of deadliny) {
    const days = daysUntil(d.date, today);
    if (days < 0) groups.overdue.push(d);
    else if (days === 0) groups.today.push(d);
    else if (days <= 7) groups.thisWeek.push(d);
    else if (days <= 30) groups.thisMonth.push(d);
    else groups.later.push(d);
  }
  for (const k of Object.keys(groups)) groups[k].sort((a, b) => a.date.localeCompare(b.date));
  return groups;
}

const GROUP_LABELS = {
  overdue:   '⚠ Prošlé',
  today:     '🔴 Dnes',
  thisWeek:  '🟡 Tento týden',
  thisMonth: '🟢 Tento měsíc',
  later:     '⚪ Později',
};

function openDeadlineModal(deadline, areas) {
  const isNew = !deadline;
  const d = deadline || { title: '', date: '', area: null, notes: '' };
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="modal__row"><label>Název</label><input class="input" id="d-title" value="${escapeHtml(d.title)}"></div>
    <div class="modal__row"><label>Datum</label><input class="input" type="date" id="d-date" value="${d.date}"></div>
    <div class="modal__row"><label>Oblast</label>
      <select class="select" id="d-area">
        <option value="">📌 Bez oblasti</option>
        ${areas.map(a => `<option value="${a.key}" ${a.key === d.area ? 'selected' : ''}>${a.label}</option>`).join('')}
      </select>
    </div>
    <div class="modal__row"><label>Poznámky</label><textarea class="input" id="d-notes" rows="3">${escapeHtml(d.notes || '')}</textarea></div>
  `;
  return new Promise((resolve) => {
    openModal({
      title: isNew ? 'Nový deadline' : 'Upravit deadline',
      body,
      submitLabel: isNew ? 'Přidat' : 'Uložit',
      onSubmit: async (modal) => {
        const data = {
          title: modal.querySelector('#d-title').value.trim(),
          date: modal.querySelector('#d-date').value,
          area: modal.querySelector('#d-area').value || null,
          notes: modal.querySelector('#d-notes').value,
        };
        if (isNew) await window.api.deadliny.add(data);
        else await window.api.deadliny.update(d.id, data);
        resolve('saved');
      },
      onDelete: isNew ? null : async () => {
        await window.api.deadliny.remove(d.id);
        resolve('deleted');
      },
    });
  });
}

export function renderDeadliny(root) {
  const { deadliny, config, todayIso } = state;
  const areas = config.areas;
  const groups = group(deadliny, todayIso);

  root.innerHTML = `
    <div style="display:flex;justify-content:space-between;margin-bottom:12px">
      <h2 style="margin:0">Deadliny</h2>
      <button class="btn" id="d-new">+ Nový deadline</button>
    </div>
    <div id="d-groups"></div>
  `;

  const container = root.querySelector('#d-groups');
  let totalShown = 0;
  for (const [key, label] of Object.entries(GROUP_LABELS)) {
    const items = groups[key];
    if (!items.length) continue;
    totalShown += items.length;
    const section = document.createElement('section');
    section.style.marginBottom = '20px';
    section.innerHTML = `<h3 style="font-size:14px;color:#475569;margin:0 0 8px 0">${label} (${items.length})</h3>`;
    for (const d of items) {
      const area = areas.find(a => a.key === d.area);
      const days = daysUntil(d.date, todayIso);
      const card = document.createElement('div');
      card.className = 'card';
      card.style.borderLeft = '4px solid ' + (days < 0 ? '#991b1b' : days <= 1 ? '#dc2626' : days <= 7 ? '#f59e0b' : days <= 30 ? '#10b981' : '#94a3b8');
      card.style.cursor = 'pointer';
      card.innerHTML = `
        <div style="display:flex;justify-content:space-between">
          <strong>${escapeHtml(d.title)}</strong>
          <span style="color:#64748b;font-size:12px">${d.date} · ${days < 0 ? `prošlo o ${-days}d` : days === 0 ? 'dnes' : `za ${days}d`}</span>
        </div>
        ${area ? `<div style="font-size:12px;color:#64748b;margin-top:4px">${area.label}</div>` : ''}
        ${d.notes ? `<div style="font-size:12px;margin-top:6px">${escapeHtml(d.notes)}</div>` : ''}
      `;
      card.addEventListener('click', async () => {
        await openDeadlineModal(d, areas);
        await refreshAll();
        renderDeadliny(root);
      });
      section.appendChild(card);
    }
    container.appendChild(section);
  }
  if (totalShown === 0) {
    container.innerHTML = '<div class="empty">Žádné deadliny. Klikni na "+ Nový deadline".</div>';
  }

  root.querySelector('#d-new').addEventListener('click', async () => {
    await openDeadlineModal(null, areas);
    await refreshAll();
    renderDeadliny(root);
  });
}
