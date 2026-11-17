/**
 * Prepares the merged Playwright HTML report for GitHub Pages (the nightly run's public report).
 *
 *   node scripts/pages-report.ts --report playwright-report --results merged-results.json \
 *     --out _site --run-url https://github.com/<owner>/<repo>/actions/runs/<id> --app-url https://…
 *
 * - copies the report without traces and videos (test names, results, errors and screenshots stay);
 * - adds <meta name="robots" content="noindex"> to index.html, so the report stays out of search engines;
 * - writes last-run.json next to it: when the run started, its counts and its URL. GitHub Pages
 *   serves it with `Access-Control-Allow-Origin: *`, so the app can read it later.
 *
 * Plain Node (24 runs TypeScript directly), no dependencies.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const NOINDEX = '<meta name="robots" content="noindex">';

/** Attachments that are never published: trace archives and videos (they replay every page in full). */
const DROPPED_FILE = /\.(zip|webm|mp4|trace)$/i;
/** The report's embedded trace viewer: without traces it has nothing to show. */
const DROPPED_DIR = new Set(['trace']);

/** True for a report file that may be published (the path is relative to the report folder). */
export function keepInPublishedReport(relative: string): boolean {
  const parts = relative.split(/[\\/]/).filter(Boolean);
  if (parts.length === 0) return true;
  if (DROPPED_DIR.has(parts[0])) return false;
  return !DROPPED_FILE.test(parts[parts.length - 1]);
}

/** index.html with the noindex meta right after <head> (once, however often it runs). */
export function addNoindex(html: string): string {
  if (/<meta\s+name=["']robots["']/i.test(html)) return html;
  const head = /<head(\s[^>]*)?>/i.exec(html);
  if (!head) throw new Error('index.html has no <head>');
  const at = head.index + head[0].length;
  return `${html.slice(0, at)}\n${NOINDEX}${html.slice(at)}`;
}

/** The subset of Playwright's JSON report this script reads. */
export interface JsonReportStats {
  startTime?: string;
  duration?: number;
  expected?: number;
  unexpected?: number;
  flaky?: number;
  skipped?: number;
}

export interface LastRun {
  date: string;
  durationMs: number | null;
  passed: number;
  failed: number;
  flaky: number;
  skipped: number;
  total: number;
  status: 'passed' | 'failed';
  runUrl: string | null;
  appUrl: string | null;
}

export function lastRun(stats: JsonReportStats, runUrl: string | null, appUrl: string | null, now = new Date()): LastRun {
  const n = (v: number | undefined) => (Number.isFinite(v) && (v as number) >= 0 ? Math.round(v as number) : 0);
  const passed = n(stats.expected);
  const failed = n(stats.unexpected);
  const flaky = n(stats.flaky);
  const skipped = n(stats.skipped);
  const started = stats.startTime ? new Date(stats.startTime) : now;
  return {
    date: (Number.isNaN(started.getTime()) ? now : started).toISOString(),
    durationMs: Number.isFinite(stats.duration) ? Math.round(stats.duration as number) : null,
    passed,
    failed,
    flaky,
    skipped,
    total: passed + failed + flaky + skipped,
    status: failed > 0 ? 'failed' : 'passed',
    runUrl,
    appUrl,
  };
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

function main(): void {
  const report = path.resolve(arg('report') ?? 'playwright-report');
  const out = path.resolve(arg('out') ?? '_site');
  const results = arg('results');
  if (!existsSync(path.join(report, 'index.html'))) throw new Error(`no HTML report in ${report}`);

  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(report, out, {
    recursive: true,
    filter: (src) => keepInPublishedReport(path.relative(report, src)),
  });

  const index = path.join(out, 'index.html');
  writeFileSync(index, addNoindex(readFileSync(index, 'utf8')));

  // Without the JSON results (a merge that failed half-way) the counts are unknown: say so, as zeros.
  let stats: JsonReportStats = {};
  if (results && existsSync(results)) stats = (JSON.parse(readFileSync(results, 'utf8')) as { stats?: JsonReportStats }).stats ?? {};
  const summary = lastRun(stats, arg('run-url') || null, arg('app-url') || null);
  writeFileSync(path.join(out, 'last-run.json'), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(`pages report: ${out} (${summary.passed} passed, ${summary.failed} failed, ${summary.flaky} flaky, ${summary.skipped} skipped)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();
