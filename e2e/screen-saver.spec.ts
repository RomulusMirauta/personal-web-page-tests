import type { Page } from '@playwright/test';
import { appState, arcPoint, categoryIds, openApp, settle } from './support/app';
import { expect, test } from './support/test';

/**
 * The screen saver (desktop, a fine pointer only): after a while without any input the interface
 * hides and the city shows alone. The first input only wakes it: it is swallowed (no click-through,
 * no shortcut) and the visitor gets back exactly what they had; nothing the saver changed is stored.
 * <html data-saver="on"> while it runs ("wake" while it hands back).
 *
 * Test mode (the suite's ?test=1) turns it off; ?saver=<ms> turns it on with that idle time, so a
 * test waits a second or two instead of a minute.
 */

const IDLE_MS = 1_500;
const saver = (page: Page) => page.evaluate(() => document.documentElement.dataset.saver ?? null);
const look = (page: Page) =>
  page.evaluate(() => {
    const s = window.__site!.getState();
    return { cityShown: s.cityShown, uiHidden: s.uiHidden, theme: s.theme, sound: s.sound };
  });
/** Everything the app keeps on the device. */
const stored = (page: Page) => page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));

/** Open the app with a short idle time, the animation clock on real time (the saver is timed). */
async function open(page: Page, flags: Record<string, string> = { saver: String(IDLE_MS) }): Promise<void> {
  await openApp(page, flags);
  await settle(page);
  await page.evaluate(() => window.__wheel!.manual(false));
}

/** Wait for the saver to start on its own (no input meanwhile). */
async function saving(page: Page): Promise<void> {
  await expect.poll(() => saver(page), { timeout: IDLE_MS * 8, message: 'the screen saver starts' }).toBe('on');
}

/**
 * A negative window, several idle times long. Nothing signals that the saver did not start, so the
 * check runs after it.
 */
const idleWindow = (page: Page) => page.evaluate((ms) => new Promise<void>((r) => setTimeout(r, ms)), IDLE_MS * 3);

test.describe('Screen saver', () => {
  test('starts after the idle time (city alone, interface hidden); a click on a category wakes it and does nothing else', async ({ page }) => {
    await open(page);
    const before = await look(page);
    const choices = await stored(page);
    const target = await arcPoint(page, (await categoryIds(page))[0]);
    await page.mouse.move(target.x, target.y);
    await page.mouse.move(5, 5);
    await saving(page);
    expect(await look(page)).toMatchObject({ cityShown: true, uiHidden: true });
    await expect(page.locator('html')).toHaveAttribute('data-ui', 'hidden');
    // No "click to show the interface" line over the saver, and nothing stored.
    await expect(page.locator('[data-ui-hint]')).toHaveCount(0);
    expect(await stored(page)).toEqual(choices);

    // The wake click lands on a category's arc: it wakes only, it does not hover or open it.
    await page.mouse.click(target.x, target.y);
    await expect.poll(() => saver(page)).toBeNull();
    await expect.poll(() => look(page)).toEqual(before);
    expect((await appState(page)).mode.kind).toBe('idle');
    expect(await stored(page)).toEqual(choices);
  });

  test('a key wakes it and does nothing else; the city switched off comes back off; the next key acts', async ({ page }) => {
    await open(page);
    await page.keyboard.press('c'); // city off
    await expect.poll(async () => (await look(page)).cityShown).toBe(false);
    const before = await look(page);
    const choices = await stored(page);
    await saving(page);
    expect(await look(page)).toMatchObject({ cityShown: true, uiHidden: true });
    expect(await stored(page), 'the saver stored nothing').toEqual(choices);
    await page.keyboard.press('e'); // the next tab, normally
    await expect.poll(() => saver(page)).toBeNull();
    await expect.poll(() => look(page)).toEqual(before);
    expect((await appState(page)).screen).toBe('skills');
    await page.keyboard.press('e');
    await expect.poll(async () => (await appState(page)).screen).toBe('experience');
  });

  test('a hidden interface stays hidden after the wake', async ({ page }) => {
    await open(page);
    await page.mouse.move(300, 300);
    await page.keyboard.press('h');
    await expect(page.locator('html')).toHaveAttribute('data-ui', 'hidden');
    await saving(page);
    await page.mouse.move(360, 340);
    await expect.poll(() => saver(page)).toBeNull();
    expect((await look(page)).uiHidden).toBe(true);
  });

  test('never over the lock screen', async ({ page }) => {
    await open(page);
    await page.keyboard.press('F2');
    await expect(page.getByRole('dialog', { name: 'Screen locked' })).toBeVisible();
    await idleWindow(page);
    expect(await saver(page)).toBeNull();
    expect(await page.evaluate(() => window.__site!.getState().lock)).toBe('clock');
  });

  test('never under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await idleWindow(page);
    expect(await saver(page)).toBeNull();
    expect((await look(page)).uiHidden).toBe(false);
  });

  test('off in test mode without ?saver', async ({ page }) => {
    await open(page, {});
    await idleWindow(page);
    expect(await saver(page)).toBeNull();
  });
});

test.describe('Screen saver on a phone', () => {
  test('never on a touch screen', { tag: '@mobile' }, async ({ page }) => {
    await open(page);
    await idleWindow(page);
    expect(await saver(page)).toBeNull();
    expect((await look(page)).uiHidden).toBe(false);
  });
});
