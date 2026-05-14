import { describe, it, expect } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDnes } from '../../src/main/services/migration.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe('parseDnes', () => {
  it('parses úkoly per area', async () => {
    const text = await fs.readFile(path.join(__dirname, 'fixtures', '_DNES-sample.md'), 'utf8');
    const { reminders, deadliny } = parseDnes(text);

    expect(reminders.length).toBeGreaterThanOrEqual(6);
    const rwth = reminders.filter(r => r.area === 'RWTH');
    expect(rwth.length).toBe(3);

    const massivbau = reminders.find(r => r.title.includes('Massivbau 4 cvičení 5'));
    expect(massivbau).toBeDefined();
    expect(massivbau.deadline).toBe('2026-05-15');

    const macMini = reminders.find(r => r.title.includes('Mac Mini'));
    expect(macMini.area).toBe('Projekty');
    expect(macMini.deadline).toBe(null);
  });

  it('parses deadliny table with year inference', async () => {
    const text = await fs.readFile(path.join(__dirname, 'fixtures', '_DNES-sample.md'), 'utf8');
    const { deadliny } = parseDnes(text, { year: 2026 });

    expect(deadliny.length).toBeGreaterThanOrEqual(5);
    const massivbau = deadliny.find(d => d.title === 'Massivbau 4 cv 5');
    expect(massivbau.date).toBe('2026-05-15');
    expect(massivbau.area).toBe('RWTH');
  });

  it('maps Studium/ČVUT to CVUT', async () => {
    const text = await fs.readFile(path.join(__dirname, 'fixtures', '_DNES-sample.md'), 'utf8');
    const { deadliny } = parseDnes(text, { year: 2026 });
    const dip = deadliny.find(d => d.title === 'Diplomka téma');
    expect(dip.area).toBe('CVUT');
  });
});
