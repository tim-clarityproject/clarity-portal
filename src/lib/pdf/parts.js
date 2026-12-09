import { STYLES } from './text.js';
import { BOLD_CROSS_PATHS, BOLD_CROSS_STROKE, BOLD_CROSS_VIEWBOX } from '../boldCrosshair.js';

// The shared parts of every PDF (PDF rule 20): title block, At a glance panel,
// contents list, section heading, text, question and answer, table, bar chart,
// dot chart, list and signature block. The running header and footer are drawn in render.js.
//
// Each part is turned into "units": boxes of known height that the page layout
// (layout.js) places. A unit says how much space it wants above it (`gap`,
// dropped at the top of a page), whether it must stay on the same page as the
// next unit (`keep`), how many lines of text it holds (`lines`, for the
// three-line rules) and how to draw itself.

export const SPACE = { block: 16, section: 9 * (72 / 25.4), para: 6 };
const COL_GAP = 16;
const ATOMIC = 99; // `lines` of a unit that never splits: counts as plenty

/** A node in the screen-reader tag tree, created when its first content is drawn. */
export const tagNode = (type, parent, opts) => ({ type, parent, opts, el: null });

const blank = (v) => v == null || String(v).trim() === '';
const paragraphs = (text) => String(text).replace(/\r\n?/g, '\n').split(/\n[ \t]*\n+/).map((p) => p.trim()).filter(Boolean);

function textUnits(L, text, style, width, node, x0 = 0, between = SPACE.para) {
  return paragraphs(text).map((p, i) => paraUnit(L, L.ts.wrap(p, style, width), style, node, x0, i === 0 ? 0 : between));
}

/** One paragraph. Splits between lines only when it is taller than a whole page. */
function paraUnit(L, lines, style, parent, x0, gap, extra) {
  const node = tagNode('P', parent);
  const make = (ls, g, ex) => ({
    kind: 'para',
    h: Math.max(ls.length * style.lh, ex?.h || 0),
    gap: g,
    lines: ls.length,
    draw(ctx, x, y) {
      ex?.draw(ctx, x, y);
      ctx.mark(node, () => {
        ls.forEach((line, i) => ctx.ts.draw(line, x + x0, y + i * style.lh + ctx.ts.baseline(style), style, style.grey ? ctx.t.detail : ctx.t.text));
      });
    },
    split(maxH) {
      const n = Math.floor(maxH / style.lh);
      if (n < 3 || ls.length - n < 3) return null;
      return [{ ...this, ...make(ls.slice(0, n), g, ex), keep: false }, { ...this, ...make(ls.slice(n), 0, null), keep: this.keep }];
    },
  });
  return make(lines, gap, extra);
}

// ---- title block (page 1) --------------------------------------------------

export const MM = 72 / 25.4;
const LOCK_MARK = 6 * MM; // the crosshair in the lockup bar

/**
 * The brand's crosshair (the reference's two paths, src/lib/boldCrosshair.js: the same drawing as the screen's), in
 * a square of `size` at x, y, in the given colour.
 */
export function drawCrosshair(doc, x, y, size, colour) {
  const [vx, vy, vw] = BOLD_CROSS_VIEWBOX;
  const k = size / vw;
  BOLD_CROSS_PATHS.forEach((p) => {
    doc.save();
    doc.translate(x, y).scale(k).translate(-vx + p.dx, -vy + p.dy);
    doc.path(p.d).lineWidth(BOLD_CROSS_STROKE).lineJoin('round').lineCap('butt').stroke(colour);
    doc.restore();
  });
}

/**
 * A key fact's value in lines that never split a date or an amount: it breaks only after " to ", " · " or ", "
 * ("24 Nov 2026 to" / "1 May 2027"), so a year never stands on a line of its own (the functionality tester, P12).
 * A phrase too wide even alone falls back to the ordinary wrap.
 */
