import { describe, it, expect } from 'vitest';
import {
  updateTaskStatus,
  updateTaskField,
  addTask,
  removeTask,
} from '../../src/main/markdown/writer.js';

// -----------------------------------------------------------------------
// Shared fixture
// -----------------------------------------------------------------------

const SAMPLE = `---
type: project
area: RWTH
---

# RWTH

## Open tasks

- [ ] First task >2026-05-22 #RWTH ⚡urgent <!-- id:ddl-first1 gcal:EVT001 -->
- [/] Second task >2026-09-15 #Work <!-- id:rem-second1 -->
  - 📝 Notes for second task
- [x] Done task <!-- id:rem-done1 -->

## Archived
`;

// -----------------------------------------------------------------------
// updateTaskStatus
// -----------------------------------------------------------------------

describe('updateTaskStatus', () => {
  it('[ ] → [x]: checkbox changes, rest of line unchanged', () => {
    const result = updateTaskStatus(SAMPLE, 'ddl-first1', 'done');
    const lines = result.split('\n');
    const taskLine = lines.find(l => l.includes('id:ddl-first1'));
    expect(taskLine).toMatch(/^- \[x\] /);
    // rest of line preserved
    expect(taskLine).toContain('>2026-05-22');
    expect(taskLine).toContain('#RWTH');
    expect(taskLine).toContain('⚡urgent');
    expect(taskLine).toContain('gcal:EVT001');
  });

  it('[/] → [ ]: checkbox changes from doing to todo', () => {
    const result = updateTaskStatus(SAMPLE, 'rem-second1', 'todo');
    const lines = result.split('\n');
    const taskLine = lines.find(l => l.includes('id:rem-second1'));
    expect(taskLine).toMatch(/^- \[ \] /);
  });

  it('[x] → [/]: checkbox changes from done to doing', () => {
    const result = updateTaskStatus(SAMPLE, 'rem-done1', 'doing');
    const lines = result.split('\n');
    const taskLine = lines.find(l => l.includes('id:rem-done1'));
    expect(taskLine).toMatch(/^- \[\/\] /);
  });

  it('unknown id: returns text unchanged', () => {
    const result = updateTaskStatus(SAMPLE, 'no-such-id', 'done');
    expect(result).toBe(SAMPLE);
  });

  it('does not match a task whose id is a prefix of another task id', () => {
    const text = [
      '- [ ] Short id task <!-- id:rem-1 -->',
      '- [ ] Long id task <!-- id:rem-10 -->',
    ].join('\n') + '\n';
    const result = updateTaskStatus(text, 'rem-1', 'done');
    // Only the rem-1 line should change
    expect(result).toContain('- [x] Short id task <!-- id:rem-1 -->');
    expect(result).toContain('- [ ] Long id task <!-- id:rem-10 -->');
  });

  it('does not match id inside a notes sub-bullet', () => {
    const text = [
      '- [ ] Real task <!-- id:rem-abc -->',
      '  - 📝 See rem-abc for context <!-- id:rem-abc -->',
    ].join('\n') + '\n';
    // Only the actual task line (starting with - [ ]) should be found
    // The notes sub-bullet starts with spaces, not "- ["
    const result = updateTaskStatus(text, 'rem-abc', 'done');
    expect(result.split('\n')[0]).toBe('- [x] Real task <!-- id:rem-abc -->');
  });

  it('only changes the correct line (not other tasks)', () => {
    const result = updateTaskStatus(SAMPLE, 'rem-done1', 'todo');
    const lines = result.split('\n');
    // First task should still be [ ]
    const firstLine = lines.find(l => l.includes('id:ddl-first1'));
    expect(firstLine).toMatch(/^- \[ \] /);
    // Second task should still be [/]
    const secondLine = lines.find(l => l.includes('id:rem-second1'));
    expect(secondLine).toMatch(/^- \[\/\] /);
  });
});

