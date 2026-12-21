// Text → SVG outline paths at seed time (HarfBuzz shaping, so Arabic joins correctly).
// Seeded designs then need no web font: they render the same in <img>, canvas,
// the 3D texture and the print file.
import * as hb from 'harfbuzzjs';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { join } from 'node:path';
import { ROOT } from '../db.ts';

const FONT_FILES: Record<string, string> = {
  lalezar: 'lalezar/files/lalezar-arabic-400-normal.woff',
  'lalezar-latin': 'lalezar/files/lalezar-latin-400-normal.woff',
  kufi: 'reem-kufi/files/reem-kufi-arabic-700-normal.woff',
  'kufi-latin': 'reem-kufi/files/reem-kufi-latin-700-normal.woff',
  amiri: 'amiri/files/amiri-arabic-700-normal.woff',
  'amiri-latin': 'amiri/files/amiri-latin-700-normal.woff',
  alex: 'alexandria/files/alexandria-arabic-800-normal.woff',
  'alex-latin': 'alexandria/files/alexandria-latin-800-normal.woff',
  cairo: 'cairo/files/cairo-arabic-900-normal.woff',
  'cairo-latin': 'cairo/files/cairo-latin-900-normal.woff',
};
export type FontKey = 'lalezar' | 'kufi' | 'amiri' | 'alex' | 'cairo';

/** WOFF 1.0 → plain sfnt (TrueType/OpenType) bytes. */
function woffToSfnt(w: Buffer): Buffer {
  if (w.readUInt32BE(0) !== 0x774f4646) return w; // not WOFF: already sfnt
  const flavor = w.readUInt32BE(4), n = w.readUInt16BE(12);
  const tables: { tag: number; data: Buffer; checksum: number }[] = [];
  for (let i = 0; i < n; i++) {
    const o = 44 + i * 20;
    const tag = w.readUInt32BE(o), off = w.readUInt32BE(o + 4), comp = w.readUInt32BE(o + 8), orig = w.readUInt32BE(o + 12), checksum = w.readUInt32BE(o + 16);
    const raw = w.subarray(off, off + comp);
    tables.push({ tag, data: comp < orig ? inflateSync(raw) : Buffer.from(raw), checksum });
  }
  let es = 0; while ((1 << (es + 1)) <= n) es++;
  const sr = (1 << es) * 16;
  const head = Buffer.alloc(12 + 16 * n);
  head.writeUInt32BE(flavor, 0); head.writeUInt16BE(n, 4); head.writeUInt16BE(sr, 6); head.writeUInt16BE(es, 8); head.writeUInt16BE(n * 16 - sr, 10);
  const parts: Buffer[] = [head]; let off = head.length;
  tables.forEach((t, i) => {
    const o = 12 + i * 16;
    head.writeUInt32BE(t.tag, o); head.writeUInt32BE(t.checksum, o + 4); head.writeUInt32BE(off, o + 8); head.writeUInt32BE(t.data.length, o + 12);
    const pad = (4 - (t.data.length % 4)) % 4;
    parts.push(t.data, Buffer.alloc(pad)); off += t.data.length + pad;
  });
  return Buffer.concat(parts);
}

