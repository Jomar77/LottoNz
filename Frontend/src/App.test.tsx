// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import App from './App';
import { fetchLotteryData, fetchStrategiesWeighted } from './dataService';
import { nzDate } from './utils';
import type { LotteryResult, PredictionsWeightedDocument } from './types';

vi.mock('./dataService', () => ({
  fetchLotteryData: vi.fn(),
  fetchStrategiesWeighted: vi.fn(),
  askQuestion: vi.fn(),
}));

function makeDraws(count: number): LotteryResult[] {
  const draws: LotteryResult[] = [];
  const d = new Date('2026-05-09T00:00:00Z');
  for (let i = 0; i < count; i++) {
    draws.push({ date: d.toISOString().slice(0, 10), numbers: [1, 2, 3, 4, 5, 6], powerball: 7 });
    d.setUTCDate(d.getUTCDate() - 3);
  }
  return draws;
}

const DRAWS = makeDraws(150);

const weightedDoc: PredictionsWeightedDocument = {
  draw_reference: 151,
  generated_at: '2026-07-04T00:00:00Z',
  sets: [
    {
      id: 1,
      strategy: 'burst_volatility',
      main_numbers: [2, 5, 7, 11, 28, 35],
      powerball: 3,
      rationale: 'Test.',
      constraint_satisfied: true,
    },
  ],
  metadata: {
    total_draws_analyzed: 150,
    date_range: `${DRAWS[DRAWS.length - 1].date} to ${DRAWS[0].date}`,
    uniformity_confirmed: true,
    chi_square_p_main: 0.5,
    chi_square_p_powerball: 0.5,
    applied_filters: {
      date_from: null,
      lean: 'middle',
      spread: 'wide',
      consecutive: true,
      enforcement: 'active',
    },
  },
};

async function renderOnStrategiesTab() {
  render(<App />);
  await screen.findByText('Latest Result');
  fireEvent.click(screen.getByRole('button', { name: 'Strategies' }));
}

beforeEach(() => {
  vi.mocked(fetchLotteryData).mockResolvedValue(DRAWS);
  vi.mocked(fetchStrategiesWeighted).mockResolvedValue(weightedDoc);
  localStorage.setItem('lotto_gdpr_dismissed', 'true');
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('data-window date picker', () => {
  it('renders on the Strategies tab but not on Bell Curve', async () => {
    render(<App />);
    await screen.findByText('Latest Result');
    expect(screen.queryByLabelText(/history from/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Strategies' }));
    expect(screen.getByLabelText(/history from/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Bell Curve' }));
    expect(screen.queryByLabelText(/history from/i)).not.toBeInTheDocument();
  });

  it('clamps min to the earliest draw and max to the 100th-most-recent draw', async () => {
    await renderOnStrategiesTab();
    const input = screen.getByLabelText(/history from/i);
    expect(input).toHaveAttribute('min', DRAWS[DRAWS.length - 1].date);
    expect(input).toHaveAttribute('max', DRAWS[99].date);
  });

  it('shows a live draw counter that updates with the selected date', async () => {
    await renderOnStrategiesTab();
    expect(screen.getByText('Using 150 of 150 draws')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/history from/i), {
      target: { value: DRAWS[49].date },
    });
    expect(screen.getByText('Using 50 of 150 draws')).toBeInTheDocument();
  });

  it('passes the selected date to fetchStrategiesWeighted on Generate', async () => {
    await renderOnStrategiesTab();
    fireEvent.change(screen.getByLabelText(/history from/i), {
      target: { value: DRAWS[99].date },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));

    expect(fetchStrategiesWeighted).toHaveBeenCalledWith(
      expect.objectContaining({ dateFrom: DRAWS[99].date })
    );
  });

  it('omits dateFrom when no date is selected', async () => {
    await renderOnStrategiesTab();
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));

    expect(fetchStrategiesWeighted).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fetchStrategiesWeighted).mock.calls[0][0].dateFrom).toBeUndefined();
  });

  it('resets to the whole history via the All history button', async () => {
    await renderOnStrategiesTab();
    fireEvent.change(screen.getByLabelText(/history from/i), {
      target: { value: DRAWS[99].date },
    });
    expect(screen.getByText('Using 100 of 150 draws')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /all history/i }));

    expect(screen.getByLabelText(/history from/i)).toHaveValue('');
    expect(screen.getByText('Using 150 of 150 draws')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    expect(vi.mocked(fetchStrategiesWeighted).mock.calls[0][0].dateFrom).toBeUndefined();
  });
});

describe('data-load error retry (B3)', () => {
  it('shows a retry button on load failure and refetches successfully on click', async () => {
    vi.mocked(fetchLotteryData).mockRejectedValueOnce(new Error('network down'));
    render(<App />);

    await screen.findByText(/failed to load lottery data/i);
    const retryBtn = screen.getByRole('button', { name: /retry/i });

    fireEvent.click(retryBtn);

    await screen.findByText('Latest Result');
    expect(screen.queryByText(/failed to load lottery data/i)).not.toBeInTheDocument();
  });
});

describe('data freshness note (B2 wiring)', () => {
  it('shows the latest draw date next to the historical-draws count', async () => {
    render(<App />);
    await screen.findByText('Latest Result');
    expect(screen.getByText(new RegExp(`Data updated: ${nzDate(DRAWS[0].date)}`, 'i'))).toBeInTheDocument();
  });
});

