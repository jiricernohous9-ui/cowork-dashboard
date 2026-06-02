/**
 * parser.js
 * Phase 2 — Pure markdown parsing functions for Cowork OS vault files.
 *
 * No file I/O. All functions are pure string transformations.
 */

import matter from 'gray-matter';

// ---------------------------------------------------------------------------
// parseFrontmatter
// ---------------------------------------------------------------------------

/**
 * Parse YAML frontmatter between --- delimiters.
 *
 * @param {string} text  Full file text
 * @returns {{ frontmatter: object, body: string }}
 */
export function parseFrontmatter(text) {
  // Use engines option with custom YAML parser to prevent date auto-casting.
  // gray-matter uses js-yaml under the hood; passing a custom handler lets us
  // keep date-like strings as strings instead of Date objects.
  const parsed = matter(text, {
    engines: {
      yaml: (str) => {
        // Use gray-matter's bundled js-yaml with FAILSAFE_SCHEMA to avoid
        // auto-casting dates, booleans, numbers beyond what we need.
        // Fallback: use JSON-safe stringify to convert any Dates that slip through.
        const jsYaml = matter.engines?.yaml;
        // Parse with js-yaml's default, then normalize Date → string
        const raw = jsYaml ? jsYaml.parse(str) : {};
        return normalizeFrontmatterDates(raw);
      },
    },
  });
  return {
    frontmatter: normalizeFrontmatterDates(parsed.data ?? {}),
    body: parsed.content ?? text,
  };
}

/**
 * Walk frontmatter object and convert any Date instances to YYYY-MM-DD strings.
 * gray-matter/js-yaml auto-casts bare date values like `date: 2026-05-22`.
 *
 * @param {object} obj
 * @returns {object}
 */
function normalizeFrontmatterDates(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value instanceof Date) {
      // Format as YYYY-MM-DD using UTC values to avoid timezone shifts
      const y = value.getUTCFullYear();
      const m = String(value.getUTCMonth() + 1).padStart(2, '0');
      const d = String(value.getUTCDate()).padStart(2, '0');
      result[key] = `${y}-${m}-${d}`;
    } else {
      result[key] = value;
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// parseTasks
// ---------------------------------------------------------------------------

// Regex to detect a task line: - [ ], - [/], - [x], - [-]
const TASK_LINE_RE = /^- \[([ x/\-])\] /;

// Checkbox → status mapping
const CHECKBOX_STATUS = {
  ' ': 'todo',
  '/': 'doing',
  'x': 'done',
  '-': 'archived',
};

/**
 * Scan all lines of `text` for task lines and return structured Task objects.
 *
 * @param {string} text
 * @returns {Task[]}
 */
export function parseTasks(text) {
  const lines = text.split('\n');
  const tasks = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const checkboxMatch = line.match(TASK_LINE_RE);
    if (!checkboxMatch) continue;

    const checkboxChar = checkboxMatch[1];
    const status = CHECKBOX_STATUS[checkboxChar] ?? 'todo';

    // --- Extract id ---
    const idMatch = line.match(/<!-- id:(\S+?)(?:\s|-->)/);
    if (!idMatch) continue; // skip lines without an id marker
    const id = idMatch[1];

    // --- Extract gcalEventId ---
    const gcalMatch = line.match(/gcal:(\S+?)(?:\s|-->)/);
    const gcalEventId = gcalMatch ? gcalMatch[1] : null;

    // --- Extract deadline ---
    const deadlineMatch = line.match(/>(\d{4}-\d{2}-\d{2})/);
    const deadline = deadlineMatch ? deadlineMatch[1] : null;

    // --- Extract area (first #Tag outside the HTML comment) ---
    // Strip the HTML comment portion first, then look for #Tag
    const lineBeforeComment = line.replace(/<!--.*?-->/g, '');
    const areaMatch = lineBeforeComment.match(/#(\w+)/);
    const area = areaMatch ? areaMatch[1] : null;

    // --- Extract priority ---
    let priority = 'normal';
    if (line.includes('⚡urgent')) priority = 'urgent';
    else if (line.includes('🔥high')) priority = 'high';

    // --- Extract title ---
    // Remove leading "- [x] " prefix
    let titlePart = line.replace(/^- \[[ x/\-]\] /, '');
    // Remove everything from the first special marker onwards
    // Markers: >, #, ⚡, 🔥, <!--
    // We want the text up to the first occurrence of any marker
    const markerRe = /\s*(>[^\s]|#\w|⚡|🔥|<!--)/;
    const markerMatch = titlePart.match(markerRe);
    if (markerMatch) {
      titlePart = titlePart.slice(0, markerMatch.index);
    }
    const title = titlePart.trim();

    // --- Extract notes from next sub-bullet line ---
    let notes = null;
    if (i + 1 < lines.length) {
      const nextLine = lines[i + 1];
      const notesMatch = nextLine.match(/^\s+- 📝 (.+?)\r?$/);
      if (notesMatch) {
        notes = notesMatch[1].trim();
      }
    }

    tasks.push({
      id,
      title,
      status,
      deadline,
      area,
      priority,
      gcalEventId,
      notes,
      lineIndex: i,
      raw: line,
    });
  }

  return tasks;
}

// ---------------------------------------------------------------------------
// parseFile
// ---------------------------------------------------------------------------

/**
 * Parse a full vault file into a structured object.
 *
 * @param {string} text  Full file text
 * @returns {ParsedFile}
 */
export function parseFile(text) {
  const { frontmatter, body } = parseFrontmatter(text);
  const tasks = parseTasks(text);
  const rawLines = text.split('\n');

  // Extract ## section heading names
  const sections = [];
  for (const line of rawLines) {
    const m = line.match(/^## (.+)$/);
    if (m) sections.push(m[1].trim());
  }

  return {
    frontmatter,
    body,
    tasks,
    sections,
    rawLines,
  };
}
