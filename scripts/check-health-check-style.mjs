// The Health Check's colour and type rule (M7b version 52.2, Tim, 27 Nov 2026; the restyle's Step 6, 30 Nov).
// Stops the build, and tests/performance/health-check-style.test.mjs fails, when the Strategic Alignment Health
// Check, outside (health-check.html, src/health-check/) or inside the portal (src/pages/healthCheckInside/), with
// their shared parts (src/pages/healthCheck/) and its PDF (src/lib/pdf/docs/healthCheck.js), breaks either half:
//
// 1. No coral but a mistake. Coral is the mistake colour alone (`--error`, `--error-text`), and only in a mistake
//    line's own rules (`MISTAKE_SELECTORS`: one short line of coral words under the box it belongs to). The older
//    coral names (`--coral`, `--coral-text`, `--coral-soft-text`, `--coral-hover`, `--accent` and the rest,
//    `CORAL_NAMES`) are never used here, though they draw in the text colour today (tokens.css): naming coral
//    would bring it back the day a token changes. Nor is any coral written out (`CORAL_VALUES`: #FF6F5C and its
//    light, dark, soft and hover values).
// 2. Nekst only for page titles. `--font-brand` (Nekst) or the word Nekst in a font only in a page title's own
//    rules (`TITLE_SELECTORS`); never in the pages' scripts or the PDF's data (the PDF's title is drawn in Nekst by
//    the shared PDF layout, src/lib/pdf, which this file doesn't own).
//
// Read: every CSS rule (comments dropped), and every string and name in the scripts (rolldown's parser, so
// comments never count: they may still say why coral went). health-check.html's own <style>.
//
// The same rule on screen: `paintProblems` takes what `collectPaint` reads from a page (every visible part's
// computed colours and font, its pseudo-elements included) and fails a coral colour outside a mistake line, or
// Nekst on anything but a page title. tests/healthcheck/screens.mjs runs it on every screen, outside and inside,
// at 360, 390 and 1280, light and dark.
//
// Exceptions, each with its reason:
// - the mistake line (`MISTAKE_SELECTORS`), the one place coral is for;
// - the PDF's lockup image on page 1 (the shared layout's supplied logo file, CLAUDE.md design rule 11: used as
//   supplied, never recoloured). It is a picture, not a colour this file writes, so nothing here reads it;
// - the keyboard focus ring is no exception: it is drawn in the text colour (`--text`), as everything else.
//
// Run: node scripts/check-health-check-style.mjs (the build runs it first).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseAst } from 'rolldown/parseAst';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The Health Check's own files: its folders (the guide's media left out) and the PDF's data. */
export const HC_DIRS = ['src/health-check', 'src/pages/healthCheck', 'src/pages/healthCheckInside'];
export const HC_FILES = ['src/lib/pdf/docs/healthCheck.js', 'health-check.html'];

/** Every older coral token: each draws in the text colour now (tokens.css), but none is used in the Health Check. */
export const CORAL_NAMES = [
  '--coral', '--coral-text', '--coral-soft', '--coral-soft-text', '--coral-soft-tint', '--coral-hover',
  '--coral-fill', '--coral-text-raised', '--on-coral', '--accent', '--orb1',
];
/** The mistake colour: allowed only in a mistake line's rules. */
export const MISTAKE_TOKENS = ['--error', '--error-text'];
/** Coral written out: the 25 Nov reference's coral and mistake colours, the older soft coral and hovers. */
export const CORAL_VALUES = ['#ff6f5c', '#c2412e', '#e0533f', '#ff8a7a', '#ffbd9e', '#a84e28', '#ffe7db', 'rgb(255, 111, 92)', 'rgb(255,111,92)', 'rgba(255, 189, 158', 'rgba(255,189,158'];
/** A mistake line, the one place coral is for (the shared ErrorMessage and the older field mistakes). */
export const MISTAKE_SELECTORS = ['.ds-error', '.err', '.ds-status--failed', '.auth-field-error', '.auth-input.error', '[aria-invalid="true"]', '[aria-invalid=true]'];
/** A page title, the one place Nekst is for. */
export const TITLE_SELECTORS = ['.hc-out-t1', '.ds-open-title', '.ds-page-title'];

const walkDir = (dir, out = []) => {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return out;
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (entry.name !== 'media') walkDir(rel, out); } else if (/\.(css|jsx?|html)$/.test(entry.name)) out.push(rel);
  }
  return out;
};

export function hcFiles() {
  return [...HC_DIRS.flatMap((d) => walkDir(d)), ...HC_FILES.filter((f) => fs.existsSync(path.join(ROOT, f)))].sort();
}

