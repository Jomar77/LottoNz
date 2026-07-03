# SEO / GEO Action Plan — steps only you can do

The code side (meta tags, JSON-LD, crawlable fallback content, robots.txt,
llms.txt, sitemap stamping, OG image) is done on `feat/seo-geo-visibility`.
The items below need a human — accounts, verifications, and ongoing habits.
Ordered by impact; items 1–4 take about an hour total.

## 1. Google Search Console (highest impact, do first)

1. Go to https://search.google.com/search-console and add a property for
   `https://lottonz.jncrd.dev`.
2. Verify ownership. Easiest routes:
   - **DNS TXT record** on `jncrd.dev` (verifies the whole domain), or
   - **HTML meta tag** — Google gives you a `<meta name="google-site-verification" ...>`
     tag; add it to `Frontend/index.html` `<head>` and redeploy.
3. Submit the sitemap: Sitemaps → enter `sitemap.xml` → Submit.
4. Use **URL Inspection** on `https://lottonz.jncrd.dev/` → "Request indexing".
5. After a few days, check Coverage and the "View crawled page" HTML —
   confirm Google sees the static fallback content, not an empty page.

## 2. Bing Webmaster Tools (feeds ChatGPT search)

1. Go to https://www.bing.com/webmasters and sign in.
2. Use **"Import from Google Search Console"** — one click after step 1 is done.
3. Confirm the sitemap imported; if not, submit `https://lottonz.jncrd.dev/sitemap.xml`.

Bing's index feeds ChatGPT's search mode, so this directly serves the GEO goal.

## 3. Validate the deployed markup (after this branch deploys)

- **Rich results**: https://search.google.com/test/rich-results → enter the URL.
  Expect WebSite/WebApplication/FAQPage detected, zero errors.
- **Schema validator**: https://validator.schema.org → same check.
- **Social cards**: paste the URL into https://www.opengraph.xyz (or X's card
  validator and LinkedIn Post Inspector). Confirm the OG image renders.
  If a scraper cached an old version, use its "re-scrape" button.

## 4. Replace the placeholder OG image (optional but recommended)

`Frontend/public/og-image.png` is a generated placeholder (1200×630, brand +
sample balls). It works, but a designed asset converts better in shares.
Keep the exact filename and dimensions and no code changes are needed.

## 5. Off-site visibility (ongoing, the real ranking lever)

Backlinks and mentions matter more than any on-page change. Realistic options
for a niche NZ stats tool:

- **Directories / communities**: AlternativeTo, free-tool aggregators,
  Product Hunt (frame as "statistics explorer", not a gambling aid).
- **NZ communities**: r/newzealand and NZ Discord/forums — share the
  *statistics* angle (draw history explorer, "has my combination ever won?").
  Follow each community's self-promotion rules; post as a maker, not an ad.
- **Content angle**: the dataset itself is link-worthy. A short annual post
  like "What 1,800+ NZ Lotto draws show about number frequency" gives
  bloggers/journalists something citable — citations are what AI engines lift.
- **GitHub**: if the repo (or a data subset) can be public, a well-written
  README with the live link earns a quality backlink and AI-crawler surface.

When describing the site anywhere, use the exact phrases you want to rank
for: **"NZ Lotto number generator"**, **"New Zealand Lotto statistics"**.

## 6. Decisions you own (defaults already applied — change any time)

- **AI crawler stance**: robots.txt currently *allows* all AI bots (GPTBot,
  ClaudeBot, PerplexityBot, Google-Extended, …). Rationale: citations in AI
  answers are the discovery channel, and blocking measurably cuts traffic
  without reducing citations. If you later object to model *training* on the
  content, block `GPTBot`, `ClaudeBot`, `Google-Extended`, `CCBot` but keep
  `OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot`, `ChatGPT-User`
  (search/citation bots).
- **Monetization warning**: if you ever add AdSense/ads, gambling-adjacent
  policy is strict and volatile — review policy before enabling, and expect
  scrutiny of the word "Lotto".

## 7. Maintenance habits

- SEO copy says "1,800+ draws" (deliberately durable — an exact count would
  go stale on every data refresh). Revisit the phrasing when the dataset
  passes 1,900.
- `refresh_data.py` now restamps the sitemap `<lastmod>` automatically; no
  action needed there.
- Strategy copy in the `#seo-fallback` block is test-enforced against
  `STRATEGY_COPY` in `App.tsx` (`seoFallback.test.ts`) — if you edit one,
  the suite fails until the other matches.

## 8. Known tradeoffs (reviewed and accepted)

- On slow connections there can be a brief flash of the unstyled fallback
  content before React mounts and removes it. Accepted: it doubles as a
  graceful page when JavaScript fails entirely, and hiding it with CSS
  would edge toward cloaking.
- Every URL path returns the homepage with HTTP 200 (SPA rewrite). The
  canonical tag and single-URL sitemap mitigate duplicate-content risk;
  fine at this scale.
- `Google-Extended` in robots.txt governs Gemini *training* only — allowing
  it doesn't affect Google Search ranking either way.
