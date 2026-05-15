/**
 * Calendar view — full Google Calendar replacement.
 * Day / Week / Month modes with 24h timeline, drag & drop, and GCal sync.
 *
 * Features:
 *  - Month view multi-day event spanning (Feature 1)
 *  - Quick-create popup (Feature 2)
 *  - Drag-to-select time range in day/week (Feature 3)
 *  - Month view drag & drop (Feature 4)
 */

import { getWeekDates, getMonthGrid, DAYS_CS } from './daily.js';

// ── Lazy state refs (avoid module-level window access for tests) ──────────────
let _state       = null;
let _refreshAll  = null;
let _subscribe   = null;

async function getState() {
  if (_state) return _state;
  const m = await import('../state.js');
  _state      = m.state;
  _refreshAll = m.refreshAll;
  _subscribe  = m.subscribe;
  return _state;
}

// ── Constants ─────────────────────────────────────────────────────────────────
const PX_PER_MIN = 1;       // 1px = 1 minute → 60px per hour, 1440px for 24h
const SNAP_MINS  = 15;      // drag snaps to 15-minute slots
const MIN_EVENT_H = 20;     // minimum event height in px
const MAX_EVENT_ROWS = 3;   // max visible event rows in month grid (rows 2–4)

const DAYS_WEEK_CS  = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];
const DAYS_FULL_CS  = ['Neděle', 'Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota'];
const MONTHS_FULL_CS = ['Leden','Únor','Březen','Duben','Květen','Červen','Červenec','Srpen','Září','Říjen','Listopad','Prosinec'];

// ── Time helpers ──────────────────────────────────────────────────────────────

function toIso(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return toIso(d);
}

