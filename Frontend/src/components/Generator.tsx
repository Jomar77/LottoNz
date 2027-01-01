import { Sparkles, Settings, Pencil, Shuffle, Loader2, AlertTriangle } from 'lucide-react';
import type { LotteryResult } from '../types';
import type { Generator as GeneratorState } from '../hooks/useGenerator';
import type { TicketCount } from '../hooks/useTicketCount';

export function Generator({ gen, count, data, loading }: {
  gen: GeneratorState;
  count: TicketCount;
  data: LotteryResult[];
  loading: boolean;
}) {
  const {
    engine, selectedStrategies, handleGenerate, liveLoading, liveError, offline,
    generatedList, generatedKey, requestKey, activeDef, liveMeta,
  } = gen;
  const {
    bulkCount, openPicker, scrollZoneRef, adjustCount, bulkInputStr,
    handleCountInput, handleCountBlur, countBounce,
  } = count;

  return (
    <div className="order-2 lg:order-1 w-full lg:w-md shrink-0 lg:sticky lg:top-8 lg:h-[calc(100vh-4rem)]">
      <div data-testid="tickets-card" className="bg-white rounded-2xl shadow-2xl overflow-hidden lg:max-h-full lg:flex lg:flex-col">

        {/* Panel header */}
        <div className="px-6 pt-5 pb-4 border-b border-gray-100 shrink-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-highlight-blue" />
            <h3 className="text-lg font-semibold text-gray-800">Lucky Tickets</h3>
          </div>
        </div>

        {/* Mobile counter (Bell Curve only — Strategies tab count is driven by the checklist) */}
        {engine !== 'strategy' && (
          <div className="lg:hidden p-6 border-b border-gray-100">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider text-center mb-4">
              Number of Tickets
            </p>
            <div className="flex items-center justify-center gap-4">
              <span
                className="text-6xl font-bold text-gray-800"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {bulkCount}
              </span>
              <button
                onClick={openPicker}
                aria-label="Edit number of tickets"
                className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-highlight-blue/5 text-highlight-blue text-sm font-semibold hover:bg-highlight-blue/10 active:scale-95 transition-all"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit
              </button>
            </div>
          </div>
        )}

        {/* Desktop counter (Bell Curve only — Strategies tab count is driven by the checklist) */}
        {engine !== 'strategy' && (
          <div className="hidden lg:block p-6 border-b border-gray-100 shrink-0">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider text-center mb-4">
              Number of Tickets
            </p>
            <div
              ref={scrollZoneRef}
              className="flex items-center justify-center gap-5 cursor-ns-resize select-none"
              title="Scroll to adjust"
            >
              <button
                onClick={() => adjustCount(-1)}
                aria-label="Fewer tickets"
                disabled={bulkCount <= 1}
                className="w-10 h-10 rounded-full bg-gray-100 hover:bg-gray-200 active:scale-95 disabled:opacity-25 flex items-center justify-center transition-all text-gray-600 font-bold text-lg leading-none"
              >
                −
              </button>
              <div className={`transition-transform duration-150 ease-out ${countBounce ? 'scale-125' : 'scale-100'}`}>
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label="Number of tickets"
                  value={bulkInputStr}
                  onChange={handleCountInput}
                  onBlur={handleCountBlur}
                  className="w-20 text-center text-5xl font-bold text-gray-800 bg-transparent border-none outline-hidden focus:ring-2 focus:ring-highlight-blue/30 rounded-lg cursor-text"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                  maxLength={2}
                />
              </div>
              <button
                onClick={() => adjustCount(1)}
                aria-label="More tickets"
                disabled={bulkCount >= 20}
                className="w-10 h-10 rounded-full bg-gray-100 hover:bg-gray-200 active:scale-95 disabled:opacity-25 flex items-center justify-center transition-all text-gray-600 font-bold text-lg leading-none"
              >
                +
              </button>
            </div>
            <p className="text-xs text-gray-500 text-center mt-3">
              Scroll, click ±, or type · max 20
            </p>
          </div>
        )}

        {/* Strategies tab: ticket count is derived from the checklist selection */}
        {engine === 'strategy' && (
          <div className="p-6 border-b border-gray-100 shrink-0 text-center">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
              Number of Tickets
            </p>
            <span className="text-6xl font-bold text-gray-800" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {selectedStrategies.length}
            </span>
            <p className="text-xs text-gray-500 mt-3">
              One ticket per selected strategy — check more below to generate more.
            </p>
          </div>
        )}

        {/* Generate button */}
        <div className="p-5 border-b border-gray-100 shrink-0">
          <button
            onClick={handleGenerate}
            disabled={loading || liveLoading || data.length === 0 || (engine === 'strategy' && selectedStrategies.length === 0)}
            className="w-full py-4 bg-linear-to-r/srgb from-base to-highlight-blue text-white text-lg font-bold rounded-xl hover:from-base/90 hover:to-highlight-blue/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-lg hover:shadow-xl transform hover:-translate-y-0.5 active:translate-y-0 flex items-center justify-center gap-2"
          >
            {liveLoading && <Loader2 className="w-5 h-5 animate-spin" />}
            {(() => {
              if (loading) return 'Loading Data...';
              if (liveLoading) return 'Generating...';
              if (engine === 'strategy' && selectedStrategies.length === 0) return 'Select a Strategy First';
              const n = engine === 'strategy' ? selectedStrategies.length : bulkCount;
              return `Generate${n > 1 ? ` ${n} Tickets` : ''}`;
            })()}
          </button>
          {liveError && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-700">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{liveError}</span>
            </div>
          )}
          {offline && engine === 'strategy' && (
            <p className="mt-3 text-xs text-gray-500">
              Offline mode: showing locally generated numbers.
            </p>
          )}
          {generatedList.length > 0 && generatedKey !== null && generatedKey !== requestKey && !liveLoading && (
            <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-amber-700">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              Settings changed — regenerate to refresh these tickets.
            </p>
          )}
        </div>

        {/* Generated tickets */}
        {generatedList.length > 0 && (
          <div className="flex-1 min-h-0 flex flex-col">
            {/* Label with engine indicator */}
            <div className="px-5 py-3 bg-gray-50 border-b border-gray-100 flex items-center justify-center gap-2 shrink-0">
              {engine === 'gaussian' ? (
                <Settings className="w-4 h-4 text-base" />
              ) : activeDef ? (
                <activeDef.Icon size={16} color={activeDef.color} />
              ) : (
                <Shuffle className="w-4 h-4 text-gray-500" />
              )}
              <p className="text-xs font-semibold text-gray-500 text-center uppercase tracking-wider">
                {generatedList.length > 1 ? `${generatedList.length} Tickets` : 'Your Lucky Numbers'}
              </p>
            </div>

            {/* Desktop: scrollable number balls */}
            <div className="hidden lg:block flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
              {generatedList.map((ticket, ticketIdx) => (
                <div key={ticketIdx} className="rounded-xl bg-gray-50 px-3 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <span className="text-sm font-semibold text-gray-500 w-5 shrink-0 tabular-nums text-right">
                      {ticketIdx + 1}
                    </span>
                    <div className="flex items-center gap-2 flex-1">
                      {ticket.numbers.map((num, idx) => (
                        <span
                          key={idx}
                          className="w-10 h-10 rounded-full bg-linear-to-br/srgb from-base to-base flex items-center justify-center text-white text-[1rem]/6 font-bold shadow-xs tabular-nums"
                        >
                          {num}
                        </span>
                      ))}
                      <span className="w-10 h-10 rounded-full bg-linear-to-br/srgb from-accent to-accent flex items-center justify-center text-gray-900 text-[1rem]/6 font-bold shadow-md border-2 border-white tabular-nums">
                        {ticket.powerball}
                      </span>
                    </div>
                  </div>
                  {liveMeta[ticketIdx] && (
                    <div className="flex items-center gap-1.5 mt-1.5 pl-7.5 ml-5">
                      <span className="text-[11px] font-medium text-gray-500 uppercase tracking-wide">
                        {liveMeta[ticketIdx]!.strategy.replace(/_/g, ' ')}
                      </span>
                      {!liveMeta[ticketIdx]!.constraintSatisfied && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-amber-700">
                          <AlertTriangle className="w-3 h-3" /> constraints not fully met
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Mobile: full-width cards */}
            <div className="lg:hidden p-4 space-y-4">
              {generatedList.map((ticket, ticketIdx) => (
                <div
                  key={ticketIdx}
                  className="bg-linear-to-br/srgb from-base/10 to-highlight-blue/10 rounded-xl p-4 border-2 border-base/20"
                >
                  <p className="text-xs font-semibold text-gray-500 mb-3 uppercase tracking-wider">
                    Ticket {ticketIdx + 1}
                    {liveMeta[ticketIdx] && (
                      <span className="ml-2 normal-case text-gray-500 font-medium">
                        — {liveMeta[ticketIdx]!.strategy.replace(/_/g, ' ')}
                        {!liveMeta[ticketIdx]!.constraintSatisfied && (
                          <span className="ml-1 text-amber-700">⚠ unmet constraints</span>
                        )}
                      </span>
                    )}
                  </p>
                  <div className="flex items-center justify-center gap-3 flex-wrap">
                    {ticket.numbers.map((num, idx) => (
                      <div
                        key={idx}
                        className="w-14 h-14 rounded-full bg-linear-to-br/srgb from-base to-base flex items-center justify-center text-white text-xl font-bold shadow-lg animate-bounce"
                        style={{
                          animationDelay: `${(ticketIdx * 7 + idx) * 60}ms`,
                          animationDuration: '1s',
                          animationIterationCount: '1',
                        }}
                      >
                        {num}
                      </div>
                    ))}
                    <div
                      className="w-14 h-14 rounded-full bg-linear-to-br/srgb from-accent to-accent flex items-center justify-center text-gray-900 text-xl font-bold shadow-lg border-4 border-white animate-bounce"
                      style={{
                        animationDelay: `${(ticketIdx * 7 + 6) * 60}ms`,
                        animationDuration: '1s',
                        animationIterationCount: '1',
                      }}
                    >
                      {ticket.powerball}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
