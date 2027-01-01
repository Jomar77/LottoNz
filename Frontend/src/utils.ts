import { LotteryResult, GenerationPreferences, GeneratedNumbers, PredictionSet, PredictionStrategy } from './types';

/**
 * Enhanced Randomness Utilities
 */

// Cryptographically stronger random value between 0 and 1
function cryptoRandom(): number {
  const array = new Uint32Array(1);
  window.crypto.getRandomValues(array);
  return array[0] / (0xffffffff + 1);
}

/**
 * Gaussian (normal) distribution using Box-Muller transform.
 * Replaces uniform Math.random() for "bell curve" behaviors.
 */
function gaussianRandom(mean = 0, stddev = 1): number {
  let u = 0;
  let v = 0;
  // Use cryptoRandom for better entropy
  while (u === 0) u = cryptoRandom();
  while (v === 0) v = cryptoRandom();
  const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  return z * stddev + mean;
}

/**
 * Core Statistics Calculations
 */

export function calculateSpread(numbers: number[]): number {
  return Math.max(...numbers) - Math.min(...numbers);
}

export function hasConsecutive(numbers: number[]): boolean {
  const sorted = [...numbers].sort((a, b) => a - b);
  for (let i = 0; i < sorted.length - 1; i++) {
    if (sorted[i + 1] - sorted[i] === 1) return true;
  }
  return false;
}

export function findHistoricalMatch(numbers: number[], historicalData: LotteryResult[]): LotteryResult | null {
  if (numbers.length !== 6 || new Set(numbers).size !== 6) {
    return null;
  }

  const selectedNumbers = new Set(numbers);

  return (
    historicalData.find(result => {
      if (result.numbers.length !== 6 || new Set(result.numbers).size !== 6) {
        return false;
      }

      return result.numbers.every(num => selectedNumbers.has(num));
    }) ?? null
  );
}

export function isUnique(numbers: number[], historicalData: LotteryResult[]): boolean {
  return findHistoricalMatch(numbers, historicalData) === null;
}

/**
 * Generator Functions
 */

export function generatePowerball(): number {
  // Powerball (1-14 since the 16 Sep 2026 draw) using Gaussian centered on the middle (7.5)
  // This makes middle numbers more likely unless skewed.
  const val = Math.round(gaussianRandom(7.5, 3));
  return Math.max(1, Math.min(14, val));
}

function calculateFrequencies(historicalData: LotteryResult[]): Map<number, number> {
  const frequencies = new Map<number, number>();
  for (let i = 1; i <= 40; i++) frequencies.set(i, 0);
  
  for (const result of historicalData) {
    for (const num of result.numbers) {
      frequencies.set(num, (frequencies.get(num) || 0) + 1);
    }
  }
  return frequencies;
}

/**
 * New Hybrid Random Selection:
 * Combines Frequency Weights + Gaussian Leaning
 */
function getGaussianWeightedChoice(weights: Map<number, number>, preferences: GenerationPreferences): number {
  let mean: number;
  let stddev = 8; // Spread of the bell curve

  // Define the "Hot Zone" based on preference
  switch (preferences.leaning) {
    case 'left': mean = 10; break;
    case 'middle': mean = 20; break;
    case 'right': mean = 30; break;
    default: mean = 20; stddev = 15; // Wide bell curve for mixed
  }

  // 1. Generate a "target" number using Gaussian distribution
  const target = gaussianRandom(mean, stddev);

  // 2. Adjust historical weights based on proximity to the target
  // Numbers closer to our Gaussian target get a significant boost.
  const candidates: { num: number; weight: number }[] = [];
  let totalWeight = 0;

  for (let i = 1; i <= 40; i++) {
    const baseFreq = weights.get(i) || 0;
    // Proximity factor: how close is this number to our random Gaussian target?
    const proximity = Math.exp(-Math.pow(i - target, 2) / (2 * Math.pow(4, 2)));
    
    // Combine historical frequency with the Gaussian proximity
    const combinedWeight = (baseFreq + 1) * (1 + proximity * 5);
    
    candidates.push({ num: i, weight: combinedWeight });
    totalWeight += combinedWeight;
  }

  // 3. Weighted Random Selection (standard)
  let random = cryptoRandom() * totalWeight;
  for (const candidate of candidates) {
    random -= candidate.weight;
    if (random <= 0) return candidate.num;
  }

  return Math.floor(cryptoRandom() * 40) + 1;
}

