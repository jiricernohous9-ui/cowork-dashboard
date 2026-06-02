import { state, refreshAll, notify } from '../state.js';
import { toast } from '../components/toast.js';

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

export async function renderSettings(root) {
  const cfg = state.config;
  const vaultPath = cfg?.vaultPath ?? '~/Cowork OS (výchozí)';

  root.innerHTML = `
    <div style="max-width:640px">
      <h2 style="margin:0 0 24px 0">Nastavení</h2>

      <section class="card" style="margin-bottom:20px;padding:18px 20px">
        <div class="section-label" style="margin-bottom:10px">VAULT</div>
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
          <code style="flex:1;background:var(--bg-secondary);padding:6px 10px;border-radius:7px;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(vaultPath)}</code>
          <button class="btn btn--ghost btn--sm" id="s-open-vault">Otevřít v Finderu</button>
          <button class="btn btn--ghost btn--sm" id="s-change-vault">Změnit vault…</button>
        </div>
        <div style="color:var(--text-ghost);font-size:11px">
          Markdown soubory jsou uloženy v tomto adresáři. Sledovaný přes chokidar — změny se projeví okamžitě.
        </div>
      </section>

      <section class="card" style="margin-bottom:20px;padding:18px 20px">
        <div class="section-label" style="margin-bottom:10px">MIGRACE DAT</div>
        <div style="color:var(--text-secondary);font-size:13px;margin-bottom:14px">
          Importuje stávající JSON data (reminders, deadliny, poznámky) do vaultu jako markdown soubory.
          Existující soubory ve vaultu budou zachovány — data se pouze přidají.
        </div>
        <div style="display:flex;align-items:center;gap:10px">
          <button class="btn" id="s-migrate">Importovat JSON → Vault</button>
          <span id="s-migrate-status" style="font-size:13px;color:var(--text-muted)"></span>
        </div>
      </section>

      <section class="card" style="padding:18px 20px">
        <div class="section-label" style="margin-bottom:10px">STATISTIKY</div>
        <div id="s-stats" style="color:var(--text-secondary);font-size:13px">Načítám…</div>
      </section>
    </div>
  `;

  // ── Open vault in Finder ──
  root.querySelector('#s-open-vault').addEventListener('click', async () => {
    try {
      await window.api.system.openPath(cfg?.vaultPath ?? '');
    } catch (err) {
      toast('Nelze otevřít: ' + err.message);
    }
  });

  // ── Change vault path ──
  root.querySelector('#s-change-vault').addEventListener('click', async () => {
    const result = await window.api.system.selectVaultPath();
    if (result) {
      // App will relaunch — show feedback briefly
      root.querySelector('#s-change-vault').textContent = 'Restartování…';
      root.querySelector('#s-change-vault').disabled = true;
    }
  });

  // ── Migration ──
  const migrateBtn    = root.querySelector('#s-migrate');
  const migrateStatus = root.querySelector('#s-migrate-status');

  migrateBtn.addEventListener('click', async () => {
    migrateBtn.disabled = true;
    migrateStatus.textContent = 'Probíhá…';
    try {
      const result = await window.api.store.migrateJson();
      await refreshAll();
      migrateStatus.style.color = 'var(--urgency-green, #30d158)';
      migrateStatus.textContent =
        `✓ Hotovo — ${result.filesWritten} souborů, ` +
        `${result.remindersCount} rem, ${result.deadlinesCount} ddl, ${result.notesCount} poznámek`;
      // Do NOT re-render — would wipe the success message before user reads it
    } catch (err) {
      migrateStatus.style.color = 'var(--urgency-red)';
      migrateStatus.textContent = 'Chyba: ' + err.message;
      migrateBtn.disabled = false;
    }
  });

  // ── Stats ──
  const statsEl = root.querySelector('#s-stats');
  try {
    const tasks = state.storeTasks ?? [];
    const notes = state.storeNotes ?? [];
    const doing  = tasks.filter(t => t.status === 'doing').length;
    const ddl    = tasks.filter(t => t.deadline).length;
    statsEl.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px">
        <div><div style="font-size:22px;font-weight:600;color:var(--text-primary)">${tasks.length}</div><div>úkoly celkem</div></div>
        <div><div style="font-size:22px;font-weight:600;color:var(--cal-blue)">${doing}</div><div>doing</div></div>
        <div><div style="font-size:22px;font-weight:600;color:var(--urgency-red)">${ddl}</div><div>deadliny</div></div>
        <div><div style="font-size:22px;font-weight:600;color:var(--text-muted)">${notes.length}</div><div>poznámky</div></div>
      </div>
    `;
  } catch {
    statsEl.textContent = 'Statistiky nejsou dostupné.';
  }

  // ── Calendar settings section ─────────────────────────────────────────────
  const mainContainer = root.querySelector('div[style*="max-width"]') || root;
  const connected = state.calendarConnected;

  const calSection = document.createElement('section');
  calSection.className = 'card';
  calSection.style.cssText = 'margin-top:20px;padding:18px 20px';
  calSection.innerHTML = `<div class="section-label" style="margin-bottom:14px">GOOGLE CALENDAR</div>`;
  mainContainer.appendChild(calSection);

  if (!connected) {
    // ── Not connected ────────────────────────────────────────────────────────
    const notConnected = document.createElement('div');
    notConnected.innerHTML = `
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:14px">
        <span style="width:8px;height:8px;border-radius:50%;background:var(--urgency-yellow);flex-shrink:0;display:inline-block"></span>
        <span style="font-size:13px;color:var(--text-secondary)">Nepřipojeno</span>
      </div>
      <button class="btn btn--sm" id="s-cal-connect">Připojit Google Calendar</button>
    `;
    calSection.appendChild(notConnected);

    calSection.querySelector('#s-cal-connect')?.addEventListener('click', async () => {
      const btn = calSection.querySelector('#s-cal-connect');
      btn.textContent = 'Otevírám prohlížeč…';
      btn.disabled = true;
      try {
        await window.api.calendar.connect();
        await refreshAll();
        toast('Google Calendar připojen ✓');
        renderSettings(root);
      } catch (err) {
        toast('Chyba: ' + err.message);
        btn.textContent = 'Připojit Google Calendar';
        btn.disabled = false;
      }
    });
    return;
  }

  // ── Connected ──────────────────────────────────────────────────────────────
  const cfg2 = state.config;
  const notifMins = cfg2?.calendar?.notificationMinutesBefore ?? 10;
  const cals   = state.calendars || [];
  const hidden = JSON.parse(localStorage.getItem('cal-hidden-ids') || '[]');

  // Status row
  const statusRow = document.createElement('div');
  statusRow.style.cssText = 'display:flex;align-items:center;justify-content:space-between;margin-bottom:18px';
  statusRow.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px">
      <span style="width:8px;height:8px;border-radius:50%;background:var(--urgency-green);flex-shrink:0;display:inline-block"></span>
      <span style="font-size:13px;color:var(--text-secondary)">Připojeno · ${cals.length} kalendářů</span>
    </div>
    <div style="display:flex;align-items:center;gap:10px">
      <span id="s-sync-status" style="font-size:12px;color:var(--text-dimmed)"></span>
      <button class="btn btn--ghost btn--sm" id="s-cal-sync">↻ Sync</button>
    </div>
  `;
  calSection.appendChild(statusRow);

  // Notifications row
  const notifRow = document.createElement('div');
  notifRow.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:10px 0;border-top:1px solid var(--border-item)';
  notifRow.innerHTML = `
    <span style="font-size:13px;color:var(--text-secondary)">Upozornění před událostí</span>
    <select class="select" id="s-notif-mins" style="width:auto;font-size:13px">
      ${[5,10,15,30].map(m => `<option value="${m}" ${m===notifMins?'selected':''}>${m} min</option>`).join('')}
    </select>
  `;
  calSection.appendChild(notifRow);

  // ── Combined calendar table (order + visibility) — rendered below ─────────
  // renderCalendarsSection() is called after the calSection controls are set up.

  // Notification change handler
  calSection.querySelector('#s-notif-mins')?.addEventListener('change', async (e) => {
    const min = parseInt(e.target.value, 10);
    await window.api.calendar.saveNotifMinutes(min).catch(() => {});
    toast(`Upozornění: ${min} minut`);
  });

  // Sync button
  const syncBtn    = calSection.querySelector('#s-cal-sync');
  const syncStatus = calSection.querySelector('#s-sync-status');
  syncBtn?.addEventListener('click', async () => {
    syncBtn.disabled = true;
    syncStatus.textContent = 'Synchronizuji…';
    await window.api.calendar.syncNow().catch(() => {});
    syncStatus.textContent = `Hotovo ${new Date().toLocaleTimeString('cs-CZ')}`;
    syncBtn.disabled = false;
  });

  // ── Combined table: order + visibility + CRUD ─────────────────────────────
  renderCalendarsSection(mainContainer, cals);
}

// ── Unified calendar table (order + visibility + CRUD) ───────────────────────
// Shows ALL calendars. Each row: drag handle | dot | name | eye toggle | ✎ | ×
// Drag order persists to localStorage + config → reflected in sidebar via getAreas().

// Write the new order into the live state object and trigger a re-render of the
// sidebar immediately — without waiting for the next refreshAll() cycle.
function _applyOrderToState(newOrder) {
  if (!state.config) return;
  if (!state.config.calendar) state.config.calendar = {};
  state.config.calendar.areaOrder = newOrder;
  notify();
}

function renderCalendarsSection(container, allCals) {
  // Apply saved order
  const savedOrder = (() => {
    try { return JSON.parse(localStorage.getItem('area-order') || '[]'); } catch { return []; }
  })();
  let cals = [...allCals];
  if (savedOrder.length) {
    cals.sort((a, b) => {
      const ai = savedOrder.indexOf(a.id);
      const bi = savedOrder.indexOf(b.id);
      return (ai === -1 ? Infinity : ai) - (bi === -1 ? Infinity : bi);
    });
  }

  const hidden = JSON.parse(localStorage.getItem('cal-hidden-ids') || '[]');

  const section = document.createElement('section');
  section.className = 'card';
  section.style.cssText = 'margin-top:20px;padding:18px 20px';

  const header = document.createElement('div');
  header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;margin-bottom:8px';
  header.innerHTML = `
    <div class="section-label" style="margin-bottom:0">OBLASTI & KALENDÁŘE</div>
    <button class="btn btn--sm" id="s-area-add">+ Nová oblast</button>
  `;
  section.appendChild(header);

  const hint = document.createElement('div');
  hint.style.cssText = 'font-size:11px;color:var(--text-ghost);margin-bottom:12px';
  hint.textContent = 'Přetáhni pro pořadí v sidebaru · Oko = viditelnost · ✎ = přejmenovat (synchronizuje do GCal)';
  section.appendChild(hint);

  const list = document.createElement('div');
  list.id = 's-area-list';
  section.appendChild(list);
  container.appendChild(section);

  const renderRows = () => {
    list.innerHTML = '';
    cals.forEach((cal, idx) => buildCalRow(cal, idx, cals, hidden, list, renderRows));
  };
  renderRows();

  // ── Add new area ──────────────────────────────────────────────────────────
  section.querySelector('#s-area-add').addEventListener('click', () => {
    const existing = list.querySelector('.s-area-new-row');
    if (existing) { existing.querySelector('input')?.focus(); return; }

    const newRow = document.createElement('div');
    newRow.className = 's-area-new-row';
    newRow.style.cssText = 'display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--border-item)';
    newRow.innerHTML = `
      <span style="font-size:16px;flex-shrink:0">🏷</span>
      <input class="input" placeholder="Název nové oblasti…" style="flex:1;font-size:13px;height:30px;padding:0 8px">
      <button class="btn btn--sm" data-action="confirm-new">Vytvořit</button>
      <button class="btn btn--ghost btn--sm" data-action="cancel-new">Zrušit</button>
    `;
    list.prepend(newRow);

    const inp = newRow.querySelector('input');
    inp.focus();

    const confirmCreate = async () => {
      const name = inp.value.trim();
      if (!name) { inp.focus(); return; }
      newRow.querySelector('[data-action="confirm-new"]').disabled = true;
      try {
        await window.api.calendar.create(name);
        toast(`Oblast "${name}" vytvořena ✓`);
        newRow.remove();
      } catch (err) {
        toast('Chyba: ' + err.message);
        newRow.querySelector('[data-action="confirm-new"]').disabled = false;
      }
    };

    newRow.querySelector('[data-action="confirm-new"]').addEventListener('click', confirmCreate);
    newRow.querySelector('[data-action="cancel-new"]').addEventListener('click', () => newRow.remove());
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter')  confirmCreate();
      if (e.key === 'Escape') newRow.remove();
    });
  });
}

