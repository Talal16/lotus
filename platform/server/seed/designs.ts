// Generates the starter design library: categories (two levels) and a few hundred
// original designs. Text is outlined at build time (textpath.ts), so every design is
// a self-contained SVG that prints the same everywhere.
import { textEl, type FontKey } from './textpath.ts';
import { ICONS, starPath, type Pal } from './icons.ts';

type P = Pal & { on: 'any' | 'light' | 'dark'; id: string };
const pal = (id: string, a: string, b: string, c: string, on: P['on']): P => ({ id, a, b, c, on });
export const PALS = {
  gold: pal('gold', '#c79e42', '#141210', '#ecd389', 'any'),
  ink: pal('ink', '#141210', '#c79e42', '#8a7a62', 'light'),
  cream: pal('cream', '#f3ece1', '#c79e42', '#b5a891', 'dark'),
  red: pal('red', '#d64933', '#141210', '#f2b33d', 'light'),
  navy: pal('navy', '#1c2a48', '#e0602d', '#7fa8d6', 'light'),
  teal: pal('teal', '#1f8a8a', '#f2b33d', '#0f3d3d', 'light'),
  neon: pal('neon', '#c6ff00', '#9b7bff', '#ffffff', 'dark'),
  pink: pal('pink', '#ff7aa2', '#6b2430', '#ffd3df', 'any'),
  sunset: pal('sunset', '#f2b33d', '#e0602d', '#9b2c5c', 'any'),
  white: pal('white', '#ffffff', '#e0602d', '#a9c8e8', 'dark'),
  green: pal('green', '#2e7d4f', '#f2b33d', '#123a24', 'light'),
  sky: pal('sky', '#6ec6ee', '#ffffff', '#f2b33d', 'dark'),
};
type PalId = keyof typeof PALS;

// ---- deterministic randomness
function rng(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
}

const W = 400;
type Out = { body: string; h: number; inks: string[] };
const wrap = (o: Out) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${Math.round(o.h)}">${o.body}</svg>`;

type Line = { t: string; f: FontKey; s: number; color?: 'a' | 'b' | 'c'; tracking?: number; outline?: boolean; shadow?: boolean };

/** Stacked, centred lines of text starting at y0. Returns the svg and the y after the last line. */
function stack(lines: Line[], p: P, y0: number, gap = 14, maxW = 380) {
  let y = y0, body = '';
  for (const l of lines) {
    const col = p[l.color || 'a'];
    const probe = textEl(l.f, l.t, { cx: W / 2, y: 0, size: l.s, maxW, tracking: l.tracking });
    const base = y - probe.top;
    if (l.shadow) body += textEl(l.f, l.t, { cx: W / 2 + 5, y: base + 5, size: l.s, maxW, tracking: l.tracking, fill: p.b }).svg;
    body += textEl(l.f, l.t, { cx: W / 2, y: base, size: l.s, maxW, tracking: l.tracking, fill: l.outline ? 'none' : col, stroke: l.outline ? col : undefined, sw: 3 }).svg;
    y = base + probe.bottom + gap;
  }
  return { body, y: y - gap };
}
const icon = (name: string, p: Pal, x: number, y: number, size: number) => `<g transform="translate(${x} ${y}) scale(${size / 100})">${ICONS[name](p)}</g>`;
const inks = (p: P, ...k: ('a' | 'b' | 'c')[]) => k.map((x) => p[x]);