// -----------------------------------------------------------------------
// updateTaskField
// -----------------------------------------------------------------------

describe('updateTaskField', () => {
  it('update title: other markers preserved', () => {
    const result = updateTaskField(SAMPLE, 'ddl-first1', 'title', 'New title text');
    const lines = result.split('\n');
    const taskLine = lines.find(l => l.includes('id:ddl-first1'));
    expect(taskLine).toContain('New title text');
    expect(taskLine).toContain('>2026-05-22');
    expect(taskLine).toContain('#RWTH');
    expect(taskLine).toContain('⚡urgent');
    expect(taskLine).toContain('gcal:EVT001');
  });

  it('update deadline: adds >date when was null', () => {
    const result = updateTaskField(SAMPLE, 'rem-done1', 'deadline', '2026-12-01');
    const lines = result.split('\n');
    const taskLine = lines.find(l => l.includes('id:rem-done1'));
    expect(taskLine).toContain('>2026-12-01');
  });

  it('update deadline: removes >date when set to null', () => {
    const result = updateTaskField(SAMPLE, 'ddl-first1', 'deadline', null);
    const lines = result.split('\n');
    const taskLine = lines.find(l => l.includes('id:ddl-first1'));
    expect(taskLine).not.toContain('>2026-05-22');
    // Other markers still there
    expect(taskLine).toContain('#RWTH');
  });

  it('update priority to urgent: adds ⚡urgent', () => {
    const result = updateTaskField(SAMPLE, 'rem-second1', 'priority', 'urgent');
    const lines = result.split('\n');
    const taskLine = lines.find(l => l.includes('id:rem-second1'));
    expect(taskLine).toContain('⚡urgent');
  });

  it('update priority to normal: removes ⚡urgent', () => {
    const result = updateTaskField(SAMPLE, 'ddl-first1', 'priority', 'normal');
    const lines = result.split('\n');
    const taskLine = lines.find(l => l.includes('id:ddl-first1'));
    expect(taskLine).not.toContain('⚡urgent');
    expect(taskLine).not.toContain('🔥high');
  });

  it('update gcalEventId: adds gcal:ID to comment', () => {
    const result = updateTaskField(SAMPLE, 'rem-done1', 'gcalEventId', 'NEW_EVT');
    const lines = result.split('\n');
    const taskLine = lines.find(l => l.includes('id:rem-done1'));
    expect(taskLine).toContain('gcal:NEW_EVT');
  });

  it('update gcalEventId to null: removes gcal:ID from comment', () => {
    const result = updateTaskField(SAMPLE, 'ddl-first1', 'gcalEventId', null);
    const lines = result.split('\n');
    const taskLine = lines.find(l => l.includes('id:ddl-first1'));
    expect(taskLine).not.toContain('gcal:');
    // id still present
    expect(taskLine).toContain('id:ddl-first1');
  });

  it('update notes: updates existing 📝 sub-bullet', () => {
    const result = updateTaskField(SAMPLE, 'rem-second1', 'notes', 'Updated notes');
    const lines = result.split('\n');
    const taskIdx = lines.findIndex(l => l.includes('id:rem-second1'));
    expect(lines[taskIdx + 1]).toBe('  - 📝 Updated notes');
  });

  it('update notes: adds 📝 sub-bullet when was none', () => {
    const result = updateTaskField(SAMPLE, 'rem-done1', 'notes', 'New notes here');
    const lines = result.split('\n');
    const taskIdx = lines.findIndex(l => l.includes('id:rem-done1'));
    expect(lines[taskIdx + 1]).toBe('  - 📝 New notes here');
  });

  it('update notes to null: removes 📝 sub-bullet', () => {
    const result = updateTaskField(SAMPLE, 'rem-second1', 'notes', null);
    expect(result).not.toContain('📝 Notes for second task');
  });
});