function offsetMonth(y, m, delta) {
  const d = new Date(y, m + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

// Total minutes since midnight from an ISO dateTime or time string
function isoToMins(isoDateTime) {
  const t = isoDateTime.includes('T') ? isoDateTime.split('T')[1] : isoDateTime;
  const [h, m] = t.split(':');
  return parseInt(h, 10) * 60 + parseInt(m, 10);
}

function minsToTimeStr(mins) {
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// Format for display: "9:00" not "09:00"
function fmtTime(isoDateTime) {
  const t = isoDateTime.includes('T') ? isoDateTime.split('T')[1] : isoDateTime;
  const [h, m] = t.split(':');
  return `${parseInt(h, 10)}:${m}`;
}

// ── Event layout (overlap columns) ────────────────────────────────────────────

function layoutEvents(events) {
  if (!events.length) return events;
  const sorted = [...events].sort((a, b) => a._startMin - b._startMin);
  const cols = []; // cols[i] = endMin of last event in that column

  for (const ev of sorted) {
    let col = cols.findIndex(endMin => endMin <= ev._startMin);
    if (col === -1) col = cols.length;
    cols[col] = ev._endMin;
    ev._col = col;
  }

  // Give each event its total column count for width calculation
  for (const ev of sorted) {
    let maxCol = ev._col;
    for (const other of sorted) {
      if (other !== ev && other._startMin < ev._endMin && other._endMin > ev._startMin) {
        maxCol = Math.max(maxCol, other._col);
      }
    }
    ev._totalCols = maxCol + 1;
  }
  return sorted;
}

// ── Build an event DOM element ─────────────────────────────────────────────────

function buildEventEl(ev, colEl, openModal) {
  const startMins = ev._startMin;
  const endMins   = ev._endMin;
  const durMins   = Math.max(endMins - startMins, MIN_EVENT_H / PX_PER_MIN);
  const totalCols = ev._totalCols ?? 1;
  const col       = ev._col ?? 0;

  const colW    = 100 / totalCols;
  const leftPct  = col * colW;
  const rightPct = 100 - leftPct - colW;

  const el = document.createElement('div');
  el.className = 'cal-event';
  el.dataset.eventId  = ev.id;
  el.dataset.calId    = ev.calendarId;
  el.dataset.startMin = startMins;
  el.dataset.endMin   = endMins;

  const bgColor = ev.calendarColor || '#4285F4';
  el.style.top        = `${startMins * PX_PER_MIN}px`;
  el.style.height     = `${Math.max(durMins * PX_PER_MIN, MIN_EVENT_H)}px`;
  el.style.left       = `${leftPct + 0.5}%`;
  el.style.right      = `${rightPct + 0.5}%`;
  el.style.background = bgColor;
  el.style.color      = contrastColor(bgColor);

  const showTime = durMins * PX_PER_MIN >= 40;
  el.innerHTML = `
    <div class="cal-event__title">${esc(ev.summary)}</div>
    ${showTime ? `<div class="cal-event__time">${fmtTime(ev.start)} – ${fmtTime(ev.end)}</div>` : ''}
    <div class="cal-event__handle" data-resize="true"></div>
  `;

  el.addEventListener('mousedown', (e) => {
    // prevent bubbling to column (drag-to-create handler)
    e.stopPropagation();
  });

  el.addEventListener('click', (e) => {
    if (e.target.dataset.resize) return;
    openModal(ev);
  });

  return el;
}

// ── Build a single day column ─────────────────────────────────────────────────

function buildDayColumn(iso, timedEvents, colClass, openModal) {
  const colEl = document.createElement('div');
  colEl.className = 'cal-col' + colClass;
  colEl.dataset.date = iso;

  // Hour + half-hour grid lines
  for (let h = 0; h < 24; h++) {
    const hr = document.createElement('div');
    hr.className = 'cal-col__hour';
    hr.style.top = `${h * 60}px`;
    colEl.appendChild(hr);

    const half = document.createElement('div');
    half.className = 'cal-col__hour--half';
    half.style.top = `${h * 60 + 30}px`;
    colEl.appendChild(half);
  }

  // Annotate events with minutes and lay them out
  const annotated = timedEvents.map(ev => ({
    ...ev,
    _startMin: isoToMins(ev.start),
    _endMin:   Math.max(isoToMins(ev.end), isoToMins(ev.start) + 15),
  }));
  const laid = layoutEvents(annotated);

  for (const ev of laid) {
    colEl.appendChild(buildEventEl(ev, colEl, openModal));
  }

  // Note: click-to-create is now handled entirely in attachCreateDragHandlers
  // to avoid conflicts with drag-to-create.

  return colEl;
}

// ── Build time-label column ───────────────────────────────────────────────────

function buildTimeLabels() {
  const col = document.createElement('div');
  col.className = 'cal-times';
  for (let h = 0; h < 24; h++) {
    const lbl = document.createElement('div');
    lbl.className = 'cal-time-label';
    lbl.style.top = `${h * 60}px`;
    lbl.textContent = h === 0 ? '' : `${h}:00`;
    col.appendChild(lbl);
  }
  return col;
}

// ── Current time indicator ────────────────────────────────────────────────────

function attachNowLine(colEl, todayIso, currentIso) {
  if (currentIso !== todayIso) return null;
  const line = document.createElement('div');
  line.className = 'cal-now-line';

  function update() {
    const now  = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    line.style.top = `${mins * PX_PER_MIN}px`;
  }
  update();
  const timer = setInterval(update, 60_000);
  line.dataset.timerId = timer;
  colEl.appendChild(line);
  return line;
}

// ── Escape HTML ───────────────────────────────────────────────────────────────

function esc(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

// ── Contrast text colour based on background ──────────────────────────────────
// Returns '#000' for light backgrounds (e.g. yellow), '#fff' for dark ones.
function contrastColor(hex) {
  const c = (hex || '#4285F4').replace('#', '');
  if (c.length < 6) return '#fff';
  const r = parseInt(c.slice(0, 2), 16);
  const g = parseInt(c.slice(2, 4), 16);
  const b = parseInt(c.slice(4, 6), 16);
  // Perceived luminance (YIQ formula)
  return (r * 299 + g * 587 + b * 114) / 1000 >= 140 ? '#1c1c1e' : '#fff';
}

// ── Feature 2: Quick-create popup ────────────────────────────────────────────
/**
 * Show a small floating card near the click position to quickly create an event.
 *
 * @param {object} opts
 * @param {number} opts.x - clientX of the triggering click
 * @param {number} opts.y - clientY of the triggering click
 * @param {string} opts.start - ISO start string
 * @param {string} opts.end - ISO end string
 * @param {boolean} opts.isAllDay
 * @param {function(string): Promise<void>} opts.onSave - called with title
 * @param {function(): void} opts.onMoreOptions - opens full modal
 */
function showQuickCreate({ x, y, start, end, isAllDay, calendars, onSave, onMoreOptions }) {
  document.querySelector('.cal-quick-create')?.remove();

  // ── Format helpers ──
  const CS_DAYS   = ['neděle','pondělí','úterý','středa','čtvrtek','pátek','sobota'];
  const CS_MONTHS = ['ledna','února','března','dubna','května','června','července','srpna','září','října','listopadu','prosince'];

  function fmtDate(iso) {
    const d = new Date(iso.includes('T') ? iso : iso + 'T00:00:00');
    return `${CS_DAYS[d.getDay()].charAt(0).toUpperCase() + CS_DAYS[d.getDay()].slice(1)} ${d.getDate()}. ${CS_MONTHS[d.getMonth()]}`;
  }
  function fmtHM(iso) {
    const d = new Date(iso.includes('T') ? iso : iso + 'T00:00:00');
    return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
  }

  const timeMain = isAllDay
    ? fmtDate(start)
    : `${fmtDate(start)}   ${fmtHM(start)} – ${fmtHM(end)}`;

  // Calendar info
  const primaryCal = (calendars || []).find(c => c.primary) || (calendars || [])[0];
  const calColor   = primaryCal?.backgroundColor || '#4285F4';
  const calName    = primaryCal?.summary || 'Calendar';

  // Build popup
  const popup = document.createElement('div');
  popup.className = 'cal-quick-create';
  popup.innerHTML = `
    <div class="cal-quick-create__header">
      <span class="cal-quick-create__menu">☰</span>
      <button class="cal-quick-create__close" title="Zavřít">✕</button>
    </div>
    <input class="cal-quick-create__title" placeholder="Přidat název" autocomplete="off">
    <div class="cal-quick-create__tabs">
      <button class="cal-qc-tab is-active">Událost</button>
      <button class="cal-qc-tab">Úkol</button>
    </div>
    <div class="cal-quick-create__rows">
      <div class="cal-qc-row cal-qc-row--time">
        <svg class="cal-qc-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>
        <div class="cal-qc-row__body">
          <div class="cal-qc-row__main">${timeMain}</div>
          <div class="cal-qc-row__sub">Opakování: nikdy</div>
        </div>
      </div>
      <div class="cal-qc-row cal-qc-row--moreopt" data-action="guests">
        <svg class="cal-qc-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        <span class="cal-qc-row__placeholder">Přidat hosty</span>
      </div>
      <div class="cal-qc-row cal-qc-row--moreopt" data-action="location">
        <svg class="cal-qc-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
        <span class="cal-qc-row__placeholder">Přidat místo</span>
      </div>
      <div class="cal-qc-row cal-qc-row--moreopt cal-qc-row--desc" data-action="desc">
        <svg class="cal-qc-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
        <span class="cal-qc-row__placeholder">Přidat popis</span>
      </div>
      <div class="cal-qc-row cal-qc-row--cal">
        <svg class="cal-qc-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
        <div class="cal-qc-row__body">
          <div class="cal-qc-row__main">
            <span class="cal-qc-cal-dot" style="background:${calColor}"></span>
            ${esc(calName)}
          </div>
          <div class="cal-qc-row__sub">Zaneprázdněn · Výchozí viditelnost</div>
        </div>
      </div>
    </div>
    <div class="cal-quick-create__footer">
      <button class="cal-quick-create__more">Více možností</button>
      <button class="cal-quick-create__save">Uložit</button>
    </div>
  `;

  // Position near click, stay within viewport (popup is ~540px wide, ~460px tall)
  const PW = 540, PH = 460;
  popup.style.left = `${Math.min(Math.max(x - PW / 2, 8), window.innerWidth  - PW - 8)}px`;
  popup.style.top  = `${Math.min(Math.max(y - 60,      8), window.innerHeight - PH - 8)}px`;

  document.body.appendChild(popup);

  const input = popup.querySelector('.cal-quick-create__title');
  input.focus();

  function close() {
    popup.remove();
    document.removeEventListener('mousedown', outsideClick);
  }

  const outsideClick = (e) => { if (!popup.contains(e.target)) close(); };
  setTimeout(() => document.addEventListener('mousedown', outsideClick), 0);

  popup.querySelector('.cal-quick-create__close').addEventListener('click', close);

  // Tab switching (visual only — Úkol opens more options)
  popup.querySelectorAll('.cal-qc-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      popup.querySelectorAll('.cal-qc-tab').forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
    });
  });

  // Clicking any "more options" row opens full modal
  popup.querySelectorAll('.cal-qc-row--moreopt').forEach(row => {
    row.addEventListener('click', () => { close(); onMoreOptions(); });
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { close(); return; }
    if (e.key === 'Enter' && input.value.trim()) saveFn();
  });

  const saveFn = async () => {
    const title = input.value.trim();
    if (!title) { input.focus(); return; }
    close();
    await onSave(title);
  };

  popup.querySelector('.cal-quick-create__save').addEventListener('click', saveFn);
  popup.querySelector('.cal-quick-create__more').addEventListener('click', () => {
    close();
    onMoreOptions();
  });
}

// ── Day view renderer ─────────────────────────────────────────────────────────

async function renderDayMode(root, currentIso, setDate, openEventModal) {
  const state   = await getState();
  const todayIso = state.todayIso;

  // Header
  const header = document.createElement('div');
  header.className = 'cal-header';

  const prevBtn = document.createElement('button');
  prevBtn.className = 'btn btn--ghost btn--sm';
  prevBtn.textContent = '<';
  prevBtn.addEventListener('click', () => setDate(addDays(currentIso, -1)));

  const d = new Date(currentIso + 'T00:00:00');
  const heading = document.createElement('h2');
  heading.className = 'cal-header__title';
  heading.textContent = `${DAYS_FULL_CS[d.getDay()]} ${d.getDate()}. ${d.toLocaleDateString('cs-CZ', { month: 'long' })} ${d.getFullYear()}`;

  const nextBtn = document.createElement('button');
  nextBtn.className = 'btn btn--ghost btn--sm';
  nextBtn.textContent = '>';
  nextBtn.addEventListener('click', () => setDate(addDays(currentIso, 1)));

  header.appendChild(prevBtn);
  header.appendChild(heading);

  if (currentIso !== todayIso) {
    const todayBtn = document.createElement('button');
    todayBtn.className = 'btn btn--ghost btn--sm cal-header__today-btn';
    todayBtn.textContent = 'Dnes';
    todayBtn.addEventListener('click', () => setDate(todayIso));
    header.appendChild(todayBtn);
  }

  header.appendChild(nextBtn);
  root.appendChild(header);

  // All-day events strip
  const allDay = state.calendarEvents.filter(e =>
    e.isAllDay && e.start <= currentIso && (e.end > currentIso || e.end === currentIso));
  renderAllDayStrip(root, allDay, 'day', [currentIso], openEventModal);

  // Timeline
  const scroll = document.createElement('div');
  scroll.className = 'cal-scroll';

  const grid = document.createElement('div');
  grid.className = 'cal-grid cal-grid--day';

  grid.appendChild(buildTimeLabels());

  const timedEvents = state.calendarEvents.filter(e =>
    !e.isAllDay && (e.start || '').startsWith(currentIso));

  const isToday = currentIso === todayIso;
  const colEl = buildDayColumn(currentIso, timedEvents, isToday ? ' is-today' : '', openEventModal);
  attachNowLine(colEl, todayIso, currentIso);
  grid.appendChild(colEl);

  scroll.appendChild(grid);
  root.appendChild(scroll);

  // Auto-scroll to 8am (or current time if today)
  const scrollTo = isToday
    ? Math.max((new Date().getHours() - 1) * 60, 0)
    : 8 * 60;
  requestAnimationFrame(() => { scroll.scrollTop = scrollTo * PX_PER_MIN; });
}

// ── Calendar chips helper ─────────────────────────────────────────────────────

function renderCalChips(root, state) {
  if (!state.calendars.length) return;
  const strip = document.createElement('div');
  strip.className = 'cal-chips';

  const hiddenIds = JSON.parse(localStorage.getItem('cal-hidden-ids') || '[]');

  for (const cal of state.calendars) {
    const chip = document.createElement('div');
    chip.className = 'cal-chip' + (hiddenIds.includes(cal.id) ? ' is-hidden' : '');

    const dot = document.createElement('span');
    dot.className = 'cal-chip__dot';
    dot.style.background = cal.backgroundColor;
    chip.appendChild(dot);
    chip.appendChild(document.createTextNode(cal.summary));

    chip.addEventListener('click', () => {
      const hidden = JSON.parse(localStorage.getItem('cal-hidden-ids') || '[]');
      const idx = hidden.indexOf(cal.id);
      if (idx === -1) hidden.push(cal.id);
      else hidden.splice(idx, 1);
      localStorage.setItem('cal-hidden-ids', JSON.stringify(hidden));
      const visible = state.calendars.map(c => c.id).filter(id => !hidden.includes(id));
      window.api?.calendar?.saveVisibility(visible).catch(() => {});
      chip.classList.toggle('is-hidden', hidden.includes(cal.id));
    });

    strip.appendChild(chip);
  }
  root.appendChild(strip);
}

// ── All-day strip helper ──────────────────────────────────────────────────────

function renderAllDayStrip(root, allDayEvents, mode, dates, openEventModal) {
  const strip = document.createElement('div');
  strip.className = `cal-allday cal-allday--${mode}`;

  const label = document.createElement('div');
  label.className = 'cal-allday__label';
  label.textContent = 'celod.';
  strip.appendChild(label);

  if (mode === 'day') {
    const col = document.createElement('div');
    col.className = 'cal-allday__col';
    for (const ev of allDayEvents) {
      col.appendChild(buildAllDayEl(ev, openEventModal));
    }
    strip.appendChild(col);
  } else {
    // week: CSS-grid spanning pills — one pill per event, spanning multiple columns
    const weekStart = dates[0];
    const weekEnd   = addDays(dates[6], 1); // exclusive
    const relevant  = allDayEvents.filter(e => {
      const evStart = e.start.slice(0, 10);
      const evEnd   = e.end.slice(0, 10);
      return evStart < weekEnd && evEnd > weekStart;
    });

    const sorted = [...relevant].sort((a, b) => {
      const startDiff = a.start.slice(0, 10).localeCompare(b.start.slice(0, 10));
      if (startDiff !== 0) return startDiff;
      return (b.end.slice(0, 10) > b.start.slice(0, 10) ? 1 : 0) -
             (a.end.slice(0, 10) > a.start.slice(0, 10) ? 1 : 0);
    });

    const rows = [];
    const eventRows = [];

    for (const ev of sorted) {
      const evStart = ev.start.slice(0, 10);
      const evEnd   = ev.end.slice(0, 10);

      const startIdx = Math.max(dates.indexOf(dates.find(d => d >= evStart) ?? dates[0]), 0);
      const colStart = startIdx + 2;
      let endIdx = dates.findIndex(d => d >= evEnd);
      if (endIdx === -1) endIdx = dates.length;
      const colEnd = Math.min(endIdx + 2, 9);

      let rowIdx = 0;
      while (true) {
        if (!rows[rowIdx]) { rows[rowIdx] = []; break; }
        const conflict = rows[rowIdx].some(span => colStart < span.colEnd && colEnd > span.colStart);
        if (!conflict) break;
        rowIdx++;
      }
      rows[rowIdx].push({ colStart, colEnd });
      eventRows.push({ ev, colStart, colEnd, row: rowIdx + 1 });
    }

    const totalRows = rows.length || 1;
    label.style.gridRow = `1 / span ${totalRows}`;

    // Background interaction cells — one per day column, placed BEFORE event pills
    // so event pills receive pointer events first (later in DOM = higher stacking)
    for (let i = 0; i < dates.length; i++) {
      const cell = document.createElement('div');
      cell.className = 'cal-allday__cell';
      cell.dataset.date = dates[i];
      cell.style.cssText = `grid-column:${i + 2};grid-row:1/span 10`;
      strip.appendChild(cell);
    }

    for (const { ev, colStart, colEnd, row } of eventRows) {
      const el = buildAllDayEl(ev, openEventModal);
      el.style.gridColumn = `${colStart} / ${colEnd}`;
      el.style.gridRow    = String(row);
      el.style.margin     = '2px 2px';
      strip.appendChild(el);
    }

    strip.style.minHeight = `${totalRows * 24 + 8}px`;
  }

  root.appendChild(strip);
  return strip;
}

/**
 * Attach drag-to-create handlers on the all-day strip for week view.
 * Dragging across day columns creates a multi-day all-day event.
 */
function attachAllDayCreateHandlers(stripEl, dates, showQCFn, openEventModal) {
  const ac = new AbortController();
  const { signal } = ac;
  stripEl._alldayCreateAC = ac;

  let creating = null; // { startIdx, endIdx }

  function dateIdxFromClientX(clientX) {
    const rect = stripEl.getBoundingClientRect();
    // Strip has a 52px label column, then 7 equal columns
    const labelW = 52;
    const x = clientX - rect.left - labelW;
    if (x < 0) return -1;
    const colW = (rect.width - labelW) / dates.length;
    const idx = Math.floor(x / colW);
    return (idx >= 0 && idx < dates.length) ? idx : -1;
  }

  function updateHighlight() {
    const lo = Math.min(creating.startIdx, creating.endIdx);
    const hi = Math.max(creating.startIdx, creating.endIdx);
    for (const cell of stripEl.querySelectorAll('.cal-allday__cell')) {
      const i = dates.indexOf(cell.dataset.date);
      cell.classList.toggle('cal-allday__cell--selecting', i >= lo && i <= hi);
    }
  }

  stripEl.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('.cal-allday-event')) return; // let event's own handler run
    const idx = dateIdxFromClientX(e.clientX);
    if (idx < 0) return;
    e.preventDefault();
    creating = { startIdx: idx, endIdx: idx };
    updateHighlight();
  }, { signal });

  document.addEventListener('mousemove', (e) => {
    if (!creating) return;
    const idx = dateIdxFromClientX(e.clientX);
    if (idx >= 0 && idx !== creating.endIdx) {
      creating.endIdx = idx;
      updateHighlight();
    }
  }, { signal });

  document.addEventListener('mouseup', async (e) => {
    if (!creating) return;
    const { startIdx, endIdx } = creating;
    creating = null;
    for (const cell of stripEl.querySelectorAll('.cal-allday__cell--selecting')) {
      cell.classList.remove('cal-allday__cell--selecting');
    }
    const lo = Math.min(startIdx, endIdx);
    const hi = Math.max(startIdx, endIdx);
    const startIso = dates[lo];
    const endIso   = dates[hi];
    const freshState = await getState();
    showQCFn({
      x: e.clientX, y: e.clientY,
      start: startIso, end: addDays(endIso, 1), isAllDay: true,
      async onSave(title) {
        try {
          const pCal = freshState.calendars.find(c => c.primary)?.id || 'primary';
          await window.api.calendar.createEvent(pCal, {
            summary: title, start: startIso, end: addDays(endIso, 1), isAllDay: true,
          });
          window.api.calendar.syncNow?.().catch(() => {});
        } catch (err) {
          await showToast('Nepodařilo se vytvořit událost: ' + (err.message || String(err)));
        }
      },
      onMoreOptions() {
        openEventModal({ _isNew: true, start: startIso, end: addDays(endIso, 1), isAllDay: true });
      },
    });
  }, { signal });
}

