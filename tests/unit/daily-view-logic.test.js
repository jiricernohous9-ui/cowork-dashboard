import { describe, it, expect } from 'vitest';
import { getWeekDates, getMonthGrid, groupTasksByDate } from '../../src/renderer/js/views/daily.js';

// ---------------------------------------------------------------------------
// getWeekDates
// ---------------------------------------------------------------------------
describe('getWeekDates', () => {
  it('returns 7 dates starting on Monday', () => {
    const dates = getWeekDates('2026-05-22'); // Friday
    expect(dates).toHaveLength(7);
    // First date must be a Monday (getDay() === 1)
    const first = new Date(dates[0] + 'T00:00:00');
    expect(first.getDay()).toBe(1);
  });

  it('week containing 2026-05-22 (Friday) starts on 2026-05-18 (Monday)', () => {
    const dates = getWeekDates('2026-05-22');
    expect(dates[0]).toBe('2026-05-18');
    expect(dates[6]).toBe('2026-05-24');
  });

  it('week containing Monday returns that Monday as first date', () => {
    const dates = getWeekDates('2026-05-18'); // Monday
    expect(dates[0]).toBe('2026-05-18');
  });

  it('week containing Sunday is same week as preceding Monday', () => {
    const dates = getWeekDates('2026-05-24'); // Sunday
    expect(dates[0]).toBe('2026-05-18');
    expect(dates[6]).toBe('2026-05-24');
  });

  it('returns ISO strings in YYYY-MM-DD format', () => {
    const dates = getWeekDates('2026-01-01');
    for (const d of dates) {
      expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('handles cross-month weeks correctly', () => {
    // 2026-05-31 is a Sunday; week is 2026-05-25 (Mon) to 2026-05-31 (Sun)
    const dates = getWeekDates('2026-05-31');
    expect(dates[0]).toBe('2026-05-25');
    expect(dates[6]).toBe('2026-05-31');
  });

  it('handles cross-year weeks correctly', () => {
    // 2026-01-01 is a Thursday (getDay()=4); Mon-start week starts 2025-12-29
    // Mon=index 0, Tue=1, Wed=2, Thu=3
    const dates = getWeekDates('2026-01-01');
    expect(dates[0]).toBe('2025-12-29');
    expect(dates[3]).toBe('2026-01-01');
  });
});

// ---------------------------------------------------------------------------
// getMonthGrid
// ---------------------------------------------------------------------------
describe('getMonthGrid', () => {
  it('always returns 42 cells (6×7)', () => {
    // Test multiple months
    expect(getMonthGrid(2026, 4)).toHaveLength(42); // May 2026
    expect(getMonthGrid(2026, 1)).toHaveLength(42); // Feb 2026
    expect(getMonthGrid(2024, 1)).toHaveLength(42); // Feb 2024 (leap)
    expect(getMonthGrid(2026, 0)).toHaveLength(42); // Jan 2026
  });

  it('first cell is a Monday', () => {
    const grid = getMonthGrid(2026, 4); // May 2026
    const first = new Date(grid[0].iso + 'T00:00:00');
    expect(first.getDay()).toBe(1); // Monday
  });

  it('May 2026 starts on Friday → first Monday is 2026-04-27', () => {
    const grid = getMonthGrid(2026, 4); // May 2026
    expect(grid[0].iso).toBe('2026-04-27');
  });

  it('cells in month have inMonth=true, padding cells have inMonth=false', () => {
    const grid = getMonthGrid(2026, 4); // May 2026
    // May 1 (Friday) is at index 4 (Mon=0, Tue=1, Wed=2, Thu=3, Fri=4)
    expect(grid[0].inMonth).toBe(false); // 2026-04-27 — padding
    expect(grid[1].inMonth).toBe(false); // 2026-04-28
    expect(grid[4].iso).toBe('2026-05-01');
    expect(grid[4].inMonth).toBe(true);
    // Last day of May: May 31 is a Sunday
    const mayDates = grid.filter(c => c.inMonth);
    expect(mayDates).toHaveLength(31);
    expect(mayDates[0].iso).toBe('2026-05-01');
    expect(mayDates[30].iso).toBe('2026-05-31');
  });

  it('each cell has iso and inMonth properties', () => {
    const grid = getMonthGrid(2026, 4);
    for (const cell of grid) {
      expect(cell).toHaveProperty('iso');
      expect(cell).toHaveProperty('inMonth');
      expect(cell.iso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(typeof cell.inMonth).toBe('boolean');
    }
  });

  it('consecutive dates are always +1 day apart', () => {
    const grid = getMonthGrid(2026, 4);
    for (let i = 1; i < grid.length; i++) {
      const prev = new Date(grid[i - 1].iso + 'T00:00:00');
      const curr = new Date(grid[i].iso + 'T00:00:00');
      expect(curr - prev).toBe(86_400_000);
    }
  });

  it('last cell is always a Sunday', () => {
    const grid = getMonthGrid(2026, 4);
    const last = new Date(grid[41].iso + 'T00:00:00');
    expect(last.getDay()).toBe(0); // Sunday
  });
});

// ---------------------------------------------------------------------------
// groupTasksByDate
// ---------------------------------------------------------------------------
describe('groupTasksByDate', () => {
  const makeTasks = (overrides) =>
    overrides.map((o, i) => ({
      id: `task-${i}`,
      title: `Task ${i}`,
      status: 'todo',
      deadline: null,
      area: null,
      priority: 'normal',
      gcalEventId: null,
      notes: null,
      lineIndex: i,
      raw: '',
      ...o,
    }));

  it('groups tasks by deadline', () => {
    const tasks = makeTasks([
      { id: 'a', deadline: '2026-05-22' },
      { id: 'b', deadline: '2026-05-23' },
    ]);
    const map = groupTasksByDate(tasks);
    expect(map.get('2026-05-22')).toHaveLength(1);
    expect(map.get('2026-05-22')[0].id).toBe('a');
    expect(map.get('2026-05-23')).toHaveLength(1);
    expect(map.get('2026-05-23')[0].id).toBe('b');
  });

  it('tasks with null deadline are excluded', () => {
    const tasks = makeTasks([
      { id: 'a', deadline: null },
      { id: 'b', deadline: '2026-05-22' },
    ]);
    const map = groupTasksByDate(tasks);
    expect(map.size).toBe(1);
    expect(map.has('2026-05-22')).toBe(true);
  });

  it('multiple tasks on same date grouped together', () => {
    const tasks = makeTasks([
      { id: 'a', deadline: '2026-05-22' },
      { id: 'b', deadline: '2026-05-22' },
      { id: 'c', deadline: '2026-05-22' },
    ]);
    const map = groupTasksByDate(tasks);
    expect(map.get('2026-05-22')).toHaveLength(3);
    const ids = map.get('2026-05-22').map(t => t.id);
    expect(ids).toContain('a');
    expect(ids).toContain('b');
    expect(ids).toContain('c');
  });

  it('returns a Map instance', () => {
    const map = groupTasksByDate([]);
    expect(map).toBeInstanceOf(Map);
  });

  it('empty input returns empty map', () => {
    const map = groupTasksByDate([]);
    expect(map.size).toBe(0);
  });

  it('all-null deadlines returns empty map', () => {
    const tasks = makeTasks([{ deadline: null }, { deadline: null }]);
    const map = groupTasksByDate(tasks);
    expect(map.size).toBe(0);
  });

  it('preserves task order within a date group', () => {
    const tasks = makeTasks([
      { id: 'first', deadline: '2026-05-22' },
      { id: 'second', deadline: '2026-05-22' },
    ]);
    const map = groupTasksByDate(tasks);
    const group = map.get('2026-05-22');
    expect(group[0].id).toBe('first');
    expect(group[1].id).toBe('second');
  });
});