export function factLines(ts, text, style, maxW) {
  const phrases = String(text).split(/(?<= to |, | · )/).map((p) => p.trim()).filter(Boolean);
  const lines = [];
  let line = '';
  for (const phrase of phrases) {
    const cand = line ? `${line} ${phrase}` : phrase;
    if (ts.width(cand, style) <= maxW) { line = cand; continue; }
    if (line) lines.push(line);
    if (ts.width(phrase, style) <= maxW) { line = phrase; continue; }
    const pieces = ts.wrap(phrase, style, maxW);
    line = pieces.pop() || '';
    lines.push(...pieces);
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Page 1's top (the 25 Nov PDFs): the lockup bar (the crosshair and THE CLARITY PROJECT in Nekst, the document's
 * kind on the right, a rule in the text colour under it), then the title in Nekst capitals with its one line under
 * it, and the key facts (`spec.facts`: [label, value] pairs) in a block on the right.
 */
export function titleUnits(L, spec, parent) {
  const { ts } = L;
  const S = STYLES;
  const facts = (spec.facts || []).filter((f) => f && !blank(f[1]));
  const factsW = facts.length ? 66 * MM : 0;
  const leftW = facts.length ? L.contentW - factsW - 10 * MM : L.contentW;
  let style = S.title;
  let lines = [];
  for (let size = 18; size >= 13; size -= 1) {
    style = { ...S.title, size, lh: size * 1.25, tracking: size * 0.14 };
    lines = ts.wrap(spec.title, style, leftW);
    if (lines.length <= 2) break;
  }
  const details = (spec.details || []).filter((d) => !blank(d)).join(' · ');
  const subLines = details ? ts.wrap(details, S.details, leftW) : [];
  const keyW = 30 * MM;
  const metaRows = facts.map(([k, v]) => ({ k: ts.wrap(String(k), S.meta, keyW - 4), v: factLines(ts, String(v), S.meta, factsW - keyW) }));
  // rows sit 1.4mm apart, with none after the last (the approved .meta's row-gap)
  const metaH = Math.max(0, metaRows.reduce((sum, r) => sum + Math.max(r.k.length, r.v.length) * S.meta.lh, 0) - 1.4 * MM);
  const barH = LOCK_MARK + 5 * MM;
  const headTop = barH + 0.75 + 8 * MM;
  const leftH = lines.length * style.lh + (subLines.length ? 2 * MM + subLines.length * S.details.lh : 0);
  const h = headTop + Math.max(leftH, metaH);
  const kind = String(spec.kind || 'Report');
  const h1 = tagNode('H1', parent, { actual: spec.title, title: spec.title });
  const p = tagNode('P', parent);
  const factsNode = tagNode('Div', parent);
  return [{
    kind: 'title',
    h,
    gap: 0,
    keep: true,
    lines: ATOMIC,
    draw(ctx, x, y) {
      const { doc, t } = ctx;
      ctx.artifact(() => {
        drawCrosshair(doc, x, y, LOCK_MARK, t.text);
        const by = y + LOCK_MARK / 2 + S.lockup.size * 0.35;
        ts.draw('The Clarity Project', x + LOCK_MARK + 3 * MM, by, S.lockup, t.text);
        ts.draw(kind, x + L.contentW, by, S.docType, t.detail, 'right');
        doc.moveTo(x, y + barH + 0.375).lineTo(x + L.contentW, y + barH + 0.375).lineWidth(0.75).stroke(t.text);
      });
      const ty = y + headTop;
      // Nekst's capitals sit 1.7pt higher in its line than the shared baseline puts them (measured against the approved pages)
      const tty = ty - 1.7;
      const words = ts.writtenLines(spec.title, lines);
      ctx.mark(h1, () => lines.forEach((line, i) => ts.draw(line, x, tty + i * style.lh + ts.baseline(style), style, t.text, 'left', words[i])));
      if (subLines.length) {
        const sy = ty + lines.length * style.lh + 2 * MM;
        ctx.mark(p, () => subLines.forEach((line, i) => ts.draw(line, x, sy + i * S.details.lh + ts.baseline(S.details), S.details, t.detail)));
      }
      if (metaRows.length) {
        const fx = x + L.contentW - factsW;
        // The key facts' first row stands 2.2pt higher than the title's line box (measured on the approved 25 Nov
        // invoice, quotation and agreement: "Invoice number" at 108.3pt; the UI tester's P19).
        let fy = ty - 2.2;
        metaRows.forEach((r) => {
          ctx.mark(tagNode('P', factsNode), () => {
            r.k.forEach((line, i) => ts.draw(line, fx, fy + i * S.meta.lh + ts.baseline(S.meta), S.meta, t.detail));
            r.v.forEach((line, i) => ts.draw(line, fx + factsW, fy + i * S.meta.lh + ts.baseline(S.meta), S.meta, t.text, 'right'));
          });
          fy += Math.max(r.k.length, r.v.length) * S.meta.lh;
        });
      }
    },
  }];
}

// ---- panel (At a glance, contents) ------------------------------------------

function panel(ctx, x, y, w, h, r = 4) {
  ctx.artifact(() => {
    const d = ctx.doc.roundedRect(x, y, w, h, r);
    if (ctx.t.panelEdge) d.lineWidth(0.5).fillAndStroke(ctx.t.panel, ctx.t.panelEdge);
    else d.fill(ctx.t.panel);
  });
}
const PAD = 16;
const hair = (ctx, x1, y, x2, colour) => ctx.artifact(() => ctx.doc.moveTo(x1, y).lineTo(x2, y).lineWidth(0.75).stroke(colour || ctx.t.line));

/**
 * At a glance: a row of two to four figures between two hairlines, divided by hairlines (the 25 Nov PDFs): a small
 * grey capital label, the figure in DM Sans Light (its unit, `unit`, small and grey beside it) when `big`, and a
 * small grey note. A summary's PDF holds its headline alone (PDF rule 12): one item with no label, as text.
 */
export function glanceUnits(L, items, parent) {
  const { ts } = L;
  const S = STYLES;
  const list = items.filter((it) => !blank(it.value)).slice(0, 4);
  if (!list.length) return [];
  const n = list.length;
  const padX = 4 * MM;
  const colW = L.contentW / n;
  const innerW = (i) => colW - (i === 0 ? padX : padX * 2);
  const cells = list.map((it, i) => {
    const value = String(it.value);
    const unit = blank(it.unit) ? '' : String(it.unit);
    const fits = ts.width(value, S.big) + (unit ? 5 + ts.width(unit, S.unit) : 0) <= innerW(i);
    const big = it.big !== false && fits && (it.big || /^[\d£$€¥.,%½¼¾+\-−\s]+$/.test(value));
    const vStyle = big ? S.big : S.glanceText;
    return {
      label: blank(it.label) ? [] : ts.wrap(it.label, S.lab, innerW(i)),
      value: big ? [value] : ts.wrap(unit ? `${value} ${unit}` : value, vStyle, innerW(i)),
      unit: big ? unit : '',
      vStyle,
      note: blank(it.note) ? [] : ts.wrap(it.note, S.small, innerW(i)),
    };
  });
  const labelH = Math.max(...cells.map((c) => c.label.length)) * S.lab.lh;
  const valueH = Math.max(...cells.map((c) => c.value.length * c.vStyle.lh));
  const noteH = Math.max(...cells.map((c) => c.note.length)) * S.small.lh;
  const padY = 4 * MM;
  const h = padY + (labelH ? labelH + 2.5 * MM : 0) + valueH + (noteH ? noteH : 0) + padY;
  const sect = tagNode('Sect', parent);
  return [{
    kind: 'glance',
    h,
    gap: 0,
    keep: false,
    lines: ATOMIC,
    draw(ctx, x, y) {
      const { t } = ctx;
      hair(ctx, x, y + 0.375, x + L.contentW);
      hair(ctx, x, y + h - 0.375, x + L.contentW);
      cells.forEach((c, i) => {
        const cx = x + i * colW + (i === 0 ? 0 : padX);
        if (i > 0) ctx.artifact(() => ctx.doc.moveTo(x + i * colW, y).lineTo(x + i * colW, y + h).lineWidth(0.75).stroke(t.line));
        const top = y + padY;
        const p = tagNode('P', sect);
        ctx.mark(p, () => {
          c.label.forEach((line, k) => ts.draw(line, cx, top + k * STYLES.lab.lh + ts.baseline(STYLES.lab), STYLES.lab, t.detail));
          const vy = top + (labelH ? labelH + 2.5 * MM : 0);
          c.value.forEach((line, k) => ts.draw(line, cx, vy + k * c.vStyle.lh + ts.baseline(c.vStyle), c.vStyle, t.text));
          // "72%" sits close; "7½ hours" and "3 of 4" keep a space (the 25 Nov PDFs)
          if (c.unit) ts.draw(c.unit, cx + ts.width(c.value[0], c.vStyle) + (/^%/.test(c.unit) ? 0.5 : ts.width(' ', c.vStyle)), vy + ts.baseline(c.vStyle), STYLES.unit, t.detail);
          const ny = vy + valueH;
          c.note.forEach((line, k) => ts.draw(line, cx, ny + k * STYLES.small.lh + ts.baseline(STYLES.small), STYLES.small, t.detail));
        });
      });
    },
  }];
}

/** Contents: the sections with their page numbers (only over six pages). */
export function contentsUnits(L, entries, parent) {
  const { ts } = L;
  const s = STYLES.body;
  const numW = 40;
  const rows = entries.map((e) => ({ lines: ts.wrap(e.title, s, L.contentW - PAD * 2 - numW), page: String(e.page) }));
  const headH = STYLES.panelHeading.lh;
  const h = PAD + headH + 8 + rows.reduce((sum, r) => sum + r.lines.length * s.lh + 4, 0) + PAD - 4;
  const toc = tagNode('TOC', parent);
  return [{
    kind: 'contents',
    h,
    gap: SPACE.block,
    keep: false,
    lines: ATOMIC,
    draw(ctx, x, y) {
      panel(ctx, x, y, L.contentW, h);
      const hs = STYLES.panelHeading;
      ctx.mark(tagNode('H2', parent, { actual: 'Contents', title: 'Contents' }), () => ts.draw('Contents', x + PAD, y + PAD + ts.baseline(hs), hs, ctx.t.text));
      let ry = y + PAD + headH + 8;
      rows.forEach((r) => {
        const item = tagNode('TOCI', toc);
        ctx.mark(tagNode('P', item), () => {
          r.lines.forEach((line, k) => ts.draw(line, x + PAD, ry + k * s.lh + ts.baseline(s), s, ctx.t.text));
          ts.draw(r.page, x + L.contentW - PAD, ry + ts.baseline(s), { ...s, features: ['tnum'] }, ctx.t.detail, 'right');
        });
        ry += r.lines.length * s.lh + 4;
      });
    },
  }];
}

// ---- section heading ---------------------------------------------------------

export function headingUnit(L, title, node, { artifact = false, look = 'heading', above = null } = {}) {
  const { ts } = L;
  // A section's heading (the 25 Nov PDFs): 13pt DM Sans ("Timesheet"); a small label in spaced grey capitals ("KEY
  // TERMS", "YOUR STRATEGIES"); or a clause's heading, 10pt medium ("1. Services"). `above` is a label drawn before
  // the heading (the agreement's TERMS before its first clause).
  const s = look === 'label' ? STYLES.lab : look === 'clause' ? STYLES.clauseHead : STYLES.heading;
  const under = look === 'label' ? 2.5 * MM : look === 'clause' ? 1.5 * MM : 3 * MM;
  const lines = ts.wrap(title, s, L.contentW);
  const aboveLines = above ? ts.wrap(above, STYLES.lab, L.contentW) : [];
  const aboveH = aboveLines.length ? aboveLines.length * STYLES.lab.lh + 2.5 * MM : 0;
  return {
    kind: 'heading',
    h: aboveH + lines.length * s.lh + under,
    gap: SPACE.section,
    keep: true,
    lines: 0,
    draw(ctx, x, y) {
      if (aboveLines.length) {
        const fnA = () => aboveLines.forEach((line, i) => ts.draw(line, x, y + i * STYLES.lab.lh + ts.baseline(STYLES.lab), STYLES.lab, ctx.t.detail));
        if (artifact || !node) ctx.artifact(fnA);
        else ctx.mark(tagNode('P', node.parent), fnA);
      }
      const top = y + aboveH;
      const words = ts.writtenLines(title, lines);
      const colour = look === 'label' ? ctx.t.detail : ctx.t.text;
      const fn = () => lines.forEach((line, i) => ts.draw(line, x, top + i * s.lh + ts.baseline(s), s, colour, 'left', words[i]));
      if (artifact) ctx.artifact(fn);
      else ctx.mark(node, fn);
    },
  };
}

// ---- blocks ------------------------------------------------------------------

/** Plain text, paragraph by paragraph, no wider than about 62 characters. */
function textBlock(L, b, parent) {
  // tone: 'detail' (grey 9pt), 'lead' (grey 10pt: a page's line under its heading, the timesheet's "Services
  // delivered in November 2026"), 'note' (small grey, the full width: the lines under an invoice's payment details),
  // 'compact' (9.5pt, a clause's words), or the 10pt text.
  const style = b.tone === 'detail' ? { ...STYLES.detail, grey: true } : b.tone === 'note' ? { ...STYLES.note, grey: true }
    : b.tone === 'lead' ? { ...STYLES.details, lh: 15, grey: true }
    : b.tone === 'compact' ? STYLES.compact : STYLES.body;
  return textUnits(L, b.text, style, b.tone === 'note' ? L.contentW : L.measure, parent, 0, b.tone === 'note' ? 1.5 * MM : SPACE.para);
}

/**
 * A question (left) and its answer (right). The question is an H3 for screen
 * readers. An optional `note` follows the answer, small and grey (the reason
 * under a Health Check question).
 */
function fieldBlock(L, b, parent) {
  const { ts } = L;
  // the question keeps at least 44mm, so its words never break one to a line; the answer takes the rest
  const labelW = Math.max(44 * MM, L.contentW - COL_GAP - L.measure);
  const valueW = L.contentW - COL_GAP - labelW;
  const labelLines = ts.wrap(b.label, STYLES.label, labelW);
  const h3 = tagNode('H3', parent);
  const label = {
    h: labelLines.length * STYLES.label.lh,
    draw(ctx, x, y) {
      ctx.mark(h3, () => labelLines.forEach((line, i) => (
        ts.draw(line, x, y + i * STYLES.label.lh + ts.baseline(STYLES.label) + 0.5, STYLES.label, ctx.t.text)
      )));
    },
  };
  const answer = paragraphs(b.text).map((p, i) => paraUnit(
    L, ts.wrap(p, STYLES.body, valueW), STYLES.body, parent, labelW + COL_GAP, i === 0 ? 0 : SPACE.para, i === 0 ? label : null,
  ));
  const note = blank(b.note) ? [] : paragraphs(b.note).map((p) => paraUnit(
    L, ts.wrap(p, STYLES.detail, valueW), { ...STYLES.detail, grey: true }, parent, labelW + COL_GAP, 2,
  ));
  return [...answer, ...note];
}

function listBlock(L, b, parent) {
  const { ts } = L;
  const items = b.items.filter((it) => !blank(it));
  const s = STYLES.body;
  const marks = items.map((_, i) => (b.marks ? b.marks[i] : (b.ordered ? `${i + 1}.` : '•')));
  const markW = Math.max(...marks.map((m) => ts.width(m, s))) + 8;
  const list = tagNode('L', parent, b.ordered ? { title: 'Numbered list' } : undefined);
  return items.map((it, i) => {
    const lines = ts.wrap(it, s, L.measure - markW);
    return {
      kind: 'item',
      h: lines.length * s.lh,
      gap: i === 0 ? 0 : 4,
      lines: lines.length,
      draw(ctx, x, y) {
        const li = tagNode('LI', list);
        ctx.mark(tagNode('Lbl', li), () => ts.draw(marks[i], x, y + ts.baseline(s), s, ctx.t.detail));
        ctx.mark(tagNode('LBody', li), () => lines.forEach((line, k) => ts.draw(line, x + markW, y + k * s.lh + ts.baseline(s), s, ctx.t.text)));
      },
    };
  });
}

/**
 * A table: thin lines between rows only, the column names in grey, numbers
 * lined up on the right. Carries on with "<title>, continued" and the column
 * names when it runs onto another page.
 */
function tableBlock(L, b, parent, title) {
  const { ts } = L;
  const rows = b.rows.filter((r) => r.some((c) => !blank(c)));
  if (!rows.length) return [];
  // Widths: a column's `mm` is fixed; the rest share what is left by `width` (the 25 Nov PDFs' line items keep
  // Qty, Unit price and Amount at their own widths so a figure never runs into the next one).
  const fixed = b.columns.reduce((s, c) => s + (c.mm ? c.mm * MM : 0), 0);
  const total = b.columns.reduce((s, c) => s + (c.mm ? 0 : (c.width || 1)), 0);
  const widths = b.columns.map((c) => (c.mm ? c.mm * MM : ((c.width || 1) / (total || 1)) * (L.contentW - fixed)));
  const padR = 8;
  // A left-aligned column straight after a right-aligned one starts further in, so the two keep the table's column
  // gap between them (COL_GAP), never a gap no wider than a word space (the Health Check's Strategic importance
  // against Progress: the UI tester's finding 7, 30 Nov).
  const padL = (i) => (i > 0 && b.columns[i - 1].align === 'right' && b.columns[i].align !== 'right' ? COL_GAP - padR : 0);
  const cellW = (i) => widths[i] - (i < widths.length - 1 ? padR : 0) - padL(i);
  const xs = widths.map((_, i) => widths.slice(0, i).reduce((s, w) => s + w, 0));
  const headLines = b.columns.map((c, i) => (blank(c.label) ? [] : ts.wrap(c.label, STYLES.th, cellW(i))));
  const headN = Math.max(...headLines.map((l) => l.length));
  const headH = headN ? headN * STYLES.th.lh + 2.5 * MM : 0;
  const padY = 2.6 * MM;
  const ruled = b.ruled === true; // a line under every row, the last too (the 25 Nov PDFs' line items and schedules)
  const table = tagNode('Table', parent);
  const state = { id: {}, continued: null };

  const drawCell = (ctx, lines, style, i, x, y, colour) => lines.forEach((line, k) => {
    const right = b.columns[i].align === 'right';
    ts.draw(line, right ? x + xs[i] + padL(i) + cellW(i) : x + xs[i] + padL(i), y + k * style.lh + ts.baseline(style), style, colour, right ? 'right' : 'left');
  });

  const headUnit = (artifact) => ({
    kind: 'thead',
    h: headH,
    gap: 0,
    keep: true,
    lines: 0,
    draw(ctx, x, y) {
      if (!headH) return;
      const paint = (cellNodes) => headLines.forEach((lines, i) => {
        const fn = () => drawCell(ctx, lines, STYLES.th, i, x, y, ctx.t.detail);
        if (cellNodes) ctx.mark(cellNodes[i], fn);
        else fn();
      });
      if (artifact) ctx.artifact(() => paint(null));
      else {
        const tr = tagNode('TR', table);
        paint(b.columns.map(() => tagNode('TH', tr, { scope: 'Column' })));
      }
      ctx.artifact(() => ctx.doc.moveTo(x, y + headH - 0.375).lineTo(x + L.contentW, y + headH - 0.375).lineWidth(0.75).stroke(ctx.t.line));
    },
  });

  const units = [headUnit(false)];
  rows.forEach((r, ri) => {
    // A cell is text, or { text, detail }: the detail goes underneath, small and grey. A `grey` column is drawn in the
    // detail colour (a schedule's names).
    const cells = b.columns.map((c, i) => {
      const style = c.align === 'right' ? STYLES.cellNum : STYLES.cell;
      const v = r[i];
      const main = v && typeof v === 'object' ? v.text : v;
      const detail = v && typeof v === 'object' && !blank(v.detail) ? ts.wrap(String(v.detail), STYLES.small, cellW(i)) : [];
      return { style, grey: !!c.grey, lines: blank(main) ? [] : ts.wrap(String(main), style, cellW(i)), detail };
    });
    const cellH = (c) => c.lines.length * c.style.lh + c.detail.length * STYLES.small.lh;
    const n = Math.max(1, ...cells.map((c) => c.lines.length + c.detail.length));
    const rowH = Math.max(STYLES.cell.lh, ...cells.map(cellH)) + padY * 2;
    units.push({
      kind: 'row',
      table: state,
      row: ri,
      h: rowH,
      gap: 0,
      lines: n,
      draw(ctx, x, y, { first }) {
        if (!ruled && !first) {
          ctx.artifact(() => ctx.doc.moveTo(x, y + 0.25).lineTo(x + L.contentW, y + 0.25).lineWidth(0.5).stroke(ctx.t.line));
        }
        if (ruled) {
          const bottom = y + rowH - 0.375;
          ctx.artifact(() => ctx.doc.moveTo(x, bottom).lineTo(x + L.contentW, bottom).lineWidth(0.75).stroke(ctx.t.line));
        }
        const tr = tagNode('TR', table);
        cells.forEach((c, i) => ctx.mark(tagNode('TD', tr), () => {
          drawCell(ctx, c.lines, c.style, i, x, y + padY, c.grey ? ctx.t.detail : ctx.t.text);
          if (c.detail.length) drawCell(ctx, c.detail, STYLES.small, i, x, y + padY + c.lines.length * c.style.lh, ctx.t.detail);
        }));
      },
    });
  });
  state.continued = () => [{ ...headingUnit(L, `${title}, continued`, null, { artifact: true }), gap: 0 }, headUnit(true)];
  return units;
}

/**
 * A bar chart: to scale from zero, the standard marked, the value at the end
 * of each bar, a key underneath and a sentence saying what it means. Bars at
 * or above the standard are green (deep green on light pages, mint on dark); below it, a grey outline, so a black and
 * white print still tells them apart. Never split across pages.
 */
function barsBlock(L, b, parent, maxH) {
  const { ts } = L;
  const W = L.contentW;
  const max = b.max || 100;
  const unit = b.unit ?? '%';
  const std = b.standard?.value;
  const labelW = Math.min(W * 0.36, 180);
  const valueW = 40;
  const barX = labelW + 12;
  const barW = W - barX - valueW;
  const sx = (v) => barX + (Math.max(0, Math.min(max, v)) / max) * barW;
  const fmt = (v) => `${Math.round(v)}${unit}`;
  const keyStyle = STYLES.small;

  const build = (rowPad, barH) => {
    const rows = b.rows.map((r) => {
      // Every label in full, however many lines (never cut off with "…").
      const lines = ts.wrap(r.label, STYLES.cell, labelW);
      return { ...r, lines, h: lines.length * STYLES.cell.lh + rowPad };
    });
    return { rows, barH, rowsH: rows.reduce((s, r) => s + r.h, 0) };
  };
  let g = build(6, 8);
  const topH = std != null ? 16 : 4;
  const axisH = 22;
  const keyItems = [
    { kind: 'on', text: b.keyAbove || 'At or above the standard' },
    { kind: 'off', text: b.keyBelow || 'Below the standard' },
    ...(std != null ? [{ kind: 'std', text: b.keyStandard || `The standard, ${fmt(std)}` }] : []),
  ].map((k) => ({ ...k, w: 18 + ts.width(k.text, keyStyle) }));
  // key items flow onto a second line when they don't fit
  const keyLines = [];
  keyItems.forEach((k) => {
    const line = keyLines[keyLines.length - 1];
    const used = line ? line.reduce((s, it) => s + it.w + 16, 0) : Infinity;
    if (!line || used + k.w > W) keyLines.push([k]);
    else line.push(k);
  });
  const keyH = keyLines.length * keyStyle.lh;
  const sentence = blank(b.sentence) ? [] : ts.wrap(b.sentence, STYLES.body, L.measure);
  const fixedH = topH + axisH + 12 + keyH + (sentence.length ? 10 + sentence.length * STYLES.body.lh : 0);
  if (fixedH + g.rowsH > maxH) g = build(3, 7);
  if (fixedH + g.rowsH > maxH) g = build(1, 6);
  const h = fixedH + g.rowsH;
  const figure = tagNode('Figure', parent, { alt: b.alt });
  const p = tagNode('P', parent);

  return [{
    kind: 'chart',
    h,
    gap: 0,
    lines: ATOMIC,
    draw(ctx, x, y) {
      const { doc, t } = ctx;
      ctx.mark(figure, () => {
        const top = y + topH;
        const bottom = top + g.rowsH;
        const values = [];
        let ry = top;
        g.rows.forEach((r) => {
          r.lines.forEach((line, k) => ts.draw(line, x, ry + k * STYLES.cell.lh + ts.baseline(STYLES.cell), STYLES.cell, t.text));
          const by = ry + STYLES.cell.lh / 2 - g.barH / 2;
          const on = std == null || r.value >= std;
          const end = sx(r.value);
          if (end - barX > 0.5) {
            if (on) doc.rect(x + barX, by, end - barX, g.barH).fill(t.good);
            else doc.rect(x + barX + 0.375, by + 0.375, Math.max(0, end - barX - 0.75), g.barH - 0.75).lineWidth(0.75).stroke(t.detail);
          }
          values.push({ text: fmt(r.value), x: x + end + 6, y: ry });
          ry += r.h;
        });
        // the scale, from zero
        doc.moveTo(x + barX, bottom + 4).lineTo(x + barX + barW, bottom + 4).lineWidth(0.5).stroke(t.line);
        [0, 0.25, 0.5, 0.75, 1].forEach((f) => {
          const tx = x + barX + f * barW;
          doc.moveTo(tx, bottom + 4).lineTo(tx, bottom + 7).lineWidth(0.5).stroke(t.line);
          const label = fmt(f * max);
          ts.draw(label, tx - ts.width(label, STYLES.small) / 2, bottom + 8 + ts.baseline(STYLES.small), STYLES.small, t.detail);
        });
        if (std != null) {
          const lx = x + sx(std);
          doc.moveTo(lx, top - 4).lineTo(lx, bottom + 4).lineWidth(0.75).dash(2, { space: 2 }).stroke(t.text).undash();
          const label = `Standard ${fmt(std)}`;
          ts.draw(label, lx - ts.width(label, STYLES.small) / 2, y + ts.baseline(STYLES.small) - 1, STYLES.small, t.text);
        }
        // each value sits on a patch of page colour so the standard line never runs through it
        values.forEach((v) => {
          doc.rect(v.x - 2, v.y + 0.5, ts.width(v.text, STYLES.barValue) + 4, STYLES.cell.lh - 1).fill(t.page);
          ts.draw(v.text, v.x, v.y + ts.baseline(STYLES.barValue), STYLES.barValue, t.text);
        });
        // the key
        let ky = bottom + axisH + 12;
        keyLines.forEach((line) => {
          let kx = x;
          line.forEach((k) => {
            const my = ky + keyStyle.lh / 2;
            if (k.kind === 'on') doc.rect(kx, my - 4, 12, 8).fill(t.good);
            if (k.kind === 'off') doc.rect(kx + 0.375, my - 3.625, 11.25, 7.25).lineWidth(0.75).stroke(t.detail);
            if (k.kind === 'std') doc.moveTo(kx + 6, my - 5).lineTo(kx + 6, my + 5).lineWidth(0.75).dash(2, { space: 2 }).stroke(t.text).undash();
            ts.draw(k.text, kx + 18, ky + ts.baseline(keyStyle), keyStyle, t.text);
            kx += k.w + 16;
          });
          ky += keyStyle.lh;
        });
      });
      if (sentence.length) {
        const sy = y + h - sentence.length * STYLES.body.lh;
        ctx.mark(p, () => sentence.forEach((line, i) => ts.draw(line, x, sy + i * STYLES.body.lh + ts.baseline(STYLES.body), STYLES.body, t.text)));
      }
    },
  }];
}

/**
 * A dot chart: one dot per item, placed by a category along the bottom (such
 * as progress) and a value from zero up the side (such as strategic
 * importance), split into four quadrants by two centre lines (named only when
 * `quadrants` is given; the Health Check leaves them unnamed, as on its
 * results page). Dots in the good quadrant are filled green; the rest are grey outlines, so a black
 * and white print still tells them apart. Each dot holds its number. Names sit
 * beside the dots only when every one fits without touching another label, a
 * dot, a line or the edge; otherwise a numbered list sits beside or under the
 * chart. Never split across pages.
 *
 * b: { points: [{ n, label, x (1..k), y (0..yMax), good, size? }], xLabels: [k words],
 *      yMax, xCentre, yCentre, yTicks?, axisX, axisY, quadrants?: { topLeft, topRight,
 *      bottomLeft, bottomRight }, keyGood, keyOther, keyNotes?, listNote, radii?, sentence, alt }
 * yCentre is the across line (the Health Check's own line for important), and
 * the pale areas and the dots' own areas move with it. `radii` gives each
 * point's `size` a radius (dot size shows resource on the Health Check);
 * without it every dot is the standard size. `yTickWords` gives the labelled
 * values words instead of figures. `yTicks` are the values labelled
 * on the up-and-down axis (0, a quarter, a half, three quarters and the top
 * when not given). `keyNotes` are lines of words added to the key.
 */
const dotKind = (pt) => (pt.state != null ? pt.state : (pt.good ? 'mi' : ''));

/** One dot's mark, at x, y (page units), radius r. Every outline is the same weight (Tim, 28 Oct, 14:34). */
function drawDotMark(doc, kind, x, y, r, t) {
  if (kind === 'mi') { doc.circle(x, y, r).fill(t.good); return; }
  if (kind === 'co') doc.circle(x, y, r + 2.5).lineWidth(0.75).stroke(t.text);
  doc.circle(x, y, r - 0.6).lineWidth(1.2).fillAndStroke(t.page, kind === 'pe' || kind === 'co' ? t.text : t.detail);
}

/**
 * Where each dot of a dot chart goes, as on the results page (placeDots in
 * src/pages/healthCheck/HealthCheckChart.jsx): dots that would touch are moved apart, but
 * only within the dot's own area (the same side of both centre lines; a dot
 * on the middle category stays near its line), so a moved dot never shows a
 * false place. When the area is full, a dot takes the spot that overlaps least.
 * Each point may carry its own radius `r` (dot size); R is the standard one.
 * gm: { Lx, plotW, plotH, top, xs, ys, mx, my } from dotsBlock's geometry.
 */
export function placeChartDots(pts0, gm, { R, k, xCentre, yCentre }) {
  const placed = [];
  // how far apart two dots are, edge to edge, and whether a spot is clear of every placed dot by 3
  const clash = (x, y, r) => placed.reduce((m, o) => Math.min(m, Math.hypot(o.cx - x, o.cy - y) - o.r - r), Infinity);
  const free = (x, y, r) => !placed.some((o) => Math.abs(o.cx - x) < r + o.r + 3 && Math.abs(o.cy - y) < r + o.r + 3);
  pts0.forEach((p) => {
    const R1 = p.r ?? R;
    const step = R1 * 2 + 5;
    const minX = gm.Lx + R1 + 1;
    const maxX = gm.Lx + gm.plotW - R1 - 1;
    const minY = gm.top + R1 + 1;
    const maxY = gm.top + gm.plotH - R1 - 1;
    const x0 = gm.xs(p.x);
    const y0 = gm.ys(p.y);
    const [x1, x2] = p.x < xCentre ? [minX, gm.mx - R1 - 2]
      : p.x > xCentre ? [gm.mx + R1 + 2, maxX]
        : [Math.max(minX, gm.mx - step * 1.5), Math.min(maxX, gm.mx + step * 1.5)];
    const [y1, y2] = p.y > yCentre ? [minY, Math.max(y0, gm.my - R1 - 2)] : [Math.min(y0, gm.my + R1 + 2), maxY];
    const inArea = ([x, y]) => x >= x1 && x <= x2 && y >= y1 && y <= y2;
    const ring = (u, rings) => {
      const out = [[x0, y0]];
      const dir = p.x >= k ? -1 : 1; // the first moves: sideways, away from the edge
      for (let t = 1; t <= 6; t += 1) out.push([x0 + dir * u * t, y0]);
      for (let r = 1; r <= rings; r += 1) {
        for (let dy = -r; dy <= r; dy += 1) for (let dx = -r; dx <= r; dx += 1) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) === r) out.push([x0 + dx * u, y0 + dy * u * 0.8]);
        }
      }
      return out.filter(inArea);
    };
    let spot = ring(step, 14).find(([x, y]) => free(x, y, R1));
    if (!spot) {
      // The area is full: the spot furthest from every other dot.
      const fine = ring(step / 3, 40);
      spot = (fine.length ? fine : [[Math.min(x2, Math.max(x1, x0)), Math.min(y2, Math.max(y1, y0))]])
        .reduce((best, c) => (clash(c[0], c[1], R1) > clash(best[0], best[1], R1) ? c : best));
    }
    placed.push({ ...p, r: R1, cx: spot[0], cy: spot[1] });
  });
  return placed;
}

