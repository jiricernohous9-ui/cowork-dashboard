import { state, refreshAll } from '../state.js';
import { navigate } from '../router.js';
import { toast } from '../components/toast.js';

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }
function daysUntil(iso, today) {
  return Math.round((new Date(iso + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86_400_000);
}

function urgentItems() {
  const { reminders, deadliny, todayIso } = state;
  const u = [];
  for (const r of reminders) {
    if (!r.deadline || r.status === 'done') continue;
    const d = daysUntil(r.deadline, todayIso);
    if (d <= 1) u.push({ type: 'reminder', title: r.title, date: r.deadline, days: d });
  }
  for (const d of deadliny) {
    const days = daysUntil(d.date, todayIso);
    if (days <= 1) u.push({ type: 'deadline', title: d.title, date: d.date, days });
  }
  return u.sort((a, b) => a.days - b.days);
}

function top3() {
  const { reminders, todayIso } = state;
  const doing = reminders.filter(r => r.status === 'doing');
  const todayTodo = reminders.filter(r => r.status === 'todo' && r.deadline === todayIso);
  const result = [...doing, ...todayTodo].slice(0, 3);
  if (result.length < 3) {
    const more = reminders.filter(r => r.status === 'todo' && r.deadline && daysUntil(r.deadline, todayIso) >= 0 && !result.includes(r))
      .sort((a, b) => a.deadline.localeCompare(b.deadline));
    result.push(...more.slice(0, 3 - result.length));
  }
  return result;
}

function thisWeek() {
  const { reminders, deadliny, todayIso } = state;
  const items = [];
  for (const r of reminders) {
    if (!r.deadline || r.status === 'done') continue;
    const d = daysUntil(r.deadline, todayIso);
    if (d >= 0 && d <= 7) items.push({ title: r.title, date: r.deadline, days: d, area: r.area });
  }
  for (const d of deadliny) {
    const days = daysUntil(d.date, todayIso);
    if (days >= 0 && days <= 7) items.push({ title: d.title, date: d.date, days, area: d.area });
  }
  return items.sort((a, b) => a.days - b.days);
}

function areaSummary(area) {
  const { reminders, deadliny } = state;
  const remCount = reminders.filter(r => r.area === area.key && r.status !== 'done').length;
  const ddlCount = deadliny.filter(d => d.area === area.key).length;
  return { remCount, ddlCount };
}

export async function renderDashboard(root) {
  const { config, todayIso } = state;
  const areas = config.areas;
  const urgent = urgentItems();
  const top = top3();
  const week = thisWeek();

  root.innerHTML = `
    <div style="display:grid;grid-template-columns:2fr 1fr;gap:16px">
      <div>
        ${urgent.length ? `
          <div class="card" style="background:#fee2e2;border-left:4px solid #dc2626">
            <strong style="color:#991b1b">⚠ Urgent — dnes / zítra</strong>
            <ul style="margin-top:6px">
              ${urgent.map(u => `<li style="color:#7f1d1d">${u.days === 0 ? 'Dnes' : 'Zítra'}: ${escapeHtml(u.title)}</li>`).join('')}
            </ul>
          </div>
        ` : ''}

        <div class="card" style="margin-top:12px">
          <p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;color:#94a3b8;letter-spacing:0.5px">🎯 Top 3 dnes</p>
          ${top.length ? `<ol style="padding-left:20px;margin:0">${top.map(r => `<li style="padding:3px 0">${escapeHtml(r.title)}</li>`).join('')}</ol>` : '<div style="color:#94a3b8;font-style:italic">Nic na dnes</div>'}
        </div>

        <div class="card" style="margin-top:12px">
          <p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;color:#94a3b8;letter-spacing:0.5px">📅 Tento týden</p>
          ${week.length ? `<table style="width:100%;font-size:13px">${week.map(w => `<tr><td>${w.days === 0 ? '🔴' : w.days === 1 ? '🟠' : '🟡'} ${w.date} ${escapeHtml(w.title)}</td><td style="text-align:right;color:#64748b">${w.days === 0 ? 'dnes' : `za ${w.days}d`}</td></tr>`).join('')}</table>` : '<div style="color:#94a3b8;font-style:italic">Nic v tomto týdnu</div>'}
        </div>

        <div class="card" style="margin-top:12px">
          <p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;color:#94a3b8;letter-spacing:0.5px">🗂 Oblasti</p>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px" id="d-areas"></div>
        </div>
      </div>

      <aside>
        <div class="card">
          <p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;color:#94a3b8;letter-spacing:0.5px">✏️ Rychlá poznámka</p>
          <input class="input" id="d-quick" placeholder="Zapiš a Enter..." style="width:100%">
          <div style="font-size:10px;color:#94a3b8;margin-top:4px">Uloží se s area auto-detekcí</div>
        </div>

        <div class="card" style="margin-top:12px">
          <p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;color:#94a3b8;letter-spacing:0.5px">📋 Doing teď</p>
          <div id="d-doing"></div>
        </div>

        <div class="card" style="margin-top:12px">
          <p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;color:#94a3b8;letter-spacing:0.5px">🗓 Dnes v kalendáři</p>
          <div id="d-cal"></div>
        </div>
      </aside>
    </div>
  `;

  const areasEl = root.querySelector('#d-areas');
  for (const a of areas) {
    const sum = areaSummary(a);
    const tile = document.createElement('div');
    tile.style.cssText = 'padding:8px;background:#f8fafc;border-radius:6px;text-align:center;cursor:pointer;font-size:12px';
    tile.innerHTML = `${a.label}<br><span style="color:#64748b;font-size:11px">${sum.remCount} reminder, ${sum.ddlCount} deadline</span>`;
    tile.addEventListener('click', () => {
      state.filters.area = a.key;
      navigate('reminders');
    });
    areasEl.appendChild(tile);
  }

  const doingEl = root.querySelector('#d-doing');
  const doing = state.reminders.filter(r => r.status === 'doing');
  if (doing.length === 0) doingEl.innerHTML = '<div style="color:#94a3b8;font-size:12px;font-style:italic">Nic se právě nedělá</div>';
  else for (const r of doing) {
    const li = document.createElement('div');
    li.style.cssText = 'padding:4px 0;font-size:12px;border-bottom:1px solid #f1f5f9';
    li.textContent = '• ' + r.title;
    doingEl.appendChild(li);
  }

  const quick = root.querySelector('#d-quick');
  quick.addEventListener('keydown', async (e) => {
    if (e.key === 'Enter' && quick.value.trim()) {
      try {
        await window.api.notes.add({ body: quick.value.trim() });
        quick.value = '';
        await refreshAll();
        toast('Poznámka uložena');
        renderDashboard(root);
      } catch (err) {
        alert(err.message);
      }
    }
  });

  const calEl = root.querySelector('#d-cal');
  try {
    const connected = await window.api.calendar.isConnected();
    if (!connected) {
      calEl.innerHTML = '<button class="btn btn--ghost" id="d-cal-connect">Připojit Google Calendar</button>';
      calEl.querySelector('#d-cal-connect').addEventListener('click', async () => {
        try {
          const url = await window.api.calendar.getAuthUrl();
          alert('Otevři v prohlížeči:\n' + url + '\n\nPo souhlasu vlož kód:');
          const code = prompt('Kód z prohlížeče:');
          if (code) {
            await window.api.calendar.saveCode(code.trim());
            renderDashboard(root);
          }
        } catch (err) {
          alert(err.message === 'NO_CREDENTIALS' ? 'Chybí credentials.json — viz docs/google-calendar-setup.md' : err.message);
        }
      });
    } else {
      const events = await window.api.calendar.todayEvents();
      if (events.length === 0) {
        calEl.innerHTML = '<div style="color:#94a3b8;font-size:12px;font-style:italic">Žádné události dnes</div>';
      } else {
        calEl.innerHTML = events.map(e => {
          const t = e.start && e.start.includes('T') ? e.start.slice(11, 16) : 'celý den';
          return `<div style="padding:4px 0;font-size:12px;border-bottom:1px solid #f1f5f9"><b>${t}</b> ${escapeHtml(e.summary)}</div>`;
        }).join('');
      }
    }
  } catch (err) {
    calEl.innerHTML = `<div style="color:#dc2626;font-size:11px">Chyba: ${err.message}</div>`;
  }
}
