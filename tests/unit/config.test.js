import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Storage } from '../../src/main/services/storage.js';
import { Config } from '../../src/main/services/config.js';

let tmpDir, storage, config;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cwd-config-'));
  storage = new Storage(tmpDir);
  config = new Config(storage);
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('Config', () => {
  it('returns defaults when no file exists', async () => {
    const cfg = await config.load();
    // areas are now driven by GCal calendars at runtime — not stored in config
    expect(cfg.areas).toBeUndefined();
    expect(cfg.urgencyThresholds).toEqual({ red: 1, yellow: 7, green: 30 });
    expect(cfg.calendar.enabled).toBe(false);
    expect(cfg.areaKeywords.RWTH).toContain('massivbau');
  });

  it('writes defaults on first load', async () => {
    await config.load();
    expect(await storage.exists('config.json')).toBe(true);
  });

  it('persists changes', async () => {
    const cfg = await config.load();
    cfg.calendar.enabled = true;
    await config.save(cfg);
    const reloaded = await config.load();
    expect(reloaded.calendar.enabled).toBe(true);
  });

  it('areaKeywords has entries for each expected area', async () => {
    const cfg = await config.load();
    // areas are now driven by GCal calendars; areaKeywords drives auto-detection
    expect(cfg.areaKeywords).toHaveProperty('RWTH');
    expect(cfg.areaKeywords).toHaveProperty('CVUT');
    expect(cfg.areaKeywords).toHaveProperty('Invest');
    expect(cfg.areaKeywords).toHaveProperty('Tutoring');
  });
});
