/**
 * The common bottom line (app 4362): on every desktop two-column screen the visually last thing of each
 * column (a card edge, the last text line, the last chip row, or a visible "Scroll for more" cue) ends on
 * one line, 24 stage px above the footer row. Tops stay put; the spare height goes into the gaps. The
 * screens: Profile, Experience (default, Expand all at the top and at the bottom), Education (at the top and
 * at the bottom), Projects, QA Lab, Contact (regions folded, shown, shown and scrolled to their end) and the
 * opened skill panels of both wheels. The phone (one column) is exempt.
 *
 * Since 4363 the opened panel keeps every chip group together at the bottom: the last chip row ends on the
 * line, 16 stage px between groups, and the only flexible gap is text to chips (never below 20 stage px; a
 * longer text scrolls with its cue).
 */
import type { Page } from '@playwright/test';
import { dispatch, openApp, settle } from './support/app';
import { measureCommonLine } from './support/common-line';
import { expect, newContext, test } from './support/test';

/** The line's gap above the footer row, in stage px. */
const LINE_GAP = 24;

const SIZES = [
  [1536, 864],
  [1920, 911],
  [1920, 1080],
  [2560, 1440],
] as const;

type Step = 'expand' | 'bottom' | 'regions';
type Open = { screen: 'profile' | 'contact' | 'lab' | 'experience' | 'education' | 'projects' } | { hash: string };

interface Case {
  name: string;
  open: Open;
  steps?: Step[];
  /** The columns that must be on the line (their data-line-col names). */
  columns: string[];
}

const CASES: Case[] = [
  { name: 'Profile', open: { screen: 'profile' }, columns: ['about', 'honors'] },
  { name: 'Experience', open: { screen: 'experience' }, columns: ['numbers', 'work-1', 'work-2'] },
  { name: 'Experience, Expand all', open: { screen: 'experience' }, steps: ['expand'], columns: ['numbers', 'work-1', 'work-2'] },
  { name: 'Experience, Expand all, at the bottom', open: { screen: 'experience' }, steps: ['expand', 'bottom'], columns: ['numbers', 'work-1', 'work-2'] },
  { name: 'Education', open: { screen: 'education' }, columns: ['education', 'glance'] },
  { name: 'Education, at the bottom', open: { screen: 'education' }, steps: ['bottom'], columns: ['education', 'glance'] },
  { name: 'Projects', open: { screen: 'projects' }, columns: ['featured', 'more'] },
  { name: 'QA Lab', open: { screen: 'lab' }, columns: ['bugs', 'tools'] },
  { name: 'Contact', open: { screen: 'contact' }, columns: ['open', 'links'] },
  { name: 'Contact, regions shown', open: { screen: 'contact' }, steps: ['regions'], columns: ['open', 'links'] },
  { name: 'Contact, regions shown, at the bottom', open: { screen: 'contact' }, steps: ['regions', 'bottom'], columns: ['open', 'links'] },
  { name: 'Skills, opened panel', open: { hash: '#/skills/test-automation/cypress' }, columns: ['card', 'text'] },
  { name: 'Soft skills, opened panel', open: { hash: '#/soft/communication/evidence-bug-reports' }, columns: ['card', 'text'] },
];

const still = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));
const frames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => r())))));

async function show(page: Page, open: Open, steps: Step[] = []): Promise<void> {
  await openApp(page);
  if ('screen' in open) await dispatch(page, { t: 'tab/set', screen: open.screen });
  else await page.evaluate((h) => (location.hash = h), open.hash);
  await settle(page);
  if ('hash' in open) await expect(page.locator('[data-detail-panel] [data-line-col]').first()).toBeVisible();
  await settle(page);
  await still(page);
  for (const step of steps) {
    if (step === 'expand') {
      await page.keyboard.press('w');
      await expect(page.locator('main li[data-entry]:not([data-open])')).toHaveCount(0);
    } else if (step === 'regions') {
      // A plain click, without scrolling it into view first: the toggle itself must not move the scroll.
      await page.evaluate(() => document.querySelector<HTMLButtonElement>('button[aria-label="Show regions"]')!.click());
    } else {
      await page.evaluate(() => {
        for (const a of Array.from(document.querySelectorAll<HTMLElement>('[data-scroll][data-scrollable]'))) a.scrollTop = a.scrollHeight;
      });
    }
    await frames(page);
    await still(page);
  }
  await frames(page);
}

async function sized(browser: import('@playwright/test').Browser, w: number, h: number) {
  const ctx = await newContext(browser, { viewport: { width: w, height: h } });
  return { page: await ctx.newPage(), close: () => ctx.close() };
}

for (const [w, h] of SIZES) {
  test.describe(`common bottom line at ${w}×${h}`, () => {
    for (const c of CASES) {
      test(`${c.name}: every column ends on the line, ${LINE_GAP} stage px above the footer`, async ({ browser }) => {
        const { page, close } = await sized(browser, w, h);
        await show(page, c.open, c.steps);
        const m = await page.evaluate(measureCommonLine);
        const line = m.footer - LINE_GAP * m.scale;
        expect(m.columns.map((col) => col.name).sort()).toEqual([...c.columns].sort());
        for (const col of m.columns) {
          expect(Math.abs(col.end - line), `${col.name}${col.cue ? ' (its cue)' : ''} ends at ${col.end.toFixed(2)}, the line is ${line.toFixed(2)}`).toBeLessThanOrEqual(1);
        }
        await close();
      });
    }
  });
}

