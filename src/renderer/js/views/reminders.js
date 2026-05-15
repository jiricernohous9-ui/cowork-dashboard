import { state, refreshAll, getAreas } from '../state.js';
import { openModal } from '../components/modal.js';
import { toast } from '../components/toast.js';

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

function renderCard(r, areas, thresholds, today) {
  const urgency = calcUrgency(r.deadline, today, thresholds);
  const area = findArea(r.area, areas);
  const isDone = r.status === 'done';
  const card = document.createElement('div');
  card.className = 'reminder-card' + (isDone ? ' done' : '');
  card.dataset.id = r.id;
  card.dataset.urgency = urgency;
  card.innerHTML = `
    <div class="reminder-card__title">${escapeHtml(r.title)}</div>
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
  const [y, m, d] = deadline.split('-');
  return `${d}/${m}/${y}`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

/**
 * @param {object|null} reminder  Existing task object, or null to create a new one.
 * @param {Array}       areas     Config areas list.
 * @param {{ fromStore?: boolean }} [opts]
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
  const areas = getAreas();
  const thresholds = config.urgencyThresholds;

  const taskSource = state.storeEnabled ? storeTasks : reminders;

  const filtered = filters.area === 'all'
    ? taskSource
    : taskSource.filter(r => r.area === filters.area);

  root.innerHTML = `
    <div class="kanban">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
        <div class="kanban__filters" id="rem-filters"></div>
        <button class="btn btn--sm" id="rem-add">+ Nová reminder</button>
      </div>
      <div class="kanban__cols">
        <div class="kanban__col" data-status="todo"><div class="kanban__col-header"><span>📥 To Do</span><span class="kanban__col-count" data-count></span></div><div data-list></div></div>
        <div class="kanban__col" data-status="doing"><div class="kanban__col-header"><span>🔄 Doing</span><span class="kanban__col-count" data-count></span></div><div data-list></div></div>
        <div class="kanban__col" data-status="done"><div class="kanban__col-header"><span>✅ Done</span><span class="kanban__col-count" data-count></span></div><div data-list></div></div>
      </div>
    </div>
  `;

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
      const cutoff = Date.now() - 7 * 86_400_000;
      items = items.filter(r => !r.completedAt || new Date(r.completedAt).getTime() > cutoff);
    }
    items.sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));
    colEl.querySelector('[data-count]').textContent = items.length;
    const list = colEl.querySelector('[data-list]');
    for (const r of items) list.appendChild(renderCard(r, areas, thresholds, todayIso));
  }

  root.querySelector('#rem-add').addEventListener('click', async () => {
    await openReminderModal(null, areas, { fromStore: state.storeEnabled });
    await refreshAll();
    renderReminders(root);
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
        if (!targetCol) return;
        const newStatus = targetCol.dataset.status;
        if (!newStatus) return;
        try {
          const usingStore = state.storeEnabled;
          if (usingStore) {
            await window.api.store.updateTask(id, { status: newStatus });
          } else {
            await window.api.reminders.update(id, { status: newStatus });
          }
          await refreshAll();
          for (const col of root.querySelectorAll('.kanban__col')) {
            col.querySelector('[data-count]').textContent = col.querySelectorAll('.reminder-card').length;
          }
        } catch (err) {
          alert('Chyba: ' + err.message);
          await refreshAll();
          renderReminders(root);
        }
      },
    });
  }

  for (const cardEl of root.querySelectorAll('.reminder-card')) {
    cardEl.addEventListener('click', async (e) => {
      if (e.target.closest('.sortable-dragging')) return;
      const id = cardEl.dataset.id;
      const usingStore = state.storeEnabled;
      const source = usingStore ? state.storeTasks : state.reminders;
      const r = source.find(x => x.id === id);
      if (!r) return;
      await openReminderModal(r, areas, { fromStore: usingStore });
      await refreshAll();
      renderReminders(root);
    });
  }
}
