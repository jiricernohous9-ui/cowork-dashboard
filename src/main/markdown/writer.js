/**
 * writer.js
 * Phase 2 — Pure markdown writer (edit-in-place) functions for Cowork OS vault files.
 *
 * No file I/O. All functions take a full file text string and return an updated
 * full file text string. Only the specific lines that changed are modified;
 * all surrounding content is preserved exactly.
 */

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Checkbox string for each status */
const STATUS_CHECKBOX = {
  todo:  '[ ]',
  doing: '[/]',
  done:  '[x]',
  archived: '[-]',
};

/**
 * Find the line index containing `<!-- id:<taskId>` in an array of lines.
 * Returns -1 if not found.
 *
 * @param {string[]} lines
 * @param {string}   taskId
 * @returns {number}
 */
function findTaskLineIndex(lines, taskId) {
  // Escape special regex chars in taskId (IDs use alphanumeric + hyphens, but be safe)
  const escaped = taskId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<!-- id:${escaped}(?:\\s|--)`);
  for (let i = 0; i < lines.length; i++) {
    if (/^- \[[ x/\-]\] /.test(lines[i]) && re.test(lines[i])) return i;
  }
  return -1;
}

/**
 * Check whether the line immediately after `lineIdx` is a 📝 notes sub-bullet.
 *
 * @param {string[]} lines
 * @param {number}   lineIdx  Task line index
 * @returns {boolean}
 */
function hasNotesBullet(lines, lineIdx) {
  if (lineIdx + 1 >= lines.length) return false;
  return /^\s+- 📝 /.test(lines[lineIdx + 1]);
}

// ---------------------------------------------------------------------------
// updateTaskStatus
// ---------------------------------------------------------------------------

/**
 * Replace the checkbox on the task identified by `taskId`.
 *
 * @param {string} text
 * @param {string} taskId
 * @param {'todo'|'doing'|'done'} newStatus
 * @returns {string}
 */
export function updateTaskStatus(text, taskId, newStatus) {
  const lines = text.split('\n');
  const idx = findTaskLineIndex(lines, taskId);
  if (idx === -1) return text;

  // Replace only the checkbox portion: - [ ], - [/], - [x], - [-]
  lines[idx] = lines[idx].replace(/^(- )\[[ x/\-]\]( )/, `$1${STATUS_CHECKBOX[newStatus]}$2`);
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// updateTaskField
// ---------------------------------------------------------------------------

/**
 * Update a specific field on a task line, preserving all other content.
 *
 * @param {string} text
 * @param {string} taskId
 * @param {string} field   'title'|'deadline'|'priority'|'area'|'gcalEventId'|'notes'
 * @param {*}      value   New value, or null to remove the field
 * @returns {string}
 */
export function updateTaskField(text, taskId, field, value) {
  const lines = text.split('\n');
  const idx = findTaskLineIndex(lines, taskId);
  if (idx === -1) return text;

  if (field === 'notes') {
    return _updateNotes(lines, idx, value);
  }

  lines[idx] = _updateLineField(lines[idx], field, value);
  return lines.join('\n');
}

/**
 * Update a single-line field (title, deadline, priority, area, gcalEventId).
 *
 * @param {string} line
 * @param {string} field
 * @param {*}      value
 * @returns {string}
 */
function _updateLineField(line, field, value) {
  switch (field) {
    case 'title':     return _updateTitle(line, value);
    case 'deadline':  return _updateDeadline(line, value);
    case 'priority':  return _updatePriority(line, value);
    case 'area':      return _updateArea(line, value);
    case 'gcalEventId': return _updateGcalEventId(line, value);
    default:          return line;
  }
}

// --- title -----------------------------------------------------------------

function _updateTitle(line, newTitle) {
  // Capture: prefix "- [x] " or "- [-] ", then old title, then rest from first marker
  // Markers: >, #word, ⚡, 🔥, <!--
  const prefixMatch = line.match(/^(- \[[ x/\-]\] )/);
  if (!prefixMatch) return line;
  const prefix = prefixMatch[1];
  const rest = line.slice(prefix.length);

  // Find first special marker position
  const markerRe = /(\s*(>[^\s]|#\w|⚡|🔥|<!--))/;
  const markerMatch = rest.match(markerRe);
  if (markerMatch) {
    const markerPos = markerMatch.index;
    const suffix = rest.slice(markerPos); // everything from marker onwards
    return `${prefix}${newTitle}${suffix}`;
  }
  // No markers — just replace full rest
  return `${prefix}${newTitle}`;
}

// --- deadline --------------------------------------------------------------

function _updateDeadline(line, newDeadline) {
  if (newDeadline) {
    if (/>\d{4}-\d{2}-\d{2}/.test(line)) {
      // Replace existing
      return line.replace(/>\d{4}-\d{2}-\d{2}/, `>${newDeadline}`);
    }
    // Add after title (before any #, ⚡, 🔥, <!-- markers)
    return _insertMarkerBeforeSpecials(line, `>${newDeadline}`);
  } else {
    // Remove deadline (and any surrounding whitespace before it)
    return line.replace(/\s+>\d{4}-\d{2}-\d{2}/, '');
  }
}

// --- priority --------------------------------------------------------------

function _updatePriority(line, newPriority) {
  // First remove any existing priority markers
  let updated = line
    .replace(/\s+⚡urgent/, '')
    .replace(/\s+🔥high/, '');

  if (newPriority === 'urgent') {
    return _insertMarkerBeforeComment(updated, '⚡urgent');
  } else if (newPriority === 'high') {
    return _insertMarkerBeforeComment(updated, '🔥high');
  }
  // normal — just the removal above
  return updated;
}

// --- area ------------------------------------------------------------------

function _updateArea(line, newArea) {
  // Strip HTML comment portion for area detection
  const lineBeforeComment = line.replace(/<!--.*?-->/g, '');
  const hasArea = /#\w+/.test(lineBeforeComment);

  if (newArea) {
    if (hasArea) {
      // Replace first #Tag (outside comment)
      // Split on comment boundary, replace in the prefix part
      const commentIdx = line.indexOf('<!--');
      if (commentIdx === -1) {
        return line.replace(/#\w+/, `#${newArea}`);
      }
      const before = line.slice(0, commentIdx).replace(/#\w+/, `#${newArea}`);
      return before + line.slice(commentIdx);
    }
    return _insertMarkerBeforeSpecials(line, `#${newArea}`);
  } else {
    // Remove first #Tag (outside comment)
    const commentIdx = line.indexOf('<!--');
    if (commentIdx === -1) {
      return line.replace(/\s+#\w+/, '');
    }
    const before = line.slice(0, commentIdx).replace(/\s+#\w+/, '');
    return before + line.slice(commentIdx);
  }
}

// --- gcalEventId -----------------------------------------------------------

function _updateGcalEventId(line, newGcalId) {
  if (newGcalId) {
    if (/gcal:\S+/.test(line)) {
      // Replace existing
      return line.replace(/gcal:\S+/, `gcal:${newGcalId}`);
    }
    // Add inside the HTML comment, after the id
    return line.replace(/(<!-- id:\S+)(\s*-->)/, `$1 gcal:${newGcalId}$2`);
  } else {
    // Remove gcal:ID from comment (and surrounding space)
    return line.replace(/\s+gcal:\S+/, '');
  }
}

// --- notes (multi-line) ----------------------------------------------------

function _updateNotes(lines, taskIdx, newNotes) {
  const hasNote = hasNotesBullet(lines, taskIdx);

  if (newNotes) {
    const noteLine = `  - 📝 ${newNotes}`;
    if (hasNote) {
      lines[taskIdx + 1] = noteLine;
    } else {
      // Insert after task line
      lines.splice(taskIdx + 1, 0, noteLine);
    }
  } else {
    // Remove notes sub-bullet
    if (hasNote) {
      lines.splice(taskIdx + 1, 1);
    }
  }

  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Marker insertion helpers
// ---------------------------------------------------------------------------

/**
 * Insert a marker token before ⚡, 🔥, and <!-- markers (i.e. after #tag/deadline area).
 * Used for adding deadline and area tokens.
 */
function _insertMarkerBeforeSpecials(line, marker) {
  const re = /(⚡|🔥|<!--)/;
  const m = line.match(re);
  if (m) {
    const pos = m.index;
    return `${line.slice(0, pos).trimEnd()} ${marker} ${line.slice(pos)}`;
  }
  // No specials — insert before end-of-line (and there may be a trailing space)
  return `${line.trimEnd()} ${marker}`;
}

/**
 * Insert a marker token immediately before the <!-- comment.
 * Used for adding priority tokens.
 */
function _insertMarkerBeforeComment(line, marker) {
  const commentIdx = line.indexOf('<!--');
  if (commentIdx === -1) {
    return `${line.trimEnd()} ${marker}`;
  }
  const before = line.slice(0, commentIdx).trimEnd();
  const after = line.slice(commentIdx);
  return `${before} ${marker} ${after}`;
}

// ---------------------------------------------------------------------------
// addTask
// ---------------------------------------------------------------------------

/**
 * Insert `taskLine` under `## <section>` heading, after the last existing task
 * in that section. If section is empty or not found, falls back gracefully.
 *
 * @param {string} text
 * @param {string} section   Section title, e.g. "Open tasks"
 * @param {string} taskLine  The full task line to insert
 * @returns {string}
 */
export function addTask(text, section, taskLine) {
  const lines = text.split('\n');
  const headingText = `## ${section}`;

  // Find the section heading line index
  const headingIdx = lines.findIndex(l => l === headingText);

  if (headingIdx === -1) {
    // Section not found — append at end of file
    const trimmed = text.trimEnd();
    return `${trimmed}\n${taskLine}\n`;
  }

  // Find the end of this section: next ## heading or end of file
  let sectionEnd = lines.length;
  for (let i = headingIdx + 1; i < lines.length; i++) {
    if (/^## /.test(lines[i])) {
      sectionEnd = i;
      break;
    }
  }

  // Within the section, find the last task line (contains <!-- id:)
  let lastTaskIdx = -1;
  for (let i = headingIdx + 1; i < sectionEnd; i++) {
    if (/<!-- id:/.test(lines[i])) {
      lastTaskIdx = i;
    }
  }

  let insertAfterIdx;
  if (lastTaskIdx !== -1) {
    // Insert after the last task (and its potential notes sub-bullet)
    insertAfterIdx = lastTaskIdx;
    // Skip notes sub-bullet if present
    if (insertAfterIdx + 1 < sectionEnd && /^\s+- 📝 /.test(lines[insertAfterIdx + 1])) {
      insertAfterIdx++;
    }
  } else {
    // No tasks yet — insert right after the heading line
    insertAfterIdx = headingIdx;
  }

  lines.splice(insertAfterIdx + 1, 0, taskLine);
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// removeTask
// ---------------------------------------------------------------------------

/**
 * Remove the task line identified by `taskId`, plus any immediately following
 * 📝 notes sub-bullet.
 *
 * @param {string} text
 * @param {string} taskId
 * @returns {string}
 */
export function removeTask(text, taskId) {
  const lines = text.split('\n');
  const idx = findTaskLineIndex(lines, taskId);
  if (idx === -1) return text;

  // How many lines to remove: task line + optional notes sub-bullet
  const count = hasNotesBullet(lines, idx) ? 2 : 1;
  lines.splice(idx, count);
  return lines.join('\n');
}