// ---------- templates
const T = {
  /** big icon + text below */
  iconText(name: string, lines: Line[], p: P): Out {
    const i = icon(name, p, 110, 0, 180);
    const s = stack(lines, p, 200);
    return { body: i + s.body, h: s.y + 4, inks: inks(p, 'a', 'b', 'c') };
  },
  /** text with a small icon on each side of a rule */
  typo(lines: Line[], p: P, deco: 'bars' | 'stars' | 'none' = 'bars'): Out {
    let body = '', y = 0;
    if (deco === 'stars') { body += `<path fill="${p.b}" d="${starPath(170, 14, 12)}${starPath(200, 10, 14)}${starPath(230, 14, 12)}"/>`; y = 40; }
    const s = stack(lines, p, y);
    body += s.body; y = s.y;
    if (deco === 'bars') { body += `<rect x="60" y="${y + 16}" width="280" height="6" rx="3" fill="${p.b}"/><rect x="140" y="${y + 30}" width="120" height="4" rx="2" fill="${p.c}"/>`; y += 36; }
    if (deco === 'stars') { body += `<path fill="${p.b}" d="${starPath(200, y + 26, 10)}"/><rect x="80" y="${y + 24}" width="90" height="3" fill="${p.b}"/><rect x="230" y="${y + 24}" width="90" height="3" fill="${p.b}"/>`; y += 40; }
    return { body, h: y + 2, inks: inks(p, 'a', 'b') };
  },
  /** round badge: rings, main text, small top/bottom text */
  badge(top: string, main: string, bottom: string, p: P, mainFont: FontKey = 'kufi', iconName?: string): Out {
    let body = `<circle cx="200" cy="200" r="194" fill="none" stroke="${p.a}" stroke-width="8"/><circle cx="200" cy="200" r="176" fill="none" stroke="${p.a}" stroke-width="2"/>`;
    body += `<path fill="${p.b}" d="${starPath(52, 200, 13)}${starPath(348, 200, 13)}"/>`;
    if (iconName) body += icon(iconName, p, 160, 40, 80);
    const tt = textEl('alex', top, { cx: 200, y: iconName ? 0 : 108, size: 26, maxW: 220, fill: p.a, tracking: 6 });
    if (!iconName) body += tt.svg;
    const m = textEl(mainFont, main, { cx: 200, y: 0, size: 96, maxW: 250 });
    const mid = iconName ? 220 : 205;
    body += textEl(mainFont, main, { cx: 200, y: mid - (m.top + m.bottom) / 2, size: 96, maxW: 250, fill: p.a }).svg;
    body += `<rect x="110" y="262" width="180" height="4" fill="${p.b}"/>`;
    body += textEl('alex', bottom, { cx: 200, y: 312, size: 24, maxW: 200, fill: p.a, tracking: 5 }).svg;
    return { body, h: 400, inks: inks(p, 'a', 'b') };
  },
  /** retro sunset disc cut by stripes, text under it */
  sunset(lines: Line[], p: P, id: string): Out {
    const stripes = Array.from({ length: 6 }, (_, i) => `<rect x="0" y="${120 + i * 16}" width="400" height="${3 + i * 1.6}" fill="#000"/>`).join('');
    let body = `<defs><linearGradient id="g${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.a}"/><stop offset=".55" stop-color="${p.b}"/><stop offset="1" stop-color="${p.c}"/></linearGradient><mask id="m${id}"><rect width="400" height="400" fill="#fff"/>${stripes}</mask></defs>`;
    body += `<circle cx="200" cy="120" r="110" fill="url(#g${id})" mask="url(#m${id})"/><rect x="40" y="226" width="320" height="5" fill="${p.c}"/>`;
    const s = stack(lines.map((l) => ({ ...l, shadow: true })), p, 250);
    return { body: body + s.body, h: s.y + 8, inks: inks(p, 'a', 'b', 'c') };
  },
  /** landscape in a circle (mountains / waves / dunes / palms) */
  scene(kind: 'mountains' | 'waves' | 'dunes' | 'palms', lines: Line[], p: P, id: string): Out {
    let art = '';
    if (kind === 'mountains') art = `<circle cx="260" cy="110" r="34" fill="${p.c}"/><path fill="${p.b}" d="M0 300L110 140l70 90 50-60 170 130z"/><path fill="${p.a}" d="M0 300l90-80 70 50 90-110 150 140z"/><path fill="${p.c}" d="M250 160l-26 30 26-10 22 14z"/>`;
    if (kind === 'waves') art = `<circle cx="200" cy="150" r="56" fill="${p.c}"/>` + [0, 1, 2, 3].map((i) => `<path fill="${i % 2 ? p.b : p.a}" d="M0 ${200 + i * 26}q50-26 100 0t100 0 100 0 100 0V400H0z"/>`).join('');
    if (kind === 'dunes') art = `<circle cx="140" cy="120" r="42" fill="${p.c}"/><path fill="${p.b}" d="M0 240q120-90 260-20t140 10V400H0z"/><path fill="${p.a}" d="M0 280q140-70 240 0t160-10V400H0z"/>`;
    if (kind === 'palms') art = `<circle cx="200" cy="190" r="90" fill="${p.c}"/><path fill="${p.a}" d="M0 290q200-50 400 0V400H0z"/>` + icon('palm', { a: p.a, b: p.a, c: p.c }, 70, 90, 180) + icon('palm', { a: p.a, b: p.a, c: p.c }, 210, 130, 140);
    const body = `<defs><clipPath id="c${id}"><circle cx="200" cy="200" r="170"/></clipPath></defs><g clip-path="url(#c${id})">${art}</g><circle cx="200" cy="200" r="170" fill="none" stroke="${p.a}" stroke-width="6"/>`;
    const s = stack(lines, p, 395);
    return { body, h: s.y + 4, inks: inks(p, 'a', 'b', 'c') };
  },
  /** pixel art from a grid of characters (. = empty, a/b/c = palette) */
  pixel(grid: string[], p: P, lines: Line[] = []): Out {
    const n = Math.max(...grid.map((r) => r.length)), cell = Math.floor(W / n);
    const ox = (W - cell * n) / 2;
    let body = '';
    grid.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') body += `<rect x="${ox + x * cell}" y="${y * cell}" width="${cell + 0.5}" height="${cell + 0.5}" fill="${p[ch as 'a']}"/>`; }));
    let h = grid.length * cell;
    if (lines.length) { const s = stack(lines, p, h + 18); body += s.body; h = s.y; }
    return { body, h: h + 2, inks: inks(p, 'a', 'b', 'c') };
  },
  /** bauhaus tiles: quarter/half circles and squares on a 4×4 grid */
  bauhaus(seed: number, p: P): Out {
    const r = rng(seed), C = [p.a, p.b, p.c], s = 100; let body = '';
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const X = x * s, Y = y * s, k = Math.floor(r() * 5), c1 = C[Math.floor(r() * 3)], rot = Math.floor(r() * 4) * 90;
      const g = (inner: string) => `<g transform="rotate(${rot} ${X + 50} ${Y + 50})">${inner}</g>`;
      if (k === 0) body += g(`<path fill="${c1}" d="M${X} ${Y}h${s}A${s} ${s} 0 0 1 ${X} ${Y + s}z"/>`);
      if (k === 1) body += g(`<path fill="${c1}" d="M${X} ${Y + 50}a50 50 0 0 1 ${s} 0z"/>`);
      if (k === 2) body += `<circle cx="${X + 50}" cy="${Y + 50}" r="${r() > 0.5 ? 40 : 22}" fill="${c1}"/>`;
      if (k === 3) body += g(`<path fill="${c1}" d="M${X} ${Y}h${s}L${X} ${Y + s}z"/>`);
      if (k === 4) body += `<rect x="${X + 14}" y="${Y + 14}" width="72" height="72" fill="none" stroke="${c1}" stroke-width="10"/>`;
    }
    return { body, h: 400, inks: C };
  },
  /** Islamic-style 8-point star lattice inside a circle */
  zakhrafa(p: P, id: string, n = 4): Out {
    const s = 400 / n; let tiles = '';
    for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) {
      const cx = x * s, cy = y * s, r = s * 0.42;
      tiles += `<path fill="none" stroke="${p.a}" stroke-width="5" d="${starPath(cx, cy, r, 8, 0.62)}"/><path fill="${p.b}" d="${starPath(cx, cy, r * 0.32, 8, 0.6)}"/>`;
      tiles += `<rect x="${cx + s / 2 - s * 0.12}" y="${cy + s / 2 - s * 0.12}" width="${s * 0.24}" height="${s * 0.24}" fill="${p.c}" transform="rotate(45 ${cx + s / 2} ${cy + s / 2})"/>`;
    }
    const body = `<defs><clipPath id="z${id}"><circle cx="200" cy="200" r="190"/></clipPath></defs><g clip-path="url(#z${id})">${tiles}</g><circle cx="200" cy="200" r="194" fill="none" stroke="${p.a}" stroke-width="8"/>`;
    return { body, h: 400, inks: inks(p, 'a', 'b', 'c') };
  },
  /** soft overlapping blobs */
  blobs(seed: number, p: P): Out {
    const r = rng(seed), C = [p.a, p.b, p.c]; let body = '';
    for (let k = 0; k < 4; k++) {
      const cx = 110 + r() * 180, cy = 110 + r() * 180, R = 60 + r() * 70, n = 7, pts: [number, number][] = [];
      for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2, rr = R * (0.7 + r() * 0.5); pts.push([cx + rr * Math.cos(t), cy + rr * Math.sin(t)]); }
      let d = `M${((pts[0][0] + pts[n - 1][0]) / 2).toFixed(1)} ${((pts[0][1] + pts[n - 1][1]) / 2).toFixed(1)}`;
      for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; d += `Q${a[0].toFixed(1)} ${a[1].toFixed(1)} ${((a[0] + b[0]) / 2).toFixed(1)} ${((a[1] + b[1]) / 2).toFixed(1)}`; }
      body += `<path fill="${C[k % 3]}" opacity="${k === 3 ? 0.9 : 1}" d="${d}Z"/>`;
    }
    for (let i = 0; i < 14; i++) body += `<circle cx="${(30 + r() * 340).toFixed(0)}" cy="${(30 + r() * 340).toFixed(0)}" r="${(3 + r() * 6).toFixed(1)}" fill="${C[i % 3]}"/>`;
    body += `<path fill="none" stroke="${p.a}" stroke-width="5" stroke-linecap="round" d="M${40 + r() * 40} ${330 + r() * 40}q60-40 120 0t120 0"/>`;
    return { body, h: 400, inks: C };
  },
  /** boho rainbow arches */
  arches(p: P, lines: Line[]): Out {
    const C = [p.a, p.b, p.c, p.a]; let body = '';
    C.forEach((c, i) => { const r = 170 - i * 34; body += `<path fill="none" stroke="${c}" stroke-width="26" d="M${200 - r} 200a${r} ${r} 0 0 1 ${2 * r} 0"/>`; });
    const s = stack(lines, p, 225);
    return { body: body + s.body, h: s.y + 4, inks: inks(p, 'a', 'b', 'c') };
  },
  /** sports-shirt number with a name over it */
  jersey(name: string, num: string, p: P): Out {
    const n = textEl('alex', name, { cx: 200, y: 0, size: 60, maxW: 320, tracking: 8 });
    let body = textEl('alex', name, { cx: 200, y: -n.top, size: 60, maxW: 320, tracking: 8, fill: p.a }).svg;
    const top = n.bottom - n.top + 20;
    const m = textEl('alex', num, { cx: 200, y: 0, size: 260, maxW: 340 });
    body += textEl('alex', num, { cx: 206, y: top - m.top + 6, size: 260, maxW: 340, fill: p.b }).svg;
    body += textEl('alex', num, { cx: 200, y: top - m.top, size: 260, maxW: 340, fill: p.a }).svg;
    return { body, h: top + m.bottom - m.top + 10, inks: inks(p, 'a', 'b') };
  },
  /** cartouche: a rounded frame tied off with a bar, a name inside */
  cartouche(name: string, p: P): Out {
    const t = textEl('amiri', name, { cx: 0, y: 0, size: 96, maxW: 280 });
    const mid = 100;
    let body = `<rect x="14" y="8" width="352" height="184" rx="92" fill="none" stroke="${p.a}" stroke-width="10"/><rect x="372" y="20" width="16" height="160" rx="4" fill="${p.a}"/>`;
    body += textEl('amiri', name, { cx: 190, y: mid - (t.top + t.bottom) / 2, size: 96, maxW: 280, fill: p.b }).svg;
    body += `<path fill="${p.c}" d="${starPath(60, 100, 12)}"/>`;
    return { body, h: 200, inks: inks(p, 'a', 'b', 'c') };
  },
  /** sound wave bars + text */
  waveform(seed: number, lines: Line[], p: P): Out {
    const r = rng(seed); let body = '';
    for (let i = 0; i < 38; i++) { const h = 12 + Math.abs(Math.sin(i * 0.45)) * 90 * (0.5 + r() * 0.6); body += `<rect x="${12 + i * 10}" y="${80 - h / 2}" width="6" height="${h}" rx="3" fill="${i % 7 === 3 ? p.b : p.a}"/>`; }
    const s = stack(lines, p, 150);
    return { body: body + s.body, h: s.y + 4, inks: inks(p, 'a', 'b') };
  },
  /** row of moon phases / stars */
  phases(p: P, lines: Line[]): Out {
    let body = '';
    [0, 0.25, 0.5, 0.75, 1].forEach((k, i) => {
      const cx = 40 + i * 80;
      body += `<circle cx="${cx}" cy="40" r="30" fill="none" stroke="${p.a}" stroke-width="3"/>`;
      if (k === 0.5) body += `<circle cx="${cx}" cy="40" r="30" fill="${p.a}"/>`;
      else if (k) body += `<path fill="${p.a}" d="M${cx} 10a30 30 0 0 ${k < 0.5 ? 1 : 0} 0 60a${Math.abs(0.5 - k) * 60} 30 0 0 ${k < 0.5 ? 0 : 1} 0-60z"/>`;
    });
    const s = stack(lines, p, 100);
    return { body: body + s.body, h: s.y + 4, inks: inks(p, 'a', 'b') };
  },
  /** calligraphy: phrase in Amiri between ornaments */
  calli(text: string, sub: string, p: P): Out {
    const orn = (y: number) => `<rect x="60" y="${y}" width="110" height="3" fill="${p.b}"/><rect x="230" y="${y}" width="110" height="3" fill="${p.b}"/><path fill="${p.b}" d="M200 ${y - 12}l12 13-12 13-12-13z"/><circle cx="170" cy="${y + 1.5}" r="4" fill="${p.b}"/><circle cx="230" cy="${y + 1.5}" r="4" fill="${p.b}"/>`;
    let body = orn(14);
    const s = stack([{ t: text, f: 'amiri', s: 130, color: 'a' }], p, 44, 0, 360);
    body += s.body;
    let y = s.y + 22;
    body += orn(y);
    if (sub) { const t = stack([{ t: sub, f: 'alex', s: 20, color: 'c', tracking: 8 }], p, y + 24); body += t.body; y = t.y; }
    return { body, h: y + 16, inks: inks(p, 'a', 'b') };
  },
};