function dotsBlock(L, b, parent, maxH) {
  const { ts } = L;
  const W = L.contentW;
  const k = b.xLabels.length;
  const yMax = b.yMax || 100;
  const unit = b.unit ?? '%';
  const tick = STYLES.small;
  const numStyle = { font: 'nekst', size: 8.5, lh: 10, features: ['tnum'] };
  const nameStyle = STYLES.small;
  const R = 8; // the standard dot radius, and the smallest: room for a two-figure number at 8.5pt
  const yTicks = b.yTicks || [0, 0.25, 0.5, 0.75, 1].map((f) => f * yMax);
  // `yTickWords` names the labelled values in words instead ("Low", "High":
  // a five-word scale is never shown as numbers).
  const yTickText = (v, i) => (b.yTickWords ? String(b.yTickWords[i] ?? '') : `${Math.round(v)}${unit}`);
  const yLabW = Math.max(...yTicks.map((v, i) => ts.width(yTickText(v, i), tick))) + 8;
  const pts0 = b.points.filter((p) => p.x != null && p.y != null)
    .map((p) => ({ ...p, r: Math.max(R, b.radii?.[p.size] || R) }));
  const Rmax = Math.max(R, ...pts0.map((p) => p.r));
  const listRows = pts0.slice().sort((a, c) => a.n - c.n);

  // Geometry for a plot of a given width and height, its top-left at (0, top).
  const geometry = (plotW, plotH, top) => {
    const Lx = yLabW;
    const pad = Rmax + 3; // the scale stops short of the frame so dots never cross it
    const xs = (v) => Lx + ((v - 0.5) / k) * plotW;
    const ys = (v) => top + pad + (1 - v / yMax) * (plotH - pad * 2);
    return { Lx, plotW, plotH, top, xs, ys, mx: xs(b.xCentre), my: ys(b.yCentre) };
  };

  const placeDots = (gm) => placeChartDots(pts0, gm, { R, k, xCentre: b.xCentre, yCentre: b.yCentre });

  // Names beside the dots, or null when any one cannot be placed cleanly.
  const placeNames = (gm, pts) => {
    if (pts.length > 12) return null;
    const boxes = pts.map((p) => [p.cx - p.r - 1, p.cy - p.r - 1, p.cx + p.r + 1, p.cy + p.r + 1]);
    const lines = [[gm.mx - 1, gm.top, gm.mx + 1, gm.top + gm.plotH], [gm.Lx, gm.my - 1, gm.Lx + gm.plotW, gm.my + 1]];
    const frame = [gm.Lx + 2, gm.top + 2, gm.Lx + gm.plotW - 2, gm.top + gm.plotH - 2];
    const clash = (bx, list) => list.some((c) => bx[0] < c[2] + 2 && bx[2] > c[0] - 2 && bx[1] < c[3] + 1 && bx[3] > c[1] - 1);
    const placed = [];
    for (const p of pts) {
      const ls = ts.wrap(p.label, nameStyle, 120);
      if (ls.length > 2) return null;
      const w = Math.max(...ls.map((l) => ts.width(l, nameStyle)));
      const h = ls.length * nameStyle.lh;
      const g = p.r + 4;
      const cands = [
        [p.cx + g, p.cy - h / 2], [p.cx - g - w, p.cy - h / 2],
        [p.cx - w / 2, p.cy - g - h], [p.cx - w / 2, p.cy + g],
        [p.cx + g, p.cy - h - 2], [p.cx + g, p.cy + 2], [p.cx - g - w, p.cy - h - 2], [p.cx - g - w, p.cy + 2],
      ];
      const spot = cands.map(([x0, y0]) => [x0, y0, x0 + w, y0 + h]).find((bx) => (
        bx[0] >= frame[0] && bx[2] <= frame[2] && bx[1] >= frame[1] && bx[3] <= frame[3]
        && !clash(bx, boxes) && !clash(bx, lines) && !clash(bx, placed.map((q) => q.box))
      ));
      if (!spot) return null;
      placed.push({ box: spot, lines: ls });
    }
    return placed;
  };

  // The numbered list: each name in full, wrapping under itself when it is
  // long (never cut off with "…", Tim 26 Oct). Laid out as positioned
  // lines: { text, x, row } in rows of nameStyle.lh, `cols` columns.
  const listLayout = (colW, cols) => {
    const numW = ts.width(`${listRows.length}. `, nameStyle);
    const entries = listRows.map((p) => {
      const words = ts.wrap(p.label, nameStyle, Math.max(40, colW - numW));
      return words.map((text, i) => ({ text: i ? text : `${p.n}. ${text}`, indent: i ? numW : 0 }));
    });
    const total = entries.reduce((n, e) => n + e.length, 0);
    const perCol = Math.ceil(total / cols);
    const lines = [];
    let col = 0;
    let row = 0;
    entries.forEach((e) => {
      // an entry never splits across columns
      if (row > 0 && row + e.length > perCol && col < cols - 1) {
        col += 1;
        row = 0;
      }
      e.forEach((ln) => {
        lines.push({ ...ln, col, row });
        row += 1;
      });
    });
    const rows = lines.reduce((m, ln) => Math.max(m, ln.row + 1), 0);
    return { lines, rows };
  };

  const titleH = STYLES.smallMedium.lh + 4;
  const bandH = b.quadrants ? tick.lh + 4 : 0; // the quadrant names, when given
  const belowH = 4 + tick.lh + bandH + 4 + STYLES.smallMedium.lh;
  // The key: b.key lists each kind of dot ({ state, text }); older documents
  // give keyGood and keyOther.
  const keyItems = [
    ...(b.key || [{ state: 'mi', text: b.keyGood }, { state: '', text: b.keyOther }]),
    ...(b.keyNotes || []).filter((text) => !blank(text)).map((text) => ({ note: true, text })),
    ...(b.listNote ? [{ note: true, text: b.listNote }] : []),
  ].map((it) => ({ ...it, w: (it.note ? 0 : 16) + ts.width(it.text, STYLES.small) }));
  const keyLines = [];
  keyItems.forEach((it, i) => {
    const line = keyLines[keyLines.length - 1];
    const used = line ? line.reduce((s, x) => s + x.w + 16, 0) : Infinity;
    const firstNote = it.note && !keyItems[i - 1]?.note; // the lines of words start their own line, after the dots
    if (!line || firstNote || used + it.w > W) keyLines.push([it]);
    else line.push(it);
  });
  const keyH = keyLines.length * STYLES.small.lh;
  const sentence = blank(b.sentence) ? [] : ts.wrap(b.sentence, STYLES.body, L.measure);
  const sentH = sentence.length ? 10 + sentence.length * STYLES.body.lh : 0;

  // Try, in order: names beside dots; a list beside the chart; a list under it.
  const plotTop = titleH + bandH;
  const fixed = plotTop + belowH + 12 + keyH + sentH;
  let plotH = Math.max(150, Math.min(240, maxH - fixed));
  let mode = 'names';
  let gm = geometry(W - yLabW, plotH, plotTop);
  let pts = placeDots(gm);
  let names = placeNames(gm, pts);
  let list = { lines: [], rows: 0 };
  let listCols = 1;
  let listColW = 0;
  let listH = 0;
  const listW = 170;
  if (!names) {
    if (listLayout(listW, 1).rows * nameStyle.lh <= plotH) {
      mode = 'beside';
      gm = geometry(W - yLabW - 16 - listW, plotH, plotTop);
      pts = placeDots(gm);
      listColW = listW;
      list = listLayout(listW, 1);
    } else {
      mode = 'under';
      listCols = 3;
      listColW = (W - 32) / 3;
      list = listLayout(listColW, listCols);
      listH = 10 + list.rows * nameStyle.lh;
      // Full names take more lines than shortened ones did: the plot gives
      // up some room so the chart, its list, key and sentence stay on one
      // page with their heading (PDF rule 23). When even that isn't enough,
      // the numbered list follows the chart, key and sentence as a list of
      // its own, which can carry on between names like any list.
      const room = maxH - fixed - listH;
      if (room >= 150) {
        if (room < plotH) {
          plotH = room;
          gm = geometry(W - yLabW, plotH, plotTop);
          pts = placeDots(gm);
        }
      } else {
        mode = 'after';
        list = { lines: [], rows: 0 };
        listH = 0;
      }
    }
  }
  const h = fixed + plotH + listH;
  const figure = tagNode('Figure', parent, { alt: b.alt });
  const p = tagNode('P', parent);

  return [{
    kind: 'chart',
    h,
    // where the dots went, for the PDF checks (tests/pdf/make-pdfs.mjs)
    dots: { pts, gm, R, xCentre: b.xCentre, yCentre: b.yCentre },
    gap: 0,
    lines: ATOMIC,
    draw(ctx, x, y) {
      const { doc, t } = ctx;
      const X = (v) => x + v;
      const Y = (v) => y + v;
      ctx.mark(figure, () => {
        const s = STYLES.smallMedium;
        ts.draw(b.axisY, X(0), Y(ts.baseline(s)), s, t.text);
        // quadrant names: above the frame for the top two, under the
        // progress words for the bottom two, centred on their half
        const halves = [[gm.Lx, gm.mx], [gm.mx, gm.Lx + gm.plotW]];
        const qLabel = (text, [a, c], yy) => {
          const st = ts.shrink(text, tick, c - a - 8);
          ts.draw(text, X((a + c) / 2 - ts.width(text, st) / 2), Y(yy + ts.baseline(tick)), st, t.detail);
        };
        if (b.quadrants) {
          qLabel(b.quadrants.topLeft, halves[0], titleH);
          qLabel(b.quadrants.topRight, halves[1], titleH);
        }
        const fTop = gm.top;
        const fBot = gm.top + gm.plotH;
        // The pale areas behind the dots, as on the results page (Tim, 26 Oct,
        // 16:14): a field of small dots, pale green where projects are
        // important and moving well (green means good) and the pale line
        // colour everywhere else, never coral. Pale enough that a black and
        // white print still reads; the key and sentence say what green means.
        {
          const sp = 9;
          const r = 0.8;
          const x0 = gm.Lx + (((gm.mx - gm.Lx) % sp) + sp) % sp;
          const y0 = fTop + (((gm.my - fTop) % sp) + sp) % sp;
          const good = [];
          const other = [];
          for (let gx = x0; gx <= gm.Lx + gm.plotW; gx += sp) {
            for (let gy = y0; gy <= fBot; gy += sp) {
              if (Math.abs(gx - gm.mx) < 0.5 || Math.abs(gy - gm.my) < 0.5) continue; // not on the centre lines
              (gx > gm.mx && gy < gm.my ? good : other).push([gx, gy]);
            }
          }
          other.forEach(([gx, gy]) => doc.circle(X(gx), Y(gy), r));
          doc.fillOpacity(0.9).fill(t.line);
          good.forEach(([gx, gy]) => doc.circle(X(gx), Y(gy), r));
          doc.fillOpacity(0.55).fill(t.good);
          doc.fillOpacity(1);
        }
        // frame: the zero line and the side, then the centre lines with a
        // small gap where they cross
        doc.moveTo(X(gm.Lx), Y(fTop)).lineTo(X(gm.Lx), Y(fBot)).lineTo(X(gm.Lx + gm.plotW), Y(fBot)).lineWidth(0.5).stroke(t.detail);
        const gap = 5;
        doc.moveTo(X(gm.Lx), Y(gm.my)).lineTo(X(gm.mx - gap), Y(gm.my))
          .moveTo(X(gm.mx + gap), Y(gm.my)).lineTo(X(gm.Lx + gm.plotW), Y(gm.my))
          .moveTo(X(gm.mx), Y(fTop)).lineTo(X(gm.mx), Y(gm.my - gap))
          .moveTo(X(gm.mx), Y(gm.my + gap)).lineTo(X(gm.mx), Y(fBot))
          .lineWidth(0.5).stroke(t.line);
        yTicks.forEach((v, i) => {
          const ty = gm.ys(v);
          doc.moveTo(X(gm.Lx - 3), Y(ty)).lineTo(X(gm.Lx), Y(ty)).lineWidth(0.5).stroke(t.detail);
          ts.draw(yTickText(v, i), X(gm.Lx - 6), Y(ty + tick.size * 0.35), tick, t.detail, 'right');
        });
        b.xLabels.forEach((word, i) => {
          const tx = gm.xs(i + 1);
          doc.moveTo(X(tx), Y(fBot)).lineTo(X(tx), Y(fBot + 3)).lineWidth(0.5).stroke(t.detail);
          const st = ts.shrink(word, tick, gm.plotW / k - 2);
          ts.draw(word, X(tx - ts.width(word, st) / 2), Y(fBot + 4 + ts.baseline(tick)), st, t.detail);
        });
        const bandY = fBot + 4 + tick.lh + 4;
        if (b.quadrants) {
          qLabel(b.quadrants.bottomLeft, halves[0], bandY);
          qLabel(b.quadrants.bottomRight, halves[1], bandY);
        }
        const axisXY = bandY + bandH;
        ts.draw(b.axisX, X(gm.Lx + gm.plotW / 2 - ts.width(b.axisX, s) / 2), Y(axisXY + ts.baseline(s)), s, t.text);

        // the dots, each with its number. Four kinds (methods M20.1), told
        // apart by shape as well as colour: 'mi' filled green (moving well),
        // 'pe' an outline in the text colour (needs managing), 'co' the same
        // with a second ring (needs attention), '' a grey ring. Each dot is
        // its own size when the chart gives `radii`.
        pts.forEach((pt) => {
          const kind = dotKind(pt);
          // the soft halo around each dot, as on the results page
          doc.circle(X(pt.cx), Y(pt.cy), pt.r + 4).fillOpacity(kind === 'mi' ? 0.16 : 0.07).fill(kind === 'mi' ? t.good : t.detail);
          doc.fillOpacity(1);
          drawDotMark(doc, kind, X(pt.cx), Y(pt.cy), pt.r, t);
          const num = String(pt.n);
          ts.draw(num, X(pt.cx - ts.width(num, numStyle) / 2), Y(pt.cy + numStyle.size * 0.36), numStyle, kind === 'mi' ? t.onGood : t.text);
        });
        if (names) {
          names.forEach((nm) => nm.lines.forEach((line, i) => (
            ts.draw(line, X(nm.box[0]), Y(nm.box[1] + i * nameStyle.lh + ts.baseline(nameStyle)), nameStyle, t.text)
          )));
        }
        if (mode === 'beside') {
          const lx = gm.Lx + gm.plotW + 16;
          list.lines.forEach((ln) => ts.draw(ln.text, X(lx + ln.indent), Y(fTop + ln.row * nameStyle.lh + ts.baseline(nameStyle)), nameStyle, t.text));
        }
        let ky = axisXY + STYLES.smallMedium.lh;
        if (mode === 'under') {
          list.lines.forEach((ln) => {
            ts.draw(ln.text, X(ln.col * (listColW + 16) + ln.indent), Y(ky + 10 + ln.row * nameStyle.lh + ts.baseline(nameStyle)), nameStyle, t.text);
          });
          ky += listH;
        }
        // the key
        ky += 12;
        keyLines.forEach((line) => {
          let kx = 0;
          line.forEach((it) => {
            const my = ky + STYLES.small.lh / 2;
            if (!it.note) drawDotMark(doc, it.state ?? (it.good ? 'mi' : ''), X(kx + 5), Y(my), it.state === 'co' ? 3.6 : 5, t);
            ts.draw(it.text, X(kx + (it.note ? 0 : 16)), Y(ky + ts.baseline(STYLES.small)), STYLES.small, t.text);
            kx += it.w + 16;
          });
          ky += STYLES.small.lh;
        });
      });
      if (sentence.length) {
        const sy = y + h - sentence.length * STYLES.body.lh;
        ctx.mark(p, () => sentence.forEach((line, i) => ts.draw(line, x, sy + i * STYLES.body.lh + ts.baseline(STYLES.body), STYLES.body, t.text)));
      }
    },
  }, ...(mode === 'after'
    // the numbered list, after the chart: each name in full
    ? listBlock(L, { items: listRows.map((r) => r.label), marks: listRows.map((r) => `${r.n}.`) }, parent).map((u, i) => (i === 0 ? { ...u, gap: 10 } : u))
    : [])];
}

