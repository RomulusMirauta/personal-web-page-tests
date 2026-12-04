import type { Page } from '@playwright/test';
import { appState, categoryIds, dispatch, expectHashSettles, openApp, settle } from './support/app';
import { seriousFindings } from './support/axe';
import { expect, test } from './support/test';
import type { LockStep } from './support/types';

/**
 * The lock screen: Z while the single-key shortcuts are on, or the Display options menu's Lock
 * screen row (F2 is the browser's again since 4354: it never locks). Three steps, each moved on by one key, click or tap:
 *   1. the clock (time and date), "Press any key to unlock" ("Tap to unlock" on a touch screen);
 *      it stays until an input;
 *   2. the login screen, still: the empty password box and its hint, "… to log in";
 *   3. the login animation (password dots, Welcome), then the Skills hub, whatever screen the
 *      visitor locked from.
 * The inputs that move it on never reach the app underneath, an input right after a step change is
 * ignored (a double click moves one step), and the overlay is a modal dialog whose live region says
 * each step. These run on the real clock: the lock screen is a timed animation.
 */

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Screen locked' });
const menuTrigger = (page: Page) => page.getByRole('button', { name: 'Display options' });
const lockStep = (page: Page) => page.evaluate(() => window.__site!.getState().lock);
/** Password dots typed so far. */
const dots = (page: Page) => dialog(page).locator('[data-on]').count();
const frames = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
/** Where the app underneath is: what an input that leaks through would change. */
const where = (page: Page) =>
  page.evaluate(() => {
    const s = window.__site!.getState();
    return { screen: s.screen, wheel: s.wheel, mode: s.mode, theme: s.theme, hash: location.hash };
  });

/**
 * A negative window, longer than the first intro takes to leave its clock or to start typing once
 * the login shows. Nothing signals that a step did not move on by itself, so the check runs after it.
 */
const HOLD_MS = 3_500;
const hold = (page: Page) => page.evaluate((ms) => new Promise<void>((r) => setTimeout(r, ms)), HOLD_MS);

/** Open the app in test mode, then hand the animation clock back to real time. */
async function openReal(page: Page, setup: () => Promise<void> = async () => {}): Promise<void> {
  await openApp(page);
  await settle(page);
  await setup();
  await page.evaluate(() => window.__wheel!.manual(false));
}

/**
 * Move the lock screen on to `to` with `input`. The input is sent again only while the step has not
 * changed: one that lands right after the previous step change is ignored on purpose.
 */
async function advance(page: Page, to: LockStep, input: () => Promise<void>): Promise<void> {
  await expect
    .poll(
      async () => {
        if ((await lockStep(page)) !== to) await input();
        return lockStep(page);
      },
      { intervals: [150], message: `the lock screen moves on to ${to}` },
    )
    .toBe(to);
}

/** Wait for the login animation to hand over to the app (real clock). */
async function unlocked(page: Page): Promise<void> {
  await expect.poll(async () => (await appState(page)).intro, { timeout: 20_000, message: 'the login animation ends' }).toBe(false);
  await expect(dialog(page)).toHaveCount(0);
}

