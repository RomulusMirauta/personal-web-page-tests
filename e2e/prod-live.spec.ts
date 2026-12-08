import type { Browser, Page } from '@playwright/test';
import { appPath, dispatch, settle } from './support/app';
import { measureCommonLine } from './support/common-line';
import { BOXES, escapes } from './support/escapes';
import { expect, newContext, test } from './support/test';

/**
 * @prod-live — the deployment with its REAL live data: the nightly run summary and the GoatCounter view counters are
 * read for real (only analytics stay blocked: gc.zgo.at, the GoatCounter count endpoint, /_vercel/insights). A layout
 * bug of app 4363 showed on production only, with live reads on; this keeps watching that combination.
 * Common line (1 px) on QA Lab, Projects, Education, Experience at four desktop sizes; Education escapes at 853×430.
 * playwright.config.ts runs it against production only (the nightly run; PROD_LIVE=1 forces it elsewhere), and a
 * failure counts in the nightly run's failed figure (last-run.json).
 */
const TAB_GAP = 24;
const SCREENS = [
  { screen: 'lab', columns: ['bugs', 'tools'] },
  { screen: 'projects', columns: ['featured', 'more'] },
  { screen: 'education', columns: ['education', 'glance'] },
  { screen: 'experience', columns: ['numbers', 'work-1', 'work-2'] },
] as const;
const COUNTER = /goatcounter\.com\/counter\/TOTAL\.json/;

async function open(browser: Browser, w: number, h: number) {
  const ctx = await newContext(browser, { viewport: { width: w, height: h } });
  // The analytics fixture blocks every goatcounter.com URL; the public counter reads are no visits: let them through.
  await ctx.route(COUNTER, (route) => route.continue());
  const page = await ctx.newPage();
  await page.addInitScript(() => sessionStorage.setItem('live-reads', '1'));
  await page.goto(appPath());
  await page.waitForFunction(() => Boolean(window.__site && window.__wheel));
  await page.evaluate(() => window.__site!.ready);
  return { page, close: () => ctx.close() };
}

const still = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));

for (const [w, h] of [
  [1536, 864],
  [1920, 911],
  [1920, 1080],
  [2560, 1440],
] as const) {
  test(`common line with real live data (${w}×${h})`, { tag: '@prod-live' }, async ({ browser }) => {
    test.setTimeout(90_000);
    const { page, close } = await open(browser, w, h);
    const off: string[] = [];
    for (const s of SCREENS) {
      await dispatch(page, { t: 'tab/set', screen: s.screen });
      await settle(page);
      await page.waitForFunction(() => document.querySelectorAll('[data-status="loading"]').length === 0, null, { timeout: 10_000 });
      await still(page);
      const m = await page.evaluate(measureCommonLine);
      const line = m.footer - TAB_GAP * m.scale;
      for (const c of m.columns) if (Math.abs(c.end - line) > 1) off.push(`${s.screen} ${c.name}: ${(c.end - line).toFixed(1)} px`);
    }
    // Which data it ran with (live or fallen back), for the summary.
    const status = await page.evaluate(() => [...document.querySelectorAll('[data-status]')].map((e) => e.getAttribute('data-status')).join(','));
    test.info().annotations.push({ type: 'live', description: status });
    await close();
    expect(off).toEqual([]);
  });
}

test('Education: nothing leaves its box with real live data (853×430)', { tag: '@prod-live' }, async ({ browser }) => {
  const { page, close } = await open(browser, 853, 430);
  await dispatch(page, { t: 'tab/set', screen: 'education' });
  await settle(page);
  await still(page);
  const out = await escapes(page, 'section[aria-label="Education"]', BOXES.Education);
  await close();
  expect(out).toEqual([]);
});
