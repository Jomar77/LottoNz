/**
 * SEO/GEO static-markup tests.
 *
 * These assert on the raw files served to non-JS crawlers (index.html,
 * robots.txt, llms.txt, sitemap.xml) — AI crawlers (GPTBot, ClaudeBot,
 * PerplexityBot) and social scrapers never execute JavaScript, so anything
 * not present in these files is invisible to them.
 */

import { describe, it, expect } from 'vitest';
import indexHtml from '../index.html?raw';
import robotsTxt from '../public/robots.txt?raw';
import llmsTxt from '../public/llms.txt?raw';
import sitemap from '../public/sitemap.xml?raw';

/** Extract content of a <meta> tag by property= or name= attribute. */
function metaContent(html: string, attr: 'property' | 'name', key: string): string | null {
  const re = new RegExp(
    `<meta\\s+(?:[^>]*?\\s)?${attr}="${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*?content="([^"]*)"|` +
      `<meta\\s+(?:[^>]*?\\s)?content="([^"]*)"[^>]*?${attr}="${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`,
    'is',
  );
  const m = html.match(re);
  return m ? (m[1] ?? m[2]) : null;
}

describe('index.html head — primary meta', () => {
  it('has a title containing the value proposition', () => {
    const m = indexHtml.match(/<title>([^<]*)<\/title>/i);
    expect(m).not.toBeNull();
    expect(m![1]).toContain('LottoNz Smart Picker');
    expect(m![1]).toContain('NZ Lotto Number Generator');
  });

  it('has a robots meta allowing indexing', () => {
    const robots = metaContent(indexHtml, 'name', 'robots');
    expect(robots).toContain('index');
    expect(robots).toContain('follow');
  });

  it('keeps the canonical URL', () => {
    expect(indexHtml).toMatch(
      /<link\s+rel="canonical"\s+href="https:\/\/lottonz\.jncrd\.dev"?/,
    );
  });

  it('declares the favicon with the correct PNG mime type', () => {
    expect(indexHtml).not.toContain('type="image/svg+xml" href="/icons8.png"');
    expect(indexHtml).toMatch(/<link\s+rel="icon"\s+type="image\/png"\s+href="\/icons8\.png"/);
  });
});

describe('index.html head — Open Graph', () => {
  it.each([
    ['og:type', 'website'],
    ['og:site_name', 'LottoNz Smart Picker'],
    ['og:url', 'https://lottonz.jncrd.dev/'],
    ['og:image', 'https://lottonz.jncrd.dev/og-image.png'],
    ['og:image:width', '1200'],
    ['og:image:height', '630'],
    ['og:locale', 'en_NZ'],
  ])('%s = %s', (prop, expected) => {
    expect(metaContent(indexHtml, 'property', prop)).toBe(expected);
  });

  it('has non-empty og:title and og:description', () => {
    expect(metaContent(indexHtml, 'property', 'og:title')).toContain('NZ Lotto');
    expect(metaContent(indexHtml, 'property', 'og:description')).toBeTruthy();
  });
});

describe('index.html head — Twitter card', () => {
  it('uses summary_large_image (required for X previews)', () => {
    expect(metaContent(indexHtml, 'name', 'twitter:card')).toBe('summary_large_image');
  });

  it.each(['twitter:title', 'twitter:description', 'twitter:image'])(
    'has %s',
    (name) => {
      expect(metaContent(indexHtml, 'name', name)).toBeTruthy();
    },
  );
});

