import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { CookieBanner } from './components/CookieBanner';
import { PrivacyModal } from './components/PrivacyModal';
import { AskBox } from './components/AskBox';
import { Generator } from './components/Generator';
import { LatestResult } from './components/LatestResult';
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
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [gdprDismissed, setGdprDismissed] = useState(() => localStorage.getItem('lotto_gdpr_dismissed') === 'true');

  const latestResult = data.length > 0 ? data[0] : null;

  return (
    <div className="min-h-screen py-8 px-4">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          {ASK_ENABLED && <p className="text-white font-semibold">LottoNz</p>}
          <h1 className="text-3xl sm:text-5xl font-bold text-white mb-2 flex items-center justify-center gap-3">
            <Sparkles aria-hidden="true" className="hidden sm:block w-12 h-12 text-white/40" />
            {ASK_ENABLED ? 'Ask the draws' : 'LottoNz'}
            <Sparkles aria-hidden="true" className="hidden sm:block w-12 h-12 text-white/40" />
          </h1>
          <p className="text-white text-lg">
            {ASK_ENABLED ? 'Ask about past draws, or pick numbers weighted by history' : 'Weighted number generation based on historical data'}
          </p>
        </div>

        {ASK_ENABLED && <AskBox />}

        <div className="max-w-3xl mx-auto flex flex-col gap-6">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm flex items-center justify-between gap-3">
              <span>{error}</span>
              <button
                onClick={loadData}
                className="shrink-0 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 active:scale-95 transition-all"
              >
                Retry
              </button>
            </div>
          )}
          {latestResult && <LatestResult latestResult={latestResult} data={data} />}
          <Generator gen={gen} count={count} data={data} loading={loading} />
          <ManualCheck data={data} loading={loading} />
        </div>

        <footer className="mt-10 mb-2 max-w-3xl mx-auto rounded-2xl bg-base p-4 text-center text-xs text-white leading-relaxed">
          LottoNz is an independent statistics tool and is not affiliated with Lotto NZ or mylotto.co.nz.
          Every draw is random and independent — this tool does not improve your odds of winning. For entertainment only.
          <span className="block mt-2">
            Worried about gambling? Free call 0800 654 655 or free text 8006, any time —{' '}
            <a href="https://gamblinghelpline.co.nz/" target="_blank" rel="noopener noreferrer" className="underline focus-visible:outline-white">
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
