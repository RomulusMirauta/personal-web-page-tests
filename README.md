# Playwright E2E suite for a portfolio app

<p><br><img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fromulus-mirauta.goatcounter.com%2Fcounter%2FTOTAL.json%3Fstart%3Dweek&amp;query=%24.count&amp;label=Views%20per%20week&amp;color=1f6f5c&amp;labelColor=232826&amp;cacheSeconds=600" alt="Views per week" width="174"> <img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fromulus-mirauta.goatcounter.com%2Fcounter%2FTOTAL.json%3Fstart%3Dmonth&amp;query=%24.count&amp;label=per%20month&amp;color=1f6f5c&amp;labelColor=232826&amp;cacheSeconds=600" alt="per month" width="130"> <img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fromulus-mirauta.goatcounter.com%2Fcounter%2FTOTAL.json%3Fstart%3Dyear&amp;query=%24.count&amp;label=per%20year&amp;color=1f6f5c&amp;labelColor=232826&amp;cacheSeconds=600" alt="per year" width="116"> <img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fromulus-mirauta.goatcounter.com%2Fcounter%2FTOTAL.json&amp;query=%24.count&amp;label=total&amp;color=1f6f5c&amp;labelColor=232826&amp;cacheSeconds=600" alt="total" width="84"><br><br></p>

