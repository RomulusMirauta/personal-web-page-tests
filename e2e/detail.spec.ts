import { categoryIds, dispatch, openApp, sel, settle, trackErrors } from './support/app';
import { expect, test } from './support/test';
import type { Page } from '@playwright/test';

/**
 * The detail view's spec card (the media slot of a skill without its own image or video), card V5 (app
 * 4359): its glyph is always drawn full in the category color, whatever the skill's level (nothing is faded
 * in the panel; the wheel node keeps its level look); a soft-skill card stays balanced; the card lists no
 * project names (the Projects evidence row lists them) and keeps its facts inside, also after a live resize.
 */

type Where = { wheel: 'hard' | 'soft'; cat: string; node: string };

/** Every node of both wheels with its category. */
async function allNodes(page: Page): Promise<Where[]> {
  return page.evaluate(() => {
    const nav = window.__site!.getState().nav;
    return (['hard', 'soft'] as const).flatMap((wheel) => nav[wheel].flatMap((c) => c.nodes.map((n) => ({ wheel, cat: c.id, node: n.id }))));
  });
}

async function openNode(page: Page, w: Where): Promise<void> {
  await dispatch(page, { t: 'wheel/set', wheel: w.wheel }, { t: 'cat/open', cat: w.cat, node: w.node });
}

/** Runs in the page: a computed color → [r, g, b, a] via a canvas (color-mix resolves). */
function rgba(color: string): number[] {
  const el = document.createElement('div');
  el.style.color = color;
  document.body.append(el);
  const resolved = getComputedStyle(el).color;
  el.remove();
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = resolved;
  ctx.fillRect(0, 0, 1, 1);
  return [...ctx.getImageData(0, 0, 1, 1).data];
}

for (const theme of ['dark', 'light'] as const) {
  test(`${theme}: the spec card's glyph is always full, in the category color, whatever the skill's level`, async ({ page }) => {
    test.setTimeout(90_000);
    await openApp(page, { theme });
    await page.addScriptTag({ content: `window.__rgba = ${rgba.toString()};` });
    // One skill per level look, each with a spec card, found in the live wheel.
    const seen = new Set<string>();
    for (const w of (await allNodes(page)).filter((n) => n.wheel === 'hard')) {
      const visual = await page.locator(`[data-node-id="${w.node}"]`).first().getAttribute('data-visual');
      if (!visual || seen.has(visual)) continue;
      await openNode(page, w);
      if ((await page.locator(sel.specCard).count()) === 0) continue;
      seen.add(visual);
      const r = await page.evaluate((cat) => {
        (document.activeElement as HTMLElement | null)?.blur();
        const toRgba = (window as unknown as { __rgba: (c: string) => number[] }).__rgba;
        const glyph = document.querySelector('[data-spec-card] > div')!;
        // The category's full color: the face of one of its expert (l3) nodes on the wheel.
        const full = document.querySelector(`[data-cat-id="${cat}"][data-visual="l3"] [class*="face"]`)!;
        const g = getComputedStyle(glyph);
        return { visual: glyph.getAttribute('data-visual'), fill: toRgba(g.backgroundColor).join(), full: toRgba(getComputedStyle(full).fill).join(), ring: g.borderTopStyle };
      }, w.cat);
      expect(r, `${w.node} (${theme})`).toEqual({ visual: null, fill: r.full, full: r.full, ring: 'none' });
      if (seen.size === 3) break;
    }
    expect(seen.size, 'spec cards of three level looks').toBe(3);
  });
}

