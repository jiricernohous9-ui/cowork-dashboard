import { describe, it, expect } from 'vitest';
import { detectArea } from '../../src/main/services/area-detection.js';
import { DEFAULT_CONFIG } from '../../src/main/services/config-defaults.js';

const KEYWORDS = DEFAULT_CONFIG.areaKeywords;
// areas are now driven by GCal at runtime; derive valid area keys from areaKeywords
const AREAS = Object.keys(DEFAULT_CONFIG.areaKeywords);

describe('detectArea', () => {
  it('returns null for empty content', () => {
    expect(detectArea('', KEYWORDS, AREAS)).toBe(null);
  });

  it('detects via [[wikilink]] prefix', () => {
    expect(detectArea('vidět [[RWTH/Massivbau]]', KEYWORDS, AREAS)).toBe('RWTH');
    expect(detectArea('koukni do [[Investice/portfolio]]', KEYWORDS, AREAS)).toBe('Invest');
  });

  it('detects via #hashtag', () => {
    expect(detectArea('něco #RWTH něco', KEYWORDS, AREAS)).toBe('RWTH');
    expect(detectArea('#invest dnes', KEYWORDS, AREAS)).toBe('Invest');
  });

  it('detects via keyword case-insensitive', () => {
    expect(detectArea('Massivbau 4 zkouška', KEYWORDS, AREAS)).toBe('RWTH');
    expect(detectArea('koupil jsem ETF', KEYWORDS, AREAS)).toBe('Invest');
    expect(detectArea('Linda mi volala', KEYWORDS, AREAS)).toBe('Personal');
  });

  it('returns null when no match', () => {
    expect(detectArea('random text bez klíčových slov', KEYWORDS, AREAS)).toBe(null);
  });

  it('wikilink mapping: Investice → Invest, Osobní → Personal', () => {
    expect(detectArea('[[Investice/X]]', KEYWORDS, AREAS)).toBe('Invest');
    expect(detectArea('[[Osobní/X]]', KEYWORDS, AREAS)).toBe('Personal');
  });
});
