import { AlertTriangle } from 'lucide-react';
import { getDataFreshness } from '../utils';

interface DataFreshnessNoteProps {
  latestDate: string;
  now?: Date;
}

export function DataFreshnessNote({ latestDate, now }: DataFreshnessNoteProps) {
  const isStale = getDataFreshness(latestDate, now) === 'stale';

  return (
    <p className={`text-xs mt-1 flex items-center gap-1 ${isStale ? 'text-amber-300' : 'text-white/40'}`}>
      {isStale && <AlertTriangle className="w-3 h-3 flex-shrink-0" />}
      <span>
        Data updated: {latestDate}
        {isStale && ' — this may be out of date'}
      </span>
    </p>
  );
}