function buildAllDayEl(ev, openEventModal) {
  const el = document.createElement('div');
  el.className = 'cal-allday-event';
  const bg = ev.calendarColor || '#4285F4';
  el.style.background = bg;
  el.style.color = contrastColor(bg);
  el.textContent = ev.summary;
  el.addEventListener('click', () => openEventModal(ev));
  return el;
}

// ── Drag & drop — move events ─────────────────────────────────────────────────

function attachDragHandlers(root, state) {
  const allCols = root.querySelectorAll('.cal-col');
  if (!allCols.length) return;

  const ac = new AbortController();
  const { signal } = ac;
  root._calDragAC = ac;

  let dragging    = null;
  let ghost       = null;
  let snapPreview = null;

  function getColUnder(clientX) {
    for (const col of allCols) {
      const rect = col.getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right) return col;
    }
    return null;
  }

  function clientYToMins(col, clientY) {
    const rect      = col.getBoundingClientRect();
    const scroll    = col.closest('.cal-scroll');
    const scrollTop = scroll ? scroll.scrollTop : 0;
    const relY      = clientY - rect.top + scrollTop;
    const rawMins   = Math.round((relY / PX_PER_MIN) / SNAP_MINS) * SNAP_MINS;
    return Math.max(0, Math.min(rawMins, 23 * 60 + 45));
  }

  // Attach mousedown to every event (but not the resize handle)
  for (const eventEl of root.querySelectorAll('.cal-event')) {
    eventEl.addEventListener('mousedown', (e) => {
      if (e.target.dataset.resize) return;
      e.preventDefault();
      e.stopPropagation(); // prevent column drag-to-create handler

      const evId  = eventEl.dataset.eventId;
      const calId = eventEl.dataset.calId;
      const ev    = state.calendarEvents.find(x => x.id === evId && x.calendarId === calId);
      if (!ev || ev.isAllDay) return;

      const col       = eventEl.closest('.cal-col');
      if (!col) return;

      const startMins = parseInt(eventEl.dataset.startMin, 10);
      const endMins   = parseInt(eventEl.dataset.endMin, 10);
      const colRect   = col.getBoundingClientRect();
      const scroll    = col.closest('.cal-scroll');
      const scrollTop = scroll ? scroll.scrollTop : 0;
      const relY      = e.clientY - colRect.top + scrollTop;
      const offsetMins = relY / PX_PER_MIN - startMins;

      ghost = document.createElement('div');
      ghost.className = 'cal-drag-ghost';
      ghost.textContent = ev.summary;
      document.body.appendChild(ghost);

      snapPreview = document.createElement('div');
      snapPreview.className = 'cal-snap-preview';
      col.appendChild(snapPreview);

      eventEl.classList.add('is-dragging');

      dragging = {
        el: eventEl, ev,
        startMins, endMins,
        durationMins: endMins - startMins,
        offsetMins, col,
      };
    });
  }

  document.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    e.preventDefault();

    ghost.style.left = `${e.clientX + 12}px`;
    ghost.style.top  = `${e.clientY + 8}px`;

    const targetCol  = getColUnder(e.clientX) || dragging.col;
    const rawMins    = clientYToMins(targetCol, e.clientY) - Math.round(dragging.offsetMins / SNAP_MINS) * SNAP_MINS;
    const snapStart  = Math.max(0, Math.round(rawMins / SNAP_MINS) * SNAP_MINS);
    const snapEnd    = Math.min(snapStart + dragging.durationMins, 24 * 60);

    if (snapPreview.parentElement !== targetCol) {
      targetCol.appendChild(snapPreview);
    }
    snapPreview.style.top    = `${snapStart * PX_PER_MIN}px`;
    snapPreview.style.height = `${dragging.durationMins * PX_PER_MIN}px`;

    ghost.textContent = `${dragging.ev.summary}  ${minsToTimeStr(snapStart)} – ${minsToTimeStr(snapEnd)}`;
    dragging._snapStart  = snapStart;
    dragging._snapEnd    = snapEnd;
    dragging._targetCol  = targetCol;
  }, { signal });

  document.addEventListener('mouseup', async (e) => {
    if (!dragging) return;
    const { el, ev, _snapStart: snapStart, _snapEnd: snapEnd, _targetCol: targetCol } = dragging;

    el.classList.remove('is-dragging');
    ghost.remove();
    snapPreview.remove();
    ghost       = null;
    snapPreview = null;
    dragging    = null;

    if (snapStart == null || !targetCol) return;

    const targetDate = targetCol.dataset.date;
    const origDate   = (ev.start || '').slice(0, 10);
    if (targetDate === origDate && snapStart === isoToMins(ev.start)) return;

    const newStartISO = withLocalTZ(buildLocalISO(targetDate, snapStart));
    const newEndISO   = withLocalTZ(buildLocalISO(targetDate, snapEnd));

    // Optimistic update uses naive ISO for display consistency
    const displayStart = buildLocalISO(targetDate, snapStart);
    const displayEnd   = buildLocalISO(targetDate, snapEnd);
    const idx = state.calendarEvents.findIndex(x => x.id === ev.id);
    if (idx !== -1) {
      state.calendarEvents[idx] = { ...state.calendarEvents[idx], start: displayStart, end: displayEnd };
    }

    try {
      await window.api.calendar.moveEvent(ev.calendarId, ev.id, newStartISO, newEndISO, false);
    } catch (err) {
      if (idx !== -1) state.calendarEvents[idx] = ev;
      await showToast('Nepodařilo se přesunout: ' + err.message);
    }
  }, { signal });

  // ── Resize (drag bottom handle) ───────────────────────────────────────────
  let resizing = null;

  for (const eventEl of root.querySelectorAll('.cal-event')) {
    const handle = eventEl.querySelector('[data-resize]');
    if (!handle) continue;

    handle.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();

      const evId  = eventEl.dataset.eventId;
      const calId = eventEl.dataset.calId;
      const ev    = state.calendarEvents.find(x => x.id === evId && x.calendarId === calId);
      if (!ev || ev.isAllDay) return;

      const col = eventEl.closest('.cal-col');
      resizing = { el: eventEl, ev, col };
      eventEl.style.opacity = '0.7';
    });
  }

  document.addEventListener('mousemove', (e) => {
    if (!resizing) return;
    const { el, ev, col } = resizing;
    const startMins = parseInt(el.dataset.startMin, 10);
    const rawEnd    = clientYToMins(col, e.clientY);
    const snapEnd   = Math.max(startMins + SNAP_MINS, Math.round(rawEnd / SNAP_MINS) * SNAP_MINS);

    const newHeight = Math.max((snapEnd - startMins) * PX_PER_MIN, MIN_EVENT_H);
    el.style.height = `${newHeight}px`;

    const timeEl = el.querySelector('.cal-event__time');
    if (timeEl) timeEl.textContent = `${fmtTime(ev.start)} – ${minsToTimeStr(snapEnd)}`;

    resizing._snapEnd = snapEnd;
  }, { signal });

  document.addEventListener('mouseup', async () => {
    if (!resizing) return;
    const { el, ev, _snapEnd: snapEnd } = resizing;
    el.style.opacity = '';
    resizing = null;

    if (snapEnd == null) return;

    const dateIso      = (ev.start || '').slice(0, 10);
    const displayEnd   = buildLocalISO(dateIso, snapEnd);
    const newEndISO    = withLocalTZ(displayEnd);

    const idx = state.calendarEvents.findIndex(x => x.id === ev.id);
    if (idx !== -1) state.calendarEvents[idx] = { ...state.calendarEvents[idx], end: displayEnd };

    try {
      await window.api.calendar.moveEvent(ev.calendarId, ev.id, ev.start, newEndISO, false);
    } catch (err) {
      if (idx !== -1) state.calendarEvents[idx] = ev;
      const { toast } = await import('../components/toast.js');
      toast('Chyba při změně délky: ' + err.message);
    }
  }, { signal });
}

