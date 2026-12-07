// Every icon file under public/ is free of coral (favicon fix, 7 Dec 2026). The old coral
// favicon.ico and apple-touch-icon.png were still served after go-live and Chrome sometimes
// showed the coral one in the tab; every icon is now the black crosshair
// (scripts/make-client-icons.mjs, scripts/make-coach-icons.mjs).
//
// Icon files: public/favicon*, public/apple-touch-icon*, public/icons.svg, everything in
// public/icons/ and public/coach-app/, and every icon a manifest names. The brand artwork
// (public/brand/, clarity-logo.png, assets/) is used as supplied (design rule 11) and isn't an icon.
//
//   node --test tests/design/icons.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

const PUBLIC = 'public';

/** Coral: the brand's #FF6F5C and its hover and soft shades (a red well above green and blue). */
export function isCoral(r, g, b, a = 255) {
  return a > 40 && r > 180 && g > 60 && g < 170 && b < 140 && r - g > 60;
}

/** Decodes an 8-bit PNG (grey, RGB, palette, grey and alpha, RGBA) into RGBA pixels. */
export function decodePng(buf) {
  assert.equal(buf.readUInt32BE(0), 0x89504e47, 'a PNG');
  let at = 8, width, height, depth, type, palette, trns;
  const idat = [];
  while (at < buf.length) {
    const len = buf.readUInt32BE(at);
    const kind = buf.toString('latin1', at + 4, at + 8);
    const data = buf.subarray(at + 8, at + 8 + len);
    if (kind === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); depth = data[8]; type = data[9]; assert.equal(data[12], 0, 'not interlaced'); }
    else if (kind === 'PLTE') palette = data;
    else if (kind === 'tRNS') trns = data;
    else if (kind === 'IDAT') idat.push(data);
    else if (kind === 'IEND') break;
    at += 12 + len;
  }
  assert.equal(depth, 8, 'an 8-bit PNG');
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = new Uint8Array(width * height * 4);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = Uint8Array.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? line[i - channels] : 0;
      const up = prev[i];
      const ul = i >= channels ? prev[i - channels] : 0;
      let add = 0;
      if (filter === 1) add = left;
      else if (filter === 2) add = up;
      else if (filter === 3) add = (left + up) >> 1;
      else if (filter === 4) { const p = left + up - ul; const pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - ul); add = pa <= pb && pa <= pc ? left : pb <= pc ? up : ul; }
      line[i] = (line[i] + add) & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4, s = x * channels;
      if (type === 6) out.set(line.subarray(s, s + 4), o);
      else if (type === 2) { out.set(line.subarray(s, s + 3), o); out[o + 3] = 255; }
      else if (type === 0) { out[o] = out[o + 1] = out[o + 2] = line[s]; out[o + 3] = 255; }
      else if (type === 4) { out[o] = out[o + 1] = out[o + 2] = line[s]; out[o + 3] = line[s + 1]; }
      else { const p = line[s]; out[o] = palette[p * 3]; out[o + 1] = palette[p * 3 + 1]; out[o + 2] = palette[p * 3 + 2]; out[o + 3] = trns && p < trns.length ? trns[p] : 255; }
    }
    prev = line;
  }
  return { width, height, pixels: out };
}

/** Each image inside an .ico: its PNG, or a 32-bit BMP's pixels. */
function icoImages(buf) {
  const count = buf.readUInt16LE(4);
  const images = [];
  for (let i = 0; i < count; i++) {
    const size = buf.readUInt32LE(6 + 16 * i + 8), offset = buf.readUInt32LE(6 + 16 * i + 12);
    const data = buf.subarray(offset, offset + size);
    if (data.readUInt32BE(0) === 0x89504e47) { images.push(decodePng(data)); continue; }
    const w = data.readInt32LE(4), h = data.readInt32LE(8) / 2, bpp = data.readUInt16LE(14), start = data.readUInt32LE(0);
    assert.equal(bpp, 32, 'a 32-bit icon image');
    const pixels = new Uint8Array(w * h * 4);
    for (let p = 0; p < w * h; p++) { const s = start + p * 4; pixels.set([data[s + 2], data[s + 1], data[s], data[s + 3]], p * 4); }
    images.push({ width: w, height: h, pixels });
  }
  return images;
}

function coralPixels({ pixels }) {
  let n = 0;
  for (let i = 0; i < pixels.length; i += 4) if (isCoral(pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3])) n++;
  return n;
}

function coralInSvg(text) {
  const found = [];
  for (const m of text.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
    const h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    if (isCoral(r, g, b)) found.push(m[0]);
  }
  for (const m of text.matchAll(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/gi)) if (isCoral(+m[1], +m[2], +m[3])) found.push(m[0]);
  if (/\bcoral\b/i.test(text)) found.push('coral');
  return found;
}

