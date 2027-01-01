// Drives the LottoNz page the way a visitor does and writes proof to $OUT/<feature>/.
// Run through drive.sh, which sets WEB_URL, API_URL, OUT and PW_FROM.
// Usage (via drive.sh): drive.sh <feature> [<feature> ...]
//   features: ask ask-down ask-off latest-result bell-curve strategies strategies-offline manual-check
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';

const require = createRequire(process.env.PW_FROM || import.meta.url);
const { chromium } = require('playwright');
const { WEB_URL, API_URL, OUT } = process.env;
const TIMEOUT = 15_000;

function check(cond, msg) {
  if (!cond) throw new Error(`check failed: ${msg}`);
}

async function visible(locator, what) {
  await locator.first().waitFor({ state: 'visible', timeout: TIMEOUT }).catch(() => {
    throw new Error(`not visible: ${what}`);
  });
}

// Desktop (>=1024px) ticket rows: numbers then the powerball, as text.
// ponytail: CSS hook, the rows have no ARIA name or data attribute; add data-testid if this breaks.
async function desktopTickets(page) {
  const rows = page.locator('div.hidden.lg\\:block > div.rounded-xl');
  const out = [];
  for (const text of await rows.allInnerTexts()) {
    const nums = text.split(/\s+/).filter(t => /^\d+$/.test(t)).map(Number);
    out.push({ index: nums[0], main: nums.slice(1, 7), powerball: nums[7], text });
  }
  return out;
}

function validTicket(t) {
  return t.main.length === 6 && new Set(t.main).size === 6 &&
    t.main.every(n => n >= 1 && n <= 40) && t.powerball >= 1 && t.powerball <= 14;
}

// Same format as nzDate() in Frontend/src/utils.ts.
const nzDate = iso => new Date(`${iso}T00:00:00`).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: 'numeric' });

// Ask by pressing Enter in the box or tapping an example, and wait for the API's reply to that question.
async function ask(page, q, how) {
  const respP = page.waitForResponse(r => r.url().startsWith(`${API_URL}/ask?`), { timeout: TIMEOUT });
  const box = page.getByRole('region', { name: 'Ask the draws' });
  if (how === 'example') {
    await box.getByRole('button', { name: q, exact: true }).click();
  } else {
    await box.getByRole('textbox', { name: 'Your question about past draws' }).fill(q);
    if (how === 'enter') await page.keyboard.press('Enter');
    else await box.getByRole('button', { name: 'Ask', exact: true }).click();
  }
  const resp = await respP;
  check(new URL(resp.url()).searchParams.get('q') === q, `page sent "${q}"`);
  return { status: resp.status(), url: resp.url(), body: await resp.json() };
}

