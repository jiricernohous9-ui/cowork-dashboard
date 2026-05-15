import { describe, it, expect } from 'vitest';
import {
  buildTaskLine,
  assignReminderTarget,
  assignDeadlineTarget,
  formatCzechDate,
  buildFileMap,
} from '../../src/main/migration/json-to-markdown.js';

// ---------------------------------------------------------------------------
// buildTaskLine – reminders
// ---------------------------------------------------------------------------
describe('buildTaskLine - reminders', () => {
  it('todo without deadline/area → "- [ ] Title <!-- id:rem-abc -->"', () => {
    const reminder = {
      id: 'rem-abc',
      title: 'Title',
      status: 'todo',
      area: null,
      deadline: null,
      notes: '',
      completedAt: null,
    };
    const line = buildTaskLine(reminder, 'reminder');
    expect(line).toBe('- [ ] Title <!-- id:rem-abc -->');
  });

  it('doing with area → "- [/] Title #RWTH <!-- id:rem-abc -->"', () => {
    const reminder = {
      id: 'rem-abc',
      title: 'Title',
      status: 'doing',
      area: 'RWTH',
      deadline: null,
      notes: '',
      completedAt: null,
    };
    const line = buildTaskLine(reminder, 'reminder');
    expect(line).toBe('- [/] Title #RWTH <!-- id:rem-abc -->');
  });

  it('done with deadline and area → "- [x] Title >2026-05-20 #RWTH <!-- id:rem-abc -->"', () => {
    const reminder = {
      id: 'rem-abc',
      title: 'Title',
      status: 'done',
      area: 'RWTH',
      deadline: '2026-05-20',
      notes: '',
      completedAt: null,
    };
    const line = buildTaskLine(reminder, 'reminder');
    expect(line).toBe('- [x] Title >2026-05-20 #RWTH <!-- id:rem-abc -->');
  });

  it('notes field → sub-bullet 📝', () => {
    const reminder = {
      id: 'rem-abc',
      title: 'Title',
      status: 'todo',
      area: null,
      deadline: null,
      notes: 'Some note text',
      completedAt: null,
    };
    const result = buildTaskLine(reminder, 'reminder');
    expect(result).toBe('- [ ] Title <!-- id:rem-abc -->\n  - 📝 Some note text');
  });
});

// ---------------------------------------------------------------------------
// buildTaskLine – deadlines
// ---------------------------------------------------------------------------
describe('buildTaskLine - deadlines', () => {
  it('urgent → ⚡urgent symbol', () => {
    const deadline = {
      id: 'ddl-abc',
      title: 'Some task',
      date: '2026-06-01',
      area: null,
      priority: 'urgent',
      gcalEventId: null,
    };
    const line = buildTaskLine(deadline, 'deadline');
    expect(line).toContain('⚡urgent');
    expect(line).toContain('<!-- id:ddl-abc -->');
  });

  it('high → 🔥high symbol', () => {
    const deadline = {
      id: 'ddl-abc',
      title: 'Some task',
      date: '2026-06-01',
      area: null,
      priority: 'high',
      gcalEventId: null,
    };
    const line = buildTaskLine(deadline, 'deadline');
    expect(line).toContain('🔥high');
  });

  it('normal → no priority symbol', () => {
    const deadline = {
      id: 'ddl-abc',
      title: 'Some task',
      date: '2026-06-01',
      area: null,
      priority: 'normal',
      gcalEventId: null,
    };
    const line = buildTaskLine(deadline, 'deadline');
    expect(line).not.toContain('⚡');
    expect(line).not.toContain('🔥');
    expect(line).toContain('<!-- id:ddl-abc -->');
  });

  it('gcalEventId in HTML comment → "<!-- id:ddl-abc gcal:EVENT123 -->"', () => {
    const deadline = {
      id: 'ddl-abc',
      title: 'Some task',
      date: '2026-06-01',
      area: null,
      priority: 'normal',
      gcalEventId: 'EVENT123',
    };
    const line = buildTaskLine(deadline, 'deadline');
    expect(line).toContain('<!-- id:ddl-abc gcal:EVENT123 -->');
  });
});

// ---------------------------------------------------------------------------
// assignReminderTarget
// ---------------------------------------------------------------------------
describe('assignReminderTarget', () => {
  it('todo with deadline → {file: "daily/2026-05-20.md", section: "Tasks"}', () => {
    const reminder = {
      id: 'rem-1',
      status: 'todo',
      deadline: '2026-05-20',
      completedAt: null,
    };
    expect(assignReminderTarget(reminder)).toEqual({
      file: 'daily/2026-05-20.md',
      section: 'Tasks',
    });
  });

  it('todo without deadline → {file: "inbox.md", section: "Tasks"}', () => {
    const reminder = {
      id: 'rem-1',
      status: 'todo',
      deadline: null,
      completedAt: null,
    };
    expect(assignReminderTarget(reminder)).toEqual({
      file: 'inbox.md',
      section: 'Tasks',
    });
  });

  it('done with completedAt → {file: "daily/2026-05-10.md", section: "Tasks"}', () => {
    const reminder = {
      id: 'rem-1',
      status: 'done',
      deadline: null,
      completedAt: '2026-05-10T14:30:00.000Z',
    };
    expect(assignReminderTarget(reminder)).toEqual({
      file: 'daily/2026-05-10.md',
      section: 'Tasks',
    });
  });

  it('done without completedAt or deadline → {file: "inbox.md", section: "Tasks"}', () => {
    const reminder = {
      id: 'rem-1',
      status: 'done',
      deadline: null,
      completedAt: null,
    };
    expect(assignReminderTarget(reminder)).toEqual({
      file: 'inbox.md',
      section: 'Tasks',
    });
  });

  it('done without completedAt but with deadline → daily/<deadline>.md', () => {
    const r = { id: 'rem-x', status: 'done', completedAt: null, deadline: '2026-05-20', area: null };
    expect(assignReminderTarget(r)).toEqual({ file: 'daily/2026-05-20.md', section: 'Tasks' });
  });

  it('doing with deadline → daily/<deadline>.md', () => {
    const r = { id: 'rem-y', status: 'doing', completedAt: null, deadline: '2026-05-25', area: null };
    expect(assignReminderTarget(r)).toEqual({ file: 'daily/2026-05-25.md', section: 'Tasks' });
  });
});

