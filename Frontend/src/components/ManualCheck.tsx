import { useState, FormEvent } from 'react';
import { Search } from 'lucide-react';
import type { LotteryResult } from '../types';
import { nzDate, findHistoricalMatch } from '../utils';

export function ManualCheck({ data, loading }: { data: LotteryResult[]; loading: boolean }) {
  const [manualNumbers, setManualNumbers] = useState('');
  const [manualCheckMessage, setManualCheckMessage] = useState<string | null>(null);

  const handleManualCheck = (e: FormEvent) => {
    e.preventDefault();
    if (data.length === 0) {
      setManualCheckMessage('Historical data is still loading.');
      return;
    }

    const parsedNumbers = manualNumbers
      .trim()
      .split(/[\s,]+/)
      .filter(value => value !== '')
      .map(value => (/^\d+$/.test(value) ? Number(value) : NaN));

    if (parsedNumbers.length !== 6 || parsedNumbers.some(Number.isNaN)) {
      setManualCheckMessage('Enter exactly 6 whole numbers separated by commas or spaces.');
      return;
    }
    if (new Set(parsedNumbers).size !== 6) {
      setManualCheckMessage('Your selection has duplicate numbers. Please enter 6 unique numbers.');
      return;
    }
    const outOfRange = parsedNumbers.find(num => num < 1 || num > 40);
    if (outOfRange !== undefined) {
      setManualCheckMessage('Numbers must be between 1 and 40.');
      return;
    }
    const match = findHistoricalMatch(parsedNumbers, data);
    if (match) {
      setManualCheckMessage(`Exact duplicate found in the dataset on ${nzDate(match.date)}.`);
      return;
    }
    setManualCheckMessage('No exact duplicate found in the historical dataset.');
  };

  return (
    <div className="p-6">
      <div className="rounded-xl border border-gray-200 bg-gray-50 p-5">
        <div className="flex items-center gap-2 mb-2">
          <Search className="w-4 h-4 text-highlight-blue" />
          <h3 className="text-[1rem]/6 font-semibold text-gray-800">Check Your Own Numbers</h3>
        </div>
        <p className="text-sm text-gray-600 mb-3 leading-relaxed">
          Enter 6 main numbers to check if the exact combination exists in the dataset.
        </p>
        <form onSubmit={handleManualCheck} className="flex flex-col gap-2">
          <input
            type="text"
            value={manualNumbers}
            onChange={(e) => setManualNumbers(e.target.value)}
            aria-label="Six numbers to check"
            placeholder="e.g. 3, 7, 12, 18, 24, 31"
            className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-gray-800 placeholder:text-gray-500 focus:border-highlight-blue focus:outline-hidden focus:ring-2 focus:ring-highlight-blue/20 text-sm"
          />
          <button
            type="submit"
            disabled={loading || data.length === 0}
            className="w-full rounded-lg bg-gray-900 px-4 py-2.5 font-semibold text-white text-sm transition-colors hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Check Against Dataset
          </button>
        </form>
        <div role="status">
        {manualCheckMessage && (
          <div className="mt-3 rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
            {manualCheckMessage}
          </div>
        )}
        </div>
      </div>
    </div>
  );
}
