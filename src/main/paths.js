import path from 'node:path';
import os from 'node:os';

const DEFAULT_COWORK_ROOT = path.join(
  os.homedir(),
  'Library/CloudStorage/GoogleDrive-jiricernohous9@gmail.com/My Drive/Cowork OS'
);

export function resolveCoworkRoot() {
  return process.env.COWORK_ROOT || DEFAULT_COWORK_ROOT;
}

export function resolveDataDir(coworkRoot = resolveCoworkRoot()) {
  return path.join(coworkRoot, 'Dashboard', 'data');
}

export function resolveNotesDir(dataDir = resolveDataDir()) {
  return path.join(dataDir, 'notes');
}

export function resolveArchiveDir(coworkRoot = resolveCoworkRoot()) {
  return path.join(coworkRoot, '_archiv');
}

export function resolveDnesPath(coworkRoot = resolveCoworkRoot()) {
  return path.join(coworkRoot, '_DNES.md');
}