// ---------- pixel grids (original)
const PIX: Record<string, string[]> = {
  heart: ['..aa...aa..', '.aaca.aaaa.', 'aacaaaaaaaa', 'aaaaaaaaaaa', 'aaaaaaaaaaa', '.aaaaaaaaa.', '..aaaaaaa..', '...aaaaa...', '....aaa....', '.....a.....'],
  sword: ['.........cc', '........cac', '.......cac.', '......cac..', '.....cac...', '.b..cac....', '..bcac.....', '...bc......', '..b.b......', '.b...b.....', 'b..........'],
  potion: ['....bbb....', '....bcb....', '....bcb....', '...bbbbb...', '..b.....b..', '.b.......b.', 'b..c......b', 'baaaaaaaaab', 'baaacaaaaab', 'baaaaaaacab', '.baaaaaaab.', '..bbbbbbb..'],
  coin: ['...bbbbb...', '..baaaaab..', '.baacccaab.', 'baacaaacaab', 'baaacaaaaab', 'baaaacaaaab', 'baaaaacaaab', 'baacaaacaab', '.baacccaab.', '..baaaaab..', '...bbbbb...'],
  cat: ['a.......a..', 'aa.....aa..', 'aaaaaaaaa..', 'acbaaabcaa.', 'aaaaaaaaaa.', 'aaaabaaaaa.', '.aaaaaaaa..', '..aaaaaaa..', '..aaaaaaa.a', '..aa.aa.aaa'],
  pyramid: ['.....c.....', '....aac....', '...aaabc...', '..aaaabbc..', '.aaaaabbbc.', 'aaaaaabbbbc', 'ccccccccccc'],
  fanous: ['.....a.....', '....aaa....', '...bbbbb...', '..baccab...', '..bacccab..', '..bacccab..', '..baccab...', '...bbbbb...', '....aaa....', '.....a.....'],
  flower: ['...a.a.....', '..aaaaa....', '.aaacaaa...', '..aaaaa....', '...a.a.....', '....b......', '..b.b......', '...bb.b....', '....bb.....', '....b......'],
  tree: ['....a....', '...aaa...', '..aaaaa..', '...aca...', '..aaaaa..', '.aaacaaa.', 'aaaaaaaaa', '....b....', '....b....'],
  ghost: ['..aaaaa..', '.aaaaaaa.', 'aacaacaaa', 'aabaabaaa', 'aaaaaaaaa', 'aaaaaaaaa', 'aaaaaaaaa', 'a.aa.aa.a'],
  rocket: ['....a....', '...aaa...', '...aca...', '...aaa...', '..aaaaa..', '.baaaaab.', 'bb.aaa.bb', '...c.c...', '....c....'],
  mug: ['..b.b.b...', '.b.b.b....', '..........', 'aaaaaaaa..', 'acaaaaaaaa', 'aaaaaaaa.a', 'aaaaaaaa.a', 'aaaaaaaaa.', '.aaaaaa...'],
};

