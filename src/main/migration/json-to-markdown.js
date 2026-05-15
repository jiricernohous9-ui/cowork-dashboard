/**
 * json-to-markdown.js
 * Phase 1 JSON → Markdown migration for Cowork OS.
 *
 * Pure ESM. No external deps beyond gray-matter (for notes frontmatter)
 * and Node.js built-ins.
 *
 * Run via:  npm run migrate
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';
import matter from 'gray-matter';

// ---------------------------------------------------------------------------
// Czech date helpers
// ---------------------------------------------------------------------------

const CZECH_MONTHS = [
  'ledna', 'února', 'března', 'dubna', 'května', 'června',
  'července', 'srpna', 'září', 'října', 'listopadu', 'prosince',
];

const CZECH_WEEKDAYS = [
  'Neděle', 'Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota',
];

/**
 * Format an ISO date string (YYYY-MM-DD) as a Czech date heading.
 * e.g. "2026-05-15" → "Pátek 15. května 2026"
 *
 * NOTE: We parse the date in LOCAL time by splitting on '-' to avoid
 * timezone-offset issues that `new Date(isoString)` can introduce.
 *
 * @param {string} isoDate  YYYY-MM-DD
 * @returns {string}
 */
export function formatCzechDate(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    throw new Error(`Invalid ISO date: ${isoDate}`);
  }
  const [year, month, day] = isoDate.split('-').map(Number);
  // Month is 1-based in the split; Date month is 0-based.
  const d = new Date(year, month - 1, day);
  if (d.getMonth() !== month - 1) {
    throw new Error(`Date rollover detected for: ${isoDate}`);
  }
  const weekday = CZECH_WEEKDAYS[d.getDay()];
  const monthName = CZECH_MONTHS[month - 1];
  return `${weekday} ${day}. ${monthName} ${year}`;
}

// ---------------------------------------------------------------------------
// Task-line builders
// ---------------------------------------------------------------------------

const STATUS_CHECKBOX = { todo: '[ ]', doing: '[/]', done: '[x]' };

/**
 * Build a markdown task line for a reminder or deadline.
 *
 * @param {object} item
 * @param {'reminder'|'deadline'} type
 * @returns {string}  One or two lines (task + optional notes sub-bullet)
 */
export function buildTaskLine(item, type) {
  if (type === 'reminder') {
    return _buildReminderLine(item);
  }
  if (type === 'deadline') {
    return _buildDeadlineLine(item);
  }
  throw new Error(`Unknown item type: ${type}`);
}

function _buildReminderLine(r) {
  const checkbox = STATUS_CHECKBOX[r.status] ?? '[ ]';
  let line = `- ${checkbox} ${r.title}`;

  if (r.deadline) line += ` >${r.deadline}`;
  if (r.area) line += ` #${r.area}`;

  line += ` <!-- id:${r.id} -->`;

  if (r.notes && r.notes.trim()) {
    line += `\n  - 📝 ${r.notes.trim()}`;
  }

  return line;
}

function _buildDeadlineLine(d) {
  let line = `- [ ] ${d.title}`;

  if (d.date) line += ` >${d.date}`;
  if (d.area) line += ` #${d.area}`;

  if (d.priority === 'urgent') line += ' ⚡urgent';
  else if (d.priority === 'high') line += ' 🔥high';

  // Build the HTML comment
  let comment = `<!-- id:${d.id}`;
  if (d.gcalEventId) comment += ` gcal:${d.gcalEventId}`;
  comment += ' -->';
  line += ` ${comment}`;

  return line;
}

// ---------------------------------------------------------------------------
// Target routing
// ---------------------------------------------------------------------------

/**
 * Return the relative file path and section for a reminder.
 *
 * @param {object} reminder
 * @returns {{ file: string, section: string }}
 */
