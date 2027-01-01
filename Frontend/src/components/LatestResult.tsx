import { TrendingUp } from 'lucide-react';
import type { LotteryResult } from '../types';
import { nzDate } from '../utils';
import { DataFreshnessNote } from './DataFreshnessNote';

export function LatestResult({ latestResult, data }: { latestResult: LotteryResult; data: LotteryResult[] }) {
  return (
    <div className="bg-white/10 backdrop-blur-lg rounded-2xl p-6 border border-white/20 shadow-2xl shrink-0">
      <div className="flex items-center gap-2 mb-4">
        <TrendingUp className="w-5 h-5 text-white/60" />
        <h2 className="text-xl font-semibold text-white">Latest Result</h2>
        <span className="text-white/80 ml-auto text-sm">{nzDate(latestResult.date)}</span>
      </div>
      <div className="flex items-center gap-1.5 sm:gap-3 flex-wrap">
        {latestResult.numbers.map((num, idx) => (
          <div
            key={idx}
            className="w-8 h-8 shrink-0 sm:w-14 sm:h-14 rounded-full bg-linear-to-br/srgb from-base to-base flex items-center justify-center text-white text-sm sm:text-xl font-bold shadow-lg"
          >
            {num}
          </div>
        ))}
        <div className="w-8 h-8 shrink-0 sm:w-14 sm:h-14 rounded-full bg-linear-to-br/srgb from-accent to-accent flex items-center justify-center text-gray-900 text-sm sm:text-xl font-bold shadow-lg border-2 border-white">
          <span className="sr-only">Powerball </span>{latestResult.powerball}
        </div>
      </div>
      <p className="text-white/80 text-xs mt-4">Based on {data.length} historical draws</p>
      <DataFreshnessNote latestDate={latestResult.date} />
    </div>
  );
}