const lineAt = (src, at) => src.slice(0, at).split('\n').length;
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const tokenRe = (names) => new RegExp(`var\\(\\s*(${names.map(escape).join('|')})\\s*[,)]`, 'i');
const CORAL_TOKEN = tokenRe(CORAL_NAMES);
const MISTAKE_TOKEN = tokenRe(MISTAKE_TOKENS);
const CORAL_VALUE = new RegExp(CORAL_VALUES.map(escape).join('|'), 'i');
const NEKST = /--font-brand\b|--font-display-brand\b|\bnekst\b/i;

/** A selector list, each part a mistake line (or inside one). */
const allMatch = (selectors, list) => selectors.split(',').map((x) => x.trim()).filter(Boolean)
  .every((one) => list.some((m) => one.includes(m)));

/** The rules of a stylesheet, comments dropped: { selector, body, line } (inside @media too). */
export function cssRules(src) {
  const clean = src.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  const rules = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(clean))) {
    const selector = m[1].split(';').pop().trim(); // after an @import or a stray statement
    rules.push({ selector: selector.replace(/\s+/g, ' '), body: m[2], line: lineAt(clean, m.index + m[0].length - m[2].length - 1) });
  }
  return rules;
}

/** Problems in one stylesheet's text. */
export function cssProblems(src, file = 'style.css') {
  const out = [];
  for (const { selector, body, line } of cssRules(src)) {
    for (const decl of body.split(';')) {
      const [prop, ...rest] = decl.split(':');
      const value = rest.join(':').trim();
      if (!value) continue;
      const name = prop.trim();
      const where = `${file}:${line}: ${selector} { ${name}: ${value} }`;
      // A token's own definition (--x: ...) is a value too: a coral one here would be coral here.
      if (CORAL_TOKEN.test(value)) out.push(`${where}: coral (an older coral name; coral is for a mistake only)`);
      else if (CORAL_VALUE.test(value) && !allMatch(selector, MISTAKE_SELECTORS)) out.push(`${where}: coral outside a mistake line`);
      else if (MISTAKE_TOKEN.test(value) && !allMatch(selector, MISTAKE_SELECTORS)) out.push(`${where}: the mistake colour outside a mistake line`);
      if (/^font(-family)?$/i.test(name) && NEKST.test(value) && !allMatch(selector, TITLE_SELECTORS)) out.push(`${where}: Nekst outside a page title`);
    }
  }
  return out;
}

/** Problems in one script's text: its strings (inline styles, colours, fonts) and names (the PDF's theme). */
export function scriptProblems(src, file = 'script.jsx') {
  let ast;
  try {
    ast = parseAst(src, { lang: file.endsWith('.jsx') ? 'jsx' : 'js' });
  } catch {
    ast = parseAst(src, { lang: 'jsx' });
  }
  const out = [];
  const say = (node, text, why) => out.push(`${file}:${lineAt(src, node.start)}: “${String(text).replace(/\s+/g, ' ').trim().slice(0, 100)}”: ${why}`);
  const walk = (node, parent, key) => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'ImportDeclaration' || node.type === 'ExportAllDeclaration') return;
    let text = null;
    if (node.type === 'Literal' && typeof node.value === 'string' && key !== 'source') text = node.value;
    else if (node.type === 'TemplateElement') text = node.value.cooked ?? node.value.raw;
    if (text != null) {
      if (CORAL_TOKEN.test(text) || CORAL_VALUE.test(text)) say(node, text, 'coral (coral is for a mistake only, and only through ErrorMessage)');
      else if (MISTAKE_TOKEN.test(text)) say(node, text, 'the mistake colour outside ErrorMessage');
      if (/--font-brand\b|--font-display-brand\b/.test(text) || /^\s*['"]?nekst['"]?\s*(,|$)/i.test(text)) say(node, text, 'Nekst outside a page title');
    }
    // The PDF's colours and fonts by name (theme.colours.coral, fonts.brand): never coral, never Nekst but the title.
    if (node.type === 'Identifier' && /^(coral|coralSoft|accent)$/i.test(node.name) && parent?.type === 'MemberExpression' && key === 'property') say(node, node.name, 'coral (coral is for a mistake only)');
    for (const k of Object.keys(node)) {
      const v = node[k];
      if (Array.isArray(v)) v.forEach((c) => c && typeof c === 'object' && walk(c, node, k));
      else if (v && typeof v === 'object') walk(v, node, k);
    }
  };
  walk(ast, null, null);
  return out;
}

