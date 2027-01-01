import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// The live strategy API, mocked at the network layer.
const API = '**/predict/strategies/weighted**';

function weightedDoc(strategies: string[]) {
  return {
    draw_reference: 1,
    generated_at: '2026-12-14T00:00:00Z',
    sets: strategies.map((strategy, i) => ({
      id: i + 1,
      strategy,
      main_numbers: [2, 5, 7, 11, 28, 35],
      powerball: 3,
      rationale: 'Mocked.',
      constraint_satisfied: true,
    })),
    metadata: {
      total_draws_analyzed: 100,
      date_range: 'mocked',
      uniformity_confirmed: true,
      chi_square_p_main: 0.5,
      chi_square_p_powerball: 0.5,
      applied_filters: { date_from: null, lean: 'middle', spread: 'wide', consecutive: true, enforcement: 'active' },
    },
  };
}

async function open(page: Page) {
  await page.addInitScript(() => localStorage.setItem('lotto_gdpr_dismissed', 'true'));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Latest Result' })).toBeVisible();
}

test('Bell Curve generates a ticket without the API', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Generate', exact: true }).click();
  await expect(page.getByText('Your ticket')).toBeVisible();
});

test('Strategies sends a 2-of-5 subset to a healthy API', async ({ page }) => {
  let sent: string | null = null;
  await page.route(API, route => {
    sent = new URL(route.request().url()).searchParams.get('strategies');
    return route.fulfill({ json: weightedDoc(sent!.split(',')) });
  });
  await open(page);
  await page.getByRole('button', { name: 'Strategies', exact: true }).click();
  await page.getByRole('button', { name: /Least drawn/ }).click();
  await expect(page.getByText('2 strategies selected')).toBeVisible();

  await page.getByRole('button', { name: 'Generate 2 Tickets' }).click();
  await expect(page.getByText('2 Tickets', { exact: true })).toBeVisible();
  expect(sent).toBe('burst_volatility,mean_reversion');
  await expect(page.getByText(/offline mode/i)).toHaveCount(0);
});

test('Strategies falls back to local tickets when the API returns 500', async ({ page }) => {
  await page.route(API, route => route.fulfill({ status: 500, json: { error: 'boom' } }));
  await open(page);
  await page.getByRole('button', { name: 'Strategies', exact: true }).click();
  await page.getByRole('button', { name: 'Generate', exact: true }).click();
  await expect(page.getByText('Offline mode: showing locally generated numbers.')).toBeVisible();
  await expect(page.getByText('Your ticket')).toBeVisible();
});

// WCAG 2.1 AA, failing only on serious or critical issues (issue #65).
async function expectNoSeriousA11yIssues(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const serious = violations.filter(v => v.impact === 'serious' || v.impact === 'critical');
  const summary = serious.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`);
  expect(summary).toEqual([]);
}

test('both tabs have no serious accessibility issues', async ({ page }) => {
  await page.route(API, route => route.fulfill({ json: weightedDoc(['burst_volatility']) }));
  await open(page);
  await page.getByRole('button', { name: 'Generate', exact: true }).click();
  await expect(page.getByText('Your ticket')).toBeVisible();
  await expectNoSeriousA11yIssues(page);

  await page.getByRole('button', { name: 'Strategies', exact: true }).click();
  await page.getByRole('button', { name: 'Generate', exact: true }).click();
  await expect(page.getByText('Your ticket')).toBeVisible();
  await expectNoSeriousA11yIssues(page);
});

test('every preference button fits on a phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  for (const tab of ['Bell Curve', 'Strategies']) {
    await page.getByRole('button', { name: tab, exact: true }).click();
    for (const name of ['Tight', 'Wide', 'Mixed', 'Left', 'Middle', 'Right', 'Yes', 'No']) {
      const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
      expect(box.x, `${tab}: ${name}`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${tab}: ${name}`).toBeLessThanOrEqual(390);
    }
  }
});

test('the latest result fits one row on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page);
  const balls = page.getByRole('heading', { name: 'Latest Result' }).locator('xpath=../..').locator('.rounded-full');
  const tops = await balls.evaluateAll(els => els.map(el => el.getBoundingClientRect().top));
  expect(tops).toHaveLength(7);
  expect(new Set(tops).size).toBe(1);
});

test('keyboard order follows the screen from top to bottom', async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await open(page);
    for (const tab of ['Bell Curve', 'Strategies']) {
      await page.getByRole('button', { name: tab, exact: true }).click();
      const jumpsUp = await page.locator('button:visible, input:visible, a:visible').evaluateAll(els =>
        els.filter((el, i) => i > 0 && el.getBoundingClientRect().bottom <= els[i - 1].getBoundingClientRect().top)
          .map(el => el.textContent || el.getAttribute('aria-label')));
      expect(jumpsUp, `${width}px, ${tab}`).toEqual([]);
    }
  }
});

test('footer text and selected buttons use solid, readable colours', async ({ page }) => {
  await open(page);
  // Axe can't measure text on the page gradient, so the footer needs its own solid background.
  await expect(page.locator('footer')).toHaveCSS('background-color', 'rgb(60, 45, 102)');
  for (const tab of ['Bell Curve', 'Strategies']) {
    await page.getByRole('button', { name: tab, exact: true }).click();
    await page.mouse.move(0, 0);
    const toggles = page.locator('[role=group] button[aria-pressed=true]');
    await expect(toggles).toHaveCount(4);
    for (const button of await toggles.all()) await expect(button).toHaveCSS('background-color', 'rgb(60, 45, 102)');
  }
  const ticks = page.locator('button[aria-pressed=true] > span[aria-hidden=true]');
  await page.getByRole('button', { name: /Least drawn/ }).click();
  await expect(ticks).toHaveCount(2);
  for (const tick of await ticks.all()) await expect(tick).toHaveCSS('background-color', 'rgb(60, 45, 102)');
});
