import type { Page } from '@playwright/test';
import { dispatch, openApp, settle } from './support/app';
import { expect, test } from './support/test';

/**
 * Experience · In numbers (app 4357–4361): the owner's twelve tiles, in order. On desktop all of them in
 * equal rows that fill the column, without scrolling, inside the screen box; on a phone the first four, two
 * to a row, and the section header's "Show all" for the rest, the two time-cut tiles spanning the row; no
 * label breaks after a hyphen ("ON- / SITE"). Each value is read whole by screen readers.
 */
const LABELS = [
  'Years in commercial QA',
  'People mentored',
  'Years mentoring & helping others',
  'Releases tested',
  'Products tested',
  'Time cut by test automation',
  'Project time cut by automating workflows',
  'Tools created',
  'Months on-site abroad',
  'CTFs completed',
  'Public repositories',
  'Years as a community playtester',
];

/** Values the owner set that do not grow with time (the counts of repositories and CTFs do). */
const FIXED: Record<string, string> = {
  'Years in commercial QA': '5+',
  'Time cut by test automation': '50–80%',
  'Project time cut by automating workflows': '30–80%',
  // "One year on-site" everywhere (4361).
  'Months on-site abroad': '12',
};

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
    // The tiles' list (a hashed class name that keeps its readable stem).
    const list = document.querySelector('section[aria-label="Experience"] ul[class*="statList"]')!;
    const items = [...list.querySelectorAll<HTMLElement>(':scope > li')];
    const area = list.closest<HTMLElement>('[data-scroll]')!;
    const lw = list.getBoundingClientRect().width;
    return {
      labels: items.map((li) => (li.firstElementChild as HTMLElement).innerText.replace(/\s+/g, ' ').trim()),
      lines: items.map((li) => (li.firstElementChild as HTMLElement).innerText.split('\n').map((l) => l.trim())),
      tops: items.map((li) => Math.round(li.getBoundingClientRect().top)),
      wide: items.map((li) => li.getBoundingClientRect().width > lw * 0.9),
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
    test(`desktop ${w}×${h}: all twelve tiles in order, in equal rows, without scrolling, inside the screen`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await openExperience(page);
      const t = await tiles(page);
      expect(t.labels.map((l) => l.toUpperCase())).toEqual(LABELS.map((l) => l.toUpperCase()));
      expect(t.scrolls, 'the column does not scroll').toBe(false);
      expect(t.lastBottom, 'the last tile ends inside the screen box').toBeLessThanOrEqual(t.screenBottom + 0.5);
      // Every value is whole for screen readers: a number or a range, maybe with + or %.
      for (const v of t.values) expect(v).toMatch(/^\d+(–\d+)?[+%]?$/);
      LABELS.forEach((label, i) => {
        if (FIXED[label]) expect(t.values[i], label).toBe(FIXED[label]);
      });
      // Equal rows (1 px of rounding); tile 7 keeps its wording in at most two lines.
      const steps = [...new Set(t.tops)].slice(1).map((top, i) => top - [...new Set(t.tops)][i]!);
      expect(Math.max(...steps) - Math.min(...steps)).toBeLessThanOrEqual(1);
      expect(t.lines[6]!.length).toBeLessThanOrEqual(2);
    });
  }

  test('phone: the first four tiles two to a row, Show all the rest; the time-cut tiles span the row; no label broken after a hyphen', { tag: '@mobile' }, async ({ page }) => {
    await openExperience(page);
    let t = await tiles(page);
    expect(t.tops).toHaveLength(4);
    for (let i = 0; i + 1 < t.tops.length; i += 2) expect(t.tops[i + 1], `row ${i / 2 + 1}: a pair`).toBe(t.tops[i]);
    await page.getByRole('button', { name: 'Show all numbers' }).click();
    t = await tiles(page);
    expect(t.labels.map((l) => l.toUpperCase())).toEqual(LABELS.map((l) => l.toUpperCase()));
    expect(t.wide).toEqual(LABELS.map((l) => /time cut/i.test(l)));
    for (const lines of t.lines) for (const line of lines) expect(line, lines.join(' / ')).not.toMatch(/-$/);
  });
});
