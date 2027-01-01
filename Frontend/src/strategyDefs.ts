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
    name: 'Streaky',
    desc: 'Numbers that come up often in some stretches and rarely in others.',
    color: '#fe8302',
    Icon: Flame,
  },
  mean_reversion: {
    name: 'Least drawn',
    desc: 'Starts from the numbers drawn the fewest times.',
    color: '#329c52',
    Icon: RotateCcw,
  },
  momentum_carry: {
    name: 'Most drawn lately',
    desc: 'Starts from the numbers drawn most often in the last 30 draws.',
    color: '#0190d6',
    Icon: Zap,
  },
  balanced_hybrid: {
    name: 'Even mix',
    desc: 'Some often drawn, some rarely drawn and some in between.',
    color: '#9785b8',
    Icon: Atom,
  },
  lean_bias: {
    name: 'Low or high half',
    desc: 'Numbers from whichever half (1-20 or 21-40) was drawn more in the last 30 draws.',
    color: '#6b7280',
    Icon: MoveHorizontal,
  },
};

// Canonical engine order (matches the live API's fixed strategy order).
export const STRATEGY_ORDER: PredictionStrategy[] = [
  'burst_volatility', 'mean_reversion', 'momentum_carry', 'balanced_hybrid', 'lean_bias',
];

export const STRATEGY_DEFS: StrategyDef[] = STRATEGY_ORDER.map(id => ({ id, ...STRATEGY_COPY[id] }));
