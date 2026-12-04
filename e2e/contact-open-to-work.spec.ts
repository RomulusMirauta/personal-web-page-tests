/**
 * Contact (app 4361–4363): Open to work lists 19 roles and an "Also open to" group, the work chips in four
 * rows (contract kinds, terms, hours, places), and folds the remote regions behind SHOW REGIONS / HIDE
 * REGIONS (always in the page for search engines). Email me and Message on LinkedIn sit on top of Find me
 * online, in equal halves. Download CV (the button, D and /cv/) is the static PDF in the app: no saved copy,
 * no live document export. The toggle's hover and focus brackets keep 8 CSS px from the regions text (4363).
 */
import type { Browser, Page } from '@playwright/test';
import { dispatch, openApp, settle } from './support/app';
import { expect, newContext, test } from './support/test';

const still = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));

async function openContact(page: Page, flags: Record<string, string | null> = {}): Promise<void> {
  await openApp(page, flags);
  await dispatch(page, { t: 'tab/set', screen: 'contact' });
  await settle(page);
  await still(page);
}

async function sized(browser: Browser, w: number, h: number) {
  const ctx = await newContext(browser, { viewport: { width: w, height: h } });
  return { page: await ctx.newPage(), close: () => ctx.close() };
}

const openToWork = (page: Page) => page.getByRole('region', { name: 'Open to work' });
const fact = (page: Page, name: string) => openToWork(page).locator('dl > div').filter({ has: page.locator(`dt[aria-label="${name}"]`) });

