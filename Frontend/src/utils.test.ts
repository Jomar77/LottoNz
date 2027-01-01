import { describe, it, expect, vi } from 'vitest';
import {
  validatePredictionSet,
  formatStrategyLabel,
  formatFallacyLabel,
  formatFallacyExplanation,
  orderPredictionSets,
  getDataFreshness,
  generateNumbers,
  luckRange,
} from './utils';
import type { PredictionSet } from './types';

// --- C1 bootstrap ---------------------------------------------------------
describe('vitest bootstrap', () => {
  it('runs', () => {
    expect(1 + 1).toBe(2);
  });
});

// --- C4: validatePredictionSet -------------------------------------------
const validSet: PredictionSet = {
  id: 1,
  strategy: 'burst_volatility',
  main_numbers: [2, 5, 7, 11, 28, 35],
  powerball: 3,
  rationale: 'Test rationale.',
};

describe('validatePredictionSet', () => {
  it('accepts a valid set', () => {
    expect(validatePredictionSet(validSet)).toBe(true);
  });

  it('rejects fewer than 6 main numbers', () => {
    expect(validatePredictionSet({ ...validSet, main_numbers: [2, 5, 7, 11, 28] })).toBe(false);
  });

  it('rejects out-of-range main numbers', () => {
    expect(validatePredictionSet({ ...validSet, main_numbers: [0, 5, 7, 11, 28, 35] })).toBe(false);
    expect(validatePredictionSet({ ...validSet, main_numbers: [2, 5, 7, 11, 28, 41] })).toBe(false);
  });

  it('rejects duplicate main numbers', () => {
    expect(validatePredictionSet({ ...validSet, main_numbers: [2, 2, 7, 11, 28, 35] })).toBe(false);
  });

  it('rejects unsorted main numbers', () => {
    expect(validatePredictionSet({ ...validSet, main_numbers: [35, 5, 7, 11, 28, 2] })).toBe(false);
  });

  it('rejects powerball out of 1-14', () => {
    expect(validatePredictionSet({ ...validSet, powerball: 0 })).toBe(false);
    expect(validatePredictionSet({ ...validSet, powerball: 15 })).toBe(false);
    expect(validatePredictionSet({ ...validSet, powerball: 14 })).toBe(true);
  });
});

// --- C4: formatStrategyLabel ---------------------------------------------
describe('formatStrategyLabel', () => {
  it('maps all five known strategies', () => {
    expect(formatStrategyLabel('burst_volatility')).toBe('Burst & Volatility');
    expect(formatStrategyLabel('mean_reversion')).toBe('Mean Reversion');
    expect(formatStrategyLabel('momentum_carry')).toBe('Momentum Carry-Over');
    expect(formatStrategyLabel('balanced_hybrid')).toBe('Balanced Mix');
    expect(formatStrategyLabel('lean_bias')).toBe('Left / Right Lean');
  });

  it('title-cases unknown strategies as fallback', () => {
    expect(formatStrategyLabel('some_new_strategy')).toBe('Some New Strategy');
  });
});

// --- C4: formatFallacyLabel + formatFallacyExplanation (educational framing)
describe('formatFallacyLabel', () => {
  it('maps strategies to their named fallacy', () => {
    expect(formatFallacyLabel('mean_reversion')).toBe("Gambler's Fallacy");
    expect(formatFallacyLabel('momentum_carry')).toBe('Hot-Hand Fallacy');
    expect(formatFallacyLabel('burst_volatility')).toBe('Clustering Fallacy');
    expect(formatFallacyLabel('balanced_hybrid')).toBe('Diversification Fallacy');
    expect(formatFallacyLabel('lean_bias')).toBe('Positional Bias Fallacy');
  });

  it('returns the strategy label for unknown strategies', () => {
    expect(formatFallacyLabel('unknown')).toBe('Unknown');
  });
});

describe('formatFallacyExplanation', () => {
  it('returns a non-empty explanation for each strategy', () => {
    const strategies = ['burst_volatility', 'mean_reversion', 'momentum_carry', 'balanced_hybrid', 'lean_bias'] as const;
    for (const s of strategies) {
      const ex = formatFallacyExplanation(s);
      expect(ex.length).toBeGreaterThan(10);
      // Must not contain hype words
      expect(ex.toLowerCase()).not.toMatch(/\b(guaranteed|best|win|due to hit|will)\b/);
    }
  });
});

