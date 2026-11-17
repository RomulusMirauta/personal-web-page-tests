import { expect, test } from '@playwright/test';
import { NOINDEX, addNoindex, keepInPublishedReport, lastRun } from '../scripts/pages-report';

/** The nightly report published on GitHub Pages: what it keeps, what it drops, what it adds. */

test('the published report keeps the page, its assets and screenshots, and drops traces and videos', () => {
  for (const kept of ['index.html', 'data/0a1b.png', 'data/0a1b.jpeg', 'data/0a1b.md', 'data/0a1b.txt', 'assets/app.js']) {
    expect(keepInPublishedReport(kept), kept).toBe(true);
  }
  for (const dropped of ['data/0a1b.zip', 'data/0a1b.webm', 'data\\0a1b.WEBM', 'trace/index.html', 'trace/sw.bundle.js']) {
    expect(keepInPublishedReport(dropped), dropped).toBe(false);
  }
});

test('index.html gets one noindex meta right after <head>', () => {
  const html = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Report</title></head><body></body></html>';
  const once = addNoindex(html);
  expect(once).toContain(`<head>\n${NOINDEX}<meta charset`);
  expect(addNoindex(once)).toBe(once);
  expect(addNoindex('<html><head lang="en"></head></html>')).toContain(`<head lang="en">\n${NOINDEX}`);
  expect(() => addNoindex('<html></html>')).toThrow();
});

test('last-run.json carries the date, the counts and the run URL', () => {
  const run = lastRun(
    { startTime: '2026-11-18T05:17:03.000Z', duration: 241_000.4, expected: 480, unexpected: 2, flaky: 1, skipped: 5 },
    'https://github.com/o/r/actions/runs/1',
    'https://example.org',
  );
  expect(run).toEqual({
    date: '2026-11-18T05:17:03.000Z',
    durationMs: 241_000,
    passed: 480,
    failed: 2,
    flaky: 1,
    skipped: 5,
    total: 488,
    status: 'failed',
    runUrl: 'https://github.com/o/r/actions/runs/1',
    appUrl: 'https://example.org',
  });
  const now = new Date('2026-01-01T00:00:00Z');
  expect(lastRun({}, null, null, now)).toMatchObject({ date: now.toISOString(), durationMs: null, total: 0, status: 'passed' });
  expect(lastRun({ expected: 3, flaky: 1 }, null, null, now).status).toBe('passed');
});
