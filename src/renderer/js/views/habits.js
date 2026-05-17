import { state } from '../state.js';
import { openModal } from '../components/modal.js';

const COLORS = ['#30d158', '#0a84ff', '#ff9f0a', '#ff453a', '#bf5af2', '#64d2ff', '#ffd60a', '#ff6b6b'];

const TIME_OF_DAY_ORDER = ['morning', 'afternoon', 'evening', 'none'];
const TIME_LABELS = { morning: 'RÁNO', afternoon: 'ODPOLEDNE', evening: 'VEČER', none: 'OSTATNÍ' };

// ── Helpers ──────────────────────────────────────────────────────────────────

function esc(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function genId() {
  return `hab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function prevDay(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

function daysAgo(dateStr, n) {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

// ── Streak calculation ────────────────────────────────────────────────────────

function calcStreak(habit, log, todayIso) {
  if (habit.frequency?.type === 'weekly') {
    return calcWeeklyStreak(habit, log, todayIso);
  }
  return calcDailyStreak(habit, log, todayIso);
}

function calcDailyStreak(habit, log, todayIso) {
  const allowance = habit.skipAllowance ?? 1;
  let streak = 0;
  let skipsUsed = 0;

  const todayEntry = log[todayIso]?.[habit.id];
  let date = todayEntry?.status === 'done' ? todayIso : prevDay(todayIso);

  for (let i = 0; i < 400; i++) {
    const entry = log[date]?.[habit.id];
    const status = entry?.status;

    if (!status || status === 'missed') break;

    if (status === 'done') {
      streak++;
      skipsUsed = 0;
    } else if (status === 'skipped') {
      if (skipsUsed < allowance) {
        skipsUsed++;
        streak++;
      } else {
        break;
      }
    }
    // 'paused' — skip day silently

    date = prevDay(date);
  }
  return streak;
}

function calcWeeklyStreak(habit, log, todayIso) {
  const weekGoal = habit.frequency?.goal ?? 1;
  let streak = 0;

  function weekStart(dateStr) {
    const d = new Date(dateStr + 'T12:00:00');
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    return d.toISOString().slice(0, 10);
  }

  let ws = weekStart(todayIso);

  for (let w = 0; w < 52; w++) {
    let doneCount = 0;
    for (let d = 0; d < 7; d++) {
      const ds = daysAgo(ws, -d);
      const entry = log[ds]?.[habit.id];
      if (entry?.status === 'done') doneCount++;
    }
    if (doneCount >= weekGoal) {
      streak++;
    } else if (ws < todayIso) {
      break;
    }
    const prev = new Date(ws + 'T12:00:00');
    prev.setDate(prev.getDate() - 7);
    ws = prev.toISOString().slice(0, 10);
  }
  return streak;
}

function calcRecord(habit, log) {
  let best = 0;
  let cur = 0;
  const sorted = Object.keys(log).sort();

  for (const date of sorted) {
    const status = log[date]?.[habit.id]?.status;
    if (status === 'done') {
      cur++;
      best = Math.max(best, cur);
    } else if (status === 'skipped' || status === 'paused') {
      // don't break streak for skipped/paused in record calc
    } else {
      cur = 0;
    }
  }
  return best;
}

function _countThisWeek(habit, log, todayIso) {
  let count = 0;
  for (let i = 0; i < 7; i++) {
    const date = daysAgo(todayIso, i);
    if (log[date]?.[habit.id]?.status === 'done') count++;
  }
  return count;
}

// ── Mini 7-day bars ───────────────────────────────────────────────────────────

function renderMiniBars(habit, log, todayIso) {
  const bars = document.createElement('div');
  bars.className = 'habits-row__bars';

  for (let i = 6; i >= 0; i--) {
    const date = daysAgo(todayIso, i);
    const entry = log[date]?.[habit.id];
    const status = entry?.status;

    const bar = document.createElement('div');
    bar.className = 'habits-row__bar';
    bar.style.height = Math.max(4, 14 - i * 1.5) + 'px';

    if (status === 'done') {
      bar.style.background = habit.color || '#30d158';
    } else if (status === 'skipped' || status === 'paused') {
      bar.style.background = '#ff9f0a66';
    } else if (status === 'missed') {
      bar.style.background = '#ff453a55';
    } else {
      bar.style.background = 'var(--border-item)';
    }

    bars.appendChild(bar);
  }
  return bars;
}

// ── Milestone badge ───────────────────────────────────────────────────────────

function getMilestoneBadge(streak) {
  if (streak >= 100) return '🏅 100 dní';
  if (streak >= 30)  return '🏅 30 dní';
  if (streak >= 7)   return '🏅 7 dní';
  return null;
}

// ── Today tab ────────────────────────────────────────────────────────────────

async function reloadAndRenderToday(container, todayIso) {
  const { habits: h, log: l } = await window.api.habits.getAll();
  state.habits    = h;
  state.habitsLog = l;
  renderToday(container, h.filter(x => !x.archivedAt), l, todayIso);
}

function renderToday(container, habits, log, todayIso) {
  container.innerHTML = '';

  const active = habits.filter(h => !h.archivedAt);
  const doneToday = active.filter(h => log[todayIso]?.[h.id]?.status === 'done').length;

  // Header
  const header = document.createElement('div');
  header.className = 'habits-header';

  const dateEl = document.createElement('div');
  dateEl.className = 'habits-header__date';
  const now = new Date();
  const dayNames = ['Neděle', 'Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota'];
  const monthNames = ['ledna', 'února', 'března', 'dubna', 'května', 'června', 'července', 'srpna', 'září', 'října', 'listopadu', 'prosince'];
  dateEl.textContent = `${dayNames[now.getDay()]} ${now.getDate()}. ${monthNames[now.getMonth()]}`;

  const addBtn = document.createElement('button');
  addBtn.className = 'btn btn--sm habits-header__add';
  addBtn.textContent = '+ Přidat habit';
  addBtn.addEventListener('click', () => openHabitModal(null, container, state.habits, log, todayIso));

  header.appendChild(dateEl);
  header.appendChild(addBtn);
  container.appendChild(header);

  // Score bar
  const score = document.createElement('div');
  score.className = 'habits-score';
  const pct = active.length ? Math.round((doneToday / active.length) * 100) : 0;
  score.innerHTML = `
    <div class="habits-score__label">${doneToday} / ${active.length} habitů splněno dnes</div>
    <div class="habits-score__bar"><div class="habits-score__fill" style="width:${pct}%"></div></div>
  `;
  container.appendChild(score);

  if (!active.length) {
    const empty = document.createElement('p');
    empty.style.cssText = 'color:var(--text-muted);font-size:13px;padding-top:20px';
    empty.textContent = 'Žádné habity. Přidej svůj první habit výše.';
    container.appendChild(empty);
    return;
  }

  const useGroups = active.some(h => h.timeOfDay && h.timeOfDay !== 'none');
  const sorted = [...active].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  const listEl = document.createElement('div');
  listEl.id = 'habits-sortable-list';

  if (useGroups) {
    const grouped = {};
    for (const tod of TIME_OF_DAY_ORDER) grouped[tod] = [];
    for (const h of sorted) grouped[h.timeOfDay || 'none'].push(h);

    for (const tod of TIME_OF_DAY_ORDER) {
      if (!grouped[tod].length) continue;
      const labelEl = document.createElement('div');
      labelEl.className = 'habits-section-label';
      labelEl.textContent = TIME_LABELS[tod];
      listEl.appendChild(labelEl);
      for (const h of grouped[tod]) {
        listEl.appendChild(buildHabitRow(h, log, todayIso, container));
      }
    }
  } else {
    for (const h of sorted) {
      listEl.appendChild(buildHabitRow(h, log, todayIso, container));
    }
  }

  container.appendChild(listEl);

  // Drag & drop reorder
  if (typeof Sortable !== 'undefined') {
    Sortable.create(listEl, {
      animation: 150,
      filter: '.habits-section-label',
      ghostClass: 'kanban-card--ghost',
      onEnd: async () => {
        const ids = [...listEl.querySelectorAll('.habits-row')].map(el => el.dataset.id);
        await window.api.habits.reorder(ids).catch(err => console.warn('[Habits] reorder failed:', err));
        const activeH = (state.habits || []).filter(h => !h.archivedAt);
        for (const h of activeH) {
          const idx = ids.indexOf(h.id);
          if (idx !== -1) h.order = idx;
        }
      },
    });
  }
}

function buildHabitRow(habit, log, todayIso, container) {
  const entry  = log[todayIso]?.[habit.id];
  const status = entry?.status ?? null;
  const streak = calcStreak(habit, log, todayIso);
  const record = calcRecord(habit, log);
  const milestone = getMilestoneBadge(streak);

  const row = document.createElement('div');
  row.className = 'habits-row';
  row.dataset.id = habit.id;

  // ── Check button or counter ────────────────────────────────────
  if (habit.type === 'counter') {
    const value  = typeof entry?.value === 'number' ? entry.value : 0;
    const goal   = habit.goal ?? 1;
    const isDone = value >= goal;

    const counterWrap = document.createElement('div');
    counterWrap.className = 'habits-row__counter';

    const val = document.createElement('div');
    val.className = 'habits-row__counter-val';
    val.textContent = `${value}/${goal}`;

    const btn = document.createElement('button');
    btn.className = 'habits-row__counter-btn';
    btn.textContent = '+';
    btn.disabled = isDone;
    btn.addEventListener('click', async () => {
      const newVal    = Math.min(value + 1, goal);
      const newStatus = newVal >= goal ? 'done' : null;
      await window.api.habits.saveLogEntry(todayIso, habit.id, {
        status: newStatus,
        value:  newVal,
        note:   entry?.note ?? '',
      });
      await reloadAndRenderToday(container, todayIso);
    });

    counterWrap.appendChild(val);
    counterWrap.appendChild(btn);
    row.appendChild(counterWrap);
  } else {
    const check = document.createElement('button');
    check.className = 'habits-row__check';
    if (status === 'done')    { check.classList.add('is-done');    check.textContent = '✓'; }
    if (status === 'skipped') { check.classList.add('is-skipped'); check.textContent = '⏸'; }
    if (status === 'paused')  { check.classList.add('is-paused');  check.textContent = '💤'; }

    check.addEventListener('click', async () => {
      if (status === 'paused') return;
      const newStatus = status === 'done' ? 'missed' : 'done';
      await window.api.habits.saveLogEntry(todayIso, habit.id, { status: newStatus, value: null, note: entry?.note ?? '' });
      await reloadAndRenderToday(container, todayIso);
    });

    let pressTimer = null;
    check.addEventListener('mousedown', () => {
      pressTimer = setTimeout(() => openNotePopover(check, habit, entry, todayIso, container), 600);
    });
    check.addEventListener('mouseup',    () => clearTimeout(pressTimer));
    check.addEventListener('mouseleave', () => clearTimeout(pressTimer));
    check.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openNotePopover(check, habit, entry, todayIso, container);
    });

    row.appendChild(check);
  }

  // ── Dot ───────────────────────────────────────────────────────
  const dot = document.createElement('span');
  dot.className = 'habits-row__dot';
  dot.style.background = habit.color || '#30d158';
  row.appendChild(dot);

  // ── Content ───────────────────────────────────────────────────
  const content = document.createElement('div');
  content.className = 'habits-row__content';

  const nameEl = document.createElement('div');
  nameEl.className = 'habits-row__name' + (status === 'done' ? ' is-done' : '');
  nameEl.textContent = `${habit.icon || ''} ${habit.name}`.trim();
  if (milestone) {
    const badge = document.createElement('span');
    badge.className = 'habits-row__milestone';
    badge.textContent = ' ' + milestone;
    nameEl.appendChild(badge);
  }

  const sub = document.createElement('div');
  sub.className = 'habits-row__sub';
  if (streak > 0) {
    const weekDone  = _countThisWeek(habit, log, todayIso);
    const weekTotal = habit.frequency?.type === 'weekly' ? (habit.frequency.goal ?? 1) : 7;
    sub.textContent = `🔥 ${streak} v řadě · rekord: ${record} · ${weekDone}/${weekTotal} týden`;
  } else {
    sub.textContent = 'Začni dnes!';
  }

  content.appendChild(nameEl);
  content.appendChild(sub);
  row.appendChild(content);

  // ── Mini bars ─────────────────────────────────────────────────
  row.appendChild(renderMiniBars(habit, log, todayIso));

  // ── Skip button ───────────────────────────────────────────────
  const skip = document.createElement('button');
  skip.className = 'habits-row__skip' + (status === 'skipped' ? ' is-used' : '');
  skip.title = 'Přeskočit dnes';
  skip.textContent = '⏸';

  skip.addEventListener('click', async () => {
    if (status === 'skipped') return;
    await window.api.habits.saveLogEntry(todayIso, habit.id, { status: 'skipped', value: null, note: '' });
    await reloadAndRenderToday(container, todayIso);
  });

  row.appendChild(skip);

  // Double-click name to edit
  nameEl.addEventListener('dblclick', () => openHabitModal(habit, container, state.habits, log, todayIso));

  return row;
}

// ── Note popover ──────────────────────────────────────────────────────────────

function openNotePopover(anchorEl, habit, entry, todayIso, container) {
  document.querySelectorAll('.habits-note-popover').forEach(el => el.remove());

  const pop = document.createElement('div');
  pop.className = 'habits-note-popover';

  const ta = document.createElement('textarea');
  ta.rows = 3;
  ta.placeholder = 'Přidat poznámku…';
  ta.value = entry?.note ?? '';

  const actions = document.createElement('div');
  actions.className = 'habits-note-popover__actions';

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'btn btn--sm';
  cancelBtn.style.cssText = 'background:none;border:1px solid var(--border-item);color:var(--text-muted)';
  cancelBtn.textContent = 'Zrušit';
  cancelBtn.addEventListener('click', () => pop.remove());

  const saveBtn = document.createElement('button');
  saveBtn.className = 'btn btn--sm';
  saveBtn.textContent = 'Uložit';
  saveBtn.addEventListener('click', async () => {
    await window.api.habits.saveLogEntry(todayIso, habit.id, {
      status: entry?.status ?? 'done',
      value:  entry?.value  ?? null,
      note:   ta.value.trim(),
    });
    pop.remove();
    await reloadAndRenderToday(container, todayIso);
  });

  actions.appendChild(cancelBtn);
  actions.appendChild(saveBtn);
  pop.appendChild(ta);
  pop.appendChild(actions);

  const rect = anchorEl.getBoundingClientRect();
  pop.style.top  = (rect.bottom + 6) + 'px';
  pop.style.left = Math.max(8, rect.left - 80) + 'px';

  document.body.appendChild(pop);
  ta.focus();

  const dismiss = (e) => {
    if (!pop.contains(e.target)) {
      pop.remove();
      document.removeEventListener('mousedown', dismiss);
    }
  };
  setTimeout(() => document.addEventListener('mousedown', dismiss), 50);
}

// ── Stats tab ─────────────────────────────────────────────────────────────────

function renderStats(container, habits, log, todayIso) {
  container.innerHTML = '';

  const active = habits.filter(h => !h.archivedAt);
  if (!active.length) {
    const empty = document.createElement('p');
    empty.style.cssText = 'color:var(--text-muted);font-size:13px;padding-top:20px';
    empty.textContent = 'Žádné habity.';
    container.appendChild(empty);
    return;
  }

  // Summary bar
  let totalRate = 0;
  let bestStreak = 0;
  for (const h of active) {
    const streak = calcStreak(h, log, todayIso);
    bestStreak = Math.max(bestStreak, streak);
    let done = 0;
    for (let i = 0; i < 30; i++) {
      if (log[daysAgo(todayIso, i)]?.[h.id]?.status === 'done') done++;
    }
    totalRate += done / 30;
  }
  const avgRate = Math.round((totalRate / active.length) * 100);

  const summary = document.createElement('div');
  summary.className = 'habits-stats-summary';
  summary.innerHTML = `
    <div class="habits-stats-summary__item">
      <div class="habits-stats-summary__val">${active.length}</div>
      <div class="habits-stats-summary__label">aktivní habity</div>
    </div>
    <div class="habits-stats-summary__item">
      <div class="habits-stats-summary__val">${avgRate}%</div>
      <div class="habits-stats-summary__label">průměr 30 dní</div>
    </div>
    <div class="habits-stats-summary__item">
      <div class="habits-stats-summary__val">${bestStreak}</div>
      <div class="habits-stats-summary__label">nejdelší série</div>
    </div>
  `;
  container.appendChild(summary);

  const sorted = [...active].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  for (const habit of sorted) {
    container.appendChild(buildStatBlock(habit, log, todayIso));
  }
}

function _heatColor(status, habitColor) {
  if (status === 'done')    return habitColor || '#30d158';
  if (status === 'skipped') return '#ff9f0a55';
  if (status === 'missed')  return '#ff453a44';
  return 'var(--border-item)';
}

function buildStatBlock(habit, log, todayIso) {
  const streak = calcStreak(habit, log, todayIso);
  let done30 = 0;
  for (let i = 0; i < 30; i++) {
    if (log[daysAgo(todayIso, i)]?.[habit.id]?.status === 'done') done30++;
  }
  const rate30 = Math.round((done30 / 30) * 100);

  const block = document.createElement('div');
  block.className = 'habits-stat';

  const header = document.createElement('div');
  header.className = 'habits-stat__header';

  const toggle = document.createElement('span');
  toggle.className = 'habits-stat__toggle';
  toggle.textContent = '▶';

  const dot = document.createElement('span');
  dot.className = 'habits-stat__dot';
  dot.style.background = habit.color || '#30d158';

  const name = document.createElement('span');
  name.className = 'habits-stat__name';
  name.textContent = `${habit.icon || ''} ${habit.name}`.trim();

  const streakEl = document.createElement('span');
  streakEl.className = 'habits-stat__streak';
  streakEl.textContent = streak > 0 ? `🔥 ${streak}` : '—';

  const miniHeat = document.createElement('div');
  miniHeat.className = 'habits-stat__mini-heat';
  for (let i = 13; i >= 0; i--) {
    const d = daysAgo(todayIso, i);
    const s = log[d]?.[habit.id]?.status;
    const cell = document.createElement('div');
    cell.className = 'habits-stat__mini-cell';
    cell.style.background = _heatColor(s, habit.color);
    miniHeat.appendChild(cell);
  }

  const rateEl = document.createElement('span');
  rateEl.className = 'habits-stat__rate';
  rateEl.textContent = `${rate30}%`;

  header.appendChild(toggle);
  header.appendChild(dot);
  header.appendChild(name);
  header.appendChild(streakEl);
  header.appendChild(miniHeat);
  header.appendChild(rateEl);

  const body = document.createElement('div');
  body.className = 'habits-stat__body';
  body.style.display = 'none';
  body.appendChild(buildHeatmap(habit, log, todayIso));

  header.addEventListener('click', () => {
    const isOpen = body.style.display !== 'none';
    body.style.display = isOpen ? 'none' : 'block';
    toggle.classList.toggle('is-open', !isOpen);
  });

  block.appendChild(header);
  block.appendChild(body);
  return block;
}

function buildHeatmap(habit, log, todayIso) {
  const heatmap = document.createElement('div');
  heatmap.className = 'habits-heatmap';

  const dayLabels = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];

  // Build rows indexed by day-of-week (0=Mon, 6=Sun)
  const rows = Array.from({ length: 7 }, () => []);

  for (let i = 89; i >= 0; i--) {
    const date = daysAgo(todayIso, i);
    const d = new Date(date + 'T12:00:00');
    const dayOfWeek = (d.getDay() + 6) % 7;
    rows[dayOfWeek].push(date);
  }

  const maxLen = Math.max(...rows.map(r => r.length));
  for (const row of rows) {
    while (row.length < maxLen) row.unshift(null);
  }

  for (let d = 0; d < 7; d++) {
    const rowEl = document.createElement('div');
    rowEl.className = 'habits-heatmap__row';

    const dayLabel = document.createElement('span');
    dayLabel.className = 'habits-heatmap__day-label';
    dayLabel.textContent = d % 2 === 0 ? dayLabels[d] : '';
    rowEl.appendChild(dayLabel);

    for (const date of rows[d]) {
      const cell = document.createElement('div');
      cell.className = 'habits-heatmap__cell';
      if (!date) {
        cell.style.background = 'transparent';
      } else {
        const status = log[date]?.[habit.id]?.status;
        cell.style.background = _heatColor(status, habit.color);
        cell.title = date;
      }
      rowEl.appendChild(cell);
    }

    heatmap.appendChild(rowEl);
  }

  return heatmap;
}

// ── Add/Edit Modal ────────────────────────────────────────────────────────────

function openHabitModal(habit, container, allHabits, log, todayIso) {
  const isNew = !habit;
  const h = habit || {
    id: genId(),
    name: '',
    icon: '',
    color: COLORS[0],
    type: 'boolean',
    goal: null,
    frequency: { type: 'daily' },
    skipAllowance: 1,
    timeOfDay: 'none',
    category: '',
    reminderEnabled: false,
    reminderTime: null,
    order: (allHabits || []).filter(x => !x.archivedAt).length,
    archivedAt: null,
  };

  let selectedColor = h.color || COLORS[0];

  const body = document.createElement('div');
  body.className = 'habits-modal-form';
  body.innerHTML = `
    <div class="habits-modal-row" style="flex-direction:row;gap:10px;align-items:flex-end">
      <div style="flex-shrink:0">
        <label>Ikona</label>
        <input class="input" id="hm-icon" value="${esc(h.icon || '')}" placeholder="💪" style="width:60px">
      </div>
      <div style="flex:1">
        <label>Název</label>
        <input class="input" id="hm-name" value="${esc(h.name)}" placeholder="Posilování">
      </div>
    </div>
    <div class="habits-modal-row">
      <label>Typ</label>
      <div class="habits-radio-group">
        <label class="habits-radio-option"><input type="radio" name="hm-type" value="boolean" ${h.type !== 'counter' ? 'checked' : ''}> Ano/ne</label>
        <label class="habits-radio-option"><input type="radio" name="hm-type" value="counter" ${h.type === 'counter' ? 'checked' : ''}> Počítadlo</label>
      </div>
    </div>
    <div class="habits-modal-row" id="hm-goal-row" style="${h.type === 'counter' ? '' : 'display:none'}">
      <label>Cíl (počet)</label>
      <input class="input" type="number" id="hm-goal" value="${h.goal ?? 8}" min="1" max="100" style="width:80px">
    </div>
    <div class="habits-modal-row">
      <label>Frekvence</label>
      <div class="habits-radio-group">
        <label class="habits-radio-option"><input type="radio" name="hm-freq" value="daily"  ${h.frequency?.type !== 'weekly' ? 'checked' : ''}> Každý den</label>
        <label class="habits-radio-option"><input type="radio" name="hm-freq" value="weekly" ${h.frequency?.type === 'weekly' ? 'checked' : ''}> ×&nbsp;týdně</label>
        <input class="input" type="number" id="hm-freq-n" value="${h.frequency?.goal ?? 3}" min="1" max="6" style="width:55px;${h.frequency?.type === 'weekly' ? '' : 'display:none'}">
      </div>
    </div>
    <div class="habits-modal-row">
      <label>Přeskočení (dní bez ztráty série)</label>
      <div class="habits-radio-group">
        <label class="habits-radio-option"><input type="radio" name="hm-skip" value="0" ${(h.skipAllowance ?? 1) === 0 ? 'checked' : ''}> 0</label>
        <label class="habits-radio-option"><input type="radio" name="hm-skip" value="1" ${(h.skipAllowance ?? 1) === 1 ? 'checked' : ''}> 1</label>
        <label class="habits-radio-option"><input type="radio" name="hm-skip" value="2" ${(h.skipAllowance ?? 1) === 2 ? 'checked' : ''}> 2</label>
      </div>
    </div>
    <div class="habits-modal-row">
      <label>Barva</label>
      <div class="habits-color-swatches" id="hm-colors">
        ${COLORS.map(c => `<div class="habits-color-swatch${c === selectedColor ? ' is-selected' : ''}" data-color="${c}" style="background:${c}"></div>`).join('')}
      </div>
    </div>
    <div class="habits-modal-row">
      <label>Čas dne</label>
      <div class="habits-radio-group">
        <label class="habits-radio-option"><input type="radio" name="hm-tod" value="morning"   ${h.timeOfDay === 'morning'   ? 'checked' : ''}> Ráno</label>
        <label class="habits-radio-option"><input type="radio" name="hm-tod" value="afternoon" ${h.timeOfDay === 'afternoon' ? 'checked' : ''}> Odpoledne</label>
        <label class="habits-radio-option"><input type="radio" name="hm-tod" value="evening"   ${h.timeOfDay === 'evening'   ? 'checked' : ''}> Večer</label>
        <label class="habits-radio-option"><input type="radio" name="hm-tod" value="none"      ${(!h.timeOfDay || h.timeOfDay === 'none') ? 'checked' : ''}> Žádný</label>
      </div>
    </div>
    <div class="habits-modal-row">
      <label>Kategorie</label>
      <input class="input" id="hm-cat" value="${esc(h.category || '')}" placeholder="Zdraví">
    </div>
    <div class="habits-modal-row">
      <label>Připomínka</label>
      <div class="habits-time-row">
        <input type="checkbox" id="hm-remind" ${h.reminderEnabled ? 'checked' : ''}>
        <input class="input" type="time" id="hm-remind-time" value="${h.reminderTime || '08:00'}" style="${h.reminderEnabled ? '' : 'display:none'}">
      </div>
    </div>
    ${!isNew ? '<button class="habits-danger-btn" id="hm-archive">Archivovat habit</button>' : ''}
  `;

  // Dynamic show/hide
  body.querySelector('[name="hm-type"][value="counter"]').addEventListener('change', () => {
    body.querySelector('#hm-goal-row').style.display = '';
  });
  body.querySelector('[name="hm-type"][value="boolean"]').addEventListener('change', () => {
    body.querySelector('#hm-goal-row').style.display = 'none';
  });
  body.querySelector('[name="hm-freq"][value="weekly"]').addEventListener('change', () => {
    body.querySelector('#hm-freq-n').style.display = '';
  });
  body.querySelector('[name="hm-freq"][value="daily"]').addEventListener('change', () => {
    body.querySelector('#hm-freq-n').style.display = 'none';
  });
  body.querySelector('#hm-remind').addEventListener('change', function () {
    body.querySelector('#hm-remind-time').style.display = this.checked ? '' : 'none';
  });
  for (const swatch of body.querySelectorAll('.habits-color-swatch')) {
    swatch.addEventListener('click', () => {
      body.querySelectorAll('.habits-color-swatch').forEach(s => s.classList.remove('is-selected'));
      swatch.classList.add('is-selected');
      selectedColor = swatch.dataset.color;
    });
  }

  if (!isNew) {
    body.querySelector('#hm-archive').addEventListener('click', async () => {
      await window.api.habits.deleteHabit(h.id);
      document.querySelector('.modal')?.remove();
      await reloadAndRenderToday(container, todayIso);
    });
  }

  openModal({
    title: isNew ? 'Nový habit' : 'Upravit habit',
    body,
    submitLabel: isNew ? 'Přidat' : 'Uložit',
    onSubmit: async () => {
      const name = body.querySelector('#hm-name').value.trim();
      if (!name) return;

      const typeVal  = body.querySelector('[name="hm-type"]:checked').value;
      const freqVal  = body.querySelector('[name="hm-freq"]:checked').value;
      const skipVal  = parseInt(body.querySelector('[name="hm-skip"]:checked').value, 10);
      const todVal   = body.querySelector('[name="hm-tod"]:checked').value;
      const remindOn = body.querySelector('#hm-remind').checked;

      const updated = {
        ...h,
        name,
        icon:      body.querySelector('#hm-icon').value.trim(),
        color:     selectedColor,
        type:      typeVal,
        goal:      typeVal === 'counter' ? (parseInt(body.querySelector('#hm-goal').value, 10) || 1) : null,
        frequency: freqVal === 'weekly'
          ? { type: 'weekly', goal: parseInt(body.querySelector('#hm-freq-n').value, 10) || 3 }
          : { type: 'daily' },
        skipAllowance:   skipVal,
        timeOfDay:       todVal,
        category:        body.querySelector('#hm-cat').value.trim(),
        reminderEnabled: remindOn,
        reminderTime:    remindOn ? body.querySelector('#hm-remind-time').value : null,
      };

      const current = state.habits || [];
      const newList = isNew
        ? [...current, updated]
        : current.map(x => x.id === updated.id ? updated : x);

      await window.api.habits.saveHabits(newList);
      document.querySelector('.modal')?.remove();
      await reloadAndRenderToday(container, todayIso);
    },
  });
}

// ── Main export ───────────────────────────────────────────────────────────────

export function renderHabits(root) {
  const habits   = state.habits   || [];
  const log      = state.habitsLog || {};
  const todayIso = state.todayIso;

  root.innerHTML = '';

  const view = document.createElement('div');
  view.className = 'habits-view';

  // Tab bar
  const tabs = document.createElement('div');
  tabs.className = 'habits-tabs';

  const tabDnes  = document.createElement('button');
  tabDnes.className   = 'habits-tab is-active';
  tabDnes.textContent = 'Dnes';

  const tabStats = document.createElement('button');
  tabStats.className   = 'habits-tab';
  tabStats.textContent = 'Statistiky';

  tabs.appendChild(tabDnes);
  tabs.appendChild(tabStats);
  view.appendChild(tabs);

  const body = document.createElement('div');
  body.className = 'habits-body';
  view.appendChild(body);

  const activeHabits = habits.filter(h => !h.archivedAt);

  const showToday = () => {
    tabDnes.classList.add('is-active');
    tabStats.classList.remove('is-active');
    renderToday(body, activeHabits, log, todayIso);
  };

  const showStats = () => {
    tabStats.classList.add('is-active');
    tabDnes.classList.remove('is-active');
    renderStats(body, activeHabits, log, todayIso);
  };

  tabDnes.addEventListener('click',  showToday);
  tabStats.addEventListener('click', showStats);

  showToday();
  root.appendChild(view);
}