describe('stale-results indicator', () => {
  it('appears when request settings change after generating, and clears on regenerate', async () => {
    await renderOnStrategiesTab();
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    await screen.findByText('Your ticket');
    expect(screen.queryByText(/settings changed/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/history from/i), {
      target: { value: DRAWS[99].date },
    });
    expect(screen.getByText(/settings changed/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    await waitFor(() =>
      expect(screen.queryByText(/settings changed/i)).not.toBeInTheDocument()
    );
  });

  it('appears when the strategy selection changes after generating', async () => {
    await renderOnStrategiesTab();
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    await screen.findByText('Your ticket');

    fireEvent.click(screen.getByRole('button', { name: /least drawn/i }));
    expect(screen.getByText(/settings changed/i)).toBeInTheDocument();
  });
});

describe('offline fallback (S6)', () => {
  it('shows local tickets and an offline note when the live API is unreachable', async () => {
    vi.mocked(fetchStrategiesWeighted).mockResolvedValue(null);
    await renderOnStrategiesTab();
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));

    expect(await screen.findByText(/offline mode: showing locally generated numbers/i)).toBeInTheDocument();
    expect(screen.getByText('Your ticket')).toBeInTheDocument();
    expect(screen.queryByText(/could not reach/i)).not.toBeInTheDocument();
  });

  it('still shows a validation error from the API instead of falling back', async () => {
    vi.mocked(fetchStrategiesWeighted).mockRejectedValue(new Error('date_from leaves fewer than 100 draws'));
    await renderOnStrategiesTab();
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));

    expect(await screen.findByText(/fewer than 100 draws/)).toBeInTheDocument();
    expect(screen.queryByText(/offline mode/i)).not.toBeInTheDocument();
  });
});

describe('safer-play footer', () => {
  beforeEach(() => {
    vi.mocked(fetchLotteryData).mockResolvedValue(DRAWS);
  });
  afterEach(() => cleanup());

  it('shows the Gambling Helpline number and link', async () => {
    render(<App />);
    await screen.findByText('Latest Result');
    expect(screen.getByText(/0800 654 655/)).toBeInTheDocument();
    expect(screen.getByText(/text 8006/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /gambling helpline/i })).toHaveAttribute(
      'href',
      'https://gamblinghelpline.co.nz/',
    );
  });
});

describe('accessible toggles', () => {
  it('exposes the engine and preference toggles as pressed buttons in labelled groups', async () => {
    render(<App />);
    await screen.findByText('Latest Result');
    expect(screen.getByRole('button', { name: 'Bell Curve' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Strategies' })).toHaveAttribute('aria-pressed', 'false');

    const spread = screen.getByRole('group', { name: 'Spread' });
    const wide = spread.querySelector('button[aria-pressed="true"]');
    expect(wide).toHaveTextContent('Wide');
    fireEvent.click(screen.getAllByRole('button', { name: 'Tight' })[0]);
    expect(screen.getAllByRole('button', { name: 'Tight' })[0]).toHaveAttribute('aria-pressed', 'true');
  });

  it('marks selected strategies as pressed', async () => {
    await renderOnStrategiesTab();
    const leastDrawn = screen.getByRole('button', { name: /Least drawn/ });
    expect(leastDrawn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(leastDrawn);
    expect(leastDrawn).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('ticket generator layout (#159)', () => {
  it.each(['Bell Curve', 'Strategies'])('%s: settings, button, tickets, then the number checker', async engine => {
    render(<App />);
    await screen.findByText('Latest Result');
    fireEvent.click(screen.getByRole('button', { name: engine }));
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    const tickets = await screen.findByText('Your ticket');
    const inOrder = [
      screen.getByRole('group', { name: 'Generation engine' }),
      screen.getByRole('button', { name: 'Tight' }),
      screen.getByRole('button', { name: 'Generate' }),
      tickets,
      screen.getByLabelText('Six numbers to check'),
    ];
    for (let i = 1; i < inOrder.length; i++) {
      expect(inOrder[i - 1].compareDocumentPosition(inOrder[i])).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }
  });
});

describe('plain names (#160)', () => {
  it('leads with asking when the ask box is on', async () => {
    vi.stubEnv('VITE_ASK_ENABLED', 'true');
    vi.resetModules();
    const { default: AppWithAsk } = await import('./App');
    vi.unstubAllEnvs();
    const { fetchLotteryData: load } = await import('./dataService');
    vi.mocked(load).mockResolvedValue(DRAWS);
    render(<AppWithAsk />);
    await screen.findByText('Latest Result');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ask the draws');
  });

  it('labels tickets with the strategy name people ticked', async () => {
    await renderOnStrategiesTab();
    expect(screen.getByRole('heading', { name: 'Ticket generator' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    await screen.findByText('Your ticket');
    expect(screen.queryByText(/burst volatility/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/Streaky/)).toHaveLength(3);   // the checklist, the desktop row and the phone card
  });

  it('never calls a number or ticket lucky or smart', async () => {
    const { container } = render(<App />);
    await screen.findByText('Latest Result');
    expect(container.textContent).not.toMatch(/lucky|smart|hot |cold/i);
  });
});