/** Every icon file under public/. */
export function iconFiles() {
  const files = new Set();
  for (const f of readdirSync(PUBLIC)) if (/^(favicon|apple-touch-icon)/.test(f) || f === 'icons.svg') files.add(join(PUBLIC, f));
  for (const dir of ['icons', 'coach-app']) for (const f of readdirSync(join(PUBLIC, dir))) if (/\.(png|ico|svg)$/i.test(f)) files.add(join(PUBLIC, dir, f));
  for (const m of ['manifest.webmanifest', 'coach-app/manifest.webmanifest']) {
    for (const icon of JSON.parse(readFileSync(join(PUBLIC, m), 'utf8')).icons ?? []) files.add(join(PUBLIC, icon.src.replace(/^\//, '').split('?')[0]));
  }
  return [...files].sort();
}

test('the coral test knows coral from black, white, grey and the tile colour', () => {
  assert.ok(isCoral(0xff, 0x6f, 0x5c));
  assert.ok(isCoral(0xf0, 0x60, 0x50));
  for (const c of [[0, 0, 0], [255, 255, 255], [0xf9, 0xf8, 0xf5], [128, 128, 128], [0x5f, 0xef, 0xbb]]) assert.ok(!isCoral(...c), c.join());
  assert.ok(!isCoral(0xff, 0x6f, 0x5c, 0), 'a transparent pixel is no colour');
  assert.deepEqual(coralInSvg('<path stroke="#FF6F5C"/><g fill="#000"/>'), ['#FF6F5C']);
});

test('every icon file under public/ has no coral pixels', () => {
  const files = iconFiles();
  assert.ok(files.length >= 15, `found ${files.length} icon files`);
  const problems = [];
  for (const f of files) {
    assert.ok(existsSync(f), `${f} exists`);
    const buf = readFileSync(f);
    if (f.endsWith('.svg')) { const found = coralInSvg(buf.toString('utf8')); if (found.length) problems.push(`${f}: ${found.join(', ')}`); continue; }
    const images = f.endsWith('.ico') ? icoImages(buf) : [decodePng(buf)];
    images.forEach((img) => { const n = coralPixels(img); if (n) problems.push(`${f} (${img.width}x${img.height}): ${n} coral pixels`); });
  }
  assert.deepEqual(problems, []);
});

test('the tab icons are transparent and the touch icons sit on #f9f8f5', () => {
  for (const img of icoImages(readFileSync('public/favicon.ico'))) assert.equal(img.pixels[3], 0, `favicon.ico ${img.width}: a transparent corner`);
  assert.deepEqual(icoImages(readFileSync('public/favicon.ico')).map((i) => i.width), [16, 32, 48]);
  for (const f of ['public/apple-touch-icon.png', 'public/icons/apple-touch-icon.png']) {
    const img = decodePng(readFileSync(f));
    assert.equal(img.width, 180);
    assert.deepEqual([...img.pixels.subarray(0, 4)], [0xf9, 0xf8, 0xf5, 255], `${f}: the #f9f8f5 tile`);
  }
});

/** The box round a tile's mark: every pixel far from the tile's corner colour. */
function markBox({ width, height, pixels }) {
  const bg = pixels.subarray(0, 3);
  let x0 = width, y0 = height, x1 = -1, y1 = -1, n = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const o = (y * width + x) * 4;
    if (Math.abs(pixels[o] - bg[0]) + Math.abs(pixels[o + 1] - bg[1]) + Math.abs(pixels[o + 2] - bg[2]) > 300) { n++; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  }
  return { x0, y0, x1, y1, n };
}

// NEXT.md 7 Dec, 20:35, item 3: the coach's Home Screen icon has no word; it is the client's tile with the colours
// flipped, the white crosshair on black, the same size and in the same place (scripts/make-coach-icons.mjs).
test('the coach Home Screen icons are the client’s flipped: white crosshair on black, same size and place, no word', () => {
  for (const [client, coach] of [['public/icons/apple-touch-icon.png', 'public/coach-app/apple-touch-icon.png'], ['public/icons/icon-192.png', 'public/coach-app/icon-192.png'], ['public/icons/icon-512.png', 'public/coach-app/icon-512.png'], ['public/icons/icon-maskable-512.png', 'public/coach-app/icon-maskable-512.png']]) {
    const a = decodePng(readFileSync(client));
    const b = decodePng(readFileSync(coach));
    assert.equal(b.width, a.width, coach);
    assert.deepEqual([...b.pixels.subarray(0, 4)], [0, 0, 0, 255], `${coach}: a black tile`);
    const ba = markBox(a);
    const bb = markBox(b);
    for (const k of ['x0', 'y0', 'x1', 'y1']) assert.ok(Math.abs(ba[k] - bb[k]) <= 1, `${coach}: the crosshair's ${k} ${bb[k]} against the client's ${ba[k]}`);
    // No word: the mark's ink is the crosshair's alone, within 3% of the client's.
    assert.ok(Math.abs(ba.n - bb.n) <= ba.n * 0.03, `${coach}: ${bb.n} marked pixels against the client's ${ba.n}`);
  }
});
