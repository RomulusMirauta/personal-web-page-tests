# Case studies: found, fixed, kept fixed

Short write-ups of bugs from the app's public "Found and fixed" list (its QA Lab screen). Each one follows the same
loop: reproduce it in a test that fails, fix it, keep the test as a regression guard. Two more are written up as full
bug reports in [bug-reports/](bug-reports/).

## 1. 400 % zoom reflow (WCAG 1.4.10)

**Problem.** At 300–400 % browser zoom, text on several screens piled on top of itself. A visitor with low vision,
who zooms instead of using a screen reader, could not read the content.

**How it is checked.** Layout checks that assert relations (every text box inside its region, no two boxes
overlapping) run at high zoom levels as well as at normal laptop and phone sizes, so the defect shows up as a
failed relation, not as a pixel difference someone has to notice.

**Fix.** At those zoom levels the app now switches to its stacked (phone-style) layout and lets the page scroll,
which is what WCAG 1.4.10 Reflow asks for: content readable at 320 CSS px wide without two-dimensional scrolling.

**Kept fixed by.** `text-floors.spec.ts` ("nothing leaves its box at high browser zoom", "QA Lab tiles keep one
width and stay inside their region, from laptop to high zoom", "spec card facts stay inside the card at high browser
zoom"), `experience.spec.ts` ("'In numbers' values are not clipped at high browser zoom"), `header-dots.spec.ts`
(per-zoom checks).

**Lesson.** Zoom is a viewport size the author never uses. Testing relations instead of pixels made it cheap to run
the same checks at every size.

## 2. Focus lost to the page

**Problem.** In the skill wheel's detail view, pressing Q, E or a digit (the keys that switch category) dropped
keyboard focus to the page body after about half a second. The next Tab started from the top of the page.

**How it is checked.** A test presses the keys with different gaps between them (0, 50 and 300 ms) and checks
where focus ends up once the animation has finished. The delay is the clue: focus was fine right after the key and
lost only when the view change completed, so a check made immediately after the keypress would have passed.

**Fix.** Focus now lands on the selected node of the new view and stays on the wheel.

**Kept fixed by.** `keyboard.spec.ts` ("S then 1 0 / 50 / 300 ms apart: focus lands on the selected node", "a deep
link into a detail view focuses its selected node"), `focus-return.spec.ts`.

**Lesson.** For an animated UI, test the *end* state after every input timing that matters, not only one fast
path. The app's manual animation clock makes that deterministic.

## 3. The intro swallowed browser shortcuts

**Problem.** The login-style intro can be skipped with any key. It also took Ctrl+F (find), Ctrl+R (reload) and
Alt+← (Back), so those shortcuts skipped the intro instead of reaching the browser.

**Why it matters.** The intro is the first few seconds of a visit, exactly when a visitor is most likely to
reload, search the page or go back.

**Fix.** Only plain keys skip the intro; any key combined with Ctrl, Alt or Meta is left to the browser.

**Kept fixed by.** The intro specs ("any key skips it while the hint shows over the empty box"), and the same rule
elsewhere: `lock-screen.spec.ts` checks that F2 is left to the browser.

**Lesson.** "Any key" never means *any* key. Browser and assistive-technology shortcuts belong to the visitor.

## Reviewing AI output: two reports that were wrong

The same loop, seen from the other side: an AI agent or an automated check reported a defect, and the report was
wrong. In both cases the owner asked for evidence before accepting it, and the evidence said no.

## 4. The cursor "bracket bug" that did not reproduce

**Claim.** Reading a screenshot, an AI agent concluded that the custom cursor's brackets stayed on the wrong
element after the layout changed under a pointer that did not move. It proposed a fix in the app and a
regression test to go with it.

**How it was checked.** The owner asked for a reproduction before any fix. Six headless scenarios changed the layout
under a stationary pointer and recorded where the brackets ended up. None of them showed the bug: when the layout
changes under the pointer, Chromium fires `pointerover` for the element now under it, so the brackets follow
without any extra code.

**Outcome.** The fix was dropped and the app left unchanged, together with the proposed test: a regression test
for a bug that cannot be made to happen guards nothing.

**Lesson.** A failing test comes before any fix. If no test can be made to fail, there is no bug yet, only a
hypothesis, however confident it sounds.

## 5. The CV PDF that was never broken

**Claim.** An automated check that reads the text layer of the CV PDF reported, for days, that the PDF was broken:
the name came out as "Romulus Miru" instead of "Romulus Mirăuță" — which, if true, would also hurt any applicant
tracking system reading the file.

**How it was checked.** The owner pushed back and asked whether the checker itself could be wrong. It was: the
root cause was in the check, not in the PDF. `pdftotext` writes Latin-1 by default, and Latin-1 has
no ă, ș or ț, so those letters were dropped on extraction. "Mirăuță" minus ă, ț and ă is "Miru".

**Fix.** The check now runs `pdftotext -enc UTF-8`, and a second, independent extraction method must agree with
it before a PDF is reported as broken.

**Lesson.** Verify the checker. A tool that reads text is part of the test, and its defaults (here, the output
encoding) can produce a convincing false failure. Two methods that agree are evidence; one method is an opinion.
