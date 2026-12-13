# Changelog

What changed in this suite, newest first ([Keep a Changelog](https://keepachangelog.com/en/1.1.0/)). Versions name the
app release the suite follows.

## [Unreleased] - for app 4367

### Added
- `data-states`: the live figures (QA Lab's nightly run, the Projects view counters) in seven states (off, live,
  failed run, very large numbers, unreachable, an HTML 404 answer, a slow answer past the app's timeout) and on later
  days: every desktop column still ends on the common line with no main scroll (1536×864, 1920×1080), nothing leaves
  its box at 640×360; a deployment with no saved run keeps QA Lab on the line before and after the live run arrives.
  `DATA_FULL=1` runs every state × day × size.
- `external-links` (`@weekly`, new workflow `weekly-links.yml`, Mondays): every external link of the app and of
  /cv/ answers 2xx or 3xx; LinkedIn's 999 and Discord's bot block count as skipped, not failed.
- `prod-live` (`@prod-live`, nightly against production only): the common line on QA Lab, Projects, Education and
  Experience at four desktop sizes, and Education at 200 % zoom, with the real live data read (only analytics blocked).
- `lab-projects-figures`: a run older than 3 days shows a gray OUTDATED pill and "(N days ago)", announced as
  outdated; large view counts show compact (12.3K, 456.8K, 1.2M; 12K, 457K on a phone), screen readers hear the full
  numbers.
- `playwright.config.ts`: opt-in tiers. `@weekly` runs only with `WEEKLY=1`; `@prod-live` runs by default against
  production only (`PROD_LIVE=1` / `0` forces it on / off).

### Changed
- QA Lab: the fresh-run test pins its clock to the day after the run (the app marks a run older than 3 days as
  outdated since 4365, OUTDATED since 4366).
- Projects: the counter-unreachable fallback is a clock icon with its short date on screen, "as of <date>" for screen
  readers (app 4365); the screen-reader line ends in a period.
- Skill panel: Seeing it through shows three chip groups (app 4364: soft skills link every job that shows them).
- Focus return: a chip revealed by "+N" on Experience may open a soft skill (Experience links soft skills since 4364).

### Removed
- The known-issue pins of app 4363, fixed in app 4364: the high-zoom escapes on Contact ("Also open to", "Worldwide,
  from anywhere") and Education (two certificate cards) in `text-floors`, and the " · " ending a line in Education's
  certificates at 1280×720 in `line-breaks`. Both specs now fail on any such escape or break.

### Fixed
- Nightly report on GitHub Pages (2026-12-08): the deploy sometimes ran before GitHub listed the fresh report artifact
  ("Fetching artifact metadata failed", nightly runs of Dec 7 and 8, with every test green). `e2e.yml` now waits 20 s
  before the deploy and retries it once after 45 s with the same artifact (a job re-run cannot help: it uploads a
  second `github-pages` artifact).
- `hub-aim` "a click never opens a node outside the highlighted category": 450 s on CI (180 s locally). It reaches
  every hard node with the real mouse and ran past 180 s on the CI runner in 3 of 4 full runs, passing on retry.
- `fit` "the Experience timeline fades the edge that hides content; the footer offers Scroll" runs at 853×430 (one
  column, the timeline scrolls) instead of skipping: at 1920×1080 the timeline fits since app 4367 (the 1 skipped test
  of every full run).
- `a11y` "every other view": 15 s plus 15 s per view (135 s for the 8 views) instead of the default 45 s. Each view
  reloads the app and runs a full axe scan; it takes 11 s locally, about 3x that on the CI runner, and timed out
  twice in the nightly run of 2026-12-13 against an unchanged production.

## [4363] - 2026-12-04

### Added
- `common-line`: on every desktop two-column screen (Profile, Experience with jobs closed and with Expand all, Education,
  Projects, QA Lab, Contact with the regions folded and shown, both skill panels) each column ends on one line, 24 stage
  px above the footer row, at 1536×864, 1920×911, 1920×1080 and 2560×1440; Scroll for more shows exactly while a column
  hides content; the opened skill panel keeps its chip groups together at the bottom (16 px apart, the last row on the
  line, at least 20 px under the text; a longer text scrolls with its cue).
- `profile`: five justified About paragraphs, Open to work as a section of its own, the columns end level with the
  Languages and Open to work bands on one line, nothing scrolls on desktop (1280×720 to 2560×1440); on a phone the
  Profile wheel ignores taps, on desktop its tiles still take the pointer.
- `contact-open-to-work`: 19 roles and Also open to, the work chips in four rows, Based in alone, SHOW / HIDE REGIONS
  (the regions stay in the page), Email me and Message on LinkedIn on top of Find me online in equal halves, the static
  Download CV (button, D and /cv/, no saved copy, no live export), no chip alone on a row, the toggle's brackets 8 CSS
  px clear of the regions text.
- `education-dates`: one date column and one text x for every dated entry on desktop, a break's length on its own
  line; on a phone every date above its text.
- `lab-projects-figures`: QA Lab's last nightly run and its links to the report and docs (routed answers), the app's
  own test counts; the Projects view counts in full words on desktop, short labels on one line on a phone, the dated
  fallback when the counter cannot be reached.
- `timeline-content`: the job texts of Flixier, Suvoda, Heaven Solutions and SCC with every job opened (W).
- Known issues of app 4363 pinned word for word (fail when they change or get fixed): Contact's "Also open to" label
  and "Worldwide, from anywhere" a few px wider than their box at 200 % zoom; two Education certificate cards 2 to 3 px
  narrower than their text at 200 % zoom; a " · " ending a line in Education's certificates at 1280×720.

### Changed
- Display options menu: Accessibility (its fly-out) first, five groups, Controls after View full CV, Lock screen before
  Hide interface, Reset settings last; the Controls sheet scrolls inside its panel at 1024×768 and in small windows.
- Spec card V5: the glyph always full in the category color, labels as large as their values, no category tag and no
  project names (the Projects row lists them); evidence rows (Also used first) each fold into their own "+N".
- Experience: every job has its own More / Less on its dates line; twelve In numbers tiles (Months on-site abroad 12);
  the side role is Freelancing; the employer-chip reveal is checked where the timeline scrolls (853×430, 640×360).
- Contact: the CV buttons sit in Find me online; the Resume link is cut by the line's ellipsis; the structured data's
  roles include Also open to and the contract types.
- QA Lab and Projects: TOOLS and More projects scroll in their own areas; the footer's Scroll hint follows TOOLS.
- CSP: the suite's published report host is an allowed connect-src; a private network address counts as a local build
  (no host headers). The clipboard read-back runs only in a secure context.
- /cv/ prints to at most 5 A4 pages.
- US English across the suite (color, center, behavior, neighbor).
