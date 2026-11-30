// Measuring, wrapping and drawing text for the PDF template. Every line is
// broken here, before anything is drawn, so the page layout knows exactly how
// tall each block is. Lines break only between words (no hyphens); a single
// word too long for its column is split between letters so it cannot run off.
//
// Each style names a chain of fonts. A character the first font lacks (an
// emoji, a rare accent) is drawn in the next font in the chain that has it.

const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter
  ? new Intl.Segmenter('en', { granularity: 'grapheme' })
  : null;

/** Characters as people see them (an emoji with its joiners stays whole). */
export const graphemes = (s) => (segmenter ? Array.from(segmenter.segment(s), (x) => x.segment) : Array.from(s));

// Characters nobody sees: control characters, the soft hyphen, zero-width
// spaces and marks, the marks that turn the reading order round, and the
// byte-order mark. They arrive with words copied from a web page, a chat
// or a document, no font has a shape for them, and each one drew as an
// empty box in the PDF (the break-it tester, 14 Nov). A line break and a
// tab stay; so does a joiner inside an emoji (a family, a flag), which
// the emoji font needs.
// eslint-disable-next-line no-control-regex
const UNSEEN = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u061C\u180E\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\uFFF9-\uFFFB]/g;
const LONE_JOINER = /(?<![\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F])\u200D|\u200D(?!\p{Extended_Pictographic})/gu;

/** Text with nothing unseen left in it. */
export const seenText = (s) => String(s).replace(UNSEEN, '').replace(LONE_JOINER, '');

/** A document description with every piece of its text cleaned the same way (anything that isn't text is left as it is). */
export function seenSpec(value) {
  if (typeof value === 'string') return seenText(value);
  if (Array.isArray(value)) return value.map(seenSpec);
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, seenSpec(v)]));
  }
  return value;
}

// Right-to-left letters (Hebrew, Arabic and the scripts written with them), numbers, and letters that run left
// to right. A light form of the Unicode bidirectional rules for a left-to-right document: each stretch from a
// right-to-left letter to the last one before a left-to-right letter is read right to left as a whole, its
// numbers kept left to right inside it.
const RTL_LETTER = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;
const kindOf = (g) => {
  if (/\p{Nd}/u.test(g)) return 'N';
  if (RTL_LETTER.test(g) && /[\p{L}\p{M}]/u.test(g)) return 'R';
  if (/\p{L}/u.test(g)) return 'L';
  return 'O';
};

/**
 * Graphemes as units in the order they are drawn: { gs, rtl }. With no right-to-left letter, one unit as written.
 * @param {string[]} gs
 */
export function bidiUnits(gs) {
  const kinds = gs.map(kindOf);
  if (!kinds.includes('R')) return [{ gs, rtl: false }];
  const units = [];
  let i = 0;
  while (i < gs.length) {
    if (kinds[i] !== 'R') {
      units.push({ gs: [gs[i]], rtl: false });
      i += 1;
      continue;
    }
    // The stretch: to the last right-to-left letter before a left-to-right one.
    let end = i;
    for (let k = i + 1; k < gs.length && kinds[k] !== 'L'; k += 1) if (kinds[k] === 'R') end = k;
    // Its pieces: numbers (with a point or comma between digits) and the rest, read right to left.
    const pieces = [];
    for (let k = i; k <= end; k += 1) {
      const num = kinds[k] === 'N' || (/^[.,]$/.test(gs[k]) && kinds[k - 1] === 'N' && kinds[k + 1] === 'N');
      const last = pieces[pieces.length - 1];
      if (last && last.num === num) last.gs.push(gs[k]);
      else pieces.push({ num, gs: [gs[k]] });
    }
    pieces.reverse().forEach((p) => units.push({ gs: p.gs, rtl: !p.num }));
    i = end + 1;
  }
  return units;
}