/** Problems in one file, by its kind. */
export function fileProblems(file, src) {
  if (file.endsWith('.css')) return cssProblems(src, file);
  if (file.endsWith('.html')) {
    const styles = [...src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
    const inline = [...src.matchAll(/style="([^"]*)"/gi)].map((m) => `.inline { ${m[1]} }`).join('\n');
    return cssProblems(`${styles}\n${inline}`, file);
  }
  return scriptProblems(src, file);
}

/** Every problem in the Health Check's files. */
export function healthCheckStyleProblems(files = hcFiles()) {
  return files.flatMap((f) => fileProblems(f.split(path.sep).join('/'), fs.readFileSync(path.join(ROOT, f), 'utf8')));
}

// ---------------------------------------------------------------- the same rule on screen

/** Is this computed colour coral? The known values, and anything of coral's hue and strength. */
export function isCoral(colour) {
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)/.exec(String(colour || ''));
  if (!m) return false;
  const alpha = m[4] == null ? 1 : (m[4].endsWith('%') ? parseFloat(m[4]) / 100 : Number(m[4]));
  if (alpha < 0.05) return false;
  const [r, g, b] = [m[1], m[2], m[3]].map((v) => Number(v) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return false;
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  // Coral and its soft and deep forms: red to orange, strong enough to read as a colour (the soft tint included).
  return (h <= 30 || h >= 345) && s >= 0.45 && l >= 0.25 && l <= 0.95;
}

/**
 * The problems in what collectPaint read: [{ what, colours: [[prop, value]], font, mistake, title }].
 * `mistake`: the part is (or is inside) a mistake line. `title`: the part is a page title (or inside one).
 */
export function paintProblems(items) {
  const out = [];
  for (const it of items) {
    if (!it.mistake) for (const [prop, value] of it.colours || []) if (isCoral(value)) out.push(`${it.what}: ${prop} ${value} is coral, outside a mistake line`);
    if (it.font && /^\s*["']?nekst/i.test(it.font) && it.text && !it.title) out.push(`${it.what}: Nekst outside a page title`);
  }
  return [...new Set(out)];
}

/**
 * Runs in the page (page.evaluate(collectPaint, { mistake, title })): every visible part's colours (text,
 * background, edges drawn, outline drawn, SVG fill and stroke, shadows, underline) and its own pseudo-elements',
 * its font where it holds words of its own, and whether it is a mistake line or a page title.
 */
export function collectPaint({ mistake, title }) {
  const items = [];
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return false;
    for (let p = el; p && p.nodeType === 1; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false;
    }
    return !el.closest('[hidden]');
  };
  const name = (el) => {
    const c = String(el.className?.baseVal ?? el.className ?? '').split(' ').filter(Boolean)[0] || el.tagName.toLowerCase();
    const words = (el.innerText || el.textContent || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 30);
    return words ? `${c} “${words}”` : c;
  };
  const read = (cs, svg) => {
    const c = [['color', cs.color]];
    const bg = cs.backgroundColor;
    c.push(['background', bg]);
    for (const side of ['Top', 'Right', 'Bottom', 'Left']) if (parseFloat(cs[`border${side}Width`]) > 0 && cs[`border${side}Style`] !== 'none') c.push([`border-${side.toLowerCase()}`, cs[`border${side}Color`]]);
    if (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) c.push(['outline', cs.outlineColor]);
    if (svg) { if (cs.fill && cs.fill !== 'none') c.push(['fill', cs.fill]); if (cs.stroke && cs.stroke !== 'none') c.push(['stroke', cs.stroke]); }
    if (cs.boxShadow && cs.boxShadow !== 'none') for (const m of cs.boxShadow.matchAll(/rgba?\([^)]*\)/g)) c.push(['box-shadow', m[0]]);
    if (cs.textDecorationLine && cs.textDecorationLine !== 'none') c.push(['underline', cs.textDecorationColor]);
    return c;
  };
  for (const el of document.querySelectorAll('.ui-root *, .ui-root')) {
    if (!shown(el)) continue;
    const cs = getComputedStyle(el);
    const svg = el instanceof SVGElement;
    const colours = read(cs, svg);
    // Text colour counts only where there are words or a mark drawn in it (currentColor): it is always set.
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    const kept = colours.filter(([p]) => p !== 'color' || own || svg || cs.webkitMaskImage !== 'none' || cs.maskImage !== 'none');
    for (const pseudo of ['::before', '::after']) {
      const ps = getComputedStyle(el, pseudo);
      if (ps.content === 'none' || ps.content === 'normal' || ps.display === 'none') continue;
      for (const [p, v] of read(ps, false)) if (p !== 'color' || (ps.content && ps.content !== '""')) kept.push([`${pseudo} ${p}`, v]);
    }
    items.push({
      what: name(el), colours: kept, font: own ? cs.fontFamily.split(',')[0] : null, text: own,
      mistake: Boolean(el.closest(mistake)), title: Boolean(el.closest(title)),
    });
  }
  return items;
}

/** What screens.mjs passes to collectPaint: the same lists as the source check. */
export const PAINT_SCOPES = { mistake: MISTAKE_SELECTORS.join(', '), title: [...TITLE_SELECTORS, 'h1'].join(', ') };

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const problems = healthCheckStyleProblems();
  if (problems.length) {
    console.error(`The Health Check's colour and type rule (M7b version 52.2): ${problems.length} place${problems.length === 1 ? '' : 's'} to fix.\n${problems.join('\n')}`);
    process.exit(1);
  }
  console.log('Health Check: no coral but a mistake line, and Nekst only for page titles.');
}
