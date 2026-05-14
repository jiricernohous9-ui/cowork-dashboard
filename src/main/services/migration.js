import path from 'node:path';
import fs from 'node:fs/promises';

const AREA_HEADING_MAP = {
  'studium / rwth': 'RWTH',
  'studium/rwth':   'RWTH',
  'rwth':           'RWTH',
  'studium / čvut': 'CVUT',
  'studium/čvut':   'CVUT',
  'studium':        'CVUT',
  'čvut':           'CVUT',
  'investice':      'Invest',
  'invest':         'Invest',
  'doučování':      'Tutoring',
  'tutoring':       'Tutoring',
  'projekty':       'Projekty',
  'projekty/mac mini': 'Projekty',
  'gmvv':           'GMVV',
  'osobní':         'Osobni',
  'osobní / inbox': 'Osobni',
  'osobní/inbox':   'Osobni',
};

function mapHeadingToArea(headingText) {
  const norm = headingText.trim().toLowerCase().replace(/^#+\s*/, '');
  if (AREA_HEADING_MAP[norm]) return AREA_HEADING_MAP[norm];
  for (const [k, v] of Object.entries(AREA_HEADING_MAP)) {
    if (norm.startsWith(k)) return v;
  }
  return null;
}

function genReminderId() {
  return `rem-mig-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
function genDeadlineId() {
  return `ddl-mig-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function extractDeadline(line) {
  const m = line.match(/\(📅\s*(\d{4}-\d{2}-\d{2})\)/);
  return m ? m[1] : null;
}

function stripDeadline(line) {
  return line.replace(/\s*\(📅[^)]+\)/, '').replace(/\s*—\s*vysoká priorita/i, '').trim();
}

export function parseDnes(text, opts = {}) {
  const year = opts.year || new Date().getFullYear();
  const lines = text.split('\n');
  const reminders = [];
  const deadliny = [];

  let inUkoly = false;
  let inDeadliny = false;
  let currentArea = null;

  for (const line of lines) {
    if (/^##\s+Aktivní úkoly/i.test(line)) { inUkoly = true; inDeadliny = false; continue; }
    if (/^##\s+Nejbližší deadliny/i.test(line)) { inUkoly = false; inDeadliny = true; continue; }
    if (/^##\s/.test(line)) { inUkoly = false; inDeadliny = false; continue; }
    if (/^---\s*$/.test(line)) continue;

    if (inUkoly) {
      const h3 = line.match(/^###\s+(.+)/);
      if (h3) {
        currentArea = mapHeadingToArea(h3[1]);
        continue;
      }
      const item = line.match(/^-\s+(.+)/);
      if (item) {
        const deadline = extractDeadline(item[1]);
        const title = stripDeadline(item[1]);
        if (title) {
          reminders.push({
            id: genReminderId(),
            title,
            status: 'todo',
            area: currentArea,
            deadline,
            notes: '',
            created: new Date().toISOString(),
            updated: new Date().toISOString(),
            completedAt: null,
          });
        }
      }
    }

    if (inDeadliny) {
      const row = line.match(/^\|\s*([0-9]+\.[0-9]+\.)\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|/);
      if (row) {
        const [_, dateStr, title, areaText] = row;
        if (dateStr === 'Datum' || /^---/.test(dateStr)) continue;
        const [d, m] = dateStr.replace(/\.$/, '').split('.').map(Number);
        if (!d || !m) continue;
        const isoDate = `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const area = mapHeadingToArea(areaText) || null;
        deadliny.push({
          id: genDeadlineId(),
          title: title.trim(),
          date: isoDate,
          area,
          notes: '',
          linkedReminderId: null,
        });
      }
    }
  }

  return { reminders, deadliny };
}

export async function migrate({ dnesPath, archiveDir, storage }) {
  let dnesText;
  try {
    dnesText = await fs.readFile(dnesPath, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') {
      return { skipped: true, reason: 'no_DNES_md' };
    }
    throw err;
  }

  const { reminders, deadliny } = parseDnes(dnesText, { year: new Date().getFullYear() });

  await storage.writeJson('reminders.json', reminders);
  await storage.writeJson('deadliny.json', deadliny);

  await fs.mkdir(archiveDir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 10);
  const archivePath = path.join(archiveDir, `${stamp}-_DNES-pre-dashboard.md`);
  await fs.rename(dnesPath, archivePath);

  return { migrated: true, remindersCount: reminders.length, deadlinyCount: deadliny.length, archivePath };
}
