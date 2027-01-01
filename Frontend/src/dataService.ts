import { LotteryResult, PredictionsDocument, PredictionsWeightedDocument, PredictionStrategy } from './types';

const DATA_URL = '/results.json';
const PREDICTIONS_URL = '/predictions.json';
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000';

export async function fetchLotteryData(): Promise<LotteryResult[]> {
  try {
    const response = await fetch(DATA_URL);
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const data = await response.json();
    return data;
  } catch (error) {
    console.error('Error fetching lottery data:', error);
    throw error;
  }
}

export async function fetchPredictions(): Promise<PredictionsDocument | null> {
  try {
    const response = await fetch(PREDICTIONS_URL);
    if (!response.ok) {
      console.warn(`fetchPredictions: ${response.status} — predictions unavailable`);
      return null;
    }
    return await response.json() as PredictionsDocument;
  } catch (error) {
    console.error('fetchPredictions: failed to parse predictions.json', error);
    return null;
  }
}

export class ApiValidationError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = 'ApiValidationError';
  }
}

export interface StrategiesWeightedParams {
  lean: 'left' | 'right' | 'middle';
  spread: 'tight' | 'wide' | 'mixed';
  consecutive: boolean;
  count?: number;
  strategies?: PredictionStrategy[];
  dateFrom?: string;
  seed?: number;
}

export async function fetchStrategiesWeighted(
  params: StrategiesWeightedParams
): Promise<PredictionsWeightedDocument | null> {
  const query = new URLSearchParams({
    lean: params.lean,
    spread: params.spread,
    consecutive: String(params.consecutive),
  });
  // Mirrors the backend's mutual exclusivity: never send both in one request.
  if (params.strategies && params.strategies.length > 0) {
    query.set('strategies', params.strategies.join(','));
  } else if (params.count !== undefined) {
    query.set('count', String(params.count));
  }
  if (params.dateFrom) query.set('date_from', params.dateFrom);
  if (params.seed !== undefined) query.set('seed', String(params.seed));

  try {
    const response = await fetch(`${API_BASE_URL}/predict/strategies/weighted?${query}`);
    if (!response.ok) {
      // FastAPI validation errors (e.g. date_from leaving <100 draws) carry a
      // human-readable string `detail` — surface it instead of reporting an outage.
      const detail = await response.json().then(body => body?.detail).catch(() => undefined);
      if (typeof detail === 'string') {
        throw new ApiValidationError(detail);
      }
      console.warn(`fetchStrategiesWeighted: ${response.status} — live API unavailable`);
      return null;
    }
    return await response.json() as PredictionsWeightedDocument;
  } catch (error) {
    if (error instanceof ApiValidationError) throw error;
    console.error('fetchStrategiesWeighted: request failed — is `uvicorn api.main:app --reload` running?', error);
    return null;
  }
}

/** The tool result behind an answer, as /ask returns it in `data`. */
export type AskData =
  | { tool: 'latest_draws'; result: { draws: { date: string; numbers: number[]; powerball: number }[] } }
  | { tool: 'number_stats'; result: { number: number; draws_in_window: number; times_drawn: number; expected_if_random: number;
      last_drawn: string | null; draws_since_last: number | null; window: [string, string] } }
  | { tool: 'top_numbers'; result: { order: 'most' | 'least'; draws_in_window: number; numbers: { number: number; times_drawn: number }[] } }
  | { tool: 'combo_lookup'; result: { numbers: number[]; ever_drawn: boolean; dates: string[] } };

const ASK_LISTS: Record<AskData['tool'], string | null> = {
  latest_draws: 'draws', number_stats: null, top_numbers: 'numbers', combo_lookup: 'numbers',
};

/** Keep `data` only if it's a tool the page knows, with the list it draws from. */
function askData(raw: unknown): AskData | null {
  const d = raw as { tool?: unknown; result?: Record<string, unknown> } | null;
  if (!d || typeof d.tool !== 'string' || !Object.prototype.hasOwnProperty.call(ASK_LISTS, d.tool) || typeof d.result !== 'object' || !d.result) return null;
  const list = ASK_LISTS[d.tool as AskData['tool']];
  return list === null || Array.isArray(d.result[list]) ? (d as AskData) : null;
}

export type AskResult =
  | { ok: true; answer: string; cached: boolean; data: AskData | null }
  | { ok: false; kind: 'busy' | 'limit' | 'unavailable' | 'network'; message: string };

const ASK_FALLBACK_MESSAGES: Record<'busy' | 'limit' | 'unavailable' | 'network', string> = {
  busy: 'Busy right now. Try again in a minute.',
  limit: "You've reached today's question limit. Cached questions still work.",
  unavailable: 'The assistant is unavailable right now.',
  network: "Couldn't reach the assistant. Check your connection and try again.",
};

/** Ask the /ask endpoint a question about past draws. Never throws. */
export async function askQuestion(question: string, signal?: AbortSignal): Promise<AskResult> {
  try {
    const response = await fetch(`${API_BASE_URL}/ask?${new URLSearchParams({ q: question })}`, { signal });
    const body = await response.json().catch(() => undefined);
    if (response.ok && typeof body?.answer === 'string') {
      return { ok: true, answer: body.answer, cached: Boolean(body.cached), data: askData(body.data) };
    }
    const kind = response.status === 429 ? 'limit' : response.status === 503 ? 'busy' : 'unavailable';
    const detail = typeof body?.detail === 'string' ? body.detail : ASK_FALLBACK_MESSAGES[kind];
    // A 503 that isn't "busy" means switched off or the model is down.
    const resolved = kind === 'busy' && !/busy/i.test(detail) ? 'unavailable' : kind;
    return { ok: false, kind: resolved, message: detail };
  } catch {
    return { ok: false, kind: 'network', message: ASK_FALLBACK_MESSAGES.network };
  }
}
