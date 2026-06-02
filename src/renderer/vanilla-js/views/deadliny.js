import { state, refreshAll, getAreas } from '../state.js';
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
  const [y, m, d] = iso.split('-');
  const dateStr = `${d}/${m}/${y}`;
  if (days < 0) return `prošlo (${dateStr})`;
  if (days === 0) return `dnes`;
  if (days === 1) return `zítra`;
  return dateStr;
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

function openDeadlineModal(deadline, areas, prefill = {}) {
  const isNew = !deadline;
  const d = deadline || { title: '', date: '', area: null, notes: '', priority: 'normal', ...prefill };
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
        const usingStore = state.storeEnabled;
        if (isNew) {
          if (usingStore && window.api?.store) {
            const { id } = await window.api.store.createTask({ ...data, deadline: data.date, type: 'deadline' });
            // Sync to GCal if date set
            if (data.date) {
              try {
                const area = getAreas().find(a => a.key === data.area);
                const gcalId = await window.api.calendar.createDeadlineEvent({
                  id,
                  title: data.title,
                  date: data.date,
                  priority: data.priority,
                  areaLabel: area?.label || '',
                  calendarId: area?.calendarId || 'primary',
                });
                if (gcalId) await window.api.store.updateTask(id, { gcalEventId: gcalId });
              } catch { /* GCal sync failure is non-fatal */ }
            }
          } else {
            const created = await window.api.deadliny.add(data);
            // Sync to GCal if date set
            if (created.date) {
              try {
                const area = getAreas().find(a => a.key === created.area);
                const gcalId = await window.api.calendar.createDeadlineEvent({
                  id: created.id,
                  title: created.title,
                  date: created.date,
                  priority: created.priority,
                  areaLabel: area?.label || '',
                  calendarId: area?.calendarId || 'primary',
                });
                if (gcalId) await window.api.deadliny.update(created.id, { gcalEventId: gcalId });
              } catch { /* GCal sync failure is non-fatal */ }
            }
            // Sync to Google Tasks in background (don't block UI)
            if (window.api.tasks && created) {
              window.api.tasks.syncDeadline(created).catch(() => {});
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
                const area = getAreas().find(a => a.key === data.area);
                const gcalId = await window.api.calendar.createDeadlineEvent({
                  id: d.id,
                  title: data.title,
                  date: data.date,
                  priority: data.priority,
                  areaLabel: area?.label || '',
                  calendarId: area?.calendarId || 'primary',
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
                const area = getAreas().find(a => a.key === data.area);
                const gcalId = await window.api.calendar.createDeadlineEvent({
                  id: d.id,
                  title: data.title,
                  date: data.date,
                  priority: data.priority,
                  areaLabel: area?.label || '',
                  calendarId: area?.calendarId || 'primary',
                });
                if (gcalId) await window.api.deadliny.update(d.id, { gcalEventId: gcalId });
              }
            } catch { /* GCal sync failure is non-fatal */ }
            // Sync to Google Tasks in background (don't block UI)
            if (window.api.tasks) {
              const updated = { ...d, ...data };
              window.api.tasks.syncDeadline(updated).catch(() => {});
            }
          }
        }
        resolve('saved');
      },
      onDelete: isNew ? null : async () => {
        // Delete GCal event if linked
        if (d.gcalEventId) {
          try { await window.api.calendar.deleteDeadlineEvent(d.gcalEventId); } catch { /* silent */ }
        }
        // Unsync from Google Tasks in background
        if (window.api.tasks && d.googleTaskId) {
          window.api.tasks.unsyncDeadline(d.googleTaskId).catch(() => {});
        }
        const usingStore = state.storeEnabled;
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
      ${d.googleTaskId ? '<span class="badge badge--tasks" title="Synced to Google Tasks">✓</span>' : ''}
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

function renderGcalItem(event, onAdd, onDismiss) {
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
    <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
      <button class="btn btn--sm gcal-to-deadline" title="Přidat do deadlinů" style="padding:2px 8px;font-size:13px">+ deadline</button>
      <button class="btn btn--sm gcal-dismiss" title="Skrýt z deadlinů (event zůstane v kalendáři)" style="padding:2px 7px;font-size:14px;opacity:0.55">×</button>
    </div>
  `;
  item.querySelector('.gcal-to-deadline').addEventListener('click', async (e) => {
    e.stopPropagation();
    if (onAdd) await onAdd(event);
  });
  item.querySelector('.gcal-dismiss').addEventListener('click', (e) => {
    e.stopPropagation();
    if (onDismiss) onDismiss(event);
  });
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
  const areas = getAreas();

  // Prefer store-backed deadlines (tasks with a deadline field) when available.
  // Fall back to JSON deadlines if the store has no tasks yet.
  // Note: store tasks use `deadline` (date string); JSON deadlines use `date`.
  // We normalise store tasks to the shape expected by the existing render helpers.
  const storeDeadlines = state.storeEnabled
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

  // Priority filter: 'all' | 'urgent' | 'high' | 'normal'
  let prioFilter = localStorage.getItem('deadliny-prio-filter') || 'all';

  // Fetch GCal upcoming events, filtering out user-dismissed ones
  const dismissedGcalIds = new Set(
    JSON.parse(localStorage.getItem('dismissed-gcal-ids') || '[]')
  );
  let gcalEvents = [];
  try {
    const all = await window.api.calendar.upcomingEvents(30);
    gcalEvents = all.filter(e => !dismissedGcalIds.has(e.id));
  } catch { /* silent */ }

  // Convert a GCal event to a new local deadline (opens pre-filled modal)
  const onAddGcal = async (event) => {
    const dateStr = (event.start || '').slice(0, 10);
    const result = await openDeadlineModal(null, areas, {
      title: event.summary || '',
      date:  dateStr,
    });
    if (result !== 'saved') return;
    await refreshAll();
    renderDeadliny(root);
  };

  // Dismiss a GCal event from the deadlines view (event stays in Google Calendar)
  const onDismissGcal = (event) => {
    const ids = JSON.parse(localStorage.getItem('dismissed-gcal-ids') || '[]');
    if (!ids.includes(event.id)) ids.push(event.id);
    localStorage.setItem('dismissed-gcal-ids', JSON.stringify(ids));
    dismissedGcalIds.add(event.id);
    render();
  };

  const render = () => {
    // Count items per priority for chip badges
    const counts = { urgent: 0, high: 0, normal: 0 };
    for (const d of effectiveDeadliny) counts[d.priority || 'normal']++;

    root.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
        <div class="kanban__filters" id="d-prio-filters" style="margin-bottom:0">
          <span class="chip ${prioFilter === 'all' ? 'is-active' : ''}" data-prio-filter="all">Vše</span>
          <span class="chip ${prioFilter === 'urgent' ? 'is-active' : ''}" data-prio-filter="urgent">🔴 Urgent${counts.urgent ? ` <b>${counts.urgent}</b>` : ''}</span>
          <span class="chip ${prioFilter === 'high' ? 'is-active' : ''}" data-prio-filter="high">🟡 Důl.${counts.high ? ` <b>${counts.high}</b>` : ''}</span>
          <span class="chip ${prioFilter === 'normal' ? 'is-active' : ''}" data-prio-filter="normal">⚪ Norm.${counts.normal ? ` <b>${counts.normal}</b>` : ''}</span>
        </div>
        <button class="btn btn--sm" id="d-add">+ Nový deadline</button>
      </div>

      <div id="d-groups"></div>
      <div id="d-gcal-status"></div>
    `;

    // ── Priority filter chips ──
    root.querySelectorAll('[data-prio-filter]').forEach(chip => {
      chip.addEventListener('click', () => {
        prioFilter = chip.dataset.prioFilter;
        localStorage.setItem('deadliny-prio-filter', prioFilter);
        render();
      });
    });

    // ── Add deadline — button opens modal with all fields ──
    root.querySelector('#d-add').addEventListener('click', async () => {
      await openDeadlineModal(null, areas);
      await refreshAll();
      renderDeadliny(root);
    });

    // ── Apply area filter (from sidebar) ──
    const areaFilter = state.filters?.area;
    const areaFiltered = !areaFilter || areaFilter === 'all'
      ? effectiveDeadliny
      : effectiveDeadliny.filter(d => d.area === areaFilter);

    // ── Apply priority filter ──
    const filtered = prioFilter === 'all'
      ? areaFiltered
      : areaFiltered.filter(d => (d.priority || 'normal') === prioFilter);

    // ── Render groups (always by date) ──
    const container = root.querySelector('#d-groups');
    const groups = groupByDate(filtered, todayIso);
    const groupOrder = ['overdue', 'today', 'thisWeek', 'thisMonth', 'later', 'noDate'];

    // GCal events only shown when filter is 'all'
    const visibleGcal = prioFilter === 'all' ? gcalEvents : [];

    for (const key of groupOrder) {
      const items = groups[key];
      const gcalForGroup = getGcalForGroup(key, visibleGcal, todayIso);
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
        if (entry._isGcal) list.appendChild(renderGcalItem(entry, onAddGcal, onDismissGcal));
        else list.appendChild(renderDeadlineItem(entry, areas, todayIso, root));
      }
      section.appendChild(list);
      container.appendChild(section);
    }

    if (!filtered.length && !visibleGcal.length) {
      container.innerHTML = prioFilter === 'all'
        ? '<div class="empty">Žádné deadliny. Klikni na "+ Přidat".</div>'
        : `<div class="empty">Žádné deadliny s touto prioritou.</div>`;
    }

    // ── GCal status bar ──
    renderGcalStatus(root.querySelector('#d-gcal-status'), gcalEvents, root);
  };

  render();
}