function buildLocalISO(dateIso, totalMins) {
  const h   = Math.floor(totalMins / 60);
  const min = totalMins % 60;
  return `${dateIso}T${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}:00`;
}

// Append the local UTC-offset to a naive local ISO string so Google Calendar
// API accepts it.  e.g. "2026-05-19T09:00:00" → "2026-05-19T09:00:00+02:00"
function withLocalTZ(naiveISO) {
  const d   = new Date(naiveISO);          // JS interprets naive ISO as local time
  const off = -d.getTimezoneOffset();      // minutes east of UTC (positive for UTC+N)
  const sign = off >= 0 ? '+' : '-';
  const hh   = String(Math.floor(Math.abs(off) / 60)).padStart(2, '0');
  const mm   = String(Math.abs(off) % 60).padStart(2, '0');
  return `${naiveISO}${sign}${hh}:${mm}`;
}

// Toast helper used by event creation/move error handlers
async function showToast(msg) {
  try { const { toast } = await import('../components/toast.js'); toast(msg); } catch { /* ignore */ }
}

// ── Feature 3: Drag-to-create selection in day/week timeline ──────────────────
/**
 * Attach mousedown-drag-mouseup handlers on day columns to draw a time selection
 * and show a quick-create popup on release. Short clicks (< 15 min span) also
 * trigger quick-create with a 60-min default.
 *
 * @param {HTMLElement} root - the content container
 * @param {function} showQuickCreateFn - showQuickCreate closure
 * @param {function} openEventModal - full modal opener
 * @param {function} renderContent - re-render callback
 */
