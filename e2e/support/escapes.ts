import type { Page } from '@playwright/test';

/**
 * What leaves its box at high browser zoom, as the app's own suite checks it (4365), for the live-data states
 * (e2e/data-states.spec.ts) and the live-data check on production (e2e/prod-live.spec.ts): the boxes per screen
 * (local CSS-module class names) and the check. text-floors.spec.ts keeps its own, screen-wide variant.
 */
export const BOXES = {
  Experience: ['column', 'stat'],
  Projects: ['card', 'row'],
  'QA Lab': ['tile', 'bug', 'tool'],
  // App 4364 (found by this suite): the certificate cards (two half cards were 2 to 3 px narrower than their
  // text at 768×365 and 640×360), Contact's facts ("ALSO OPEN TO" 2 px past its label column, "Worldwide, from
  // anywhere" 17 px out of its box at 640×360).
  Education: ['cert'],
  Contact: ['fact'],
} as const;

/** Everything that leaves its box in the region, in CSS px past the box. */
export async function escapes(page: Page, root: string, boxes: readonly string[]): Promise<string[]> {
  return page.evaluate(
    ({ root, boxes }) => {
      const scale = Number(document.documentElement.style.getPropertyValue('--stage-scale')) || 1;
      const region = document.querySelector(root)!;
      const local = (el: Element) => [...el.classList].map((c) => c.slice(c.lastIndexOf('_') + 1));
      const name = (el: Element) => `${local(el).join('.') || el.tagName.toLowerCase()} "${el.textContent!.trim().slice(0, 24)}"`;
      const hidden = (el: Element) => Boolean(el.closest('.visually-hidden, [data-overflow]')) || getComputedStyle(el).visibility === 'hidden';
      const out: string[] = [];
      /** Boxes with a negative right margin (a scrollbar gutter) and its width in layout px. */
      const gutters = [...region.querySelectorAll('*')]
        .filter((d) => !d.closest('.visually-hidden'))
        .map((d) => [d, -parseFloat(getComputedStyle(d).marginRight) || 0] as const)
        .filter(([, px]) => px > 0);
      for (const el of region.querySelectorAll('*')) {
        const cs = getComputedStyle(el);
        // Inline boxes have no scroll size; a chip label ends in an ellipsis on purpose.
        if (hidden(el) || cs.display === 'inline' || cs.display === 'contents' || el.clientWidth === 0) continue;
        if (cs.textOverflow === 'ellipsis' && cs.overflowX !== 'visible') continue;
        // Scroll areas that hang their scrollbar in the margin (Projects' More list, QA Lab's TOOLS, Education's right
        // column: a negative right margin, on purpose) make their ancestors wider inside: that gutter is no text leaving
        // its box (4364: the widest such margin inside, as the public tests repo measures it).
        const gutter = Math.max(0, ...gutters.filter(([g]) => el.contains(g)).map(([, px]) => px)) * scale;
        const over = (el.scrollWidth - el.clientWidth) * scale - gutter;
        if (over > 1) out.push(`${name(el)} is wider inside: +${over.toFixed(1)} px`);
      }
      const past = (what: string, inner: DOMRect, outer: DOMRect) => {
        const by = Math.max(inner.right - outer.right, outer.left - inner.left);
        if (inner.width > 0 && by > 1) out.push(`${what}: +${by.toFixed(1)} px`);
      };
      const area = region.getBoundingClientRect();
      for (const box of region.querySelectorAll('*')) {
        if (!local(box).some((c) => boxes.includes(c)) || hidden(box)) continue;
        const bb = box.getBoundingClientRect();
        past(`${name(box)} past its region`, bb, area);
        const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (!n.textContent!.trim() || hidden(n.parentElement!)) continue;
          // Text clipped on purpose (a chip's ellipsis): the box that clips it must fit instead.
          let clip: Element | null = null;
          for (let e: Element | null = n.parentElement; e && e !== box; e = e.parentElement) {
            if (getComputedStyle(e).overflowX !== 'visible') clip = e;
          }
          const range = document.createRange();
          range.selectNodeContents(n);
          for (const r of clip ? [clip.getBoundingClientRect()] : range.getClientRects()) {
            past(`"${n.textContent!.trim().slice(0, 24)}" past ${name(box)}`, r, bb);
          }
        }
      }
      return [...new Set(out)];
    },
    { root, boxes },
  );
}