export type SeedCategory = { slug: string; ar: string; en: string; icon: string; color: string; children: { slug: string; ar: string; en: string; icon: string }[] };
export const CATEGORIES: SeedCategory[] = [
  { slug: 'arabic', ar: 'عربي ومصري', en: 'Arabic & Egyptian', icon: 'crescent', color: '#c79e42', children: [
    { slug: 'calligraphy', ar: 'خط عربي', en: 'Calligraphy', icon: 'lotus' },
    { slug: 'egy-slang', ar: 'عبارات مصرية', en: 'Egyptian phrases', icon: 'heart' },
    { slug: 'pharaonic', ar: 'فرعوني', en: 'Pharaonic', icon: 'ankh' },
    { slug: 'cities', ar: 'مدن مصر', en: 'Egyptian cities', icon: 'pyramid' },
  ] },
  { slug: 'sport-games', ar: 'رياضة وألعاب', en: 'Sports & games', icon: 'ball', color: '#2e7d4f', children: [
    { slug: 'football', ar: 'كورة', en: 'Football', icon: 'ball' },
    { slug: 'gym', ar: 'جيم وفيتنس', en: 'Gym & fitness', icon: 'dumbbell' },
    { slug: 'gaming', ar: 'جيمنج', en: 'Gaming', icon: 'controller' },
    { slug: 'pixel', ar: 'بكسل آرت', en: 'Pixel art', icon: 'star' },
  ] },
  { slug: 'art', ar: 'فن وتصميم', en: 'Art & design', icon: 'flower', color: '#9b2c5c', children: [
    { slug: 'minimal', ar: 'مينيمال', en: 'Minimal', icon: 'moon' },
    { slug: 'geometric', ar: 'هندسي وزخرفة', en: 'Geometric', icon: 'star' },
    { slug: 'retro', ar: 'ريترو', en: 'Retro', icon: 'sun' },
    { slug: 'abstract', ar: 'تجريدي', en: 'Abstract', icon: 'flower' },
  ] },
  { slug: 'nature-space', ar: 'طبيعة وفضاء', en: 'Nature & space', icon: 'mountain', color: '#1f8a8a', children: [
    { slug: 'nature', ar: 'طبيعة', en: 'Nature', icon: 'mountain' },
    { slug: 'space', ar: 'فضاء', en: 'Space', icon: 'planet' },
    { slug: 'animals', ar: 'حيوانات', en: 'Animals', icon: 'cat' },
  ] },
  { slug: 'occasions', ar: 'مناسبات', en: 'Occasions', icon: 'cake', color: '#e0602d', children: [
    { slug: 'ramadan-eid', ar: 'رمضان والعيد', en: 'Ramadan & Eid', icon: 'lantern' },
    { slug: 'birthday', ar: 'أعياد ميلاد', en: 'Birthdays', icon: 'cake' },
    { slug: 'graduation', ar: 'تخرّج', en: 'Graduation', icon: 'cap' },
    { slug: 'family', ar: 'عيلة وفرح', en: 'Family & weddings', icon: 'heart' },
  ] },
  { slug: 'culture', ar: 'مزيكا وكافيه', en: 'Music & café', icon: 'note', color: '#1c2a48', children: [
    { slug: 'music', ar: 'مزيكا', en: 'Music', icon: 'vinyl' },
    { slug: 'food', ar: 'قهوة وأكل', en: 'Coffee & food', icon: 'cup' },
    { slug: 'english', ar: 'عبارات إنجليزي', en: 'English slogans', icon: 'bolt' },
  ] },
  { slug: 'kids', ar: 'أطفال', en: 'Kids', icon: 'rocket', color: '#6ec6ee', children: [
    { slug: 'kids-fun', ar: 'رسومات أطفال', en: 'Kids art', icon: 'dino' },
    { slug: 'kids-words', ar: 'كلام أطفال', en: 'Kids words', icon: 'star' },
  ] },
];

export type SeedDesign = { slug: string; cat: string; ar: string; en: string; svg: string; aspect: number; palette: string[]; tags: string; rarity: 'common' | 'rare' | 'legendary'; price: number; best_on: P['on']; featured: number };

