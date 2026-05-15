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
  const calSection = document.createElement('section');
  calSection.className = 'card';
  calSection.style.cssText = 'margin-top:20px;padding:18px 20px';

  const calLabel = document.createElement('div');
  calLabel.className = 'section-label';
  calLabel.style.marginBottom = '12px';
  calLabel.textContent = 'KALENDÁŘ';
  calSection.appendChild(calLabel);

  const calContent = document.createElement('div');
  calContent.id = 's-cal-content';
  calContent.style.cssText = 'color:var(--text-secondary);font-size:13px';
  calSection.appendChild(calContent);

  // Find the main content container and append
  const mainContainer = root.querySelector('div[style*="max-width"]') || root;
  mainContainer.appendChild(calSection);

  const connected = state.calendarConnected;

  if (!connected) {
    calContent.innerHTML = `
      <div style="color:var(--text-dimmed);margin-bottom:12px">Google Calendar není připojen.</div>
      <button class="btn btn--sm" id="s-cal-connect">Připojit Google Calendar</button>
    `;
    calContent.querySelector('#s-cal-connect')?.addEventListener('click', async () => {
      const btn = calContent.querySelector('#s-cal-connect');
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
  } else {
    // Notification timing
    const cfg = state.config;
    const notifMins = cfg?.calendar?.notificationMinutesBefore ?? 10;

    calContent.innerHTML = `
      <div style="margin-bottom:16px">
        <div class="section-label" style="margin-bottom:8px">UPOZORNĚNÍ PŘED UDÁLOSTÍ</div>
        <div style="display:flex;align-items:center;gap:10px">
          <select class="select" id="s-notif-mins" style="width:auto">
            ${[5,10,15,30].map(m => `<option value="${m}" ${m===notifMins?'selected':''}>${m} minut</option>`).join('')}
          </select>
          <span style="color:var(--text-dimmed);font-size:12px">před začátkem události</span>
        </div>
      </div>
      <div style="margin-bottom:16px">
        <div class="section-label" style="margin-bottom:8px">KALENDÁŘE</div>
        <div id="s-cal-list">Načítám kalendáře…</div>
      </div>
      <div style="display:flex;align-items:center;gap:10px;margin-top:8px">
        <button class="btn btn--sm" id="s-cal-sync">🔄 Synchronizovat teď</button>
        <span id="s-sync-status" style="font-size:12px;color:var(--text-dimmed)"></span>
      </div>
    `;

    // Populate calendars
    const calList = calContent.querySelector('#s-cal-list');
    const cals    = state.calendars || [];
    const hidden  = JSON.parse(localStorage.getItem('cal-hidden-ids') || '[]');

    if (cals.length) {
      calList.innerHTML = '';
      for (const c of cals) {
        const isVisible = !hidden.includes(c.id);
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;gap:10px;margin-bottom:8px';
        row.innerHTML = `
          <span style="width:12px;height:12px;border-radius:50%;display:inline-block;background:${c.backgroundColor};flex-shrink:0"></span>
          <span style="flex:1;font-size:13px;color:var(--text-primary)">${escapeHtml(c.summary)}</span>
          <button class="btn btn--ghost btn--sm" data-cal-id="${c.id}" data-visible="${isVisible}">
            ${isVisible ? 'Skrýt' : 'Zobrazit'}
          </button>
        `;
        row.querySelector('button').addEventListener('click', async (e) => {
          const btn    = e.currentTarget;
          const calId  = btn.dataset.calId;
          const vis    = btn.dataset.visible === 'true';
          const hiddenList = JSON.parse(localStorage.getItem('cal-hidden-ids') || '[]');
          if (vis) hiddenList.push(calId);
          else { const i = hiddenList.indexOf(calId); if (i !== -1) hiddenList.splice(i, 1); }
          localStorage.setItem('cal-hidden-ids', JSON.stringify(hiddenList));
          const visibleIds = cals.map(c => c.id).filter(id => !hiddenList.includes(id));
          await window.api.calendar.saveVisibility(visibleIds).catch(() => {});
          btn.dataset.visible = String(!vis);
          btn.textContent = !vis ? 'Skrýt' : 'Zobrazit';
        });
        calList.appendChild(row);
      }
    } else {
      calList.textContent = 'Žádné kalendáře nenalezeny.';
    }

    // Notification timing change
    calContent.querySelector('#s-notif-mins').addEventListener('change', async (e) => {
      const min = parseInt(e.target.value, 10);
      await window.api.calendar.saveNotifMinutes(min).catch(() => {});
      toast(`Upozornění nastaveno na ${min} minut`);
    });

    // Sync now
    const syncBtn    = calContent.querySelector('#s-cal-sync');
    const syncStatus = calContent.querySelector('#s-sync-status');
    syncBtn.addEventListener('click', async () => {
      syncBtn.disabled = true;
      syncStatus.textContent = 'Synchronizuji…';
      await window.api.calendar.syncNow().catch(() => {});
      syncStatus.textContent = `Hotovo — ${new Date().toLocaleTimeString('cs-CZ')}`;
      syncBtn.disabled = false;
    });
  }
}
