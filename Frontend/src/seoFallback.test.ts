// @vitest-environment jsdom
/**
 * Tests for the static #seo-fallback block (crawlable content for non-JS
 * crawlers) and its removal once React has mounted.
 */

import { describe, it, expect } from 'vitest';
import { removeSeoFallback } from './seo';
import { STRATEGY_COPY } from './App';
import indexHtml from '../index.html?raw';
import mainSrc from './main.tsx?raw';
import appSrc from './App.tsx?raw';

/** Collapse whitespace and unify hyphen/en/em dashes so copy comparisons
 * don't fail on typographic differences between JSX and static HTML. */
const normalize = (s: string) => s.replace(/[‐-―—–-]+/g, '-').replace(/\s+/g, ' ');

describe('index.html — static #seo-fallback content', () => {
  it('has a #seo-fallback div outside #root', () => {
    const rootPos = indexHtml.indexOf('<div id="root">');
    const fallbackPos = indexHtml.indexOf('<div id="seo-fallback">');
    expect(rootPos).toBeGreaterThan(-1);
    expect(fallbackPos).toBeGreaterThan(rootPos);
  });

  it('contains an h1 with the app name and value proposition', () => {
    expect(indexHtml).toMatch(
      /<h1>LottoNz Smart Picker[^<]*NZ Lotto Number Generator<\/h1>/,
    );
  });

  it('names all five strategies', () => {
    for (const name of [
      'Hot Bursts',
      'Sleeping Giants',
      'Recent Momentum',
      'Balanced Mix',
      'Side Lean',
    ]) {
      expect(indexHtml).toContain(name);
    }
  });

  it('mirrors every strategy description from App.tsx (copy must not drift)', () => {
    const haystack = normalize(indexHtml);
    for (const { name, desc } of Object.values(STRATEGY_COPY)) {
      expect(haystack).toContain(normalize(name));
      expect(haystack).toContain(normalize(desc));
    }
  });

  it('carries the non-affiliation disclaimer', () => {
    expect(indexHtml.replace(/\s+/g, ' ')).toContain(
      'not affiliated with Lotto NZ',
    );
  });

  it('states that draws are independent (responsible-gambling framing)', () => {
    expect(indexHtml.toLowerCase()).toContain('statistically independent');
  });
});

describe('removeSeoFallback', () => {
  it('removes the #seo-fallback element when present', () => {
    document.body.innerHTML =
      '<div id="root"></div><div id="seo-fallback"><h1>x</h1></div>';
    removeSeoFallback();
    expect(document.getElementById('seo-fallback')).toBeNull();
    expect(document.getElementById('root')).not.toBeNull();
  });

  it('is a no-op when the element is absent', () => {
    document.body.innerHTML = '<div id="root"></div>';
    expect(() => removeSeoFallback()).not.toThrow();
  });
});

describe('App.tsx — human-facing disclaimer', () => {
  it('shows the non-affiliation and no-odds-improvement disclaimer to real users, not just crawlers', () => {
    const src = normalize(appSrc);
    expect(src).toContain('not affiliated with Lotto NZ');
    expect(src.toLowerCase()).toContain('does not improve');
  });
});

describe('main.tsx wiring', () => {
  it('imports and calls removeSeoFallback after render', () => {
    expect(mainSrc).toMatch(/import\s+\{\s*removeSeoFallback\s*\}\s+from\s+'\.\/seo'/);
    const renderPos = mainSrc.indexOf('.render(');
    const callPos = mainSrc.indexOf('removeSeoFallback()');
    expect(callPos).toBeGreaterThan(renderPos);
  });
});
