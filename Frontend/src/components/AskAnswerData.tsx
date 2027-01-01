import type { ReactNode } from 'react';
import type { AskData } from '../dataService';
import { luckRange, nzDate } from '../utils';

const Ball = ({ n, powerball = false }: { n: number; powerball?: boolean }) => (
  <span
    className={`w-8 h-8 sm:w-10 sm:h-10 shrink-0 rounded-full flex items-center justify-center text-sm sm:text-[1rem]/6 font-bold tabular-nums shadow-xs ${
      powerball ? 'bg-accent text-gray-900 border-2 border-white' : 'bg-base text-white'}`}
  >
    {powerball && <span className="sr-only">Powerball </span>}
    {n}
  </span>
);

const Big = ({ children }: { children: ReactNode }) => (
  <strong className="text-3xl font-bold tabular-nums text-gray-900">{children}</strong>
);

/** How often each main number comes up by chance: 6 of 40 balls a draw, to one decimal like number_stats. */
const byChance = (draws: number) => Math.round(draws * 60 / 40) / 10;

/** Whether one number's count is what luck normally gives. Landing outside still happens by luck. */
function luckNote(times: number, draws: number): string {
  const [low, high] = luckRange(draws);
  if (times >= low && times <= high) return `Within the normal range for luck, ${low} to ${high}`;
  return `${times < low ? 'Below' : 'Above'} the usual ${low} to ${high}, which still happens by luck now and then`;
}

/** The looked-up numbers to lead with, and the small print for under the sentence. Null when there's nothing to draw. */
function numbersBehind(data: AskData): { lead: ReactNode; detail?: ReactNode } | null {
  switch (data.tool) {
    case 'latest_draws':
      if (data.result.draws.length === 0) return null;
      return {
        lead: (
          <div className="flex flex-col gap-3">
            {data.result.draws.map(d => (
              <div key={d.date} className="flex items-center gap-1 sm:gap-2 flex-wrap">
                <span className="w-full sm:w-24 text-sm text-gray-600">{nzDate(d.date)}</span>
                {d.numbers.map(n => <Ball key={n} n={n} />)}
                <Ball n={d.powerball} powerball />
              </div>
            ))}
          </div>
        ),
      };
    case 'number_stats': {
      const r = data.result;
      if (r.draws_in_window === 0) return null;   // empty window: the API sends NaT dates
      return {
        lead: (
          <div className="flex items-center gap-3">
            <Ball n={r.number} />
            <div>
              <Big>{r.times_drawn} {r.times_drawn === 1 ? 'time' : 'times'}</Big>
              <p className="text-sm text-gray-600">in {r.draws_in_window} draws (about {r.expected_if_random} by chance)</p>
              <p className="text-sm text-gray-600">{luckNote(r.times_drawn, r.draws_in_window)}</p>
            </div>
          </div>
        ),
        detail: (
          <p>
            {r.last_drawn ? `Last drawn ${nzDate(r.last_drawn)}, ${r.draws_since_last} ${r.draws_since_last === 1 ? 'draw' : 'draws'} ago` : 'Not drawn in this window'}
            {' · '}{nzDate(r.window[0])} to {nzDate(r.window[1])}
          </p>
        ),
      };
    }
    case 'top_numbers': {
      const r = data.result;
      if (r.draws_in_window === 0) return null;   // empty window: every count would be 0
      return {
        lead: (
          <div className="flex gap-x-2 sm:gap-x-4 gap-y-3 flex-wrap">
            {r.numbers.map(x => (
              <div key={x.number} className="flex flex-col items-center gap-1">
                <Ball n={x.number} />
                <strong className="text-lg/7 sm:text-xl font-bold tabular-nums text-gray-900">{x.times_drawn}×</strong>
              </div>
            ))}
          </div>
        ),
        detail: (
          <>
            <p>{r.order === 'least' ? 'Least' : 'Most'} drawn in {r.draws_in_window} draws (about {byChance(r.draws_in_window)} each by chance)</p>
            <p>Some numbers always come out {r.order === 'least' ? 'lowest' : 'highest'}, even in a fair lottery</p>
          </>
        ),
      };
    }
    case 'combo_lookup': {
      const r = data.result;
      return {
        lead: (
          <>
            <div className="flex gap-1 sm:gap-2 flex-wrap mb-2">{r.numbers.map(n => <Ball key={n} n={n} />)}</div>
            <Big>{r.ever_drawn ? 'Drawn' : 'Never drawn'}</Big>
          </>
        ),
        detail: r.ever_drawn && <p>As a full set on {r.dates.map(nzDate).join(', ')}</p>,
      };
    }
  }
}

/** One answer: the numbers a tool looked up, with the model's sentence as their caption. */
export function AskAnswerData({ answer, data }: { answer: string; data: AskData | null }) {
  const numbers = data && numbersBehind(data);
  if (!numbers) return <p className="rounded-2xl rounded-bl-sm bg-gray-100 px-4 py-2 text-[1rem]/6">{answer}</p>;
  return (
    <div className="rounded-2xl rounded-bl-sm bg-gray-100 p-4 flex flex-col gap-2">
      <div>{numbers.lead}</div>
      <p className="text-sm text-gray-800">{answer}</p>
      {numbers.detail && <div className="text-xs text-gray-600">{numbers.detail}</div>}
    </div>
  );
}
