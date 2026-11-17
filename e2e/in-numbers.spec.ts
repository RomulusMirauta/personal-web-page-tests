import type { Page } from '@playwright/test';
import { dispatch, openApp, settle } from './support/app';
import { expect, test } from './support/test';

/**
 * Experience · In numbers (4356): ten tiles, most impressive first. On desktop the column holds them
 * all without scrolling, inside the screen box; on a phone they sit two to a row and no label breaks
 * after a hyphen ("ON- / SITE"). Each value is read whole by screen readers.
 */
const LABELS = [
  'Years in commercial QA',
  'Years in QA, incl. freelance',
  'Clinical-trial projects 20 end to end, 10 as lead',
  'Releases tested',
  'Tools created',
  'People mentored',
  'Testing time cut by automation',
  'Years mentoring & helping others',
  'Months on-site abroad',
  'Products tested',
];

async function openExperience(page: Page): Promise<void> {
  await openApp(page);
  await dispatch(page, { t: 'tab/set', screen: 'experience' });
  await settle(page);
  // Real time again, so the CSS entries and the count-up finish; then measure at rest.
  await page.evaluate(() => window.__wheel!.manual(false));
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));
  await page.evaluate(() => document.fonts.ready);
}

/** The "In numbers" tiles: label lines, row tops, the values screen readers get, and the fit. */
const tiles = (page: Page) =>
  page.evaluate(() => {
    const heading = [...document.querySelectorAll('section[aria-label="Experience"] h3')].find((h) => /^in numbers$/i.test(h.textContent?.trim() ?? ''))!;
    const list = heading.parentElement!.querySelector('ul')!;
    const items = [...list.querySelectorAll<HTMLElement>(':scope > li')];
    const area = list.closest<HTMLElement>('[data-scroll]')!;
    return {
      labels: items.map((li) => (li.firstElementChild as HTMLElement).innerText.replace(/\s+/g, ' ').trim()),
      lines: items.map((li) => (li.firstElementChild as HTMLElement).innerText.split('\n').map((l) => l.trim())),
      tops: items.map((li) => Math.round(li.getBoundingClientRect().top)),
      values: items.map((li) => li.querySelector('.visually-hidden')?.textContent?.trim() ?? ''),
      lastBottom: Math.max(...items.map((li) => li.getBoundingClientRect().bottom)),
      screenBottom: document.querySelector('section[aria-label="Experience"]')!.getBoundingClientRect().bottom,
      scrolls: area.scrollHeight > area.clientHeight + 1,
    };
  });

test.describe('Experience · In numbers', () => {
  for (const [w, h] of [
    [1920, 1080],
    [1280, 720],
  ] as const) {
    test(`desktop ${w}×${h}: all ten tiles in order, without scrolling, inside the screen`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await openExperience(page);
      const t = await tiles(page);
      expect(t.labels.map((l) => l.toUpperCase())).toEqual(LABELS.map((l) => l.toUpperCase()));
      expect(t.scrolls, 'the column does not scroll').toBe(false);
      expect(t.lastBottom, 'the last tile ends inside the screen box').toBeLessThanOrEqual(t.screenBottom + 0.5);
      // Every value is whole for screen readers: a number, maybe with + or %.
      for (const v of t.values) expect(v).toMatch(/^\d+[+%]?$/);
      expect(t.values[0], 'years in commercial QA').toBe('5+');
      expect(t.values[2], 'clinical-trial projects').toBe('30+');
    });
  }

  test('phone: two tiles to a row, no label broken after a hyphen', { tag: '@mobile' }, async ({ page }) => {
    await openExperience(page);
    const t = await tiles(page);
    expect(t.tops).toHaveLength(LABELS.length);
    for (let i = 0; i + 1 < t.tops.length; i += 2) expect(t.tops[i + 1], `row ${i / 2 + 1}: a pair`).toBe(t.tops[i]);
    for (const lines of t.lines) for (const line of lines) expect(line, lines.join(' / ')).not.toMatch(/-$/);
  });
});
