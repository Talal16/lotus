// Admin-uploaded design artwork: accept plain vector SVG only.
import { bad } from './http.ts';

const BLOCK = [/<script/i, /<foreignObject/i, /[\s"'\/]on[a-z]+\s*=/i, /javascript:/i, /<!ENTITY/i, /<iframe/i, /<embed/i, /<object/i, /(?:href|src)\s*=\s*["']\s*(?:https?:|\/\/|data:(?!image\/(?:png|jpeg|webp);base64,))/i, /@import/i, /url\(\s*["']?\s*(?:https?:|\/\/)/i];

export function cleanSvg(svg: string) {
  const s = svg.trim().replace(/^<\?xml[^>]*>\s*/i, '').replace(/<!DOCTYPE[^>]*>\s*/i, '').replace(/<!--[\s\S]*?-->/g, '');
  if (!/^<svg[\s>]/i.test(s) || !/<\/svg>\s*$/i.test(s)) throw bad('الملف لازم يكون SVG');
  for (const re of BLOCK) if (re.test(s)) throw bad('الـ SVG فيه حاجات مش مسموحة (سكريبت أو روابط خارجية)');
  if (s.length > 600_000) throw bad('الـ SVG كبير أوي (أقصى حد 600KB)');
  const vb = /viewBox\s*=\s*["']\s*([-\d.]+)[\s,]+([-\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s);
  let w = 0, h = 0;
  if (vb) { w = +vb[3]; h = +vb[4]; }
  else { const mw = /\swidth\s*=\s*["']([\d.]+)/i.exec(s), mh = /\sheight\s*=\s*["']([\d.]+)/i.exec(s); w = mw ? +mw[1] : 0; h = mh ? +mh[1] : 0; }
  if (!w || !h) throw bad('الـ SVG محتاج viewBox');
  const out = /xmlns=/.test(s) ? s : s.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  const colors = [...new Set((s.match(/#[0-9a-f]{6}\b/gi) || []).map((c) => c.toLowerCase()))].slice(0, 8);
  return { svg: out, aspect: Math.round((h / w) * 1000) / 1000, palette: colors };
}