export function assignReminderTarget(reminder) {
  const section = 'Tasks';

  if (reminder.status === 'done') {
    if (reminder.completedAt) {
      const date = reminder.completedAt.slice(0, 10); // YYYY-MM-DD
      return { file: `daily/${date}.md`, section };
    }
    if (reminder.deadline) {
      return { file: `daily/${reminder.deadline}.md`, section };
    }
    return { file: 'inbox.md', section };
  }

  // todo / doing
  if (reminder.deadline) {
    return { file: `daily/${reminder.deadline}.md`, section };
  }
  return { file: 'inbox.md', section };
}

/**
 * Return the relative file path and section for a deadline.
 *
 * @param {object} deadline
 * @returns {{ file: string, section: string }}
 */
export function assignDeadlineTarget(deadline) {
  if (deadline.area) {
    return { file: `projects/${deadline.area}.md`, section: 'Open tasks' };
  }
  return { file: 'inbox.md', section: 'Tasks' };
}

// ---------------------------------------------------------------------------
// File templates
// ---------------------------------------------------------------------------

function inboxTemplate() {
  return `---
type: inbox
---

# Inbox

## Tasks

## Notes
`;
}

function dailyTemplate(isoDate) {
  return `---
date: ${isoDate}
type: daily
---

# ${formatCzechDate(isoDate)}

## Tasks
`;
}

function projectTemplate(area) {
  return `---
type: project
area: ${area}
---

# ${area}

## Open tasks
`;
}

function areaTemplate(area) {
  return `---
type: area
area: ${area}
---

# ${area}

## Notes
`;
}

// ---------------------------------------------------------------------------
// Build-file-map helpers
// ---------------------------------------------------------------------------

/**
 * Check whether a given file content string already contains a specific id
 * marker (idempotence guard).
 *
 * Uses a word-boundary-aware check: the id must be followed by a space or
 * end-of-comment marker (`-->`), so that a reminder id "abc" does not
 * accidentally match a deadline id "abc-extra" or vice versa.
 *
 * @param {string} content
 * @param {string} id
 * @returns {boolean}
 */
function contentContainsId(content, id) {
  // id is followed by a space (e.g. "<!-- id:x gcal:..." or "<!-- id:x -->")
  return content.includes(`<!-- id:${id} `) || content.includes(`<!-- id:${id}-->`);
}

/**
 * Insert `text` under a heading `## <section>` in `content`.
 * The text is appended right after the section heading line.
 * If the section heading doesn't exist, append it at the end.
 *
 * @param {string} content   Existing file content
 * @param {string} section   Section title (e.g. "Tasks")
 * @param {string} text      Text to append inside the section
 * @returns {string}         Updated content
 */
function insertUnderSection(content, section, text) {
  const heading = `## ${section}`;
  const idx = content.indexOf(heading);

  if (idx === -1) {
    // Section not found — append
    const trimmed = content.trimEnd();
    return `${trimmed}\n\n${heading}\n\n${text}\n`;
  }

  // Find end of this section heading line
  const headingEnd = content.indexOf('\n', idx);
  if (headingEnd === -1) {
    return `${content}\n\n${text}\n`;
  }

  // Insert after the heading line (and any existing blank line)
  const before = content.slice(0, headingEnd + 1);
  const after = content.slice(headingEnd + 1);
  return `${before}\n${text}\n${after}`;
}

/**
 * Build an in-memory map of relative file paths to their full content,
 * incorporating all reminders, deadlines, and notes.
 *
 * @param {object[]} reminders
 * @param {object[]} deadlines
 * @param {object[]} notes      Parsed note objects {data: frontmatter, content: body, orig: rawString}
 * @returns {Map<string, string>}
 */
