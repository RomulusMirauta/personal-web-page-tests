import type { Page } from '@playwright/test';
import { dispatch, openApp, settle } from './support/app';
import { expect, test } from './support/test';

/**
 * Timeline content (app 4355–4363), checked from what the screens show:
 *   - the Freelancing side role (Senior QA Automation Engineer, freelance, remote, Aug 2020 to now) on
 *     Experience, and named "alongside" a career break on Education;
 *   - each career break lists its items newest first (undated ones last), so the refreshers read
 *     Playwright, then Cypress, then Selenium;
 *   - the credentials line ends "Copies on request" (no certificate images).
 */

async function show(page: Page, screen: string): Promise<void> {
  await dispatch(page, { t: 'tab/set', screen });
  await settle(page);
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * "Feb 2026", "Dec 2025 – Feb 2026", "Aug – Sep 2025", "2019 – Jul 2020" → [start, end] in months since year 0
 * (a bare year starts in its January); null if undated.
 */
function monthRange(text: string): [number, number] | null {
  const parts = text.trim().split(/\s*[–-]\s*/);
  const parse = (s: string, fallbackYear?: number): number | null => {
    const m = /^([A-Za-z]{3})[a-z]*\.?(?:\s+(\d{4}))?$/.exec(s.trim());
    if (!m) return null;
    const month = MONTHS.indexOf(m[1].toLowerCase());
    const year = m[2] ? Number(m[2]) : fallbackYear;
    return month < 0 || year === undefined ? null : year * 12 + month;
  };
  const end = parse(parts[parts.length - 1]);
  if (end === null) return null;
  const bareYear = parts.length > 1 ? /^(\d{4})$/.exec(parts[0].trim()) : null;
  const start = bareYear ? Number(bareYear[1]) * 12 : parts.length > 1 ? parse(parts[0], Math.floor(end / 12)) : end;
  return start === null ? null : [start, end];
}

test.describe('timeline content', () => {
  test('Experience: the Freelancing side role, freelance and remote, since Aug 2020', { tag: '@critical' }, async ({ page }) => {
    await openApp(page);
    await show(page, 'experience');
    const role = page.locator('section[aria-label="Experience"] li[data-kind="role"]').filter({ hasText: 'Freelancing' });
    await expect(role).toHaveCount(1);
    await expect(role.locator('h4, h3').first()).toHaveText(/^Senior QA Automation Engineer$/);
    const text = await role.innerText();
    expect(text).toMatch(/aug 2020\s*[–-]\s*present/i);
    expect(text).toMatch(/\bfreelance\b/i);
    expect(text).toMatch(/\bremote\b/i);
  });

  test('Experience: every job opened (W) tells its full story (app 4361–4362 texts)', async ({ page }) => {
    await openApp(page);
    await show(page, 'experience');
    await page.keyboard.press('w');
    await expect(page.locator('section[aria-label="Experience"] li[data-entry]:not([data-open])')).toHaveCount(0);
    const job = (org: string) => page.locator('section[aria-label="Experience"] li[data-kind="role"]').filter({ hasText: org });
    // Flixier: the crawlers' scale and stack, the bug tracker's proof, pricing checks without a VPN or proxy.
    await expect(job('Flixier')).toContainText('4,000+ URLs and 2,000+ pages');
    await expect(job('Flixier')).toContainText('Puppeteer (JS) + Apps Script');
    await expect(job('Flixier')).toContainText('400+ bugs');
    await expect(job('Flixier')).toContainText('without a VPN or proxy');
    // Suvoda's move to SaaS, Heaven Solutions' medical-device standards, SCC's accounts and tickets.
    await expect(job('Suvoda')).toContainText('SaaS');
    await expect(job('Heaven Solutions')).toContainText('ISO 13485 and IEC 62304');
    for (const tool of ['Active Directory', 'Okta', 'TeamViewer', 'ServiceNow']) await expect(job('SCC')).toContainText(tool);
  });

  test('Education: each career break lists its items newest first, undated ones last; the refreshers read Playwright, Cypress, Selenium', async ({ page }) => {
    await openApp(page);
    await show(page, 'education');
    const breaks = await page.locator('section[aria-label="Education"] li[data-kind="gap"]').evaluateAll((lis) =>
      lis.map((li) => ({
        title: li.querySelector('h4, h3')?.textContent?.trim() ?? '',
        items: [...li.querySelectorAll(':scope ul > li')].map((item) => ({
          dates: item.querySelector('[data-date], [class*="itemDates"]')?.textContent?.trim() ?? '',
          text: (item.querySelector('[data-text], [class*="itemText"]') ?? item).textContent?.trim() ?? '',
        })),
      })),
    );
    const withItems = breaks.filter((b) => b.items.length > 1);
    expect(withItems.length, 'a career break with several items').toBeGreaterThan(0);
    for (const b of withItems) {
      const ranges = b.items.map((i) => (i.dates ? monthRange(i.dates) : null));
      const firstUndated = ranges.findIndex((r) => r === null);
      if (firstUndated >= 0) expect(ranges.slice(firstUndated).every((r) => r === null), `${b.title}: undated items last`).toBe(true);
      const dated = ranges.filter((r): r is [number, number] => r !== null);
      for (let i = 1; i < dated.length; i++) {
        const [a, c] = [dated[i - 1], dated[i]];
        // Newest first: by end month, then by start month.
        expect(c[1] < a[1] || (c[1] === a[1] && c[0] <= a[0]), `${b.title}: "${b.items[i].dates}" after "${b.items[i - 1].dates}"`).toBe(true);
      }
    }
    const all = withItems.flatMap((b) => b.items.map((i) => i.text));
    const at = (name: string) => all.findIndex((t) => t.toLowerCase().startsWith(`${name.toLowerCase()} refresher`));
    const [pw, cy, se] = [at('Playwright'), at('Cypress'), at('Selenium')];
    expect(pw, 'a Playwright refresher').toBeGreaterThanOrEqual(0);
    expect(pw).toBeLessThan(cy);
    expect(cy).toBeLessThan(se);
  });

  test('Education: the side role is named alongside the career break; the credentials end "Copies on request"', async ({ page }) => {
    await openApp(page);
    await show(page, 'education');
    const region = page.locator('section[aria-label="Education"]');
    await expect(region).toContainText(/Alongside:[\s\S]*Senior QA Automation Engineer \(Freelancing, since 2020\)/);
    const credentials = region.locator('p, li, div').filter({ hasText: /^Certificates?:/ }).last();
    await expect(credentials).toHaveText(/· Copies on request$/);
    // No certificate images anywhere.
    expect(await region.locator('img').evaluateAll((imgs) => imgs.filter((i) => /certif/i.test(`${i.getAttribute('src')} ${i.getAttribute('alt')}`)).length)).toBe(0);
  });
});
