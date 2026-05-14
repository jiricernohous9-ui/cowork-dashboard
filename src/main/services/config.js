import { DEFAULT_CONFIG } from './config-defaults.js';

export class Config {
  constructor(storage) {
    this.storage = storage;
    this.file = 'config.json';
  }

  async load() {
    if (!(await this.storage.exists(this.file))) {
      await this.storage.writeJson(this.file, DEFAULT_CONFIG);
      return structuredClone(DEFAULT_CONFIG);
    }
    return await this.storage.readJson(this.file);
  }

  async save(cfg) {
    await this.storage.writeJson(this.file, cfg);
  }
}
