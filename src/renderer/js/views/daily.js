/**
 * Daily view — Day / Week / Month modes.
 * Runs in the Chromium renderer context (pure ESM, no Node APIs).
 *
 * @module views/daily
 */

// `state` and `refreshAll` are populated lazily by renderDaily() to avoid
// module-level `window` references that would break Node.js unit tests.
/** @type {{ storeTasks: any[], todayIso: string, config: any } | null} */
let state = null;
/** @type {(() => Promise<void>) | null} */
let refreshAll = null;

// ---------------------------------------------------------------------------
// Czech locale constants
// ---------------------------------------------------------------------------

/** Czech day abbreviations, Sun-indexed (same as Date.getDay()) — available for future consumers */
export const DAYS_CS = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];

/** Czech full day names, Sun-indexed */
const DAYS_FULL_CS = ['Neděle', 'Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota'];

/** Czech abbreviated day names for week column headers (Mon-start) */
const DAYS_WEEK_CS = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];

/** Czech month names in genitive (used after date number) */
const MONTHS_CS = [
  'ledna', 'února', 'března', 'dubna', 'května', 'června',
  'července', 'srpna', 'září', 'října', 'listopadu', 'prosince',
];

/** Czech full month names for month view header */
const MONTHS_FULL_CS = [
  'Leden', 'Únor', 'Březen', 'Duben', 'Květen', 'Červen',
  'Červenec', 'Srpen', 'Září', 'Říjen', 'Listopad', 'Prosinec',
];

// ---------------------------------------------------------------------------
// Pure logic helpers (exported for unit tests)
// ---------------------------------------------------------------------------

/**
 * Returns the ISO date string for the Monday of the week containing `anchorIso`.
 * Uses a local-time Date so results are timezone-consistent with the rest of the UI.
 *
 * @param {string} anchorIso - ISO date string, e.g. '2026-05-22'
 * @returns {Date} local Date set to 00:00:00 on that Monday
 */
function getMondayOf(anchorIso) {
  const d = new Date(anchorIso + 'T00:00:00');
  // getDay(): 0=Sun, 1=Mon … 6=Sat → offset to make Mon=0
  const dow = d.getDay(); // 0-6
  const daysFromMon = (dow + 6) % 7; // Sun→6, Mon→0, Tue→1, …
  d.setDate(d.getDate() - daysFromMon);
  return d;
}

/**
 * Formats a local Date as 'YYYY-MM-DD'.
 *
 * @param {Date} d
 * @returns {string}
 */
function toIso(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Returns 7 ISO date strings for the Mon–Sun week containing `anchorIso`.
 *
 * @param {string} anchorIso - e.g. '2026-05-22'
 * @returns {string[]} Array of 7 ISO date strings, Monday first
 */
export function getWeekDates(anchorIso) {
  const monday = getMondayOf(anchorIso);
  const dates = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    dates.push(toIso(d));
  }
  return dates;
}

/**
 * Returns an array of 42 { iso, inMonth } objects for a 6×7 Mon-start calendar
 * grid surrounding the given year/month (0-indexed, Jan=0).
 *
 * @param {number} year
 * @param {number} month - 0-indexed (0=January … 11=December)
 * @returns {{ iso: string, inMonth: boolean }[]}
 */
export function getMonthGrid(year, month) {
  // First day of the target month
  const firstOfMonth = new Date(year, month, 1);
  // Find Monday on or before that day
  const startMonday = getMondayOf(toIso(firstOfMonth));

  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(startMonday);
    d.setDate(startMonday.getDate() + i);
    cells.push({
      iso: toIso(d),
      inMonth: d.getMonth() === month && d.getFullYear() === year,
    });
  }
  return cells;
}

/**
 * Groups a Task[] into a Map<dateISO, Task[]> keyed by task.deadline.
 * Tasks with a null/undefined deadline are ignored.
 *
 * @param {import('../state.js').Task[]} tasks
 * @returns {Map<string, import('../state.js').Task[]>}
 */
