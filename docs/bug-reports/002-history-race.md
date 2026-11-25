# BUG-002: Keys pressed while Back is in flight leave the URL out of step with the screen

| Field | Value |
|---|---|
| Status | Fixed, regression tests in place |
| Severity | Medium: wrong URL and a broken Back button; no data loss, but a visitor can be thrown out of the app |
| Priority | P2: needs fast typing to trigger, but Back is the most used navigation on phones |
| Component | URL / history synchronization (hash routes `#/skills/<category>/<skill>`) |
| Found by | E2E, while hardening history tests against the real framework router |

## Environment

- Production build (static export), desktop Chromium 1920×1080; the same race exists with touch on phones.
- Timing-dependent: two inputs within one browser task, or within the few milliseconds a `history.back()` takes.

## Steps to reproduce

1. Open the app. Press `1` to open the first skill category; wait until the URL shows its hash.
2. Press `Esc` and, immediately after (same task), `2`.
3. Look at the screen and the URL, then press the browser's Back button.

## Expected

The second category is open and the URL names it. Back closes the detail view and shows the skill wheel; the
visitor stays in the app.

## Actual

The URL still described the previous state (or no state) while the screen showed the second category. Back then
left the app or reopened the wrong view, because the history stack did not match what the visitor had seen.

## Evidence

- Playwright trace: the `Escape` triggers `history.back()`; the `2` keypress writes a new entry before the
  traversal's `popstate` arrives; the router's late update overwrites it.
- The URL bar recorded at each step next to the app state (`__site.getState()`), showing the mismatch.

## Root cause

History writes were not serialized. A push or replace issued while a `back()` was still in flight raced with the
traversal and with the framework router's own deferred update, and nothing checked afterwards that the URL matched
the state.

## Fix

History writes now go through a queue: one at a time, each waiting for a pending traversal to land. After each write
the URL is checked against the state and repaired if the router reverted it.

## Regression tests

- `history.spec.ts`: "Esc then a digit while back() is in flight: Back still closes the detail view" (`@critical`)
- `history.spec.ts`: "a push followed at once by a replace is not reverted by the router (1 then E)" (`@critical`)
- `back-stays.spec.ts`: "Q/E spam adds one history entry at most, and Back still shows the hub" (`@critical`)

Tests wait until the hash *holds still* on the expected value (`expectHashSettles`), not for a fixed delay.
