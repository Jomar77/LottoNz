import { describe, it, expect, afterEach, vi } from 'vitest';
import { askQuestion } from './dataService';

afterEach(() => vi.unstubAllGlobals());

const respond = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));

describe('askQuestion', () => {
  it('returns the answer on 200', async () => {
    respond(200, { answer: 'Seven came up 88 times.', cached: true });
    expect(await askQuestion('7 since 2020?')).toEqual({ ok: true, answer: 'Seven came up 88 times.', cached: true, data: null });
  });

  it('passes the numbers behind the answer through, and drops a shape it does not know', async () => {
    const data = { tool: 'combo_lookup', result: { numbers: [1, 2, 3, 4, 5, 6], ever_drawn: false, dates: [] } };
    respond(200, { answer: 'No.', cached: false, data });
    expect(await askQuestion('1 2 3 4 5 6?')).toMatchObject({ ok: true, data });
    respond(200, { answer: 'No.', cached: false, data: { tool: 'combo_lookup', result: { numbers: 'x' } } });
    expect(await askQuestion('1 2 3 4 5 6?')).toMatchObject({ ok: true, data: null });
    respond(200, { answer: 'No.', cached: false, data: { tool: 'powerball_stats', result: {} } });
    expect(await askQuestion('pb?')).toMatchObject({ ok: true, data: null });
  });

  it('sends the question as q', async () => {
    respond(200, { answer: 'a', cached: false });
    await askQuestion('latest draw?');
    const url = String(vi.mocked(fetch).mock.calls[0][0]);
    expect(url).toContain('/ask?q=latest+draw%3F');
  });

  it('maps 429 to limit with the server message', async () => {
    respond(429, { detail: "You've reached today's question limit." });
    expect(await askQuestion('q?!')).toMatchObject({ ok: false, kind: 'limit' });
  });

  it('maps a busy 503 to busy and other 503s to unavailable', async () => {
    respond(503, { detail: 'Busy right now. Try again in a minute.' });
    expect(await askQuestion('q?!')).toMatchObject({ ok: false, kind: 'busy' });
    respond(503, { detail: 'The assistant is switched off for now.' });
    expect(await askQuestion('q?!')).toMatchObject({ ok: false, kind: 'unavailable' });
  });

  it('never throws on a network error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network down'); }));
    expect(await askQuestion('q?!')).toMatchObject({ ok: false, kind: 'network' });
  });
});