// --- C4: orderPredictionSets ---------------------------------------------
describe('orderPredictionSets', () => {
  it('orders by id ascending', () => {
    const sets: PredictionSet[] = [
      { ...validSet, id: 3, strategy: 'momentum_carry' },
      { ...validSet, id: 1, strategy: 'burst_volatility' },
      { ...validSet, id: 2, strategy: 'mean_reversion' },
    ];
    const result = orderPredictionSets(sets);
    expect(result.map(s => s.id)).toEqual([1, 2, 3]);
  });

  it('drops malformed sets', () => {
    const bad = { ...validSet, main_numbers: [1, 2, 3] }; // only 3 numbers
    const result = orderPredictionSets([validSet, bad]);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe(1);
  });

  it('returns empty array when all sets are malformed', () => {
    const bad = { ...validSet, powerball: 99 };
    expect(orderPredictionSets([bad])).toEqual([]);
  });
});

// --- B2: getDataFreshness (injectable time) -------------------------------
describe('getDataFreshness', () => {
  it('is fresh when the latest date is within the threshold', () => {
    const now = new Date('2026-07-04T00:00:00Z');
    expect(getDataFreshness('2026-06-25', now)).toBe('fresh'); // 9 days old
  });

  it('is fresh right at 39 days old', () => {
    const now = new Date('2026-07-04T00:00:00Z');
    expect(getDataFreshness('2026-05-26', now)).toBe('fresh'); // 39 days old
  });

  it('is fresh at exactly 40 days old (boundary is > 40, not >=)', () => {
    const now = new Date('2026-07-04T00:00:00Z');
    expect(getDataFreshness('2026-05-25', now)).toBe('fresh'); // exactly 40 days old
  });

  it('is stale once past the 40-day threshold', () => {
    const now = new Date('2026-07-04T00:00:00Z');
    expect(getDataFreshness('2026-05-09', now)).toBe('stale'); // 56 days old
  });

  it('is stale at 41 days old', () => {
    const now = new Date('2026-07-04T00:00:00Z');
    expect(getDataFreshness('2026-05-24', now)).toBe('stale'); // 41 days old
  });

  it('treats a future/clock-skewed date as fresh, not a crash', () => {
    const now = new Date('2026-07-04T00:00:00Z');
    expect(getDataFreshness('2026-08-01', now)).toBe('fresh');
  });

  it('treats an unparseable date as stale (surfaces the problem rather than hiding it)', () => {
    const now = new Date('2026-07-04T00:00:00Z');
    expect(getDataFreshness('not-a-date', now)).toBe('stale');
  });

  it('defaults `now` to the current time when omitted', () => {
    const veryOld = '2000-01-01';
    expect(getDataFreshness(veryOld)).toBe('stale');
  });
});

describe('generateNumbers fallback', () => {
  it('still returns a valid ticket when no attempt meets the preferences', () => {
    vi.stubGlobal('window', { crypto: globalThis.crypto }); // tests run in node
    // An unknown spread can never be met, so every attempt fails and the fallback is used.
    const prefs = { spread: 'never' as never, leaning: 'middle', consecutive: 'no' } as const;
    const { numbers, powerball } = generateNumbers([], prefs);
    expect(numbers).toHaveLength(6);
    expect(new Set(numbers).size).toBe(6);
    expect(numbers.every((n) => Number.isInteger(n) && n >= 1 && n <= 40)).toBe(true);
    expect(powerball >= 1 && powerball <= 14).toBe(true);
    vi.unstubAllGlobals();
  });
});

describe('luckRange', () => {
  // Checked against scipy.stats.binom.ppf([0.025, 0.975], draws, 6 / 40)
  it.each([[0, 0, 0], [1, 0, 1], [3, 0, 2], [20, 0, 6], [287, 32, 55], [1915, 257, 318]])(
    'spans the middle 95% of fair counts over %i draws', (draws, low, high) => {
      expect(luckRange(draws)).toEqual([low, high]);
    });

  it('returns instead of looping forever when the count is missing', () => {
    expect(() => luckRange(NaN)).not.toThrow();
  });
});