// ---------------------------------------------------------------------------
// assignDeadlineTarget
// ---------------------------------------------------------------------------
describe('assignDeadlineTarget', () => {
  it('with area → {file: "projects/RWTH.md", section: "Open tasks"}', () => {
    const deadline = { id: 'ddl-1', area: 'RWTH' };
    expect(assignDeadlineTarget(deadline)).toEqual({
      file: 'projects/RWTH.md',
      section: 'Open tasks',
    });
  });

  it('without area → {file: "inbox.md", section: "Tasks"}', () => {
    const deadline = { id: 'ddl-1', area: null };
    expect(assignDeadlineTarget(deadline)).toEqual({
      file: 'inbox.md',
      section: 'Tasks',
    });
  });
});

// ---------------------------------------------------------------------------
// formatCzechDate
// ---------------------------------------------------------------------------
describe('formatCzechDate', () => {
  it('2026-05-15 → "Pátek 15. května 2026"', () => {
    expect(formatCzechDate('2026-05-15')).toBe('Pátek 15. května 2026');
  });

  it('2026-01-01 → "Čtvrtek 1. ledna 2026"', () => {
    expect(formatCzechDate('2026-01-01')).toBe('Čtvrtek 1. ledna 2026');
  });
});

// ---------------------------------------------------------------------------
// formatCzechDate – edge cases
// ---------------------------------------------------------------------------
describe('formatCzechDate - edge cases', () => {
  it('throws on null', () => { expect(() => formatCzechDate(null)).toThrow(); });
  it('throws on empty string', () => { expect(() => formatCzechDate('')).toThrow(); });
  it('throws on invalid date string', () => { expect(() => formatCzechDate('not-a-date')).toThrow(); });
});

// ---------------------------------------------------------------------------
// buildFileMap – edge cases
// ---------------------------------------------------------------------------
describe('buildFileMap - edge cases', () => {
  it('handles empty arrays without crashing', () => {
    const map = buildFileMap([], [], []);
    // Only the .cowork-os/.keep marker file is created when all inputs are empty
    expect(map.size).toBe(1);
    expect(map.has('.cowork-os/.keep')).toBe(true);
  });

  it('reminder with null area produces no #tag', () => {
    const r = { id: 'rem-1', title: 'Test', status: 'todo', area: null, deadline: null, notes: '' };
    const map = buildFileMap([r], [], []);
    const content = map.get('inbox.md');
    expect(content).not.toContain('#null');
    expect(content).toContain('<!-- id:rem-1 -->');
  });

  it('cross-collection ID collision: deadline with same id as reminder both appear', () => {
    const r = { id: 'same-id', title: 'Reminder', status: 'todo', area: null, deadline: null, notes: '' };
    const d = { id: 'same-id', title: 'Deadline', date: '2026-06-01', area: null, priority: 'normal', gcalEventId: null };
    const map = buildFileMap([r], [d], []);
    const inbox = map.get('inbox.md') || '';
    // Both should appear (different items despite same id)
    expect(inbox).toContain('Reminder');
    expect(inbox).toContain('Deadline');
  });
});

// ---------------------------------------------------------------------------
// buildFileMap – idempotence
// ---------------------------------------------------------------------------
describe('buildFileMap - idempotence', () => {
  const reminder = {
    id: 'rem-idem',
    title: 'Idempotent task',
    status: 'todo',
    area: null,
    deadline: null,
    notes: '',
    completedAt: null,
    created: '2026-01-01T00:00:00.000Z',
    updated: '2026-01-01T00:00:00.000Z',
  };

  it('same item twice → appears once in file', () => {
    const map = buildFileMap([reminder, reminder], [], []);
    const content = map.get('inbox.md');
    expect(content).toBeDefined();
    const occurrences = (content.match(/rem-idem/g) || []).length;
    expect(occurrences).toBe(1);
  });

  it('two different items same file → both appear', () => {
    const reminder2 = { ...reminder, id: 'rem-idem2', title: 'Second task' };
    const map = buildFileMap([reminder, reminder2], [], []);
    const content = map.get('inbox.md');
    expect(content).toContain('rem-idem');
    expect(content).toContain('rem-idem2');
  });
});
