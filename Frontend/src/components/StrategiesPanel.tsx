import type { LotteryResult } from '../types';
import type { Generator } from '../hooks/useGenerator';
import { STRATEGY_DEFS } from '../strategyDefs';
import { PrefRow } from './PrefRow';

export function StrategiesPanel({ gen, data }: { gen: Generator; data: LotteryResult[] }) {
  const {
    dateFrom, setDateFrom, dateFromMin, dateFromMax, drawsInWindow,
    selectedStrategies, toggleStrategy, preferences, setPreferences,
  } = gen;

  return (
    <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex flex-col gap-2.5">
      <p className="text-xs text-gray-500 leading-relaxed">
        Powered by the live 5-strategy prediction API. Check which strategies to include —
        each selected strategy returns its own ticket, with your constraints enforced server-side.
      </p>
      {/* Data window */}
      <div className="pb-3 border-b border-gray-200 flex flex-col gap-2">
        <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">Data Window</span>
        <div className="flex items-center gap-3.5">
          <label
            htmlFor="date-from"
            className="w-28 flex-shrink-0 text-sm font-medium text-gray-700"
          >
            History from
          </label>
          <input
            id="date-from"
            type="date"
            value={dateFrom}
            onChange={e => setDateFrom(e.target.value)}
            min={dateFromMin}
            max={dateFromMax}
            aria-describedby="date-from-counter"
            className="flex-1 min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 focus:border-highlight-blue focus:outline-none focus:ring-2 focus:ring-highlight-blue/20"
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <p id="date-from-counter" className="text-xs text-gray-500">
            Using {drawsInWindow} of {data.length} draws
          </p>
          <button
            onClick={() => setDateFrom('')}
            disabled={!dateFrom}
            className="text-xs font-semibold text-highlight-blue hover:underline disabled:opacity-40 disabled:no-underline flex-shrink-0"
          >
            All history
          </button>
        </div>
      </div>

      <p className="text-xs font-semibold text-highlight-blue">
        {selectedStrategies.length} {selectedStrategies.length === 1 ? 'strategy' : 'strategies'} selected → {selectedStrategies.length} {selectedStrategies.length === 1 ? 'ticket' : 'tickets'}
      </p>
      {STRATEGY_DEFS.map(({ id, name, desc, color, Icon }) => {
        const selected = selectedStrategies.includes(id);
        return (
          <button
            key={id}
            onClick={() => toggleStrategy(id)}
            aria-pressed={selected}
            className="flex items-center gap-3.5 w-full text-left px-3.5 py-3 rounded-xl cursor-pointer transition-all"
            style={{
              background: selected ? `${color}14` : '#fff',
              border: `2px solid ${selected ? color : '#e5e7eb'}`,
            }}
          >
            <span
              className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
              style={{ background: `${color}1f` }}
            >
              <Icon size={20} color={color} />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-semibold text-gray-800">{name}</span>
              <span className="block text-xs text-gray-600 mt-0.5 leading-snug">{desc}</span>
            </span>
            <span
              aria-hidden="true"
              className="w-5 h-5 rounded-md flex items-center justify-center text-xs font-bold flex-shrink-0 transition-all"
              style={{
                background: selected ? color : '#fff',
                border: `2px solid ${selected ? color : '#d1d5db'}`,
                color: selected ? '#fff' : 'transparent',
              }}
            >
              ✓
            </span>
          </button>
        );
      })}

      {/* Refine Weighting */}
      <div className="mt-1.5 pt-3.5 border-t border-gray-200 flex flex-col gap-2.5">
        <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">Refine Weighting</span>
        <PrefRow
          label="Leaning"
          options={['left', 'middle', 'right'] as const}
          value={preferences.leaning}
          onSelect={opt => setPreferences({ ...preferences, leaning: opt })}
          color="blue"
          small
        />
        <PrefRow
          label="Spread"
          options={['tight', 'wide', 'mixed'] as const}
          value={preferences.spread}
          onSelect={opt => setPreferences({ ...preferences, spread: opt })}
          color="base"
          small
        />
        <PrefRow
          label="Consecutive"
          options={['yes', 'no'] as const}
          value={preferences.consecutive}
          onSelect={opt => setPreferences({ ...preferences, consecutive: opt })}
          color="base"
          small
        />
      </div>
    </div>
  );
}
