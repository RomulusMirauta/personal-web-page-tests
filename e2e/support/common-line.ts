/**
 * The common bottom line (4362, owner rule): on every desktop two-column screen the visually last thing
 * of each column (a card border, the last text line, the last chip row, or a visible "Scroll for more"
 * cue) ends on one line, one fixed gap above the footer bar. Columns carry `data-line-col`
 * (Section/ScrollArea `col`); this measures them in the page, in CSS px.
 */
export interface LineColumn {
  name: string;
  /** Bottom of the column's visually last thing (client px). */
  end: number;
  /** The column ends on its "Scroll for more" cue. */
  cue: boolean;
}

export interface LineMeasure {
  /** Top of the footer bar: the hint strip (Close / Scroll / Navigate) or the CTA box, whichever is higher. */
  footer: number;
  /** Stage px per client px (the stage is scaled to the viewport). */
  scale: number;
  columns: LineColumn[];
}

/** Runs in the page (self-contained: page.evaluate serializes it). */
export function measureCommonLine(): LineMeasure {
  const visible = (el: Element, root: Element) => {
    for (let p: Element | null = el; p; p = p === root ? null : p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false;
    }
    return true;
  };
  const textRects = (el: Element) => {
    const out: DOMRect[] = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let t = walk.nextNode(); t; t = walk.nextNode()) {
      if (!t.textContent?.trim() || t.parentElement?.closest('.visually-hidden')) continue;
      const r = document.createRange();
      r.selectNodeContents(t);
      out.push(...Array.from(r.getClientRects()).filter((x) => x.height > 2 && x.width > 0));
    }
    return out;
  };
  /** Bottom of the nearest box that clips `el` (a scroll area or overflow: hidden), Infinity for none. */
  const clipOf = (el: Element) => {
    let b = Infinity;
    for (let p = el.parentElement; p; p = p.parentElement) {
      if (/(hidden|auto|scroll|clip)/.test(getComputedStyle(p).overflowY)) b = Math.min(b, p.getBoundingClientRect().bottom);
    }
    return b;
  };
  /** The column's visible cue: one inside it, or the cue of a scroll area it sits in, when that cue spans the column. */
  const cueEnd = (col: Element) => {
    const c = col.getBoundingClientRect();
    const hints = Array.from(col.querySelectorAll('[data-scroll-hint]'));
    for (let p = col.parentElement; p; p = p.parentElement) {
      if (p.hasAttribute('data-scroll')) hints.push(...Array.from(p.parentElement?.querySelectorAll(':scope > [data-scroll-hint]') ?? []));
    }
    for (const hint of hints) {
      if (!visible(hint, document.documentElement)) continue;
      const h = hint.getBoundingClientRect();
      if (h.right <= c.left || h.left >= c.right) continue;
      const rs = textRects(hint);
      if (rs.length) return Math.max(...rs.map((x) => x.bottom));
    }
    return null;
  };
  const paintedEnd = (col: Element) => {
    let best = -Infinity;
    // The column's own box is not counted: a soft-edged backing (Profile) has no edge to see.
    for (const n of Array.from(col.querySelectorAll('*'))) {
      if (n.closest('.visually-hidden, [data-scroll-hint]')) continue;
      const r = n.getBoundingClientRect();
      const cs = getComputedStyle(n);
      if (r.width <= 2 || r.height <= 2 || !visible(n, col)) continue;
      const clip = clipOf(n);
      if (r.top >= clip) continue;
      let bottom = -Infinity;
      const painted =
        n instanceof SVGSVGElement ||
        n.tagName === 'IMG' ||
        n.tagName === 'VIDEO' ||
        parseFloat(cs.borderBottomWidth) > 0 ||
        (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') ||
        cs.backgroundImage !== 'none';
      if (painted) bottom = r.bottom;
      for (const t of Array.from(n.childNodes)) {
        if (t.nodeType !== 3 || !t.textContent?.trim()) continue;
        const rg = document.createRange();
        rg.selectNodeContents(t);
        for (const x of Array.from(rg.getClientRects())) if (x.height > 2 && x.top < clip) bottom = Math.max(bottom, x.bottom);
      }
      if (bottom > -Infinity) best = Math.max(best, Math.min(bottom, clip));
    }
    return best;
  };
  const boxes = Array.from(document.querySelectorAll('footer[data-hud] [aria-label="Controls"], [data-cta]:not([data-faded])'))
    .filter((e) => visible(e, document.documentElement))
    .map((e) => e.getBoundingClientRect())
    .filter((r) => r.height > 2);
  const stage = document.querySelector<HTMLElement>('[data-stage]');
  const scale = stage && stage.offsetWidth > 0 ? stage.getBoundingClientRect().width / stage.offsetWidth : 1;
  const columns = Array.from(document.querySelectorAll('[data-line-col]'))
    .filter((c) => visible(c, document.documentElement) && c.getBoundingClientRect().height > 2)
    .map((c) => {
      const cue = cueEnd(c);
      return { name: c.getAttribute('data-line-col') ?? '', end: cue ?? paintedEnd(c), cue: cue !== null };
    });
  return { footer: Math.min(...boxes.map((r) => r.top)), scale, columns };
}
