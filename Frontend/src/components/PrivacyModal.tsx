import { X } from 'lucide-react';

interface PrivacyModalProps {
  onClose: () => void;
}

export function PrivacyModal({ onClose }: PrivacyModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-white rounded-2xl p-8 shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between mb-6">
          <h2 className="text-xl font-bold text-gray-900">Privacy Policy</h2>
          <button
            onClick={onClose}
            aria-label="Close privacy policy"
            className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-500 hover:text-gray-600 hover:bg-gray-100 transition-all shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-5 text-sm">
          <section>
            <h3 className="font-semibold text-gray-900 mb-1">What we collect</h3>
            <p className="text-gray-600 leading-relaxed">
              We need no accounts and run no analytics. What we do handle is described under “Questions and tickets”.
            </p>
          </section>

          <section>
            <h3 className="font-semibold text-gray-900 mb-1">localStorage</h3>
            <p className="text-gray-600 leading-relaxed">
              We store one key (<code className="bg-gray-100 px-1 rounded-sm text-xs">lotto_gdpr_dismissed</code>) in your browser's localStorage to remember that you've seen this notice. It stays on your device.
            </p>
          </section>

          <section>
            <h3 className="font-semibold text-gray-900 mb-1">Questions and tickets</h3>
            <p className="text-gray-600 leading-relaxed">
              When you ask a question, it goes to our own server and our own model answers it. It is not sent to an outside AI company. We keep each answer for up to 7 days so a repeated question is quick. Strategies tickets also come from our server, or from your browser if the server can't be reached. Bell Curve tickets are made in your browser.
            </p>
            <p className="text-gray-600 leading-relaxed mt-2">
              Like most web servers, ours logs each request with its IP address, and for a question the log includes its words. We have not set a fixed deletion date for the log. We also use your IP address for about a day to count your questions against the daily limit. Please leave personal details out of your questions.
            </p>
          </section>

          <section>
            <h3 className="font-semibold text-gray-900 mb-1">Third-party services</h3>
            <p className="text-gray-600 leading-relaxed">
              We use no Google Analytics, no ad networks, and no tracking pixels. Vercel hosts this page and Cloudflare carries requests to our server and may briefly keep a copy of an answer, so both handle your requests on the way.
            </p>
          </section>

          <section>
            <h3 className="font-semibold text-gray-900 mb-1">Lottery data</h3>
            <p className="text-gray-600 leading-relaxed">
              Historical NZ Lotto draw results are public data, loaded from the same host as this page.
            </p>
          </section>

          <section>
            <h3 className="font-semibold text-gray-900 mb-1">Your rights (GDPR)</h3>
            <p className="text-gray-600 leading-relaxed">
              Under GDPR you have the right to access, rectify, and erase any personal data we hold, such as the request log and the daily question count above. To ask, contact:{' '}
              <a href="mailto:jom.nacorda@gmail.com" className="text-highlight-blue underline underline-offset-2">
                jom.nacorda@gmail.com
              </a>
            </p>
          </section>

          <section>
            <h3 className="font-semibold text-gray-900 mb-1">Updates</h3>
            <p className="text-gray-600 leading-relaxed">
              This policy may be updated as the site evolves. Last reviewed: January 2027.
            </p>
          </section>
        </div>

        <button
          onClick={onClose}
          className="mt-8 w-full py-3 rounded-xl bg-base text-white font-semibold hover:bg-base/90 active:scale-[0.98] transition-all"
        >
          Close
        </button>
      </div>
    </div>
  );
}
