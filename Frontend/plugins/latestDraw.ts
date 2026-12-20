/**
 * Puts the latest draw into index.html's crawler fallback at build time (#71),
 * so a page fetched without JavaScript shows the numbers too. The page copy is
 * already in that fallback; React removes it on mount, so users never see it.
 */
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

export const LATEST_DRAW_MARKER = '<!-- latest-draw -->';

interface Draw {
  date: string;
  numbers: number[];
  powerball: number;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

const isBall = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0 && (n as number) < 100;

function isDraw(d: Draw): boolean {
  if (!d || typeof d.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return false;
  const month = Number(d.date.slice(5, 7));
  return month >= 1 && month <= 12 && Array.isArray(d.numbers)
    && d.numbers.length > 0 && d.numbers.every(isBall) && isBall(d.powerball);
}

export function latestDrawHtml(draws: Draw[]): string {
  if (!Array.isArray(draws)) return '';
  const latest = draws.filter(isDraw).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!latest) return '';
  const [y, m, d] = latest.date.split('-').map(Number);
  return `<h2>Latest NZ Lotto result</h2>
      <p>Draw of ${d} ${MONTHS[m - 1]} ${y}: ${latest.numbers.join(', ')}. Powerball ${latest.powerball}.</p>`;
}

export function injectLatestDraw(html: string, draws: Draw[]): string {
  return html.replace(LATEST_DRAW_MARKER, latestDrawHtml(draws));
}

export function latestDrawPlugin(resultsPath: string): Plugin {
  return {
    name: 'latest-draw',
    transformIndexHtml(html) {
      return injectLatestDraw(html, JSON.parse(readFileSync(resultsPath, 'utf8')));
    },
  };
}