test('a soft-skill spec card is balanced: the glyph is centered unless facts stand beside it', async ({ page }) => {
  test.setTimeout(90_000);
  await openApp(page);
  await dispatch(page, { t: 'wheel/set', wheel: 'soft' });
  const off: string[] = [];
  let cards = 0;
  for (const cat of await categoryIds(page, 'soft')) {
    await dispatch(page, { t: 'cat/open', cat });
    const ids = await page.evaluate((c) => [...document.querySelectorAll(`[data-node-id][data-cat-id="${c}"]`)].map((n) => n.getAttribute('data-node-id')!), cat);
    for (const node of ids) {
      await dispatch(page, { t: 'cat/open', cat, node });
      const r = await page.evaluate(() => {
        const card = document.querySelector('[data-spec-card]');
        if (!card) return null;
        const box = card.getBoundingClientRect();
        const glyph = card.querySelector(':scope > div')!.getBoundingClientRect();
        return {
          facts: card.querySelectorAll('dl dt').length,
          // The glyph's distance from the card's center line, as a share of the card's width.
          offset: Math.abs((glyph.left + glyph.right) / 2 - (box.left + box.right) / 2) / box.width,
        };
      });
      if (!r) continue;
      cards++;
      if (r.facts === 0 && r.offset > 0.1) off.push(`${node}: ${JSON.stringify(r)}`);
    }
    await dispatch(page, { t: 'back' });
  }
  expect(cards, 'soft-skill spec cards').toBeGreaterThan(0);
  expect(off).toEqual([]);
});

for (const viewport of [
  { width: 1920, height: 1080 },
  { width: 1366, height: 768 },
]) {
  test(`a spec card lists no projects (the Projects row lists them all) and keeps its facts inside (${viewport.width}×${viewport.height})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(viewport);
    await openApp(page);
    const bad: string[] = [];
    let checked = 0;
    for (const w of await allNodes(page)) {
      await openNode(page, w);
      // A skill with its own image or video has no spec card; only skills with projects count here.
      if ((await page.locator(sel.specCard).count()) === 0) continue;
      if ((await page.locator('[data-detail-panel] [data-chip-list="proj"]').count()) === 0) continue;
      checked++;
      const r = await page.evaluate(() => {
        const card = document.querySelector('[data-spec-card]')!;
        const box = card.getBoundingClientRect();
        const facts = [...card.querySelectorAll('dt, dd')].map((e) => e.getBoundingClientRect());
        return {
          names: card.querySelectorAll('[data-project-name]').length,
          dts: [...card.querySelectorAll('dt')].map((d) => d.textContent?.trim()),
          inside: facts.every((f) => f.top >= box.top - 0.5 && f.bottom <= box.bottom + 0.5 && f.right <= box.right + 0.5),
        };
      });
      if (r.names > 0 || r.dts.some((t) => /^projects$/i.test(t ?? '')) || !r.inside) bad.push(`${w.node}: ${JSON.stringify(r)}`);
    }
    expect(checked, 'spec cards of skills with projects').toBeGreaterThan(0);
    expect(bad).toEqual([]);
  });
}

test('a spec card keeps its facts inside on a live resize, without errors', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1366, height: 768 });
  const errors = trackErrors(page);
  await openApp(page);
  // The first skill with a spec card and a Projects row.
  let found: Where | null = null;
  for (const w of await allNodes(page)) {
    await openNode(page, w);
    if ((await page.locator(sel.specCard).count()) > 0 && (await page.locator('[data-detail-panel] [data-chip-list="proj"]').count()) > 0) {
      found = w;
      break;
    }
  }
  expect(found, 'a skill with a spec card and projects').not.toBeNull();
  const fit = () =>
    page.evaluate(async () => {
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      const card = document.querySelector('[data-spec-card]')!.getBoundingClientRect();
      const facts = [...document.querySelectorAll('[data-spec-card] dd')];
      return facts.length > 0 && facts.every((n) => n.getBoundingClientRect().bottom <= card.bottom + 0.5);
    });
  const laptop = await fit();
  await page.setViewportSize({ width: 1920, height: 1080 });
  await settle(page);
  const desktop = await fit();
  await page.setViewportSize({ width: 1366, height: 768 });
  await settle(page);
  const back = await fit();
  expect({ laptop, desktop, back }).toEqual({ laptop: true, desktop: true, back: true });
  expect(errors).toEqual([]);
});
