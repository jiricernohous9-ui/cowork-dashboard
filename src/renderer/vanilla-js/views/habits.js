import { state } from '../state.js';
import { openModal } from '../components/modal.js';

const COLORS = [
  // greens
  '#30d158', '#34c759', '#00c7be', '#32ade6',
  // blues
  '#0a84ff', '#007aff', '#5ac8fa', '#64d2ff',
  // purples / pinks
  '#bf5af2', '#9b59b6', '#ff2d55', '#ff6b9d',
  // reds / oranges
  '#ff453a', '#ff6b6b', '#ff9f0a', '#ff6820',
  // yellows / neutrals
  '#ffd60a', '#ffc300', '#a2845e', '#8e8e93',
];

const TIME_OF_DAY_ORDER = ['morning', 'afternoon', 'evening', 'none'];
const TIME_LABELS = { morning: 'RÁNO', afternoon: 'ODPOLEDNE', evening: 'VEČER', none: 'OSTATNÍ' };

const EMOJI_PALETTE = [
  ['💪', 'workout gym fitness strength muscle cviceni posilovani trening'],
  ['🏃', 'run running jogging beh sprint cardio'],
  ['🚴', 'bike cycling kolo cyklistika'],
  ['🏊', 'swim swimming plavani'],
  ['🤸', 'stretch stretching protazeni gymnastics'],
  ['🧘', 'meditation yoga meditace joga mindfulness zen klid'],
  ['🏋️', 'weight lifting silovy trening gym'],
  ['⚖️', 'weight vaha scale'],
  ['🥗', 'food diet salad zdravy jidlo salat'],
  ['💧', 'water voda hydrate piti tekutiny'],
  ['🍎', 'fruit apple jablko ovocny'],
  ['💊', 'vitamins pills leky vitaminy medicine'],
  ['😴', 'sleep spanek spat odpocinek rest'],
  ['🚿', 'shower sprcha hygiena'],
  ['🛁', 'bath koupel hygiene'],
  ['🦷', 'teeth zuby cisteni dental'],
  ['📚', 'reading books cteni knihy studium uceni'],
  ['📖', 'read book cteni uceni'],
  ['✍️', 'writing psani journal denik'],
  ['📓', 'journal diary denik notes poznamky'],
  ['🧠', 'brain think uceni studovat knowledge'],
  ['💻', 'code programming pocitac programovani koding'],
  ['🎓', 'study school skola diploma ucit'],
  ['🌍', 'language jazyky english anglictina foreign'],
  ['☕', 'coffee kava morning rano'],
  ['🍵', 'tea caj drink napoj'],
  ['🥤', 'drink smoothie juice dzus piti'],
  ['🍳', 'cook vareni kuchyn jidlo meal'],
  ['🧹', 'clean cleaning uklid uklizeni'],
  ['🌱', 'plant growth rostlina zalevani'],
  ['🌿', 'nature outdoor priroda green'],
  ['🌻', 'garden zahrada flower kvetina'],
  ['🙏', 'gratitude vdecnost prayer modlitba'],
  ['📞', 'call volani telefon volat'],
  ['📱', 'phone mobil screen digital'],
  ['🚫', 'alcohol alkohol quit zavislosst koureni abstinence'],
  ['💰', 'money finance penize sporeni saving budget'],
  ['🎵', 'music hudba song listen'],
  ['🎸', 'guitar kytara instrument'],
  ['🎹', 'piano hudba klavir'],
  ['🎨', 'art drawing kresleni malbovani'],
  ['📷', 'photo photography fotografie foto camera'],
  ['🌅', 'morning rano sunrise wake'],
  ['🌙', 'evening vecer nocni night'],
  ['❤️', 'love laska relationship vztahy'],
  ['🏆', 'goal cil achievement uspech'],
  ['⭐', 'quality star premium'],
  ['🔥', 'streak fire motivated motivace'],
  ['✅', 'done splneno check hotovo'],
  ['🗓', 'calendar schedule plan'],
  ['🚶', 'walk walking chuze prochazka steps kroky'],
  ['🌞', 'morning rano sun slunce outdoor'],
  ['😊', 'smile happiness pozitivita mood nalada'],
  ['🧊', 'cold ice shower studena'],
  ['⚡', 'energy energie power sila'],
  ['🎯', 'goal focus cil target'],
  ['🌊', 'swim sea plavani voda ocean'],
  ['🏡', 'home domov house rodina'],
  ['📊', 'stats track tracking sledovat'],
  ['⏰', 'time cas wakeup alarm rano'],
];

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

function suggestEmoji(name) {
  const lower = name.toLowerCase().trim();
  if (!lower) return '';
  for (const [emoji, tags] of EMOJI_PALETTE) {
    if (tags.split(' ').some(t => t.length > 2 && lower.includes(t))) return emoji;
  }
  return '';
}

