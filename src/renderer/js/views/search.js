import { state } from '../state.js';

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function dayDiff(todayIso, deadlineIso) {
  const today = new Date(todayIso + 'T00:00:00');
  const deadline = new Date(deadlineIso + 'T00:00:00');
  return Math.round((deadline - today) / (1000 * 60 * 60 * 24));
}

function deadlineBadge(deadlineIso, todayIso) {
  const diff = dayDiff(todayIso, deadlineIso);
  let label;
  let cls;

  if (diff === 0) {
    label = 'dnes';
  } else if (diff === 1) {
    label = 'zítra';
  } else if (diff > 1 && diff < 7) {
    label = `za ${diff}d`;
  } else if (diff < 0) {
    label = `prošlo o ${Math.abs(diff)}d`;
  } else {
    const [y, m, d] = deadlineIso.split('-');
    label = `${d}/${m}/${y}`;
  }

  if (diff <= 1) {
    cls = 'badge--red';
  } else if (diff <= 7) {
    cls = 'badge--yellow';
  } else {
    cls = 'badge--green';
  }

  return `<span class="badge ${cls}" style="font-size:11px">${escapeHtml(label)}</span>`;
}

function statusBadge(status) {
  const map = {
    todo:  { cls: 'badge--gray', label: 'todo' },
    doing: { cls: 'badge--cal',  label: 'doing' },
    done:  { cls: 'badge--green', label: 'done' },
  };
  const { cls, label } = map[status] || map.todo;
  return `<span class="badge ${cls}" style="font-size:11px">${label}</span>`;
}

function priorityIcon(priority) {
  if (priority === 'urgent') return '<span title="Urgent" style="font-size:13px">⚡</span>';
  if (priority === 'high')   return '<span title="High" style="font-size:13px">🔥</span>';
  return '';
}

function areaLabel(areaKey) {
  if (!areaKey) return '';
  const areas = state.config?.areas || [];
  const found = areas.find(a => a.key === areaKey);
  return found ? found.label : areaKey;
}

function renderResultRow(task, todayIso) {
  const area = areaLabel(task.area);
  const areaHtml = area
    ? `<span style="color:var(--text-muted);font-size:12px">${escapeHtml(area)}</span>`
    : '';
  const deadlineHtml = task.deadline ? deadlineBadge(task.deadline, todayIso) : '';

  return `
    <div class="card" style="margin-bottom:8px;padding:12px 16px;display:flex;align-items:center;gap:12px">
      <span style="flex:1;font-weight:500;color:var(--text-primary)">${escapeHtml(task.title)}</span>
      ${areaHtml}
      ${statusBadge(task.status)}
      ${deadlineHtml}
      ${priorityIcon(task.priority)}
    </div>
  `;
}

export async function renderSearch(root) {
  if (!state.storeEnabled) {
    root.innerHTML = `
      <div style="padding:24px">
        <h2 style="margin:0 0 16px">Hledat</h2>
        <p style="color:var(--text-muted)">Vyhledávání je dostupné pouze s markdown vaultem.</p>
      </div>
    `;
    return;
  }

  root.innerHTML = `
    <div style="padding:24px">
      <h2 style="margin:0 0 16px">Hledat</h2>
      <input
        id="search-input"
        class="input"
        type="text"
        placeholder="Hledat úkoly…"
        autocomplete="off"
        style="width:100%;max-width:600px;margin-bottom:20px;display:block"
      />
      <div id="search-results" style="max-width:600px"></div>
    </div>
  `;

  const input = root.querySelector('#search-input');
  const resultsEl = root.querySelector('#search-results');
  let debounceTimer = null;

  input.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    const query = input.value;

    if (!query.trim()) {
      resultsEl.innerHTML = '';
      return;
    }

    debounceTimer = setTimeout(async () => {
      resultsEl.innerHTML = `<p style="color:var(--text-secondary);font-size:13px">Hledám…</p>`;
      try {
        const tasks = await window.api.store.searchTasks(query);
        if (tasks.length === 0) {
          resultsEl.innerHTML = `<p style="color:var(--text-muted);font-size:13px">Žádné výsledky pro „${escapeHtml(query)}".</p>`;
        } else {
          resultsEl.innerHTML = tasks.map(t => renderResultRow(t, state.todayIso)).join('');
        }
      } catch (err) {
        resultsEl.innerHTML = `<p style="color:var(--urgency-red);font-size:13px">Chyba při hledání: ${escapeHtml(err.message)}</p>`;
      }
    }, 280);
  });

  input.focus();
}
