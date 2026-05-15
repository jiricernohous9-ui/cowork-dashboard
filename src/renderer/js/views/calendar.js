/**
 * Calendar view — full Google Calendar replacement.
 * Day / Week / Month modes with 24h timeline, drag & drop, and GCal sync.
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

  // Click-to-create: clicking empty background opens create modal with pre-filled time
  colEl.addEventListener('click', (e) => {
    const isBackground =
      e.target === colEl ||
      e.target.classList.contains('cal-col__hour') ||
      e.target.classList.contains('cal-col__hour--half');
    if (!isBackground) return;

    const rect   = colEl.getBoundingClientRect();
    const scroll = colEl.closest('.cal-scroll');
    const relY   = e.clientY - rect.top + (scroll?.scrollTop ?? 0);
    const mins   = Math.round(relY / (15 * PX_PER_MIN)) * 15;
    const clampedMins = Math.max(0, Math.min(mins, 23 * 60));
    openModal({ _isNew: true, start: buildLocalISO(iso, clampedMins), end: buildLocalISO(iso, clampedMins + 60) });
  });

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

  // All-day events strip (no chip strip — calendars are toggled in the sidebar)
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
    // Filter events that intersect any day in this week
    const weekStart = dates[0];
    const weekEnd   = addDays(dates[6], 1); // exclusive
    const relevant  = allDayEvents.filter(e => {
      const evStart = e.start.slice(0, 10);
      const evEnd   = e.end.slice(0, 10);
      return evStart < weekEnd && evEnd > weekStart;
    });

    // Sort by start date, then by duration descending (longer events on top)
    const sorted = [...relevant].sort((a, b) => {
      const startDiff = a.start.slice(0, 10).localeCompare(b.start.slice(0, 10));
      if (startDiff !== 0) return startDiff;
      // longer events first
      return (b.end.slice(0, 10) > b.start.slice(0, 10) ? 1 : 0) -
             (a.end.slice(0, 10) > a.start.slice(0, 10) ? 1 : 0);
    });

    // Greedy row assignment: each row is an array of [colStart, colEnd] spans already occupied
    const rows = []; // rows[rowIdx] = array of {colStart, colEnd}
    const eventRows = []; // eventRows[i] = { ev, colStart, colEnd, row }

    for (const ev of sorted) {
      const evStart = ev.start.slice(0, 10);
      const evEnd   = ev.end.slice(0, 10);

      // Grid column indices (1-indexed, offset +2 for label column)
      const startIdx = Math.max(dates.indexOf(dates.find(d => d >= evStart) ?? dates[0]), 0);
      // colStart in grid terms (label = col 1, day[0] = col 2, day[1] = col 3, ...)
      const colStart = startIdx + 2;
      // endIdx: first date that is >= evEnd (exclusive boundary)
      let endIdx = dates.findIndex(d => d >= evEnd);
      if (endIdx === -1) endIdx = dates.length; // spans past the week end
      const colEnd = Math.min(endIdx + 2, 9); // max grid col = 9 (after 7 day cols)

      // Find the first row with no overlap at [colStart, colEnd)
      let rowIdx = 0;
      while (true) {
        if (!rows[rowIdx]) { rows[rowIdx] = []; break; }
        const conflict = rows[rowIdx].some(span => colStart < span.colEnd && colEnd > span.colStart);
        if (!conflict) break;
        rowIdx++;
      }
      rows[rowIdx].push({ colStart, colEnd });
      eventRows.push({ ev, colStart, colEnd, row: rowIdx + 1 }); // CSS grid rows are 1-indexed
    }

    const totalRows = rows.length || 1;

    // Label spans all event rows
    label.style.gridRow = `1 / span ${totalRows}`;

    // Place event pills directly into the strip using grid positioning
    for (const { ev, colStart, colEnd, row } of eventRows) {
      const el = buildAllDayEl(ev, openEventModal);
      el.style.gridColumn = `${colStart} / ${colEnd}`;
      el.style.gridRow    = String(row);
      el.style.margin     = '2px 2px';
      strip.appendChild(el);
    }

    // Update strip min-height to accommodate all rows
    strip.style.minHeight = `${totalRows * 24 + 8}px`;
  }

  root.appendChild(strip);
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

  // Create AbortController so all document listeners can be removed when the view re-renders
  const ac = new AbortController();
  const { signal } = ac;
  // Store on root so renderContent can abort on next render
  root._calDragAC = ac;

  let dragging    = null;  // { el, ev, durationMins, offsetMins, col, _snapStart, _snapEnd, _targetCol }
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
      if (e.target.dataset.resize) return; // handled by Task 10
      e.preventDefault();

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

      // Ghost (floating label following cursor)
      ghost = document.createElement('div');
      ghost.className = 'cal-drag-ghost';
      ghost.textContent = ev.summary;
      document.body.appendChild(ghost);

      // Snap preview (shown on target column)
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

    // Move ghost label
    ghost.style.left = `${e.clientX + 12}px`;
    ghost.style.top  = `${e.clientY + 8}px`;

    // Find target column
    const targetCol  = getColUnder(e.clientX) || dragging.col;
    const rawMins    = clientYToMins(targetCol, e.clientY) - Math.round(dragging.offsetMins / SNAP_MINS) * SNAP_MINS;
    const snapStart  = Math.max(0, Math.round(rawMins / SNAP_MINS) * SNAP_MINS);
    const snapEnd    = Math.min(snapStart + dragging.durationMins, 24 * 60);

    // Move snap preview to target column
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

    // Cleanup UI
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

    // Build new ISO start/end
    const newStartISO = buildLocalISO(targetDate, snapStart);
    const newEndISO   = buildLocalISO(targetDate, snapEnd);

    // Optimistic update in state
    const idx = state.calendarEvents.findIndex(x => x.id === ev.id);
    if (idx !== -1) {
      state.calendarEvents[idx] = { ...state.calendarEvents[idx], start: newStartISO, end: newEndISO };
    }

    try {
      await window.api.calendar.moveEvent(ev.calendarId, ev.id, newStartISO, newEndISO, false);
    } catch (err) {
      // Rollback
      if (idx !== -1) state.calendarEvents[idx] = ev;
      const { toast } = await import('../components/toast.js');
      toast('Nepodařilo se přesunout: ' + err.message);
    }
  }, { signal });

  // ── Resize (drag bottom handle) ───────────────────────────────────────────
  let resizing = null; // { el, ev, col }

  for (const eventEl of root.querySelectorAll('.cal-event')) {
    const handle = eventEl.querySelector('[data-resize]');
    if (!handle) continue;

    handle.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation(); // don't trigger move drag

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

    const dateIso   = (ev.start || '').slice(0, 10);
    const newEndISO = buildLocalISO(dateIso, snapEnd);

    const idx = state.calendarEvents.findIndex(x => x.id === ev.id);
    if (idx !== -1) state.calendarEvents[idx] = { ...state.calendarEvents[idx], end: newEndISO };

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
    // Clicking the date number navigates to day view
    numSpan.addEventListener('click', (e) => { e.stopPropagation(); switchToDay(iso); });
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
      const pillBg = ev.calendarColor || '#4285F4';
      pill.style.background = pillBg;
      pill.style.color = contrastColor(pillBg);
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

    // Clicking the cell body opens create modal pre-filled with that date
    cell.addEventListener('click', () => openEventModal({ _isNew: true, start: iso, end: addDays(iso, 1) }));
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

  // Top control row: mode selector (left) + new event button (right)
  const topRow = document.createElement('div');
  topRow.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px;flex-shrink:0';

  const segCtrl = document.createElement('div');
  segCtrl.className = 'seg-ctrl';
  // no margin-bottom — topRow handles vertical spacing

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
    // Abort any active drag listeners from previous render
    if (content._calDragAC) { content._calDragAC.abort(); content._calDragAC = null; }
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
