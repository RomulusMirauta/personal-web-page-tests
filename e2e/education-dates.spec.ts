/**
 * Education's dates (app 4363): on desktop every dated entry (degrees, the school, the job rows, the
 * career-break headers and their sub-items) has its date in one shared column, and all text starts at one
 * x; a break's length goes on a second line in that column, without the "·". On the phone every date sits
 * on its own line above its text.
 */
import type { Browser, Page } from '@playwright/test';
import { dispatch, openApp, settle } from './support/app';
import { expect, newContext, test } from './support/test';

const still = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));

async function openEducation(page: Page): Promise<void> {
  await openApp(page);
  await dispatch(page, { t: 'tab/set', screen: 'education' });
  await settle(page);
  await still(page);
}

async function sized(browser: Browser, w: number, h: number) {
  const ctx = await newContext(browser, { viewport: { width: w, height: h } });
  return { page: await ctx.newPage(), close: () => ctx.close() };
}

/** Each dated entry: its date's and its text's first line boxes. */
const educationDates = (page: Page) =>
  page.evaluate(() => {
    const first = (el: Element) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      return Array.from(r.getClientRects()).find((x) => x.width > 0 && x.height > 2)!;
    };
    const root = document.querySelector('section[aria-label="Education"]')!;
    const dated = Array.from(root.querySelectorAll('[data-date]')).map((d) => {
      // The text a date belongs to: its sibling in a sub-item or job row, else its entry's title.
      const own = d.parentElement!.querySelector(':scope > [data-text]') ?? d.closest('li[data-entry]')!.querySelector('[data-text]')!;
      const dr = first(d);
      const tr = first(own);
      return { date: dr.left, text: tr.left, dateBottom: d.getBoundingClientRect().bottom, textTop: tr.top, sameLine: dr.top < tr.bottom && dr.bottom > tr.top };
    });
    const texts = Array.from(root.querySelectorAll('[data-text]')).map((t) => first(t).left);
    return { dated, texts };
  });

const spread = (xs: number[]) => Math.max(...xs) - Math.min(...xs);

test.describe('Education dates', () => {
  for (const [w, h] of [
    [1536, 864],
    [1920, 1080],
    [2560, 1440],
  ] as const) {
    test(`desktop: one date column and one text x for every dated entry (${w}×${h})`, async ({ browser }) => {
      const { page, close } = await sized(browser, w, h);
      await openEducation(page);
      const m = await educationDates(page);
      expect(m.dated.length).toBeGreaterThanOrEqual(10);
      expect(spread(m.dated.map((d) => d.date)), 'date x').toBeLessThanOrEqual(0.5);
      expect(spread(m.texts), 'text x').toBeLessThanOrEqual(0.5);
      for (const d of m.dated) expect(d.text - d.date, 'the date column and its gap').toBeGreaterThan((140 * h) / 1080);
      // A break's length sits on its own line in the column, without the "·".
      const gaps = await page
        .locator('section[aria-label="Education"] li[data-kind="gap"] > [data-date]')
        .evaluateAll((els) => els.map((e) => (e as HTMLElement).innerText));
      for (const g of gaps) expect(g).toMatch(/^[A-Z]{3} \d{4} – [A-Z]{3} \d{4}\n\d[^·]*$/);
      await close();
    });
  }

  test('phone: every dated entry has its date on its own line above its text', { tag: '@mobile' }, async ({ page }) => {
    await openEducation(page);
    const m = await educationDates(page);
    expect(m.dated.length).toBeGreaterThanOrEqual(10);
    for (const d of m.dated) {
      expect(d.sameLine, 'a date on its text line').toBe(false);
      expect(d.dateBottom).toBeLessThanOrEqual(d.textTop + 0.5);
    }
  });
});
