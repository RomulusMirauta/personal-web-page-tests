import { dispatch, openApp, settle, ui } from './support/app';
import { expect, newContext, test } from './support/test';
import type { Page } from '@playwright/test';

/**
 * The detail panel's evidence rows: "Also used" (tools that belong to a skill without a node of their
 * own, plain text chips, no links) first, then Experience, Projects and Education. Each row stays on one
 * line and folds its own last chips into a "+N" that counts every item it hides; "Also used" shows at
 * most 8 chips before its "+N". Enter on a "+N" reveals all of that row and puts focus on the first chip
 * it revealed, its focus ring whole and clear of the bottom fade. Rows stay inside the text column, clear
 * of the media slot.
 */

type Opened = { cat: string; node: string };

/** Every node of the hard wheel, in ring order. */
async function hardNodes(page: Page): Promise<Opened[]> {
  return page.evaluate(() => window.__site!.getState().nav.hard.flatMap((c) => c.nodes.map((n) => ({ cat: c.id, node: n.id }))));
}

/** Open each node in turn and read its "Also used" total (folded items included): the node with the most. */
async function busiestNode(page: Page): Promise<(Opened & { items: number }) | null> {
  let best: (Opened & { items: number }) | null = null;
  for (const n of await hardNodes(page)) {
    await dispatch(page, { t: 'cat/open', cat: n.cat, node: n.node });
    const total = await page.evaluate(() => Number(document.querySelector('[data-detail-panel] [data-chip-list="also"]')?.getAttribute('data-row-total') ?? 0));
    if (total > (best?.items ?? 0)) best = { ...n, items: total };
  }
  return best;
}

const overlaps = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** The scroll area's bottom fade while more content hides below, in stage px (half a px allowed). */
const FADE_BELOW = 72;

/**
 * CSS px of the focused element's focus ring (outline and offset) that its scroll area clips, the
 * most on any side (0: the whole ring shows). The area clips at its padding box, scrollbar excluded.
 */
function ringClipped(page: Page): Promise<number> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    const area = el?.closest<HTMLElement>('[data-scroll]');
    if (!el || !area) return Infinity;
    const box = area.getBoundingClientRect();
    const k = box.height / area.offsetHeight;
    const cs = getComputedStyle(el);
    const ring = ((parseFloat(cs.outlineWidth) || 0) + (parseFloat(cs.outlineOffset) || 0)) * k;
    const r = el.getBoundingClientRect();
    return Math.max(
      0,
      box.top - (r.top - ring),
      r.bottom + ring - (box.top + area.clientHeight * k),
      box.left - (r.left - ring),
      r.right + ring - (box.left + area.clientWidth * k),
    );
  });
}

/**
 * Stage px from the bottom of the focused chip's item to its scroll area's bottom edge while the area fades
 * there (more below; Infinity when it does not: nothing covers the chip).
 */
function focusClearOfFade(page: Page): Promise<number> {
  return page.evaluate(() => {
    const li = document.activeElement?.closest<HTMLElement>('[data-detail-panel] [data-chip-list] > li');
    const area = li?.closest<HTMLElement>('[data-scroll]');
    if (!li || !area) return -Infinity;
    if (!area.hasAttribute('data-more-below')) return Infinity;
    const box = area.getBoundingClientRect();
    return (box.bottom - li.getBoundingClientRect().bottom) / (box.height / area.offsetHeight);
  });
}

for (const device of [
  { name: 'desktop', tag: [] as string[] },
  { name: 'phone', tag: ['@mobile'] },
]) {
  test.describe(`"Also used" row (${device.name})`, { tag: device.tag }, () => {
    test('lists its items as plain chips inside the text column, clear of the media', async ({ page }) => {
      test.setTimeout(90_000);
      await openApp(page);
      const target = await busiestNode(page);
      expect(target, 'some skill lists "Also used" tools').not.toBeNull();
      await dispatch(page, { t: 'cat/open', cat: target!.cat, node: target!.node });
      const panel = ui.panel(page);
      // The row folds its last chips into "+N": show them all.
      const more = panel.locator('[data-chip-list="also"] [data-chip-more] button');
      if ((await more.count()) > 0) await more.click();
      const list = panel.getByRole('list', { name: 'Also used' });
      await list.scrollIntoViewIfNeeded();
      await expect(list).toBeVisible();
      await expect(list.getByRole('listitem')).toHaveCount(target!.items);
      for (const item of await list.getByRole('listitem').all()) await expect(item).toHaveText(/\S/);
      await expect(list.getByRole('link'), 'the tools have no page of their own: no links').toHaveCount(0);

      const box = await page.evaluate(() => {
        const row = document.querySelector('[data-detail-panel] [data-chip-list="also"]')!;
        const media = document.querySelector('[data-media-slot]')!;
        const chips = Array.from(row.querySelectorAll('li')).map((li) => li.getBoundingClientRect().toJSON());
        return { row: row.getBoundingClientRect().toJSON(), media: media.getBoundingClientRect().toJSON(), chips, vw: innerWidth };
      });
      // No chip spills out of the row; the row stays on screen and clear of the media.
      for (const c of box.chips) {
        expect(c.left).toBeGreaterThanOrEqual(box.row.left - 0.5);
        expect(c.right).toBeLessThanOrEqual(box.row.right + 0.5);
      }
      expect(box.row.right).toBeLessThanOrEqual(box.vw);
      expect(box.row.left).toBeGreaterThanOrEqual(0);
      expect(overlaps(box.row as DOMRect, box.media as DOMRect)).toBe(false);
    });
  });
}

