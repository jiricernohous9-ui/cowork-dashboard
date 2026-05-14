import { describe, it, expect } from 'vitest';
import { calcUrgency, daysUntil } from '../../src/main/services/urgency.js';

const TODAY = '2026-05-14';

describe('daysUntil', () => {
  it('returns 0 for today', () => {
    expect(daysUntil('2026-05-14', TODAY)).toBe(0);
  });
  it('returns 1 for tomorrow', () => {
    expect(daysUntil('2026-05-15', TODAY)).toBe(1);
  });
  it('returns negative for past', () => {
    expect(daysUntil('2026-05-13', TODAY)).toBe(-1);
  });
  it('handles 30 days ahead', () => {
    expect(daysUntil('2026-06-13', TODAY)).toBe(30);
  });
});

describe('calcUrgency', () => {
  const thresholds = { red: 1, yellow: 7, green: 30 };

  it('returns "red" for today and tomorrow', () => {
    expect(calcUrgency('2026-05-14', TODAY, thresholds)).toBe('red');
    expect(calcUrgency('2026-05-15', TODAY, thresholds)).toBe('red');
  });
  it('returns "yellow" for 2-7 days', () => {
    expect(calcUrgency('2026-05-16', TODAY, thresholds)).toBe('yellow');
    expect(calcUrgency('2026-05-21', TODAY, thresholds)).toBe('yellow');
  });
  it('returns "green" for 8-30 days', () => {
    expect(calcUrgency('2026-05-22', TODAY, thresholds)).toBe('green');
    expect(calcUrgency('2026-06-13', TODAY, thresholds)).toBe('green');
  });
  it('returns "none" beyond 30 days', () => {
    expect(calcUrgency('2026-06-14', TODAY, thresholds)).toBe('none');
  });
  it('returns "overdue" for past dates', () => {
    expect(calcUrgency('2026-05-10', TODAY, thresholds)).toBe('overdue');
  });
  it('returns "none" for null deadline', () => {
    expect(calcUrgency(null, TODAY, thresholds)).toBe('none');
  });
});
