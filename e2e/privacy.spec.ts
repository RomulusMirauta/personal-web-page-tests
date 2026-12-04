import type { Page } from '@playwright/test';
import { dispatch, openApp, screenOrder, settle } from './support/app';
import { hasBusinessPhone, isExactBusinessPhone, otherPhones, phoneLinkProblems } from './support/privacy';
import { expect, test } from './support/test';

/**
 * Privacy: since 4355 the public pages show one phone number, the owner's business number, and no
 * other, in any spelling, anywhere a visitor or a crawler can read it: the visible text, the HTML,
 * the structured data (JSON-LD) and the contact card (vCard) the pages link to. A tel: link dials
 * it in full (+40…), WhatsApp is only wa.me/<its digits>, and no sms: or whatsapp.com link ships.
 * The suite knows the number only by its hash (support/privacy.ts).
 */

/** Every number other than the business one, and every bad phone / WhatsApp link, in a text. */
function problems(where: string, text: string): string[] {
  return [...otherPhones(text).map((m) => `${where}: another number near ${m}`), ...phoneLinkProblems(text).map((p) => `${where}: ${p}`)];
}

async function jsonLd(page: Page): Promise<string[]> {
  return page.locator('script[type="application/ld+json"]').allTextContents();
}

async function visibleText(page: Page): Promise<string> {
  return page.evaluate(() => document.body.innerText);
}

/** The "telephone" values of the JSON-LD blocks, wherever they sit in the graph. */
function telephones(blocks: string[]): string[] {
  const out: string[] = [];
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) {
        if (k === 'telephone') out.push(...(Array.isArray(x) ? x : [x]).map(String));
        else walk(x);
      }
  };
  for (const block of blocks) walk(JSON.parse(block));
  return out;
}

test.describe('privacy: only the business phone number on the public pages', { tag: ['@all-devices', '@critical'] }, () => {
  test('the app: HTML, JSON-LD and the visible text of every screen', async ({ page }) => {
    await openApp(page);
    await settle(page);
    const found = [...problems('/ HTML', await page.content()), ...problems('/ JSON-LD', (await jsonLd(page)).join('\n'))];
    for (const screen of await screenOrder(page)) {
      await dispatch(page, { t: 'tab/set', screen });
      await settle(page);
      found.push(...problems(`#/${screen} text`, await visibleText(page)), ...problems(`#/${screen} HTML`, await page.content()));
    }
    expect(found, found.join('\n')).toEqual([]);
  });

  test('the JSON-LD names the business number as the telephone, and only it', async ({ page }) => {
    await openApp(page);
    const phones = telephones(await jsonLd(page));
    expect(phones.length, 'a telephone in the structured data').toBeGreaterThan(0);
    for (const t of phones) expect(isExactBusinessPhone(t), `JSON-LD telephone "${t}" is the business number in full`).toBe(true);
  });

  test('the server-rendered HTML of / and /cv/', async ({ request }) => {
    const found: string[] = [];
    for (const path of ['/', '/cv/']) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(200);
      found.push(...problems(`${path} (as served)`, await response.text()));
    }
    expect(found, found.join('\n')).toEqual([]);
  });

  test('/cv/: visible text, JSON-LD and the linked vCard (one TEL: the business number)', async ({ page, request }) => {
    await page.goto('/cv/');
    const text = await visibleText(page);
    const found = [...problems('/cv/ text', text), ...problems('/cv/ HTML', await page.content()), ...problems('/cv/ JSON-LD', (await jsonLd(page)).join('\n'))];
    expect(hasBusinessPhone(text), '/cv/ shows the business number').toBe(true);
    const cards = await page.locator('a[href$=".vcf"]').evaluateAll((as) => [...new Set(as.map((a) => (a as HTMLAnchorElement).href))]);
    expect(cards.length, 'a vCard link').toBeGreaterThan(0);
    for (const href of cards) {
      const response = await request.get(href);
      expect(response.status(), href).toBe(200);
      const card = await response.text();
      expect(card, `${href} is a vCard`).toMatch(/^BEGIN:VCARD/);
      const tels = [...card.matchAll(/^TEL[;:][^\r\n]*$/gim)].map((m) => m[0]);
      expect(tels, `${href}: one TEL property`).toHaveLength(1);
      // The value after the property name (a "tel:" URI or the plain number).
      const value = tels[0].replace(/^TEL[^:]*:/i, '').replace(/^tel:/i, '');
      expect(isExactBusinessPhone(value), `${href}: TEL "${value}" is the business number in full`).toBe(true);
      found.push(...problems(href, card));
    }
    expect(found, found.join('\n')).toEqual([]);
  });
});