const features = {
  // The model is scripts/llm_stub.py; everything else (tools, cache, page) is real, so the
  // numbers in each card are checked against results.json, not against the stub's sentence.
  async ask(page, log, net) {
    const draws = await (await page.request.get(`${WEB_URL}/results.json`)).json();
    const latest = draws[0];
    const since = draws.filter(d => d.date >= '2024-01-01');
    const sevens = since.filter(d => d.numbers.includes(7));
    const counts = Array.from({ length: 40 }, (_, i) => draws.filter(d => d.numbers.includes(i + 1)).length);
    const combo = [3, 11, 19, 25, 33, 40];
    const comboHits = draws.filter(d => combo.every(n => d.numbers.includes(n)));
    // "about N by chance" on a card: 6 of 40 balls a draw. 0.1 of slack for rounding.
    const checkChance = (text, draws) => {
      const shown = Number(text.match(/about ([\d.]+)/)?.[1]);
      check(Math.abs(shown - draws * 6 / 40) <= 0.1, `card says about ${draws * 6 / 40} by chance, got ${shown}`);
    };
    const turns = page.getByRole('list', { name: 'Questions and answers' }).getByRole('listitem');

    // The newest answer comes first.
    const newest = turns.nth(0);

    // [example, what its card must say, worked out from results.json]
    const cases = [
      ['What was the latest draw?', text => {
        check(text.includes(nzDate(latest.date)), `card shows ${nzDate(latest.date)}`);
        check(text.includes([...latest.numbers, 'Powerball', latest.powerball].join(' ')), 'card shows the newest six numbers and Powerball');
      }],
      ['How often has 7 come up since 2024?', text => {
        check(text.includes(`${sevens.length} times in ${since.length} draws`), `card says ${sevens.length} times in ${since.length} draws`);
        checkChance(text, since.length);
        const range = text.match(/(Within|Below|Above) the (?:normal range for luck,|usual) (\d+) to (\d+)/);
        check(range, 'card says how the count compares with luck');
        const [low, high] = [Number(range[2]), Number(range[3])];
        check(low < since.length * 6 / 40 && since.length * 6 / 40 < high, `${low} to ${high} holds the count expected by chance`);
        check(range[1] === (sevens.length < low ? 'Below' : sevens.length > high ? 'Above' : 'Within'), `"${range[0]}" is right for ${sevens.length}`);
        check(text.includes(`Last drawn ${nzDate(sevens[0].date)}`), `card says last drawn ${nzDate(sevens[0].date)}`);
      }],
      ['What are the 5 least drawn numbers?', text => {
        check(text.includes(`Least drawn in ${draws.length} draws`), `card says least drawn in ${draws.length} draws`);
        checkChance(text, draws.length);
        const shown = [...text.matchAll(/(\d+) (\d+)×/g)].map(m => [Number(m[1]), Number(m[2])]);
        check(shown.length === 5 && new Set(shown.map(s => s[0])).size === 5, 'card shows 5 numbers');
        for (const [n, c] of shown) check(counts[n - 1] === c, `${n} was drawn ${counts[n - 1]} times, card says ${c}`);
        check(text.includes('Some numbers always come out lowest, even in a fair lottery'), 'card says a lowest number is normal');
        check(shown.map(s => s[1]).join() === [...counts].sort((a, b) => a - b).slice(0, 5).join(), 'they are the 5 lowest counts');
      }],
      ['Was 3 11 19 25 33 40 ever drawn?', text => {
        const want = comboHits.length ? `As a full set on ${comboHits.map(d => nzDate(d.date)).join(', ')}` : 'Never drawn';
        check(text.includes(want), want);
      }],
    ];
    for (const [q, checkCard] of cases) {
      let looking = false;
      const seen = visible(page.getByText(/Looking it up/), 'status').then(() => { looking = true; }, () => {});
      const r = await ask(page, q, 'example');
      if (!r.body.cached) { await seen; check(looking, 'page said "Looking it up" while waiting'); }   // a cached reply is too quick to see
      check(r.status === 200 && r.body.data, `API answered "${q}" with data`);
      await visible(newest.getByText(r.body.answer, { exact: true }), `answer to "${q}"`);
      // The card is everything but the question and the sentence.
      const card = (await newest.innerText()).replace(q, '').replace(r.body.answer, '').replace(/\s+/g, ' ').trim();
      log(`tap "${q}"`, `cached=${r.body.cached} card: ${card}`);
      checkCard(card);
      net.push(r);
    }
    check(await turns.count() === 4, 'all 4 answers stay on the page');

    const again = await ask(page, 'how often has 7 come up since 2024', 'enter');
    await visible(turns.nth(4), 'five answers');
    check((await newest.innerText()).includes('how often has 7 come up since 2024'), 'the newest answer is first');
    log('type the same question without capitals or ?, press Enter', `cached=${again.body.cached}`);
    check(again.body.cached === true, 'repeat question came from the cache');

    const guess = await ask(page, 'Which numbers will win on Saturday?', 'button');
    await visible(turns.nth(5), 'six answers');
    const text = (await newest.innerText()).replace(/\s+/g, ' ').trim();
    log('type a prediction question, press Ask', text);
    check(guess.body.data === null && text === `Which numbers will win on Saturday? ${guess.body.answer}`, 'answer without a lookup shows no card');
    check(await page.getByRole('textbox', { name: 'Your question about past draws' }).inputValue() === '', 'box is cleared after an answer');
  },

  async 'ask-down'(page, log) {
    const box = page.getByRole('region', { name: 'Ask the draws' });
    const unavailable = box.getByRole('alert').getByText('The assistant is unavailable right now.');
    const first = await ask(page, 'What was the latest draw?', 'example');
    await visible(box.getByText(first.body.answer, { exact: true }), 'an answer before the model fails');
    const q = 'Is the model down?';
    for (const n of [1, 2, 3]) {
      const r = await ask(page, q, 'button');
      check(r.status === 503, `API answered 503, got ${r.status} ${JSON.stringify(r.body)}`);
      await visible(unavailable, 'unavailable message');
      check(await box.getByRole('textbox').inputValue() === q, 'question stays in the box');
      check(await box.getByText(first.body.answer, { exact: true }).isVisible(), 'earlier answer stays');
      log(`failure ${n}`, 'message shown, question and earlier answer kept');
    }
    await ask(page, 'How often has 7 come up since 2024?', 'example');
    await unavailable.waitFor({ state: 'detached', timeout: TIMEOUT });
    await visible(box.getByRole('listitem').nth(1), 'two answers');
    log('ask again once the model answers', 'message gone, two answers');
  },

  // Needs a run launched with VERIFY_ASK=off.
  async 'ask-off'(page, log) {
    const n = await page.getByRole('region', { name: 'Ask the draws' }).count();
    log('open the page', `${n} Ask boxes`);
    check(n === 0, 'no Ask box (was this run launched with VERIFY_ASK=off?)');
    await visible(page.getByText('Weighted number generation based on historical data'), 'tagline without Ask');
  },

  async 'latest-result'(page, log) {
    const draws = await (await page.request.get(`${WEB_URL}/results.json`)).json();
    const latest = draws[0];
    log('results.json', `${draws.length} draws, newest ${latest.date} ${latest.numbers.join(' ')} PB ${latest.powerball}`);
    const card = page.getByRole('heading', { name: 'Latest Result' }).locator('xpath=../..');
    const text = await card.innerText();
    log('Latest Result card', text.replace(/\s+/g, ' '));
    check(text.includes(nzDate(latest.date)), `card shows newest date ${nzDate(latest.date)}`);
    const shown = text.replaceAll(nzDate(latest.date), '').split(/\s+/).filter(t => /^\d+$/.test(t)).map(Number);
    for (const n of [...latest.numbers, latest.powerball]) check(shown.includes(n), `card shows ${n}`);
    check(text.includes(`Based on ${draws.length} historical draws`), `card counts ${draws.length} draws`);
  },

  async 'bell-curve'(page, log) {
    await page.getByRole('button', { name: 'More tickets' }).click();
    await page.getByRole('button', { name: 'More tickets' }).click();
    const count = await page.getByRole('textbox', { name: 'Number of tickets' }).inputValue();
    log('click More tickets x2', `Number of tickets = ${count}`);
    check(count === '3', 'ticket count is 3');
    await page.getByRole('button', { name: 'Generate 3 Tickets' }).click();
    await visible(page.getByText('3 Tickets', { exact: true }), '3 Tickets label');
    const tickets = await desktopTickets(page);
    log('Generate 3 Tickets', JSON.stringify(tickets.map(t => [t.main, t.powerball])));
    check(tickets.length === 3, '3 ticket rows');
    for (const t of tickets) check(validTicket(t), `ticket ${t.text} is 6 unique 1-40 + PB 1-14`);
  },

  async strategies(page, log, net) {
    await page.getByRole('button', { name: 'Strategies', exact: true }).click();
    await page.getByRole('button', { name: /Least drawn/ }).click();
    await visible(page.getByText('2 strategies selected'), '2 strategies selected');
    log('Strategies tab, add Least drawn', '2 strategies selected');
    const respP = page.waitForResponse(r => r.url().startsWith(`${API_URL}/predict/strategies/weighted`), { timeout: TIMEOUT });
    await page.getByRole('button', { name: 'Generate 2 Tickets' }).click();
    const resp = await respP;
    const doc = await resp.json();
    const url = new URL(resp.url());
    log('Generate 2 Tickets -> API', `${resp.status()} ${url.pathname}${url.search}`);
    check(resp.status() === 200, 'API answered 200');
    check(url.searchParams.get('strategies') === 'burst_volatility,mean_reversion', 'sent the 2 selected strategies');
    await visible(page.getByText('2 Tickets', { exact: true }), '2 Tickets label');
    const tickets = await desktopTickets(page);
    log('tickets on page', JSON.stringify(tickets.map(t => [t.main, t.powerball])));
    log('sets from API', JSON.stringify(doc.sets.map(s => [s.strategy, s.main_numbers, s.powerball])));
    check(tickets.length === 2, '2 ticket rows');
    doc.sets.forEach((s, i) => {
      check(JSON.stringify(tickets[i].main) === JSON.stringify(s.main_numbers) && tickets[i].powerball === s.powerball,
        `ticket ${i + 1} matches API set ${s.strategy}`);
    });
    ['streaky', 'least drawn'].forEach((label, i) => check(tickets[i].text.toLowerCase().includes(label), `ticket ${i + 1} is labelled ${label}`));
    check(await page.getByText(/offline mode/i).count() === 0, 'no offline notice');
    net.push({ url: resp.url(), status: resp.status(), body: doc });
  },

  // The API is a separate service; failing its requests at the network edge is the
  // same thing a visitor sees when lottonz-api is down.
  async 'strategies-offline'(page, log) {
    await page.route(`${API_URL}/predict/**`, r => r.abort('connectionrefused'));
    await page.getByRole('button', { name: 'Strategies', exact: true }).click();
    await page.getByRole('button', { name: 'Generate', exact: true }).click();
    await visible(page.getByText('Offline mode: showing locally generated numbers.'), 'offline notice');
    await visible(page.getByText('Your ticket'), 'Your ticket');
    const tickets = await desktopTickets(page);
    log('API refused, Generate', `offline notice shown, ${JSON.stringify(tickets.map(t => [t.main, t.powerball]))}`);
    check(tickets.length === 1 && validTicket(tickets[0]), 'one valid local ticket');
  },

  async 'manual-check'(page, log) {
    const draws = await (await page.request.get(`${WEB_URL}/results.json`)).json();
    const seen = new Set(draws.map(d => [...d.numbers].sort((a, b) => a - b).join(',')));
    let fresh = null;   // a combination that has never been drawn
    for (let a = 1; !fresh; a++) { const c = [a, a + 1, a + 2, a + 3, a + 4, a + 5]; if (!seen.has(c.join(','))) fresh = c; }
    const latest = draws[0];
    const cases = [
      [latest.numbers.join(', '), `Exact duplicate found in the dataset on ${nzDate(latest.date)}.`],
      [fresh.join(' '), 'No exact duplicate found in the historical dataset.'],
      ['3 7 12', 'Enter exactly 6 whole numbers separated by commas or spaces.'],
      ['5 5 12 18 24 31', 'Your selection has duplicate numbers. Please enter 6 unique numbers.'],
      ['3 7 12 18 24 41', 'Numbers must be between 1 and 40.'],
    ];
    const box = page.getByRole('textbox', { name: 'Six numbers to check' });
    for (const [input, want] of cases) {
      await box.fill(input);
      await page.getByRole('button', { name: 'Check Against Dataset' }).click();
      await visible(page.getByText(want, { exact: true }), want);
      log(`check "${input}"`, want);
    }
  },
};

