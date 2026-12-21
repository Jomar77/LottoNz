import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { latestDrawHtml, injectLatestDraw, LATEST_DRAW_MARKER } from './latestDraw';

const draws = [
  { date: '2026-06-27', numbers: [2, 7, 21, 24, 29, 37], powerball: 10 },
  { date: '2026-06-24', numbers: [1, 2, 3, 4, 5, 6], powerball: 1 },
];

describe('latestDrawHtml', () => {
  it('shows the newest draw, its numbers and Powerball', () => {
    const html = latestDrawHtml(draws);
    expect(html).toContain('<h2>Latest NZ Lotto result</h2>');
    expect(html).toContain('27 June 2026');
    expect(html).toContain('2, 7, 21, 24, 29, 37');
    expect(html).toContain('Powerball 10');
    expect(html).not.toContain('24 June');
  });

  it('picks the newest date even if the list is not sorted', () => {
    expect(latestDrawHtml([...draws].reverse())).toContain('27 June 2026');
  });

  it('writes nothing for an empty or malformed list', () => {
    expect(latestDrawHtml([])).toBe('');
    expect(latestDrawHtml([{ date: '<script>', numbers: [1], powerball: 2 }])).toBe('');
    expect(latestDrawHtml([{ date: '2026-06-27', numbers: ['<b>' as unknown as number], powerball: 2 }])).toBe('');
    expect(latestDrawHtml([{ date: '2026-13-01', numbers: [1], powerball: 2 }])).toBe('');
    expect(latestDrawHtml([null as unknown as { date: string; numbers: number[]; powerball: number }])).toBe('');
    expect(latestDrawHtml({} as unknown as [])).toBe('');
  });
});

describe('injectLatestDraw', () => {
  it('replaces the marker in the page with the latest draw', () => {
    const out = injectLatestDraw(`<div id="seo-fallback">${LATEST_DRAW_MARKER}</div>`, draws);
    expect(out).toContain('2, 7, 21, 24, 29, 37');
    expect(out).not.toContain(LATEST_DRAW_MARKER);
  });

  it('index.html has the marker once, inside the crawler fallback', () => {
    const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    expect(page.split(LATEST_DRAW_MARKER)).toHaveLength(2);
    const fallback = page.slice(page.indexOf('<div id="seo-fallback">'));
    expect(fallback).toContain(LATEST_DRAW_MARKER);
  });
});
