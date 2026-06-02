// src/renderer/js/components/event-modal.js
import { openModal } from './modal.js';
import { toast } from './toast.js';

function esc(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

// Formats a Date to "YYYY-MM-DDTHH:MM" (value for datetime-local input)
function toLocalDT(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (isNaN(d)) return '';
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Converts datetime-local value to ISO string
function localDTtoISO(val) {
  if (!val) return '';
  const d = new Date(val); // interprets as local time
  return d.toISOString();
}

// Builds RRULE string from recurrence key
function buildRRule(key) {
  const map = {
    daily:   'RRULE:FREQ=DAILY',
    weekly:  'RRULE:FREQ=WEEKLY',
    monthly: 'RRULE:FREQ=MONTHLY',
    yearly:  'RRULE:FREQ=YEARLY',
  };
  return map[key] ? [map[key]] : null;
}

// Extracts recurrence key from RRULE array
function parseRecurrence(recurrence) {
  if (!recurrence?.length) return 'none';
  const r = recurrence[0];
  if (r.includes('FREQ=DAILY'))   return 'daily';
  if (r.includes('FREQ=WEEKLY'))  return 'weekly';
  if (r.includes('FREQ=MONTHLY')) return 'monthly';
  if (r.includes('FREQ=YEARLY'))  return 'yearly';
  return 'none';
}

function toIsoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

/**
 * Opens a modal to create or edit a Google Calendar event.
 *
 * @param {object|null} event - Existing event object, or null to create new.
 * @param {Array}       calendars - Array of calendar objects from state.calendars.
 * @returns {Promise<'saved'|'deleted'|'cancelled'>}
 */
export function openCalendarEventModal(event, calendars) {
  // _isNew flag means: treat as new event but with pre-filled start/end
  const isNew = !event || event._isNew;
  const primaryCal = calendars.find(c => c.primary)?.id || 'primary';

  // Default start = next full hour, end = +1h
  const nowRounded = (() => {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    d.setHours(d.getHours() + 1);
    return d;
  })();
  const defaultEnd = new Date(nowRounded.getTime() + 60 * 60_000);

  // Detect whether the incoming start/end look like date-only (all-day) strings
  const prefillIsAllDay = event?._isNew && event.start && !event.start.includes('T');

  const ev = (event && !event._isNew) ? event : {
    summary: '', description: '', location: '',
    start: event?.start
      ? (event.start.includes('T') ? event.start : event.start + 'T00:00:00')
      : nowRounded.toISOString(),
    end: event?.end
      ? (event.end.includes('T') ? event.end : event.end + 'T00:00:00')
      : defaultEnd.toISOString(),
    isAllDay: prefillIsAllDay,
    recurrence: null,
    calendarId: primaryCal,
  };

  const recurrenceKey = parseRecurrence(ev.recurrence);

  const body = document.createElement('div');
  body.innerHTML = `
    <div class="modal__row">
      <label>Název</label>
      <input class="input" id="em-title" value="${esc(ev.summary)}" placeholder="Název události" autofocus>
    </div>
    <div class="modal__row" style="align-items:center;gap:12px">
      <label>Celý den</label>
      <input type="checkbox" id="em-allday" ${ev.isAllDay ? 'checked' : ''}
        style="width:18px;height:18px;cursor:pointer;accent-color:var(--accent)">
    </div>
    <div id="em-time-fields">
      <div class="modal__row">
        <label>Začátek</label>
        <input class="input" type="datetime-local" id="em-start" value="${toLocalDT(ev.start)}">
      </div>
      <div class="modal__row">
        <label>Konec</label>
        <input class="input" type="datetime-local" id="em-end" value="${toLocalDT(ev.end)}">
      </div>
    </div>
    <div id="em-date-fields" style="display:none">
      <div class="modal__row">
        <label>Datum</label>
        <input class="input" type="date" id="em-date" value="${ev.isAllDay ? ev.start.slice(0, 10) : ''}">
      </div>
    </div>
    <div class="modal__row">
      <label>Kalendář</label>
      <select class="select" id="em-cal">
        ${calendars.map(c => `<option value="${esc(c.id)}" ${c.id === ev.calendarId ? 'selected' : ''}>${esc(c.summary)}</option>`).join('')}
      </select>
    </div>
    <div class="modal__row">
      <label>Opakování</label>
      <select class="select" id="em-recurrence">
        <option value="none"    ${recurrenceKey==='none'    ? 'selected':''}>Neopakuje se</option>
        <option value="daily"   ${recurrenceKey==='daily'   ? 'selected':''}>Denně</option>
        <option value="weekly"  ${recurrenceKey==='weekly'  ? 'selected':''}>Týdně</option>
        <option value="monthly" ${recurrenceKey==='monthly' ? 'selected':''}>Měsíčně</option>
        <option value="yearly"  ${recurrenceKey==='yearly'  ? 'selected':''}>Ročně</option>
      </select>
    </div>
    <div class="modal__row">
      <label>Popis</label>
      <textarea class="input" id="em-desc" rows="3">${esc(ev.description || '')}</textarea>
    </div>
    <div class="modal__row">
      <label>Místo</label>
      <input class="input" id="em-location" value="${esc(ev.location || '')}">
    </div>
  `;

  // Toggle all-day / timed fields
  const alldayCheck = body.querySelector('#em-allday');
  const timeFields  = body.querySelector('#em-time-fields');
  const dateFields  = body.querySelector('#em-date-fields');
  alldayCheck.addEventListener('change', () => {
    timeFields.style.display = alldayCheck.checked ? 'none' : '';
    dateFields.style.display = alldayCheck.checked ? ''     : 'none';
  });
  if (ev.isAllDay) {
    timeFields.style.display = 'none';
    dateFields.style.display = '';
  }

  return new Promise((resolve) => {
    openModal({
      title: isNew ? 'Nová událost' : 'Upravit událost',
      body,
      submitLabel: isNew ? 'Vytvořit' : 'Uložit',
      onSubmit: async (modal) => {
        const title    = modal.querySelector('#em-title').value.trim();
        if (!title) { toast('Název je povinný'); return; }

        const isAllDay = modal.querySelector('#em-allday').checked;
        const calId    = modal.querySelector('#em-cal').value;
        const recKey   = modal.querySelector('#em-recurrence').value;
        const desc     = modal.querySelector('#em-desc').value;
        const location = modal.querySelector('#em-location').value;

        let startVal, endVal;
        if (isAllDay) {
          const date = modal.querySelector('#em-date').value;
          if (!date) { toast('Vyber datum'); return; }
          startVal = date;
          // End = next day for all-day (GCal convention)
          const ed = new Date(date + 'T00:00:00');
          ed.setDate(ed.getDate() + 1);
          endVal = toIsoDate(ed);
        } else {
          const startDT = modal.querySelector('#em-start').value;
          const endDT   = modal.querySelector('#em-end').value;
          if (!startDT || !endDT) { toast('Vyber čas začátku a konce'); return; }
          if (new Date(startDT) >= new Date(endDT)) { toast('Konec musí být po začátku'); return; }
          startVal = localDTtoISO(startDT);
          endVal   = localDTtoISO(endDT);
        }

        const data = {
          summary: title, description: desc, location,
          start: startVal, end: endVal, isAllDay,
          recurrence: buildRRule(recKey),
        };

        try {
          if (isNew) {
            await window.api.calendar.createEvent(calId, data);
            toast('Událost vytvořena');
          } else {
            await window.api.calendar.updateEvent(ev.calendarId, ev.id, { ...data, isAllDay });
            toast('Uloženo');
          }
          resolve('saved');
        } catch (err) {
          toast('Chyba: ' + err.message);
        }
      },
      onDelete: isNew ? null : async () => {
        if (!confirm(`Smazat "${ev.summary}"?`)) return;
        try {
          await window.api.calendar.deleteEvent(ev.calendarId, ev.id);
          toast('Událost smazána');
          resolve('deleted');
        } catch (err) {
          toast('Chyba při mazání: ' + err.message);
        }
      },
    });
  });
}
