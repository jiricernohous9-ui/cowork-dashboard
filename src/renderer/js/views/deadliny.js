import { state, refreshAll } from '../state.js';
import { openModal } from '../components/modal.js';
import { toast } from '../components/toast.js';

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function daysUntil(iso, today) {
  return Math.round((new Date(iso + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86_400_000);
}

function urgencyClass(days) {
  if (days < 0) return 'red';
  if (days <= 2) return 'red';
  if (days <= 7) return 'yellow';
  if (days <= 30) return 'green';
  return 'gray';
}

function formatDate(iso, today) {
  const days = daysUntil(iso, today);
  const d = new Date(iso + 'T00:00:00');
  const dayNames = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];
  const day = `${dayNames[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.`;
  if (days < 0) return `prošlo (${day})`;
  if (days === 0) return `dnes`;
  if (days === 1) return `zítra`;
  return day;
}

// Group deadlines by time period
function groupByDate(deadliny, today) {
  const groups = { overdue: [], today: [], thisWeek: [], thisMonth: [], later: [], noDate: [] };
  for (const d of deadliny) {
    if (!d.date) { groups.noDate.push(d); continue; }
    const days = daysUntil(d.date, today);
    if (days < 0) groups.overdue.push(d);
    else if (days === 0) groups.today.push(d);
    else if (days <= 7) groups.thisWeek.push(d);
    else if (days <= 30) groups.thisMonth.push(d);
    else groups.later.push(d);
  }
  for (const k of Object.keys(groups)) {
    groups[k].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  }
  return groups;
}

// Group deadlines by priority then date
function groupByPriority(deadliny, today) {
  const groups = { urgent: [], high: [], normal: [] };
  for (const d of deadliny) {
    const p = d.priority || 'normal';
    if (groups[p]) groups[p].push(d);
    else groups.normal.push(d);
  }
  for (const k of Object.keys(groups)) {
    groups[k].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  }
  return groups;
}

const DATE_GROUP_LABELS = {
  overdue:   '⚠ Prošlé',
  today:     'Dnes',
  thisWeek:  'Tento týden',
  thisMonth: 'Tento měsíc',
  later:     'Později',
  noDate:    'Bez data',
};

const PRIORITY_GROUP_LABELS = {
  urgent: '🔴 Urgent',
  high:   '🟡 Důležité',
  normal: '⚪ Normální',
};

function openDeadlineModal(deadline, areas) {
  const isNew = !deadline;
  const d = deadline || { title: '', date: '', area: null, notes: '', priority: 'normal' };
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="modal__row">
      <label>Název</label>
      <input class="input" id="d-title" value="${escapeHtml(d.title)}">
    </div>
    <div class="modal__row">
      <label>Datum</label>
      <input class="input" type="date" id="d-date" value="${d.date || ''}">
    </div>
    <div class="modal__row">
      <label>Priorita</label>
      <div class="prio-picker" id="d-prio-picker">
        <button type="button" class="prio-picker__btn" data-prio="urgent">🔴 Urgent</button>
        <button type="button" class="prio-picker__btn" data-prio="high">🟡 Důl.</button>
        <button type="button" class="prio-picker__btn" data-prio="normal">⚪ Norm.</button>
      </div>
    </div>
    <div class="modal__row">
      <label>Oblast</label>
      <select class="select" id="d-area">
        <option value="">📌 Bez oblasti</option>
        ${areas.map(a => `<option value="${a.key}" ${a.key === d.area ? 'selected' : ''}>${escapeHtml(a.label)}</option>`).join('')}
      </select>
    </div>
    <div class="modal__row">
      <label>Poznámky</label>
      <textarea class="input" id="d-notes" rows="3">${escapeHtml(d.notes || '')}</textarea>
    </div>
  `;

  // Wire up priority picker
  let selectedPrio = d.priority || 'normal';
  const updatePicker = () => {
    body.querySelectorAll('.prio-picker__btn').forEach(btn => {
      const p = btn.dataset.prio;
      btn.className = 'prio-picker__btn' + (p === selectedPrio ? ` is-active--${p}` : '');
    });
  };
  updatePicker();
  body.querySelectorAll('.prio-picker__btn').forEach(btn => {
    btn.addEventListener('click', () => { selectedPrio = btn.dataset.prio; updatePicker(); });
  });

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
          priority: selectedPrio,
        };
        if (!data.title) { toast('Zadej název deadlinu'); return; }
        const usingStore = state.storeTasks && state.storeTasks.length > 0;
        if (isNew) {
          if (usingStore && window.api?.store) {
            const { id } = await window.api.store.createTask({ ...data, deadline: data.date, type: 'deadline' });
            // Sync to GCal if date set
            if (data.date) {
              try {
                const area = state.config.areas.find(a => a.key === data.area);
                const gcalId = await window.api.calendar.createDeadlineEvent({
                  id,
                  title: data.title,
                  date: data.date,
                  priority: data.priority,
                  areaLabel: area?.label || '',
                });
                if (gcalId) await window.api.store.updateTask(id, { gcalEventId: gcalId });
              } catch { /* GCal sync failure is non-fatal */ }
            }
          } else {
            const created = await window.api.deadliny.add(data);
            // Sync to GCal if date set
            if (created.date) {
              try {
                const area = state.config.areas.find(a => a.key === created.area);
                const gcalId = await window.api.calendar.createDeadlineEvent({
                  id: created.id,
                  title: created.title,
                  date: created.date,
                  priority: created.priority,
                  areaLabel: area?.label || '',
                });
                if (gcalId) await window.api.deadliny.update(created.id, { gcalEventId: gcalId });
              } catch { /* GCal sync failure is non-fatal */ }
            }
          }
        } else {
          if (usingStore && window.api?.store) {
            await window.api.store.updateTask(d.id, {
              title: data.title,
              deadline: data.date,
              area: data.area,
              notes: data.notes,
              priority: data.priority,
            });
            // Handle GCal resync for store-backed edit
            try {
              if (d.gcalEventId) {
                await window.api.calendar.deleteDeadlineEvent(d.gcalEventId);
                await window.api.store.updateTask(d.id, { gcalEventId: null });
              }
              if (data.date) {
                const area = state.config.areas.find(a => a.key === data.area);
                const gcalId = await window.api.calendar.createDeadlineEvent({
                  id: d.id,
                  title: data.title,
                  date: data.date,
                  priority: data.priority,
                  areaLabel: area?.label || '',
                });
                if (gcalId) await window.api.store.updateTask(d.id, { gcalEventId: gcalId });
              }
            } catch { /* GCal sync failure is non-fatal */ }
          } else {
            await window.api.deadliny.update(d.id, data);
            // Handle GCal sync for edit
            try {
              if (d.gcalEventId) {
                await window.api.calendar.deleteDeadlineEvent(d.gcalEventId);
                await window.api.deadliny.update(d.id, { gcalEventId: null });
              }
              if (data.date) {
                const area = state.config.areas.find(a => a.key === data.area);
                const gcalId = await window.api.calendar.createDeadlineEvent({
                  id: d.id,
                  title: data.title,
                  date: data.date,
                  priority: data.priority,
                  areaLabel: area?.label || '',
                });
                if (gcalId) await window.api.deadliny.update(d.id, { gcalEventId: gcalId });
              }
            } catch { /* GCal sync failure is non-fatal */ }
          }
        }
        resolve('saved');
      },
      onDelete: isNew ? null : async () => {
        // Delete GCal event if linked
        if (d.gcalEventId) {
          try { await window.api.calendar.deleteDeadlineEvent(d.gcalEventId); } catch { /* silent */ }
        }
        const usingStore = state.storeTasks && state.storeTasks.length > 0;
        if (usingStore && window.api?.store) {
          await window.api.store.removeTask(d.id);
        } else {
          await window.api.deadliny.remove(d.id);
        }
        resolve('deleted');
      },
    });
  });
}

function renderDeadlineItem(d, areas, today, root) {
  const item = document.createElement('div');
  item.className = 'deadline-item';
  item.dataset.id = d.id;
  const area = areas.find(a => a.key === d.area);
  const days = d.date ? daysUntil(d.date, today) : null;
  const urg = days !== null ? urgencyClass(days) : 'gray';

  item.innerHTML = `
    <div class="prio-dot prio-dot--${d.priority || 'normal'}"></div>
    <div class="deadline-item__text">
      <div class="deadline-item__title">${escapeHtml(d.title)}</div>
      ${area ? `<div class="deadline-item__meta">${escapeHtml(area.label)}</div>` : ''}
    </div>
    <div class="deadline-item__badges">
      ${d.gcalEventId ? '<span class="badge badge--cal">🗓 GCal</span>' : ''}
      ${d.date ? `<span class="badge badge--${urg}">${escapeHtml(formatDate(d.date, today))}</span>` : '<span style="color:var(--text-ghost);font-size:12px">bez data</span>'}
    </div>
  `;
  item.addEventListener('click', async () => {
    await openDeadlineModal(d, areas);
    await refreshAll();
    renderDeadliny(root);
  });
  return item;
}

function renderGcalItem(event) {
  const item = document.createElement('div');
  item.className = 'deadline-item deadline-item--gcal';
  const time = event.isAllDay ? 'celý den'
    : (event.start && event.start.includes('T') ? event.start.slice(11, 16) : event.start || '');
  item.innerHTML = `
    <span style="font-size:14px">🗓</span>
    <div class="deadline-item__text">
      <div style="color:var(--text-secondary);font-style:italic;font-size:13px">${escapeHtml(event.summary)}</div>
      <div class="deadline-item__meta">Google Calendar · ${escapeHtml(time)}</div>
    </div>
    <span class="deadline-item__gcal-label">read-only</span>
  `;
  return item;
}

function getGcalForGroup(groupKey, gcalEvents, today) {
  return gcalEvents.filter(e => {
    if (!e.start) return false;
    const dateStr = e.start.slice(0, 10);
    const days = Math.round((new Date(dateStr + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86_400_000);
    if (groupKey === 'overdue') return days < 0;
    if (groupKey === 'today') return days === 0;
    if (groupKey === 'thisWeek') return days >= 1 && days <= 7;
    if (groupKey === 'thisMonth') return days >= 8 && days <= 30;
    if (groupKey === 'later') return days > 30;
    return false;
  }).map(e => ({ ...e, _isGcal: true }));
}

function mergeByDate(deadliny, gcalEvents) {
  const all = [
    ...deadliny.map(d => ({ ...d, _sortKey: d.date || '9999-99-99', _isGcal: false })),
    ...gcalEvents.map(e => ({ ...e, _sortKey: (e.start || '').slice(0, 10), _isGcal: true })),
  ];
  return all.sort((a, b) => a._sortKey.localeCompare(b._sortKey));
}

async function renderGcalStatus(container, gcalEvents, root) {
  const connected = await window.api.calendar.isConnected().catch(() => false);
  if (connected) {
    container.innerHTML = `
      <div class="gcal-status">
        <span style="font-size:16px">🗓</span>
        <span class="gcal-status__text">Google Calendar propojený · Zobrazeno ${gcalEvents.length} nadcházejících událostí</span>
        <span class="gcal-status__action">Nastavení →</span>
      </div>
    `;
  } else {
    container.innerHTML = `
      <div class="gcal-status">
        <span style="font-size:16px">🗓</span>
        <span class="gcal-status__text">Google Calendar není propojený</span>
        <span class="gcal-status__action" id="gcal-connect">Připojit →</span>
      </div>
    `;
    container.querySelector('#gcal-connect')?.addEventListener('click', async () => {
      try {
        toast('Otevírám prohlížeč…');
        await window.api.calendar.connect();
        toast('Google Calendar propojen ✓');
        renderDeadliny(root);
      } catch (err) {
        alert(err.message === 'NO_CREDENTIALS' ? 'Chybí credentials.json' : err.message);
      }
    });
  }
}

export async function renderDeadliny(root) {
  const { deadliny, storeTasks, config, todayIso } = state;
  const areas = config.areas;

  // Prefer store-backed deadlines (tasks with a deadline field) when available.
  // Fall back to JSON deadlines if the store has no tasks yet.
  // Note: store tasks use `deadline` (date string); JSON deadlines use `date`.
  // We normalise store tasks to the shape expected by the existing render helpers.
  const storeDeadlines = (storeTasks && storeTasks.length > 0)
    ? storeTasks
        .filter(t => t.deadline)
        .map(t => ({
          ...t,
          // JSON deadlines use `date`; store tasks use `deadline` — expose both
          date: t.deadline,
          priority: t.priority || 'normal',
          notes: t.notes || '',
          gcalEventId: t.gcalEventId || null,
        }))
    : null;

  // Effective deadline source: prefer store tasks, fall back to JSON deadlines
  const effectiveDeadliny = storeDeadlines ?? deadliny;

  // Persist sort preference
  let sortMode = localStorage.getItem('deadliny-sort') || 'date';

  // Fetch GCal upcoming events (non-blocking — empty array if not connected)
  let gcalEvents = [];
  try {
    gcalEvents = await window.api.calendar.upcomingEvents(30);
  } catch { /* silent */ }

  const render = () => {
    root.innerHTML = `
      <div style="display:flex;gap:10px;align-items:center;margin-bottom:16px">
        <input class="input" id="d-title-input" placeholder="+ nový deadline…" style="flex:1">
        <div class="prio-picker" id="toolbar-prio">
          <button type="button" class="prio-picker__btn is-active--normal" data-prio="normal">⚪ Norm.</button>
          <button type="button" class="prio-picker__btn" data-prio="high">🟡 Důl.</button>
          <button type="button" class="prio-picker__btn" data-prio="urgent">🔴 Urgent</button>
        </div>
        <button class="btn btn--sm" id="d-add">Přidat</button>
      </div>

      <div style="display:flex;align-items:center;gap:8px;margin-bottom:18px">
        <span style="color:var(--text-muted);font-size:12px">Řadit:</span>
        <div class="sort-toggle">
          <button class="sort-toggle__btn ${sortMode === 'date' ? 'is-active' : ''}" data-sort="date">📅 Datum</button>
          <button class="sort-toggle__btn ${sortMode === 'priority' ? 'is-active' : ''}" data-sort="priority">🔴 Priorita</button>
        </div>
      </div>

      <div id="d-groups"></div>
      <div id="d-gcal-status"></div>
    `;

    // ── Priority picker in toolbar ──
    let toolbarPrio = 'normal';
    const updateToolbarPicker = () => {
      root.querySelectorAll('#toolbar-prio .prio-picker__btn').forEach(btn => {
        const p = btn.dataset.prio;
        btn.className = 'prio-picker__btn' + (p === toolbarPrio ? ` is-active--${p}` : '');
      });
    };
    root.querySelectorAll('#toolbar-prio .prio-picker__btn').forEach(btn => {
      btn.addEventListener('click', () => { toolbarPrio = btn.dataset.prio; updateToolbarPicker(); });
    });

    // ── Sort toggle ──
    root.querySelectorAll('.sort-toggle__btn').forEach(btn => {
      btn.addEventListener('click', () => {
        sortMode = btn.dataset.sort;
        localStorage.setItem('deadliny-sort', sortMode);
        render();
      });
    });

    // ── Add deadline ──
    const titleInput = root.querySelector('#d-title-input');
    const addDeadline = async () => {
      const title = titleInput.value.trim();
      if (!title) return;
      const d = { title, date: '', area: null, notes: '', priority: toolbarPrio };
      await openDeadlineModal(d, areas);
      titleInput.value = '';
      await refreshAll();
      renderDeadliny(root);
    };
    root.querySelector('#d-add').addEventListener('click', addDeadline);
    titleInput.addEventListener('keydown', e => { if (e.key === 'Enter') addDeadline(); });

    // ── Render groups ──
    const container = root.querySelector('#d-groups');

    if (sortMode === 'date') {
      const groups = groupByDate(effectiveDeadliny, todayIso);
      const groupOrder = ['overdue', 'today', 'thisWeek', 'thisMonth', 'later', 'noDate'];
      for (const key of groupOrder) {
        const items = groups[key];
        const gcalForGroup = getGcalForGroup(key, gcalEvents, todayIso);
        if (!items.length && !gcalForGroup.length) continue;

        const section = document.createElement('section');
        section.style.marginBottom = '18px';
        const heading = document.createElement('div');
        heading.className = 'section-label';
        heading.textContent = DATE_GROUP_LABELS[key];
        section.appendChild(heading);

        const list = document.createElement('div');
        list.className = 'deadline-list';

        const merged = mergeByDate(items, gcalForGroup);
        for (const entry of merged) {
          if (entry._isGcal) list.appendChild(renderGcalItem(entry));
          else list.appendChild(renderDeadlineItem(entry, areas, todayIso, root));
        }
        section.appendChild(list);
        container.appendChild(section);
      }
    } else {
      const groups = groupByPriority(effectiveDeadliny, todayIso);
      for (const [key, label] of Object.entries(PRIORITY_GROUP_LABELS)) {
        const items = groups[key];
        if (!items.length) continue;
        const section = document.createElement('section');
        section.style.marginBottom = '18px';
        const heading = document.createElement('div');
        heading.className = 'section-label';
        heading.textContent = label;
        section.appendChild(heading);
        const list = document.createElement('div');
        list.className = 'deadline-list';
        for (const d of items) list.appendChild(renderDeadlineItem(d, areas, todayIso, root));
        section.appendChild(list);
        container.appendChild(section);
      }
    }

    if (!effectiveDeadliny.length && !gcalEvents.length) {
      container.innerHTML = '<div class="empty">Žádné deadliny. Klikni na "+ Přidat".</div>';
    }

    // ── GCal status bar ──
    renderGcalStatus(root.querySelector('#d-gcal-status'), gcalEvents, root);
  };

  render();
}