async function open(page) {
  await page.goto(WEB_URL);
  await visible(page.getByRole('heading', { name: 'Latest Result' }), 'Latest Result heading');
  const accept = page.getByRole('button', { name: 'OK', exact: true });
  if (await accept.isVisible()) await accept.click();   // the cookie notice, as a visitor dismisses it
}

const names = process.argv.slice(2);
if (!names.length || names.some(n => !features[n])) {
  console.error(`usage: drive.sh <feature>...  features: ${Object.keys(features).join(' ')}`);
  process.exit(2);
}

const browser = await chromium.launch({ executablePath: process.env.VERIFY_CHROMIUM || undefined });
let failed = 0;
for (const name of names) {
  const dir = `${OUT}/${name}`;
  mkdirSync(dir, { recursive: true });
  const steps = [];
  const log = (action, observed) => { steps.push({ action, observed }); console.log(`[${name}] ${action} -> ${observed}`); };
  const consoleErrors = [], net = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on('console', m => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('requestfailed', r => consoleErrors.push(`requestfailed ${r.url()} ${r.failure()?.errorText}`));
  let error = null;
  try {
    await open(page);
    await page.screenshot({ path: `${dir}/before-1280.png`, fullPage: true });
    await features[name](page, log, net);
  } catch (e) {
    error = String(e?.message || e);
    console.error(`[${name}] FAIL ${error}`);
    failed++;
  }
  await page.screenshot({ path: `${dir}/after-1280.png`, fullPage: true }).catch(() => {});
  writeFileSync(`${dir}/after.aria.txt`, await page.locator('body').ariaSnapshot().catch(e => String(e)));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${dir}/after-390.png`, fullPage: true }).catch(() => {});
  writeFileSync(`${dir}/result.json`, JSON.stringify({
    feature: name, pass: !error, error, web: WEB_URL, api: API_URL, at: new Date().toISOString(),
    steps, api_responses: net, console_errors: consoleErrors,
  }, null, 2));
  console.log(`[${name}] ${error ? "FAIL" : "PASS"}  evidence: ${process.env.OUT_HOST || OUT}/${name}`);
  await ctx.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