/**
 * Signature block for agreements: for each person a signature line, then a line for each fact.
 * A party: { role, name?, date? } (a signature, name and date line to sign by hand), and for a
 * signing record kept in the portal (Phase 6b run 1):
 *   rows:      [[caption, value]] in place of Name and Date; long values wrap within the column
 *   image:     a drawn signature (a PNG data URL, dark ink), drawn on the signature line
 *   imageAlt:  its description for screen readers
 *   typed:     a typed signature: the name, written on the signature line
 *   signature: false leaves the signature line out (a signer whose signature isn't readable here)
 * Each column stands on its own, so two parties may differ in height.
 */
const SIG_SPACE = 14 * MM; // the signature line's height (the 25 Nov PDFs' .ln)
function signatureBlock(L, b, parent) {
  const { ts } = L;
  const S = STYLES;
  const parties = b.parties.slice(0, 4);
  const gap = 12 * MM;
  const colW = (L.contentW - gap) / 2;
  // the captions' column: 20mm (the approved Name, For, Date), wider for a longer caption so its words never break
  const keyW = Math.min(34 * MM, Math.max(20 * MM, ...parties.flatMap((pt) => (pt.rows || []).map(([c]) => ts.width(String(c), S.small) + 3 * MM))));
  const shown = (pt) => pt.signature !== false;
  const plans = parties.map((pt) => {
    const rows = (pt.rows || [['Name', pt.name || ''], ['Date', pt.date || '']]).filter(([, v]) => !blank(v)).map(([caption, value]) => ({
      caption: ts.wrap(String(caption), S.small, keyW - 4),
      lines: ts.wrap(String(value), S.sigText, colW - keyW),
    }));
    const rowH = (r) => Math.max(r.caption.length * S.small.lh, r.lines.length * S.sigText.lh) + 1.6 * MM;
    const h = (shown(pt) ? SIG_SPACE + 2.5 * MM : 0) + rows.reduce((sum, r) => sum + rowH(r), 0);
    return { pt, rows, rowH, h };
  });
  const rowsN = Math.ceil(parties.length / 2);
  const gridH = Array.from({ length: rowsN }, (_, r) => Math.max(...plans.slice(r * 2, r * 2 + 2).map((p) => p.h)));
  const h = gridH.reduce((sum, x) => sum + x, 0) + (rowsN - 1) * SPACE.block * 1.5;
  const sect = tagNode('Div', parent);
  return [{
    kind: 'signature',
    h,
    gap: 4 * MM,
    lines: ATOMIC,
    draw(ctx, x, y) {
      plans.forEach(({ pt, rows, rowH }, i) => {
        const r = Math.floor(i / 2);
        const px = x + (i % 2) * (colW + gap);
        let py = y + gridH.slice(0, r).reduce((sum, v) => sum + v, 0) + r * SPACE.block * 1.5;
        if (shown(pt)) {
          const line = py + SIG_SPACE;
          if (pt.image) {
            const fig = tagNode('Figure', sect, { alt: pt.imageAlt || `Signature of ${pt.name || pt.role || 'the signer'}` });
            // Drawn as signed: dark ink on no background, fitted to the space above the line.
            ctx.mark(fig, () => ctx.doc.image(pt.image, px, py + 1, { fit: [Math.min(colW, 180), SIG_SPACE - 1.5 * MM - 1], align: 'left', valign: 'bottom' }));
          } else if (pt.typed) {
            ctx.mark(tagNode('P', sect), () => ts.draw(String(pt.typed), px, line - 1.5 * MM - 2, S.hand, ctx.t.text));
          }
          ctx.artifact(() => ctx.doc.moveTo(px, line - 0.375).lineTo(px + colW, line - 0.375).lineWidth(0.75).stroke(ctx.t.text));
          py = line + 2.5 * MM;
        }
        rows.forEach((row) => {
          ctx.mark(tagNode('P', sect), () => {
            row.caption.forEach((ln, k) => ts.draw(ln, px, py + k * S.small.lh + ts.baseline(S.small) + 0.4, S.small, ctx.t.detail));
            row.lines.forEach((ln, k) => ts.draw(ln, px + keyW, py + k * S.sigText.lh + ts.baseline(S.sigText), S.sigText, ctx.t.text));
          });
          py += rowH(row);
        });
      });
    },
  }];
}

