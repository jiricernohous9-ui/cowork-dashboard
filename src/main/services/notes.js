import yaml from 'js-yaml';
import { detectArea } from './area-detection.js';

function nowIso() {
  return new Date().toISOString();
}

function timestampSlug(iso, body) {
  const date = iso.slice(0, 10);
  const time = iso.slice(11, 23).replace(/[:.]/g, '');
  const firstLine = (body || '').split('\n')[0].toLowerCase()
    .replace(/[^a-z0-9čďéěíňóřšťúůýž ]+/gi, '').trim()
    .replace(/\s+/g, '-').slice(0, 30);
  return `${date}-${time}${firstLine ? '-' + firstLine : ''}.md`;
}

function extractTags(text) {
  const matches = [...(text || '').matchAll(/#[\wčďéěíňóřšťúůýž]+/giu)];
  return [...new Set(matches.map(m => m[0]))];
}

function buildFrontmatter(meta) {
  return `---\n${yaml.dump(meta, { lineWidth: -1 }).trim()}\n---\n\n`;
}

function parseFile(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: text };
  return { meta: yaml.load(m[1]) || {}, body: m[2] };
}

export class Notes {
  constructor(storage, config) {
    this.storage = storage;
    this.config = config;
    this.subdir = 'notes';
  }

  _detectArea(body) {
    const keywords = this.config.areaKeywords;
    // Derive valid area keys from areaKeywords — areas are driven by GCal at runtime
    const validAreas = Object.keys(keywords || {});
    return detectArea(body, keywords, validAreas);
  }

  async add({ body, area, title }) {
    const created = nowIso();
    const effectiveArea = area !== undefined ? area : this._detectArea(body);
    const firstLine = (body || '').split('\n')[0].trim();
    const effectiveTitle = title || firstLine || '(bez názvu)';
    const tags = extractTags(body);
    const id = timestampSlug(created, body);

    const meta = {
      created,
      updated: created,
      area: effectiveArea,
      title: effectiveTitle,
      tags,
      pinned: false,
    };
    const fileContent = buildFrontmatter(meta) + (body || '');
    await this.storage.writeText(`${this.subdir}/${id}`, fileContent);
    return { id, ...meta, body: body || '' };
  }

  async list() {
    const files = (await this.storage.listFiles(this.subdir)).filter(f => f.endsWith('.md'));
    const result = [];
    for (const file of files) {
      const text = await this.storage.readText(`${this.subdir}/${file}`);
      const { meta, body } = parseFile(text);
      result.push({ id: file, ...meta, body });
    }
    result.sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')));
    return result;
  }

  async update(id, patch) {
    const text = await this.storage.readText(`${this.subdir}/${id}`);
    const { meta, body } = parseFile(text);
    const nextBody = patch.body !== undefined ? patch.body : body;
    const nextMeta = {
      ...meta,
      updated: nowIso(),
      pinned: patch.pinned !== undefined ? patch.pinned : meta.pinned,
      area: patch.area !== undefined ? patch.area : meta.area,
      title: patch.title !== undefined ? patch.title : meta.title,
      status: patch.status !== undefined ? patch.status : meta.status,
      tags: extractTags(nextBody),
    };
    const fileContent = buildFrontmatter(nextMeta) + nextBody;
    await this.storage.writeText(`${this.subdir}/${id}`, fileContent);
    return { id, ...nextMeta, body: nextBody };
  }

  async remove(id) {
    await this.storage.deleteFile(`${this.subdir}/${id}`);
  }

  async groupByArea() {
    const all = await this.list();
    const grouped = { _none: [] };
    // Derive area keys from areaKeywords — areas are driven by GCal at runtime
    for (const key of Object.keys(this.config.areaKeywords || {})) grouped[key] = [];
    for (const note of all) {
      const key = note.area && grouped[note.area] ? note.area : '_none';
      grouped[key].push(note);
    }
    return grouped;
  }
}
