import { useId } from 'react';

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const prefBtn = (active: boolean, color: 'base' | 'blue', small?: boolean) => {
  const state = active
    ? color === 'base' ? 'bg-base text-white border-base shadow-xs' : 'bg-highlight-blue text-white border-highlight-blue shadow-xs'
    : 'bg-white text-gray-700 border-gray-300';
  return small
    ? `flex-1 py-1.5 px-3 rounded-lg text-sm font-medium transition-all border ${state}`
    : `flex-1 py-2 px-4 rounded-lg font-medium text-sm transition-all border ${state}`;
};

export function PrefRow<T extends string>({
  label,
  options,
  value,
  onSelect,
  color,
  small,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onSelect: (opt: T) => void;
  color: 'base' | 'blue';
  small?: boolean;
}) {
  const labelId = useId();
  return (
    <div className={`flex flex-col gap-1.5 sm:flex-row sm:items-center ${small ? 'sm:gap-3.5' : 'sm:gap-4'}`}>
      <span id={labelId} className={`${small ? 'sm:w-28' : 'sm:w-36'} shrink-0 text-sm font-medium text-gray-700`}>{label}</span>
      <div role="group" aria-labelledby={labelId} className={`flex ${small ? 'gap-1.5' : 'gap-2'} sm:flex-1`}>
        {options.map(opt => (
          <button key={opt} onClick={() => onSelect(opt)} aria-pressed={value === opt} className={prefBtn(value === opt, color, small)}>
            {capitalize(opt)}
          </button>
        ))}
      </div>
    </div>
  );
}