// ---- the 25 Nov business parts: parties, amount due, totals, payment details, schedule, bars -------------------------

/**
 * Who it's from and who it's for (From and Bill to; Prepared for; The coach and The client): two columns, each a small
 * grey capital label, the name in medium, then its lines. b.columns: [{ label, name, lines: [] }].
 */
function partiesBlock(L, b, parent) {
  const { ts } = L;
  const S = STYLES;
  const gap = 10 * MM;
  const colW = (L.contentW - gap) / 2;
  const cols = b.columns.slice(0, 2).map((c) => ({
    label: blank(c.label) ? [] : ts.wrap(c.label, S.lab, colW),
    name: blank(c.name) ? [] : ts.wrap(String(c.name), S.partyName, colW),
    lines: (c.lines || []).filter((l) => !blank(l)).flatMap((l) => ts.wrap(String(l), S.party, colW)),
  }));
  const colH = (c) => (c.label.length ? c.label.length * S.lab.lh + 2.5 * MM : 0) + c.name.length * S.partyName.lh + c.lines.length * S.party.lh;
  const h = Math.max(...cols.map(colH));
  const div = tagNode('Div', parent);
  return [{
    kind: 'parties',
    h,
    gap: 0,
    lines: ATOMIC,
    draw(ctx, x, y) {
      cols.forEach((c, i) => {
        const px = x + i * (colW + gap);
        let py = y;
        if (c.label.length) {
          ctx.mark(tagNode('P', div), () => c.label.forEach((ln, k) => ts.draw(ln, px, py + k * S.lab.lh + ts.baseline(S.lab), S.lab, ctx.t.detail)));
          py += c.label.length * S.lab.lh + 2.5 * MM;
        }
        ctx.mark(tagNode('P', div), () => {
          c.name.forEach((ln, k) => ts.draw(ln, px, py + k * S.partyName.lh + ts.baseline(S.partyName), S.partyName, ctx.t.text));
          const ly = py + c.name.length * S.partyName.lh;
          c.lines.forEach((ln, k) => ts.draw(ln, px, ly + k * S.party.lh + ts.baseline(S.party), S.party, ctx.t.text));
        });
      });
    },
  }];
}

