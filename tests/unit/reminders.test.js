import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Storage } from '../../src/main/services/storage.js';
import { Reminders } from '../../src/main/services/reminders.js';

let tmpDir, storage, reminders;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cwd-rem-'));
  storage = new Storage(tmpDir);
  reminders = new Reminders(storage);
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('Reminders.list', () => {
  it('returns empty array when file missing', async () => {
    expect(await reminders.list()).toEqual([]);
  });
});

describe('Reminders.add', () => {
  it('creates new reminder with id, timestamps, todo status', async () => {
    const r = await reminders.add({ title: 'Test', area: 'RWTH', deadline: '2026-05-20' });
    expect(r.id).toMatch(/^rem-/);
    expect(r.status).toBe('todo');
    expect(r.title).toBe('Test');
    expect(r.created).toBeTruthy();
    expect(r.updated).toBe(r.created);
    expect(r.completedAt).toBe(null);
  });

  it('persists to disk', async () => {
    await reminders.add({ title: 'A' });
    const list = await reminders.list();
    expect(list).toHaveLength(1);
    expect(list[0].title).toBe('A');
  });

  it('requires title', async () => {
    await expect(reminders.add({ title: '' })).rejects.toThrow(/title/i);
  });

  it('defaults: area null, deadline null, notes empty', async () => {
    const r = await reminders.add({ title: 'X' });
    expect(r.area).toBe(null);
    expect(r.deadline).toBe(null);
    expect(r.notes).toBe('');
  });
});

describe('Reminders.update', () => {
  it('updates allowed fields and sets updated timestamp', async () => {
    const r = await reminders.add({ title: 'X' });
    await new Promise(res => setTimeout(res, 10));
    const updated = await reminders.update(r.id, { title: 'Y', status: 'doing' });
    expect(updated.title).toBe('Y');
    expect(updated.status).toBe('doing');
    expect(updated.updated).not.toBe(r.updated);
  });

  it('sets completedAt when status -> done', async () => {
    const r = await reminders.add({ title: 'X' });
    const u = await reminders.update(r.id, { status: 'done' });
    expect(u.completedAt).toBeTruthy();
  });

  it('clears completedAt when status -> todo from done', async () => {
    const r = await reminders.add({ title: 'X' });
    await reminders.update(r.id, { status: 'done' });
    const u = await reminders.update(r.id, { status: 'todo' });
    expect(u.completedAt).toBe(null);
  });

  it('throws for unknown id', async () => {
    await expect(reminders.update('nope', { title: 'X' })).rejects.toThrow(/not found/i);
  });

  it('throws for invalid status', async () => {
    const r = await reminders.add({ title: 'X' });
    await expect(reminders.update(r.id, { status: 'bogus' })).rejects.toThrow(/status/i);
  });
});

describe('Reminders.remove', () => {
  it('removes by id', async () => {
    const r = await reminders.add({ title: 'X' });
    await reminders.remove(r.id);
    expect(await reminders.list()).toEqual([]);
  });

  it('throws for unknown id', async () => {
    await expect(reminders.remove('nope')).rejects.toThrow(/not found/i);
  });
});
