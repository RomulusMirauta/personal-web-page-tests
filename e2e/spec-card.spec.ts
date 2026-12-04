import { dispatch, openApp, settle } from './support/app';
import { expect, test } from './support/test';
import type { Page } from '@playwright/test';

/**
 * The spec card (the detail view's media slot for skills without their own image) across screen
 * sizes, card V5 (app 4359): its labels stay legible (12 CSS px at least) and as large as their values,
 * fact groups stay visibly apart, a short fact block sits centered, the card lists no project names (the
 * Projects evidence row does), and on a phone every card keeps its facts inside its border.
 */

/** A generic legibility floor for small print, in CSS px. */
const MIN_TEXT_PX = 12;

type Where = { wheel: 'hard' | 'soft'; cat: string; node: string };

async function openNode(page: Page, w: Where): Promise<void> {
  await dispatch(page, { t: 'wheel/set', wheel: w.wheel }, { t: 'cat/open', cat: w.cat, node: w.node });
  await settle(page);
  // Finish the entrance fades so the card is checked at rest.
  await page.evaluate(() => {
    for (const a of document.getAnimations()) if (a.effect?.getTiming().iterations !== Infinity) a.finish();
  });
}

async function nodesOf(page: Page, wheel: 'hard' | 'soft'): Promise<Where[]> {
  return page.evaluate((w) => window.__site!.getState().nav[w].flatMap((c) => c.nodes.map((n) => ({ wheel: w, cat: c.id, node: n.id }))), wheel);
}

/** The first skill of each hard category that has a spec card with facts. */
async function sampleCards(page: Page): Promise<Where[]> {
  const out: Where[] = [];
  for (const w of await nodesOf(page, 'hard')) {
    if (out.some((o) => o.cat === w.cat)) continue;
    await openNode(page, w);
    if ((await page.locator('[data-media-slot] [data-spec-card] dl > div').count()) > 0) out.push(w);
  }
  return out;
}

/** Card metrics in CSS px; text rects, so line-height does not count. */
function cardMetrics(page: Page) {
  return page.evaluate(() => {
    const card = document.querySelector('[data-media-slot] [data-spec-card]')!;
    const k = card.getBoundingClientRect().width / (card as HTMLElement).offsetWidth;
    const text = (el: Element) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0.5);
      return {
        top: Math.min(...rects.map((r) => r.top)),
        bottom: Math.max(...rects.map((r) => r.bottom)),
        right: Math.max(...rects.map((r) => r.right)),
      };
    };
    // Rendered font size: the computed size times the stage's scale (the stage is scaled with a transform).
    const size = (el: Element) => parseFloat(getComputedStyle(el).fontSize) * k;
    const groups = [...card.querySelectorAll('dl > div')];
    const box = card.getBoundingClientRect();
    const glyph = card.querySelector(':scope > div')!.getBoundingClientRect();
    const right = Math.max(...[...card.querySelectorAll('dt, dd')].map((el) => text(el).right));
    return {
      labels: groups.map((g) => size(g.querySelector('dt')!)),
      values: groups.map((g) => size(g.querySelector('dd')!)),
      captionGaps: groups.map((g) => text(g.querySelector('dd')!).top - text(g.querySelector('dt')!).bottom),
      groupGaps: groups.slice(1).map((g, i) => text(g.querySelector('dt')!).top - text(groups[i].querySelector('dd')!).bottom),
      // The empty space left of the glyph and right of the facts, as shares of the card's width.
      sides: [(glyph.left - box.left) / box.width, (box.right - right) / box.width],
    };
  });
}

for (const [w, h] of [
  [1366, 768],
  [1280, 720],
] as const) {
  test.describe(`spec card at ${w}×${h}`, () => {
    test.use({ viewport: { width: w, height: h } });

    test('labels stay legible and as large as their values; fact groups stay apart', async ({ page }) => {
      test.setTimeout(90_000);
      await openApp(page);
      const sample = await sampleCards(page);
      expect(sample.length, 'spec cards with facts').toBeGreaterThan(0);
      for (const node of sample) {
        await openNode(page, node);
        const m = await cardMetrics(page);
        for (const px of m.labels) expect(px, `${node.node}: label CSS px`).toBeGreaterThanOrEqual(MIN_TEXT_PX - 0.05);
        // Card V5: labels and values at one size (the description's).
        m.labels.forEach((label, i) => expect(Math.abs(label - m.values[i]!), `${node.node}: label vs its value`).toBeLessThanOrEqual(0.05));
        const caption = Math.max(...m.captionGaps);
        for (const g of m.captionGaps) expect(g, `${node.node}: caption above its value`).toBeGreaterThanOrEqual(0);
        // Groups read as groups: the space between two facts is larger than inside one.
        for (const g of m.groupGaps) expect(g, `${node.node}: gap between facts vs caption gap`).toBeGreaterThan(caption);
        // Two facts: the block sits centered (the same space on both sides, within a few % of the card).
        if (m.groupGaps.length === 1) expect(Math.abs(m.sides[0] - m.sides[1]), `${node.node}: side spaces`).toBeLessThanOrEqual(0.2);
      }
    });
  });
}