/** The amount due in a light panel: its label and the figure on the left, when it's due on the right. */
function dueBlock(L, b, parent) {
  const { ts } = L;
  const S = STYLES;
  const padX = 6 * MM;
  const padY = 4 * MM;
  const noteS = { ...S.small, size: 9 };
  const noteW = (L.contentW - padX * 2) * 0.55;
  // A note is one line or several (B267: "Paid Mon 23 Nov 2026", then each refund), each wrapped on its own; the panel
  // grows to hold them.
  const note = (Array.isArray(b.note) ? b.note : [b.note]).filter((n) => !blank(n)).flatMap((n) => ts.wrap(String(n), noteS, noteW));
  // B266/B267 bug a: an invoice still owed carries "Pay online", a working link to its own Stripe page, under the due
  // line on the right (as Stripe's invoice PDF puts it beside the amount due); the paid copy has none.
  const pay = b.pay && /^https:\/\//.test(String(b.pay.url || '')) && !blank(b.pay.words) ? b.pay : null;
  const noteLines = note.length + (pay ? 1 : 0);
  const h = Math.max(padY * 2 + S.lab.lh + S.big.lh, padY * 2 + noteLines * noteS.lh);
  const p = tagNode('P', parent);
  const linkNode = pay ? tagNode('Link', parent) : null;
  return [{
    kind: 'due',
    h,
    gap: 0,
    keep: false,
    lines: ATOMIC,
    draw(ctx, x, y) {
      panel(ctx, x, y, L.contentW, h, 1.5 * MM);
      ctx.mark(p, () => {
        ts.draw(b.label || 'Amount due', x + padX, y + padY + ts.baseline(S.lab), S.lab, ctx.t.detail);
        ts.draw(String(b.value), x + padX, y + padY + S.lab.lh + ts.baseline(S.big), S.big, ctx.t.text);
        note.forEach((ln, k) => ts.draw(ln, x + L.contentW - padX, y + padY + ts.baseline(S.lab) + k * noteS.lh, noteS, ctx.t.detail, 'right'));
      });
      if (pay) {
        const words = String(pay.words);
        const w = ts.width(words, noteS);
        const right = x + L.contentW - padX;
        const base = y + padY + ts.baseline(S.lab) + note.length * noteS.lh;
        ctx.mark(linkNode, () => ts.draw(words, right, base, noteS, ctx.t.text, 'right'));
        ctx.artifact(() => { ctx.doc.moveTo(right - w, base + 1.5).lineTo(right, base + 1.5).lineWidth(0.5).stroke(ctx.t.text); });
        ctx.doc.link(right - w, base - noteS.size, w, noteS.lh, pay.url, { structParent: linkNode.el, Contents: new String(`${words}, ${pay.url}`) });
      }
    },
  }];
}

