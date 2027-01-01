import type { GenerationPreferences } from '../types';
import { PrefRow } from './PrefRow';

export function PreferencesPanel({ preferences, setPreferences }: {
  preferences: GenerationPreferences;
  setPreferences: (p: GenerationPreferences) => void;
}) {
  return (
    <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex flex-col gap-3.5">
      <p className="text-xs text-gray-500 leading-relaxed">
        Random numbers, weighted by your settings and by how often each was drawn before. This doesn't change your odds.
      </p>
      <PrefRow
        label="Spread"
        options={['tight', 'wide', 'mixed'] as const}
        value={preferences.spread}
        onSelect={opt => setPreferences({ ...preferences, spread: opt })}
        color="base"
      />
      <PrefRow
        label="Leaning"
        options={['left', 'middle', 'right'] as const}
        value={preferences.leaning}
        onSelect={opt => setPreferences({ ...preferences, leaning: opt })}
        color="blue"
      />
      <PrefRow
        label="Consecutive Numbers"
        options={['yes', 'no'] as const}
        value={preferences.consecutive}
        onSelect={opt => setPreferences({ ...preferences, consecutive: opt })}
        color="base"
      />
    </div>
  );
}