for (const [w, h] of [
  [1920, 1080],
  [1280, 720],
] as const) {
  test.describe(`spec card project names at ${w}×${h}`, () => {
    test.use({ viewport: { width: w, height: h } });

    test('the card lists no project names: the Projects evidence row lists them once', async ({ page }) => {
      test.setTimeout(120_000);
      await openApp(page);
      const problems: string[] = [];
      let cards = 0;
      for (const node of await nodesOf(page, 'hard')) {
        await openNode(page, node);
        if ((await page.locator('[data-media-slot] [data-spec-card]').count()) === 0) continue;
        if ((await page.locator('[data-detail-panel] [data-chip-list="proj"]').count()) === 0) continue;
        cards++;
        const names = await page.locator('[data-media-slot] [data-project-name]').count();
        const dts = await page.locator('[data-media-slot] [data-spec-card] dt').allTextContents();
        if (names > 0 || dts.some((t) => /^projects$/i.test(t.trim()))) problems.push(`${node.node}: ${names} names, facts ${dts.join(', ')}`);
      }
      expect(cards, 'spec cards of skills with projects').toBeGreaterThan(0);
      expect(problems, `project names at ${w}×${h}`).toEqual([]);
    });
  });
}

test.describe('spec card on a phone', { tag: '@mobile' }, () => {
  test('every card keeps its facts clear of the tag and inside the card, each project name whole', async ({ page }) => {
    test.setTimeout(180_000);
    await openApp(page);
    await page.evaluate(() => document.fonts.ready);
    const problems: string[] = [];
    let cards = 0;
    for (const wheel of ['hard', 'soft'] as const) {
      for (const node of await nodesOf(page, wheel)) {
        await openNode(page, node);
        const m = await page.evaluate((id) => {
          const card = document.querySelector<HTMLElement>(`[data-media-slot="${id}"] [data-spec-card]`);
          const facts = card?.querySelectorAll('dt, dd') ?? [];
          // A node with its own image or video, or a card without facts.
          if (!card || facts.length === 0) return null;
          const box = card.getBoundingClientRect();
          const k = box.width / card.offsetWidth;
          const cs = getComputedStyle(card);
          const inner = { right: box.right - parseFloat(cs.borderRightWidth) * k, bottom: box.bottom - parseFloat(cs.borderBottomWidth) * k };
          // The category tag: the card's only span child.
          const tag = card.querySelector(':scope > span')?.getBoundingClientRect();
          const textRects = (el: Element) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return [...range.getClientRects()].filter((r) => r.width > 0.5);
          };
          const rects = [...facts].flatMap(textRects);
          return {
            underTag: Boolean(tag) && rects.some((r) => r.left < tag!.right && r.right > tag!.left && r.top < tag!.bottom && r.bottom > tag!.top),
            pastBottom: Math.max(...rects.map((r) => r.bottom)) - inner.bottom,
            pastRight: Math.max(...rects.map((r) => r.right)) - inner.right,
            // Text running past its name's box ends in an ellipsis there.
            cutNames: [...card.querySelectorAll('[data-project-name]')]
              .filter((name) => Math.max(...textRects(name).map((r) => r.right)) > name.getBoundingClientRect().right + 0.5)
              .map((name) => name.textContent!.trim()),
          };
        }, node.node);
        if (!m) continue;
        cards++;
        if (m.underTag) problems.push(`${wheel}:${node.node}: text under the tag`);
        if (m.pastBottom > 0.5) problems.push(`${wheel}:${node.node}: ${m.pastBottom.toFixed(1)} px past the card's bottom`);
        if (m.pastRight > 0.5) problems.push(`${wheel}:${node.node}: ${m.pastRight.toFixed(1)} px past the card's right edge`);
        for (const name of m.cutNames) problems.push(`${wheel}:${node.node}: "${name}" cut by an ellipsis`);
      }
      await dispatch(page, { t: 'back' });
    }
    expect(problems, 'spec cards on a phone').toEqual([]);
    expect(cards, 'cards with facts').toBeGreaterThan(0);
  });
});