/** Text styles, in points. `font` names a chain in FONT_CHAINS. */
// The 25 Nov PDFs (Polish 1, approved by Tim, 16:54; pdfs-25nov/pdf-examples-25nov.html holds their CSS): black and
// grey only; Nekst only for the title and the lockup; the title 18pt, headings 13pt, text 9.5 to 10pt, small 8.5pt;
// figures in DM Sans Light; small labels in spaced grey capitals. 1mm = 2.835pt.
const MMP = 72 / 25.4;
export const STYLES = {
  title: { font: 'nekst', size: 18, lh: 22.5, tracking: 18 * 0.14, upper: true },
  lockup: { font: 'nekst', size: 8.5, lh: 10, tracking: 8.5 * 0.22, upper: true },
  docType: { font: 'body', size: 8.5, lh: 10, tracking: 8.5 * 0.14, upper: true },
  heading: { font: 'body', size: 13, lh: 16 },
  lab: { font: 'body', size: 8.5, lh: 11, tracking: 8.5 * 0.14, upper: true },
  th: { font: 'body', size: 8.5, lh: 12, tracking: 8.5 * 0.1, upper: true },
  panelHeading: { font: 'body', size: 8.5, lh: 11, tracking: 8.5 * 0.14, upper: true },
  details: { font: 'body', size: 10, lh: 13 },
  meta: { font: 'body', size: 9, lh: 11.7 + 1.4 * MMP, features: ['tnum'] },
  party: { font: 'body', size: 9.5, lh: 9.5 * 1.55 },
  partyName: { font: 'medium', size: 9.5, lh: 9.5 * 1.55 },
  body: { font: 'body', size: 10, lh: 16 },
  compact: { font: 'body', size: 9.5, lh: 9.5 * 1.6 },
  clauseHead: { font: 'medium', size: 10, lh: 13 },
  label: { font: 'medium', size: 9.5, lh: 14 },
  detail: { font: 'body', size: 9, lh: 13.5 },
  cell: { font: 'body', size: 9.5, lh: 13.5, features: ['tnum'] },
  cellNum: { font: 'body', size: 9.5, lh: 13.5, features: ['tnum'] },
  small: { font: 'body', size: 8.5, lh: 12.75, features: ['tnum'] },
  smallMedium: { font: 'body', size: 8.5, lh: 11, tracking: 8.5 * 0.14, upper: true },
  note: { font: 'body', size: 8.5, lh: 8.5 * 1.6 },
  foot: { font: 'body', size: 8.5, lh: 11, features: ['tnum'] },
  total: { font: 'body', size: 9.5, lh: 12.5, features: ['tnum'] },
  grand: { font: 'medium', size: 11, lh: 14, features: ['tnum'] },
  big: { font: 'figure', size: 18, lh: 21.6, features: ['tnum'] },
  unit: { font: 'body', size: 10, lh: 12 },
  glanceText: { font: 'body', size: 11, lh: 15 },
  hand: { font: 'hand', size: 15, lh: 18 },
  sigText: { font: 'body', size: 9, lh: 9 * 1.45 },
  barValue: { font: 'body', size: 9, lh: 12, features: ['tnum'] },
};

/**
 * @param {import('pdfkit')} doc a document with every font in `chains` registered
 * @param {Object<string, string[]>} chains style font name -> registered font names, in order
 */