describe('index.html — JSON-LD structured data', () => {
  const extractJsonLd = (): unknown => {
    const m = indexHtml.match(
      /<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/i,
    );
    expect(m, 'JSON-LD script tag missing').not.toBeNull();
    return JSON.parse(m![1]);
  };

  it('parses as valid JSON with an @graph', () => {
    const doc = extractJsonLd() as Record<string, unknown>;
    expect(doc['@context']).toBe('https://schema.org');
    expect(Array.isArray(doc['@graph'])).toBe(true);
  });

  it('contains WebSite, WebApplication, and FAQPage nodes', () => {
    const doc = extractJsonLd() as { '@graph': Array<{ '@type': string }> };
    const types = doc['@graph'].map((n) => n['@type']);
    expect(types).toContain('WebSite');
    expect(types).toContain('WebApplication');
    expect(types).toContain('FAQPage');
  });

  it('WebApplication is free and browser-based', () => {
    const doc = extractJsonLd() as { '@graph': Array<Record<string, unknown>> };
    const app = doc['@graph'].find((n) => n['@type'] === 'WebApplication')!;
    expect(app.isAccessibleForFree).toBe(true);
    expect((app.offers as Record<string, unknown>).price).toBe('0');
  });

  it('FAQPage includes the responsible-gambling answer (draws are independent)', () => {
    const doc = extractJsonLd() as {
      '@graph': Array<{ '@type': string; mainEntity?: Array<{ acceptedAnswer: { text: string } }> }>;
    };
    const faq = doc['@graph'].find((n) => n['@type'] === 'FAQPage')!;
    expect(faq.mainEntity!.length).toBeGreaterThanOrEqual(4);
    const answers = faq.mainEntity!.map((q) => q.acceptedAnswer.text).join(' ');
    expect(answers).toContain('statistically independent');
  });
});

describe('index.html — URL and freshness consistency', () => {
  it('canonical carries the trailing slash, agreeing with og:url, sitemap and JSON-LD', () => {
    const m = indexHtml.match(/<link\s+rel="canonical"\s+href="([^"]*)"/i);
    expect(m).not.toBeNull();
    expect(m![1]).toBe('https://lottonz.jncrd.dev/');
  });

  it('does not hardcode an exact draw count that goes stale on refresh', () => {
    // The dataset grows ~2 draws/week; committed SEO copy must not pin it.
    expect(indexHtml).not.toContain('1,874');
    expect(indexHtml).toContain('1,800+');
  });
});

describe('robots.txt — AI crawler stance', () => {

  it('allows all user agents', () => {
    expect(robotsTxt).toMatch(/User-agent: \*\r?\nAllow: \//);
  });

  it.each([
    'GPTBot',
    'OAI-SearchBot',
    'ChatGPT-User',
    'ClaudeBot',
    'Claude-SearchBot',
    'PerplexityBot',
    'Google-Extended',
  ])('explicitly allows %s', (bot) => {
    expect(robotsTxt).toMatch(new RegExp(`User-agent: ${bot}\\r?\\nAllow: /`));
  });

  it('points at the sitemap', () => {
    expect(robotsTxt).toContain('Sitemap: https://lottonz.jncrd.dev/sitemap.xml');
  });
});

describe('llms.txt — AI curation file', () => {

  it('starts with the site name as an H1', () => {
    expect(llmsTxt.startsWith('# LottoNz Smart Picker')).toBe(true);
  });

  it('does not hardcode an exact draw count that goes stale on refresh', () => {
    expect(llmsTxt).not.toContain('1,874');
  });

  it('describes the five strategies and the disclaimer', () => {
    for (const s of ['Hot Bursts', 'Sleeping Giants', 'Recent Momentum', 'Balanced Mix', 'Side Lean']) {
      expect(llmsTxt).toContain(s);
    }
    expect(llmsTxt).toContain('does not predict');
  });

  it('links the canonical URL', () => {
    expect(llmsTxt).toContain('https://lottonz.jncrd.dev/');
  });
});

describe('sitemap.xml', () => {

  it('has a well-formed lastmod date', () => {
    expect(sitemap).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
  });

  it('lists the canonical root URL', () => {
    expect(sitemap).toContain('<loc>https://lottonz.jncrd.dev/</loc>');
  });
});

describe('static copy matches the app', () => {
  it.each([['index.html', indexHtml], ['llms.txt', llmsTxt]])('%s covers asking and the 1-14 Powerball', (_name, text) => {
    expect(text).toMatch(/ask the draws/i);
    expect(text).toMatch(/Powerball\s+1–14/);
  });

  it('the search description leads with asking', () => {
    expect(metaContent(indexHtml, 'name', 'description')).toMatch(/^ask about/i);
  });
});
