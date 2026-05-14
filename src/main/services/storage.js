import fs from 'node:fs/promises';
import path from 'node:path';

export class Storage {
  constructor(rootDir) {
    this.root = rootDir;
  }

  async ensureDataDir() {
    await fs.mkdir(this.root, { recursive: true });
  }

  resolve(relPath) {
    return path.join(this.root, relPath);
  }

  async readJson(relPath, defaultValue = undefined) {
    const full = this.resolve(relPath);
    let raw;
    try {
      raw = await fs.readFile(full, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT' && defaultValue !== undefined) return defaultValue;
      throw err;
    }
    try {
      return JSON.parse(raw);
    } catch (err) {
      const broken = full.replace(/\.json$/, `.broken-${Date.now()}.json`);
      await fs.rename(full, broken);
      throw new Error(`Corrupt JSON at ${full}, moved to ${broken}: ${err.message}`);
    }
  }

  async writeJson(relPath, data) {
    const full = this.resolve(relPath);
    await fs.mkdir(path.dirname(full), { recursive: true });
    const tmp = `${full}.tmp-${Date.now()}`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(tmp, full);
  }

  async readText(relPath) {
    return await fs.readFile(this.resolve(relPath), 'utf8');
  }

  async writeText(relPath, text) {
    const full = this.resolve(relPath);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, text, 'utf8');
  }

  async listFiles(subdir = '') {
    const dir = this.resolve(subdir);
    try {
      return await fs.readdir(dir);
    } catch (err) {
      if (err.code === 'ENOENT') return [];
      throw err;
    }
  }

  async deleteFile(relPath) {
    await fs.unlink(this.resolve(relPath));
  }

  async exists(relPath) {
    try {
      await fs.access(this.resolve(relPath));
      return true;
    } catch {
      return false;
    }
  }
}
