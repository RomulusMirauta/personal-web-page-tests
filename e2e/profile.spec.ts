/**
 * Profile (app 4361–4363): About is five justified paragraphs, Open to work is a section of its own, the two
 * columns end level with the Languages and Open to work bands on one line, and nothing scrolls on desktop
 * (4363 fixed a 4362 regression where the leveling made a column scroll at 1920×911). On the phone the
 * Profile wheel ignores taps, so a scroll that starts on it never selects a skill; desktop pointers still work.
 */
import type { Browser, Page } from '@playwright/test';
import { dispatch, openApp, settle } from './support/app';
import { expect, newContext, test } from './support/test';

const still = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));
const frames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => r())))));

async function openProfile(page: Page): Promise<void> {
  await openApp(page);
  await dispatch(page, { t: 'tab/set', screen: 'profile' });
  await settle(page);
  await still(page);
  await frames(page);
}

async function sized(browser: Browser, w: number, h: number) {
  const ctx = await newContext(browser, { viewport: { width: w, height: h } });
  return { page: await ctx.newPage(), close: () => ctx.close() };
}

const DESKTOP = [
  [1280, 720],
  [1366, 768],
  [1536, 864],
  [1920, 911],
  [1920, 1080],
  [2560, 1440],
] as const;

test.describe('Profile', () => {
  test('About is five justified paragraphs with one gap; the availability lines sit under Open to work', { tag: '@critical' }, async ({ page }) => {
    await openProfile(page);
    const about = page.locator('[aria-labelledby="profile-about"]');
    const paragraphs = about.locator('p');
    await expect(paragraphs).toHaveCount(5);
    await expect(paragraphs.first()).toHaveText('Tester. Developer. Unicorn.');
    const look = await paragraphs.evaluateAll((ps) => {
      const boxes = ps.map((p) => p.getBoundingClientRect());
      return {
        align: [...new Set(ps.map((p) => getComputedStyle(p).textAlign))],
        gaps: boxes.slice(1).map((b, i) => Math.round((b.top - boxes[i]!.bottom) * 10) / 10),
      };
    });
    expect(look.align).toEqual(['justify']);
    expect(Math.max(...look.gaps) - Math.min(...look.gaps)).toBeLessThanOrEqual(0.5);
    await expect(about).not.toContainText('Open to');
    const openToWork = page.locator('[aria-labelledby="profile-open-to-work"] p');
    await expect(openToWork).toHaveText([/contracts/, /^Remote: worldwide/, /^Hybrid and on-site: /]);
    await expect(page.locator('[aria-labelledby="profile-languages"]')).toContainText('Used daily to work with and help people worldwide.');
  });

  for (const [w, h] of DESKTOP) {
    test(`the columns end level, the Languages and Open to work bands share a line, nothing scrolls (${w}×${h})`, async ({ browser }) => {
      const { page, close } = await sized(browser, w, h);
      await openProfile(page);
      const m = await page.evaluate(() => {
        const k = document.querySelector('[data-stage]')!.getBoundingClientRect().width / 1920;
        /** The baseline of a section's last line: a zero-size inline box after its last text. */
        const end = (id: string) => {
          const el = document.querySelector(`[aria-labelledby="${id}"]`)!;
          const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          let last: Node | null = null;
          for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.textContent?.trim() && n.parentElement!.getClientRects().length) last = n;
          const probe = document.createElement('span');
          probe.style.cssText = 'display:inline-block;width:0;height:0';
          last!.parentNode!.insertBefore(probe, last!.nextSibling);
          const y = probe.getBoundingClientRect().bottom;
          probe.remove();
          return y / k;
        };
        const top = (id: string) => document.getElementById(id)!.getBoundingClientRect().top / k;
        const scrolls = [...document.querySelectorAll('section[aria-label="Profile"] *')]
          .filter((e) => e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY))
          .map((e) => e.getAttribute('aria-labelledby') ?? e.className);
        const cues = document.querySelectorAll('section[aria-label="Profile"] [data-scroll-hint]').length;
        return {
          endL: end('profile-languages'),
          endR: end('profile-open-to-work'),
          bandL: top('profile-languages'),
          bandR: top('profile-open-to-work'),
          aboutTop: top('profile-about'),
          honorsTop: top('profile-honors'),
          scrolls,
          cues,
        };
      });
      expect(m.scrolls, 'scrolling parts of Profile').toEqual([]);
      expect(m.cues, 'Scroll for more on Profile').toBe(0);
      expect(Math.abs(m.endL - m.endR), `ends ${m.endL} / ${m.endR}`).toBeLessThanOrEqual(1);
      expect(Math.abs(m.bandL - m.bandR), `bands ${m.bandL} / ${m.bandR}`).toBeLessThanOrEqual(1);
      expect(Math.abs(m.aboutTop - m.honorsTop)).toBeLessThanOrEqual(0.5);
      await close();
    });
  }

  test('phone: a tap on the Profile wheel selects and opens nothing, the touch goes through to the scroll area', { tag: '@mobile' }, async ({ page }) => {
    await openProfile(page);
    const tile = page.locator('section[aria-label="Profile"] [data-tile]').nth(3);
    const box = (await tile.boundingBox())!;
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.touchscreen.tap(at.x, at.y);
    await frames(page);
    await settle(page);
    const s = await page.evaluate(() => {
      const st = window.__site!.getState();
      return { screen: st.screen, tile: st.profileTile ?? null, mode: st.mode.kind };
    });
    expect(s).toEqual({ screen: 'profile', tile: null, mode: 'idle' });
    expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-tile]') ?? null, at)).toBeNull();
  });

  test('desktop: the Profile wheel tiles still take the pointer', async ({ page }) => {
    await openProfile(page);
    const tile = page.locator('section[aria-label="Profile"] [data-tile]').nth(3);
    expect(await tile.evaluate((el) => getComputedStyle(el).pointerEvents)).not.toBe('none');
    // A point inside the tile's face (its box's center can fall off the wedge), in client px.
    const at = await tile.evaluate((g) => {
      const face = g.querySelector('path:last-of-type') as SVGPathElement;
      const b = face.getBBox();
      const m = face.getScreenCTM()!;
      for (let i = 1; i < 10; i++)
        for (let j = 1; j < 10; j++) {
          const pt = new DOMPoint(b.x + (b.width * i) / 10, b.y + (b.height * j) / 10);
          if (!face.isPointInFill(pt)) continue;
          const c = pt.matrixTransform(m);
          if (document.elementFromPoint(c.x, c.y)?.closest('[data-tile]') === g) return { x: c.x, y: c.y };
        }
      return null;
    });
    expect(at, 'a point of the tile takes the pointer').not.toBeNull();
    await page.mouse.move(at!.x - 30, at!.y);
    await page.mouse.move(at!.x, at!.y, { steps: 3 });
    await expect.poll(() => page.evaluate(() => window.__site!.getState().profileTile ?? null)).toBe(await tile.getAttribute('data-tile'));
  });
});