export function generateNumbers(
  historicalData: LotteryResult[],
  preferences: GenerationPreferences
): GeneratedNumbers {
  const frequencies = calculateFrequencies(historicalData);
  const maxAttempts = 2000;
  let last: number[] = [];

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const numbers: number[] = [];
    
    // Generate 6 unique numbers using our Hybrid Gaussian-Weighted logic
    while (numbers.length < 6) {
      const num = getGaussianWeightedChoice(frequencies, preferences);
      if (!numbers.includes(num)) {
        numbers.push(num);
      }
    }
    last = numbers;
    
    const spread = calculateSpread(numbers);
    const hasConsec = hasConsecutive(numbers);
    
    // Validation logic against preferences
    const spreadValid = 
      (preferences.spread === 'tight' && spread <= 18) ||
      (preferences.spread === 'wide' && spread >= 22) ||
      preferences.spread === 'mixed';
    
    const consecValid = 
      (preferences.consecutive === 'yes' && hasConsec) ||
      (preferences.consecutive === 'no' && !hasConsec);
    
    if (spreadValid && consecValid && isUnique(numbers, historicalData)) {
      return {
        numbers: numbers.sort((a, b) => a - b),
        powerball: generatePowerball()
      };
    }
  }
  
  // No attempt met every preference: return the last valid ticket rather than a fixed one.
  return {
    numbers: last.sort((a, b) => a - b),
    powerball: generatePowerball()
  };
}

// ---------------------------------------------------------------------------
// Strategy-based generation engine
// ---------------------------------------------------------------------------

function calculateRecentFrequencies(historicalData: LotteryResult[], count = 30): number[] {
  const recent = historicalData.slice(0, count);
  const freq = new Array(40).fill(0);
  for (const result of recent) {
    for (const num of result.numbers) {
      freq[num - 1]++;
    }
  }
  return freq;
}

// Local approximation of each backend strategy's shape — not a reimplementation
// of the live engine's actual CV/z-score/window math, just a plausible offline
// stand-in used when the live API is unreachable (see App.tsx fallback path).
function strategyBaseLambda(strategy: PredictionStrategy, freq: number[], recentFreq: number[]): number[] {
  const mx = Math.max(...freq);
  switch (strategy) {
    case 'burst_volatility': return freq.map(f => Math.pow(f, 1.6));
    case 'momentum_carry':   return recentFreq.map(r => Math.pow(r + 1, 1.8));
    case 'mean_reversion':   return freq.map(f => Math.pow(mx + 20 - f, 1.8));
    case 'balanced_hybrid':  return freq.map(f => f + 1);
    case 'lean_bias':        return freq.map(() => 1); // positional lean applied via preferences.leaning's `mean` shift below
    default:                 return freq.map(() => 1);
  }
}

function combinedStrategyBase(strategies: PredictionStrategy[], freq: number[], recentFreq: number[]): number[] {
  const ids: PredictionStrategy[] = strategies.length ? strategies : ['lean_bias'];
  const acc = new Array(40).fill(0);
  for (const id of ids) {
    const b = strategyBaseLambda(id, freq, recentFreq);
    const sum = b.reduce((s, v) => s + v, 0);
    for (let i = 0; i < 40; i++) acc[i] += b[i] / sum;
  }
  return acc;
}

// Exponential competitive race: 6 numbers with shortest wait times win.
function exponentialRacePick6(base: number[], mean: number): number[] {
  const lam = base.map((b, i) => b * (1 + Math.exp(-Math.pow((i + 1) - mean, 2) / 162) * 3));
  const tau = lam.map(l => {
    let u = 0;
    while (u === 0) u = cryptoRandom();
    return -Math.log(u) / l;
  });
  return tau
    .map((t, i) => [t, i + 1] as [number, number])
    .sort((a, b) => a[0] - b[0])
    .slice(0, 6)
    .map(x => x[1])
    .sort((a, b) => a - b);
}

export function generateWithStrategies(
  historicalData: LotteryResult[],
  strategies: PredictionStrategy[],
  preferences: GenerationPreferences
): GeneratedNumbers {
  const freqMap = calculateFrequencies(historicalData);
  const freq = Array.from({ length: 40 }, (_, i) => freqMap.get(i + 1) || 0);
  const recentFreq = calculateRecentFrequencies(historicalData);
  const base = combinedStrategyBase(strategies, freq, recentFreq);
  const mean = preferences.leaning === 'left' ? 11 : preferences.leaning === 'right' ? 30 : 20;

  let last: number[] = [1, 8, 15, 22, 29, 36];
  for (let attempt = 0; attempt < 500; attempt++) {
    const nums = exponentialRacePick6(base, mean);
    last = nums;
    const sp = nums[5] - nums[0];
    const hasC = nums.some((v, i) => i < 5 && nums[i + 1] - v === 1);
    const spreadOk = (preferences.spread === 'tight' && sp <= 18) || (preferences.spread === 'wide' && sp >= 22) || preferences.spread === 'mixed';
    const consecOk = preferences.consecutive === 'yes' ? hasC : !hasC;
    if (spreadOk && consecOk) return { numbers: nums, powerball: generatePowerball() };
  }
  return { numbers: last, powerball: generatePowerball() };
}