export function groupTasksByDate(tasks) {
  /** @type {Map<string, import('../state.js').Task[]>} */
  const map = new Map();
  for (const task of tasks) {
    if (!task.deadline) continue;
    if (!map.has(task.deadline)) map.set(task.deadline, []);
    map.get(task.deadline).push(task);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Escape helper
// ---------------------------------------------------------------------------

/** @param {string} s */
function esc(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]),
  );
}

// ---------------------------------------------------------------------------
// Date navigation helpers
// ---------------------------------------------------------------------------

/**
 * Adds `days` to an ISO date string and returns the resulting ISO string.
 *
 * @param {string} iso
 * @param {number} days
 * @returns {string}
 */
function addDays(iso, days) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return toIso(d);
}

/**
 * Returns the ISO string for the first day of the month offset by `months`.
 *
 * @param {number} year
 * @param {number} month - 0-indexed
 * @param {number} months - positive or negative offset
 * @returns {{ year: number, month: number }}
 */
function offsetMonth(year, month, months) {
  const d = new Date(year, month + months, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

// ---------------------------------------------------------------------------
// Task toggle helper
// ---------------------------------------------------------------------------

/**
 * Toggles a task's completion status and writes it via IPC.
 *
 * @param {string} taskId
 * @param {string} currentStatus
 * @param {HTMLElement} rowEl - the .task-row element to update optimistically
 */
/**
 * Toggles a task's completion status with:
 * - Re-entrancy guard (rapid double-click) via `data-pending`
 * - Optimistic UI update with rollback on IPC failure
 */
async function toggleTask(taskId, currentStatus, rowEl) {
  if (rowEl.dataset.pending === 'true') return; // guard rapid double-click
  rowEl.dataset.pending = 'true';

  const newStatus = currentStatus === 'done' ? 'todo' : 'done';
  const checkEl = rowEl.querySelector('.task-row__check');
  const titleEl = rowEl.querySelector('.task-row__title');

  // Optimistic update
  const applyStatus = (s) => {
    const done = s === 'done';
    if (checkEl) {
      checkEl.classList.toggle('is-done', done);
      checkEl.innerHTML = done ? checkSvg() : '';
    }
    if (titleEl) titleEl.classList.toggle('is-done', done);
    rowEl.dataset.status = s;
  };
  applyStatus(newStatus);

  if (window.api?.store) {
    try {
      await window.api.store.updateTask(taskId, { status: newStatus });
    } catch (err) {
      console.error('[daily] updateTask failed — rolling back:', err);
      applyStatus(currentStatus); // revert optimistic update
    }
  }

  rowEl.dataset.pending = 'false';
}

/** @returns {string} */
function checkSvg() {
  return `<svg width="12" height="12" viewBox="0 0 12 12" fill="none">
    <path d="M2 6l3 3 5-5" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

// ---------------------------------------------------------------------------
// Task row renderer
// ---------------------------------------------------------------------------

/**
 * Creates a .task-row DOM element for a single task.
 *
 * @param {{ id:string, title:string, status:string, deadline:string|null, area:string|null }} task
 * @param {string} currentDateIso - the date of the view column (for deadline badge)
 * @returns {HTMLElement}
 */
function buildTaskRow(task, currentDateIso) {
  const isDone = task.status === 'done';
  const row = document.createElement('div');
  row.className = 'task-row';
  row.dataset.taskId = task.id;
  row.dataset.status = task.status;

  const checkEl = document.createElement('div');
  checkEl.className = 'task-row__check' + (isDone ? ' is-done' : '');
  if (isDone) checkEl.innerHTML = checkSvg();

  const titleEl = document.createElement('span');
  titleEl.className = 'task-row__title' + (isDone ? ' is-done' : '');
  titleEl.textContent = task.title;

  row.appendChild(checkEl);
  row.appendChild(titleEl);

  // Area badge
  if (task.area) {
    const areaBadge = document.createElement('span');
    areaBadge.className = 'badge badge--gray';
    areaBadge.style.fontSize = '11px';
    areaBadge.textContent = esc(task.area);
    row.appendChild(areaBadge);
  }

  // Deadline badge (only when it differs from the current column date)
  if (task.deadline && task.deadline !== currentDateIso) {
    const dlBadge = document.createElement('span');
    dlBadge.className = 'badge badge--yellow';
    dlBadge.style.fontSize = '11px';
    const dd = new Date(task.deadline + 'T00:00:00');
    dlBadge.textContent = `${dd.getDate()}. ${dd.getMonth() + 1}.`;
    row.appendChild(dlBadge);
  }

  row.addEventListener('click', () => {
    toggleTask(task.id, row.dataset.status, row);
  });

  return row;
}

// ---------------------------------------------------------------------------
// Day view
// ---------------------------------------------------------------------------

/**
 * Formats an ISO date to Czech long form: "Pátek 22. května 2026"
 *
 * @param {string} iso
 * @returns {string}
 */
function formatDayCs(iso) {
  const d = new Date(iso + 'T00:00:00');
  const weekday = DAYS_FULL_CS[d.getDay()];
  const day = d.getDate();
  const month = MONTHS_CS[d.getMonth()];
  const year = d.getFullYear();
  return `${weekday} ${day}. ${month} ${year}`;
}

/**
 * Renders the Day mode into `root`.
 *
 * @param {HTMLElement} root
 * @param {string} currentIso
 * @param {(iso: string) => void} setDate
 */
async function renderDayMode(root, currentIso, setDate) {
  const todayIso = state.todayIso;

  const header = document.createElement('div');
  header.style.cssText = 'display:flex;align-items:center;gap:12px;margin-bottom:20px';

  const prevBtn = document.createElement('button');
  prevBtn.className = 'btn btn--ghost btn--sm';
  prevBtn.textContent = '<';
  prevBtn.addEventListener('click', () => setDate(addDays(currentIso, -1)));

  const heading = document.createElement('h2');
  heading.style.cssText = 'flex:1;margin:0;font-size:18px;font-weight:700';
  heading.textContent = formatDayCs(currentIso);

  const nextBtn = document.createElement('button');
  nextBtn.className = 'btn btn--ghost btn--sm';
  nextBtn.textContent = '>';
  nextBtn.addEventListener('click', () => setDate(addDays(currentIso, 1)));

  header.appendChild(prevBtn);
  header.appendChild(heading);
  if (currentIso !== todayIso) {
    const todayBtn = document.createElement('button');
    todayBtn.className = 'btn btn--ghost btn--sm';
    todayBtn.textContent = 'Dnes';
    todayBtn.addEventListener('click', () => setDate(todayIso));
    header.appendChild(todayBtn);
  }
  header.appendChild(nextBtn);
  root.appendChild(header);

  // Fetch daily note
  // Fetch the daily note file (may be null if it doesn't exist yet)
  let note = null;
  if (window.api?.store) {
    try {
      note = await window.api.store.getDailyNote(currentIso);
    } catch (err) {
      console.error('[daily] getDailyNote failed:', err);
    }
  }

  // Merge: tasks from the daily note + any store tasks due on this day not already in the note
  const noteTasks = note?.tasks || [];
  const noteIds = new Set(noteTasks.map(t => t.id));
  const storeByDate = groupTasksByDate(state.storeTasks || []);
  const dueTasks = (storeByDate.get(currentIso) || []).filter(t => !noteIds.has(t.id));
  const allTasks = [...noteTasks, ...dueTasks];

  const content = document.createElement('div');
  content.className = 'card';
  content.style.cssText = 'padding:0;overflow:hidden';

  if (allTasks.length > 0) {
    for (const task of allTasks) {
      content.appendChild(buildTaskRow(task, currentIso));
    }
  } else {
    // No tasks and no note — offer to create the daily note file
    const emptyEl = document.createElement('div');
    emptyEl.className = 'empty';
    emptyEl.style.padding = '36px';
    emptyEl.innerHTML = note
      ? 'Žádné úkoly na tento den'
      : `Žádná denní poznámka
         <div style="margin-top:12px">
           <button class="btn btn--ghost btn--sm" id="day-create-note">+ Vytvořit zápisník</button>
         </div>`;
    content.appendChild(emptyEl);
  }

  root.appendChild(content);

  // Wire up create-note button (only rendered when note === null && no tasks)
  content.querySelector('#day-create-note')?.addEventListener('click', async () => {
    if (!window.api?.store) return;
    try {
      await window.api.store.createDailyNote(currentIso);
      if (refreshAll) await refreshAll();
      setDate(currentIso); // re-render this day
    } catch (err) {
      console.error('[daily] createDailyNote failed:', err);
    }
  });
}

// ---------------------------------------------------------------------------
// Week view
// ---------------------------------------------------------------------------

/**
 * Renders the Week mode into `root`.
 *
 * @param {HTMLElement} root
 * @param {string} anchorIso - any date in the target week
 * @param {(iso: string) => void} setAnchor
 * @param {(mode: string, iso: string) => void} setModeAndDate
 */
async function renderWeekMode(root, anchorIso, setAnchor, setModeAndDate) {
  const todayIso = state.todayIso;
  const weekDates = getWeekDates(anchorIso);

  // Header nav
  const header = document.createElement('div');
  header.style.cssText = 'display:flex;align-items:center;gap:12px;margin-bottom:16px';

  const prevBtn = document.createElement('button');
  prevBtn.className = 'btn btn--ghost btn--sm';
  prevBtn.textContent = '<';
  prevBtn.addEventListener('click', () => setAnchor(addDays(weekDates[0], -7)));

  const nextBtn = document.createElement('button');
  nextBtn.className = 'btn btn--ghost btn--sm';
  nextBtn.textContent = '>';
  nextBtn.addEventListener('click', () => setAnchor(addDays(weekDates[0], 7)));

  const heading = document.createElement('h2');
  heading.style.cssText = 'flex:1;margin:0;font-size:16px;font-weight:700';
  // Show range e.g. "18. 5. – 24. 5. 2026"
  const formatShortDate = (iso) => {
    const d = new Date(iso + 'T00:00:00');
    return `${d.getDate()}. ${d.getMonth() + 1}.`;
  };
  heading.textContent = `${formatShortDate(weekDates[0])} – ${formatShortDate(weekDates[6])} ${new Date(weekDates[6] + 'T00:00:00').getFullYear()}`;

  header.appendChild(prevBtn);
  header.appendChild(heading);
  header.appendChild(nextBtn);
  root.appendChild(header);

  // Fetch all 7 daily notes in parallel
  const notes = await Promise.all(
    weekDates.map(async (iso) => {
      if (!window.api?.store) return null;
      try {
        return await window.api.store.getDailyNote(iso);
      } catch {
        return null;
      }
    }),
  );

  // Build task set from storeTasks keyed by date
  const storeByDate = groupTasksByDate(state.storeTasks || []);

  // Build week grid
  const grid = document.createElement('div');
  grid.className = 'week-grid';

  for (let i = 0; i < 7; i++) {
    const iso = weekDates[i];
    const isToday = iso === todayIso;
    const col = document.createElement('div');
    col.className = 'week-col' + (isToday ? ' is-today' : '');

    const colHeader = document.createElement('div');
    colHeader.className = 'week-col__header';
    const d = new Date(iso + 'T00:00:00');
    colHeader.innerHTML = `
      <div>${DAYS_WEEK_CS[i]}</div>
      <div class="week-col__date">${d.getDate()}</div>
    `;
    col.appendChild(colHeader);

    // Collect tasks: from daily note + store tasks not already in the note
    const noteTasks = notes[i]?.tasks || [];
    const noteIds = new Set(noteTasks.map(t => t.id));
    const storeTasks = storeByDate.get(iso) || [];
    const extraTasks = storeTasks.filter(t => !noteIds.has(t.id));
    const allTasks = [...noteTasks, ...extraTasks];

    if (allTasks.length === 0) {
      const empty = document.createElement('div');
      empty.style.cssText = 'color:var(--text-ghost);font-size:12px;padding:4px 0';
      empty.textContent = '—';
      col.appendChild(empty);
    } else {
      for (const task of allTasks) {
        col.appendChild(buildTaskRow(task, iso));
      }
    }

    grid.appendChild(col);
  }

  root.appendChild(grid);
}

// ---------------------------------------------------------------------------
// Month view
// ---------------------------------------------------------------------------

/**
 * Renders the Month mode into `root`.
 *
 * @param {HTMLElement} root
 * @param {number} year
 * @param {number} month - 0-indexed
 * @param {(y: number, m: number) => void} setMonth
 * @param {(mode: string, iso: string) => void} switchToDay
 */
function renderMonthMode(root, year, month, setMonth, switchToDay) {
  const todayIso = state.todayIso;
  const storeByDate = groupTasksByDate(state.storeTasks || []);

  // Header nav
  const header = document.createElement('div');
  header.style.cssText = 'display:flex;align-items:center;gap:12px;margin-bottom:16px';

  const prevBtn = document.createElement('button');
  prevBtn.className = 'btn btn--ghost btn--sm';
  prevBtn.textContent = '<';
  prevBtn.addEventListener('click', () => {
    const { year: y, month: m } = offsetMonth(year, month, -1);
    setMonth(y, m);
  });

  const nextBtn = document.createElement('button');
  nextBtn.className = 'btn btn--ghost btn--sm';
  nextBtn.textContent = '>';
  nextBtn.addEventListener('click', () => {
    const { year: y, month: m } = offsetMonth(year, month, 1);
    setMonth(y, m);
  });

  const heading = document.createElement('h2');
  heading.style.cssText = 'flex:1;margin:0;font-size:18px;font-weight:700';
  heading.textContent = `${MONTHS_FULL_CS[month]} ${year}`;

  header.appendChild(prevBtn);
  header.appendChild(heading);
  header.appendChild(nextBtn);
  root.appendChild(header);

  // Day-of-week header row
  const dayHeader = document.createElement('div');
  dayHeader.className = 'month-header';
  for (const dayName of DAYS_WEEK_CS) {
    const cell = document.createElement('div');
    cell.className = 'month-header__day';
    cell.textContent = dayName;
    dayHeader.appendChild(cell);
  }
  root.appendChild(dayHeader);

  // Calendar grid
  const grid = document.createElement('div');
  grid.className = 'month-grid';

  const cells = getMonthGrid(year, month);
  for (const { iso, inMonth } of cells) {
    const cell = document.createElement('div');
    const isToday = iso === todayIso;
    cell.className =
      'month-cell' +
      (isToday ? ' is-today' : '') +
      (!inMonth ? ' is-other-month' : '');

    const d = new Date(iso + 'T00:00:00');
    const numEl = document.createElement('div');
    numEl.className = 'month-cell__num';
    numEl.textContent = String(d.getDate());
    cell.appendChild(numEl);

    const dayTasks = storeByDate.get(iso) || [];
    if (dayTasks.length > 0) {
      const dot = document.createElement('div');
      dot.className = 'month-cell__dot';
      cell.appendChild(dot);
    }

    cell.addEventListener('click', () => switchToDay(iso));
    grid.appendChild(cell);
  }

  root.appendChild(grid);
}

// ---------------------------------------------------------------------------
// Main render entry point
// ---------------------------------------------------------------------------

/**
 * Renders the Daily view (Day / Week / Month segmented control).
 * Registered as route 'daily' in app.js.
 *
 * @param {HTMLElement} root - the #view container, already cleared by router
 */
export async function renderDaily(root) {
  // Lazy-import state module to avoid module-level `window` references that
  // would break Node.js unit tests which only import the pure functions.
  // Guard re-import on route re-entry — the module is cached after the first load.
  if (!state) {
    const stateModule = await import('../state.js');
    state = stateModule.state;
    refreshAll = stateModule.refreshAll;
  }

  // ── Persisted state ──
  const savedMode = localStorage.getItem('daily-view-mode') || 'day';
  let mode = savedMode;
  let currentDayIso = state.todayIso;
  let weekAnchorIso = state.todayIso;
  const nowDate = new Date();
  let monthYear = nowDate.getFullYear();
  let monthMonth = nowDate.getMonth(); // 0-indexed

  // ── Wrapper ──
  const wrapper = document.createElement('div');
  wrapper.style.cssText = 'max-width:1100px';
  root.appendChild(wrapper);

  // ── Segmented control ──
  const segCtrl = document.createElement('div');
  segCtrl.className = 'seg-ctrl';
  segCtrl.style.cssText = 'margin-bottom:20px;width:fit-content';

  const MODES = [
    { key: 'day', label: 'Den' },
    { key: 'week', label: 'Týden' },
    { key: 'month', label: 'Měsíc' },
  ];

  for (const m of MODES) {
    const btn = document.createElement('button');
    btn.className = 'seg-ctrl__btn' + (mode === m.key ? ' is-active' : '');
    btn.dataset.mode = m.key;
    btn.textContent = m.label;
    btn.addEventListener('click', () => {
      if (mode === m.key) return;
      mode = m.key;
      localStorage.setItem('daily-view-mode', mode);
      // Update button active states
      segCtrl.querySelectorAll('.seg-ctrl__btn').forEach(b => {
        b.classList.toggle('is-active', b.dataset.mode === mode);
      });
      renderContent();
    });
    segCtrl.appendChild(btn);
  }

  wrapper.appendChild(segCtrl);

  // ── Content area ──
  const contentArea = document.createElement('div');
  wrapper.appendChild(contentArea);

  // ── Navigation callbacks ──

  /** @param {string} iso */
  function setDayDate(iso) {
    currentDayIso = iso;
    renderContent();
  }

  /** @param {string} iso */
  function setWeekAnchor(iso) {
    weekAnchorIso = iso;
    renderContent();
  }

  /**
   * @param {number} y
   * @param {number} m
   */
  function setMonth(y, m) {
    monthYear = y;
    monthMonth = m;
    renderContent();
  }

  /**
   * Switch to Day mode at a specific date (called from Month cell click).
   *
   * @param {string} iso
   */
  function switchToDay(iso) {
    currentDayIso = iso;
    mode = 'day';
    localStorage.setItem('daily-view-mode', mode);
    segCtrl.querySelectorAll('.seg-ctrl__btn').forEach(b => {
      b.classList.toggle('is-active', b.dataset.mode === 'day');
    });
    renderContent();
  }

  // ── Content renderer ──
  // Generation counter prevents stale async renders from clobbering
  // a newer render that started while the previous one was awaiting IPC.
  let renderGen = 0;
  async function renderContent() {
    const gen = ++renderGen;
    contentArea.innerHTML = '';
    if (mode === 'day') {
      await renderDayMode(contentArea, currentDayIso, setDayDate);
    } else if (mode === 'week') {
      await renderWeekMode(contentArea, weekAnchorIso, setWeekAnchor, switchToDay);
    } else {
      renderMonthMode(contentArea, monthYear, monthMonth, setMonth, switchToDay);
    }
    // If a newer render started while we awaited, discard our stale output.
    if (gen !== renderGen) contentArea.innerHTML = '';
  }

  await renderContent();
}