test.describe('Contact · Open to work', () => {
  test('19 roles and Also open to, the work chips in four groups, Based in alone', { tag: ['@critical', '@all-devices'] }, async ({ page }) => {
    await openContact(page);
    await expect(fact(page, 'Roles').locator('li')).toHaveCount(19);
    await expect(fact(page, 'Roles').locator('li').first()).toHaveText('Senior QA Automation Engineer');
    await expect(fact(page, 'Also open to').locator('li')).toHaveText(['Full-Stack Developer (Node.js + React)', 'AI-Assisted Full-Stack Developer']);
    const work = fact(page, 'Work').locator('ul');
    await expect(work).toHaveCount(4);
    await expect(work.nth(0)).toContainText('B2B');
    await expect(work.nth(3)).toContainText('Remote');
    await expect(fact(page, 'Based in').locator('dd')).toHaveText('Iași, Romania');
    await expect(openToWork(page)).not.toContainText('volunteer');
  });

  test('SHOW REGIONS unfolds the remote regions, HIDE REGIONS folds them; they stay in the page either way', { tag: '@all-devices' }, async ({ page }) => {
    await openContact(page);
    const remote = fact(page, 'Remote');
    await expect(remote).toContainText(/Worldwide, from anywhere/i);
    const regions = remote.locator('[data-regions]');
    await expect(regions).toHaveClass(/visually-hidden/);
    await expect(regions).toContainText('United States (US)');
    const show = remote.getByRole('button', { name: 'Show regions' });
    await expect(show).toHaveAttribute('aria-expanded', 'false');
    await show.click();
    const hide = remote.getByRole('button', { name: 'Hide regions' });
    await expect(hide).toHaveAttribute('aria-expanded', 'true');
    await expect(regions).toBeVisible();
    await hide.click();
    await expect(remote.getByRole('button', { name: 'Show regions' })).toHaveAttribute('aria-expanded', 'false');
    await expect(regions).toHaveClass(/visually-hidden/);
  });

  test('Email me and Message on LinkedIn sit on top of Find me online, in equal halves', async ({ page }) => {
    await openContact(page);
    const direct = page.locator('[data-direct-actions] a');
    await expect(direct).toHaveText(['Email me', /^Message on LinkedIn/]);
    const widths = await direct.evaluateAll((as) => as.map((a) => a.getBoundingClientRect().width));
    expect(Math.abs(widths[0]! - widths[1]!)).toBeLessThanOrEqual(1);
    // The first row of Find me online: above the CV buttons and the contact links.
    const actions = (await page.locator('[data-direct-actions]').boundingBox())!;
    const cv = (await page.getByRole('link', { name: 'Download CV' }).boundingBox())!;
    expect(actions.y + actions.height).toBeLessThanOrEqual(cv.y + 0.5);
  });

  test('Download CV, D and /cv/ give the static PDF in the app; no saved copy, no live document export', { tag: '@critical' }, async ({ page }) => {
    await openContact(page);
    const cv = page.getByRole('link', { name: 'Download CV' });
    await expect(cv).toHaveAttribute('href', /\/Romulus-Mirauta-CV\.pdf$/);
    await expect(cv).toHaveAttribute('download', '');
    await expect(cv).not.toHaveAttribute('target');
    await expect(page.getByRole('link', { name: /saved copy/i })).toHaveCount(0);
    await expect(page.locator('a[href*="export?format=pdf"]')).toHaveCount(0);
    for (const go of [() => cv.click(), () => page.keyboard.press('d')]) {
      const download = page.waitForEvent('download');
      await go();
      expect(new URL((await download).url()).pathname).toMatch(/\/Romulus-Mirauta-CV\.pdf$/);
    }
    await page.goto('cv/');
    const onCv = page.getByRole('link', { name: 'Download CV (PDF)' });
    await expect(onCv).toHaveAttribute('href', /\/Romulus-Mirauta-CV\.pdf$/);
    await expect(onCv).not.toHaveAttribute('target');
    await expect(page.getByRole('link', { name: /saved copy/i })).toHaveCount(0);
  });

  for (const [w, h] of [
    [1366, 768],
    [1536, 864],
    [1920, 911],
    [1920, 1080],
    [2560, 1440],
  ] as const) {
    test(`no chip alone on a row, every label on one line, the work chips in four rows, nothing scrolls (${w}×${h})`, async ({ browser }) => {
      const { page, close } = await sized(browser, w, h);
      await openContact(page);
      const m = await page.evaluate(() => {
        const rowsOf = (ul: Element) => {
          const rows: number[] = [];
          let at = Number.NaN;
          for (const li of ul.children) {
            const t = li.getBoundingClientRect().top;
            if (Math.abs(t - at) <= 0.5) rows[rows.length - 1]!++;
            else {
              rows.push(1);
              at = t;
            }
          }
          return rows;
        };
        const root = document.querySelector('section[aria-label="Contact"]')!;
        const lone = [...root.querySelectorAll('dl ul')].filter((ul) => ul.children.length >= 3 && rowsOf(ul).at(-1) === 1).map((ul) => ul.textContent);
        const labelLines = [...root.querySelectorAll('dl dt')].map((dt) => {
          const r = document.createRange();
          r.selectNodeContents(dt);
          return new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size;
        });
        const work = [...root.querySelectorAll('dl > div')].find((f) => f.querySelector('dt')!.textContent === 'Work')!;
        const workLines = new Set([...work.querySelectorAll('li')].map((li) => Math.round(li.getBoundingClientRect().top))).size;
        const scrolls = [...root.querySelectorAll('*')].some((e) => e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY));
        return { lone, labelLines, workLines, scrolls };
      });
      expect(m.lone).toEqual([]);
      expect(m.labelLines.every((n) => n === 1), String(m.labelLines)).toBe(true);
      expect(m.workLines).toBe(4);
      expect(m.scrolls).toBe(false);
      await close();
    });
  }

  for (const [w, h] of [
    [1280, 720],
    [1920, 1080],
    [2560, 1440],
  ] as const) {
    test(`the HIDE REGIONS brackets and focus ring keep at least 8 CSS px from the regions text (${w}×${h})`, async ({ browser }) => {
      const { page, close } = await sized(browser, w, h);
      await openContact(page, { cursor: null });
      await page.locator('button[aria-label="Show regions"]').click();
      await page.locator('button[aria-label="Hide regions"]').hover();
      await page.waitForFunction(() => document.querySelector('[data-corner]')?.parentElement?.hasAttribute('data-visible'));
      // The brackets ease on the engine clock (manual in test mode): run them onto the toggle.
      await page.evaluate(async () => {
        window.__wheel!.step(400);
        await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      });
      const gap = await page.evaluate(() => {
        const corners = Array.from(document.querySelectorAll<HTMLElement>('[data-corner]'));
        const bottom = Math.max(...corners.map((c) => c.getBoundingClientRect().bottom));
        const t = document.querySelector('button[aria-label="Hide regions"]')!.getBoundingClientRect();
        let top = Infinity;
        const walk = document.createTreeWalker(document.querySelector('[data-regions]')!, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          if (!n.textContent?.trim() || n.parentElement?.closest('.visually-hidden')) continue;
          const r = document.createRange();
          r.selectNodeContents(n);
          for (const x of Array.from(r.getClientRects())) if (x.height > 2) top = Math.min(top, x.top);
        }
        // The focus ring (2 px outline, 2 px offset) sits inside the brackets.
        return { brackets: top - bottom, focus: top - (t.bottom + 4) };
      });
      expect(gap.brackets, `brackets to the regions text: ${gap.brackets}`).toBeGreaterThanOrEqual(8);
      expect(gap.focus).toBeGreaterThanOrEqual(8);
      await close();
    });
  }
});