export function generateDesigns(): SeedDesign[] {
  const out: SeedDesign[] = [];
  const r = rng(2026);
  let n = 0;
  const add = (cat: string, ar: string, en: string, o: Out, p: P, tags: string, extra: Partial<SeedDesign> = {}) => {
    n++;
    const roll = r();
    const rarity = extra.rarity || (roll > 0.93 ? 'legendary' : roll > 0.72 ? 'rare' : 'common');
    out.push({
      slug: `${cat}-${n}`, cat, ar, en, svg: wrap(o), aspect: Math.round((o.h / W) * 1000) / 1000,
      palette: [...new Set(o.inks)], tags: `${tags} ${ar} ${en}`.toLowerCase(), rarity,
      price: rarity === 'legendary' ? 40 : rarity === 'rare' ? 20 : 0, best_on: p.on, featured: 0, ...extra,
    });
  };
  const L = (t: string, f: FontKey, s: number, color: Line['color'] = 'a', more: Partial<Line> = {}): Line => ({ t, f, s, color, ...more });
  const P2 = (...ids: PalId[]) => ids.map((i) => PALS[i]);

  // ---- calligraphy
  const calli: [string, string, string][] = [
    ['صبر جميل', 'SABR', 'patience'], ['يا رب', 'YA RAB', 'prayer'], ['الحمد لله', 'ALHAMDULILLAH', 'thanks'], ['سلام', 'SALAM', 'peace'],
    ['أمل', 'HOPE', 'hope'], ['حرية', 'FREEDOM', 'freedom'], ['نور', 'NOUR', 'light'], ['حلم', 'DREAM', 'dream'], ['رضا', 'CONTENT', 'content'],
    ['حنين', 'LONGING', 'nostalgia'], ['ابتسم', 'SMILE', 'smile'], ['وطن', 'HOMELAND', 'home'], ['خليها على الله', 'TRUST', 'trust'], ['بالراحة', 'EASY', 'calm'],
  ];
  calli.forEach(([t, sub, tag], i) => { const p = P2('ink', 'gold', 'cream', 'navy')[i % 4]; add('calligraphy', t, sub[0] + sub.slice(1).toLowerCase(), T.calli(t, sub, p), p, `خط عربي calligraphy ${tag}`); });

  // ---- Egyptian phrases
  const slang: [string, string][] = [
    ['خليك جامد', 'Stay strong'], ['مش فاضي', 'Not available'], ['عيش اللحظة', 'Live the moment'], ['اهدى يا عم', 'Chill out'], ['كله هيعدّي', 'This too shall pass'],
    ['أنا مصري', "I'm Egyptian"], ['على الله', 'In God we trust'], ['الدنيا حلوة', 'Life is sweet'], ['تقيل ومحترم', 'Heavy & classy'], ['ابن النيل', 'Son of the Nile'],
    ['صنع في مصر', 'Made in Egypt'], ['روّق كده', 'Relax'], ['ماشي الحال', "It's fine"], ['ولا يهمك', 'No worries'], ['فكك منهم', 'Ignore them'],
    ['حبيبي يا مصر', 'Egypt my love'], ['أصلي وجدع', 'Real & loyal'], ['قلبي أبيض', 'Pure heart'],
  ];
  slang.forEach(([t, en], i) => {
    const p = P2('ink', 'red', 'gold', 'cream', 'white', 'navy')[i % 6];
    const o = i % 3 === 2 ? T.typo([L(t, 'lalezar', 120), L(en.toUpperCase(), 'alex', 22, 'b', { tracking: 6 })], p, 'stars') : T.typo([L(t, 'lalezar', 130, 'a', { shadow: i % 2 === 0 }), L(en.toUpperCase(), 'alex', 22, 'c', { tracking: 6 })], p, i % 3 ? 'bars' : 'none');
    add('egy-slang', t, en, o, p, 'عبارات مصري egyptian slang');
  });

  // ---- pharaonic
  const phar: [string, string, string, string][] = [
    ['pyramid', 'مصر أم الدنيا', 'Mother of the world', 'أهرامات pyramids giza'], ['ankh', 'مفتاح الحياة', 'Ankh', 'عنخ ankh life'], ['eye', 'عين الحارس', 'The guardian eye', 'عين eye'],
    ['scarab', 'جعران الحظ', 'Lucky scarab', 'جعران scarab'], ['lotus', 'زهرة اللوتس', 'Lotus flower', 'لوتس lotus flower'], ['pyramid', 'Pharaoh Mode', 'Pharaoh mode', 'فرعون pharaoh'],
    ['sun', 'شمس رع', 'Sun of Ra', 'شمس sun ra'], ['ankh', 'ابن الفراعنة', 'Son of pharaohs', 'فراعنة'],
  ];
  phar.forEach(([ic, t, en, tags], i) => P2('gold', 'ink', 'cream').slice(0, i < 4 ? 2 : 1).forEach((p) => add('pharaonic', t, en, T.iconText(ic, [L(t, /[a-z]/i.test(t) ? 'alex' : 'kufi', 64), L(en.toUpperCase(), 'alex', 20, 'b', { tracking: 6 })], p), p, `فرعوني pharaonic ${tags}`)));
  ['تي بوكس', 'نفرتيتي', 'رمسيس', 'حورس'].forEach((nm, i) => { const p = P2('gold', 'ink', 'navy', 'red')[i]; add('pharaonic', `خرطوش ${nm}`, `Cartouche ${['T-BOX', 'Nefertiti', 'Ramses', 'Horus'][i]}`, T.cartouche(nm, p), p, 'خرطوش cartouche اسم name', { rarity: 'rare' }); });

  // ---- cities
  const cities: [string, string, string][] = [
    ['القاهرة', 'CAIRO', 'EST. 969'], ['إسكندرية', 'ALEXANDRIA', 'EST. 331 BC'], ['بورسعيد', 'PORT SAID', 'EST. 1859'], ['الإسماعيلية', 'ISMAILIA', 'EST. 1863'],
    ['المنصورة', 'MANSOURA', 'EST. 1219'], ['الأقصر', 'LUXOR', 'EGYPT'], ['أسوان', 'ASWAN', 'EGYPT'], ['الجيزة', 'GIZA', 'EGYPT'], ['طنطا', 'TANTA', 'EGYPT'],
    ['السويس', 'SUEZ', 'EGYPT'], ['دهب', 'DAHAB', 'SINAI'], ['الغردقة', 'HURGHADA', 'RED SEA'], ['سيوة', 'SIWA', 'OASIS'], ['الفيوم', 'FAYOUM', 'EGYPT'],
  ];
  cities.forEach(([ar, en, est], i) => { const p = P2('ink', 'gold', 'navy', 'cream', 'red')[i % 5]; add('cities', ar, en[0] + en.slice(1).toLowerCase(), T.badge(en, ar, est, p, i % 2 ? 'lalezar' : 'kufi'), p, `مدينة city ${en.toLowerCase()} مصر egypt`); });

  // ---- football
  ['الكورة حياتي', 'Goal!', 'ماتش النهارده', 'Football Club', 'كابتن الفريق', 'لعيب كورة'].forEach((t, i) => { const p = P2('green', 'ink', 'white', 'red', 'navy', 'gold')[i]; add('football', t, ['Football is life', 'Goal', 'Match day', 'Football club', 'Team captain', 'Baller'][i], T.iconText('ball', [L(t, /[a-z]/i.test(t) ? 'alex' : 'lalezar', 76)], p), p, 'كورة football soccer'); });
  [['CAPTAIN', '10'], ['MASRY', '99'], ['كابتن', '7'], ['ALEX', '22'], ['البطل', '11'], ['NILE ST.', '5'], ['DAD', '1'], ['MOM', '1']].forEach(([nm, num], i) => { const p = P2('ink', 'red', 'white', 'navy', 'gold', 'green', 'ink', 'pink')[i]; add('football', `${nm} ${num}`, `${nm} ${num}`, T.jersey(nm, num, p), p, 'رقم number jersey قميص'); });

  // ---- gym
  [['No Pain No Gain', 'لا ألم لا مكسب'], ['Beast Mode', 'وضع الوحش'], ['Gym Rat', 'فار جيم'], ['Leg Day', 'يوم الرجل'], ['خليك قوي', 'Stay strong'], ['Lift Heavy', 'ارفع تقيل']].forEach(([t, s], i) => { const p = P2('ink', 'red', 'neon', 'white', 'gold', 'navy')[i]; add('gym', t, s, T.iconText(i % 2 ? 'bolt' : 'dumbbell', [L(t.toUpperCase(), /[a-z]/i.test(t) ? 'alex' : 'lalezar', 60), L(s, /[a-z]/i.test(s) ? 'alex' : 'cairo', 26, 'b')], p), p, 'جيم gym fitness'); });

  // ---- gaming
  [['GG', 'Good game'], ['AFK', 'برّه الكيبورد'], ['Respawn', 'هرجع تاني'], ['Level Up', 'لفل جديد'], ['Game Over', 'خلصت'], ['One More Game', 'ماتش كمان'], ['Noob', 'لسه بتعلم'], ['Player 1', 'اللاعب الأول']].forEach(([t, s], i) => {
    const p = P2('neon', 'ink', 'sky', 'red', 'white', 'navy', 'pink', 'gold')[i];
    const o = i % 2 ? T.iconText('controller', [L(t.toUpperCase(), 'alex', 60), L(s, /[a-z]/i.test(s) ? 'alex' : 'cairo', 26, 'b')], p) : T.pixel(PIX.heart.map((r) => r), p, [L(t.toUpperCase(), 'alex', 80), L(s, /[a-z]/i.test(s) ? 'alex' : 'cairo', 26, 'b')]);
    add('gaming', t, t, o, p, 'جيمنج gaming games ألعاب');
  });

  // ---- pixel
  Object.entries(PIX).forEach(([k, g], i) => P2('red', 'neon', 'gold', 'teal', 'pink', 'sky')
    .filter((_, j) => j === i % 6 || j === (i + 3) % 6).forEach((p) => add('pixel', `بكسل ${({ heart: 'قلب', sword: 'سيف', potion: 'جرعة', coin: 'عملة', cat: 'قطة', pyramid: 'هرم', fanous: 'فانوس', flower: 'وردة', tree: 'شجرة', ghost: 'شبح', rocket: 'صاروخ', mug: 'مج' } as any)[k]}`, `Pixel ${k}`, T.pixel(g, p), p, `بكسل pixel 8bit ${k}`)));

  // ---- minimal
  const minimal: [string, string][] = [['بساطة', 'simplicity'], ['هدوء', 'calm'], ['less is more', 'less is more'], ['Elegance & Simplicity', 'elegance'], ['stay simple', 'simple'], ['نَفَس', 'breathe']];
  minimal.forEach(([t, tag], i) => {
    const p = P2('ink', 'cream', 'navy', 'gold', 'teal', 'ink')[i];
    const ar = /[\u0600-\u06ff]/.test(t);
    const body = `<circle cx="200" cy="90" r="80" fill="none" stroke="${p.a}" stroke-width="4"/><rect x="${i % 2 ? 120 : 200}" y="${i % 2 ? 88 : 10}" width="${i % 2 ? 160 : 4}" height="${i % 2 ? 4 : 160}" fill="${p.b}"/>`;
    const s = stack([L(t, ar ? 'kufi' : 'alex', ar ? 54 : 34, 'a', { tracking: ar ? 0 : 6 })], p, 196);
    add('minimal', t, tag, { body: body + s.body, h: s.y + 4, inks: [p.a, p.b] }, p, 'مينيمال minimal simple ' + tag);
  });
  ['ink', 'cream', 'gold', 'navy'].forEach((k, i) => { const p = PALS[k as PalId]; add('minimal', ['قمر', 'ليل', 'نجوم', 'سما'][i], ['Moon', 'Night', 'Stars', 'Sky'][i], T.phases(p, [L(['قمر', 'ليل', 'نجوم', 'سما'][i], 'kufi', 50)]), p, 'قمر moon minimal'); });
  ['pink', 'sunset', 'teal', 'gold'].forEach((k, i) => { const p = PALS[k as PalId]; add('minimal', ['قوس قزح', 'Good Vibes', 'هدوء', 'Sunny'][i], ['Rainbow', 'Good vibes', 'Calm', 'Sunny'][i], T.arches(p, [L(['قوس قزح', 'GOOD VIBES', 'هدوء', 'SUNNY'][i], i % 2 ? 'alex' : 'kufi', 48)]), p, 'boho rainbow أقواس'); });

  // ---- geometric
  for (let i = 0; i < 12; i++) { const p = P2('sunset', 'navy', 'red', 'teal', 'gold', 'pink')[i % 6]; add('geometric', `باوهاوس ${i + 1}`, `Bauhaus ${i + 1}`, T.bauhaus(100 + i * 7, p), p, 'هندسي geometric bauhaus أشكال'); }
  ['gold', 'ink', 'cream', 'navy', 'teal', 'red'].forEach((k, i) => { const p = PALS[k as PalId]; add('geometric', `زخرفة ${i + 1}`, `Arabesque ${i + 1}`, T.zakhrafa(p, 'z' + i, 3 + (i % 3)), p, 'زخرفة إسلامية arabesque pattern نجمة', { rarity: i < 2 ? 'legendary' : 'rare' }); });

  // ---- retro
  [['Retro Cairo', 'ريترو'], ['80s Kid', 'جيل التمانينات'], ['Vintage Vibes', 'فينتج'], ['Alex Summer', 'صيف إسكندرية'], ['Stay Golden', 'خليك دهب'], ['Sunset Club', 'نادي الغروب'], ['ميامي', 'Miami beach'], ['الساحل', 'North coast']].forEach(([t, s], i) => {
    const p = P2('sunset', 'pink', 'gold', 'sky', 'sunset', 'pink', 'gold', 'sunset')[i];
    const ar = /[\u0600-\u06ff]/.test(t);
    add('retro', t, s, T.sunset([L(ar ? t : t.toUpperCase(), ar ? 'lalezar' : 'alex', ar ? 80 : 54, 'a'), L(s, /[\u0600-\u06ff]/.test(s) ? 'cairo' : 'alex', 24, 'c')], p, 'r' + i), p, 'ريترو retro vintage sunset غروب');
  });

  // ---- abstract
  for (let i = 0; i < 10; i++) { const p = P2('pink', 'sunset', 'teal', 'navy', 'gold')[i % 5]; add('abstract', `تجريد ${i + 1}`, `Abstract ${i + 1}`, T.blobs(500 + i * 13, p), p, 'تجريدي abstract blobs ألوان'); }

  // ---- nature
  const nat: [Parameters<typeof T.scene>[0], string, string][] = [['mountains', 'Explore', 'استكشف'], ['mountains', 'سانت كاترين', 'Saint Catherine'], ['waves', 'البحر', 'The sea'], ['waves', 'Salt Life', 'حياة البحر'],
    ['dunes', 'الصحرا', 'Desert'], ['dunes', 'Siwa Oasis', 'واحة سيوة'], ['palms', 'Dahab', 'دهب'], ['palms', 'Sunny Days', 'أيام مشمسة'], ['mountains', 'Wild & Free', 'حر'], ['waves', 'Catch Waves', 'موج']];
  nat.forEach(([k, t, s], i) => { const p = P2('teal', 'navy', 'sunset', 'green', 'gold')[i % 5]; const ar = /[\u0600-\u06ff]/.test(t); add('nature', t, s, T.scene(k, [L(ar ? t : t.toUpperCase(), ar ? 'lalezar' : 'alex', ar ? 70 : 48), L(s, /[\u0600-\u06ff]/.test(s) ? 'cairo' : 'alex', 22, 'b')], p, 'n' + i), p, `طبيعة nature ${k}`); });
  ['flower', 'sun', 'wave', 'palm'].forEach((ic, i) => { const p = P2('pink', 'sunset', 'sky', 'green')[i]; add('nature', ['وردة', 'شمس', 'موجة', 'نخلة'][i], ['Flower', 'Sun', 'Wave', 'Palm'][i], T.iconText(ic, [L(['وردة', 'شمس', 'موجة', 'نخلة'][i], 'lalezar', 70)], p), p, 'طبيعة nature ' + ic); });

  // ---- space
  [['planet', 'Space Cadet', 'رائد فضاء'], ['rocket', 'To The Moon', 'على القمر'], ['moon', 'الفضاء', 'Space'], ['planet', 'Lost in Space', 'تايه في الفضاء'], ['rocket', 'Launch', 'انطلاق'], ['moon', 'Moon Child', 'ابن القمر'], ['star', 'Star Gazer', 'بتاع نجوم'], ['planet', 'كوكب تاني', 'Another planet']].forEach(([ic, t, s], i) => {
    const p = P2('neon', 'sky', 'cream', 'white', 'gold', 'sky', 'neon', 'white')[i]; const ar = /[\u0600-\u06ff]/.test(t);
    add('space', t, s, T.iconText(ic, [L(ar ? t : t.toUpperCase(), ar ? 'lalezar' : 'alex', ar ? 70 : 46), L(s, /[\u0600-\u06ff]/.test(s) ? 'cairo' : 'alex', 24, 'b')], p), p, 'فضاء space planet نجوم');
  });
  ['cream', 'white'].forEach((k, i) => { const p = PALS[k as PalId]; add('space', ['أطوار القمر', 'Moon Phases'][i], 'Moon phases', T.phases(p, [L(['أطوار القمر', 'MOON PHASES'][i], i ? 'alex' : 'kufi', i ? 34 : 50)]), p, 'فضاء moon قمر'); });

  // ---- animals
  [['cat', 'قطة', 'Cat'], ['fox', 'تعلب', 'Fox'], ['owl', 'بومة', 'Owl'], ['bird', 'عصفورة', 'Bird'], ['fish', 'سمكة', 'Fish'], ['lion', 'أسد', 'Lion']].forEach(([ic, ar, en], i) => P2('sunset', 'ink', 'teal', 'gold').filter((_, j) => j === i % 4 || j === (i + 2) % 4).forEach((p) => add('animals', ar, en, T.iconText(ic, [L(ar, 'lalezar', 70), L(en.toUpperCase(), 'alex', 22, 'b', { tracking: 8 })], p), p, `حيوانات animals ${en.toLowerCase()}`)));

  // ---- ramadan & eid
  [['crescent', 'رمضان كريم', 'Ramadan Kareem'], ['lantern', 'رمضان يجمعنا', 'Ramadan unites us'], ['lantern', 'فانوس رمضان', 'Fanous'], ['crescent', 'عيد سعيد', 'Happy Eid'], ['star', 'كل سنة وانت طيب', 'Happy holidays'],
    ['crescent', 'سحور Squad', 'Suhoor squad'], ['lantern', 'عيدية', 'Eidiya'], ['crescent', 'Eid Mubarak', 'عيد مبارك']].forEach(([ic, t, s], i) => {
    const p = P2('gold', 'navy', 'cream', 'gold', 'red', 'ink', 'gold', 'cream')[i]; const ar = /[\u0600-\u06ff]/.test(t);
    add('ramadan-eid', t, s, T.iconText(ic, [L(t, ar ? 'lalezar' : 'alex', 70), L(s, /[\u0600-\u06ff]/.test(s) ? 'cairo' : 'alex', 24, 'b')], p), p, 'رمضان ramadan عيد eid');
  });
  ['gold', 'cream'].forEach((k, i) => { const p = PALS[k as PalId]; add('ramadan-eid', 'رمضان زخرفة', 'Ramadan pattern', T.zakhrafa(p, 'rz' + i, 3), p, 'رمضان زخرفة pattern', { rarity: 'rare' }); });

  // ---- birthday
  [['عيد ميلادي', 'My birthday'], ['Birthday Squad', 'شلة عيد الميلاد'], ['Birthday Girl', 'صاحبة العيد'], ['Birthday Boy', 'صاحب العيد'], ['Level 30 Unlocked', 'لفل ٣٠'], ['Level 18 Unlocked', 'لفل ١٨'], ['Level 40 Unlocked', 'لفل ٤٠'], ['سنة حلوة يا جميل', 'Happy birthday']].forEach(([t, s], i) => {
    const p = P2('pink', 'sunset', 'pink', 'sky', 'neon', 'gold', 'ink', 'red')[i]; const ar = /[\u0600-\u06ff]/.test(t);
    add('birthday', t, s, T.iconText(i >= 4 && i < 7 ? 'controller' : 'cake', [L(ar ? t : t.toUpperCase(), ar ? 'lalezar' : 'alex', ar ? 64 : 44), L(s, /[\u0600-\u06ff]/.test(s) ? 'cairo' : 'alex', 24, 'b')], p), p, 'عيد ميلاد birthday party');
  });

  // ---- graduation
  [['دفعة ٢٠٢٧', 'Class of 2027'], ['Class of 2026', 'دفعة ٢٠٢٦'], ['Graduated!', 'اتخرّجت'], ['مهندس المستقبل', 'Future engineer'], ['دكتور المستقبل', 'Future doctor'], ['خلصنا', 'We did it']].forEach(([t, s], i) => {
    const p = P2('navy', 'gold', 'ink', 'teal', 'red', 'gold')[i]; const ar = /[\u0600-\u06ff]/.test(t);
    add('graduation', t, s, T.iconText('cap', [L(ar ? t : t.toUpperCase(), ar ? 'lalezar' : 'alex', ar ? 64 : 46), L(s, /[\u0600-\u06ff]/.test(s) ? 'cairo' : 'alex', 24, 'b')], p), p, 'تخرج graduation دفعة');
  });

  // ---- family
  [['Team Bride', 'فريق العروسة', 'heart'], ['Team Groom', 'فريق العريس', 'crown'], ['Bride Squad', 'شلة العروسة', 'flower'], ['أحلى أم', 'Best mom', 'heart'], ['أبو العيال', 'Dad of the kids', 'crown'], ['Mini Me', 'نسخة مصغرة', 'star'], ['Best Dad', 'أحسن أب', 'crown'], ['عيلتي', 'My family', 'heart']].forEach(([t, s, ic], i) => {
    const p = P2('pink', 'ink', 'pink', 'red', 'navy', 'sky', 'gold', 'red')[i]; const ar = /[\u0600-\u06ff]/.test(t);
    add('family', t, s, T.iconText(ic, [L(ar ? t : t.toUpperCase(), ar ? 'lalezar' : 'alex', ar ? 70 : 48), L(s, /[\u0600-\u06ff]/.test(s) ? 'cairo' : 'alex', 24, 'b')], p), p, 'عيلة family فرح wedding');
  });

  // ---- music
  [['vinyl', 'مزيكا', 'Music'], ['note', 'طرب', 'Tarab'], ['cassette', 'Mixtape 90s', 'شريط كاسيت'], ['vinyl', 'Old School', 'جيل الأسطوانات'], ['note', 'Music Lover', 'بحب المزيكا'], ['cassette', 'أغاني زمان', 'Oldies']].forEach(([ic, t, s], i) => {
    const p = P2('ink', 'gold', 'sunset', 'cream', 'pink', 'navy')[i]; const ar = /[\u0600-\u06ff]/.test(t);
    add('music', t, s, T.iconText(ic, [L(ar ? t : t.toUpperCase(), ar ? 'lalezar' : 'alex', ar ? 70 : 46), L(s, /[\u0600-\u06ff]/.test(s) ? 'cairo' : 'alex', 24, 'b')], p), p, 'مزيكا music');
  });
  [['Volume Up', 'علّي الصوت'], ['صوتك حلو', 'Nice voice'], ['Bass Drop', 'باس'], ['On Repeat', 'تاني وتالت']].forEach(([t, s], i) => { const p = P2('neon', 'gold', 'sky', 'pink')[i]; const ar = /[\u0600-\u06ff]/.test(t); add('music', t, s, T.waveform(i + 9, [L(ar ? t : t.toUpperCase(), ar ? 'lalezar' : 'alex', ar ? 70 : 48), L(s, /[\u0600-\u06ff]/.test(s) ? 'cairo' : 'alex', 22, 'b')], p), p, 'مزيكا music wave'); });

  // ---- food
  [['cup', 'قهوة الأول', 'Coffee first'], ['cup', 'But First, Coffee', 'القهوة أولًا'], ['tea', 'شاي بلبن', 'Milk tea'], ['tea', 'كوباية شاي', 'Cup of tea'], ['bowl', 'كشري Lover', 'Koshary lover'], ['bowl', 'جعان', 'Hungry'], ['cup', 'Espresso Yourself', 'إسبريسو'], ['bowl', 'فول وطعمية', 'Foul & falafel']].forEach(([ic, t, s], i) => {
    const p = P2('ink', 'sunset', 'gold', 'cream', 'red', 'navy', 'gold', 'green')[i]; const ar = /^[\u0600-\u06ff]/.test(t);
    add('food', t, s, T.iconText(ic, [L(ar ? t : t.toUpperCase(), ar ? 'lalezar' : 'alex', ar ? 70 : 42), L(s, /[\u0600-\u06ff]/.test(s) ? 'cairo' : 'alex', 24, 'b')], p), p, 'أكل food قهوة coffee');
  });

  // ---- English slogans
  ['Stay Humble', 'Dream Big', 'Made in Egypt', 'Good Vibes Only', 'Do Epic Things', 'Not Today', 'Born to Create', 'Make Your Own', 'Keep Going', 'Be Kind', 'Hustle Hard', 'Own Your Story'].forEach((t, i) => {
    const p = P2('ink', 'gold', 'red', 'cream', 'navy', 'white', 'teal', 'gold', 'ink', 'pink', 'red', 'navy')[i];
    const [w1, ...rest] = t.split(' ');
    const o = i % 2 ? T.typo([L(w1.toUpperCase(), 'alex', 110), L(rest.join(' ').toUpperCase(), 'alex', 56, 'b', { outline: i % 4 === 1 })], p, i % 4 === 1 ? 'stars' : 'bars')
      : T.typo([L(t.toUpperCase(), 'alex', 58, 'a', { shadow: true })], p, 'bars');
    add('english', t, t, o, p, 'english slogan typography');
  });

  // ---- kids
  [['rocket', 'بطل صغير', 'Little hero'], ['dino', 'ديناصور', 'Dino'], ['star', 'نجم البيت', 'Star of the house'], ['crown', 'ملك البيت', 'King of the house'], ['crown', 'أميرة', 'Princess'], ['cat', 'بسبوسة', 'Kitty'], ['dino', 'Rawr!', 'رااار'], ['rocket', 'Future Astronaut', 'رائد فضاء']].forEach(([ic, t, s], i) => {
    const p = P2('sky', 'green', 'gold', 'gold', 'pink', 'sunset', 'teal', 'navy')[i]; const ar = /[\u0600-\u06ff]/.test(t);
    add('kids-fun', t, s, T.iconText(ic, [L(ar ? t : t.toUpperCase(), ar ? 'lalezar' : 'alex', ar ? 74 : 46), L(s, /[\u0600-\u06ff]/.test(s) ? 'cairo' : 'alex', 24, 'b')], p), p, 'أطفال kids');
  });
  [['أنا كبرت', 'I am big now'], ['Little Boss', 'المدير الصغير'], ['بحب ماما', 'I love mom'], ['بحب بابا', 'I love dad'], ['Nap Queen', 'ملكة النوم'], ['شقي', 'Naughty']].forEach(([t, s], i) => {
    const p = P2('pink', 'navy', 'red', 'sky', 'pink', 'sunset')[i]; const ar = /[\u0600-\u06ff]/.test(t);
    add('kids-words', t, s, T.typo([L(ar ? t : t.toUpperCase(), ar ? 'lalezar' : 'alex', ar ? 110 : 70), L(s, /[\u0600-\u06ff]/.test(s) ? 'cairo' : 'alex', 26, 'b')], p, 'stars'), p, 'أطفال kids كلام');
  });

  // featured: a spread over categories
  const seen = new Set<string>();
  for (const d of out) if (!seen.has(d.cat) && d.rarity !== 'common') { d.featured = 1; seen.add(d.cat); }
  return out;
}