function attachCreateDragHandlers(root, showQuickCreateFn, openEventModal, renderContent) {
  const allCols = root.querySelectorAll('.cal-col');
  if (!allCols.length) return;

  const ac = new AbortController();
  const { signal } = ac;
  root._calCreateAC = ac;

  let creating = null; // { col, iso, startMins, selEl, endMins }

  for (const colEl of allCols) {
    colEl.addEventListener('mousedown', (e) => {
      const isBackground =
        e.target === colEl ||
        e.target.classList.contains('cal-col__hour') ||
        e.target.classList.contains('cal-col__hour--half');
      if (!isBackground) return;
      e.preventDefault();

      const rect   = colEl.getBoundingClientRect();
      const scroll = colEl.closest('.cal-scroll');
      const relY   = e.clientY - rect.top + (scroll?.scrollTop ?? 0);
      const startMins = Math.round(relY / (15 * PX_PER_MIN)) * 15;

      const selEl = document.createElement('div');
      selEl.className = 'cal-create-selection';
      selEl.style.top    = `${startMins * PX_PER_MIN}px`;
      selEl.style.height = `${15 * PX_PER_MIN}px`;
      colEl.appendChild(selEl);

      creating = { col: colEl, iso: colEl.dataset.date, startMins, selEl, endMins: startMins + 15 };
    });
  }

  document.addEventListener('mousemove', (e) => {
    if (!creating) return;
    const { startMins, selEl, col } = creating;
    const rect   = col.getBoundingClientRect();
    const scroll = col.closest('.cal-scroll');
    const relY   = e.clientY - rect.top + (scroll?.scrollTop ?? 0);
    const endMins = Math.max(startMins + 15, Math.round(relY / (15 * PX_PER_MIN)) * 15);
    creating.endMins = endMins;

    selEl.style.top    = `${startMins * PX_PER_MIN}px`;
    selEl.style.height = `${Math.max((endMins - startMins) * PX_PER_MIN, 15)}px`;
    selEl.textContent  = `${minsToTimeStr(startMins)} – ${minsToTimeStr(endMins)}`;
  }, { signal });

  document.addEventListener('mouseup', async (e) => {
    if (!creating) return;
    const { col, iso, startMins, endMins, selEl } = creating;
    creating = null;
    selEl.remove();

    // Clamp start to valid range
    const clampedStart = Math.max(0, Math.min(startMins, 23 * 60));
    const isDrag = (endMins - startMins) >= 15;
    const actualEnd = isDrag ? endMins : clampedStart + 60;

    const newEv = {
      _isNew: true,
      start: buildLocalISO(iso, clampedStart),
      end:   buildLocalISO(iso, Math.min(actualEnd, 24 * 60 - 1)),
    };

    const freshState = await getState();
    showQuickCreateFn({
      x: e.clientX, y: e.clientY,
      start: newEv.start, end: newEv.end, isAllDay: false,
      async onSave(title) {
        try {
          const pCal = freshState.calendars.find(c => c.primary)?.id || 'primary';
          // Google Calendar API requires timezone offset on dateTime strings
          await window.api.calendar.createEvent(pCal, {
            summary: title,
            start: withLocalTZ(newEv.start),
            end:   withLocalTZ(newEv.end),
            isAllDay: false,
          });
          // syncNow pushes fresh events via IPC → onCalendarChanged → notify → auto re-render
          window.api.calendar.syncNow?.().catch(() => {});
        } catch (err) {
          await showToast('Nepodařilo se vytvořit událost: ' + (err.message || String(err)));
        }
      },
      onMoreOptions() { openEventModal(newEv); },
    });
  }, { signal });
}

// ── Week view ─────────────────────────────────────────────────────────────────

