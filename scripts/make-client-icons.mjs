// Makes the client portal's icons (favicon fix, 7 Dec 2026): the bare crosshair of
// public/favicon.svg and favicon-tab-32.png (polish 1, rule 26), in black, replacing the
// old coral icons.
//
//   node scripts/make-client-icons.mjs
//
// Writes, in public/:
//   favicon.ico (16, 32 and 48) and favicon-16/32/48.png: black on a transparent background;
//   apple-touch-icon.png (180) and icons/apple-touch-icon.png, icons/icon-192.png,
//   icons/icon-512.png, icons/icon-maskable-512.png (the manifest's): black on #f9f8f5,
//   the crosshair smaller in the maskable one, inside the safe area a phone may crop to.
// The design test's icon check (tests/design/icons.test.mjs) fails any coral pixel.
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';

const SVG = readFileSync('public/favicon.svg', 'utf8');
const VIEWBOX = SVG.match(/viewBox="([^"]+)"/)[1];
const MARK = SVG.match(/<g [^>]*>[\s\S]*<\/g>/)[0].replace(/<g /, '<g stroke="#000000" ');
const TILE = '#f9f8f5';
const SHARE = 0.69; // the crosshair's share of a tile, as Clarity Coach's
const MASKABLE_SHARE = 0.52; // inside the 80% safe area

function svg(size, share, fill) {
  const mark = size * share;
  const at = (size - mark) / 2;
  const back = fill ? `<rect width="${size}" height="${size}" fill="${fill}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">${back}<svg x="${at}" y="${at}" width="${mark}" height="${mark}" viewBox="${VIEWBOX}">${MARK}</svg></svg>`;
}

const browser = await chromium.launch({ args: ['--mute-audio'] });
async function png(size, share, fill) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<body style="margin:0;background:transparent">${svg(size, share, fill)}</body>`);
  const shot = await page.locator('body > svg').screenshot({ omitBackground: !fill });
  await page.close();
  return shot;
}

// The tab sizes fill the square, as favicon.svg does.
const sizes = [16, 32, 48];
const small = [];
for (const s of sizes) {
  const img = await png(s, 1, null);
  small.push(img);
  writeFileSync(`public/favicon-${s}.png`, img);
}
writeFileSync('public/apple-touch-icon.png', await png(180, SHARE, TILE));
writeFileSync('public/icons/apple-touch-icon.png', await png(180, SHARE, TILE));
writeFileSync('public/icons/icon-192.png', await png(192, SHARE, TILE));
writeFileSync('public/icons/icon-512.png', await png(512, SHARE, TILE));
writeFileSync('public/icons/icon-maskable-512.png', await png(512, MASKABLE_SHARE, TILE));
await browser.close();

// favicon.ico: a small header, then the three PNGs as they are.
const header = Buffer.alloc(6 + 16 * small.length);
header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(small.length, 4);
let offset = header.length;
small.forEach((img, i) => {
  const at = 6 + 16 * i;
  header.writeUInt8(sizes[i], at); header.writeUInt8(sizes[i], at + 1); header.writeUInt8(0, at + 2); header.writeUInt8(0, at + 3);
  header.writeUInt16LE(1, at + 4); header.writeUInt16LE(32, at + 6);
  header.writeUInt32LE(img.length, at + 8); header.writeUInt32LE(offset, at + 12);
  offset += img.length;
});
writeFileSync('public/favicon.ico', Buffer.concat([header, ...small]));
console.log('Made the client portal\'s icons in public/.');
