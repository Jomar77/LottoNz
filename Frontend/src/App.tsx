import { useState } from 'react';
import { Sparkles, Settings } from 'lucide-react';
import { CookieBanner } from './components/CookieBanner';
import { PrivacyModal } from './components/PrivacyModal';
import { AskBox } from './components/AskBox';
import { Generator } from './components/Generator';
import { LatestResult } from './components/LatestResult';
import { PreferencesPanel } from './components/PreferencesPanel';
import { StrategiesPanel } from './components/StrategiesPanel';
import { ManualCheck } from './components/ManualCheck';
import { TicketPicker } from './components/TicketPicker';
import { useLotteryData } from './hooks/useLotteryData';
import { useTicketCount } from './hooks/useTicketCount';
import { useGenerator } from './hooks/useGenerator';

export { STRATEGY_COPY } from './strategyDefs';

// The ask box ships hidden; set VITE_ASK_ENABLED=true in Vercel once /ask is live.
const ASK_ENABLED = import.meta.env.VITE_ASK_ENABLED === 'true';

function App() {
  const { data, loading, error, loadData } = useLotteryData();
  const count = useTicketCount();
  const gen = useGenerator(data, count.bulkCount);
  const { engine, setEngine, preferences, setPreferences } = gen;
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [gdprDismissed, setGdprDismissed] = useState(() => localStorage.getItem('lotto_gdpr_dismissed') === 'true');

  const latestResult = data.length > 0 ? data[0] : null;

  const segBtn = (active: boolean, activeClass: string) =>
    `px-4 py-1.5 rounded-md text-sm font-semibold transition-all ${active ? activeClass : 'bg-transparent text-gray-600 hover:text-gray-800'}`;

  return (
    <div className="min-h-screen py-8 px-4">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-3xl sm:text-5xl font-bold text-white mb-2 flex items-center justify-center gap-3">
            <Sparkles aria-hidden="true" className="hidden sm:block w-12 h-12 text-white/40" />
            LottoNz Smart Picker
            <Sparkles aria-hidden="true" className="hidden sm:block w-12 h-12 text-white/40" />
          </h1>
          <p className="text-white text-lg">
            {ASK_ENABLED ? 'Ask about any past draw, or pick numbers weighted by history' : 'Weighted number generation based on historical data'}
          </p>
        </div>

        {ASK_ENABLED && <AskBox />}

        {/* Main layout */}
        <div className="flex flex-col lg:flex-row gap-6">

          <Generator gen={gen} count={count} data={data} loading={loading} />

          {/* Right column */}
          <div className="order-1 lg:order-2 flex-1 min-w-0 flex flex-col gap-6 lg:sticky lg:top-8 lg:h-[calc(100vh-4rem)]">

            {/* Latest Result */}
            {latestResult && <LatestResult latestResult={latestResult} data={data} />}

            {/* Generation Engine card */}
            <div className="lg:flex-1 lg:min-h-0">
              <div className="bg-white rounded-2xl shadow-2xl overflow-y-auto lg:h-full flex flex-col">

                {/* Engine header with segmented toggle */}
                <div className="px-6 py-4 border-b border-gray-200 flex flex-wrap items-center gap-3 shrink-0">
                  <Settings className="w-5 h-5 text-highlight-blue" />
                  <span className="font-semibold text-gray-700">Generation Engine</span>
                  <div role="group" aria-label="Generation engine" className="ml-auto flex bg-gray-100 rounded-lg p-1 gap-1">
                    <button
                      onClick={() => setEngine('gaussian')}
                      aria-pressed={engine === 'gaussian'}
                      className={segBtn(engine === 'gaussian', 'bg-base text-white shadow-xs')}
                    >
                      Bell Curve
                    </button>
                    <button
                      onClick={() => setEngine('strategy')}
                      aria-pressed={engine === 'strategy'}
                      className={segBtn(engine === 'strategy', 'bg-highlight-blue text-white shadow-xs')}
                    >
                      Strategies
                    </button>
                  </div>
                </div>

                {/* Bell Curve panel */}
                {engine === 'gaussian' && (
                  <PreferencesPanel preferences={preferences} setPreferences={setPreferences} />
                )}

                {/* Strategies panel (live API, checklist-filtered) */}
                {engine === 'strategy' && (
                  <StrategiesPanel gen={gen} data={data} />
                )}

                {/* Manual History Check */}
                <ManualCheck data={data} loading={loading} />

                {error && (
                  <div className="px-6 pb-6">
                    <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm flex items-center justify-between gap-3">
                      <span>{error}</span>
                      <button
                        onClick={loadData}
                        className="shrink-0 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 active:scale-95 transition-all"
                      >
                        Retry
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <footer className="mt-10 mb-2 max-w-3xl mx-auto text-center text-xs text-white/60 leading-relaxed">
          LottoNz Smart Picker is an independent statistics tool and is not affiliated with Lotto NZ or mylotto.co.nz.
          Every draw is random and independent — this tool does not improve your odds of winning. For entertainment only.
          <span className="block mt-2">
            Worried about gambling? Free call 0800 654 655 or free text 8006, any time —{' '}
            <a href="https://gamblinghelpline.co.nz/" target="_blank" rel="noopener noreferrer" className="underline">
              Gambling Helpline Aotearoa
            </a>
          </span>
        </footer>
      </div>

      {!gdprDismissed && (
        <CookieBanner
          onPrivacyClick={() => setShowPrivacy(true)}
          onDismiss={() => {
            localStorage.setItem('lotto_gdpr_dismissed', 'true');
            setGdprDismissed(true);
          }}
        />
      )}
      {showPrivacy && <PrivacyModal onClose={() => setShowPrivacy(false)} />}

      {/* iOS-style picker modal (mobile only) */}
      {count.showPickerModal && <TicketPicker count={count} />}
    </div>
  );
}

export default App;
