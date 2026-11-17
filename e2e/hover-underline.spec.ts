import type { Locator, Page } from '@playwright/test';
import { dispatch, openApp, screenOrder, settle } from './support/app';
import { expect, test } from './support/test';

/**
 * No underline on a mouse hover for the app's controls (4356): Book a call, the Contact rows and the
 * Projects links are marked by the reticle and their colour when hovered; keyboard focus
 * (:focus-visible) still underlines them, so a keyboard user sees where focus is.
 */

/** Whether the link, or any element inside it, draws an underline right now. */
const underlined = (link: Locator) =>
  link.evaluate((a) => [a, ...a.querySelectorAll('*')].some((el) => getComputedStyle(el).textDecorationLine.includes('underline')));

async function show(page: Page, screen: string): Promise<void> {
  await dispatch(page, { t: 'tab/set', screen });
  await settle(page);
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));
}

/** Focus a link as the keyboard would (focus-visible), with the mouse parked out of the way. */
async function keyboardFocus(page: Page, link: Locator): Promise<void> {
  await page.mouse.move(1, 1);
  await page.keyboard.press('Shift');
  await link.evaluate((a: HTMLElement) => a.focus({ focusVisible: true } as FocusOptions));
  expect(await link.evaluate((a) => a.matches(':focus-visible')), 'focus-visible').toBe(true);
}

test.describe('no underline on hover', () => {
  test('Book a call and a Contact row: none on hover, underlined on keyboard focus', async ({ page }) => {
    await openApp(page);
    await show(page, 'contact');
    const cta = page.getByRole('link', { name: /book a call/i }).first();
    await cta.hover();
    expect(await underlined(cta), 'Book a call, hovered').toBe(false);

    const row = page.locator('a[data-contact="github"]');
    await row.hover();
    expect(await underlined(row), 'a Contact row, hovered').toBe(false);
    await keyboardFocus(page, row);
    expect(await underlined(row), 'a Contact row, keyboard focus').toBe(true);
  });

  test('the Projects links: none on hover', async ({ page }) => {
    await openApp(page);
    const screens = await screenOrder(page);
    test.skip(!screens.includes('projects'), 'no Projects screen');
    await show(page, 'projects');
    const links = page.locator('section[aria-label="Projects"] a[data-primary], section[aria-label="Projects"] a[href*="github.com"]');
    const n = Math.min(await links.count(), 4);
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) {
      const link = links.nth(i);
      if (!(await link.isVisible())) continue;
      await link.hover();
      expect(await underlined(link), `${await link.getAttribute('href')}, hovered`).toBe(false);
    }
  });
});
