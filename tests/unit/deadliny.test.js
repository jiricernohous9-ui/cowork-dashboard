import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Storage } from '../../src/main/services/storage.js';
import { Deadliny } from '../../src/main/services/deadliny.js';

let tmpDir, storage, deadliny;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cwd-ddl-'));
  storage = new Storage(tmpDir);
  deadliny = new Deadliny(storage);
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('Deadliny', () => {
  it('list empty by default', async () => {
    expect(await deadliny.list()).toEqual([]);
  });

  it('add requires title and date', async () => {
    await expect(deadliny.add({ date: '2026-05-20' })).rejects.toThrow(/title/i);
    await expect(deadliny.add({ title: 'X' })).rejects.toThrow(/date/i);
  });

  it('add creates with id', async () => {
    const d = await deadliny.add({ title: 'Massivbau', date: '2026-05-15', area: 'RWTH' });
    expect(d.id).toMatch(/^ddl-/);
    expect(d.title).toBe('Massivbau');
  });

  it('add validates date format YYYY-MM-DD', async () => {
    await expect(deadliny.add({ title: 'X', date: '15.5.2026' })).rejects.toThrow(/date/i);
  });

  it('update changes fields', async () => {
    const d = await deadliny.add({ title: 'X', date: '2026-05-20' });
    const u = await deadliny.update(d.id, { title: 'Y', date: '2026-05-21' });
    expect(u.title).toBe('Y');
    expect(u.date).toBe('2026-05-21');
  });

  it('remove deletes', async () => {
    const d = await deadliny.add({ title: 'X', date: '2026-05-20' });
    await deadliny.remove(d.id);
    expect(await deadliny.list()).toEqual([]);
  });
});

describe('Deadliny — priority', () => {
  it('add defaults priority to normal', async () => {
    const d = await deadliny.add({ title: 'X', date: '2026-05-20' });
    expect(d.priority).toBe('normal');
  });

  it('add stores explicit priority', async () => {
    const d = await deadliny.add({ title: 'X', date: '2026-05-20', priority: 'urgent' });
    expect(d.priority).toBe('urgent');
  });

  it('add rejects invalid priority', async () => {
    await expect(
      deadliny.add({ title: 'X', date: '2026-05-20', priority: 'critical' })
    ).rejects.toThrow(/priority/i);
  });

  it('update changes priority', async () => {
    const d = await deadliny.add({ title: 'X', date: '2026-05-20' });
    const u = await deadliny.update(d.id, { priority: 'high' });
    expect(u.priority).toBe('high');
  });

  it('update stores gcalEventId', async () => {
    const d = await deadliny.add({ title: 'X', date: '2026-05-20' });
    const u = await deadliny.update(d.id, { gcalEventId: 'gcal-event-abc' });
    expect(u.gcalEventId).toBe('gcal-event-abc');
  });

  it('update rejects invalid priority', async () => {
    const d = await deadliny.add({ title: 'X', date: '2026-05-20' });
    await expect(
      deadliny.update(d.id, { priority: 'urgent!!!' })
    ).rejects.toThrow(/priority/i);
  });
});