for (const viewport of [
  { width: 1920, height: 1080 },
  { width: 1366, height: 768 },
]) {
  test(`every evidence row folds into its own "+N"; Enter reveals the row and focuses its first revealed chip (${viewport.width}×${viewport.height})`, { tag: '@a11y' }, async ({ browser }) => {
    test.setTimeout(150_000);
    const ctx = await newContext(browser, { viewport });
    const page = await ctx.newPage();
    await openApp(page);
    const snapshot = () =>
      page.evaluate(() => {
        const panel = document.querySelector('[data-detail-panel]')!;
        const rows = [...panel.querySelectorAll<HTMLElement>('[data-chip-list]')].map((list) => {
          const items = [...list.children].filter((li) => (li as HTMLElement).offsetParent !== null);
          const tops = items.map((li) => li.getBoundingClientRect().top);
          const more = list.querySelector<HTMLElement>(':scope > [data-chip-more] button');
          return {
            kind: list.getAttribute('data-chip-list')!,
            total: Number(list.getAttribute('data-row-total')),
            chips: list.querySelectorAll(':scope > li:not([data-chip-more])').length,
            more: more ? Number(more.textContent!.trim().replace('+', '')) : 0,
            oneLine: tops.every((t) => Math.abs(t - tops[0]!) <= 2),
          };
        });
        const li = document.activeElement?.closest('[data-detail-panel] [data-chip-list] > li');
        return { rows, focus: li ? [li.parentElement!.getAttribute('data-chip-list'), [...li.parentElement!.children].indexOf(li)] : null };
      });
    let withAlso = 0;
    let folds = 0;
    for (const { cat, node } of await hardNodes(page)) {
      await dispatch(page, { t: 'cat/open', cat, node });
      const before = await snapshot();
      const also = before.rows.find((x) => x.kind === 'also');
      if (also) {
        withAlso++;
        expect(before.rows[0]!.kind, `${node}: "Also used" is the first row`).toBe('also');
        expect(also.chips, `${node}: at most 8 "Also used" chips before "+N"`).toBeLessThanOrEqual(8);
      }
      for (const row of before.rows) {
        expect(row.chips, `${node} ${row.kind}: never folded below one chip`).toBeGreaterThanOrEqual(Math.min(1, row.total));
        expect(row.chips + row.more, `${node} ${row.kind}: chips + "+N" = every item`).toBe(row.total);
        expect(row.oneLine, `${node} ${row.kind}: one line while folded`).toBe(true);
      }
      for (const row of before.rows.filter((x) => x.more > 0)) {
        await page.locator(`[data-detail-panel] [data-chip-list="${row.kind}"] [data-chip-more] button`).focus();
        await page.keyboard.press('Enter');
        await settle(page);
        const after = await snapshot();
        const opened = after.rows.find((x) => x.kind === row.kind)!;
        expect([opened.chips, opened.more], `${node} ${row.kind}: "+N" reveals every item`).toEqual([row.total, 0]);
        expect(after.focus, `${node} ${row.kind}: focus on the first revealed chip`).toEqual([row.kind, row.chips]);
        expect(await page.evaluate(() => document.activeElement?.matches(':focus-visible')), `${node}: the focused chip shows its ring`).toBe(true);
        expect(await focusClearOfFade(page), `${node}: the focused chip clears the bottom fade (stage px)`).toBeGreaterThanOrEqual(FADE_BELOW - 0.5);
        expect(await ringClipped(page), `${node}: CSS px of the focus ring clipped by the column`).toBeLessThanOrEqual(0.01);
        folds++;
      }
    }
    expect(withAlso, 'skills with an "Also used" row').toBeGreaterThan(0);
    expect(folds, 'rows with a "+N"').toBeGreaterThan(0);
    await ctx.close();
  });
}
