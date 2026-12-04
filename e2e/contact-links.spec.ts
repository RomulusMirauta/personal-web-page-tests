import type { Page } from '@playwright/test';
import { dispatch, openApp, settle } from './support/app';
import { isExactBusinessPhone } from './support/privacy';
import { expect, test } from './support/test';

/**
 * Contact (4355–4356): "Find me online" (was "Every way to reach me") gathers every contact, the
 * business phone among them, plus six newer links (Resume as a Google Doc, Discord, WhatsApp to the
 * business number, the Hearthstone collection, PayPal, Buy Me a Coffee), each opening a new tab with
 * its icon. On desktop Open to work fills the left column and Find me online the right one: Email me
 * and Message on LinkedIn first, then the CV buttons, then two columns of links from 1024 px up so the
 * tab fits 1920×1080 without scrolling (4361). A phone puts one merged section on top (Email me and
 * LinkedIn, the CV buttons, then the contacts), then Open to work, in one column, and Tab follows what
 * is seen.
 */
const NEW_LINKS = [
  ['whatsapp', 'WhatsApp', /^https:\/\/wa\.me\/\d{11}$/],
  ['resume', 'Resume (Google Doc)', /^https:\/\/docs\.google\.com\/document\/d\//],
  ['discord', 'Discord', /^https:\/\/discord\.com\/users\/\d+$/],
  ['hsreplay', 'Hearthstone collection', /^https:\/\/hsreplay\.net\/collection\//],
  ['paypal', 'PayPal', /^https:\/\/www\.paypal\.com\/paypalme\//],
  ['buymeacoffee', 'Buy Me a Coffee', /^https:\/\/buymeacoffee\.com\//],
] as const;

const contactRegion = (page: Page) => page.locator('section[aria-label="Contact"]');
const findMeOnline = (page: Page) => page.getByRole('region', { name: 'Find me online' });
/** The Contact tab's section headings, in DOM order. */
const headings = (page: Page) => contactRegion(page).locator('h3').evaluateAll((hs) => hs.map((h) => h.getAttribute('aria-label') ?? h.textContent?.trim()));

async function openContact(page: Page): Promise<void> {
  await openApp(page);
  await dispatch(page, { t: 'tab/set', screen: 'contact' });
  await settle(page);
  // The sections slide in (CSS): measure once they rest.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));
}

test.describe('Contact: Find me online', () => {
  test('the six newer links, each in a new tab with its icon; WhatsApp calls the business number; no other WhatsApp link', { tag: '@critical' }, async ({ page }) => {
    await openContact(page);
    const list = findMeOnline(page);
    await expect(list).toBeVisible();
    for (const [type, name, href] of NEW_LINKS) {
      const link = list.locator(`a[data-contact="${type}"]`);
      await expect(link, type).toHaveCount(1);
      await expect(link, type).toContainText(name);
      expect(await link.getAttribute('href'), type).toMatch(href);
      await expect(link, type).toHaveAttribute('target', '_blank');
      await expect(link, type).toHaveAccessibleName(/\(opens in a new tab\)$/);
      await expect(link.locator('svg use').first(), `${type}: an icon`).toHaveAttribute('href', /#i-(tabler|si)-/);
    }
    const wa = (await list.locator('a[data-contact="whatsapp"]').getAttribute('href'))!;
    expect(isExactBusinessPhone(wa.replace('https://wa.me/', '')), 'wa.me/<the business number>').toBe(true);
    expect(await page.locator('a[href*="wa.me"], a[href*="whatsapp.com"]').count()).toBe(1);
    // The business number is a contact like the others, never a "secondary" one.
    await expect(contactRegion(page)).not.toContainText(/secondary/i);
  });

  test('the Phone row dials the business number in full (tel:+40…), in the same tab', { tag: '@critical' }, async ({ page }) => {
    await openContact(page);
    const row = findMeOnline(page).locator('a[data-contact="phone"]');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('Phone');
    const href = (await row.getAttribute('href'))!;
    expect(href).toMatch(/^tel:\+/);
    expect(isExactBusinessPhone(href.slice('tel:'.length))).toBe(true);
    await expect(row).not.toHaveAttribute('target', /./);
    expect(await page.locator('a[href^="tel:"]').count(), 'one tel: link').toBe(1);
    expect(await page.locator('a[href^="sms:"]').count(), 'no sms: link').toBe(0);
  });

  test('a long link detail is cut at its end with an ellipsis on one line; its full address stays in the href', async ({ page }) => {
    await openContact(page);
    const resume = findMeOnline(page).locator('a[data-contact="resume"]');
    const m = await resume.locator('[class*="contactDetail"]').evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        text: el.textContent ?? '',
        cut: el.scrollWidth > el.clientWidth,
        ellipsis: cs.textOverflow,
        lines: Math.round(el.getBoundingClientRect().height / parseFloat(cs.lineHeight || '20')),
      };
    });
    expect(m.text).toMatch(/^docs\.google\.com\/document\/d\//);
    expect(m.ellipsis).toBe('ellipsis');
    expect(m.cut, 'the shown detail is cut').toBe(true);
    expect(m.lines).toBeLessThanOrEqual(1);
    expect((await resume.getAttribute('href'))!).toContain(m.text);
  });

  for (const [w, h] of [
    [1920, 1080],
    [1280, 720],
  ] as const) {
    test(`desktop ${w}×${h}: Open to work on the left, Find me online beside it with the CV buttons above the contacts`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await openContact(page);
      expect(await headings(page)).toEqual(['Open to work', 'Find me online']);
      await expect(page.getByRole('region', { name: 'CV and contact card' })).toHaveCount(0);
      const box = async (name: string) => (await page.getByRole('region', { name }).boundingBox())!;
      const open = await box('Open to work');
      const links = await box('Find me online');
      // The CV buttons sit inside Find me online, above the first contact row.
      const cv = (await findMeOnline(page).getByRole('link', { name: 'Download CV' }).boundingBox())!;
      const firstContact = (await page.locator('a[data-contact]').first().boundingBox())!;
      expect(cv.y + cv.height).toBeLessThanOrEqual(firstContact.y + 1);
      expect(links.x, 'Find me online on the right').toBeGreaterThan(open.x + open.width);
      expect(Math.abs(links.y - open.y), 'both columns start at the top').toBeLessThan(1);
      const screen = (await contactRegion(page).boundingBox())!;
      for (const b of [open, links]) expect(b.x + b.width).toBeLessThanOrEqual(screen.x + screen.width + 1);
    });
  }

  test('desktop 1920×1080: the tab fits without scrolling, the links in two columns, the notes under them', async ({ page }) => {
    await openContact(page);
    const fit = await page.evaluate(() => {
      const area = document.querySelector<HTMLElement>('section[aria-label="Contact"] [data-scroll]')!;
      const lefts = [...document.querySelectorAll<HTMLElement>('a[data-contact]')].map((a) => Math.round(a.getBoundingClientRect().left));
      return { scrolls: area.scrollHeight > area.clientHeight + 1, columns: new Set(lefts).size };
    });
    expect(fit.scrolls, 'no scrolling').toBe(false);
    expect(fit.columns, 'two columns of links').toBe(2);
    const links = (await findMeOnline(page).boundingBox())!;
    const privacy = (await contactRegion(page).locator('[data-privacy]').boundingBox())!;
    expect(privacy.y, 'the privacy note under the links').toBeGreaterThan(links.y + links.height - 1);
    expect(privacy.x).toBeGreaterThanOrEqual(links.x - 1);
  });

  test('phone: one merged section on top (Email me and LinkedIn, the CV buttons, then the contacts) in one column, then Open to work; Tab follows that order', { tag: '@mobile' }, async ({ page }) => {
    await openContact(page);
    expect(await headings(page)).toEqual(['Find me online', 'Open to work']);
    const names = await findMeOnline(page)
      .locator('a')
      .evaluateAll((as) => as.map((a) => a.getAttribute('aria-label') ?? a.getAttribute('data-contact') ?? a.textContent?.trim()));
    expect(names.slice(0, 5)).toEqual(['Email me', 'Message on LinkedIn (opens in a new tab)', 'Download CV', 'Save vCard', 'View full CV']);
    const lefts = await page.locator('a[data-contact]').evaluateAll((as) => [...new Set(as.map((a) => Math.round(a.getBoundingClientRect().left)))]);
    expect(lefts, 'one column of contacts').toHaveLength(1);
    // Visual order = DOM order: each link sits below, or right of, the one before it.
    const boxes = await contactRegion(page)
      .locator('a')
      .evaluateAll((as) => as.map((a) => a.getBoundingClientRect()).map((r) => ({ top: Math.round(r.top), left: Math.round(r.left) })));
    for (let i = 1; i < boxes.length; i++) {
      const [a, b] = [boxes[i - 1], boxes[i]];
      expect(b.top > a.top || (b.top === a.top && b.left > a.left), `link ${i} follows link ${i - 1}`).toBe(true);
    }
  });
});