const fonts = new Map<string, { font: any; upem: number }>();
function font(key: string) {
  let f = fonts.get(key);
  if (!f) {
    const bytes = woffToSfnt(readFileSync(join(ROOT, 'node_modules', '@fontsource', FONT_FILES[key])));
    const face = new hb.Face(new hb.Blob(new Uint8Array(bytes)));
    f = { font: new hb.Font(face), upem: face.upem };
    fonts.set(key, f);
  }
  return f;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

const AR = /[\u0600-\u065f\u066a-\u06ef\u06fa-\u06ff\ufb50-\ufdff\ufe70-\ufeff]/;   // Arabic letters
const AR_DIGIT = /[\u0660-\u0669\u06f0-\u06f9]/;
const STRONG_L = /[A-Za-z0-9\u0660-\u0669\u06f0-\u06f9]/;

/** Split into direction runs (a small bidi: Arabic letters RTL; Latin and all digits LTR). */
function runs(text: string) {
  const chars = [...text];
  const type = chars.map((c) => (AR.test(c) ? 'R' : STRONG_L.test(c) ? 'L' : 'N'));
  const base = (type.find((t) => t !== 'N') || 'L') as 'R' | 'L';
  for (let i = 0; i < type.length; i++) if (type[i] === 'N') {
    let a = i - 1; while (a >= 0 && type[a] === 'N') a--;
    let b = i + 1; while (b < type.length && type[b] === 'N') b++;
    const L = a >= 0 ? type[a] : base, R = b < type.length ? type[b] : base;
    type[i] = L === R ? L : base;
  }
  const out: { t: string; dir: 'R' | 'L' }[] = [];
  chars.forEach((c, i) => { const last = out[out.length - 1]; if (last && last.dir === type[i]) last.t += c; else out.push({ t: c, dir: type[i] as 'R' | 'L' }); });
  return { base, runs: base === 'R' ? out.reverse() : out };
}

function shapeRun(fontKey: FontKey, text: string, dir: 'R' | 'L', size: number, tracking: number) {
  const arabicFont = AR.test(text) || AR_DIGIT.test(text);
  const { font: f, upem } = font(arabicFont ? fontKey : fontKey + '-latin');
  const buf: any = new hb.Buffer();
  buf.addText(text); buf.guessSegmentProperties(); buf.setDirection(dir === 'R' ? hb.Direction.RTL : hb.Direction.LTR);
  hb.shape(f, buf);
  const infos = buf.getGlyphInfos(), pos = buf.getGlyphPositions();
  const glyphs = infos.map((g: any, i: number) => ({ id: g.codepoint as number, xAdvance: pos[i].xAdvance as number, xOffset: pos[i].xOffset as number, yOffset: pos[i].yOffset as number }));
  buf.destroy?.();   // the glyph arrays are views into wasm memory: copy before freeing
  return { f, s: size / upem, track: AR.test(text) ? 0 : tracking, glyphs };
}

/**
 * Outline of one line of text. Baseline at y = 0, starting at x = 0, `size` = font size in output units.
 * Arabic runs use the Arabic subset of the family, Latin runs the Latin subset; digits read left to right.
 */
export function textPath(fontKey: FontKey, text: string, size: number, tracking = 0) {
  let x = 0, d = '', minY = Infinity, maxY = -Infinity, lastTrack = 0;
  for (const run of runs(text).runs) {
    const { f, s, track, glyphs } = shapeRun(fontKey, run.t, run.dir, size, tracking);
    for (const g of glyphs) {
      const ox = x + g.xOffset * s, oy = -g.yOffset * s;
      for (const c of f.glyphToJson(g.id) as { type: string; values: number[] }[]) {
        d += c.type;
        for (let k = 0; k < c.values.length; k += 2) {
          const X = ox + c.values[k] * s, Y = oy - c.values[k + 1] * s;
          minY = Math.min(minY, Y); maxY = Math.max(maxY, Y);
          d += (k ? ' ' : '') + r1(X) + ' ' + r1(Y);
        }
      }
      x += g.xAdvance * s + track; lastTrack = track;
    }
  }
  if (!d) minY = maxY = 0;
  return { d, width: x - lastTrack, top: minY, bottom: maxY };
}

/** Text centred on (cx, baseline y), fitted into maxW by shrinking. Returns an SVG <path>. */
export function textEl(fontKey: FontKey, text: string, opt: { cx: number; y: number; size: number; maxW?: number; fill?: string; stroke?: string; sw?: number; tracking?: number; extra?: string }) {
  let size = opt.size, t = textPath(fontKey, text, size, opt.tracking);
  if (opt.maxW && t.width > opt.maxW) { size = (size * opt.maxW) / t.width; t = textPath(fontKey, text, size, opt.tracking && (opt.tracking * size) / opt.size); }
  const dx = r1(opt.cx - t.width / 2), dy = r1(opt.y);
  const paint = `fill="${opt.fill ?? 'none'}"` + (opt.stroke ? ` stroke="${opt.stroke}" stroke-width="${opt.sw ?? 2}" stroke-linejoin="round"` : '');
  return { svg: `<path transform="translate(${dx} ${dy})" ${paint}${opt.extra || ''} d="${t.d}"/>`, width: t.width, size, top: t.top + opt.y, bottom: t.bottom + opt.y };
}
