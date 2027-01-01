// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { AskBox } from './AskBox';
import { AskAnswerData } from './AskAnswerData';
import type { AskData, AskResult } from '../dataService';

afterEach(() => {
  cleanup();
  delete (Element.prototype as Partial<Element>).scrollIntoView;   // jsdom has none; some tests stub it
});

const askAbout = async (text = 'latest draw?') => {
  await userEvent.type(screen.getByLabelText(/your question/i), text);
  await userEvent.click(screen.getByRole('button', { name: /ask/i }));
};

describe('AskBox', () => {
  it('shows the answer', async () => {
    const ask = vi.fn(async (): Promise<AskResult> => ({ ok: true, answer: 'The latest draw was 2, 7, 21.', cached: false, data: null }));
    render(<AskBox ask={ask} />);
    await askAbout();
    expect(await screen.findByText('The latest draw was 2, 7, 21.')).toBeInTheDocument();
    expect(ask).toHaveBeenCalledWith('latest draw?', expect.anything());
  });

  it('draws the numbers behind the answer', async () => {
    const ask = vi.fn(async (): Promise<AskResult> => ({
      ok: true, answer: '7 came up 3 times.', cached: false,
      data: { tool: 'number_stats', result: { number: 7, draws_in_window: 20, times_drawn: 3, expected_if_random: 3,
        last_drawn: '2026-12-30', draws_since_last: 0, window: ['2024-01-03', '2026-12-30'] } },
    }));
    render(<AskBox ask={ask} />);
    await askAbout('how often has 7 come up?');
    expect(await screen.findByText('3 times')).toBeInTheDocument();
    expect(screen.getByText(/in 20 draws \(about 3 by chance\)/)).toBeInTheDocument();
    expect(screen.getByText(/last drawn 30 dec 2026, 0 draws ago/i)).toBeInTheDocument();
  });

  it('keeps earlier questions and answers on the page, newest first', async () => {
    const ask = vi.fn(async (q: string): Promise<AskResult> => ({ ok: true, answer: `answer to ${q}`, cached: true, data: null }));
    render(<AskBox ask={ask} />);
    await askAbout('first question');
    await screen.findByText('answer to first question');
    expect(screen.getByLabelText(/your question/i)).toHaveValue('');
    await askAbout('second question');
    await screen.findByText('answer to second question');
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('second question');
    expect(items[1]).toHaveTextContent('first question');
  });

  it('puts the loading state, errors and the newest answer straight after the input', async () => {
    let resolve!: (r: AskResult) => void;
    const ask = vi.fn(() => new Promise<AskResult>(r => { resolve = r; }));
    render(<AskBox ask={ask} />);
    const next = () => screen.getByLabelText(/your question/i).closest('form')!.nextElementSibling;
    await askAbout('first question');
    expect(next()).toBe(screen.getByRole('status'));
    resolve({ ok: false, kind: 'busy', message: 'Busy right now.' });
    await waitFor(() => expect(next()).toBe(screen.getByRole('alert')));
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    resolve({ ok: true, answer: 'one', cached: true, data: null });
    await screen.findByText('one');
    expect(next()).toContainElement(screen.getByText('one'));
  });

  const ranked = (draws_in_window: number, times_drawn: number) => vi.fn(async (): Promise<AskResult> => ({
    ok: true, answer: 'Ranked.', cached: false,
    data: { tool: 'top_numbers', result: { order: 'most', draws_in_window, numbers: [{ number: 8, times_drawn }] } },
  }));

  it.each([[1915, 261, '287.3'], [3, 1, '0.5']])('compares numbers ranked over %i draws with chance', async (draws, times, chance) => {
    render(<AskBox ask={ranked(draws, times)} />);
    await askAbout('most drawn?');
    expect(await screen.findByText(`Most drawn in ${draws} draws (about ${chance} each by chance)`)).toBeInTheDocument();
  });

  it('ranks nothing for a date window with no draws', async () => {
    render(<AskBox ask={ranked(0, 0)} />);
    await askAbout('most drawn in 2030?');
    await screen.findByText('Ranked.');
    expect(screen.queryByText(/drawn in 0 draws/i)).not.toBeInTheDocument();
  });

  it('scrolls to a new answer, but not while the next question is being typed', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    let resolve!: (r: AskResult) => void;
    const ask = vi.fn(() => new Promise<AskResult>(r => { resolve = r; }));
    render(<AskBox ask={ask} />);
    await askAbout('first question');
    await act(async () => resolve({ ok: true, answer: 'one', cached: true, data: null }));   // act also runs the scroll effect
    expect(screen.getByText('one')).toBeInTheDocument();
    expect(scroll).toHaveBeenCalledTimes(1);

    await askAbout('second question');
    await userEvent.type(screen.getByLabelText(/your question/i), ' and then');
    await act(async () => resolve({ ok: true, answer: 'two', cached: true, data: null }));   // act also runs the scroll effect
    expect(screen.getByText('two')).toBeInTheDocument();
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it('draws no numbers for a date window with no draws', async () => {
    const ask = vi.fn(async (): Promise<AskResult> => ({
      ok: true, answer: 'There were no draws then.', cached: false,
      data: { tool: 'number_stats', result: { number: 7, draws_in_window: 0, times_drawn: 0, expected_if_random: 0,
        last_drawn: null, draws_since_last: null, window: ['NaT', 'NaT'] } },
    }));
    render(<AskBox ask={ask} />);
    await askAbout('how often has 7 come up in 2027?');
    await screen.findByText('There were no draws then.');
    expect(screen.queryByText(/invalid date/i)).not.toBeInTheDocument();
  });

  it('says "1 draw ago", not "1 draws ago"', () => {
    render(<AskAnswerData answer="It came up 3 times." data={{ tool: 'number_stats', result: { number: 7, draws_in_window: 20, times_drawn: 3, expected_if_random: 3,
      last_drawn: '2026-12-26', draws_since_last: 1, window: ['2024-01-03', '2026-12-30'] } }} />);
    expect(screen.getByText(/, 1 draw ago/)).toBeInTheDocument();
  });

  it.each<[string, AskData]>([
    ['38 times', { tool: 'number_stats', result: { number: 7, draws_in_window: 287, times_drawn: 38, expected_if_random: 43,
      last_drawn: '2026-12-26', draws_since_last: 1, window: ['2024-01-03', '2026-12-30'] } }],
    ['261×', { tool: 'top_numbers', result: { order: 'least', draws_in_window: 1915, numbers: [{ number: 8, times_drawn: 261 }] } }],
    ['Never drawn', { tool: 'combo_lookup', result: { numbers: [3, 11, 19, 25, 33, 40], ever_drawn: false, dates: [] } }],
    ['Powerball', { tool: 'latest_draws', result: { draws: [{ date: '2026-12-30', numbers: [1, 2, 3, 4, 5, 6], powerball: 9 }] } }],
  ])('leads with the numbers (%s) and puts the sentence after them', (lead, data) => {
    render(<AskAnswerData answer="The sentence." data={data} />);
    const order = screen.getByText(lead).compareDocumentPosition(screen.getByText('The sentence.'));
    expect(order & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each([
    [38, 287, 'Within the normal range for luck, 32 to 55'],
    [30, 287, 'Below the usual 32 to 55, which still happens by luck now and then'],
    [56, 287, 'Above the usual 32 to 55, which still happens by luck now and then'],
    [3, 3, 'Above the usual 0 to 2, which still happens by luck now and then'],
  ])('says whether %i times in %i draws is normal luck', (times_drawn, draws_in_window, note) => {
    render(<AskAnswerData answer="It came up." data={{ tool: 'number_stats', result: { number: 7, draws_in_window, times_drawn,
      expected_if_random: 43, last_drawn: '2026-12-26', draws_since_last: 1, window: ['2024-01-03', '2026-12-30'] } }} />);
    expect(screen.getByText(note)).toBeInTheDocument();
  });

  it('says a ranking always has extremes, without the range for one number', () => {
    render(<AskAnswerData answer="8 is lowest." data={{ tool: 'top_numbers', result: { order: 'least', draws_in_window: 1915, numbers: [{ number: 8, times_drawn: 261 }] } }} />);
    expect(screen.getByText('Some numbers always come out lowest, even in a fair lottery')).toBeInTheDocument();
    expect(screen.queryByText(/range|usual/i)).not.toBeInTheDocument();
  });

  it('shows a plain sentence when no draws came back', () => {
    const { container } = render(<AskAnswerData answer="No draws yet." data={{ tool: 'latest_draws', result: { draws: [] } }} />);
    expect(container.firstElementChild).toBe(screen.getByText('No draws yet.'));
  });

  it('keeps a next question typed while the answer is on its way', async () => {
    let resolve!: (r: AskResult) => void;
    const ask = vi.fn(() => new Promise<AskResult>(r => { resolve = r; }));
    render(<AskBox ask={ask} />);
    await askAbout('first question');
    const input = screen.getByLabelText(/your question/i);
    await userEvent.clear(input);
    await userEvent.type(input, 'next question');
    resolve({ ok: true, answer: 'done', cached: false, data: null });
    await screen.findByText('done');
    expect(input).toHaveValue('next question');
  });

  it('scrolls the newest answer into view', async () => {
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function () { scrolled.push(this.textContent ?? ''); };
    try {
      const ask = vi.fn(async (q: string): Promise<AskResult> => ({ ok: true, answer: `re: ${q}`, cached: true, data: null }));
      render(<AskBox ask={ask} />);
      await askAbout('first question');
      await screen.findByText('re: first question');
      await askAbout('second question');
      await screen.findByText('re: second question');
      expect(scrolled[scrolled.length - 1]).toContain('re: second question');
    } finally {
      delete (Element.prototype as Partial<Element>).scrollIntoView;   // jsdom has none
    }
  });

  it('shows a loading state while waiting', async () => {
    let resolve!: (r: AskResult) => void;
    const ask = vi.fn(() => new Promise<AskResult>(r => { resolve = r; }));
    render(<AskBox ask={ask} />);
    await askAbout();
    expect(screen.getByRole('status')).toHaveTextContent(/looking it up.*about 10 seconds/i);
    resolve({ ok: true, answer: 'done', cached: true, data: null });
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  });

  it('shows the limit message from a 429', async () => {
    const ask = vi.fn(async (): Promise<AskResult> => ({ ok: false, kind: 'limit', message: "You've reached today's question limit." }));
    render(<AskBox ask={ask} />);
    await askAbout();
    expect(await screen.findByRole('alert')).toHaveTextContent(/question limit/i);
  });

  it('keeps the box and earlier answers after three unavailable replies in a row, and can ask again', async () => {
    const down: AskResult = { ok: false, kind: 'unavailable', message: 'The assistant is unavailable right now.' };
    const ask = vi.fn(async (): Promise<AskResult> => down)
      .mockResolvedValueOnce({ ok: true, answer: 'an earlier answer', cached: false, data: null });
    render(<AskBox ask={ask} />);
    await askAbout();
    await screen.findByText('an earlier answer');
    for (let i = 0; i < 3; i++) {
      await askAbout(' again');
      expect(await screen.findByRole('alert')).toHaveTextContent(/unavailable right now/i);
    }
    expect(screen.getByText('an earlier answer')).toBeInTheDocument();

    ask.mockResolvedValueOnce({ ok: true, answer: 'back again', cached: false, data: null });
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(await screen.findByText('back again')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('asks an example question in one tap', async () => {
    const ask = vi.fn(async (): Promise<AskResult> => ({ ok: true, answer: 'It was 1, 2, 3.', cached: true, data: null }));
    render(<AskBox ask={ask} />);
    await userEvent.click(screen.getByRole('button', { name: 'What was the latest draw?' }));
    expect(ask).toHaveBeenCalledWith('What was the latest draw?', expect.anything());
    expect(await screen.findByText('It was 1, 2, 3.')).toBeInTheDocument();
    expect(screen.getByLabelText(/your question/i)).toHaveValue('');
  });

  it('does not send questions shorter than three characters', async () => {
    const ask = vi.fn();
    render(<AskBox ask={ask} />);
    await userEvent.type(screen.getByLabelText(/your question/i), 'hi');
    expect(screen.getByRole('button', { name: /ask/i })).toBeDisabled();
    expect(ask).not.toHaveBeenCalled();
  });
});
