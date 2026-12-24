// Production codes on order items: TS-RG-CT-WHT-L-F12. The client has not decided the convention, so both the codes
// (columns on fits, fabrics, colors, sizes) and the template (setting order_code_template) are data, editable by the admin.
import type { Db, Row } from '../db.ts';
import { AREA_IDS, layersOf, usedAreas } from '../../web/shared/areas.js';
import { bad } from './http.ts';

export const DEFAULT_TEMPLATE = '{model}-{cut}-{material}-{color}-{size}-{print}';
export const TOKENS = ['model', 'cut', 'material', 'color', 'size', 'print', 'design', 'areas'] as const;
export const CODE_RE = /^[A-Za-z0-9_.-]{1,12}$/;

/** Placeholders until the client sends theirs. */
export const PLACEHOLDER_CODES = {
  fits: { regular: ['TS', 'RG'], oversize: ['TS', 'OV'], slim: ['TS', 'SL'], crop: ['TS', 'CR'], longsleeve: ['LS', 'RG'], polo: ['PL', 'RG'], hoodie: ['HD', 'RG'], kids: ['TK', 'RG'] } as Record<string, [string, string]>,
  fabrics: { cotton: 'CT', combed: 'CM', giza: 'GZ', dryfit: 'DF', pique: 'PQ', melton: 'ML' } as Record<string, string>,
  colors: { white: 'WHT', black: 'BLK', navy: 'NVY', sand: 'SND', olive: 'OLV', sky: 'SKY', maroon: 'MRN', grey: 'GRY', charcoal: 'CHR', pink: 'PNK', mustard: 'MST', green: 'GRN', red: 'RED', lilac: 'LLC' } as Record<string, string>,
  sizes: { XS: 'XS', S: 'S', M: 'M', L: 'L', XL: 'XL', XXL: 'XXL', '3XL': '3XL', '4-5Y': '4Y', '6-7Y': '6Y', '8-9Y': '8Y', '10-11Y': '10Y', '12-13Y': '12Y' } as Record<string, string>,
};
/** Give rows that have no code yet their placeholder; never touches a code somebody set. */
export function fillPlaceholderCodes(db: Db) {
  for (const [id, [m, c]] of Object.entries(PLACEHOLDER_CODES.fits)) db.run('UPDATE fits SET code_model=COALESCE(code_model,?), code_cut=COALESCE(code_cut,?) WHERE id=?', m, c, id);
  for (const t of ['fabrics', 'colors', 'sizes'] as const) for (const [id, c] of Object.entries(PLACEHOLDER_CODES[t])) db.run(`UPDATE ${t} SET code=COALESCE(code,?) WHERE id=?`, c, id);
}

export function checkTemplate(t: string) {
  if (t.length < 3 || t.length > 120) throw bad('قالب الكود لازم يكون من ٣ لـ ١٢٠ حرف', 'bad_template');
  let tokens = 0;
  const rest = t.replace(/\{([^{}]*)\}/g, (_m, k) => {
    if (!(TOKENS as readonly string[]).includes(k)) throw bad(`خانة غير معروفة {${k.slice(0, 20)}}. المتاح: ${TOKENS.map((x) => `{${x}}`).join(' ')}`, 'bad_template');
    tokens++; return '';
  });
  if (!tokens) throw bad('القالب لازم يكون فيه خانة واحدة على الأقل زي {model}', 'bad_template');
  if (!/^[A-Za-z0-9 _.\/+#-]*$/.test(rest)) throw bad('القالب فيه حروف مش مسموحة: استخدم حروف إنجليزي وأرقام و - _ . / + #', 'bad_template');
  return t;
}

// F = front, B = back, SL/SR = sleeves, EL/ER = sleeve edges, C = collar
const AREA_CODE: Record<string, string> = { front: 'F', back: 'B', sleeve_l: 'SL', sleeve_r: 'SR', cuff_l: 'EL', cuff_r: 'ER', collar: 'C' };
const areaCode = (id: string) => AREA_CODE[id] || id.toUpperCase().replace(/[^A-Z0-9]/g, '');
const layerCode = (l: any) => (l.kind === 'design' ? String(l.ref) : l.kind === 'image' ? 'U' + l.ref : 'T');   // design 12, uploaded photo U7, text T
/** Areas joined by ".", layers inside an area by "+": F12+T.B7.SL3 */
export const printCode = (config: any) => usedAreas(config).map((a: string) => areaCode(a) + layersOf(config, a).map(layerCode).join('+')).join('.') || '0';

const fallback = (id: string) => String(id).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || 'X';
export type CodeBook = { template: string; fits: Map<string, Row>; fabrics: Map<string, Row>; colors: Map<string, Row>; sizes: Map<string, Row> };
export function codeBook(db: Db, template = db.setting<string>('order_code_template', DEFAULT_TEMPLATE)): CodeBook {
  const map = (sql: string) => new Map(db.all(sql).map((r) => [r.id as string, r]));
  return { template, fits: map('SELECT id, code_model, code_cut FROM fits ORDER BY sort'), fabrics: map('SELECT id, code FROM fabrics ORDER BY sort'), colors: map('SELECT id, code FROM colors ORDER BY sort'), sizes: map('SELECT id, code FROM sizes ORDER BY sort') };
}
export function itemCode(b: CodeBook, config: any, size: string) {
  const fit = b.fits.get(config.fit);
  const designs = [...new Set(AREA_IDS.flatMap((a: string) => layersOf(config, a)).filter((l: any) => l.kind === 'design').map((l: any) => l.ref))];
  const v: Record<string, string> = {
    model: fit?.code_model || fallback(config.fit), cut: fit?.code_cut || '0',
    material: b.fabrics.get(config.fabric)?.code || fallback(config.fabric), color: b.colors.get(config.color)?.code || fallback(config.color),
    size: b.sizes.get(size)?.code || fallback(size), print: printCode(config), design: designs.join('+') || '0', areas: usedAreas(config).map(areaCode).join('+') || '0',
  };
  return b.template.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m);
}
/** What a template looks like on a typical item of the current catalog. */
export function previewCode(db: Db, template?: string) {
  const b = codeBook(db, template), first = (m: Map<string, Row>, want: string) => (m.has(want) ? want : [...m.keys()][0] ?? want);
  const design = db.get('SELECT id FROM designs WHERE active=1 ORDER BY id LIMIT 1')?.id ?? 12;
  return itemCode(b, { fit: first(b.fits, 'regular'), fabric: first(b.fabrics, 'cotton'), color: first(b.colors, 'white'), sides: { front: { layers: [{ kind: 'design', ref: design }] }, sleeve_l: { layers: [{ kind: 'text' }] } } }, first(b.sizes, 'L'));
}
