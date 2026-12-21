import type { TicketCount } from '../hooks/useTicketCount';
import { ITEM_H, VISIBLE } from '../hooks/useTicketCount';

export function TicketPicker({ count }: { count: TicketCount }) {
  const { setShowPickerModal, confirmPicker, drumPadding, pickerRef, handlePickerScroll, tempCount } = count;

  return (
    <div className="lg:hidden fixed inset-0 z-50 flex items-end">
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-xs"
        onClick={() => setShowPickerModal(false)}
      />
      <div role="dialog" aria-modal="true" aria-labelledby="ticket-picker-title" className="relative w-full bg-white rounded-t-3xl shadow-2xl">
        <div className="flex justify-center pt-3 pb-1">
          <div className="w-10 h-1 rounded-full bg-gray-300" />
        </div>
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <button
            onClick={() => setShowPickerModal(false)}
            className="text-gray-500 font-medium text-sm px-1 py-1"
          >
            Cancel
          </button>
          <h3 id="ticket-picker-title" className="font-semibold text-gray-800 text-[1rem]/6">Number of Tickets</h3>
          <button
            onClick={confirmPicker}
            className="text-highlight-blue font-semibold text-sm px-1 py-1"
          >
            Done
          </button>
        </div>
        <div
          className="relative overflow-hidden"
          style={{ height: ITEM_H * VISIBLE }}
        >
          <div
            className="absolute inset-x-8 border-t-2 border-b-2 border-gray-200 pointer-events-none z-10"
            style={{ top: drumPadding, height: ITEM_H }}
          />
          <div
            ref={pickerRef}
            onScroll={handlePickerScroll}
            className="picker-scroll h-full overflow-y-scroll snap-y snap-mandatory"
            style={{
              scrollbarWidth: 'none',
              msOverflowStyle: 'none',
              paddingTop: drumPadding,
              paddingBottom: drumPadding,
            }}
          >
            {Array.from({ length: 20 }, (_, i) => i + 1).map(n => (
              <div
                key={n}
                className={`snap-center flex items-center justify-center font-semibold transition-all duration-100 select-none ${
                  n === tempCount ? 'text-gray-900 text-3xl' : 'text-gray-500 text-xl'
                }`}
                style={{ height: ITEM_H }}
              >
                {n}
              </div>
            ))}
          </div>
          <div
            className="absolute inset-x-0 top-0 pointer-events-none z-20 bg-linear-to-b/srgb from-white via-white/70 to-transparent"
            style={{ height: drumPadding }}
          />
          <div
            className="absolute inset-x-0 bottom-0 pointer-events-none z-20 bg-linear-to-t/srgb from-white via-white/70 to-transparent"
            style={{ height: drumPadding }}
          />
        </div>
        <div className="h-8" />
      </div>
    </div>
  );
}
