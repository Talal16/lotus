// Uploaded photos: the real type from the bytes (never trust Content-Type), and a copy without metadata.
// Phone photos carry the GPS position of where they were taken; share links and the print shop must not get it.
export type Img = { mime: string; ext: string; width: number; height: number; data: Buffer };

/** EXIF orientation 1..8 from an APP1 segment, 0 when it has none. */
function orientation(seg: Buffer) {
  if (seg.length < 18 || seg.toString('latin1', 4, 10) !== 'Exif\0\0') return 0;
  const t = seg.subarray(10), le = t.toString('latin1', 0, 2) === 'II';
  const u16 = (o: number) => (o + 2 > t.length ? 0 : le ? t.readUInt16LE(o) : t.readUInt16BE(o)), u32 = (o: number) => (o + 4 > t.length ? 0 : le ? t.readUInt32LE(o) : t.readUInt32BE(o));
  const ifd = u32(4), n = Math.min(u16(ifd), 200);
  for (let i = 0; i < n; i++) if (u16(ifd + 2 + i * 12) === 0x0112) { const v = u16(ifd + 2 + i * 12 + 8); return v >= 1 && v <= 8 ? v : 0; }
  return 0;
}
const exifWith = (o: number) => Buffer.from([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0]);

function jpeg(b: Buffer): Img | null {
  const out: Buffer[] = [b.subarray(0, 2)];
  let i = 2, turn = 0, width = 0, height = 0, scans = 0;
  while (i + 1 < b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }                                   // padding
    if (m === 0xd9) break;                                               // end of the picture: what follows (motion photo, second image) is dropped
    if (i + 4 > b.length) break;
    const len = b.readUInt16BE(i + 2), end = i + 2 + len;
    if (len < 2 || end > b.length) { if (scans) break; return null; }
    const seg = b.subarray(i, end);
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) { if (len < 8) return null; height = seg.readUInt16BE(5); width = seg.readUInt16BE(7); }
    if (m === 0xe1) turn ||= orientation(seg);
    else if (m !== 0xed && m !== 0xfe) out.push(seg);                    // keep everything but APP1 (EXIF, XMP), APP13 (IPTC) and comments
    i = end;
    if (m === 0xda) {                                                    // compressed data up to the next real marker
      scans++;
      let j = i;
      for (;;) { j = b.indexOf(0xff, j); if (j < 0 || j + 1 >= b.length) { j = b.length; break; } const k = b[j + 1]; if (k === 0 || (k >= 0xd0 && k <= 0xd7)) j += 2; else if (k === 0xff) j++; else break; }
      out.push(b.subarray(i, j)); i = j;
    }
  }
  if (!scans || !width || !height) return null;
  if (turn > 1) out.splice(1, 0, exifWith(turn));                        // browsers turn the picture by this tag
  out.push(Buffer.from([0xff, 0xd9]));
  if (turn >= 5) [width, height] = [height, width];                      // sizes as the picture is seen
  return { mime: 'image/jpeg', ext: 'jpg', width, height, data: Buffer.concat(out) };
}

function png(b: Buffer): Img | null {
  const out: Buffer[] = [b.subarray(0, 8)], drop = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);
  let i = 8, data = false;
  while (i + 12 <= b.length) {
    const end = i + 12 + b.readUInt32BE(i), type = b.toString('latin1', i + 4, i + 8);
    if (end > b.length) break;
    if (i === 8 && type !== 'IHDR') return null;
    if (!drop.has(type)) out.push(b.subarray(i, end));
    if (type === 'IDAT') data = true;
    if (type === 'IEND') return data ? { mime: 'image/png', ext: 'png', width: b.readUInt32BE(16), height: b.readUInt32BE(20), data: Buffer.concat(out) } : null;
    i = end;
  }
  return null;
}

function webp(b: Buffer): Img | null {
  const out: Buffer[] = [b.subarray(0, 12)];
  let i = 12, width = 0, height = 0, data = false;
  while (i + 8 <= b.length) {
    const type = b.toString('latin1', i, i + 4), size = b.readUInt32LE(i + 4), end = i + 8 + size + (size & 1);
    if (i + 8 + size > b.length) return null;
    let c: Buffer = b.subarray(i, Math.min(end, b.length));
    if (type === 'VP8X' && size >= 10) { c = Buffer.from(c); c[8] &= ~0x0c; width = 1 + c.readUIntLE(12, 3); height = 1 + c.readUIntLE(15, 3); }
    else if (type === 'VP8L' && size >= 5) { data = true; const v = c.readUInt32LE(9); width ||= (v & 0x3fff) + 1; height ||= ((v >>> 14) & 0x3fff) + 1; }
    else if (type === 'VP8 ' && size >= 10) { data = true; width ||= c.readUInt16LE(14) & 0x3fff; height ||= c.readUInt16LE(16) & 0x3fff; }
    else if (type === 'ANMF') data = true;
    if (type !== 'EXIF' && type !== 'XMP ') out.push(c);
    i = end;
  }
  const all = Buffer.concat(out);
  all.writeUInt32LE(all.length - 8, 4);
  return data && width && height ? { mime: 'image/webp', ext: 'webp', width, height, data: all } : null;
}

/** null when the file is not a complete PNG, JPEG or WEBP. */
export function readImage(b: Buffer): Img | null {
  if (b.length < 30) return null;
  if (b.readUInt32BE(0) === 0x89504e47) return png(b);
  if (b[0] === 0xff && b[1] === 0xd8) return jpeg(b);
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return webp(b);
  return null;
}
