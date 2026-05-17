// tests/unit/habits.test.js
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Storage } from '../../src/main/services/storage.js';
import { Habits } from '../../src/main/services/habits.js';

let tmpDir, storage, habits;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cwd-hab-'));
  storage = new Storage(tmpDir);
  habits = new Habits(storage);
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('Habits.getAll', () => {
  it('returns empty defaults when files missing', async () => {
    const { habits: h, log } = await habits.getAll();
    expect(h).toEqual([]);
    expect(log).toEqual({});
  });
});

describe('Habits.saveHabits', () => {
  it('persists habit array and getAll returns it', async () => {
    const arr = [{ id: 'h1', name: 'Test', order: 0, archivedAt: null }];
    await habits.saveHabits(arr);
    const { habits: h } = await habits.getAll();
    expect(h).toEqual(arr);
  });
});

describe('Habits.saveLogEntry', () => {
  it('saves entry and getAll returns it under date+habitId', async () => {
    await habits.saveLogEntry('2026-05-17', 'h1', { status: 'done', value: null, note: 'good' });
    const { log } = await habits.getAll();
    expect(log['2026-05-17']['h1'].status).toBe('done');
    expect(log['2026-05-17']['h1'].note).toBe('good');
    expect(log['2026-05-17']['h1'].completedAt).toBeTruthy();
  });

  it('merges multiple entries on same date', async () => {
    await habits.saveLogEntry('2026-05-17', 'h1', { status: 'done', value: null, note: '' });
    await habits.saveLogEntry('2026-05-17', 'h2', { status: 'skipped', value: null, note: '' });
    const { log } = await habits.getAll();
    expect(log['2026-05-17']['h1'].status).toBe('done');
    expect(log['2026-05-17']['h2'].status).toBe('skipped');
  });
});

describe('Habits.deleteHabit', () => {
  it('soft-deletes by setting archivedAt', async () => {
    await habits.saveHabits([{ id: 'h1', name: 'X', order: 0, archivedAt: null }]);
    await habits.deleteHabit('h1');
    const { habits: h } = await habits.getAll();
    expect(h[0].archivedAt).toBeTruthy();
  });

  it('throws for unknown id', async () => {
    await habits.saveHabits([]);
    await expect(habits.deleteHabit('nope')).rejects.toThrow(/not found/i);
  });
});

describe('Habits.reorder', () => {
  it('updates order field on each habit', async () => {
    await habits.saveHabits([
      { id: 'h1', name: 'A', order: 0, archivedAt: null },
      { id: 'h2', name: 'B', order: 1, archivedAt: null },
    ]);
    await habits.reorder(['h2', 'h1']);
    const { habits: h } = await habits.getAll();
    const h1 = h.find(x => x.id === 'h1');
    const h2 = h.find(x => x.id === 'h2');
    expect(h2.order).toBe(0);
    expect(h1.order).toBe(1);
  });
});
