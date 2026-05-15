/**
 * Calendar view — full Google Calendar replacement.
 * Day / Week / Month modes with 24h timeline, drag & drop, and GCal sync.
 */

import { getWeekDates, getMonthGrid, DAYS_CS } from './daily.js';

// ── Lazy state refs (avoid module-level window access for tests) ──────────────
let _state       = null;
let _refreshAll  = null;

async function getState() {
  if (_state) return _state;
  const m = await import('../state.js');
  _state      = m.state;
  _refreshAll = m.refreshAll;
  return _state;
}

// ── Constants ─────────────────────────────────────────────────────────────────
const PX_PER_MIN = 1;       // 1px = 1 minute → 60px per hour, 1440px for 24h
const SNAP_MINS  = 15;      // drag snaps to 15-minute slots
const MIN_EVENT_H = 20;     // minimum event height in px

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

  el.style.top        = `${startMins * PX_PER_MIN}px`;
  el.style.height     = `${Math.max(durMins * PX_PER_MIN, MIN_EVENT_H)}px`;
  el.style.left       = `${leftPct + 0.5}%`;
  el.style.right      = `${rightPct + 0.5}%`;
  el.style.background = ev.calendarColor || '#4285F4';

  const showTime = durMins * PX_PER_MIN >= 40;
  el.innerHTML = `
    <div class="cal-event__title">${esc(ev.summary)}</div>
    ${showTime ? `<div class="cal-event__time">${fmtTime(ev.start)} – ${fmtTime(ev.end)}</div>` : ''}
    <div class="cal-event__handle" data-resize="true"></div>
  `;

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

  // Calendar visibility chips
  renderCalChips(root, state);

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
  label.textContent = 'celodenní';
  strip.appendChild(label);

  if (mode === 'day') {
    const col = document.createElement('div');
    col.className = 'cal-allday__col';
    for (const ev of allDayEvents) {
      col.appendChild(buildAllDayEl(ev, openEventModal));
    }
    strip.appendChild(col);
  } else {
    // week: one column per day
    for (const iso of dates) {
      const col = document.createElement('div');
      col.className = 'cal-allday__col';
      const dayEvents = allDayEvents.filter(e => {
        const start = e.start.slice(0, 10);
        const end   = e.end.slice(0, 10);
        return start <= iso && end > iso;
      });
      for (const ev of dayEvents) col.appendChild(buildAllDayEl(ev, openEventModal));
      strip.appendChild(col);
    }
  }

  root.appendChild(strip);
}

function buildAllDayEl(ev, openEventModal) {
  const el = document.createElement('div');
  el.className = 'cal-allday-event';
  el.style.background = ev.calendarColor || '#4285F4';
  el.textContent = ev.summary;
  el.addEventListener('click', () => openEventModal(ev));
  return el;
}

// ── Stub for drag (implemented in Task 9) ────────────────────────────────────
function attachDragHandlers(root, state) {
  // Stub — full implementation added in Task 9
}

// ── Week view ─────────────────────────────────────────────────────────────────

async function renderWeekMode(root, anchorIso, setAnchor, openEventModal) {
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

  renderCalChips(root, state);

  // All-day strip (7 columns)
  const allDayEvts = state.calendarEvents.filter(e => e.isAllDay);
  renderAllDayStrip(root, allDayEvts, 'week', dates, openEventModal);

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

  renderCalChips(root, state);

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

  // Grid
  const grid = document.createElement('div');
  grid.className = 'gcal-grid';

  const cells   = getMonthGrid(year, month);
  const MAX_VIS = 3;

  for (const { iso, inMonth } of cells) {
    const cell    = document.createElement('div');
    const isToday = iso === todayIso;
    cell.className = 'gcal-cell' + (isToday ? ' is-today' : '') + (!inMonth ? ' is-other-month' : '');

    const d = new Date(iso + 'T00:00:00');
    const numRow = document.createElement('div');
    numRow.className = 'gcal-cell__num-row';
    const numSpan = document.createElement('span');
    numSpan.className = 'gcal-cell__num' + (isToday ? ' gcal-cell__num--today' : '');
    numSpan.textContent = String(d.getDate());
    numRow.appendChild(numSpan);
    cell.appendChild(numRow);

    // GCal events on this day
    const dayEvts = state.calendarEvents.filter(e => {
      const dateStr = e.isAllDay ? e.start.slice(0,10) : (e.start||'').slice(0,10);
      return dateStr === iso;
    });

    const visible  = dayEvts.slice(0, MAX_VIS);
    const overflow = dayEvts.length - visible.length;

    for (const ev of visible) {
      const pill = document.createElement('div');
      pill.className = 'gcal-event';
      pill.style.cssText = `background:${ev.calendarColor};color:#fff`;
      pill.textContent = ev.summary;
      pill.addEventListener('click', (e) => { e.stopPropagation(); openEventModal(ev); });
      cell.appendChild(pill);
    }

    if (overflow > 0) {
      const more = document.createElement('div');
      more.className = 'gcal-event--more';
      more.textContent = `+${overflow} další`;
      cell.appendChild(more);
    }

    cell.addEventListener('click', () => switchToDay(iso));
    grid.appendChild(cell);
  }

  root.appendChild(grid);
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

  // Mode segmented control
  const segCtrl = document.createElement('div');
  segCtrl.className = 'seg-ctrl';
  segCtrl.style.cssText = 'margin-bottom:14px;width:fit-content;flex-shrink:0';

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
  wrapper.appendChild(segCtrl);

  // "+ New event" button
  const newBtn = document.createElement('button');
  newBtn.className = 'btn btn--sm';
  newBtn.style.cssText = 'position:absolute;right:28px;top:24px;z-index:5';
  newBtn.textContent = '+ Nová událost';
  newBtn.addEventListener('click', () => openEventModal(null));
  root.appendChild(newBtn);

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
    content.innerHTML = '';
    const freshState = await getState();
    if (mode === 'day') {
      await renderDayMode(content, currentDayIso, setDayDate, openEventModal);
    } else if (mode === 'week') {
      await renderWeekMode(content, weekAnchorIso, setWeekAnchor, openEventModal);
    } else {
      await renderMonthCalMode(content, monthYear, monthMonth, setMonth, switchToDay, openEventModal);
    }
    if (gen !== renderGen) { content.innerHTML = ''; return; }
    // Wire drag & drop for timed events
    if (mode === 'day' || mode === 'week') {
      attachDragHandlers(content, freshState);
    }
  }

  await renderContent();
}
