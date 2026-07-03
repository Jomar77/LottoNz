// @vitest-environment jsdom
/**
 * Tests for the static #seo-fallback block (crawlable content for non-JS
 * crawlers) and its removal once React has mounted.
 */

import { describe, it, expect } from 'vitest';
import { removeSeoFallback } from './seo';
import indexHtml from '../index.html?raw';
import mainSrc from './main.tsx?raw';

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

describe('main.tsx wiring', () => {
  it('imports and calls removeSeoFallback after render', () => {
    expect(mainSrc).toMatch(/import\s+\{\s*removeSeoFallback\s*\}\s+from\s+'\.\/seo'/);
    const renderPos = mainSrc.indexOf('.render(');
    const callPos = mainSrc.indexOf('removeSeoFallback()');
    expect(callPos).toBeGreaterThan(renderPos);
  });
});
