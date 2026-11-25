# BUG-001: Enter and Space on a focused control trigger the app's shortcut instead of the control

| Field | Value |
|---|---|
| Status | Fixed, regression tests in place |
| Severity | High: keyboard users cannot activate some controls (WCAG 2.1.1 Keyboard, Level A) |
| Priority | P1: the app is keyboard-first; a keyboard dead end blocks the main reader |
| Component | Global key map (the app's single keyboard listener) |
| Found by | Keyboard-only testing, then reproduced in E2E |

## Environment

- Production build (static export), desktop Chromium 1920×1080, keyboard only, single-key shortcuts on.

## Steps to reproduce

1. Open the app and finish (or skip) the intro.
2. Go to the Experience screen.
3. Press Tab until a skill chip under a role has visible focus.
4. Press Enter. Repeat with Space.

## Expected

The focused chip is activated: the skill it names opens in the detail view and the URL hash changes to that skill
(`#/skills/<category>/<skill>`), exactly as a click does. Space on a focused chip does not scroll the page.

## Actual

The app's global key map took the keypress as one of its own shortcuts. The focused chip was not activated: the
skill did not open and the URL did not change.

## Evidence

- Recording of a keyboard-only session: visible focus ring on the chip, Enter pressed, the URL unchanged, the
  detail view not opened.
- Playwright trace of the failing test: the `keydown` reaches the global listener, `location.hash` stays unchanged.

## Root cause

The global key map handled Enter and Space before checking whether the event target was a focused interactive
control (link, button, chip) that owns those keys natively.

## Fix

The key map now leaves Enter and Space to focused controls; it handles them only when focus is on the app's own
surfaces (the wheel, the page body). Other shortcuts are unchanged.

## Regression tests

- `chips.spec.ts`: "Enter and Space on a focused skill chip open the skill" (`@critical`)
- `scroll-input.spec.ts`: "Space pages the screen down and Shift + Space up, like PageDown / PageUp; a focused chip
  keeps its Space" (`@a11y`)
- `keyboard.spec.ts`: "reaches a node with Tab and Enter only" (`@critical`, `@a11y`)