export function buildFileMap(reminders, deadlines, notes) {
  const files = new Map(); // relativePath → content string

  function getOrCreate(relPath, templateFn) {
    if (!files.has(relPath)) {
      files.set(relPath, templateFn());
    }
    return files.get(relPath);
  }

  // ---- Reminders ----
  // De-duplicate by id before processing; seenReminderIds guards within-collection duplicates.
  // We do NOT use contentContainsId here because the in-memory map starts from templates,
  // and cross-collection items with the same id string must both appear.
  const seenReminderIds = new Set();
  for (const reminder of reminders) {
    if (seenReminderIds.has(reminder.id)) continue;
    seenReminderIds.add(reminder.id);

    const { file, section } = assignReminderTarget(reminder);

    const templateFn = file === 'inbox.md'
      ? inboxTemplate
      : () => dailyTemplate(path.basename(file, '.md'));

    let content = getOrCreate(file, templateFn);

    const taskLine = buildTaskLine(reminder, 'reminder');
    content = insertUnderSection(content, section, taskLine);
    files.set(file, content);
  }

  // ---- Deadlines ----
  // seenDeadlineIds guards within-collection duplicates only.
  const seenDeadlineIds = new Set();
  for (const deadline of deadlines) {
    if (seenDeadlineIds.has(deadline.id)) continue;
    seenDeadlineIds.add(deadline.id);

    const { file, section } = assignDeadlineTarget(deadline);

    const templateFn = file === 'inbox.md'
      ? inboxTemplate
      : () => projectTemplate(deadline.area);

    let content = getOrCreate(file, templateFn);

    const taskLine = buildTaskLine(deadline, 'deadline');
    content = insertUnderSection(content, section, taskLine);
    files.set(file, content);
  }

  // ---- Notes ----
  for (const note of notes) {
    const area = note.data?.area ?? null;
    const title = note.data?.title ?? 'Untitled';
    const createdDate = note.data?.created
      ? String(note.data.created).slice(0, 10)
      : '';
    const body = (note.content ?? '').trim();

    const noteId = note.data?.id ?? null;

    const file = area ? `areas/${area}.md` : 'inbox.md';
    const section = 'Notes';

    const templateFn = area ? () => areaTemplate(area) : inboxTemplate;
    let content = getOrCreate(file, templateFn);

    // Idempotence: skip if note id already in file (only if we have an id)
    if (noteId && contentContainsId(content, noteId)) continue;
    // Fallback idempotence: skip if title already in file
    if (!noteId && content.includes(`### ${title}`)) continue;

    const noteBlock = [
      `### ${title}${createdDate ? ` *${createdDate}*` : ''}`,
      '',
      body,
      '',
      '---',
    ].join('\n');

    content = insertUnderSection(content, section, noteBlock);
    files.set(file, content);
  }

  // ---- Always ensure .cowork-os dir marker ----
  files.set('.cowork-os/.keep', '');

  return files;
}

// ---------------------------------------------------------------------------
// Config loading
// ---------------------------------------------------------------------------

async function loadConfig() {
  const configPath = path.join(
    os.homedir(),
    '.config',
    'cowork-dashboard',
    'config.json',
  );
  try {
    const raw = await fs.readFile(configPath, 'utf8');
    return { path: configPath, data: JSON.parse(raw) };
  } catch (err) {
    if (err.code === 'ENOENT') return { path: configPath, data: {} };
    throw new Error(`Failed to load config ${configPath}: ${err.message}`);
  }
}

async function saveConfig(configPath, data) {
  await fs.mkdir(path.dirname(configPath), { recursive: true });
  await fs.writeFile(configPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

// ---------------------------------------------------------------------------
// Data loading
// ---------------------------------------------------------------------------

async function loadJsonArray(filePath) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error(`Expected array in ${filePath}, got ${typeof parsed}`);
    }
    return parsed;
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw new Error(`Failed to load ${filePath}: ${err.message}`);
  }
}

