import { state, refreshAll } from '../state.js';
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

  // Calendars list
  if (cals.length) {
    const calsLabel = document.createElement('div');
    calsLabel.className = 'section-label';
    calsLabel.style.cssText = 'margin-top:16px;margin-bottom:8px';
    calsLabel.textContent = 'KALENDÁŘE';
    calSection.appendChild(calsLabel);

    for (const c of cals) {
      const isVisible = !hidden.includes(c.id);
      const row = document.createElement('div');
      row.className = 's-cal-row';
      row.style.cssText = 'display:flex;align-items:center;gap:10px;padding:6px 0;border-top:1px solid var(--border-item)';
      row.innerHTML = `
        <span style="width:10px;height:10px;border-radius:50%;display:inline-block;background:${c.backgroundColor};flex-shrink:0"></span>
        <span class="s-cal-name" style="flex:1;font-size:13px;color:${isVisible ? 'var(--text-primary)' : 'var(--text-dimmed)'};overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${escapeHtml(c.summary)}">${escapeHtml(c.summary)}</span>
        <label style="display:flex;align-items:center;gap:0;cursor:pointer;flex-shrink:0">
          <input type="checkbox" class="s-cal-toggle" data-cal-id="${c.id}" ${isVisible ? 'checked' : ''} style="width:16px;height:16px;accent-color:var(--accent);cursor:pointer">
        </label>
      `;
      calSection.appendChild(row);
    }

    // Batch update on any toggle change
    calSection.addEventListener('change', async (e) => {
      if (!e.target.classList.contains('s-cal-toggle')) return;
      const hiddenNow = JSON.parse(localStorage.getItem('cal-hidden-ids') || '[]');
      const calId   = e.target.dataset.calId;
      if (e.target.checked) {
        const i = hiddenNow.indexOf(calId); if (i !== -1) hiddenNow.splice(i, 1);
      } else {
        if (!hiddenNow.includes(calId)) hiddenNow.push(calId);
      }
      localStorage.setItem('cal-hidden-ids', JSON.stringify(hiddenNow));
      const visibleIds = cals.map(c => c.id).filter(id => !hiddenNow.includes(id));
      await window.api.calendar.saveVisibility(visibleIds).catch(() => {});
      // Update name color in-row
      const nameEl = e.target.closest('.s-cal-row')?.querySelector('.s-cal-name');
      if (nameEl) nameEl.style.color = e.target.checked ? 'var(--text-primary)' : 'var(--text-dimmed)';
    });
  }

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
}