test.describe('Lock screen', () => {
  test('Z from a skill tree: the clock (it stays), the still login, the login animation, then the Skills hub; keys never reach the app', { tag: '@critical' }, async ({ page }) => {
    await openReal(page, async () => {
      const cats = await categoryIds(page);
      await dispatch(page, { t: 'cat/open', cat: cats[1] ?? cats[0] });
    });
    expect((await appState(page)).mode.kind).toBe('detail');
    const historyBefore = await page.evaluate(() => history.length);

    await page.keyboard.press('z');
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page)).toHaveAttribute('aria-modal', 'true');
    expect(await lockStep(page)).toBe('clock');
    // Step 1: the clock, time and date.
    await expect(dialog(page).locator('time').first()).toHaveText(/^\d\d:\d\d$/);
    await expect(dialog(page)).toContainText('Press any key to unlock');
    // The app behind it is already the hub, inert.
    expect(await appState(page)).toMatchObject({ screen: 'skills', mode: { kind: 'idle' }, intro: true });
    await expect(page.locator('[data-stage]')).toHaveAttribute('inert', '');
    // It stays: nothing moves on by itself.
    await hold(page);
    expect(await lockStep(page)).toBe('clock');
    // Tab stays on the dialog.
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.closest('[role="dialog"]')?.getAttribute('aria-label') ?? null)).not.toBeNull();
    const behind = await where(page);

    // Step 2: E (the next tab, on the app) only moves the lock screen on.
    await advance(page, 'login', () => page.keyboard.press('e'));
    await expect(dialog(page)).toContainText('Hint:');
    await expect(dialog(page)).toContainText('Press any key to log in');
    expect(await where(page), 'E did not reach the app').toEqual(behind);
    await hold(page);
    expect(await dots(page), 'still: nothing types until the next input').toBe(0);
    expect(await lockStep(page)).toBe('login');

    // Step 3: a digit (it would open a category) only starts the login animation.
    await advance(page, 'unlock', () => page.keyboard.press('2'));
    expect(await where(page), '2 did not reach the app').toEqual(behind);
    await expect.poll(() => dots(page)).toBeGreaterThan(0);
    await unlocked(page);

    expect(await appState(page)).toMatchObject({ screen: 'skills', wheel: 'hard', mode: { kind: 'idle' }, intro: false });
    // Back on the entry the app was opened on; locking and unlocking added no history entry.
    await expectHashSettles(page, '');
    expect(await page.evaluate(() => history.length)).toBeLessThanOrEqual(historyBefore);
    await expect(page.locator('[data-stage]')).not.toHaveAttribute('inert', '');
  });

  test('an input right after a step change is ignored: a double press moves one step', async ({ page }) => {
    await openReal(page);
    // Z, then Enter on the dialog the moment it has focus (in the page itself, so no round trip
    // delays it): well inside the guard window.
    const gap = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const t0 = performance.now();
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', bubbles: true, cancelable: true }));
          const wait = () => {
            const el = document.activeElement;
            if (el?.getAttribute('role') !== 'dialog') return void requestAnimationFrame(wait);
            el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
            resolve(performance.now() - t0);
          };
          wait();
        }),
    );
    expect(gap, 'the second key came inside the guard window').toBeLessThan(300);
    await expect(dialog(page)).toBeVisible();
    await frames(page);
    expect(await lockStep(page)).toBe('clock');
    // Once the window has passed, the next input acts.
    await advance(page, 'login', () => page.keyboard.press('Enter'));
  });

  test('Z locks while the single-key shortcuts are on; F2 never locks and is left to the browser; with the shortcuts off only the menu row locks', async ({ page }) => {
    await openReal(page);
    // F2 with the shortcuts on: nothing (it was the lock key until 4353), and not prevented.
    await page.evaluate(() => {
      const seen: Record<string, boolean> = {};
      (window as unknown as { __prevented: Record<string, boolean> }).__prevented = seen;
      window.addEventListener('keydown', (e) => (seen[e.key] = e.defaultPrevented));
    });
    await page.keyboard.press('F2');
    await frames(page);
    expect(await lockStep(page)).toBeNull();
    await expect(dialog(page)).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __prevented: Record<string, boolean> }).__prevented)).toEqual({ F2: false });

    await page.keyboard.press('z');
    await expect(dialog(page)).toBeVisible();
    await advance(page, 'login', () => page.keyboard.press('Enter'));
    await advance(page, 'unlock', () => page.keyboard.press('Enter'));
    await unlocked(page);
    await page.keyboard.press('k');
    await expect(page.locator('html')).toHaveAttribute('data-shortcuts', 'off');
    await page.keyboard.press('z');
    await page.keyboard.press('F2');
    await frames(page);
    expect(await lockStep(page)).toBeNull();
    await expect(dialog(page)).toHaveCount(0);
    // No key locks now: the menu row does, and names no key.
    await menuTrigger(page).click();
    const row = page.getByRole('button', { name: 'Lock screen' });
    await expect(row).not.toHaveAttribute('aria-keyshortcuts');
    await expect(row.locator('kbd')).toHaveCount(0);
    await row.click();
    await expect(dialog(page)).toBeVisible();
  });

  test('Display options → Lock screen (after Controls, before Hide interface) from another tab; clicks move it on and never reach the app', async ({ page }) => {
    await openReal(page, () => dispatch(page, { t: 'tab/set', screen: 'experience' }));
    await menuTrigger(page).click();
    const names = await page
      .getByRole('list', { name: 'Display options' })
      .locator(':scope > li')
      .evaluateAll((lis) => lis.map((li) => li.querySelector(':scope > * > span')?.textContent ?? ''));
    expect(names.indexOf('Lock screen'), 'right after Controls').toBe(names.indexOf('Controls') + 1);
    expect(names.indexOf('Hide interface'), 'Hide interface right after it').toBe(names.indexOf('Lock screen') + 1);
    const row = page.getByRole('button', { name: 'Lock screen' });
    await expect(row).toHaveAttribute('aria-keyshortcuts', 'Z');
    await row.click();
    await expect(dialog(page)).toBeVisible();
    expect(await appState(page)).toMatchObject({ screen: 'skills', intro: true });
    const behind = await where(page);
    // Clicks land on the overlay: over the wheel's center, then over the header's next-tab arrow.
    const vp = page.viewportSize()!;
    await advance(page, 'login', () => page.mouse.click(vp.width / 2, vp.height / 2));
    expect(await where(page)).toEqual(behind);
    await advance(page, 'unlock', () => page.mouse.click(vp.width / 2 + 200, 60));
    expect(await where(page)).toEqual(behind);
    await unlocked(page);
    expect(await appState(page)).toMatchObject({ screen: 'skills', mode: { kind: 'idle' } });
    // The menu did not stay open behind the lock.
    await expect(menuTrigger(page)).toHaveAttribute('aria-expanded', 'false');
    await expectHashSettles(page, '');
  });

  test('a hidden interface: Z locks over it, and the interface is back after the unlock', async ({ page }) => {
    await openReal(page);
    await page.keyboard.press('h');
    await expect(page.locator('html')).toHaveAttribute('data-ui', 'hidden');
    await page.keyboard.press('z');
    await expect(dialog(page)).toBeVisible();
    expect(await page.evaluate(() => window.__site!.getState().uiHidden)).toBe(false);
    await advance(page, 'login', () => page.keyboard.press('Enter'));
    await advance(page, 'unlock', () => page.keyboard.press('Enter'));
    await unlocked(page);
    await expect(page.locator('html')).not.toHaveAttribute('data-ui', 'hidden');
    await expect(page.locator('[data-ui-hint]')).toHaveCount(0);
  });

  test('screen readers: a modal dialog named "Screen locked" whose live region says each step; axe finds nothing serious', { tag: '@a11y' }, async ({ page }) => {
    await openReal(page);
    await page.keyboard.press('z');
    await expect(dialog(page)).toHaveAttribute('aria-modal', 'true');
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('role'))).toBe('dialog');
    const status = dialog(page).getByRole('status');
    await expect(status).toHaveText(/Screen locked/);
    const found = await seriousFindings(page);
    expect(found, found.join('\n')).toEqual([]);
    await advance(page, 'login', () => page.keyboard.press('Enter'));
    await expect(status).toHaveText(/Login screen/);
    await advance(page, 'unlock', () => page.keyboard.press('Enter'));
    await expect(status).toHaveText(/Logging in/);
  });
});

test.describe('Lock screen on a phone', () => {
  test('Display options → Lock screen; taps move it on; the Skills hub after', { tag: ['@mobile', '@critical'] }, async ({ page }) => {
    await openReal(page, () => dispatch(page, { t: 'tab/set', screen: 'profile' }));
    await menuTrigger(page).tap();
    const row = page.getByRole('button', { name: 'Lock screen' });
    await expect(row).toBeVisible();
    // No key cap on a touch screen.
    await expect(row.locator('kbd')).toBeHidden();
    await row.tap();
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page)).toContainText('Tap to unlock');
    const behind = await where(page);
    const vp = page.viewportSize()!;
    const center = { x: vp.width / 2, y: vp.height / 2 };
    await advance(page, 'login', () => page.touchscreen.tap(center.x, center.y));
    await expect(dialog(page)).toContainText('Tap to log in');
    expect(await where(page)).toEqual(behind);
    await advance(page, 'unlock', () => page.touchscreen.tap(center.x, center.y));
    await unlocked(page);
    expect(await appState(page)).toMatchObject({ screen: 'skills', wheel: 'hard', mode: { kind: 'idle' }, intro: false });
    await expectHashSettles(page, '');
  });
});
