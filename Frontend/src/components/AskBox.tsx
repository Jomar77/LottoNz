import { useRef, useState, FormEvent } from 'react';
import { Loader2, HelpCircle } from 'lucide-react';
import { askQuestion, AskResult } from '../dataService';

const MAX_LEN = 200;
const TIMEOUT_MS = 60_000;
const HIDE_AFTER_UNAVAILABLE = 3;

interface AskBoxProps {
  ask?: (q: string, signal?: AbortSignal) => Promise<AskResult>;
}

/** "Ask the draws": questions about past draws, answered from the data. */
export function AskBox({ ask = askQuestion }: AskBoxProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const unavailableInARow = useRef(0);
  const [hidden, setHidden] = useState(false);

  if (hidden) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (q.length < 3 || loading) return;
    setLoading(true);
    setAnswer(null);
    setError(null);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const result = await ask(q, controller.signal);
    clearTimeout(timer);
    setLoading(false);
    if (result.ok) {
      unavailableInARow.current = 0;
      setAnswer(result.answer);
      return;
    }
    if (result.kind === 'unavailable') {
      unavailableInARow.current += 1;
      if (unavailableInARow.current >= HIDE_AFTER_UNAVAILABLE) {
        setHidden(true);
        return;
      }
    }
    setError(result.message);
  };

  return (
    <section aria-label="Ask the draws" className="mt-8 max-w-3xl mx-auto bg-white/10 rounded-xl p-4 text-white">
      <h2 className="text-lg font-semibold flex items-center gap-2 mb-2">
        <HelpCircle className="w-5 h-5" />
        Ask the draws
      </h2>
      <form onSubmit={submit} className="flex gap-2">
        <input
          aria-label="Your question about past draws"
          value={question}
          maxLength={MAX_LEN}
          onChange={e => setQuestion(e.target.value)}
          placeholder="e.g. How often has 7 come up since 2020?"
          className="flex-1 rounded-lg px-3 py-2 text-gray-900 text-sm"
        />
        <button
          type="submit"
          disabled={loading || question.trim().length < 3}
          className="px-4 py-2 rounded-lg bg-white/90 text-gray-900 text-sm font-semibold disabled:opacity-50"
        >
          Ask
        </button>
      </form>
      {loading && (
        <p role="status" className="mt-3 text-sm flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Looking it up…
        </p>
      )}
      {answer && <p className="mt-3 text-sm">{answer}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-amber-300">{error}</p>}
      <p className="mt-2 text-xs text-white/50">
        Answers come from past draws only. Every draw is random, so nothing here predicts the next one.
      </p>
    </section>
  );
}
