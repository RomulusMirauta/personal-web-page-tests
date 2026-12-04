# Changelog

What changed in this suite, newest first ([Keep a Changelog](https://keepachangelog.com/en/1.1.0/)). Versions name the
app release the suite follows.

## [Unreleased] - for app 4363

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