function makeSegment(options, defaultVal) {
  const el = document.createElement('div');
  el.className = 'hm-segment';
  for (const [val, label] of options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hm-segment__btn' + (val === String(defaultVal) ? ' is-active' : '');
    btn.dataset.val = val;
    btn.textContent = label;
    btn.addEventListener('click', () => {
      el.querySelectorAll('.hm-segment__btn').forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      el.dispatchEvent(new CustomEvent('change'));
    });
    el.appendChild(btn);
  }
  el.getValue = () => el.querySelector('.hm-segment__btn.is-active')?.dataset.val ?? String(defaultVal);
  return el;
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
  addBtn.addEventListener('click', () => openHabitSheet(null, container, state.habits, log, todayIso));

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
  row.style.setProperty('--habit-color', habit.color || '#30d158');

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

  // ── Edit button ───────────────────────────────────────────────
  const editBtn = document.createElement('button');
  editBtn.className = 'habits-row__edit';
  editBtn.title = 'Upravit habit';
  editBtn.textContent = '✏️';
  editBtn.addEventListener('click', () => openHabitSheet(habit, container, state.habits, log, todayIso));
  row.appendChild(editBtn);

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

// ── Add/Edit Sheet Drawer ─────────────────────────────────────────────────────

function openHabitSheet(habit, container, allHabits, log, todayIso) {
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

  let selectedColor  = h.color || COLORS[0];
  let selectedIcon   = h.icon  || '';
  let userPickedIcon = !!h.icon;

  // ── Backdrop + sheet ──────────────────────────────────────────────────────
  const backdrop = document.createElement('div');
  backdrop.className = 'hm-backdrop';

  const sheet = document.createElement('div');
  sheet.className = 'hm-sheet';

  function closeSheet() {
    sheet.classList.add('is-closing');
    backdrop.classList.add('is-closing');
    sheet.addEventListener('animationend', () => backdrop.remove(), { once: true });
  }

  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeSheet(); });

  // ── Header ────────────────────────────────────────────────────────────────
  const header = document.createElement('div');
  header.className = 'hm-sheet__header';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'hm-sheet__header-btn hm-sheet__header-btn--cancel';
  cancelBtn.textContent = 'Zrušit';
  cancelBtn.addEventListener('click', closeSheet);

  const titleEl = document.createElement('h2');
  titleEl.className = 'hm-sheet__title';
  titleEl.textContent = isNew ? 'Nový habit' : 'Upravit habit';

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'hm-sheet__header-btn hm-sheet__header-btn--save';
  saveBtn.textContent = isNew ? 'Přidat' : 'Uložit';

  header.appendChild(cancelBtn);
  header.appendChild(titleEl);
  header.appendChild(saveBtn);
  sheet.appendChild(header);

  // ── Scrollable content ────────────────────────────────────────────────────
  const content = document.createElement('div');
  content.className = 'hm-sheet__content';
  sheet.appendChild(content);

  // ── Helper: make a group container ───────────────────────────────────────
  function makeGroup(sectionLabel) {
    const g = document.createElement('div');
    g.className = 'hm-group';
    if (sectionLabel) {
      const lbl = document.createElement('div');
      lbl.className = 'hm-group__label';
      lbl.textContent = sectionLabel;
      g.appendChild(lbl);
    }
    return g;
  }

  function makeRow(labelText, extra) {
    const row = document.createElement('div');
    row.className = 'hm-row' + (extra ? ` hm-row--${extra}` : '');
    const lbl = document.createElement('span');
    lbl.className = 'hm-row__label';
    lbl.textContent = labelText;
    row.appendChild(lbl);
    return row;
  }

  // ── Group 1: Icon + Name ──────────────────────────────────────────────────
  const g1 = makeGroup(null);

  // Icon row
  const iconRow = makeRow('Ikona', 'icon');
  const iconWrap = document.createElement('div');
  iconWrap.style.cssText = 'position:relative;flex-shrink:0';

  const iconBtn = document.createElement('button');
  iconBtn.type = 'button';
  iconBtn.className = 'hm-icon-btn';
  iconBtn.textContent = selectedIcon || '✦';
  iconBtn.style.setProperty('--habit-color', selectedColor);

  const picker = document.createElement('div');
  picker.className = 'hm-emoji-picker';
  picker.style.display = 'none';

  const emojiSearch = document.createElement('input');
  emojiSearch.className = 'input';
  emojiSearch.placeholder = 'Hledat emoji…';
  emojiSearch.autocomplete = 'off';

  const emojiGrid = document.createElement('div');
  emojiGrid.className = 'hm-emoji-grid';

  picker.appendChild(emojiSearch);
  picker.appendChild(emojiGrid);
  iconWrap.appendChild(iconBtn);
  iconWrap.appendChild(picker);
  iconRow.appendChild(iconWrap);
  g1.appendChild(iconRow);

  // Name row
  const nameRow = makeRow('Název');
  const nameInput = document.createElement('input');
  nameInput.className = 'hm-row__input';
  nameInput.value = h.name;
  nameInput.placeholder = 'Posilování…';
  nameRow.appendChild(nameInput);
  g1.appendChild(nameRow);

  content.appendChild(g1);

  // ── Group 2: Type + Goal + Frequency ─────────────────────────────────────
  const g2 = makeGroup('Typ a frekvence');

  const typeRow = makeRow('Typ');
  const typeSeg = makeSegment([['boolean', 'Ano / ne'], ['counter', 'Počítadlo']], h.type || 'boolean');
  typeRow.appendChild(typeSeg);
  g2.appendChild(typeRow);

  const goalRow = makeRow('Denní cíl');
  goalRow.style.display = h.type === 'counter' ? '' : 'none';
  const goalInput = document.createElement('input');
  goalInput.className = 'hm-row__input hm-row__input--num';
  goalInput.type = 'number';
  goalInput.value = h.goal ?? 8;
  goalInput.min = 1;
  goalInput.max = 999;
  goalRow.appendChild(goalInput);
  g2.appendChild(goalRow);

  const freqRow = makeRow('Frekvence');
  const freqSeg = makeSegment([['daily', 'Každý den'], ['weekly', '× týdně']], h.frequency?.type || 'daily');
  freqRow.appendChild(freqSeg);
  g2.appendChild(freqRow);

  const freqNRow = makeRow('Kolikrát týdně');
  freqNRow.style.display = h.frequency?.type === 'weekly' ? '' : 'none';
  const freqNSeg = makeSegment([['1','1×'],['2','2×'],['3','3×'],['4','4×'],['5','5×'],['6','6×']], String(h.frequency?.goal ?? 3));
  freqNRow.appendChild(freqNSeg);
  g2.appendChild(freqNRow);

  content.appendChild(g2);

  // ── Group 3: Appearance ───────────────────────────────────────────────────
  const g3 = makeGroup('Vzhled');

  const colorRow = makeRow('Barva', 'colors');
  const swatchWrap = document.createElement('div');
  swatchWrap.className = 'hm-color-swatches';
  for (const c of COLORS) {
    const sw = document.createElement('button');
    sw.type = 'button';
    sw.className = 'hm-color-swatch' + (c === selectedColor ? ' is-selected' : '');
    sw.style.background = c;
    sw.dataset.color = c;
    sw.addEventListener('click', () => {
      swatchWrap.querySelectorAll('.hm-color-swatch').forEach(s => s.classList.remove('is-selected'));
      sw.classList.add('is-selected');
      selectedColor = c;
      iconBtn.style.setProperty('--habit-color', c);
    });
    swatchWrap.appendChild(sw);
  }
  colorRow.appendChild(swatchWrap);
  g3.appendChild(colorRow);
  content.appendChild(g3);

  // ── Group 4: Schedule ─────────────────────────────────────────────────────
  const g4 = makeGroup('Rozvrh');

  const todRow = makeRow('Čas dne');
  const todSeg = makeSegment([['morning','Ráno'],['afternoon','Odpoledne'],['evening','Večer'],['none','Žádný']], h.timeOfDay || 'none');
  todRow.appendChild(todSeg);
  g4.appendChild(todRow);

  const skipRow = makeRow('Přeskočení');
  const skipSeg = makeSegment([['0','0 dní'],['1','1 den'],['2','2 dny']], String(h.skipAllowance ?? 1));
  skipRow.appendChild(skipSeg);
  g4.appendChild(skipRow);

  const catRow = makeRow('Kategorie');
  const catInput = document.createElement('input');
  catInput.className = 'hm-row__input';
  catInput.value = h.category || '';
  catInput.placeholder = 'Zdraví…';
  catRow.appendChild(catInput);
  g4.appendChild(catRow);

  content.appendChild(g4);

  // ── Group 5: Reminder ─────────────────────────────────────────────────────
  const g5 = makeGroup('Připomínka');

  const remindRow = makeRow('Upozornění');
  const remindToggle = document.createElement('label');
  remindToggle.className = 'hm-toggle';
  const remindCheck = document.createElement('input');
  remindCheck.type = 'checkbox';
  remindCheck.checked = !!h.reminderEnabled;
  const remindSlider = document.createElement('span');
  remindSlider.className = 'hm-toggle__slider';
  remindToggle.appendChild(remindCheck);
  remindToggle.appendChild(remindSlider);
  remindRow.appendChild(remindToggle);
  g5.appendChild(remindRow);

  const remindTimeRow = makeRow('Čas');
  remindTimeRow.style.display = h.reminderEnabled ? '' : 'none';
  const remindTimeInput = document.createElement('input');
  remindTimeInput.className = 'hm-row__input hm-row__input--time';
  remindTimeInput.type = 'time';
  remindTimeInput.value = h.reminderTime || '08:00';
  remindTimeRow.appendChild(remindTimeInput);
  g5.appendChild(remindTimeRow);

  remindCheck.addEventListener('change', () => {
    remindTimeRow.style.display = remindCheck.checked ? '' : 'none';
  });

  content.appendChild(g5);

  // ── Archive button (edit mode) ────────────────────────────────────────────
  if (!isNew) {
    const gDanger = document.createElement('div');
    gDanger.className = 'hm-group--danger';
    const archiveBtn = document.createElement('button');
    archiveBtn.type = 'button';
    archiveBtn.className = 'hm-danger-btn';
    archiveBtn.textContent = 'Archivovat habit';
    archiveBtn.addEventListener('click', async () => {
      closeSheet();
      await window.api.habits.deleteHabit(h.id);
      await reloadAndRenderToday(container, todayIso);
    });
    gDanger.appendChild(archiveBtn);
    content.appendChild(gDanger);
  }

  // ── Emoji picker logic ────────────────────────────────────────────────────
  function renderEmojiGrid(filter = '') {
    const lower = filter.toLowerCase().trim();
    const list  = lower
      ? EMOJI_PALETTE.filter(([, tags]) => tags.split(' ').some(t => t.startsWith(lower)))
      : EMOJI_PALETTE;
    emojiGrid.innerHTML = list
      .map(([e]) => `<button class="hm-emoji-cell" type="button">${e}</button>`)
      .join('');
    for (const cell of emojiGrid.querySelectorAll('.hm-emoji-cell')) {
      cell.addEventListener('click', () => {
        selectedIcon        = cell.textContent;
        userPickedIcon      = true;
        iconBtn.textContent = selectedIcon;
        picker.style.display = 'none';
      });
    }
  }

  iconBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (picker.style.display !== 'none') { picker.style.display = 'none'; return; }
    picker.style.display = '';
    emojiSearch.value = '';
    renderEmojiGrid();
    requestAnimationFrame(() => emojiSearch.focus());
    const closePicker = (ev) => {
      if (!picker.contains(ev.target) && ev.target !== iconBtn) {
        picker.style.display = 'none';
        document.removeEventListener('mousedown', closePicker);
      }
    };
    document.addEventListener('mousedown', closePicker);
  });

  emojiSearch.addEventListener('input', () => renderEmojiGrid(emojiSearch.value));

  nameInput.addEventListener('input', () => {
    if (!userPickedIcon) {
      const s = suggestEmoji(nameInput.value);
      if (s) { selectedIcon = s; iconBtn.textContent = selectedIcon; }
    }
  });

  renderEmojiGrid();

  // ── Dynamic show/hide ─────────────────────────────────────────────────────
  typeSeg.addEventListener('change', () => {
    goalRow.style.display = typeSeg.getValue() === 'counter' ? '' : 'none';
  });
  freqSeg.addEventListener('change', () => {
    freqNRow.style.display = freqSeg.getValue() === 'weekly' ? '' : 'none';
  });

  // ── Save ──────────────────────────────────────────────────────────────────
  saveBtn.addEventListener('click', async () => {
    const name = nameInput.value.trim();
    if (!name) { nameInput.focus(); return; }

    const updated = {
      ...h,
      name,
      icon:      selectedIcon,
      color:     selectedColor,
      type:      typeSeg.getValue(),
      goal:      typeSeg.getValue() === 'counter' ? (parseInt(goalInput.value, 10) || 1) : null,
      frequency: freqSeg.getValue() === 'weekly'
        ? { type: 'weekly', goal: parseInt(freqNSeg.getValue(), 10) || 3 }
        : { type: 'daily' },
      skipAllowance:   parseInt(skipSeg.getValue(), 10),
      timeOfDay:       todSeg.getValue(),
      category:        catInput.value.trim(),
      reminderEnabled: remindCheck.checked,
      reminderTime:    remindCheck.checked ? remindTimeInput.value : null,
    };

    const current = state.habits || [];
    const newList = isNew
      ? [...current, updated]
      : current.map(x => x.id === updated.id ? updated : x);

    await window.api.habits.saveHabits(newList);
    closeSheet();
    await reloadAndRenderToday(container, todayIso);
  });

  // ── Mount ─────────────────────────────────────────────────────────────────
  backdrop.appendChild(sheet);
  document.body.appendChild(backdrop);
  requestAnimationFrame(() => nameInput.focus());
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
