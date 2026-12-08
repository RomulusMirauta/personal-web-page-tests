# Test strategy (one page)

**Product.** A portfolio app: a static web app (Next.js static export, React, TypeScript, a three.js background in a
Web Worker), animated and keyboard-first, with a printable no-JavaScript `/cv/` page. No backend, so the risk is in
what the browser does and in what the build ships.

**Scope of this repository.** The black-box E2E layer, run against a deployed URL (production by default) with no
application code. Out of scope here: unit/component tests (they import the source), pixel baselines and GPU tests
(they need a fixed rendering environment) and the build-level verification gates. Those live in the app's private repo.

## Risks, and where each is caught

| Risk | Caught by |
|---|---|
| A visitor gets stuck (keyboard, pointer, touch, Back) | reducer and key-map unit tests; E2E `keyboard`, `history`, `back-stays`, `mobile` |
| Focus lost or trapped | `focus-order`, `focus-return`, `menu`, `controls` |
| Accessibility regression (WCAG 2.2 AA is a requirement) | axe on every view and theme (`a11y`, `a11y-matrix`) plus contrast, target size, text spacing, zoom, reduced motion |
| Layout breaks on a device the author does not own | relational layout checks at many viewports and zoom levels (`fit`, `screens-fit`, `common-line`, `text-floors`, `mobile*`) |
| The content recruiters read is wrong or missing | `contact-open-to-work`, `profile`, `timeline-content`, `in-numbers`, `education-dates`, `lab-projects-figures`, `structured-data` |
| Janky or wrong animation | motion and frame-time gates (private harness) |
| Something ships that must not (personal data, third-party assets, weak CSP) | `privacy`, `csp`; build-output scan (private) |
| `/cv/` fails without JS or in print | `cv`, `cv-nojs`, `cv-print` |

## Pyramid

1. **Unit and component tests** (Vitest, ~1,730): layout maths, state and URL routes, key map, content schemas,
   components in jsdom. Fast and exhaustive.
2. **E2E** (Playwright, ~1,000 on the static build; this repo ports most of them to a black-box suite).
3. **9 verification gates**: build, geometry, background, motion, smoothness, accessibility, Lighthouse,
   legal/privacy, content. The harness is checked with **planted defects** to prove each gate can fail.

## Tiers and CI

| Tier | When | What |
|---|---|---|
| Commit | every push and pull request | typecheck, unit tests of the suite's helpers, `@smoke` + `@critical` |
| Nightly | daily 05:17 UTC (and on demand) | the full suite against production, `@prod-live` included (the real live data), 4 shards, one merged HTML report, **published on GitHub Pages** with a `last-run.json` summary |
| Weekly | Mondays 06:41 UTC (and on demand) | `@weekly`: every external link of the app and of /cv/ still answers |
| Release (private repo) | before a production deploy | full unit + E2E suites and the 9 gates |

Tags: `@smoke`, `@critical`, `@a11y`, `@mobile`, `@all-devices`; opt-in `@prod-live` (production only, or `PROD_LIVE=1`)
and `@weekly` (`WEEKLY=1`). Two projects: desktop Chromium 1920×1080 and a phone
viewport of 411×776 (what a real phone browser leaves for the page, not the full screen). The workflow token is
read-only; only the publishing job may write to Pages.

## Testability and flake policy

- The production build exposes a test-hook API only with `?test=1`: app state, intents, and a **manual animation
  clock**, so a test runs a transition to its end in one call. Tests wait on state, never on time.
- Roles and accessible names first; content read from the live page, and pinned only where it is the point (the roles
  and work terms on Contact, the In numbers tiles, the job texts); layout asserted by **relations** (inside
  the viewport, no overlap, ≥ 12 px text, ≥ 24 px targets), not pixels.
- A new or changed spec must pass `--repeat-each=3` on 8 workers. Locally a failure is a failure; CI retries once and
  reports the retry as **flaky**. A flaky test is fixed or removed, never left in place.
- A real bug the suite finds before the app fixes it is pinned word for word as a **known issue** (annotated in the
  report): anything else still fails, and so does the fix landing, so the pin leaves with the fix.
- Live data is tested in states, not on today's numbers: the nightly run summary and the view counters are routed
  through seven states (fresh, failed, very large, unreachable, an HTML 404, slow, none) and later days; only
  `@prod-live` reads them for real, against production.
- Traces, screenshots and videos are kept for failures. The public nightly report keeps screenshots and videos and drops
  traces.

## Accessibility, privacy and security checks

- **Accessibility:** axe-core with WCAG 2.0–2.2 A/AA tags on every screen, both themes, both key modes, laptop sizes;
  serious and critical findings fail, including results axe leaves for review; key rules must actually run; known
  findings sit in an allow-list that fails once they disappear. Beyond axe: focus order and return, visible focus,
  names vs labels, the browser's accessibility tree, computed contrast, text spacing, forced colors, reduced motion,
  400 % zoom reflow.
- **Privacy:** a phone-number pattern with an adversarial corpus (built from zero digits at runtime, so no number is
  ever written into the repo); one business number allowed, known by its SHA-256 only. Checked in visible text, HTML,
  JSON-LD and the vCard. Analytics hosts are blocked in every test so runs never count as visits.
- **Security:** the live Content-Security-Policy (`default-src 'self'`, `object-src 'none'`, no `unsafe-eval`, framing
  denied, only expected hosts) and no policy violation while every screen is used.

See [case-studies.md](case-studies.md) for bugs these checks found, and [bug-reports/](bug-reports/) for the
report format.
