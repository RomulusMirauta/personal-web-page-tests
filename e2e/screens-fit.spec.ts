import { dispatch, openApp, screenOrder, sectionTitleText, sel, settle, ui } from './support/app';
import { expect, newContext, test } from './support/test';

/**
 * The QA Lab and Projects screens fit their box on common desktop and wide screens: the screen's own
 * area never scrolls, no card, tile or row is cut at the bottom and no line-clamped text is cut short.
 * Two lists scroll on their own by design (app 4359–4362): Projects' "More projects", whose cue stands
 * on the common bottom line, 24 stage px above BOOK A CALL; and QA Lab's TOOLS, for which the footer's
 * Scroll hint shows exactly while it has more below. (The Experience timeline scrolls: fit.spec.ts.)
 */
const SIZES = [
  [1920, 1080],
  [2560, 1440],
  [3440, 1440],
  [1440, 900],
] as const;

const FITTING_SCREENS = ['lab', 'projects'];

for (const [w, h] of SIZES) {
  test(`QA Lab and Projects fit at ${w}×${h}`, async ({ browser }) => {
    const context = await newContext(browser, { viewport: { width: w, height: h } });
    const page = await context.newPage();
    await openApp(page);
    const order = await screenOrder(page);
    const screens = FITTING_SCREENS.filter((s) => order.includes(s));
    expect(screens.length, 'the screens under test exist').toBeGreaterThan(0);
    for (const screen of screens) {
      await dispatch(page, { t: 'tab/set', screen });
      await settle(page);
      // The screen's region carries the name the header shows for it.
      const name = await sectionTitleText(page);
      // Cards and tiles slide in (CSS): measure once they rest.
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));
      const r = await page.evaluate((name) => {
        const region = [...document.querySelectorAll('section[aria-label]')].find((s) => s.getAttribute('aria-label')!.toLowerCase() === name.toLowerCase())!;
        const area = region.querySelector('[data-scroll]')!;
        const box = area.getBoundingClientRect();
        // Cards, tiles and rows whose bottom edge would hide below the area (the More list scrolls on its own).
        const cut = [...area.querySelectorAll('li')]
          .filter((li) => !li.closest('[data-more-list]'))
          .filter((li) => {
            const b = li.getBoundingClientRect();
            return b.height > 0 && b.bottom > box.bottom + 0.5;
          })
          .map((li) => li.textContent!.trim().slice(0, 30));
        const clamped = [...area.querySelectorAll<HTMLElement>('p')]
          .filter((p) => getComputedStyle(p).webkitLineClamp !== 'none' && p.scrollHeight > p.clientHeight + 1)
          .map((p) => p.textContent!.slice(0, 30));
        return {
          over: area.scrollHeight - area.clientHeight,
          scrollable: area.hasAttribute('data-scrollable'),
          // The screen area's own cue (a list's cue in its own area is checked below).
          hint: area.parentElement!.querySelector(':scope > [data-scroll-hint]') !== null,
          cut,
          clamped,
        };
      }, name);
      expect(r, `${name} at ${w}×${h}`).toEqual({ over: 0, scrollable: false, hint: false, cut: [], clamped: [] });
      if (screen === 'projects') {
        // "More projects" scrolls on its own; its cue keeps 24 stage px (box to box) from BOOK A CALL.
        const more = await page.evaluate(() => {
          const list = document.querySelector('[data-more-list]')!.closest<HTMLElement>('[data-scroll]')!;
          const cue = list.parentElement!.querySelector('[data-scroll-hint]');
          const cta = document.querySelector('[data-cta]');
          const stage = document.querySelector<HTMLElement>('[data-stage]')!;
          return {
            scrollable: list.hasAttribute('data-scrollable'),
            gap: cue && cta ? cta.getBoundingClientRect().top - cue.getBoundingClientRect().bottom : null,
            scale: stage.getBoundingClientRect().width / stage.offsetWidth,
          };
        });
        expect(more.scrollable, `More projects scrolls on its own at ${w}×${h}`).toBe(true);
        expect(more.gap, `More projects' cue at ${w}×${h}`).not.toBeNull();
        expect(Math.abs(more.gap! / more.scale - 24), `cue → BOOK A CALL (stage px) at ${w}×${h}`).toBeLessThanOrEqual(1.5);
        continue;
      }
      // QA Lab: only TOOLS scrolls, in its own area; the footer's Scroll hint shows exactly while it has more below.
      const tools = await page.evaluate(() => {
        const a = document.querySelector('section[aria-label="QA Lab"] dl[class*="toolList"]')?.closest('[data-scroll]');
        return a ? a.scrollHeight - a.clientHeight > 1 : null;
      });
      expect(tools, `TOOLS in its own scroll area at ${w}×${h}`).not.toBeNull();
      const hints = await page.locator(`${sel.hint}:not([data-folded])`).allTextContents();
      expect(hints.some((t) => /scroll/i.test(t)), `${name} footer Scroll hint while TOOLS scrolls at ${w}×${h}`).toBe(tools);
    }
    await context.close();
  });
}