function buildCalRow(cal, idx, cals, hidden, list, renderRows) {
  const row = document.createElement('div');
  row.className = 'area-row';
  row.dataset.calId = cal.id;
  row.draggable = true;

  const isVisible = !hidden.includes(cal.id);
  if (!isVisible) row.style.opacity = '0.45';

  const sharedBadge = cal.owned
    ? ''
    : `<span class="area-row__badge" title="Sdílený kalendář">sdílený</span>`;

  row.innerHTML = `
    <span class="area-row__handle" title="Přetáhni pro změnu pořadí">⠿</span>
    <span class="area-row__dot" style="background:${cal.backgroundColor}"></span>
    <span class="area-row__name">
      <span class="area-row__name-text">${escapeHtml(cal.summary)}</span>
      ${sharedBadge}
    </span>
    <label style="display:flex;align-items:center;cursor:pointer;flex-shrink:0" title="${isVisible ? 'Skrýt kalendář' : 'Zobrazit kalendář'}">
      <input type="checkbox" class="s-cal-vis" data-cal-id="${cal.id}" ${isVisible ? 'checked' : ''}
        style="width:15px;height:15px;accent-color:var(--accent);cursor:pointer">
    </label>
    <div class="area-row__actions">
      <button class="btn btn--ghost btn--sm area-row__rename" title="Přejmenovat"
        style="${cal.owned ? '' : 'visibility:hidden;pointer-events:none'}">✎</button>
      <button class="btn btn--ghost btn--sm area-row__delete"
        title="${cal.owned ? 'Smazat oblast' : 'Odebrat z kalendáře'}"
        style="color:var(--urgency-red)">×</button>
    </div>
  `;

  // ── Visibility toggle ────────────────────────────────────────────────────────
  row.querySelector('.s-cal-vis').addEventListener('change', async (e) => {
    const hiddenNow = JSON.parse(localStorage.getItem('cal-hidden-ids') || '[]');
    if (e.target.checked) {
      const i = hiddenNow.indexOf(cal.id); if (i !== -1) hiddenNow.splice(i, 1);
    } else {
      if (!hiddenNow.includes(cal.id)) hiddenNow.push(cal.id);
    }
    localStorage.setItem('cal-hidden-ids', JSON.stringify(hiddenNow));
    row.style.opacity = e.target.checked ? '1' : '0.45';
    const visibleIds = cals.map(c => c.id).filter(id => !hiddenNow.includes(id));
    await window.api.calendar.saveVisibility(visibleIds).catch(() => {});
  });

  // ── Rename ──────────────────────────────────────────────────────────────────
  row.querySelector('.area-row__rename')?.addEventListener('click', () => {
    if (!cal.owned) return;
    const nameSpan = row.querySelector('.area-row__name-text');
    const current  = cal.summary;
    nameSpan.innerHTML = `<input class="input area-row__input" value="${escapeHtml(current)}">`;
    const inp = nameSpan.querySelector('input');
    inp.focus(); inp.select();

    const save = async () => {
      const newName = inp.value.trim();
      if (!newName || newName === current) { nameSpan.textContent = current; return; }
      nameSpan.textContent = '…';
      try {
        await window.api.calendar.rename(cal.id, newName);
        cal.summary = newName;
        nameSpan.textContent = newName;
        toast(`Přejmenováno na "${newName}" ✓`);
      } catch (err) {
        nameSpan.textContent = current;
        toast('Chyba při přejmenování: ' + err.message);
      }
    };
    inp.addEventListener('blur', save);
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter')  { inp.blur(); }
      if (e.key === 'Escape') { inp.removeEventListener('blur', save); nameSpan.textContent = current; }
    });
  });

  // ── Delete ──────────────────────────────────────────────────────────────────
  row.querySelector('.area-row__delete').addEventListener('click', async () => {
    const msg = cal.owned
      ? `Smazat oblast "${cal.summary}"? Tím se smaže celý Google Calendar a všechny jeho události. Nevratné.`
      : `Odebrat "${cal.summary}" ze svého kalendáře? Oblast zmizí z aplikace, kalendář zůstane ostatním.`;
    if (!confirm(msg)) return;
    try {
      await window.api.calendar.deleteFromList(cal.id);
      cals.splice(idx, 1);
      toast(`"${cal.summary}" odebráno ✓`);
      const newOrder = cals.map(a => a.id);
      localStorage.setItem('area-order', JSON.stringify(newOrder));
      window.api.calendar.saveAreaOrder(newOrder).catch(() => {});
      _applyOrderToState(newOrder);
      renderRows();
    } catch (err) {
      toast('Chyba: ' + err.message);
    }
  });

  // ── Drag & drop reorder ─────────────────────────────────────────────────────
  row.addEventListener('dragstart', e => {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', cal.id);
    row.classList.add('is-dragging');
  });
  row.addEventListener('dragend', () => {
    row.classList.remove('is-dragging');
    list.querySelectorAll('.area-row').forEach(r => r.classList.remove('drag-over'));
  });
  row.addEventListener('dragover', e => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    list.querySelectorAll('.area-row').forEach(r => r.classList.remove('drag-over'));
    row.classList.add('drag-over');
  });
  row.addEventListener('drop', async e => {
    e.preventDefault();
    row.classList.remove('drag-over');
    const draggedId = e.dataTransfer.getData('text/plain');
    if (draggedId === cal.id) return;
    const fromIdx = cals.findIndex(a => a.id === draggedId);
    const toIdx   = cals.findIndex(a => a.id === cal.id);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = cals.splice(fromIdx, 1);
    cals.splice(toIdx, 0, moved);
    const newOrder = cals.map(a => a.id);
    localStorage.setItem('area-order', JSON.stringify(newOrder));
    await window.api.calendar.saveAreaOrder(newOrder).catch(() => {});
    _applyOrderToState(newOrder);
    renderRows();
  });

  list.appendChild(row);
}