describe('updateTaskField — area', () => {
  const base = '- [ ] My task >2026-05-20 <!-- id:rem-1 -->\n';

  it('adds #area when none exists', () => {
    const result = updateTaskField(base, 'rem-1', 'area', 'RWTH');
    expect(result).toContain('#RWTH');
    expect(result).toContain('<!-- id:rem-1 -->');
  });

  it('replaces existing #area', () => {
    const line = '- [ ] My task #Invest <!-- id:rem-2 -->\n';
    const result = updateTaskField(line, 'rem-2', 'area', 'RWTH');
    expect(result).toContain('#RWTH');
    expect(result).not.toContain('#Invest');
  });

  it('removes #area when set to null', () => {
    const line = '- [ ] My task #RWTH <!-- id:rem-3 -->\n';
    const result = updateTaskField(line, 'rem-3', 'area', null);
    expect(result).not.toContain('#RWTH');
    expect(result).toContain('<!-- id:rem-3 -->');
  });
});

// -----------------------------------------------------------------------
// addTask
// -----------------------------------------------------------------------

describe('addTask', () => {
  it('adds task under correct ## section', () => {
    const newLine = '- [ ] Brand new task <!-- id:rem-new1 -->';
    const result = addTask(SAMPLE, 'Open tasks', newLine);
    // Task should appear in the file
    expect(result).toContain(newLine);
    // Should be under ## Open tasks (not ## Archived)
    const lines = result.split('\n');
    const sectionIdx = lines.findIndex(l => l === '## Open tasks');
    const archivedIdx = lines.findIndex(l => l === '## Archived');
    const taskIdx = lines.findIndex(l => l.includes('id:rem-new1'));
    expect(taskIdx).toBeGreaterThan(sectionIdx);
    expect(taskIdx).toBeLessThan(archivedIdx);
  });

  it('adds after last existing task in section (not right after heading)', () => {
    const newLine = '- [ ] Appended task <!-- id:rem-append1 -->';
    const result = addTask(SAMPLE, 'Open tasks', newLine);
    const lines = result.split('\n');
    const doneIdx = lines.findIndex(l => l.includes('id:rem-done1'));
    const appendIdx = lines.findIndex(l => l.includes('id:rem-append1'));
    expect(appendIdx).toBeGreaterThan(doneIdx);
  });

  it('section not found: appends at end of file', () => {
    const newLine = '- [ ] Orphan task <!-- id:rem-orphan1 -->';
    const result = addTask(SAMPLE, 'Nonexistent Section', newLine);
    expect(result).toContain(newLine);
    // Should be near the end
    const lines = result.split('\n').filter(l => l.trim());
    const taskIdx = lines.findLastIndex(l => l.includes('id:rem-orphan1'));
    expect(taskIdx).toBeGreaterThanOrEqual(lines.length - 3);
  });
});

// -----------------------------------------------------------------------
// removeTask
// -----------------------------------------------------------------------

describe('removeTask', () => {
  it('removes task line', () => {
    const result = removeTask(SAMPLE, 'ddl-first1');
    expect(result).not.toContain('id:ddl-first1');
  });

  it('removes following 📝 sub-bullet if present', () => {
    const result = removeTask(SAMPLE, 'rem-second1');
    expect(result).not.toContain('id:rem-second1');
    expect(result).not.toContain('📝 Notes for second task');
  });

  it('unknown id: returns unchanged', () => {
    const result = removeTask(SAMPLE, 'no-such-id');
    expect(result).toBe(SAMPLE);
  });

  it('surrounding content (headings, other tasks) preserved', () => {
    const result = removeTask(SAMPLE, 'rem-second1');
    // Frontmatter still there
    expect(result).toContain('type: project');
    // Other tasks still there
    expect(result).toContain('id:ddl-first1');
    expect(result).toContain('id:rem-done1');
    // Headings still there
    expect(result).toContain('## Open tasks');
    expect(result).toContain('## Archived');
  });
});
