/**
 * The figures on QA Lab and Projects (app 4357–4363), read live by the app and checked here with the
 * network answers routed, so they do not depend on today's numbers:
 *   - QA Lab: the last nightly run of this suite (its public last-run.json) as one line, and links to the
 *     published report, the test strategy, the sample bug reports and the case studies; the app's own test
 *     counts are whole numbers of a plausible size;
 *   - Projects: the view counts of "This app" and FreelancingToolkit right after their titles, in full words
 *     on desktop and in short labels on one line on a phone (4363), the full words kept for screen readers;
 *     when the counter cannot be reached, the build-time numbers with a dated "as of" tag.
 */
import type { Page } from '@playwright/test';
import { dispatch, openApp, settle } from './support/app';
import { expect, test } from './support/test';

const GC = /goatcounter\.com\/counter\/TOTAL\.json/;
const LAST_RUN = /romulusmirauta\.github\.io\/personal-web-page-tests\/last-run\.json/;
const REPO = 'https://github.com/RomulusMirauta/personal-web-page-tests';

const still = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));

/** Open a screen with the app's live reads on (test mode leaves them off unless a test asks). */
async function openLive(page: Page, screen: 'lab' | 'projects'): Promise<void> {
  await page.addInitScript(() => sessionStorage.setItem('live-reads', '1'));
  await openApp(page);
  await dispatch(page, { t: 'tab/set', screen });
  await settle(page);
  await page.evaluate(() => window.__wheel!.manual(false));
  await still(page);
}

/** GoatCounter's answer: 20 this week, 134 for the month, the year and the total. */
const views = (page: Page) =>
  page.route(GC, (route) =>
    route.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ count: route.request().url().includes('week') ? '20' : '134', count_unique: '1' }),
    }),
  );

/** The visible text of a view-count line (the screen-reader copy aside). */
const shown = (page: Page, code: string) =>
  page.locator(`[data-views="${code}"]`).evaluate((el) =>
    Array.from(el.children)
      .filter((c) => !c.classList.contains('visually-hidden') && c.tagName === 'SPAN')
      .map((c) => (c as HTMLElement).innerText)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );

test.describe('QA Lab figures', () => {
  test('the last nightly run, read live, and links to the report and the tests repo docs', { tag: '@all-devices' }, async ({ page }) => {
    const run = { date: '2026-11-18T03:00:00.000Z', passed: 485, failed: 0, flaky: 1, skipped: 2, runUrl: `${REPO}/actions/runs/1` };
    await page.route(LAST_RUN, (route) => route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(run) }));
    await openLive(page, 'lab');
    await expect(page.getByText('Last nightly run: Nov 18, 2026, passed (488 tests)')).toBeVisible();
    for (const [id, href] of [
      ['report', 'https://romulusmirauta.github.io/personal-web-page-tests/'],
      ['strategy', `${REPO}/blob/main/docs/test-strategy.md`],
      ['bugs', `${REPO}/tree/main/docs/bug-reports`],
      ['cases', `${REPO}/blob/main/docs/case-studies.md`],
    ]) {
      await expect(page.locator(`a[data-proof="${id}"]`)).toHaveAttribute('href', href);
    }
  });

  test("the app's own suites: whole counts of a plausible size", async ({ page }) => {
    await openLive(page, 'lab');
    const region = page.getByRole('region', { name: 'QA Lab' });
    const count = async (label: string) => {
      const card = region.getByText(label, { exact: true }).locator('xpath=ancestor::*[self::li or self::article or self::section][1]');
      const m = /\b(\d{1,3}(?:,\d{3})+|\d+)\b/.exec((await card.innerText()).replace(label, ''));
      return m ? Number(m[1]!.replace(/,/g, '')) : NaN;
    };
    // Recounted every build: 1,725 unit and 945 e2e tests in app 4362. Floors, so a recount never breaks this.
    expect(await count('App unit suite')).toBeGreaterThanOrEqual(1500);
    expect(await count('App E2E suite')).toBeGreaterThanOrEqual(800);
  });
});

test.describe('Projects view counts', () => {
  test('desktop: the full words right after the title; screen readers hear them too', async ({ page }) => {
    await views(page);
    await openLive(page, 'projects');
    for (const code of ['romulus-mirauta', 'romulusmirauta']) {
      const line = page.locator(`[data-views="${code}"]`);
      await expect(line).toHaveAttribute('data-status', 'live');
      expect(await shown(page, code)).toBe('20 this week · 134 this month · 134 this year · 134 total');
      await expect(line.locator('.visually-hidden')).toHaveText('Views: 20 this week · 134 this month · 134 this year · 134 total');
      await expect(line).not.toContainText('as of');
      // Right after the title (a card's heading, a row's title line).
      expect(await line.evaluate((el) => el.previousElementSibling?.tagName)).toMatch(/^(H4|P)$/);
    }
  });

  test('phone: short labels on one line; screen readers keep the full words', { tag: '@mobile' }, async ({ page }) => {
    await views(page);
    await openLive(page, 'projects');
    for (const code of ['romulus-mirauta', 'romulusmirauta']) {
      const line = page.locator(`[data-views="${code}"]`);
      await expect(line).toHaveAttribute('data-status', 'live');
      expect(await shown(page, code)).toBe('20 week · 134 month · 134 year · 134 total');
      await expect(line.locator('.visually-hidden')).toHaveText('Views: 20 this week · 134 this month · 134 this year · 134 total');
      const fit = await line.evaluate((el) => {
        const tops = Array.from(el.children)
          .filter((c) => c.tagName === 'SPAN' && !c.classList.contains('visually-hidden') && c.getClientRects().length > 0)
          .map((c) => Math.round(c.getBoundingClientRect().top));
        return { rows: new Set(tops).size, over: el.scrollWidth - el.clientWidth };
      });
      expect(fit.rows, `${code} on one line`).toBe(1);
      expect(fit.over).toBeLessThanOrEqual(0);
    }
  });

  test('the counter unreachable: the build-time numbers with a dated "as of" tag, never empty', { tag: '@all-devices' }, async ({ page }) => {
    await page.route(GC, (route) => route.abort());
    await openLive(page, 'projects');
    for (const code of ['romulus-mirauta', 'romulusmirauta']) {
      const line = page.locator(`[data-views="${code}"]`);
      await expect(line).toHaveAttribute('data-status', 'failed');
      await expect(line).toContainText(/\d+ (this )?week · \d+ (this )?month · \d+ (this )?year · \d+ total/);
      await expect(line).toContainText(/as of [A-Z][a-z]{2} \d{1,2}\b/);
    }
  });
});