// ---------------------------------------------------------------------------
// C4 — Pure display helpers for the Pattern Explorer section
// (No DOM references — safe in node test environment)
// ---------------------------------------------------------------------------

const STRATEGY_LABELS: Record<PredictionStrategy, string> = {
  burst_volatility: 'Burst & Volatility',
  mean_reversion: 'Mean Reversion',
  momentum_carry: 'Momentum Carry-Over',
  balanced_hybrid: 'Balanced Mix',
  lean_bias: 'Left / Right Lean',
};

const FALLACY_LABELS: Record<PredictionStrategy, string> = {
  burst_volatility: 'Clustering Fallacy',
  mean_reversion: "Gambler's Fallacy",
  momentum_carry: 'Hot-Hand Fallacy',
  balanced_hybrid: 'Diversification Fallacy',
  lean_bias: 'Positional Bias Fallacy',
};

const FALLACY_EXPLANATIONS: Record<PredictionStrategy, string> = {
  burst_volatility:
    'Clusters in past data look meaningful but are expected noise in a uniform draw. Historically bursty numbers have no higher chance of appearing next.',
  mean_reversion:
    "Cold numbers are not 'due.' The draw has no memory — past frequency has no effect on the next result.",
  momentum_carry:
    'Streaks in past draws do not continue. Each draw is fully independent; a number appearing often recently is no more likely to appear again.',
  balanced_hybrid:
    'Spreading picks across hot, cold, and neutral zones does not change the expected probability — every combination has identical odds.',
  lean_bias:
    'Left or right lean in past draws has no carry-over effect. The next draw selects randomly from the full 1–40 range regardless of recent positional patterns.',
};

function toTitleCase(str: string): string {
  return str.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

export function formatStrategyLabel(strategy: string): string {
  return STRATEGY_LABELS[strategy as PredictionStrategy] ?? toTitleCase(strategy);
}

export function formatFallacyLabel(strategy: string): string {
  return FALLACY_LABELS[strategy as PredictionStrategy] ?? toTitleCase(strategy);
}

export function formatFallacyExplanation(strategy: string): string {
  return FALLACY_EXPLANATIONS[strategy as PredictionStrategy] ?? '';
}

export function validatePredictionSet(set: PredictionSet): boolean {
  const { main_numbers, powerball } = set;
  if (!Array.isArray(main_numbers) || main_numbers.length !== 6) return false;
  if (new Set(main_numbers).size !== 6) return false;
  if (main_numbers.some(n => n < 1 || n > 40)) return false;
  for (let i = 1; i < main_numbers.length; i++) {
    if (main_numbers[i] <= main_numbers[i - 1]) return false;
  }
  if (powerball < 1 || powerball > 14) return false;
  return true;
}

export function orderPredictionSets(sets: PredictionSet[]): PredictionSet[] {
  return sets.filter(validatePredictionSet).sort((a, b) => a.id - b.id);
}

// ---------------------------------------------------------------------------
// B2 — Data staleness indicator
// ---------------------------------------------------------------------------

export type DataFreshness = 'fresh' | 'stale';

// Draws are on Wednesdays and Saturdays, so older than 5 days means one is missing.
// Same limit as the API's /health (api/services/freshness.py).
const STALE_AFTER_DAYS = 5;
const MS_PER_DAY = 1000 * 60 * 60 * 24;

// `now` is injectable (defaults to the real current time) so callers get stable,
// reproducible results in tests — mirrors the `reference_date`/`generated_at`
// injection convention used in research/src/core/prediction_engine.py.
export function getDataFreshness(latestDateIso: string, now: Date = new Date()): DataFreshness {
  const latest = new Date(latestDateIso);
  if (Number.isNaN(latest.getTime())) return 'stale';
  const diffDays = Math.floor((now.getTime() - latest.getTime()) / MS_PER_DAY);
  return diffDays > STALE_AFTER_DAYS ? 'stale' : 'fresh';
}

/** An ISO draw date the way people here write it: 2 Dec 2026. */
export const nzDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * The fewest and most times one main number is normally drawn by luck alone: the middle 95%
 * of a binomial count, at 6 of 40 balls a draw. Too narrow for the top or bottom of a ranking.
 */
export function luckRange(draws: number): [number, number] {
  const p = 6 / 40;
  // ponytail: (1 - p) ** draws underflows past about 4,500 draws; at two a week that's decades away
  let chance = (1 - p) ** draws;
  let total = chance;
  let low = -1;
  for (let k = 0; ; k++) {
    if (low < 0 && total >= 0.025) low = k;
    if (total >= 0.975 || !(k < draws)) return [low, k];
    chance *= ((draws - k) / (k + 1)) * (p / (1 - p));
    total += chance;
  }
}
