// Everything Cloudflare serves, into cloudflare/build: site/ (static files, _headers) and data.json (drawn designs, CSP).
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { ROOT } from '../server/db.ts';
import { makeCsp, securityHeaders } from '../server/core.ts';
import { CATEGORIES, generateDesigns } from '../server/seed/designs.ts';

const out = join(ROOT, 'cloudflare', 'build'), site = join(out, 'site'), nm = join(ROOT, 'node_modules'), a3d = join(ROOT, '..', 'assets', '3d');
rmSync(out, { recursive: true, force: true });
const put = (from: string, to: string) => { if (!existsSync(from)) throw new Error('missing ' + from); mkdirSync(dirname(join(site, to)), { recursive: true }); cpSync(from, join(site, to), { recursive: true }); };
put(join(ROOT, 'web'), '.');
put(join(a3d, 'models'), 'models');
put(join(a3d, 'web', 'lotus-garment.js'), 'garment.js');

// only the fonts and the parts of three.js the pages load
const text = (f: string) => readFileSync(f, 'utf8');
for (const f of new Set(['css/app.css', 'css/admin.css', 'index.html', 'game/index.html'].flatMap((p) => (existsSync(join(site, p)) ? text(join(site, p)).match(/\/fonts\/[^'")]+/g) ?? [] : [])))) put(join(nm, '@fontsource', f.slice(7)), f);
const seen = new Set<string>();
const three = (p: string) => {
  if (seen.has(p)) return; seen.add(p);
  put(join(nm, 'three', p), 'vendor/three/' + p);
  for (const [, i] of text(join(nm, 'three', p)).matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) three(posix.join(posix.dirname(p), i));
};
['build/three.module.js', 'build/three.module.min.js', 'examples/jsm/controls/OrbitControls.js', 'examples/jsm/environments/RoomEnvironment.js', 'examples/jsm/libs/meshopt_decoder.module.js', 'examples/jsm/loaders/GLTFLoader.js'].forEach(three);

const csp = makeCsp(text(join(ROOT, 'web', 'index.html')));
const week = 'public, max-age=604800', day = 'public, max-age=86400';
writeFileSync(join(site, '_headers'), `/*\n${Object.entries(securityHeaders(csp, true)).map(([k, v]) => `  ${k}: ${v}`).join('\n')}\n`
  + [['/vendor/*', week], ['/fonts/*', week], ['/models/*', week], ['/mockups/*', day], ['/img/*', day]].map(([p, c]) => `${p}\n  Cache-Control: ${c}\n`).join(''));
writeFileSync(join(out, 'data.json'), JSON.stringify({ csp, categories: CATEGORIES, designs: generateDesigns() }));
console.log('built cloudflare/build');
