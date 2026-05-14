import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Storage } from '../../src/main/services/storage.js';

let tmpDir;
let storage;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cwd-storage-'));
  storage = new Storage(tmpDir);
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('Storage JSON', () => {
  it('writes and reads JSON', async () => {
    await storage.writeJson('test.json', { hello: 'world' });
    const read = await storage.readJson('test.json');
    expect(read).toEqual({ hello: 'world' });
  });

  it('readJson returns default when file missing', async () => {
    const result = await storage.readJson('missing.json', []);
    expect(result).toEqual([]);
  });

  it('readJson throws for corrupt JSON, quarantines original', async () => {
    const filePath = path.join(tmpDir, 'broken.json');
    await fs.writeFile(filePath, '{invalid json}');
    await expect(storage.readJson('broken.json', [])).rejects.toThrow();
    const files = await fs.readdir(tmpDir);
    expect(files.some(f => f.startsWith('broken.broken-'))).toBe(true);
  });

  it('ensureDataDir creates directory recursively', async () => {
    const sub = path.join(tmpDir, 'a', 'b', 'c');
    const subStorage = new Storage(sub);
    await subStorage.ensureDataDir();
    const stat = await fs.stat(sub);
    expect(stat.isDirectory()).toBe(true);
  });
});

describe('Storage Markdown', () => {
  it('writes and reads markdown file', async () => {
    await storage.writeText('note.md', '# Hello');
    const text = await storage.readText('note.md');
    expect(text).toBe('# Hello');
  });

  it('lists files in subdir', async () => {
    await fs.mkdir(path.join(tmpDir, 'notes'), { recursive: true });
    await fs.writeFile(path.join(tmpDir, 'notes', 'a.md'), 'A');
    await fs.writeFile(path.join(tmpDir, 'notes', 'b.md'), 'B');
    const files = await storage.listFiles('notes');
    expect(files.sort()).toEqual(['a.md', 'b.md']);
  });

  it('deletes a file', async () => {
    await storage.writeText('gone.md', 'bye');
    await storage.deleteFile('gone.md');
    await expect(fs.access(path.join(tmpDir, 'gone.md'))).rejects.toThrow();
  });
});
