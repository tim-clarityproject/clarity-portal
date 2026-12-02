// A ZIP file made on the device, with no library: each file stored as it is (no compression, the ZIP's "stored"
// method), its CRC-32 and UTF-8 names. Every system opens it (Finder, Windows' Explorer, Files on a phone). Used by
// "Download my data" (the Friday pack 2, part 3), where the PDFs inside are already compressed.

const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** The CRC-32 of some bytes, as ZIP keeps it. */
export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const enc = new TextEncoder();
const bytesOf = (body) => (body instanceof Uint8Array ? body : enc.encode(String(body ?? '')));

// DOS time and date for every entry: the moment the ZIP was made.
function dosTime(d) {
  const time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() >> 1) & 31);
  const date = (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
  return { time, date };
}

/** A name safe inside a ZIP: forward slashes, no "..", no leading slash, no characters systems refuse. */
export function safeName(name) {
  const plain = (p) => Array.from(p, (ch) => (ch.charCodeAt(0) < 32 || /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(ch) || '<>:"\\|?*'.includes(ch) ? ' ' : ch)).join('');
  const parts = String(name || 'file').split('/').map((p) => plain(p).replace(/\s+/g, ' ').trim())
    .filter((p) => p && p !== '.' && p !== '..');
  return parts.join('/') || 'file';
}

/**
 * @param {{ name: string, body: Uint8Array|string }[]} files
 * @param {Date} [when]
 * @returns {Uint8Array} the ZIP's bytes
 */
export function makeZip(files, when = new Date()) {
  const { time, date } = dosTime(when);
  const seen = new Set();
  const entries = [];
  const chunks = [];
  let offset = 0;
  for (const f of files) {
    let name = safeName(f.name);
    // Two files with one name: the second gets " (2)" before its ending.
    for (let n = 2; seen.has(name); n += 1) name = safeName(f.name).replace(/(\.[^./]+)?$/, (m) => ` (${n})${m}`);
    seen.add(name);
    const nameBytes = enc.encode(name);
    const data = bytesOf(f.body);
    const crc = crc32(data);
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    head.setUint16(4, 20, true);
    head.setUint16(6, 0x0800, true); // UTF-8 names
    head.setUint16(8, 0, true); // stored
    head.setUint16(10, time, true);
    head.setUint16(12, date, true);
    head.setUint32(14, crc, true);
    head.setUint32(18, data.length, true);
    head.setUint32(22, data.length, true);
    head.setUint16(26, nameBytes.length, true);
    head.setUint16(28, 0, true);
    chunks.push(new Uint8Array(head.buffer), nameBytes, data);
    entries.push({ nameBytes, crc, size: data.length, offset });
    offset += 30 + nameBytes.length + data.length;
  }
  const dirStart = offset;
  for (const e of entries) {
    const d = new DataView(new ArrayBuffer(46));
    d.setUint32(0, 0x02014b50, true);
    d.setUint16(4, 20, true);
    d.setUint16(6, 20, true);
    d.setUint16(8, 0x0800, true);
    d.setUint16(10, 0, true);
    d.setUint16(12, time, true);
    d.setUint16(14, date, true);
    d.setUint32(16, e.crc, true);
    d.setUint32(20, e.size, true);
    d.setUint32(24, e.size, true);
    d.setUint16(28, e.nameBytes.length, true);
    d.setUint32(42, e.offset, true);
    chunks.push(new Uint8Array(d.buffer), e.nameBytes);
    offset += 46 + e.nameBytes.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, offset - dirStart, true);
  end.setUint32(16, dirStart, true);
  chunks.push(new Uint8Array(end.buffer));
  const out = new Uint8Array(offset + 22);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}