/**
 * Subtotal, any discount, VAT, then the total under a rule in the text colour, in a 78mm block on the right; small
 * grey lines may follow ("Or monthly"). b: { rows: [[label, value]], grand: [label, value], after: [[label, value]] }.
 */
function totalsBlock(L, b, parent) {
  const { ts } = L;
  const S = STYLES;
  const w = Math.min(78 * MM, L.contentW);
  const rowPad = 1.6 * MM;
  const rows = (b.rows || []).filter((r) => r && !blank(r[1]));
  const after = (b.after || []).filter((r) => r && !blank(r[1]));
  const rowH = S.total.lh + rowPad * 2;
  const grandH = b.grand ? 1.5 * MM + 3.3 * MM + S.grand.lh + rowPad : 0;
  const afterS = { ...S.small, lh: S.small.lh };
  const h = rows.length * rowH + grandH + after.length * (afterS.lh + rowPad * 2);
  const div = tagNode('Div', parent);
  return [{
    kind: 'totals',
    h,
    gap: 4 * MM,
    lines: ATOMIC,
    draw(ctx, x0, y) {
      const x = x0 + L.contentW - w;
      let py = y;
      rows.forEach(([k, v]) => {
        ctx.mark(tagNode('P', div), () => {
          ts.draw(String(k), x, py + rowPad + ts.baseline(S.total), S.total, ctx.t.text);
          ts.draw(String(v), x + w, py + rowPad + ts.baseline(S.total), S.total, ctx.t.text, 'right');
        });
        py += rowH;
      });
      if (b.grand) {
        py += 1.5 * MM;
        ctx.artifact(() => ctx.doc.moveTo(x, py + 0.5).lineTo(x + w, py + 0.5).lineWidth(1).stroke(ctx.t.text));
        py += 3.3 * MM;
        ctx.mark(tagNode('P', div), () => {
          ts.draw(String(b.grand[0]), x, py + ts.baseline(S.grand), S.grand, ctx.t.text);
          ts.draw(String(b.grand[1]), x + w, py + ts.baseline(S.grand), S.grand, ctx.t.text, 'right');
        });
        py += S.grand.lh + rowPad;
      }
      after.forEach(([k, v]) => {
        ctx.mark(tagNode('P', div), () => {
          ts.draw(String(k), x, py + rowPad + ts.baseline(afterS), afterS, ctx.t.detail);
          ts.draw(String(v), x + w, py + rowPad + ts.baseline(afterS), afterS, ctx.t.detail, 'right');
        });
        py += afterS.lh + rowPad * 2;
      });
    },
  }];
}

/**
 * Pairs in two columns (a key in grey, its value): the payment details in a box with a fine edge (`boxed`, with its
 * label), or bare. b: { label?, rows: [[key, value]], keyMm?, boxed? }.
 */
