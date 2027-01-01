import { useEffect, useRef, useState, FormEvent } from 'react';
import { Loader2, HelpCircle } from 'lucide-react';
import { askQuestion, AskData, AskResult } from '../dataService';
import { AskAnswerData } from './AskAnswerData';

const MAX_LEN = 200;
const TIMEOUT_MS = 60_000;
const HIDE_AFTER_UNAVAILABLE = 3;

// One per tool the model was trained on; the first three are warmed in the API cache.
export const EXAMPLES = [
  'What was the latest draw?',
  'How often has 7 come up since 2024?',
  'What are the 5 least drawn numbers?',
  'Was 3 11 19 25 33 40 ever drawn?',
];

interface AskBoxProps {
  ask?: (q: string, signal?: AbortSignal) => Promise<AskResult>;
}

/** "Ask the draws": questions about past draws, answered from the data. */
export function AskBox({ ask = askQuestion }: AskBoxProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [turns, setTurns] = useState<{ id: number; q: string; answer: string; data: AskData | null }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const unavailableInARow = useRef(0);
  const [hidden, setHidden] = useState(false);

  const newest = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // Older answers can push it off screen. Don't move the page under someone typing their next question.
    if (turns.length && !question) newest.current?.scrollIntoView?.({ block: 'nearest' });
  }, [turns]); // eslint-disable-line react-hooks/exhaustive-deps

  if (hidden) return null;

  const run = async (raw: string) => {
    const q = raw.trim();
    if (q.length < 3 || loading) return;
    setLoading(true);
    setError(null);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const result = await ask(q, controller.signal);
    clearTimeout(timer);
    setLoading(false);
    if (result.ok) {
      unavailableInARow.current = 0;
      // ponytail: each question goes to the model on its own (trained single-turn); this is a transcript, not memory
      setTurns(t => [...t, { id: (t[t.length - 1]?.id ?? 0) + 1, q, answer: result.answer, data: result.data }].slice(-10));
      setQuestion(cur => (cur.trim() === q ? '' : cur));   // keep a next question typed while waiting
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

  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(question);
  };

  const tryExample = (q: string) => {
    setQuestion(q);
    run(q);
  };

  return (
    <section aria-label="Ask the draws" className="mb-8 max-w-3xl mx-auto bg-white rounded-2xl shadow-2xl p-6 text-gray-900">
      <h2 className="text-xl font-semibold flex items-center gap-2 mb-1">
        <HelpCircle className="w-6 h-6 text-highlight-blue" />
        Ask the draws
      </h2>
      <p className="text-sm text-gray-600 mb-4">Ask in plain words how often a number comes up, what was drawn lately, or whether six numbers ever came up.</p>
      <form onSubmit={submit} className="flex gap-2">
        <input
          aria-label="Your question about past draws"
          value={question}
          maxLength={MAX_LEN}
          onChange={e => setQuestion(e.target.value)}
          placeholder="Ask about past draws"
          className="flex-1 min-w-0 rounded-lg border border-gray-300 px-4 py-3 text-[1rem]/6"
        />
        <button
          type="submit"
          disabled={loading || question.trim().length < 3}
          className="px-5 py-3 rounded-lg bg-base text-white font-semibold disabled:opacity-50"
        >
          Ask
        </button>
      </form>
      <div className="mt-3 flex flex-wrap gap-2">
        {EXAMPLES.map(q => (
          <button
            key={q}
            type="button"
            onClick={() => tryExample(q)}
            disabled={loading}
            className="px-3 py-1.5 rounded-full bg-gray-100 text-sm text-gray-700 hover:bg-gray-200 disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>
      {loading && (
        <p role="status" className="mt-4 text-sm text-gray-700 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Looking it up… this takes about 10 seconds.
        </p>
      )}
      {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
      <div aria-live="polite">
      {turns.length > 0 && (
        <ol aria-label="Questions and answers" className="mt-4 flex flex-col gap-4">
          {turns.map((t, i) => (
            <li key={t.id} ref={i === turns.length - 1 ? newest : undefined} className="flex flex-col gap-2">
              <p className="self-end max-w-[85%] rounded-2xl rounded-br-sm bg-base text-white px-4 py-2 text-sm">{t.q}</p>
              <div className="self-start max-w-full sm:max-w-[85%]">
                <p className="rounded-2xl rounded-bl-sm bg-gray-100 px-4 py-2 text-[1rem]/6">{t.answer}</p>
                {t.data && <AskAnswerData data={t.data} />}
              </div>
            </li>
          ))}
        </ol>
      )}
      </div>
      <p className="mt-4 text-xs text-gray-500">
        Answers come from past draws of the main numbers 1 to 40 (not the Powerball yet), with a daily limit on new questions.
        Every draw is random, so nothing here predicts the next one.
      </p>
    </section>
  );
}
