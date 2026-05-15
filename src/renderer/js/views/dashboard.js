import { state, refreshAll, getAreas } from '../state.js';
import { navigate } from '../router.js';
import { toast } from '../components/toast.js';

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function detectAreaFromTitle(title, config) {
  if (!title || !config) return null;
  const lower = title.toLowerCase();
  const validAreas = getAreas().map(a => a.key);
  const keywords = config.areaKeywords || {};

  // #hashtag → area key match
  for (const [, tag] of lower.matchAll(/#(\w+)/g)) {
    const matched = validAreas.find(a => a.toLowerCase() === tag);
    if (matched) return matched;
  }

  // keyword match from config.areaKeywords
  for (const [area, kwList] of Object.entries(keywords)) {
    if (!validAreas.includes(area)) continue;
    for (const kw of kwList) {
      if (lower.includes(kw.toLowerCase())) return area;
    }
  }

  return null;
}

function daysUntil(iso, today) {
  return Math.round((new Date(iso + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86_400_000);
}

function urgencyBadgeClass(days) {
  if (days <= 1) return 'badge--red';
  if (days <= 7) return 'badge--yellow';
  return 'badge--green';
}

function urgentItems() {
  const { todayIso } = state;
  if (state.storeEnabled) {
    return state.storeTasks
      .filter(t => t.deadline && t.status !== 'done' && daysUntil(t.deadline, todayIso) <= 1)
      .map(t => ({ title: t.title, date: t.deadline, days: daysUntil(t.deadline, todayIso) }))
      .sort((a, b) => a.days - b.days);
  }
  const { reminders, deadliny } = state;
  const u = [];
  for (const r of reminders) {
    if (!r.deadline || r.status === 'done') continue;
    const d = daysUntil(r.deadline, todayIso);
    if (d <= 1) u.push({ title: r.title, date: r.deadline, days: d });
  }
  for (const d of deadliny) {
    if (!d.date) continue;
    const days = daysUntil(d.date, todayIso);
    if (days <= 1) u.push({ title: d.title, date: d.date, days });
  }
  return u.sort((a, b) => a.days - b.days);
}

function top3() {
  const { todayIso } = state;
  if (state.storeEnabled) {
    const tasks = state.storeTasks;
    const doing   = tasks.filter(t => t.status === 'doing');
    const todayDue = tasks.filter(t => t.status === 'todo' && t.deadline === todayIso);
    const result = [...doing, ...todayDue].slice(0, 3);
    if (result.length < 3) {
      const more = tasks
        .filter(t => t.status === 'todo' && t.deadline && daysUntil(t.deadline, todayIso) >= 0 && !result.includes(t))
        .sort((a, b) => a.deadline.localeCompare(b.deadline));
      result.push(...more.slice(0, 3 - result.length));
    }
    return result;
  }
  const { reminders } = state;
  const doing = reminders.filter(r => r.status === 'doing');
  const todayTodo = reminders.filter(r => r.status === 'todo' && r.deadline === todayIso);
  const result = [...doing, ...todayTodo].slice(0, 3);
  if (result.length < 3) {
    const more = reminders
      .filter(r => r.status === 'todo' && r.deadline && daysUntil(r.deadline, todayIso) >= 0 && !result.includes(r))
      .sort((a, b) => a.deadline.localeCompare(b.deadline));
    result.push(...more.slice(0, 3 - result.length));
  }
  return result;
}

function areaSummary(area) {
  if (state.storeEnabled) {
    const tasks = state.storeTasks.filter(t => t.area === area.key);
    return {
      remCount: tasks.filter(t => t.status !== 'done').length,
      ddlCount: tasks.filter(t => t.deadline !== null).length,
    };
  }
  const { reminders, deadliny } = state;
  return {
    remCount: reminders.filter(r => r.area === area.key && r.status !== 'done').length,
    ddlCount: deadliny.filter(d => d.area === area.key).length,
  };
}

export async function renderDashboard(root) {
  const { config, todayIso } = state;
  const areas = getAreas();
  const urgent = urgentItems();
  const top = top3();

  root.innerHTML = `
    <div style="display:grid;grid-template-columns:3fr 2fr;gap:20px">
      <div id="dash-left"></div>
      <div id="dash-right"></div>
    </div>
  `;

  const left = root.querySelector('#dash-left');
  const right = root.querySelector('#dash-right');

  // ── Urgent banner ──
  if (urgent.length) {
    const banner = document.createElement('div');
    banner.style.cssText = 'background:rgba(255,69,58,0.1);border:1px solid rgba(255,69,58,0.2);border-radius:11px;padding:14px 18px;margin-bottom:20px;display:flex;align-items:center;gap:12px';
    banner.innerHTML = `
      <span style="font-size:20px">🔴</span>
      <div>
        <div style="color:var(--urgency-red);font-size:14px;font-weight:600;margin-bottom:4px">${urgent.length} ${urgent.length === 1 ? 'úkol je' : 'úkoly jsou'} dnes urgentní</div>
        <div style="color:var(--text-muted);font-size:13px">${urgent.map(u => escapeHtml(u.title)).join(' · ')}</div>
      </div>
    `;
    left.appendChild(banner);
  }

  // ── Top 3 ──
  const top3Section = document.createElement('div');
  top3Section.style.marginBottom = '18px';
  top3Section.innerHTML = '<div class="section-label">TOP 3 DNES</div>';
  const top3Card = document.createElement('div');
  top3Card.className = 'card';
  top3Card.style.cssText = 'padding:0;overflow:hidden';
  if (top.length) {
    top.forEach((r, i) => {
      const days = r.deadline ? daysUntil(r.deadline, todayIso) : null;
      const row = document.createElement('div');
      row.style.cssText = `padding:13px 16px;${i < top.length - 1 ? 'border-bottom:1px solid var(--border-item);' : ''}display:flex;align-items:center;gap:12px`;
      row.innerHTML = `
        ${days !== null ? `<span class="badge ${urgencyBadgeClass(days)}" style="flex-shrink:0">${days === 0 ? 'dnes' : days === 1 ? 'zítra' : (() => { const [y,m,d] = r.deadline.split('-'); return `${d}/${m}/${y}`; })()}</span>` : ''}
        <div>
          <div style="color:var(--text-primary);font-size:14px;font-weight:500">${escapeHtml(r.title)}</div>
          ${r.area ? `<div style="color:var(--text-dimmed);font-size:12px;margin-top:1px">${escapeHtml(areas.find(a => a.key === r.area)?.label || '')}</div>` : ''}
        </div>
      `;
      top3Card.appendChild(row);
    });
  } else {
    top3Card.innerHTML = '<div class="empty" style="padding:20px">Nic na dnes</div>';
  }
  top3Section.appendChild(top3Card);
  left.appendChild(top3Section);

  // ── Areas rozcestník ──
  const areasSection = document.createElement('div');
  areasSection.innerHTML = '<div class="section-label">OBLASTI</div>';
  const areasGrid = document.createElement('div');
  areasGrid.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:8px';
  for (const a of areas) {
    const sum = areaSummary(a);
    const tile = document.createElement('div');
    tile.className = 'card';
    tile.style.cssText = 'padding:10px 12px;text-align:center;cursor:pointer';
    tile.innerHTML = `
      <div style="font-size:13px;margin-bottom:3px">${escapeHtml(a.label)}</div>
      <div style="color:var(--text-dimmed);font-size:11px">${sum.remCount} rem · ${sum.ddlCount} ddl</div>
    `;
    tile.addEventListener('click', () => { state.filters = state.filters || {}; state.filters.area = a.key; navigate('reminders'); });
    areasGrid.appendChild(tile);
  }
  areasSection.appendChild(areasGrid);
  left.appendChild(areasSection);

  // ── RIGHT: Quick capture ──
  const captureSection = document.createElement('div');
  captureSection.style.marginBottom = '18px';
  captureSection.innerHTML = `
    <div class="section-label">QUICK CAPTURE</div>
    <div style="display:flex;gap:8px">
      <input class="input" id="d-quick" placeholder="+ Napiš a stiskni Enter…" style="flex:1">
    </div>
    <div style="color:var(--text-ghost);font-size:11px;margin-top:6px">Oblast se detekuje automaticky</div>
  `;
  right.appendChild(captureSection);

  // ── RIGHT: Doing teď ──
  const doingSection = document.createElement('div');
  doingSection.style.marginBottom = '18px';
  doingSection.innerHTML = '<div class="section-label">DOING TEĎ</div>';
  const doingCard = document.createElement('div');
  doingCard.className = 'card';
  doingCard.style.cssText = 'padding:0;overflow:hidden';
  const doing = state.storeEnabled
    ? state.storeTasks.filter(t => t.status === 'doing')
    : state.reminders.filter(r => r.status === 'doing');
  if (doing.length === 0) {
    doingCard.innerHTML = '<div class="empty" style="padding:16px;font-size:13px">Nic v doing</div>';
  } else {
    doing.forEach((r, i) => {
      const row = document.createElement('div');
      row.style.cssText = `padding:11px 16px;${i < doing.length - 1 ? 'border-bottom:1px solid var(--border-item);' : ''}display:flex;align-items:center;gap:10px`;
      row.innerHTML = `
        <div style="width:7px;height:7px;border-radius:50%;background:var(--cal-blue);flex-shrink:0"></div>
        <div style="font-size:13px;color:var(--text-primary)">${escapeHtml(r.title)}</div>
      `;
      doingCard.appendChild(row);
    });
  }
  doingSection.appendChild(doingCard);
  right.appendChild(doingSection);

  // ── RIGHT: Calendar ──
  const calSection = document.createElement('div');
  calSection.innerHTML = '<div class="section-label">DNES V KALENDÁŘI</div>';
  const calCard = document.createElement('div');
  calCard.className = 'card';
  calCard.style.cssText = 'padding:0;overflow:hidden';
  calCard.id = 'd-cal';
  calSection.appendChild(calCard);
  right.appendChild(calSection);

  // Quick capture handler — routes to store when storeEnabled, otherwise saves as a note
  const quick = root.querySelector('#d-quick');
  quick.addEventListener('keydown', async (e) => {
    if (e.key === 'Enter' && quick.value.trim()) {
      try {
        const title = quick.value.trim();
        const area  = detectAreaFromTitle(title, state.config);
        if (state.storeEnabled && window.api.store) {
          await window.api.store.createTask({ title, area, type: 'reminder' });
        } else {
          await window.api.notes.add({ body: title });
        }
        quick.value = '';
        await refreshAll();
        toast('Uloženo');
        renderDashboard(root);
      } catch (err) { toast('Chyba: ' + err.message); }
    }
  });

  // Calendar section
  try {
    const connected = await window.api.calendar.isConnected();
    if (!connected) {
      calCard.innerHTML = `
        <div style="padding:12px 16px">
          <button class="btn btn--ghost btn--sm" id="d-cal-connect">Připojit Google Calendar</button>
        </div>
      `;
      calCard.querySelector('#d-cal-connect').addEventListener('click', async () => {
        try {
          const url = await window.api.calendar.getAuthUrl();
          alert('Otevři v prohlížeči:\n' + url + '\n\nPo souhlasu vlož kód:');
          const code = prompt('Kód z prohlížeče:');
          if (code) { await window.api.calendar.saveCode(code.trim()); renderDashboard(root); }
        } catch (err) {
          alert(err.message === 'NO_CREDENTIALS' ? 'Chybí credentials.json — viz docs/google-calendar-setup.md' : err.message);
        }
      });
    } else {
      const events = await window.api.calendar.todayEvents();
      if (!events.length) {
        calCard.innerHTML = '<div class="empty" style="padding:16px;font-size:13px">Žádné události dnes</div>';
      } else {
        events.forEach((e, i) => {
          const t = e.start?.includes('T') ? e.start.slice(11, 16) : 'celý den';
          const row = document.createElement('div');
          row.style.cssText = `padding:10px 16px;${i < events.length - 1 ? 'border-bottom:1px solid var(--border-item);' : ''}font-size:13px`;
          row.innerHTML = `<span style="color:var(--text-dimmed);min-width:42px;display:inline-block">${escapeHtml(t)}</span> ${escapeHtml(e.summary)}`;
          calCard.appendChild(row);
        });
      }
    }
  } catch (err) {
    calCard.innerHTML = `<div style="padding:12px 16px;color:var(--urgency-red);font-size:12px">Chyba: ${escapeHtml(err.message)}</div>`;
  }
}