export function createTypesetter(doc, chains) {
  const fonts = new Map();
  const fontkitFont = (name) => {
    if (!fonts.has(name)) {
      doc.font(name);
      fonts.set(name, doc._font.font);
    }
    return fonts.get(name);
  };
  const has = (name, g) => {
    const f = fontkitFont(name);
    for (const ch of g) {
      const cp = ch.codePointAt(0);
      if (cp === 0x200d || cp === 0xfe0f || cp === 0xfe0e) continue; // joiners and selectors
      if (!f.hasGlyphForCodePoint(cp)) return false;
    }
    return true;
  };
  const pickCache = new Map();
  const pick = (chainName, g) => {
    const key = `${chainName}\u0000${g}`;
    if (pickCache.has(key)) return pickCache.get(key);
    const chain = chains[chainName];
    // An emoji sequence (with a joiner or selector) goes to the first font that
    // draws all of it; otherwise the first font with the character.
    let name = chain.find((n) => has(n, g)) || chain[0];
    if (/\p{Cf}|\p{Mn}|\p{Me}/u.test(g)) { // a joiner, selector or keycap mark
      const emoji = chain.find((n) => n.startsWith('Emoji') && has(n, g));
      if (emoji) name = emoji;
    }
    pickCache.set(key, name);
    return name;
  };

  // An emoji sequence no one font draws whole (a family, a person with a job: its parts sit in different parts of
  // the emoji font) is drawn as its first emoji, then as that emoji's base, never as empty boxes (the break-it
  // tester, 30 Nov).
  const shownCache = new Map();
  const shown = (chainName, g) => {
    if (g.length < 2 || !/\p{Extended_Pictographic}|\u200D|\p{Emoji_Modifier}|\u20E3/u.test(g)) return g;
    const key = `${chainName}\u0000${g}`;
    if (shownCache.has(key)) return shownCache.get(key);
    const chain = chains[chainName];
    const drawable = (x) => x && chain.some((n) => has(n, x));
    const first = g.split('\u200D')[0];
    const base = first.replace(/[\p{Emoji_Modifier}\uFE0F\uFE0E]/gu, '');
    const out = drawable(g) ? g : drawable(first) ? first : drawable(base) ? base : g;
    shownCache.set(key, out);
    return out;
  };

  /**
   * The text split into runs that each use one font, in the order they are drawn. Right-to-left words (Arabic,
   * Hebrew) inside a line are put in their reading order as a whole, each run of them laid out right to left by
   * the font, and a number beside them is its own run, so its digits never turn round ("17." never "71.";
   * the break-it tester, 30 Nov). The line itself stays left to right.
   */
  function runs(text, style) {
    const gs = graphemes(text).map((g) => shown(style.font, g));
    const out = [];
    for (const unit of bidiUnits(gs)) {
      const mine = [];
      for (const g of unit.gs) {
        const name = pick(style.font, g);
        const last = mine[mine.length - 1];
        if (last && last.font === name) last.text += g;
        else mine.push({ font: name, text: g, rtl: unit.rtl });
      }
      // Inside right-to-left words, a change of font (an emoji among them) is read right to left too.
      if (unit.rtl) mine.reverse();
      const last = out[out.length - 1];
      if (mine.length && last && !last.rtl && !unit.rtl && last.font === mine[0].font) {
        last.text += mine[0].text;
        mine.shift();
      }
      out.push(...mine);
    }
    return out;
  }

  // Spaced capitals keep only the PDF's own letter-spacing (Tc): the font's
  // pair kerning is switched off, so every gap is the same and readers never
  // mistake a wider one for a space ("SUM MARY").
  const opts = (style) => ({
    characterSpacing: style.tracking || 0,
    features: style.tracking ? { kern: false } : style.features,
  });
  const widthCache = new Map();

  /** Width of one line of text, in points. */
  function width(text, style) {
    const t = style.upper ? text.toLocaleUpperCase('en-GB') : text;
    const key = `${style.font}|${style.size}|${style.tracking || 0}|${t}`;
    const hit = widthCache.get(key);
    if (hit !== undefined) return hit;
    let w = 0;
    const rs = runs(t, style);
    rs.forEach((r, i) => {
      doc.font(r.font).fontSize(style.size);
      w += doc.widthOfString(r.text, opts(style)) + (i > 0 ? style.tracking || 0 : 0);
    });
    widthCache.set(key, w);
    return w;
  }

  /** Breaks text into lines no wider than maxW. A blank line inside the text is kept. */
  function wrap(text, style, maxW) {
    const lines = [];
    const source = style.upper ? String(text).toLocaleUpperCase('en-GB') : String(text);
    for (const hard of source.split('\n')) {
      const words = hard.split(/[ \t\u00a0]+/).filter(Boolean);
      if (!words.length) {
        lines.push('');
        continue;
      }
      let line = '';
      for (const word of words) {
        const cand = line ? `${line} ${word}` : word;
        if (width(cand, style) <= maxW) {
          line = cand;
          continue;
        }
        if (line) lines.push(line);
        line = '';
        if (width(word, style) <= maxW) {
          line = word;
          continue;
        }
        // too long for one line: break after a hyphen or slash it already has,
        // and only between letters when a piece is still too long
        const pieces = word.split(/(?<=[-/\u2010\u2013])/);
        let part = '';
        for (const piece of pieces) {
          const cand2 = part + piece;
          if (width(cand2, style) <= maxW) {
            part = cand2;
            continue;
          }
          if (part) lines.push(part);
          part = '';
          if (width(piece, style) <= maxW) {
            part = piece;
            continue;
          }
          for (const g of graphemes(piece)) {
            if (part && width(part + g, style) > maxW) {
              lines.push(part);
              part = g;
            } else {
              part += g;
            }
          }
        }
        line = part;
      }
      if (line) lines.push(line);
    }
    // a run of blank lines is never left at the start or end
    while (lines.length && lines[0] === '') lines.shift();
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    return lines;
  }

  /**
   * A label that must stay on one line (a chart's axis word): the style,
   * made smaller if needed, down to the 8.5pt floor (PDF rule 15). Text is
   * never cut off with "…" (Tim, 26 Oct).
   */
  function shrink(text, style, maxW) {
    const w = width(text, style);
    if (w <= maxW) return style;
    const size = Math.max(8.5, Math.floor(style.size * (maxW / w) * 10) / 10);
    return { ...style, size, lh: style.lh * (size / style.size) };
  }

  /**
   * Draws one line with its baseline at y.
   * @param {'left'|'right'} [align] right: x is the right edge
   */
  function draw(text, x, y, style, colour, align = 'left', written = null) {
    const t = style.upper ? text.toLocaleUpperCase('en-GB') : text;
    let cx = align === 'right' ? x - width(t, { ...style, upper: false }) : x;
    if (style.tracking && drawSpaced(t, cx, y, style, colour, written ?? (text !== t ? text : null))) return;
    // An invisible space ends every line, so copied, searched or read-aloud
    // text never runs the last word of one line into the next.
    const rs = runs(t, style);
    if (rs.length) rs[rs.length - 1].text += ' ';
    for (const r of rs) {
      doc.font(r.font).fontSize(style.size).fillColor(colour);
      doc.text(r.text, cx, y, { lineBreak: false, baseline: 'alphabetic', ...opts(style) });
      cx += doc.widthOfString(r.text, opts(style)) + (style.tracking || 0);
    }
  }

  // Spaced capitals, PDF rule 33 (Tim, 28 Oct): readers that don't use a
  // heading's written words guess the gaps between words from the spacing of
  // the letters, and the letter-spacing sits near where they guess a space
  // ("OBJ EC TIVE"). So the capitals are drawn with the font's own letter
  // shapes, one after another with the same spacing, and the words lie over
  // them as one run of invisible text without letter-spacing, stretched to the
  // same width: copied, searched and read-aloud text is always whole words.
  // `written` is the line as written (sentence case); without it the capitals.
  // Returns false (and draws nothing) when a font has no letter shapes to draw.
  function drawSpaced(t, x, y, style, colour, written) {
    const rs = runs(t, style);
    const laid = [];
    for (const r of rs) {
      doc.font(r.font).fontSize(style.size);
      const f = doc._font;
      if (typeof f?.layout !== 'function' || !f.font) return false;
      const run = f.layout(r.text, opts(style).features);
      if (run.glyphs.some((g) => !g.path)) return false;
      laid.push({ run, upem: f.font.unitsPerEm });
    }
    const k = style.size / 1000;
    let cx = x;
    laid.forEach(({ run, upem }) => {
      run.glyphs.forEach((g, i) => {
        const pos = run.positions[i];
        const svg = g.path.toSVG();
        if (svg) {
          const s = style.size / upem;
          doc.save();
          doc.transform(s, 0, 0, -s, cx + pos.xOffset * k, y - pos.yOffset * k);
          doc.path(svg).fill(colour);
          doc.restore();
        }
        cx += pos.xAdvance * k + style.tracking;
      });
    });
    const shown = width(t, { ...style, upper: false });
    // The written words; a letter no font has, such as "ﬁ", is written in
    // its plain form ("fi") where the fonts have that.
    const drawn = (g) => /\s/.test(g) || chains[style.font].some((n) => has(n, g));
    const plain = (g) => (drawn(g) ? g : (graphemes(g.normalize('NFKC')).every(drawn) ? g.normalize('NFKC') : g));
    const words = `${written != null ? graphemes(written).map(plain).join('') : t} `;
    const flat = { ...style, tracking: 0, upper: false };
    const natural = runs(words, flat).reduce((w, r) => {
      doc.font(r.font).fontSize(style.size);
      return w + doc.widthOfString(r.text, { features: style.features });
    }, 0);
    const scale = natural > 0 ? (shown / natural) * 100 : 100;
    let wx = x;
    doc.addContent('3 Tr'); // invisible
    for (const r of runs(words, flat)) {
      doc.font(r.font).fontSize(style.size).fillColor(colour);
      doc.text(r.text, wx, y, { lineBreak: false, baseline: 'alphabetic', horizontalScaling: scale, features: style.features });
      wx += doc.widthOfString(r.text, { horizontalScaling: scale, features: style.features });
    }
    doc.addContent('0 Tr');
    return true;
  }

  /**
   * The written words of each wrapped line of spaced capitals, so a heading
   * keeps its sentence case under its capitals. null for a line that doesn't
   * line up word for word (a very long word broken mid-word).
   */
  function writtenLines(source, lines) {
    const words = String(source).split(/[ \t\u00a0\n]+/).filter(Boolean);
    const upper = words.map((w) => w.toLocaleUpperCase('en-GB'));
    let wi = 0;
    let ci = 0; // how far into words[wi] the lines have reached (a word broken across lines)
    return lines.map((line) => {
      const parts = [];
      let ok = true;
      for (const piece of line.split(/[ \t\u00a0]+/).filter(Boolean)) {
        const up = upper[wi];
        if (up == null || !up.startsWith(piece, ci)) { ok = false; break; }
        // a piece of a word keeps its own letters when capitals don't change its length
        if (ci === 0 && piece === up) parts.push(words[wi]);
        else if (up.length === words[wi].length) parts.push(words[wi].slice(ci, ci + piece.length));
        else ok = false;
        ci += piece.length;
        if (ci >= up.length) { wi += 1; ci = 0; }
      }
      return ok ? parts.join(' ') : null;
    });
  }

  /** Distance from the top of a line box to its baseline. */
  const baseline = (style) => style.lh / 2 + style.size * 0.35;

  return { width, wrap, shrink, draw, baseline, writtenLines };
}
