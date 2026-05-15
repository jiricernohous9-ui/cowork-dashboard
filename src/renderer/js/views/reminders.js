import { state, refreshAll, subscribe } from '../state.js';
import { openModal } from '../components/modal.js';
import { toast } from '../components/toast.js';

const selectedIds = new Set();

function calcUrgency(deadline, today, thresholds) {
  if (!deadline) return 'none';
  const days = Math.round((new Date(deadline + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86_400_000);
  if (days < 0) return 'overdue';
  if (days <= thresholds.red) return 'red';
  if (days <= thresholds.yellow) return 'yellow';
  if (days <= thresholds.green) return 'green';
  return 'none';
}

function findArea(key, areas) { return areas.find(a => a.key === key); }

function renderCard(r, areas, thresholds, today, selectedIds) {
  const urgency = calcUrgency(r.deadline, today, thresholds);
  const area = findArea(r.area, areas);
  const isDone = r.status === 'done';
  const card = document.createElement('div');
  card.className = 'reminder-card' + (isDone ? ' done' : '');
  card.dataset.id = r.id;
  card.dataset.urgency = urgency;
  card.style.position = 'relative';
  card.innerHTML = `
    ${isDone ? '' : `<input type="checkbox" class="reminder-card__check" data-check-id="${r.id}" ${selectedIds.has(r.id) ? 'checked' : ''}
      style="position:absolute;top:10px;right:10px;width:15px;height:15px;cursor:pointer;accent-color:var(--accent)">`}
    <div class="reminder-card__title" style="padding-right:${isDone ? '0' : '24px'}">${escapeHtml(r.title)}</div>
    <div class="reminder-card__meta">
      <span>${area ? area.label : ''}</span>
      <span>${r.deadline ? formatDeadline(r.deadline, today) : ''}</span>
    </div>
  `;
  return card;
}

function formatDeadline(deadline, today) {
  const days = Math.round((new Date(deadline + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86_400_000);
  if (days === 0) return 'dnes';
  if (days === 1) return 'zítra';
  if (days < 0) return `prošlo o ${-days}d`;
  if (days < 7) return `za ${days}d`;
  return deadline;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

/**
 * @param {object|null} reminder  Existing task object, or null to create a new one.
 * @param {Array}       areas     Config areas list.
 * @param {{ fromStore?: boolean }} [opts]
 *   fromStore=true → save/delete route through window.api.store (markdown vault);
 *   fromStore=false (default) → legacy JSON API.
 */
function openReminderModal(reminder, areas, { fromStore = false } = {}) {
  const isNew = !reminder;
  const r = reminder || { title: '', area: null, deadline: null, status: 'todo', notes: '' };

  const body = document.createElement('div');
  body.innerHTML = `
    <div class="modal__row"><label>Název</label><input class="input" id="m-title" value="${escapeHtml(r.title)}"></div>
    <div class="modal__row"><label>Oblast</label>
      <select class="select" id="m-area">
        <option value="">📌 Bez oblasti</option>
        ${areas.map(a => `<option value="${a.key}" ${a.key === r.area ? 'selected' : ''}>${a.label}</option>`).join('')}
      </select>
    </div>
    <div class="modal__row"><label>Deadline</label><input class="input" type="date" id="m-date" value="${r.deadline || ''}"></div>
    <div class="modal__row"><label>Status</label>
      <select class="select" id="m-status">
        <option value="todo"  ${r.status === 'todo'  ? 'selected' : ''}>📥 To Do</option>
        <option value="doing" ${r.status === 'doing' ? 'selected' : ''}>🔄 Doing</option>
        <option value="done"  ${r.status === 'done'  ? 'selected' : ''}>✅ Done</option>
      </select>
    </div>
    <div class="modal__row"><label>Poznámky</label><textarea class="input" id="m-notes" rows="4">${escapeHtml(r.notes)}</textarea></div>
  `;

  return new Promise((resolve) => {
    openModal({
      title: isNew ? 'Nová reminder' : 'Upravit reminder',
      body,
      submitLabel: isNew ? 'Přidat' : 'Uložit',
      onSubmit: async (modal) => {
        const data = {
          title: modal.querySelector('#m-title').value.trim(),
          area: modal.querySelector('#m-area').value || null,
          deadline: modal.querySelector('#m-date').value || null,
          status: modal.querySelector('#m-status').value,
          notes: modal.querySelector('#m-notes').value,
        };
        if (isNew) {
          const usingStore = fromStore || state.storeEnabled;
          if (usingStore && window.api?.store) {
            await window.api.store.createTask({ ...data, type: 'reminder' });
          } else {
            await window.api.reminders.add(data);
          }
        } else if (fromStore && window.api.store) {
          // Store-backed task — persist changes back to the markdown vault
          await window.api.store.updateTask(r.id, data);
        } else {
          await window.api.reminders.update(r.id, data);
        }
        resolve('saved');
      },
      onDelete: isNew ? null : async () => {
        if (fromStore && window.api.store) {
          await window.api.store.removeTask(r.id);
        } else {
          await window.api.reminders.remove(r.id);
        }
        resolve('deleted');
      },
    });
  });
}

export function renderReminders(root) {
  const { reminders, storeTasks, config, todayIso, filters } = state;
  const areas = config.areas;
  const thresholds = config.urgencyThresholds;

  // Prefer store tasks (markdown-backed) when available; fall back to JSON reminders
  const taskSource = state.storeEnabled ? storeTasks : reminders;

  const filtered = filters.area === 'all'
    ? taskSource
    : taskSource.filter(r => r.area === filters.area);

  root.innerHTML = `
    <div class="kanban">
      <div class="kanban__topbar">
        <input class="input" id="rem-title" placeholder="+ nová reminder (Enter)">
        <select class="select" id="rem-area">
          <option value="">📌 Bez oblasti</option>
          ${areas.map(a => `<option value="${a.key}">${a.label}</option>`).join('')}
        </select>
        <input class="input" type="date" id="rem-date" style="max-width:160px">
        <button class="btn" id="rem-add">Přidat</button>
      </div>
      <div class="kanban__filters" id="rem-filters"></div>
      <div class="kanban__cols">
        <div class="kanban__col" data-status="todo"><div class="kanban__col-header"><span>📥 To Do</span><span class="kanban__col-count" data-count></span></div><div data-list></div></div>
        <div class="kanban__col" data-status="doing"><div class="kanban__col-header"><span>🔄 Doing</span><span class="kanban__col-count" data-count></span></div><div data-list></div></div>
        <div class="kanban__col" data-status="done"><div class="kanban__col-header"><span>✅ Done</span><span class="kanban__col-count" data-count></span></div><div data-list></div></div>
      </div>
      <div id="rem-bulk-bar" style="display:none;position:sticky;bottom:0;background:var(--bg-elevated);border-top:1px solid var(--border);padding:12px 16px;align-items:center;gap:12px">
        <span id="rem-bulk-count" style="color:var(--text-secondary);font-size:13px"></span>
        <button class="btn btn--sm" id="rem-bulk-done">✅ Označit jako hotové</button>
        <button class="btn btn--ghost btn--sm" id="rem-bulk-clear">Zrušit výběr</button>
      </div>
    </div>
  `;

  function updateBulkBar() {
    const bar = root.querySelector('#rem-bulk-bar');
    const countEl = root.querySelector('#rem-bulk-count');
    if (!bar) return;
    if (selectedIds.size > 0) {
      bar.style.display = 'flex';
      countEl.textContent = `${selectedIds.size} vybraných`;
    } else {
      bar.style.display = 'none';
    }
  }

  const filtersEl = root.querySelector('#rem-filters');
  const allChip = document.createElement('span');
  allChip.className = 'chip' + (filters.area === 'all' ? ' is-active' : '');
  allChip.textContent = 'Vše';
  allChip.addEventListener('click', () => { state.filters.area = 'all'; renderReminders(root); });
  filtersEl.appendChild(allChip);
  for (const a of areas) {
    const chip = document.createElement('span');
    chip.className = 'chip' + (filters.area === a.key ? ' is-active' : '');
    chip.textContent = a.label;
    chip.addEventListener('click', () => { state.filters.area = a.key; renderReminders(root); });
    filtersEl.appendChild(chip);
  }

  for (const colEl of root.querySelectorAll('.kanban__col')) {
    const status = colEl.dataset.status;
    let items = filtered.filter(r => r.status === status);
    if (status === 'done') {
      const cutoff = Date.now() - 30 * 86_400_000;
      items = items.filter(r => !r.completedAt || new Date(r.completedAt).getTime() > cutoff);
    }
    items.sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));
    colEl.querySelector('[data-count]').textContent = items.length;
    const list = colEl.querySelector('[data-list]');
    for (const r of items) list.appendChild(renderCard(r, areas, thresholds, todayIso, selectedIds));
  }

  for (const checkbox of root.querySelectorAll('[data-check-id]')) {
    checkbox.addEventListener('click', (e) => {
      e.stopPropagation(); // don't open modal
      const id = checkbox.dataset.checkId;
      if (checkbox.checked) {
        selectedIds.add(id);
      } else {
        selectedIds.delete(id);
      }
      updateBulkBar();
    });
  }

  root.querySelector('#rem-bulk-done')?.addEventListener('click', async () => {
    if (selectedIds.size === 0) return;
    const ids = [...selectedIds];
    try {
      const usingStore = state.storeEnabled;
      await Promise.all(ids.map(id =>
        usingStore
          ? window.api.store.updateTask(id, { status: 'done' })
          : window.api.reminders.update(id, { status: 'done' })
      ));
      selectedIds.clear();
      await refreshAll();
      renderReminders(root);
      toast(`${ids.length} úkolů označeno jako hotové`);
    } catch (err) {
      toast('Chyba: ' + err.message);
    }
  });

  root.querySelector('#rem-bulk-clear')?.addEventListener('click', () => {
    selectedIds.clear();
    renderReminders(root);
  });

  async function addFromForm() {
    const titleEl = root.querySelector('#rem-title');
    const areaEl = root.querySelector('#rem-area');
    const dateEl = root.querySelector('#rem-date');
    const title = titleEl.value.trim();
    if (!title) return;
    try {
      const usingStore = state.storeEnabled;
      if (usingStore && window.api?.store) {
        await window.api.store.createTask({
          title,
          area: areaEl.value || null,
          deadline: dateEl.value || null,
          type: 'reminder',
        });
      } else {
        await window.api.reminders.add({
          title,
          area: areaEl.value || null,
          deadline: dateEl.value || null,
        });
      }
      titleEl.value = '';
      dateEl.value = '';
      await refreshAll();
      renderReminders(root);
      toast('Přidáno');
    } catch (err) {
      alert(err.message);
    }
  }
  root.querySelector('#rem-add').addEventListener('click', addFromForm);
  root.querySelector('#rem-title').addEventListener('keydown', e => {
    if (e.key === 'Enter') addFromForm();
  });

  for (const colEl of root.querySelectorAll('.kanban__col')) {
    const list = colEl.querySelector('[data-list]');
    Sortable.create(list, {
      group: 'kanban',
      animation: 150,
      ghostClass: 'kanban-card--ghost',
      dragClass: 'kanban-card--drag',
      onEnd: async (evt) => {
        const id = evt.item.dataset.id;
        const targetCol = evt.to.closest('.kanban__col');
        if (!targetCol) return; // dropped outside a column — let SortableJS revert
        const newStatus = targetCol.dataset.status;
        if (!newStatus) return; // safety guard
        // Don't call renderReminders() here — it would replace the DOM while
        // SortableJS's 150ms animation is still running, causing cards to snap back.
        // SortableJS already moved the card visually; just persist + update counts.
        try {
          // Match the same source guard used in renderCard / card-click:
          // use store only when storeTasks is actually populated, not just because
          // window.api.store exists — a JSON-backed reminder ID won't exist in the
          // store and the update would silently no-op (data loss).
          const usingStore = state.storeEnabled;
          if (usingStore) {
            await window.api.store.updateTask(id, { status: newStatus });
          } else {
            await window.api.reminders.update(id, { status: newStatus });
          }
          await refreshAll();
          // Update column count badges in-place (no full re-render needed)
          for (const col of root.querySelectorAll('.kanban__col')) {
            col.querySelector('[data-count]').textContent = col.querySelectorAll('.reminder-card').length;
          }
        } catch (err) {
          alert('Chyba: ' + err.message);
          // On error re-render to restore correct visual state
          await refreshAll();
          renderReminders(root);
        }
      },
    });
  }

  for (const cardEl of root.querySelectorAll('.reminder-card')) {
    cardEl.addEventListener('click', async (e) => {
      if (e.target.closest('.sortable-dragging')) return;
      if (e.target.matches('[data-check-id]')) return; // checkbox handled separately
      const id = cardEl.dataset.id;
      // Prefer store tasks (markdown-backed); fall back to JSON reminders
      const usingStore = state.storeEnabled;
      const source = usingStore ? state.storeTasks : state.reminders;
      const r = source.find(x => x.id === id);
      if (!r) return;
      await openReminderModal(r, areas, { fromStore: usingStore });
      await refreshAll();
      renderReminders(root);
    });
  }

  updateBulkBar();
}
