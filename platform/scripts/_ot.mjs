import opentype from 'opentype.js';
import {readFileSync,writeFileSync} from 'fs';
const dir='/home/user/lotus/platform/node_modules/@fontsource/';
const f=opentype.parse(readFileSync(dir+'lalezar/files/lalezar-arabic-400-normal.woff').buffer);
const p=f.getPath('صبر جميل',0,150,120);
const k=opentype.parse(readFileSync(dir+'reem-kufi/files/reem-kufi-arabic-700-normal.woff').buffer);
const p2=k.getPath('أنا مصري',0,300,110);
writeFileSync('/tmp/claude-0/s/346318926416/scratchpad/ot.svg',`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400"><rect width="600" height="400" fill="#fff"/><path d="${p.toPathData(1)}"/><path fill="#b8902f" d="${p2.toPathData(1)}"/></svg>`);
console.log('ok', p.getBoundingBox());
