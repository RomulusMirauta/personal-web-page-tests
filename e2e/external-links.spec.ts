import type { Page } from '@playwright/test';
import { openApp } from './support/app';
import { expect, test } from './support/test';

/**
 * @weekly — every external link the app and /cv/ show still answers (2xx or 3xx). Sites that refuse automated
 * clients are skipped, not failed: LinkedIn (HTTP 999), Discord and Linktree (bot blocks; Linktree answers 406 to
 * CI runners and 200 to people). The daily run leaves this spec out (playwright.config.ts lets @weekly in only with
 * WEEKLY=1); .github/workflows/weekly-links.yml runs it.
 */
const SKIP = [
  { host: /(^|\.)linkedin\.com$/, status: [999, 403, 429] },
  { host: /(^|\.)discord\.(gg|com)$/, status: [403, 429] },
  { host: /(^|\.)linktr\.ee$/, status: [403, 406, 429] },
];

async function externalLinks(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const own = location.origin;
    return [...new Set([...document.querySelectorAll<HTMLAnchorElement>('a[href^="http"]')].map((a) => a.href).filter((h) => !h.startsWith(own)))];
  });
}

test('every external link answers 2xx/3xx (LinkedIn 999, Discord and Linktree bot blocks skipped)', { tag: '@weekly' }, async ({ page, request }) => {
  test.setTimeout(300_000);
  await openApp(page);
  const links = new Set(await externalLinks(page));
  await page.goto('/cv/');
  for (const l of await externalLinks(page)) links.add(l);
  const failed: string[] = [];
  const skipped: string[] = [];
  for (const url of [...links].sort()) {
    const host = new URL(url).hostname;
    let status = 0;
    try {
      const res = await request.get(url, { maxRedirects: 0, timeout: 20_000, failOnStatusCode: false, headers: { 'user-agent': 'Mozilla/5.0 (link check; personal-web-page-tests)' } });
      status = res.status();
    } catch (e) {
      failed.push(`${url}: ${String(e).slice(0, 80)}`);
      continue;
    }
    if (status >= 200 && status < 400) continue;
    if (SKIP.some((s) => s.host.test(host) && s.status.includes(status))) skipped.push(`${url}: ${status}`);
    else failed.push(`${url}: HTTP ${status}`);
  }
  test.info().annotations.push({ type: 'checked', description: `${links.size} links; skipped ${skipped.length}: ${skipped.join(' | ')}` });
  expect(failed).toEqual([]);
});
