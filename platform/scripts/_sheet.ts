import { generateDesigns } from '../server/seed/designs.ts';
import { writeFileSync } from 'fs';
const d = generateDesigns();
console.log('designs', d.length, 'avg KB', Math.round(d.reduce((a, x) => a + x.svg.length, 0) / d.length / 1024));
const by: Record<string, number> = {}; d.forEach(x => by[x.cat] = (by[x.cat] || 0) + 1); console.log(by);
const cell = (x: any) => `<div style="background:${x.best_on === 'dark' ? '#222' : '#eee'};padding:6px"><img style="width:100%;height:120px;object-fit:contain" src="data:image/svg+xml;utf8,${encodeURIComponent(x.svg)}"><div style="font:10px sans-serif">${x.slug}</div></div>`;
writeFileSync('/tmp/claude-0/s/346318926416/scratchpad/sheet.html', `<body style="margin:0;display:grid;grid-template-columns:repeat(12,1fr);gap:4px">${d.map(cell).join('')}</body>`);