test.describe('Scroll for more: shown while a column hides content below', () => {
  test('Contact: showing the regions keeps the scroll and shows the cue; at the bottom it goes; hiding them, it goes too', async ({ page }) => {
    await show(page, { screen: 'contact' });
    const area = page.locator('main [data-scroll-primary]');
    const cue = page.locator('main [data-scroll-primary] + [data-scroll-hint]');
    await expect(cue).toHaveCount(0);
    await page.evaluate(() => document.querySelector<HTMLButtonElement>('button[aria-label="Show regions"]')!.click());
    await expect(cue).toHaveCount(1);
    expect(await area.evaluate((a) => a.scrollTop)).toBe(0);
    await area.evaluate((a) => (a.scrollTop = a.scrollHeight));
    await expect(cue).toHaveCount(0);
    // Find me online does not move with Open to work: it has its own area.
    await expect(page.getByRole('heading', { name: 'Find me online' })).toBeInViewport();
    await area.evaluate((a) => (a.scrollTop = 0));
    await expect(cue).toHaveCount(1);
    await page.evaluate(() => document.querySelector<HTMLButtonElement>('button[aria-label="Hide regions"]')!.click());
    await expect(cue).toHaveCount(0);
  });

  test('Experience: Expand all (W) shows the cue under the Work columns; Collapse all takes it away', async ({ page }) => {
    await show(page, { screen: 'experience' });
    const cue = page.locator('main [data-scroll-primary] + [data-scroll-hint]');
    await expect(cue).toHaveCount(0);
    await page.keyboard.press('w');
    await expect(cue).toHaveCount(1);
    await page.keyboard.press('w');
    await expect(cue).toHaveCount(0);
  });
});

/**
 * The opened skill panel (app 4363, both wheels): description on top, every chip group together as one block
 * anchored to the bottom. A one-group panel (Logs over guesses) keeps a gap above its chips (accepted).
 */
const PANELS = [
  { name: 'Soft · Logs over guesses (one group)', hash: '#/soft/problem-solving/logs-over-guesses', groups: 1 },
  // App 4364: the soft skills link every job that shows them (Seeing it through gained its jobs: 2 -> 3 groups).
  { name: 'Soft · Seeing it through', hash: '#/soft/problem-solving/robot-from-scratch', groups: 3 },
  { name: 'Soft · Resourcefulness', hash: '#/soft/problem-solving/resourcefulness', groups: 3 },
  { name: 'Hard · CI smoke suites', hash: '#/skills/test-automation/ci-smoke-suites', groups: 2 },
  { name: 'Hard · Cypress', hash: '#/skills/test-automation/cypress', groups: 3 },
] as const;

/** Stage px: description bottom → first group, between the groups' chip boxes, the last chip row vs the card's bottom. */
const panelBlock = (page: Page) =>
  page.evaluate(() => {
    const stage = document.querySelector<HTMLElement>('[data-stage]')!;
    const sc = stage.getBoundingClientRect().width / stage.offsetWidth;
    const panel = document.querySelector('[data-detail-panel]')!;
    const desc = panel.querySelector('p[data-top]')!.getBoundingClientRect();
    const boxes = Array.from(panel.querySelectorAll('[data-chip-list]')).map((u) => {
      const r = Array.from(u.children).map((li) => li.getBoundingClientRect());
      return { top: Math.min(...r.map((x) => x.top)), bottom: Math.max(...r.map((x) => x.bottom)) };
    });
    const card = panel.querySelector('[data-line-col="card"]')!.getBoundingClientRect();
    const area = panel.querySelector<HTMLElement>('[data-line-col="text"] [data-scroll]') ?? panel.querySelectorAll<HTMLElement>('[data-scroll]')[1]!;
    return {
      groups: boxes.length,
      textToChips: (boxes[0]!.top - desc.bottom) / sc,
      between: boxes.slice(1).map((b, i) => (b.top - boxes[i]!.bottom) / sc),
      lastVsCard: (boxes.at(-1)!.bottom - card.bottom) / sc,
      scrolls: area.scrollHeight > area.clientHeight + 1,
      cue: panel.querySelector('[data-scroll-hint]') !== null,
    };
  });

for (const [w, h] of SIZES) {
  test.describe(`skill panel: the chips together at the bottom at ${w}×${h}`, () => {
    for (const p of PANELS) {
      test(`${p.name}: one chip block, 16 px between groups, its last row on the line, clear of the text`, async ({ browser }) => {
        const { page, close } = await sized(browser, w, h);
        await show(page, { hash: p.hash });
        const m = await panelBlock(page);
        expect(m.groups).toBe(p.groups);
        for (const gap of m.between) expect(gap).toBeCloseTo(16, 0);
        expect(Math.abs(m.lastVsCard), `last chip row vs the card's bottom: ${m.lastVsCard}`).toBeLessThanOrEqual(1);
        expect(m.textToChips).toBeGreaterThanOrEqual(19.5);
        expect(m.scrolls).toBe(false);
        await close();
      });
    }
  });
}

test('skill panel with a text too long for its chips (Python, 1536×864): the gap shrinks to 20 px, then the text scrolls with its cue', async ({ browser }) => {
  const { page, close } = await sized(browser, 1536, 864);
  await show(page, { hash: '#/skills/code-devops/python' });
  const m = await panelBlock(page);
  expect(m.textToChips).toBeCloseTo(20, 0);
  for (const gap of m.between) expect(gap).toBeCloseTo(16, 0);
  expect(m.scrolls).toBe(true);
  expect(m.cue).toBe(true);
  await close();
});
