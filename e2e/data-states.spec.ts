import type { Browser, Page } from '@playwright/test';
import { appPath, dispatch, settle } from './support/app';
import { measureCommonLine } from './support/common-line';
import { applyState, DATA_STATES, DATES, FULL, liveSettled, type DataState, type DateKey } from './support/data-states';
import { BOXES, escapes } from './support/escapes';
import { expect, newContext, test } from './support/test';

/**
 * Live-data states × days against a deployment (ported from the app's own suite, 4365):
 * desktop common line (1 px) + no main scroll on Profile, QA Lab, Projects, Experience, Contact; high zoom: nothing
 * leaves its box on QA Lab, Projects, Education, Experience. The common line's gap: 24 stage px above the footer
 * (TAB_GAP in the app). Short list by default; DATA_FULL=1 runs the cross-product.
 */
const TAB_GAP = 24;
type Screen = 'profile' | 'lab' | 'projects' | 'experience' | 'contact' | 'education';
const ON_LINE: { screen: Screen; columns: string[] }[] = [
  { screen: 'profile', columns: ['about', 'honors'] },
  { screen: 'lab', columns: ['bugs', 'tools'] },
  { screen: 'projects', columns: ['featured', 'more'] },
  { screen: 'experience', columns: ['numbers', 'work-1', 'work-2'] },
  { screen: 'contact', columns: ['open', 'links'] },
];
const ZOOM = { 'QA Lab': 'lab', Projects: 'projects', Education: 'education', Experience: 'experience' } as const;
const DESKTOP: [number, number][] = FULL
  ? [
      [1536, 864],
      [1920, 911],
      [1920, 1080],
      [2560, 1440],
    ]
  : [
      [1536, 864],
      [1920, 1080],
    ];
const ZOOMED: [number, number][] = FULL
  ? [
      [853, 430],
      [640, 360],
    ]
  : [[640, 360]];
const PAIRS: [DataState, DateKey][] = FULL
  ? DATA_STATES.flatMap((s) => (Object.keys(DATES) as DateKey[]).map((d) => [s, d] as [DataState, DateKey]))
  : [...DATA_STATES.map((s) => [s, 'today'] as [DataState, DateKey]), ['large', '2029-12-31'], ['stale', '2028-09-27']];

async function open(browser: Browser, w: number, h: number, state: DataState, date: DateKey) {
  const ctx = await newContext(browser, { viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  await applyState(page, state, date);
  await page.goto(appPath());
  await page.waitForFunction(() => Boolean(window.__site && window.__wheel));
  await page.evaluate(() => window.__site!.ready);
  return { page, close: () => ctx.close() };
}

const still = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));

async function show(page: Page, screen: Screen) {
  await dispatch(page, { t: 'tab/set', screen });
  await settle(page);
  await still(page);
}

for (const [state, date] of PAIRS) {
  test.describe(`data state ${state} on ${date}`, () => {
    for (const [w, h] of DESKTOP) {
      test(`desktop ${w}×${h}: common line, no main scroll`, async ({ browser }) => {
        test.setTimeout(120_000);
        const { page, close } = await open(browser, w, h, state, date);
        const faults: string[] = [];
        for (const { screen, columns } of ON_LINE) {
          await show(page, screen);
          await liveSettled(page);
          await still(page);
          const m = await page.evaluate(measureCommonLine);
          const line = m.footer - TAB_GAP * m.scale;
          for (const c of m.columns) if (Math.abs(c.end - line) > 1) faults.push(`${screen} ${c.name}: ${(c.end - line).toFixed(1)} px`);
          expect(m.columns.map((c) => c.name).sort(), screen).toEqual([...columns].sort());
          if (await page.evaluate(() => Boolean(document.querySelector('main [data-scroll-primary][data-scrollable]')))) faults.push(`${screen}: main area scrolls`);
        }
        await close();
        expect(faults).toEqual([]);
      });
    }
    for (const [w, h] of ZOOMED) {
      test(`high zoom ${w}×${h}: nothing leaves its box`, async ({ browser }) => {
        test.setTimeout(120_000);
        const { page, close } = await open(browser, w, h, state, date);
        const out: string[] = [];
        for (const [name, screen] of Object.entries(ZOOM)) {
          await show(page, screen);
          await liveSettled(page);
          await still(page);
          out.push(...(await escapes(page, `section[aria-label="${name}"]`, BOXES[name as keyof typeof BOXES])).map((e) => `${name}: ${e}`));
        }
        await close();
        expect(out).toEqual([]);
      });
    }
  });
}

test('no saved run, then a live run arrives: QA Lab on the line before and after (1920×1080)', async ({ browser }) => {
  const ctx = await newContext(browser, { viewport: { width: 1920, height: 1080 } });
  const page = await ctx.newPage();
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await applyState(page, 'live-normal', 'today', { noSnapshot: true });
  await page.route(/last-run\.json/, async (route) => {
    await gate;
    await route.fallback();
  });
  await page.goto(appPath());
  await page.waitForFunction(() => Boolean(window.__site && window.__wheel));
  await show(page, 'lab');
  test.skip((await page.locator('[data-nightly]').getAttribute('data-nightly')) !== 'none', 'this deployment ignores the no-snapshot hook (before 4365)');
  const gaps = async () => {
    const m = await page.evaluate(measureCommonLine);
    return m.columns.map((c) => Math.abs(c.end - (m.footer - TAB_GAP * m.scale)));
  };
  for (const d of await gaps()) expect(d).toBeLessThanOrEqual(1);
  release();
  await expect(page.locator('[data-nightly]')).toHaveAttribute('data-status', 'live');
  await still(page);
  for (const d of await gaps()) expect(d).toBeLessThanOrEqual(1);
  await ctx.close();
});