async function loadNotes(notesDir) {
  try {
    const entries = await fs.readdir(notesDir);
    const mdFiles = entries.filter((e) => e.endsWith('.md'));
    const notes = await Promise.all(
      mdFiles.map(async (name) => {
        const raw = await fs.readFile(path.join(notesDir, name), 'utf8');
        return matter(raw);
      }),
    );
    return notes;
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Write phase
// ---------------------------------------------------------------------------

/**
 * Given a file's content and a task line within it, find the ## section heading
 * that immediately precedes the task line.
 *
 * @param {string} fileContent
 * @param {string} taskLine
 * @returns {string|null}  Section title (e.g. "Tasks"), or null if not found
 */
function getSectionForLine(fileContent, taskLine) {
  const lines = fileContent.split('\n');
  const taskIdx = lines.indexOf(taskLine);
  if (taskIdx === -1) return null;
  for (let i = taskIdx - 1; i >= 0; i--) {
    const match = lines[i].match(/^##\s+(.+)$/);
    if (match) return match[1].trim();
  }
  return null;
}

/**
 * Write files from fileMap to basePath, merging new items into existing files
 * instead of overwriting them.
 *
 * @param {string} basePath   Absolute path to vault directory
 * @param {Map<string,string>} fileMap  Relative path → content (built from templates)
 * @returns {Promise<number>}  Number of files written/updated
 */
export async function writeFiles(basePath, fileMap) {
  let count = 0;
  for (const [relPath, newContent] of fileMap) {
    const absPath = path.join(basePath, relPath);
    await fs.mkdir(path.dirname(absPath), { recursive: true });

    let diskContent;
    try { diskContent = await fs.readFile(absPath, 'utf8'); } catch { diskContent = null; }

    if (!diskContent) {
      // New file — write template + all items as-is
      await fs.writeFile(absPath, newContent, 'utf8');
      count++;
    } else {
      // Existing file — find task lines in newContent not yet in disk file
      // and insert them under the correct section
      const newLines = newContent.split('\n').filter((l) => /<!-- id:/.test(l));
      let merged = diskContent;
      for (const line of newLines) {
        const idMatch = line.match(/<!-- id:([^\s>]+)/);
        if (idMatch && !merged.includes(`<!-- id:${idMatch[1]}`)) {
          const section = getSectionForLine(newContent, line);
          if (section) {
            merged = insertUnderSection(merged, section, line);
          } else {
            // Fallback: append at end
            merged = `${merged.trimEnd()}\n\n${line}\n`;
          }
        }
      }
      if (merged !== diskContent) {
        await fs.writeFile(absPath, merged, 'utf8');
        count++;
      }
    }
  }
  return count;
}

// ---------------------------------------------------------------------------
// Interactive CLI entry point
// ---------------------------------------------------------------------------

async function main() {
  const configDataDir = path.join(os.homedir(), '.config', 'cowork-dashboard');

  // Load config for vaultPath
  const { path: configPath, data: configData } = await loadConfig();
  const vaultPath = configData.vaultPath
    ? configData.vaultPath.replace(/^~/, os.homedir())
    : path.join(os.homedir(), 'Cowork OS');

  // Load source data
  const reminders = await loadJsonArray(path.join(configDataDir, 'reminders.json'));
  const deadlines = await loadJsonArray(path.join(configDataDir, 'deadliny.json'));
  const notes = await loadNotes(path.join(configDataDir, 'notes'));

  // Build file map
  const fileMap = buildFileMap(reminders, deadlines, notes);

  // Summary
  const filePaths = [...fileMap.keys()].filter((p) => p !== '.cowork-os/.keep');
  console.log(`\nWill create/update ${filePaths.length} files:`);
  for (const p of filePaths.sort()) {
    console.log(`  ${p}`);
  }
  console.log('');

  // Prompt
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise((resolve) => {
    rl.question('Proceed? (y/N) ', resolve);
  });
  rl.close();

  if (answer.trim().toLowerCase() !== 'y') {
    console.log('Aborted. No files written.');
    process.exit(0);
  }

  // Write files
  const count = await writeFiles(vaultPath, fileMap);

  // Persist vaultPath if it wasn't set
  if (!configData.vaultPath) {
    configData.vaultPath = vaultPath;
    await saveConfig(configPath, configData);
  }

  console.log(`\n✓ Migration complete. ${count} files written.`);
}

// Run only when executed directly (not when imported by tests)
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
