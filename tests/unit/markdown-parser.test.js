import { describe, it, expect } from 'vitest';
import { parseFrontmatter, parseTasks, parseFile } from '../../src/main/markdown/parser.js';

// -----------------------------------------------------------------------
// Fixtures
// -----------------------------------------------------------------------

const FRONTMATTER_TEXT = `---
date: 2026-05-22
type: daily
area: RWTH
---

# Heading

## Tasks

- [ ] Some task <!-- id:rem-abc123 -->
`;

const NO_FRONTMATTER_TEXT = `# Just a heading

- [ ] A task <!-- id:rem-xyz -->
`;

const TASKS_TEXT = `## Tasks

- [ ] Todo task >2026-05-22 #RWTH <!-- id:rem-todo1 -->
- [/] Doing task #Work <!-- id:rem-doing1 -->
- [x] Done task >2026-06-01 <!-- id:rem-done1 -->
- [ ] Urgent deadline >2026-07-01 #RWTH ⚡urgent <!-- id:ddl-urg1 gcal:EVENT123 -->
- [ ] High priority task 🔥high <!-- id:ddl-high1 -->
- [ ] Normal task <!-- id:rem-norm1 -->
- [ ] Task with notes <!-- id:rem-notes1 -->
  - 📝 This is the notes text
- [ ] Task with no area or deadline <!-- id:rem-bare1 -->
`;

const MULTI_SECTION_TEXT = `---
type: project
area: RWTH
---

# RWTH

## Open tasks

- [ ] First task #RWTH ⚡urgent <!-- id:ddl-first1 -->
- [ ] Second task >2026-09-15 <!-- id:ddl-second1 -->

## Completed

- [x] Done task <!-- id:rem-done2 -->
`;

// -----------------------------------------------------------------------
// parseFrontmatter
// -----------------------------------------------------------------------

describe('parseFrontmatter', () => {
  it('parses type, date, area from frontmatter', () => {
    const { frontmatter } = parseFrontmatter(FRONTMATTER_TEXT);
    expect(frontmatter.type).toBe('daily');
    expect(frontmatter.date).toBe('2026-05-22');
    expect(frontmatter.area).toBe('RWTH');
  });

  it('returns empty object if no frontmatter', () => {
    const { frontmatter } = parseFrontmatter(NO_FRONTMATTER_TEXT);
    expect(frontmatter).toEqual({});
  });

  it('body is content after frontmatter', () => {
    const { body } = parseFrontmatter(FRONTMATTER_TEXT);
    expect(body).toContain('# Heading');
    expect(body).not.toContain('---');
    expect(body).not.toContain('type: daily');
  });
});

// -----------------------------------------------------------------------
// parseTasks
// -----------------------------------------------------------------------

describe('parseTasks', () => {
  it('todo task: correct id, title, status, deadline, area, priority', () => {
    const tasks = parseTasks(TASKS_TEXT);
    const t = tasks.find(t => t.id === 'rem-todo1');
    expect(t).toBeDefined();
    expect(t.title).toBe('Todo task');
    expect(t.status).toBe('todo');
    expect(t.deadline).toBe('2026-05-22');
    expect(t.area).toBe('RWTH');
    expect(t.priority).toBe('normal');
  });

  it('doing task: status is "doing"', () => {
    const tasks = parseTasks(TASKS_TEXT);
    const t = tasks.find(t => t.id === 'rem-doing1');
    expect(t).toBeDefined();
    expect(t.status).toBe('doing');
  });

  it('done task: status is "done"', () => {
    const tasks = parseTasks(TASKS_TEXT);
    const t = tasks.find(t => t.id === 'rem-done1');
    expect(t).toBeDefined();
    expect(t.status).toBe('done');
  });

  it('urgent priority from ⚡urgent symbol', () => {
    const tasks = parseTasks(TASKS_TEXT);
    const t = tasks.find(t => t.id === 'ddl-urg1');
    expect(t).toBeDefined();
    expect(t.priority).toBe('urgent');
  });

  it('high priority from 🔥high symbol', () => {
    const tasks = parseTasks(TASKS_TEXT);
    const t = tasks.find(t => t.id === 'ddl-high1');
    expect(t).toBeDefined();
    expect(t.priority).toBe('high');
  });

  it('normal priority when no symbol', () => {
    const tasks = parseTasks(TASKS_TEXT);
    const t = tasks.find(t => t.id === 'rem-norm1');
    expect(t).toBeDefined();
    expect(t.priority).toBe('normal');
  });

  it('gcalEventId extracted from HTML comment', () => {
    const tasks = parseTasks(TASKS_TEXT);
    const t = tasks.find(t => t.id === 'ddl-urg1');
    expect(t).toBeDefined();
    expect(t.gcalEventId).toBe('EVENT123');
  });

  it('notes from sub-bullet 📝 line', () => {
    const tasks = parseTasks(TASKS_TEXT);
    const t = tasks.find(t => t.id === 'rem-notes1');
    expect(t).toBeDefined();
    expect(t.notes).toBe('This is the notes text');
  });

  it('task with no area: area is null', () => {
    const tasks = parseTasks(TASKS_TEXT);
    const t = tasks.find(t => t.id === 'rem-done1');
    expect(t).toBeDefined();
    expect(t.area).toBeNull();
  });

  it('task with no deadline: deadline is null', () => {
    const tasks = parseTasks(TASKS_TEXT);
    const t = tasks.find(t => t.id === 'rem-bare1');
    expect(t).toBeDefined();
    expect(t.deadline).toBeNull();
  });

  it('lineIndex is correct for each task', () => {
    const lines = TASKS_TEXT.split('\n');
    const tasks = parseTasks(TASKS_TEXT);
    for (const task of tasks) {
      expect(lines[task.lineIndex]).toContain(`id:${task.id}`);
    }
  });

  it('non-task lines are ignored', () => {
    const tasks = parseTasks(TASKS_TEXT);
    // No section headings or notes sub-bullets should appear
    for (const task of tasks) {
      expect(task.title).not.toMatch(/^## /);
      expect(task.title).not.toMatch(/^📝/);
    }
  });

  it('returns empty array for text with no tasks', () => {
    const tasks = parseTasks('# Just a heading\n\nSome paragraph text.\n');
    expect(tasks).toEqual([]);
  });

  it('ignores task-shaped lines that have no <!-- id: comment', () => {
    const text = '- [ ] Task without id comment\n- [x] Also no id\n';
    const tasks = parseTasks(text);
    expect(tasks).toHaveLength(0);
  });

  it('extracts notes from sub-bullet even with \\r\\n line endings', () => {
    const text = '- [ ] Task with notes <!-- id:rem-1 -->\r\n  - 📝 Some notes here\r\n';
    const tasks = parseTasks(text);
    expect(tasks[0].notes).toBe('Some notes here');
  });
});

// -----------------------------------------------------------------------
// parseFile
// -----------------------------------------------------------------------

describe('parseFile', () => {
  it('sections array contains ## heading names', () => {
    const result = parseFile(MULTI_SECTION_TEXT);
    expect(result.sections).toContain('Open tasks');
    expect(result.sections).toContain('Completed');
  });

  it('combines frontmatter + tasks', () => {
    const result = parseFile(MULTI_SECTION_TEXT);
    expect(result.frontmatter.type).toBe('project');
    expect(result.frontmatter.area).toBe('RWTH');
    expect(result.tasks.length).toBeGreaterThan(0);
  });

  it('rawLines matches split text', () => {
    const result = parseFile(MULTI_SECTION_TEXT);
    expect(result.rawLines).toEqual(MULTI_SECTION_TEXT.split('\n'));
  });
});
