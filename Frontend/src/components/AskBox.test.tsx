// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { AskBox } from './AskBox';
import type { AskResult } from '../dataService';

afterEach(cleanup);

const askAbout = async (text = 'latest draw?') => {
  await userEvent.type(screen.getByLabelText(/your question/i), text);
  await userEvent.click(screen.getByRole('button', { name: /ask/i }));
};

describe('AskBox', () => {
  it('shows the answer', async () => {
    const ask = vi.fn(async (): Promise<AskResult> => ({ ok: true, answer: 'The latest draw was 2, 7, 21.', cached: false }));
    render(<AskBox ask={ask} />);
    await askAbout();
    expect(await screen.findByText('The latest draw was 2, 7, 21.')).toBeInTheDocument();
    expect(ask).toHaveBeenCalledWith('latest draw?', expect.anything());
  });

  it('shows a loading state while waiting', async () => {
    let resolve!: (r: AskResult) => void;
    const ask = vi.fn(() => new Promise<AskResult>(r => { resolve = r; }));
    render(<AskBox ask={ask} />);
    await askAbout();
    expect(screen.getByRole('status')).toHaveTextContent(/looking it up.*about 10 seconds/i);
    resolve({ ok: true, answer: 'done', cached: true });
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  });

  it('shows the limit message from a 429', async () => {
    const ask = vi.fn(async (): Promise<AskResult> => ({ ok: false, kind: 'limit', message: "You've reached today's question limit." }));
    render(<AskBox ask={ask} />);
    await askAbout();
    expect(await screen.findByRole('alert')).toHaveTextContent(/question limit/i);
  });

  it('hides itself after three unavailable answers in a row', async () => {
    const ask = vi.fn(async (): Promise<AskResult> => ({ ok: false, kind: 'unavailable', message: 'off' }));
    render(<AskBox ask={ask} />);
    for (let i = 0; i < 2; i++) {
      await askAbout(' again');
      expect(await screen.findByRole('alert')).toBeInTheDocument();
    }
    await askAbout(' again');
    await waitFor(() => expect(screen.queryByLabelText(/ask the draws/i)).not.toBeInTheDocument());
  });

  it('asks an example question in one tap', async () => {
    const ask = vi.fn(async (): Promise<AskResult> => ({ ok: true, answer: 'It was 1, 2, 3.', cached: true }));
    render(<AskBox ask={ask} />);
    await userEvent.click(screen.getByRole('button', { name: 'What was the latest draw?' }));
    expect(ask).toHaveBeenCalledWith('What was the latest draw?', expect.anything());
    expect(screen.getByLabelText(/your question/i)).toHaveValue('What was the latest draw?');
    expect(await screen.findByText('It was 1, 2, 3.')).toBeInTheDocument();
  });

  it('does not send questions shorter than three characters', async () => {
    const ask = vi.fn();
    render(<AskBox ask={ask} />);
    await userEvent.type(screen.getByLabelText(/your question/i), 'hi');
    expect(screen.getByRole('button', { name: /ask/i })).toBeDisabled();
    expect(ask).not.toHaveBeenCalled();
  });
});