Black-box end-to-end tests for my portfolio app, **[romulus-mirauta.vercel.app](https://romulus-mirauta.vercel.app)**:
an animated, keyboard-first "business card" whose landing page is a radial skill wheel, with Profile, Contact,
QA Lab, Experience, Education and Projects screens, a Controls screen with an Accessibility fly-out, a lock
screen and a screen saver, and a printable, no-JavaScript `/cv/` page.

The suite checks what a visitor gets: every journey by keyboard, pointer and touch; WCAG 2.2 AA (axe on every
view, focus, contrast, target size, text floors at high zoom); the layout rules the app is designed to (every
desktop two-column screen ends its columns on one common line above the footer); the content that matters to
recruiters (the roles and work terms on Contact, the jobs on Experience, the figures on QA Lab and Projects,
the Education timeline and its dates); and what ships (CSP, privacy, structured data, the `/cv/` page).

The app's source is private. This repository is the **E2E layer** of its test suite, ported so that it runs
against the production URL on its own, without any application code. It runs every day in GitHub Actions.

[![Nightly E2E](https://github.com/RomulusMirauta/personal-web-page-tests/actions/workflows/e2e.yml/badge.svg?event=schedule)](https://github.com/RomulusMirauta/personal-web-page-tests/actions/workflows/e2e.yml?query=event%3Aschedule)

- **Latest report:** [romulusmirauta.github.io/personal-web-page-tests](https://romulusmirauta.github.io/personal-web-page-tests/),
  the merged HTML report of the last nightly run against production: test names, results, errors and failure
  screenshots and failure videos. Traces are left out of this public copy, and the page asks search engines not to index it.
- **Last nightly run:** [`last-run.json`](https://romulusmirauta.github.io/personal-web-page-tests/last-run.json)
  sits next to the report: when the run started, how long it took, its passed / failed / flaky / skipped counts
  and a link to the GitHub Actions run, so the app (or anyone) can show the latest result.

| | |
|---|---|
| Tests | **629** Playwright tests in 64 spec files against production (554 desktop, 75 phone; 5 of them `@prod-live`), 624 against any other URL, + 1 weekly link check + 44 unit tests |
| Run time | ~4 min for the full suite locally on 12 workers (7.4 min on 4 workers for app 4367); ~4–5 min on CI (4 shards) |
| Browsers | Chromium desktop 1920×1080 · Chromium phone 411×776 @ DPR 2.625, touch |
| Tiers | `@smoke` 12 · `@critical` 80 · `@a11y` 124 · `@mobile` 46 |
| Status | updated for app version 4367 and green against a local 4367 build (624 of 624; the three layout issues pinned for 4363 are fixed and their pins removed); the 5 `@prod-live` tests run against production only and the weekly link check passed (39 links) |

## The full suite (private repo), in numbers

| Layer | Size | What it covers |
|---|---|---|
| Unit / component (Vitest) | ~1,730 tests | pure layout and state logic, content validation, components in jsdom |
| E2E (Playwright) | ~1,000 tests | user journeys on the static build, white-box helpers included; **this repo is a black-box port of most of them, running against production** |
| Verification gates | 9 gates | build-level checks no single test can make (below) |

The nine gates of the verification harness, one line each:

1. **Build**: two clean builds, output scan, lint, typecheck, unit and E2E suites.
2. **Geometry**: the rendered layout matches its specification within tolerances; every target ≥ 24 px.
3. **Background**: the animated background stays within its brightness band behind the UI.
4. **Motion**: transition timing curves match the motion specification; no frame jumps.
5. **Smoothness**: frame-time and long-animation-frame budgets at 60 Hz and with a 4× CPU slowdown.
6. **Accessibility**: axe with no serious/critical issue on every screen, keyboard-only flow, reduced motion, `/cv/` without JS.
7. **Lighthouse**: median of 3 runs; performance ≥ 90, the other categories at 100.
8. **Legal / privacy**: no third-party names or assets shipped, no phone number but the owner's business one.
9. **Content**: schema validation, CV coverage, content budget.

## Test strategy, in short

- **Pyramid.** Most logic is proven by fast unit tests; E2E covers what only a real browser shows:
  focus, history, layout, touch, print, CSP, accessibility.
- **Risk-based CI tiers.** `@smoke` + `@critical` on every push and pull request (~1 min). The full suite
  before every production deploy (private repo) and on a daily schedule against production (here).
- **Parallel by default.** Tests are independent (`fullyParallel`) and use every CPU thread locally; CI shards
  the full suite over 4 runners and merges one HTML report.
- **Deterministic animation.** The production build ships a tiny test-hook API, active only with `?test=1`.
  It exposes the app state and a **manual animation clock**, so a test runs a transition to its end in one
  call instead of sleeping, and waits on state instead of time.
- **No flaky tests.** Before it was added here, every spec passed 3 repeated local runs on 8 workers. A flaky test gets
  fixed or dropped. CI retries once, and Playwright reports the retry as *flaky*, so it is visible.
- **Content-robust.** Section order, categories and skills are read from the live page, so a content update
  does not break the suite. Where the content is the point (the roles on Contact, the In numbers tiles, the
  owner's job texts), the suite pins it on purpose.
- **Known issues stay visible.** A bug the suite finds that the app has not fixed yet is pinned word for word
  and annotated as a known issue: anything else still fails, and so does the fix landing, so the pin is removed
  with it. Pinned now: the player card's name below 12 px on phones and some Profile text below 12 px on a 1366×768
  laptop. The three small layout issues this suite found in app 4363 were fixed in 4364 and their pins removed.
- **No analytics pollution.** Every browser context blocks the analytics hosts (`e2e/support/test.ts`), so
  test runs never count as visits.

More detail: [docs/test-strategy.md](docs/test-strategy.md) (one page), [docs/case-studies.md](docs/case-studies.md)
(bugs found and fixed, and the tests that keep them fixed) and [docs/bug-reports/](docs/bug-reports/) (two sample reports).

## What is tested

| Area | Specs |
|---|---|
| Smoke and core journeys | `smoke`, `intro` (order and pace), `keyboard`, `history`, `history-origin`, `back-stays`, `chips` |
| Accessibility | `a11y`, `a11y-matrix` (themes × key modes × laptop sizes), `wheel-a11y`, `focus-order`, `focus-return`, `naming`, `screen-names`, `reduced-motion`, `light-theme` (text and non-text contrast), `text-floors`, `hover-underline` |
| Screens and widgets | `profile` (About, Open to work, the phone wheel that ignores taps), `contact-open-to-work` (19 roles, Also open to, work chips, Show / Hide regions, Email and LinkedIn on top, the static Download CV), `contact-education`, `contact-links`, `education-dates`, `experience`, `in-numbers`, `timeline-content`, `projects`, `qa-lab`, `lab-projects-figures` (the last nightly run, OUTDATED after 3 days, view counts, compact large counts), `data-states` (the live figures in seven states and on later days), `detail`, `spec-card`, `player-card`, `also-used`, `menu`, `controls`, `toasts`, `hidden-ui`, `lock-screen`, `screen-saver`, `prefs`, `theme-live` |
| Pointer and touch | `pointer-intent`, `hub-aim`, `hints`, `scroll-input`, `scroll-areas`, `mobile`, `mobile-polish` |
| Layout fit | `common-line` (columns end level above the footer, the skill panels' chip block), `fit`, `screens-fit`, `line-breaks`, `header`, `header-dots`, `design-rules` |
| Live production (opt-in tiers) | `prod-live` (`@prod-live`: the common line with the real live data, nightly), `external-links` (`@weekly`: every external link answers) |
| CV, SEO, security, privacy | `cv`, `cv-nojs`, `cv-print`, `structured-data`, `csp`, `not-found`, `privacy` |

## Run it

```bash
npm ci
npx playwright install chromium

npm test                       # full suite against production
npm run test:smoke             # @smoke only
npm run test:critical          # @smoke + @critical (the CI tier for pushes)
npm run test:a11y              # accessibility checks
npm run test:unit              # unit tests of the suite's own helpers (no browser)
npx playwright test --project=phone-chromium
BASE_URL=https://<preview>.vercel.app npm test   # any other deployment
BASE_URL=http://127.0.0.1:4367 npm test          # a local build before it ships (no host headers: CSP meta only)
WEEKLY=1 npx playwright test --project=desktop-chromium --grep @weekly   # the weekly external-link check
PROD_LIVE=1 BASE_URL=<url> npm test              # include the real-live-data checks against another URL
DATA_FULL=1 npx playwright test e2e/data-states.spec.ts                   # every live-data state × day × size
npm run report                 # open the last HTML report
```

## Structure

```
playwright.config.ts      projects, tiers, reporters, traces on failure, retries on CI only
e2e/support/test.ts       the suite's test(): blocks analytics in every context
e2e/support/app.ts        openApp / dispatch / settle, roles-first locators, hash-route helpers
e2e/support/types.ts      local types of the test-hook API (no app code imported)
e2e/support/axe.ts        axe scan: serious + critical, required rules, known-finding allow-list
e2e/support/common-line.ts where each desktop column visibly ends (the common bottom line), measured in the page
e2e/support/privacy.ts    phone-number pattern + the business-number allowance (known by its hash only)
e2e/support/png.ts        tiny PNG decoder for pixel checks on screenshots
e2e/*.spec.ts             the specs
unit/                     unit tests of the helpers (the privacy pattern's corpus, the allowance with a dummy number)
.github/workflows/e2e.yml smoke on push/PR, full suite daily (sharded, @prod-live included), HTML report artifact + GitHub Pages
.github/workflows/weekly-links.yml  the @weekly external-link check, Mondays
scripts/pages-report.ts   prepares the public report: no traces, noindex, last-run.json
```

Projects: `desktop-chromium` runs everything except `@mobile`; `phone-chromium` runs `@mobile` plus the
device-independent `@all-devices` checks. The phone viewport is the space a real phone browser leaves for
the page (with its address and navigation bars), not the full screen size.

## License

The test code is MIT-licensed (see [LICENSE](LICENSE)). The app under test, its content and its design
are **not** covered by that license and are not part of this repository.