async function renderWeekMode(root, anchorIso, setAnchor, openEventModal, showQCFn) {
  const state    = await getState();
  const todayIso = state.todayIso;
  const dates    = getWeekDates(anchorIso);

  // Header
  const header = document.createElement('div');
  header.className = 'cal-header';

  const prevBtn = document.createElement('button');
  prevBtn.className = 'btn btn--ghost btn--sm';
  prevBtn.textContent = '<';
  prevBtn.addEventListener('click', () => setAnchor(addDays(dates[0], -7)));

  const nextBtn = document.createElement('button');
  nextBtn.className = 'btn btn--ghost btn--sm';
  nextBtn.textContent = '>';
  nextBtn.addEventListener('click', () => setAnchor(addDays(dates[0], 7)));

  const fmt = (iso) => {
    const d = new Date(iso + 'T00:00:00');
    return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}`;
  };
  const heading = document.createElement('h2');
  heading.className = 'cal-header__title';
  heading.textContent = `${fmt(dates[0])} – ${fmt(dates[6])} ${new Date(dates[6]+'T00:00:00').getFullYear()}`;

  header.appendChild(prevBtn);
  header.appendChild(heading);

  if (!dates.includes(todayIso)) {
    const todayBtn = document.createElement('button');
    todayBtn.className = 'btn btn--ghost btn--sm cal-header__today-btn';
    todayBtn.textContent = 'Dnes';
    todayBtn.addEventListener('click', () => setAnchor(todayIso));
    header.appendChild(todayBtn);
  }
  header.appendChild(nextBtn);
  root.appendChild(header);

  // All-day strip
  const allDayEvts = state.calendarEvents.filter(e => e.isAllDay);
  const alldayStrip = renderAllDayStrip(root, allDayEvts, 'week', dates, openEventModal);
  if (alldayStrip && showQCFn) {
    attachAllDayCreateHandlers(alldayStrip, dates, showQCFn, openEventModal);
  }

  // Week column headers
  const weekHdr = document.createElement('div');
  weekHdr.className = 'cal-week-header cal-week-header--7';
  weekHdr.appendChild(document.createElement('div')); // time-label spacer
  for (let i = 0; i < 7; i++) {
    const d   = new Date(dates[i] + 'T00:00:00');
    const isT = dates[i] === todayIso;
    const hdr = document.createElement('div');
    hdr.className = 'cal-week-col-hdr';
    hdr.innerHTML = `
      <div class="cal-week-col-hdr__name">${DAYS_WEEK_CS[i]}</div>
      <div class="cal-week-col-hdr__num${isT ? ' cal-week-col-hdr__num--today' : ''}">${d.getDate()}</div>
    `;
    weekHdr.appendChild(hdr);
  }
  root.appendChild(weekHdr);

  // Timeline
  const scroll = document.createElement('div');
  scroll.className = 'cal-scroll';
  const grid = document.createElement('div');
  grid.className = 'cal-grid cal-grid--week';
  grid.appendChild(buildTimeLabels());

  for (let i = 0; i < 7; i++) {
    const iso      = dates[i];
    const isToday  = iso === todayIso;
    const dayEvts  = state.calendarEvents.filter(e =>
      !e.isAllDay && (e.start || '').startsWith(iso));
    const colEl    = buildDayColumn(iso, dayEvts, isToday ? ' is-today' : '', openEventModal);
    attachNowLine(colEl, todayIso, iso);
    grid.appendChild(colEl);
  }

  scroll.appendChild(grid);
  root.appendChild(scroll);

  const scrollTo = dates.includes(todayIso)
    ? Math.max((new Date().getHours() - 1) * 60, 0)
    : 8 * 60;
  requestAnimationFrame(() => { scroll.scrollTop = scrollTo * PX_PER_MIN; });
}

// ── Month view helpers ─────────────────────────────────────────────────────────

/**
 * Returns the span in days of an event (all-day events use their date range;
 * timed events count as 1 day).
 *
 * @param {object} ev
 * @returns {number}
 */
function multiDayLength(ev) {
  if (!ev.isAllDay) return 1;
  const s = new Date(ev.start + 'T00:00:00');
  const e = new Date(ev.end   + 'T00:00:00');
  return Math.max(1, Math.round((e - s) / 86_400_000));
}

/**
 * Build a single week row for the month grid (Feature 1).
 *
 * @param {string[]} weekDates - 7 ISO date strings (Mon–Sun)
 * @param {object[]} allEvents - all calendar events
 * @param {string}   todayIso
 * @param {Set<string>} inMonthSet - ISO dates that belong to the current month
 * @param {function} switchToDay
 * @param {function} openEventModal
 * @returns {HTMLElement}
 */
function buildWeekRow(weekDates, allEvents, todayIso, inMonthSet, switchToDay, openEventModal) {
  const weekRow = document.createElement('div');
  weekRow.className = 'gcal-week-row';

  const weekStart = weekDates[0];
  const weekEnd   = addDays(weekDates[6], 1); // exclusive

  // Render 7 date cells (grid-row: 1)
  weekDates.forEach((iso, colIdx) => {
    const cell    = document.createElement('div');
    const isToday = iso === todayIso;
    const inMonth = inMonthSet.has(iso);
    cell.className = 'gcal-cell' +
      (isToday ? ' is-today' : '') +
      (!inMonth ? ' is-other-month' : '');
    cell.style.gridColumn = String(colIdx + 1);
    cell.style.gridRow    = '1';
    cell.dataset.date     = iso;

    const numRow  = document.createElement('div');
    numRow.className = 'gcal-cell__num-row';
    const numSpan = document.createElement('span');
    numSpan.className = 'gcal-cell__num' + (isToday ? ' gcal-cell__num--today' : '');
    numSpan.textContent = String(new Date(iso + 'T00:00:00').getDate());
    numSpan.addEventListener('click', (e) => { e.stopPropagation(); switchToDay(iso); });
    numRow.appendChild(numSpan);
    cell.appendChild(numRow);

    weekRow.appendChild(cell);
  });

  // Collect events that intersect this week
  const relevant = allEvents.filter(ev => {
    const evStart = ev.isAllDay ? ev.start.slice(0, 10) : (ev.start || '').slice(0, 10);
    const evEnd   = ev.isAllDay ? ev.end.slice(0, 10)   : addDays((ev.start || '').slice(0, 10), 1);
    return evStart < weekEnd && evEnd > weekStart;
  }).sort((a, b) => {
    const aLen = multiDayLength(a);
    const bLen = multiDayLength(b);
    if (bLen !== aLen) return bLen - aLen; // longer events first
    const aStart = a.isAllDay ? a.start : (a.start || '').slice(0, 10);
    const bStart = b.isAllDay ? b.start : (b.start || '').slice(0, 10);
    return aStart.localeCompare(bStart);
  });

  // Greedy row packing (rows 2, 3, … MAX_EVENT_ROWS+1)
  const rowSlots = {};          // rowSlots[eventRow] = [{colStart, colEnd}]
  const placed   = [];          // placed items
  const overflowByCol = new Array(7).fill(0);

  for (const ev of relevant) {
    const evStart = ev.isAllDay ? ev.start.slice(0, 10) : (ev.start || '').slice(0, 10);
    const evEnd   = ev.isAllDay ? ev.end.slice(0, 10)   : addDays((ev.start || '').slice(0, 10), 1);

    // Clamp to this week
    const clampedStart = evStart < weekStart ? weekStart : evStart;
    const clampedEnd   = evEnd   > weekEnd   ? weekEnd   : evEnd;

    // colStart / colEnd (1-indexed for CSS grid)
    const colStartIdx = weekDates.indexOf(clampedStart);
    const colStart    = (colStartIdx === -1 ? 0 : colStartIdx) + 1;
    let endIdx = weekDates.findIndex(d => d >= clampedEnd);
    if (endIdx === -1) endIdx = 7;
    const colEnd = endIdx + 1; // exclusive end in CSS grid

    // Find first available event row (2-based, up to MAX_EVENT_ROWS+1)
    let eventRow = 2;
    while (eventRow <= MAX_EVENT_ROWS + 1) {
      const slots    = rowSlots[eventRow] || [];
      const conflict = slots.some(s => colStart < s.colEnd && colEnd > s.colStart);
      if (!conflict) break;
      eventRow++;
    }

    if (eventRow > MAX_EVENT_ROWS + 1) {
      // Too many events for visible rows — count overflow per column
      for (let c = colStart - 1; c < colEnd - 1; c++) {
        overflowByCol[c]++;
      }
    } else {
      if (!rowSlots[eventRow]) rowSlots[eventRow] = [];
      rowSlots[eventRow].push({ colStart, colEnd });
      placed.push({
        ev, colStart, colEnd, eventRow,
        startsBeforeWeek: evStart < weekStart,
        endsAfterWeek:    evEnd   > weekEnd,
      });
    }
  }

  // Render placed events
  for (const { ev, colStart, colEnd, eventRow, startsBeforeWeek, endsAfterWeek } of placed) {
    const pill = document.createElement('div');
    pill.className = 'gcal-month-event';
    if (startsBeforeWeek) pill.classList.add('gcal-month-event--continues-left');
    if (endsAfterWeek)   pill.classList.add('gcal-month-event--continues-right');

    const bg = ev.calendarColor || '#4285F4';
    pill.style.background  = bg;
    pill.style.color       = contrastColor(bg);
    pill.style.gridColumn  = `${colStart} / ${colEnd}`;
    pill.style.gridRow     = String(eventRow);
    pill.textContent       = ev.summary;

    // Store IDs for drag handler
    pill.dataset.eventId = ev.id;
    pill.dataset.calId   = ev.calendarId;

    pill.addEventListener('click', (e) => { e.stopPropagation(); openEventModal(ev); });
    weekRow.appendChild(pill);
  }

  // Render "+N" overflow chips per column
  const overflowRow = MAX_EVENT_ROWS + 2;
  for (let c = 0; c < 7; c++) {
    if (overflowByCol[c] > 0) {
      const more = document.createElement('div');
      more.className    = 'gcal-event--more';
      more.style.gridColumn = String(c + 1);
      more.style.gridRow    = String(overflowRow);
      more.textContent  = `+${overflowByCol[c]}`;
      weekRow.appendChild(more);
    }
  }

  return weekRow;
}

// ── Month view ─────────────────────────────────────────────────────────────────

async function renderMonthCalMode(root, year, month, setMonth, switchToDay, openEventModal) {
  const state    = await getState();
  const todayIso = state.todayIso;

  // Header
  const header = document.createElement('div');
  header.className = 'cal-header';

  const prevBtn = document.createElement('button');
  prevBtn.className = 'btn btn--ghost btn--sm';
  prevBtn.textContent = '<';
  prevBtn.addEventListener('click', () => { const {year:y,month:m}=offsetMonth(year,month,-1); setMonth(y,m); });

  const nextBtn = document.createElement('button');
  nextBtn.className = 'btn btn--ghost btn--sm';
  nextBtn.textContent = '>';
  nextBtn.addEventListener('click', () => { const {year:y,month:m}=offsetMonth(year,month,1); setMonth(y,m); });

  const heading = document.createElement('h2');
  heading.className = 'cal-header__title';
  heading.textContent = `${MONTHS_FULL_CS[month]} ${year}`;

  header.appendChild(prevBtn);
  header.appendChild(heading);

  const td = new Date(todayIso + 'T00:00:00');
  if (year !== td.getFullYear() || month !== td.getMonth()) {
    const todayBtn = document.createElement('button');
    todayBtn.className = 'btn btn--ghost btn--sm cal-header__today-btn';
    todayBtn.textContent = 'Dnes';
    todayBtn.addEventListener('click', () => { const d = new Date(); setMonth(d.getFullYear(), d.getMonth()); });
    header.appendChild(todayBtn);
  }
  header.appendChild(nextBtn);
  root.appendChild(header);

  // Day-of-week header row
  const dayHdr = document.createElement('div');
  dayHdr.className = 'gcal-header';
  for (const name of DAYS_WEEK_CS) {
    const c = document.createElement('div');
    c.className = 'gcal-header__day';
    c.textContent = name;
    dayHdr.appendChild(c);
  }
  root.appendChild(dayHdr);

  // Grid — week-row structure
  const grid = document.createElement('div');
  grid.className = 'gcal-grid';

  const cells      = getMonthGrid(year, month);
  const inMonthSet = new Set(cells.filter(c => c.inMonth).map(c => c.iso));

  // Split cells into week arrays
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7).map(c => c.iso));
  }

  for (const weekDates of weeks) {
    grid.appendChild(buildWeekRow(
      weekDates, state.calendarEvents, todayIso, inMonthSet,
      switchToDay, openEventModal,
    ));
  }

  root.appendChild(grid);
}

// ── Feature 4: Month view drag & drop ─────────────────────────────────────────
/**
 * Allow dragging .gcal-month-event pills between day cells in the month grid.
 * Also handles drag-to-create on empty cells.
 *
 * @param {HTMLElement} gridEl
 * @param {object}      state
 * @param {function}    showQCFn
 * @param {function}    openEventModal
 */
function attachMonthDragHandlers(gridEl, state, showQCFn, openEventModal) {
  let dragging    = null; // { ev, el, ghost }
  let hoveredCell = null;
  let creating    = null; // { startIso, endIso }

  for (const pill of gridEl.querySelectorAll('.gcal-month-event')) {
    pill.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation(); // prevent cell click

      const evId  = pill.dataset.eventId;
      const calId = pill.dataset.calId;
      const ev    = state.calendarEvents.find(x => x.id === evId && x.calendarId === calId);
      if (!ev) return;

      const ghost = document.createElement('div');
      ghost.className  = 'cal-drag-ghost';
      ghost.textContent = ev.summary;
      document.body.appendChild(ghost);

      pill.style.opacity = '0.4';
      dragging = { ev, el: pill, ghost };
    });
  }

  const ac = new AbortController();
  const { signal } = ac;
  gridEl._monthDragAC = ac;

  // ── Drag-to-create on empty cells ─────────────────────────────────────────────
  gridEl.addEventListener('mousedown', async (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('.gcal-month-event')) return; // pill drag handled above
    const cell = e.target.closest('.gcal-cell');
    if (!cell?.dataset.date) return;
    e.preventDefault();
    const iso = cell.dataset.date;
    creating = { startIso: iso, endIso: iso };
    cell.classList.add('cal-month-creating');
  }, { signal });

  document.addEventListener('mousemove', (e) => {
    if (dragging) {
      dragging.ghost.style.left = `${e.clientX + 12}px`;
      dragging.ghost.style.top  = `${e.clientY + 8}px`;

      // Find cell under cursor
      const el   = document.elementFromPoint(e.clientX, e.clientY);
      const cell = el?.closest('.gcal-cell');
      if (cell !== hoveredCell) {
        hoveredCell?.classList.remove('cal-drop-target');
        hoveredCell = cell;
        cell?.classList.add('cal-drop-target');
      }
    }

    if (creating) {
      const el2  = document.elementFromPoint(e.clientX, e.clientY);
      const cell = el2?.closest('.gcal-cell');
      if (cell?.dataset.date && cell.dataset.date !== creating.endIso) {
        creating.endIso = cell.dataset.date;
        // update selection highlight
        const lo = creating.startIso <= creating.endIso ? creating.startIso : creating.endIso;
        const hi = creating.startIso <= creating.endIso ? creating.endIso : creating.startIso;
        for (const c of gridEl.querySelectorAll('.gcal-cell')) {
          c.classList.toggle('cal-month-creating', c.dataset.date >= lo && c.dataset.date <= hi);
        }
      }
    }
  }, { signal });

  document.addEventListener('mouseup', async (e) => {
    if (dragging) {
      const { ev, el, ghost } = dragging;
      dragging = null;
      ghost.remove();
      el.style.opacity = '';
      hoveredCell?.classList.remove('cal-drop-target');

      const targetIso = hoveredCell?.dataset.date;
      hoveredCell = null;

      if (targetIso) {
        const origStart = ev.isAllDay ? ev.start.slice(0, 10) : (ev.start || '').slice(0, 10);
        if (targetIso !== origStart) {
          const diffDays = Math.round(
            (new Date(targetIso + 'T00:00:00') - new Date(origStart + 'T00:00:00')) / 86_400_000,
          );

          let newStart, newEnd;
          if (ev.isAllDay) {
            newStart = targetIso;
            newEnd   = addDays(ev.end.slice(0, 10), diffDays);
          } else {
            const origDate    = new Date(ev.start);
            origDate.setDate(origDate.getDate() + diffDays);
            const displayStart = buildLocalISO(toIso(origDate), origDate.getHours() * 60 + origDate.getMinutes());
            const endDate     = new Date(ev.end);
            endDate.setDate(endDate.getDate() + diffDays);
            const displayEnd  = buildLocalISO(toIso(endDate), endDate.getHours() * 60 + endDate.getMinutes());
            newStart = displayStart;
            newEnd   = displayEnd;
          }

          // Optimistic update (use display values — no TZ suffix for local state)
          const idx = state.calendarEvents.findIndex(x => x.id === ev.id);
          if (idx !== -1) state.calendarEvents[idx] = { ...ev, start: newStart, end: newEnd };

          // API call needs RFC3339 with timezone offset for timed events
          const apiStart = ev.isAllDay ? newStart : withLocalTZ(newStart);
          const apiEnd   = ev.isAllDay ? newEnd   : withLocalTZ(newEnd);
          try {
            await window.api.calendar.moveEvent(ev.calendarId, ev.id, apiStart, apiEnd, ev.isAllDay ?? false);
          } catch (err) {
            if (idx !== -1) state.calendarEvents[idx] = ev;
            const { toast } = await import('../components/toast.js');
            toast('Nepodařilo se přesunout: ' + err.message);
          }
          // Re-render triggered automatically via notify() from IPC syncNow callback
        }
      }
    }

    if (creating) {
      const { startIso, endIso } = creating;
      creating = null;
      for (const c of gridEl.querySelectorAll('.gcal-cell.cal-month-creating')) {
        c.classList.remove('cal-month-creating');
      }
      const lo = startIso <= endIso ? startIso : endIso;
      const hi = startIso <= endIso ? endIso : startIso;
      const freshState = await getState();
      showQCFn({
        x: e.clientX, y: e.clientY,
        start: lo, end: addDays(hi, 1), isAllDay: true,
        async onSave(title) {
          try {
            const pCal = freshState.calendars.find(c => c.primary)?.id || 'primary';
            await window.api.calendar.createEvent(pCal, {
              summary: title, start: lo, end: addDays(hi, 1), isAllDay: true,
            });
            window.api.calendar.syncNow?.().catch(() => {});
          } catch (err) {
            await showToast('Nepodařilo se vytvořit událost: ' + (err.message || String(err)));
          }
        },
        onMoreOptions() {
          openEventModal({ _isNew: true, start: lo, end: addDays(hi, 1), isAllDay: true });
        },
      });
    }
  }, { signal });
}

// ── Export main render function ───────────────────────────────────────────────

export async function renderCalendar(root) {
  const state = await getState();

  const savedMode = localStorage.getItem('cal-view-mode') || 'day';
  let mode          = savedMode;
  let currentDayIso = state.todayIso;
  let weekAnchorIso = state.todayIso;
  const now         = new Date();
  let monthYear     = now.getFullYear();
  let monthMonth    = now.getMonth();

  const wrapper = document.createElement('div');
  wrapper.className = 'cal-view';
  root.appendChild(wrapper);

  // Top control row: mode selector (left) + new event button (right)
  const topRow = document.createElement('div');
  topRow.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px;flex-shrink:0';

  const segCtrl = document.createElement('div');
  segCtrl.className = 'seg-ctrl';

  const MODES = [
    { key: 'day',   label: 'Den'    },
    { key: 'week',  label: 'Týden'  },
    { key: 'month', label: 'Měsíc'  },
  ];

  for (const m of MODES) {
    const btn = document.createElement('button');
    btn.className = 'seg-ctrl__btn' + (mode === m.key ? ' is-active' : '');
    btn.dataset.mode = m.key;
    btn.textContent = m.label;
    btn.addEventListener('click', () => {
      if (mode === m.key) return;
      mode = m.key;
      localStorage.setItem('cal-view-mode', mode);
      segCtrl.querySelectorAll('.seg-ctrl__btn').forEach(b =>
        b.classList.toggle('is-active', b.dataset.mode === mode));
      renderContent();
    });
    segCtrl.appendChild(btn);
  }

  const newBtn = document.createElement('button');
  newBtn.className = 'btn btn--sm';
  newBtn.textContent = '+ Nová událost';
  newBtn.addEventListener('click', () => openEventModal(null));

  topRow.appendChild(segCtrl);
  topRow.appendChild(newBtn);
  wrapper.appendChild(topRow);

  // Content area
  const content = document.createElement('div');
  content.style.cssText = 'flex:1;display:flex;flex-direction:column;overflow:hidden';
  wrapper.appendChild(content);

  // Event modal opener
  async function openEventModal(ev) {
    const { openCalendarEventModal } = await import('../components/event-modal.js');
    await openCalendarEventModal(ev, state.calendars);
    if (window.api?.calendar?.syncNow) await window.api.calendar.syncNow().catch(() => {});
    renderContent();
  }

  // Quick-create popup — delegates to module-level showQuickCreate, injecting live calendars.
  function _showQC({ x, y, start, end, isAllDay, onSave, onMoreOptions }) {
    showQuickCreate({ x, y, start, end, isAllDay, calendars: state.calendars, onSave, onMoreOptions });
  }

  // Navigation callbacks
  function setDayDate(iso) { currentDayIso = iso; renderContent(); }
  function setWeekAnchor(iso) { weekAnchorIso = iso; renderContent(); }
  function setMonth(y, m) { monthYear = y; monthMonth = m; renderContent(); }
  function switchToDay(iso) {
    currentDayIso = iso; mode = 'day';
    localStorage.setItem('cal-view-mode', 'day');
    segCtrl.querySelectorAll('.seg-ctrl__btn').forEach(b =>
      b.classList.toggle('is-active', b.dataset.mode === 'day'));
    renderContent();
  }

  let renderGen = 0;
  async function renderContent() {
    const gen = ++renderGen;
    // Abort any active drag/create listeners from previous render
    if (content._calDragAC)   { content._calDragAC.abort();   content._calDragAC   = null; }
    if (content._calCreateAC) { content._calCreateAC.abort(); content._calCreateAC = null; }
    // Month drag AC lives on the grid element which is discarded with innerHTML = ''
    content.innerHTML = '';
    const freshState = await getState();
    if (gen !== renderGen) return;

    if (mode === 'day') {
      await renderDayMode(content, currentDayIso, setDayDate, openEventModal);
    } else if (mode === 'week') {
      await renderWeekMode(content, weekAnchorIso, setWeekAnchor, openEventModal, _showQC);
    } else {
      await renderMonthCalMode(
        content, monthYear, monthMonth, setMonth, switchToDay,
        openEventModal,
      );
    }

    if (gen !== renderGen) { content.innerHTML = ''; return; }

    if (mode === 'day' || mode === 'week') {
      attachDragHandlers(content, freshState);
      attachCreateDragHandlers(content, _showQC, openEventModal, renderContent);
    }

    if (mode === 'month') {
      const monthGrid = content.querySelector('.gcal-grid');
      if (monthGrid) attachMonthDragHandlers(monthGrid, freshState, _showQC, openEventModal);
    }
  }

  // Subscribe to state so background polls refresh the view
  if (_subscribe) {
    let rendering = false;
    _subscribe(() => {
      if (rendering || (_state?.currentView !== 'calendar')) return;
      rendering = true;
      renderContent().finally(() => { rendering = false; });
    });
  }

  await renderContent();
}
