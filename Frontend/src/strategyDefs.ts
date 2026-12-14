import { Flame, Zap, RotateCcw, Atom, MoveHorizontal } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { PredictionStrategy } from './types';

export interface StrategyDef {
  id: PredictionStrategy;
  name: string;
  desc: string;
  color: string;
  Icon: LucideIcon;
}

// Record (not a plain array) so the union stays exhaustive by construction —
// adding/removing a PredictionStrategy forces a compile error here.
export const STRATEGY_COPY: Record<PredictionStrategy, Omit<StrategyDef, 'id'>> = {
  burst_volatility: {
    name: 'Hot Bursts',
    desc: 'Numbers with big swings in appearance rate — quiet for stretches, then a burst of frequent hits.',
    color: '#fe8302',
    Icon: Flame,
  },
  mean_reversion: {
    name: 'Sleeping Giants',
    desc: 'The coldest numbers — furthest below their long-run average appearance rate.',
    color: '#329c52',
    Icon: RotateCcw,
  },
  momentum_carry: {
    name: 'Recent Momentum',
    desc: 'The most frequent numbers over the last 30 draws.',
    color: '#0190d6',
    Icon: Zap,
  },
  balanced_hybrid: {
    name: 'Balanced Mix',
    desc: 'A seeded blend of hot, cold, and neutral numbers in one ticket.',
    color: '#9785b8',
    Icon: Atom,
  },
  lean_bias: {
    name: 'Side Lean',
    desc: 'Favors whichever half of the range (1-20 or 21-40) has dominated the past year.',
    color: '#6b7280',
    Icon: MoveHorizontal,
  },
};

// Canonical engine order (matches the live API's fixed strategy order).
export const STRATEGY_ORDER: PredictionStrategy[] = [
  'burst_volatility', 'mean_reversion', 'momentum_carry', 'balanced_hybrid', 'lean_bias',
];

export const STRATEGY_DEFS: StrategyDef[] = STRATEGY_ORDER.map(id => ({ id, ...STRATEGY_COPY[id] }));
