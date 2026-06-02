import { state, refreshAll, getAreas } from '../state.js';
import { openModal } from '../components/modal.js';
import { toast } from '../components/toast.js';

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }

function preview(body) {
  return (body || '').replace(/\n/g, ' ').slice(0, 120);
}

function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

let viewMode = 'byArea';
let searchQuery = '';

function openNoteModal(note, areas) {
  const isNew = !note;
  const n = note || { body: '', area: null, title: '' };
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="modal__row"><label>Oblast</label>
      <select class="select" id="n-area">
        <option value="">📌 Bez oblasti</option>
        ${areas.map(a => `<option value="${escapeHtml(a.key)}" ${a.key === n.area ? 'selected' : ''}>${escapeHtml(a.label)}</option>`).join('')}
      </select>
    </div>
    <div class="modal__row" style="flex-direction:column;align-items:stretch">
      <textarea class="input" id="n-body" rows="14" style="font-family:'SF Mono',Menlo,monospace;font-size:13px" placeholder="Markdown, [[wikilinks]], #hashtags...">${escapeHtml(n.body)}</textarea>
    </div>
  `;
  return new Promise((resolve) => {
    openModal({
      title: isNew ? 'Nová poznámka' : 'Upravit poznámku',
      body,
      submitLabel: isNew ? 'Přidat' : 'Uložit',
      onSubmit: async (modal) => {
        const data = {
          body: modal.querySelector('#n-body').value,
          area: modal.querySelector('#n-area').value || null,
        };
        if (isNew) {
          if (state.storeEnabled && window.api.store) {
            await window.api.store.createNote(data);
          } else {
            await window.api.notes.add(data);
          }
        } else {
          if (state.storeEnabled && window.api.store) {
            await window.api.store.updateNote(n.id, data);
          } else {
            await window.api.notes.update(n.id, data);
          }
        }
        resolve('saved');
      },
      onDelete: isNew ? null : async () => {
        if (state.storeEnabled && window.api.store) {
          await window.api.store.removeNote(n.id);
        } else {
          await window.api.notes.remove(n.id);
        }
        resolve('deleted');
      },
    });
  });
}

function noteCard(note, areas) {
  const area = areas.find(a => a.key === note.area);
  const card = document.createElement('div');
  card.className = 'card';
  card.style.cursor = 'pointer';
  card.innerHTML = `
    <div style="display:flex;justify-content:space-between">
      <strong>${escapeHtml(note.title || '(bez názvu)')}</strong>
      <span style="color:var(--text-dimmed);font-size:11px">${fmtDate(note.created)}</span>
    </div>
    <div style="color:var(--text-secondary);font-size:12px;margin-top:4px">${escapeHtml(preview(note.body))}</div>
    <div style="margin-top:6px;display:flex;gap:6px">
      ${area ? `<span style="font-size:11px;color:var(--text-muted)">${escapeHtml(area.label)}</span>` : ''}
      ${(note.tags || []).map(t => `<span style="font-size:11px;color:var(--cal-blue);background:rgba(10,132,255,0.12);padding:1px 6px;border-radius:8px">${escapeHtml(t)}</span>`).join('')}
    </div>
  `;
  card.addEventListener('click', async () => {
    await openNoteModal(note, areas);
    await refreshAll();
    renderNotes(document.getElementById('view'));
  });
  return card;
}

function filterNotes(notes, query) {
  if (!query) return notes;
  const q = query.toLowerCase();
  return notes.filter(n =>
    (n.title || '').toLowerCase().includes(q) ||
    (n.body || '').toLowerCase().includes(q)
  );
}

export function renderNotes(root) {
  const { storeEnabled, storeNotes } = state;
  // Use vault-backed notes when store is active; fall back to JSON notes
  const notes    = storeEnabled ? storeNotes : state.notes;
  const areas    = getAreas();
  const areaFilter = state.filters?.area;
  const areaFiltered = !areaFilter || areaFilter === 'all'
    ? notes
    : notes.filter(n => n.area === areaFilter);
  const filtered = filterNotes(areaFiltered, searchQuery);

  root.innerHTML = `
    <div style="display:flex;justify-content:space-between;margin-bottom:12px;align-items:center">
      <h2 style="margin:0">Notes</h2>
      <button class="btn" id="n-new">+ Nová poznámka</button>
    </div>
    <div style="display:flex;gap:8px;margin-bottom:12px">
      <button class="chip ${viewMode === 'byArea' ? 'is-active' : ''}" id="n-mode-area">Po oblastech</button>
      <button class="chip ${viewMode === 'chrono' ? 'is-active' : ''}" id="n-mode-chrono">Chronologicky</button>
      <input class="input" id="n-search" placeholder="🔍 hledat..." style="margin-left:auto;max-width:240px" value="${escapeHtml(searchQuery)}">
    </div>
    <div id="n-list"></div>
  `;

  root.querySelector('#n-mode-area').addEventListener('click', () => { viewMode = 'byArea'; renderNotes(root); });
  root.querySelector('#n-mode-chrono').addEventListener('click', () => { viewMode = 'chrono'; renderNotes(root); });
  const search = root.querySelector('#n-search');
  search.addEventListener('input', () => { searchQuery = search.value; renderNotes(root); search.focus(); });
  root.querySelector('#n-new').addEventListener('click', async () => {
    await openNoteModal(null, areas);
    await refreshAll();
    renderNotes(root);
  });

  const listEl = root.querySelector('#n-list');
  if (filtered.length === 0) {
    listEl.innerHTML = '<div class="empty">Žádné poznámky.</div>';
    return;
  }

  if (viewMode === 'chrono') {
    for (const note of filtered) listEl.appendChild(noteCard(note, areas));
  } else {
    for (const area of areas) {
      const group = filtered.filter(n => n.area === area.key);
      if (group.length === 0) continue;
      const section = document.createElement('section');
      section.style.marginBottom = '18px';
      section.innerHTML = `<h3 style="font-size:14px;color:var(--text-muted);margin:0 0 8px 0">${escapeHtml(area.label)} (${group.length})</h3>`;
      for (const n of group) section.appendChild(noteCard(n, areas));
      listEl.appendChild(section);
    }
    const noArea = filtered.filter(n => !n.area || !areas.find(a => a.key === n.area));
    if (noArea.length) {
      const section = document.createElement('section');
      section.innerHTML = `<h3 style="font-size:14px;color:var(--text-muted);margin:0 0 8px 0">📥 Bez oblasti (${noArea.length})</h3>`;
      for (const n of noArea) section.appendChild(noteCard(n, areas));
      listEl.appendChild(section);
    }
  }
}
