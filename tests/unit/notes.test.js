import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Storage } from '../../src/main/services/storage.js';
import { Notes } from '../../src/main/services/notes.js';
import { DEFAULT_CONFIG } from '../../src/main/services/config-defaults.js';

let tmpDir, storage, notes;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cwd-notes-'));
  storage = new Storage(tmpDir);
  notes = new Notes(storage, DEFAULT_CONFIG);
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('Notes', () => {
  it('list empty initially', async () => {
    expect(await notes.list()).toEqual([]);
  });

  it('add creates markdown file with frontmatter', async () => {
    const n = await notes.add({ body: 'Hello world' });
    expect(n.id).toMatch(/\.md$/);
    expect(n.body).toBe('Hello world');
    expect(n.area).toBe(null);

    const fileContent = await storage.readText(`notes/${n.id}`);
    expect(fileContent).toContain('---');
    expect(fileContent).toContain('Hello world');
  });

  it('auto-detects area from content when not provided', async () => {
    const n = await notes.add({ body: 'Massivbau zkouška za týden' });
    expect(n.area).toBe('RWTH');
  });

  it('respects explicit area over detection', async () => {
    const n = await notes.add({ body: 'Massivbau text', area: 'Osobni' });
    expect(n.area).toBe('Osobni');
  });

  it('title falls back to first line', async () => {
    const n = await notes.add({ body: 'První řádek\ndruhý řádek' });
    expect(n.title).toBe('První řádek');
  });

  it('extracts hashtag tags', async () => {
    const n = await notes.add({ body: 'něco #zkouška #TODO ahoj' });
    expect(n.tags).toEqual(expect.arrayContaining(['#zkouška', '#TODO']));
  });

  it('list returns notes sorted by created desc', async () => {
    await notes.add({ body: 'A' });
    await new Promise(r => setTimeout(r, 5));
    await notes.add({ body: 'B' });
    const list = await notes.list();
    expect(list[0].body).toBe('B');
    expect(list[1].body).toBe('A');
  });

  it('update changes body and area', async () => {
    const n = await notes.add({ body: 'A' });
    const u = await notes.update(n.id, { body: 'B', area: 'Invest' });
    expect(u.body).toBe('B');
    expect(u.area).toBe('Invest');
  });

  it('remove deletes file', async () => {
    const n = await notes.add({ body: 'A' });
    await notes.remove(n.id);
    expect(await notes.list()).toEqual([]);
  });

  it('groupByArea returns map area→notes', async () => {
    await notes.add({ body: 'Massivbau' });
    await notes.add({ body: 'něco bez oblasti random text' });
    const grouped = await notes.groupByArea();
    expect(grouped.RWTH).toHaveLength(1);
    expect(grouped['_none']).toHaveLength(1);
  });
});
