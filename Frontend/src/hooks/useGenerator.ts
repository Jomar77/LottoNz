import { useState } from 'react';
import { fetchStrategiesWeighted } from '../dataService';
import { generateNumbers, generateWithStrategies } from '../utils';
import type { LotteryResult, GenerationPreferences, GeneratedNumbers, PredictionStrategy, EngineType } from '../types';
import { STRATEGY_COPY, STRATEGY_DEFS } from '../strategyDefs';

// Mirrors MIN_DRAWS_FOR_DATE_FILTER in api/config.py. The min/max bounds derived
// from it are a best-effort client hint only — the backend's 422 is the real
// guard, since the API dataset and the static results.json deploy independently
// and can briefly disagree.
const MIN_DRAWS_FOR_DATE_FILTER = 100;

// Engine, preferences, strategy selection and the generated tickets.
export function useGenerator(data: LotteryResult[], bulkCount: number) {
  const [generatedList, setGeneratedList] = useState<GeneratedNumbers[]>([]);
  const [engine, setEngine] = useState<EngineType>('gaussian');
  const [selectedStrategies, setSelectedStrategies] = useState<PredictionStrategy[]>(['burst_volatility']);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [liveMeta, setLiveMeta] = useState<Array<{ strategy: string; constraintSatisfied: boolean } | null>>([]);
  const [dateFrom, setDateFrom] = useState<string>('');
  const [generatedKey, setGeneratedKey] = useState<string | null>(null);
  const [preferences, setPreferences] = useState<GenerationPreferences>({
    spread: 'wide',
    leaning: 'middle',
    consecutive: 'yes',
  });

  const toggleStrategy = (id: PredictionStrategy) => {
    setSelectedStrategies(prev =>
      prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]
    );
  };

  // Snapshot of every input that shapes the generated tickets; when it drifts
  // from the snapshot taken at generation time, the displayed tickets are stale.
  const requestKey = JSON.stringify({ engine, dateFrom, preferences, selectedStrategies });

  const handleGenerate = async () => {
    if (data.length === 0) return;
    if (engine === 'strategy' && selectedStrategies.length === 0) return;

    if (engine === 'strategy') {
      setLiveLoading(true);
      setLiveError(null);
      setOffline(false);
      let doc;
      try {
        doc = await fetchStrategiesWeighted({
          lean: preferences.leaning,
          spread: preferences.spread,
          consecutive: preferences.consecutive === 'yes',
          strategies: selectedStrategies,
          ...(dateFrom ? { dateFrom } : {}),
        });
      } catch (err) {
        setLiveLoading(false);
        setLiveError(err instanceof Error ? err.message : String(err));
        return;
      }
      setLiveLoading(false);
      if (!doc) {
        // Offline fallback (dataService already logged why): one local ticket
        // per strategy, over the same date window.
        const history = dateFrom ? data.filter(d => d.date >= dateFrom) : data;
        setGeneratedList(selectedStrategies.map(s => generateWithStrategies(history, [s], preferences)));
        setLiveMeta([]);
        setOffline(true);
        setGeneratedKey(requestKey);
        return;
      }
      setGeneratedList(doc.sets.map(s => ({ numbers: s.main_numbers, powerball: s.powerball })));
      setLiveMeta(doc.sets.map(s => ({ strategy: STRATEGY_COPY[s.strategy]?.name ?? s.strategy, constraintSatisfied: s.constraint_satisfied })));
      setGeneratedKey(requestKey);
      return;
    }

    setLiveError(null);
    setOffline(false);
    const tickets: GeneratedNumbers[] = [];
    for (let i = 0; i < bulkCount; i++) {
      tickets.push(generateNumbers(data, preferences));
    }
    setGeneratedList(tickets);
    setLiveMeta([]);
    setGeneratedKey(requestKey);
  };

  // Draws are sorted newest-first, so the 100th most recent draw's date is the
  // latest cutoff that still leaves MIN_DRAWS_FOR_DATE_FILTER draws. ISO dates
  // compare correctly as strings.
  const dateFromMin = data.length > 0 ? data[data.length - 1].date : undefined;
  const dateFromMax = data.length >= MIN_DRAWS_FOR_DATE_FILTER
    ? data[MIN_DRAWS_FOR_DATE_FILTER - 1].date
    : undefined;
  const drawsInWindow = dateFrom ? data.filter(d => d.date >= dateFrom).length : data.length;

  const activeDef = engine === 'strategy'
    ? STRATEGY_DEFS.find(d => selectedStrategies.includes(d.id)) ?? null
    : null;

  return {
    engine, setEngine, preferences, setPreferences, selectedStrategies, toggleStrategy,
    dateFrom, setDateFrom, dateFromMin, dateFromMax, drawsInWindow,
    generatedList, generatedKey, requestKey, liveLoading, liveError, offline, liveMeta,
    activeDef, handleGenerate,
  };
}

export type Generator = ReturnType<typeof useGenerator>;
