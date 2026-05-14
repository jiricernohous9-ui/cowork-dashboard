import { describe, it, expect, vi } from 'vitest';
import { resolveCoworkRoot, resolveDataDir, resolveNotesDir } from '../../src/main/paths.js';

describe('paths', () => {
  it('resolveCoworkRoot returns Google Drive Cowork OS path by default', () => {
    const root = resolveCoworkRoot();
    expect(root).toContain('Cowork OS');
    expect(root).toContain('Google');
  });

  it('resolveDataDir is <coworkRoot>/Dashboard/data', () => {
    expect(resolveDataDir('/tmp/x')).toBe('/tmp/x/Dashboard/data');
  });

  it('resolveNotesDir is <dataDir>/notes', () => {
    expect(resolveNotesDir('/tmp/x/Dashboard/data')).toBe('/tmp/x/Dashboard/data/notes');
  });

  it('honors COWORK_ROOT env var', () => {
    const original = process.env.COWORK_ROOT;
    process.env.COWORK_ROOT = '/custom/path';
    expect(resolveCoworkRoot()).toBe('/custom/path');
    process.env.COWORK_ROOT = original;
  });
});
