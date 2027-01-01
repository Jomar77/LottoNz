import type { AskData } from '../dataService';
import { nzDate } from '../utils';

const Ball = ({ n, powerball = false }: { n: number; powerball?: boolean }) => (
  <span
    className={`w-8 h-8 sm:w-10 sm:h-10 shrink-0 rounded-full flex items-center justify-center text-sm sm:text-[1rem]/6 font-bold tabular-nums shadow-xs ${
      powerball ? 'bg-accent text-gray-900 border-2 border-white' : 'bg-base text-white'}`}
  >
    {powerball && <span className="sr-only">Powerball </span>}
    {n}
  </span>
);

/** How often each main number comes up by chance: 6 of 40 balls a draw, to one decimal like number_stats. */
const byChance = (draws: number) => Math.round(draws * 60 / 40) / 10;

/** The numbers a tool looked up, drawn under the model's sentence. */
export function AskAnswerData({ data }: { data: AskData }) {
  const box = 'mt-3 rounded-xl bg-gray-50 border border-gray-200 p-3 sm:p-4 text-sm text-gray-700';
  switch (data.tool) {
    case 'latest_draws':
      return (
        <div className={`${box} flex flex-col gap-3`}>
          {data.result.draws.map(d => (
            <div key={d.date} className="flex items-center gap-1 sm:gap-2 flex-wrap">
              <span className="w-full sm:w-24 text-gray-500">{nzDate(d.date)}</span>
              {d.numbers.map(n => <Ball key={n} n={n} />)}
              <Ball n={d.powerball} powerball />
            </div>
          ))}
        </div>
      );
    case 'number_stats': {
      const r = data.result;
      if (r.draws_in_window === 0) return null;   // empty window: the API sends NaT dates
      return (
        <div className={`${box} flex items-center gap-4`}>
          <Ball n={r.number} />
          <div>
            <p><strong className="text-gray-900">{r.times_drawn} times</strong> in {r.draws_in_window} draws (about {r.expected_if_random} by chance)</p>
            <p className="text-gray-500">
              {r.last_drawn ? `Last drawn ${nzDate(r.last_drawn)}, ${r.draws_since_last} ${r.draws_since_last === 1 ? 'draw' : 'draws'} ago` : 'Not drawn in this window'}
              {' · '}{nzDate(r.window[0])} to {nzDate(r.window[1])}
            </p>
          </div>
        </div>
      );
    }
    case 'top_numbers':
      if (data.result.draws_in_window === 0) return null;   // empty window: every count would be 0
      return (
        <div className={box}>
          <p className="mb-2 text-gray-500">{data.result.order === 'least' ? 'Least' : 'Most'} drawn in {data.result.draws_in_window} draws (about {byChance(data.result.draws_in_window)} each by chance)</p>
          <div className="flex gap-3 flex-wrap">
            {data.result.numbers.map(x => (
              <div key={x.number} className="flex flex-col items-center gap-1">
                <Ball n={x.number} />
                <span className="text-xs tabular-nums">{x.times_drawn}×</span>
              </div>
            ))}
          </div>
        </div>
      );
    case 'combo_lookup':
      return (
        <div className={box}>
          <div className="flex gap-2 flex-wrap mb-2">{data.result.numbers.map(n => <Ball key={n} n={n} />)}</div>
          <p>{data.result.ever_drawn ? `Drawn as a full set on ${data.result.dates.map(nzDate).join(', ')}` : 'Never drawn as a full set of six'}</p>
        </div>
      );
  }
}