function pairsBlock(L, b, parent) {
  const { ts } = L;
  const S = STYLES;
  const boxed = b.boxed !== false;
  const padX = boxed ? 6 * MM : 0;
  const padY = boxed ? 4.5 * MM : 0;
  const keyW = (b.keyMm || 42) * MM;
  const valW = L.contentW - padX * 2 - keyW;
  const st = { ...S.party, lh: S.party.size * 1.33 };
  const gapY = 1.6 * MM;
  const rows = (b.rows || []).filter((r) => r && !blank(r[1])).map(([k, v]) => ({ k: ts.wrap(String(k), st, keyW - 6), v: ts.wrap(String(v), st, valW) }));
  if (!rows.length) return [];
  const label = blank(b.label) ? [] : ts.wrap(b.label, S.lab, L.contentW - padX * 2);
  const labelH = label.length ? label.length * S.lab.lh + 2.5 * MM : 0;
  const rowsH = rows.reduce((sum, r) => sum + Math.max(r.k.length, r.v.length) * st.lh, 0) + gapY * (rows.length - 1);
  const h = padY * 2 + labelH + rowsH;
  const div = tagNode('Div', parent);
  return [{
    kind: 'pairs',
    h,
    gap: 0,
    lines: ATOMIC,
    draw(ctx, x, y) {
      if (boxed) {
        ctx.artifact(() => ctx.doc.roundedRect(x + 0.375, y + 0.375, L.contentW - 0.75, h - 0.75, 1.5 * MM).lineWidth(0.75).stroke(ctx.t.line));
      }
      let py = y + padY;
      if (label.length) {
        ctx.mark(tagNode('P', div), () => label.forEach((ln, k) => ts.draw(ln, x + padX, py + k * S.lab.lh + ts.baseline(S.lab), S.lab, ctx.t.detail)));
        py += labelH;
      }
      rows.forEach((r) => {
        ctx.mark(tagNode('P', div), () => {
          r.k.forEach((ln, k) => ts.draw(ln, x + padX, py + k * st.lh + ts.baseline(st), st, ctx.t.detail));
          r.v.forEach((ln, k) => ts.draw(ln, x + padX + keyW, py + k * st.lh + ts.baseline(st), st, ctx.t.text));
        });
        py += Math.max(r.k.length, r.v.length) * st.lh + gapY;
      });
    },
  }];
}

/**
 * A report's bars (the 25 Nov weekly debrief): the name, a thin track with the share filled in the text colour, and
 * the figure on the right. Black and grey only; the figure beside every bar, so a print still reads.
 * b: { rows: [{ label, value (0 to 100), text? }], alt }.
 */
function meterBlock(L, b, parent) {
  const { ts } = L;
  const S = STYLES;
  const labelW = 44 * MM;
  const valueW = 14 * MM;
  const gap = 4 * MM;
  const barW = L.contentW - labelW - valueW - gap * 2;
  const st = { ...S.body, lh: 10 * 1.3 };
  const rows = b.rows.filter((r) => !blank(r.label)).map((r) => ({ ...r, lines: ts.wrap(String(r.label), st, labelW + gap - MM) }));
  const rowGap = 2.2 * MM;
  return rows.map((r, i) => {
    const h = r.lines.length * st.lh;
    const node = tagNode('P', parent);
    return {
      kind: 'item',
      h,
      gap: i === 0 ? 0 : rowGap,
      lines: r.lines.length,
      keep: i < rows.length - 1 && rows.length <= 6,
      draw(ctx, x, y) {
        const v = Math.max(0, Math.min(100, Number(r.value) || 0));
        const bx = x + labelW + gap;
        const by = y + st.lh / 2 - 1 * MM;
        ctx.artifact(() => {
          ctx.doc.roundedRect(bx, by, barW, 2 * MM, 1 * MM).fill(ctx.t.panel);
          if (v > 0) ctx.doc.roundedRect(bx, by, Math.max(2 * MM, (barW * v) / 100), 2 * MM, 1 * MM).fill(ctx.t.text);
        });
        ctx.mark(node, () => {
          r.lines.forEach((ln, k) => ts.draw(ln, x, y + k * st.lh + ts.baseline(st), st, ctx.t.text));
          ts.draw(r.text || `${Math.round(v)}%`, x + L.contentW, y + ts.baseline(st), { ...st, features: ['tnum'] }, ctx.t.text, 'right');
        });
      },
    };
  });
}

// ---- keep rules ----------------------------------------------------------------

/**
 * Within a run of units that may split between them (paragraphs of one answer,
 * list items, table rows), a break is allowed only with at least three lines
 * before it and three after it (PDF rules 26 and 28).
 */
function threeLines(units) {
  const counts = units.map((u) => u.lines);
  const totalLines = counts.reduce((s, n) => s + n, 0);
  let before = 0;
  units.forEach((u, i) => {
    before += counts[i];
    if (i < units.length - 1 && (before < 3 || totalLines - before < 3)) u.keep = true;
  });
}

/**
 * All the units of a document, in order.
 * @param {Object} L layout context: ts, contentW, measure, pageH (a full later page)
 * @param {Object} spec the document (see render.js)
 * @param {{title: string, page: number}[]|null} contents
 * @param {Object} root the tag tree's Document node
 */
export function flatten(L, spec, contents, root) {
  const units = [...titleUnits(L, spec, root)];
  const glance = glanceUnits(L, spec.glance || [], root);
  if (glance.length) glance[0].gap = 8 * MM;
  units.push(...glance);
  if (contents) units.push(...contentsUnits(L, contents, root));
  const sections = [];
  let first = true;
  (spec.sections || []).forEach((sec) => {
    const sect = tagNode('Sect', root);
    const blocks = [];
    (sec.blocks || []).forEach((b) => {
      let us = [];
      if (b.type === 'text' && !blank(b.text)) us = textBlock(L, b, sect);
      if (b.type === 'field' && !blank(b.text)) us = fieldBlock(L, b, sect);
      if (b.type === 'list' && b.items?.some((it) => !blank(it))) us = listBlock(L, b, sect);
      if (b.type === 'table' && b.rows?.length) us = tableBlock(L, b, sect, b.title || sec.title);
      if (b.type === 'bars' && b.rows?.length) us = barsBlock(L, b, sect, L.pageH - 60);
      if (b.type === 'dots' && b.points?.some((pt) => pt.x != null)) us = dotsBlock(L, b, sect, L.pageH - 60);
      if (b.type === 'signature' && b.parties?.length) us = signatureBlock(L, b, sect);
      if (b.type === 'parties' && b.columns?.length) us = partiesBlock(L, b, sect);
      if (b.type === 'due' && !blank(b.value)) us = dueBlock(L, b, sect);
      if (b.type === 'totals' && (b.rows?.length || b.grand)) us = totalsBlock(L, b, sect);
      if (b.type === 'pairs' && b.rows?.length) us = pairsBlock(L, b, sect);
      if (b.type === 'meter' && b.rows?.length) us = meterBlock(L, b, sect);
      if (!us.length) return;
      L.block = (L.block || 0) + 1;
      us.forEach((u) => { u.group = L.block; });
      if (['field', 'text', 'list'].includes(b.type)) threeLines(us);
      if (b.type === 'table') threeLines(us.slice(1));
      // the space before a block: its own (`gapMm`, the 25 Nov PDFs' margins), else the shared one
      us[0].gap = b.gapMm != null ? b.gapMm * MM : (blocks.length ? (us[0].gap || SPACE.block) : 0);
      if (!blocks.length && b.gapMm == null) us[0].gap = 0;
      us.tone = b.tone || null;
      blocks.push(us);
    });
    if (!blocks.length) return; // a section with nothing in it is left out with its heading
    const look = sec.look || 'heading';
    const gap = sec.gapMm != null ? sec.gapMm * MM : (first ? 8 * MM : SPACE.section);
    first = false;
    // A section drawn with no heading (`look: 'none'`: who it's from, the amount due, the line items) has no bookmark;
    // its blocks follow on, kept as the blocks themselves say.
    if (look === 'none') {
      const su = blocks.flat();
      su[0].gap = gap + (blocks[0][0].gap || 0);
      const total = su.reduce((sum, u, i) => sum + u.h + (i ? u.gap : 0), 0);
      if (total < L.pageH / 3) su.forEach((u) => { u.keep = true; });
      su[su.length - 1].keep = false;
      units.push(...su);
      return;
    }
    const heading = headingUnit(L, sec.title, tagNode('H2', sect, { actual: sec.title, title: sec.title }), { look, above: sec.above || null });
    heading.gap = gap;
    heading.section = sections.length;
    if (sec.newPage) heading.breakBefore = true; // a section that always starts its own page (an invoice's timesheet)
    const su = [heading, ...blocks.flat()];
    // the heading stays with at least three lines of what follows
    let after = 0;
    for (let i = 1; i < su.length - 1 && after < 3; i += 1) {
      after += su[i].lines;
      if (after < 3) su[i].keep = true;
    }
    // a table's last row stays with a short note (up to three lines) straight after it, so the note never sits alone on a page
    blocks.forEach((us, bi) => {
      if (us[0].kind === 'thead' && blocks[bi + 1]) us[us.length - 1].keep = blocks[bi + 1].length === 1 && blocks[bi + 1][0].lines <= 3;
    });
    // A numbered clause (an agreement's terms) may break between its paragraphs, as the approved 25 Nov agreement does,
    // so page 1 is never left half empty (the UI tester's Q6); a paragraph's grey reason stays with its last lines.
    if (look === 'clause') {
      blocks.forEach((us, bi) => { if (blocks[bi + 1]?.tone === 'detail') us[us.length - 1].keep = true; });
    }
    const total = su.reduce((sum, u, i) => sum + u.h + (i ? u.gap : 0), 0);
    if (look !== 'clause' && total < L.pageH / 3) su.forEach((u) => { u.keep = true; }); // short sections move whole
    su[su.length - 1].keep = false;
    sections.push({ title: sec.title });
    units.push(...su);
  });
  return { units, sections };
}
