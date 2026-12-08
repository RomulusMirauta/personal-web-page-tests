import type { Page, Route } from '@playwright/test';

/**
 * Live-data states (ported from the app's own suite, 4365) for a deployed build. Under ?test=1 the app
 * reads its live figures only when sessionStorage "live-reads" is "1"; "no-snapshot" = "1" (4365+) renders as if the
 * build had saved no figures.
 */
export const LIVE_READS_KEY = 'live-reads';
export const NO_SNAPSHOT_KEY = 'no-snapshot';

export const DATA_STATES = ['off', 'live-normal', 'live-failed', 'large', 'stale', '404-html', 'slow'] as const;
export type DataState = (typeof DATA_STATES)[number];

export const DATES = {
  today: null,
  '2027-12-15': '2027-12-15T12:00:00+02:00',
  '2028-09-27': '2028-09-27T12:00:00+02:00',
  '2029-12-31': '2029-12-31T12:00:00+02:00',
} as const;
export type DateKey = keyof typeof DATES;

export const FULL = process.env.DATA_FULL === '1';
export const LAST_RUN = /\/personal-web-page-tests\/last-run\.json/;
export const COUNTER = /goatcounter\.com\/counter\/TOTAL\.json/;
export const SLOW_MS = 5000;
const DAY_MS = 86_400_000;
const CORS = { 'access-control-allow-origin': '*' };

function runOf(state: DataState, now: Date) {
  const date = new Date(now.getTime() - DAY_MS).toISOString();
  if (state === 'live-failed') return { date, passed: 589, failed: 3, flaky: 0, skipped: 0 };
  if (state === 'large') return { date, passed: 99_999, failed: 12_345, flaky: 0, skipped: 0 };
  return { date, passed: 592, failed: 0, flaky: 0, skipped: 0 };
}

function countOf(state: DataState, url: string): string {
  const period = /start=(\w+)/.exec(url)?.[1] ?? 'total';
  const large: Record<string, string> = { week: '123,456', month: '456,789', year: '1,234,567', total: '4,567,890' };
  const small: Record<string, string> = { week: '24', month: '101', year: '1,101', total: '1,101' };
  return (state === 'large' ? large : small)[period] ?? '1';
}

/** Put a page (not yet navigated) in a state; "today" keeps the real clock (a deployed build's "today"). */
export async function applyState(page: Page, state: DataState, date: DateKey = 'today', opts: { noSnapshot?: boolean } = {}): Promise<Date> {
  const iso = DATES[date];
  const now = iso ? new Date(iso) : new Date();
  if (iso) await page.clock.setFixedTime(now);
  await page.addInitScript(
    ({ live, noSnap, liveKey, snapKey }) => {
      try {
        if (live) sessionStorage.setItem(liveKey, '1');
        if (noSnap) sessionStorage.setItem(snapKey, '1');
      } catch {
        /* no storage */
      }
    },
    { live: state !== 'off', noSnap: Boolean(opts.noSnapshot), liveKey: LIVE_READS_KEY, snapKey: NO_SNAPSHOT_KEY },
  );
  if (state === 'off') return now;
  const answer = async (route: Route, body: unknown) => {
    if (state === 'stale') return route.abort();
    if (state === '404-html') return route.fulfill({ status: 404, contentType: 'text/html', headers: CORS, body: '<!doctype html><title>404</title>' });
    if (state === 'slow') await new Promise((r) => setTimeout(r, SLOW_MS));
    await route.fulfill({ contentType: 'application/json', headers: CORS, body: JSON.stringify(body) }).catch(() => {});
  };
  await page.route(LAST_RUN, (route) => answer(route, runOf(state, now)));
  await page.route(COUNTER, (route) => answer(route, { count: countOf(state, route.request().url()), count_unique: '1' }));
  return now;
}

export async function liveSettled(page: Page, timeout = SLOW_MS + 4000): Promise<void> {
  await page.waitForFunction(() => document.querySelectorAll('[data-status="loading"]').length === 0, null, { timeout });
}
