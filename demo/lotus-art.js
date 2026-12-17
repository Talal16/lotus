// T-BOX (formerly LOTUS) shared art + design store: used by the studio (index.html), the game (play.html) and the vote page (vote.html).
export const FITS=[
 {k:'regular',n:'عادي',t:'تيشيرت عادي',d:'مريح ومظبوط على الجسم',p:0,cy:1.24,by:1.22,w:.30},
 {k:'oversize',n:'أوفر سايز',t:'تيشيرت أوفر سايز',d:'واسع ونازل من الكتف',p:60,cy:1.2,by:1.18,w:.34},
 {k:'slim',n:'سليم',t:'تيشيرت سليم',d:'لازق شوية على الجسم',p:0,cy:1.25,by:1.23,w:.28},
 {k:'crop',n:'كروب',t:'تيشيرت كروب',d:'قصير لحد الوسط',p:20,cy:1.29,by:1.28,w:.30},
 {k:'longsleeve',n:'كم طويل',t:'تيشيرت كم طويل',d:'كم طويل بأستيك رِب عند الإيد',p:90,cy:1.24,by:1.22,w:.30},
 {k:'polo',n:'بولو',t:'بولو',d:'ياقة وزراير، قماش بيكيه',p:150,cy:1.26,by:1.22,w:.26},
 {k:'hoodie',n:'هودي',t:'هودي',d:'قطن مِلتون تقيل، كابيشون وجيب كنغر',p:400,cy:1.29,by:1.24,w:.30}];
export const COLS=[['أسود','#141414'],['أبيض','#f4f3ef'],['كحلي','#1c2a48'],['بيج','#e3d5bd'],['نبيتي','#6b1f2a'],['زيتي','#4a5a2c'],['رمادي ملّاني','#9a9ea4'],['سكاي','#a9cbe8']];
// presets; the ones with lvl unlock as the designer levels up in the studio
export const DES=[
 {t:'مش فاضي',sub:'NOT AVAILABLE',k:'stack',c:'#f2f2f2',c2:'#c6ff00'},
 {t:'القاهرة',sub:'CAIRO · EST 969',k:'badge',c:'#e8b04a',c2:'#e8b04a'},
 {t:'تي بوكس',sub:'T.SHIRT DREAM BOX',k:'brand',c:'#d4af5a',c2:'#d4af5a'},
 {t:'كله هيعدي',sub:'THIS TOO SHALL PASS',k:'stack',c:'#f2f2f2',c2:'#ff6b5b'},
 {t:'ابن النيل',sub:'SON OF THE NILE',k:'sunset',c:'#f2f2f2',c2:'#f5a524'},
 {t:'صباح الفل',sub:'GOOD MORNING CAIRO',k:'stack',c:'#ff7aa2',c2:'#f2f2f2'},
 {t:'GAME ON',sub:'يلا بينا',k:'stack',c:'#9b7bff',c2:'#c6ff00'},
 {t:'بحري',sub:'ALEXANDRIA',k:'badge',c:'#6ec6ee',c2:'#6ec6ee'},
 {t:'فرعون',sub:'PHARAOH MODE',k:'sunset',c:'#e8c14a',c2:'#d23a3a'},
 {t:'الساحة',sub:'COLOR ARENA',k:'badge',c:'#ff5fa2',c2:'#5fe0ff',lvl:2},
 {t:'أسطورة',sub:'LEGEND MODE',k:'sunset',c:'#f2f2f2',c2:'#9b7bff',lvl:3},
 {t:'نمبر وان',sub:'#1 T-BOX DESIGNER',k:'stack',c:'#c6ff00',c2:'#f2f2f2',lvl:4}];
export const PRESETS=DES.length;
export const SIL={regular:'M12 6l6-3q6 4 12 0l6 3 8 6-4 7-5-3v20H11V16l-5 3-4-7z',oversize:'M10 6l7-3q7 4 14 0l7 3 9 9-4 7-6-3v21H11V19l-6 3-4-7z',slim:'M13 6l6-3q5 4 10 0l6 3 7 6-4 6-4-3v20H14V15l-4 3-4-6z',crop:'M12 6l6-3q6 4 12 0l6 3 8 6-4 7-5-3v11H11V16l-5 3-4-7z',longsleeve:'M12 6l6-3q6 4 12 0l6 3 5 9 3 17h-5l-4-15v20H12V20L8 35H3l3-17z',polo:'M12 6l7-3 5 5 5-5 7 3 8 6-4 7-5-3v20H11V16l-5 3-4-7zM24 8v8',hoodie:'M12 8l6-2q0-6 6-6t6 6l6 2 5 9 3 17h-5l-4-15v20H12V20L8 35H3l3-17zM17 26h14l2 7H15z'};

const lum=h=>{const n=parseInt(h.slice(1),16),f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4};return .2126*f(n>>16)+.7152*f(n>>8&255)+.0722*f(n&255)};
export const contrast=(a,b)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
export {lum};

export function drawDesign(cv,d,scale=1){
 const g=cv.getContext('2d'),W=cv.width,H=cv.height;g.clearRect(0,0,W,H);if(!d)return;
 if(d.k==='img'){const im=d.img;if(!im||!im.complete||!im.naturalWidth)return;const r=Math.min(W*.9/im.width,H*.9/im.height);g.drawImage(im,(W-im.width*r)/2,(H-im.height*r)/2,im.width*r,im.height*r);return}
 const F='Alexandria, "IBM Plex Sans Arabic", sans-serif',w=W*.9*scale;g.save();g.translate(W/2,H/2);g.textAlign='center';g.textBaseline='middle';g.fillStyle=d.c;g.strokeStyle=d.c;
 const fit=(t,mw,px,wt)=>{g.direction=/[؀-ۿ]/.test(t)?'rtl':'ltr';do{g.font=`${wt} ${px}px ${F}`;px-=4}while(g.measureText(t).width>mw&&px>10);return px+4};
 const sp=(t,y,mw,px,col)=>{g.fillStyle=col;const s=/[؀-ۿ]/.test(t)?t:t.split('').join(' ');fit(s,mw,px,700);g.fillText(s,0,y)};
 let k=d.k;if(k==='brand')k=(globalThis.BRAND&&globalThis.BRAND.key==='lotus')?'lotus':'tbox';
 if(k==='tbox'){const s=w/520;g.save();g.scale(s,s);g.translate(0,-40);
  // the T-BOX mark (same paths as brand.js, 40x40) drawn 240px wide, then the wordmark
  g.save();g.translate(-120,-200);g.scale(6,6);const gr=g.createLinearGradient(0,0,40,40);gr.addColorStop(0,'#ecd389');gr.addColorStop(.5,'#c79e42');gr.addColorStop(1,'#9b7427');
  g.fillStyle=gr;g.fill(new Path2D('M4 3.5h10.2q5.8 5.6 11.6 0H36V37H4z'));g.fillStyle='#141210';g.fill(new Path2D('M14.2 3.5q5.8 5.6 11.6 0q-5.8 3.6-11.6 0z'));
  g.strokeStyle='#7d5c1b';g.lineWidth=1;g.lineJoin='round';g.stroke(new Path2D('M10.6 15.2l5.6-2.8q3.8 2.6 7.6 0l5.6 2.8 3.4 4.3-3.1 2.3-2.6-1.7V31H14.9V20.1l-2.6 1.7-3.1-2.3z'));
  g.fill(new Path2D('M15.6 16.6h8.8v4.6h-2.6v8.3h-3.6v-8.3h-2.6z'));g.restore();
  g.fillStyle=d.c;g.direction='ltr';g.font=`italic 700 96px "Playfair Display", Georgia, serif`;g.fillText('T-BOX',0,110);
  g.font=`600 26px ${F}`;g.fillText(d.sub.split('').join(' '),0,175);g.restore()}
 else if(k==='lotus'){const s=w/520;g.save();g.scale(s,s);g.translate(0,-30);const pet=(rx,ry,a)=>{g.save();g.rotate(a);g.beginPath();g.moveTo(0,40);g.bezierCurveTo(-rx,-10,-rx*.6,-ry,0,-ry-20);g.bezierCurveTo(rx*.6,-ry,rx,-10,0,40);g.fill();g.restore()};
  g.globalAlpha=.55;pet(70,150,-.9);pet(70,150,.9);g.globalAlpha=.8;pet(75,170,-.45);pet(75,170,.45);g.globalAlpha=1;pet(80,190,0);
  g.font=`700 84px ${F}`;g.fillText('L O T U S',0,150);g.font=`600 30px ${F}`;g.fillText(d.k==='brand'?'ELEGANCE & SIMPLICITY':d.sub,0,205);g.restore()}
 else if(d.k==='stack'){const px=fit(d.t,w,w*.32,900);g.fillText(d.t,0,-w*.07);g.fillStyle=d.c2;g.fillRect(-w*.3,w*.1,w*.6,Math.max(2,w*.012));sp(d.sub,w*.19,w*.8,Math.max(12,px*.22),d.c2)}
 else if(d.k==='badge'){const R=w*.42;g.lineWidth=w*.022;g.beginPath();g.arc(0,0,R,0,7);g.stroke();g.lineWidth=w*.008;g.beginPath();g.arc(0,0,R*.86,0,7);g.stroke();
  fit(d.t,R*1.4,R*.5,900);g.fillText(d.t,0,-R*.08);sp(d.sub,R*.45,R*1.2,R*.12,d.c2);g.beginPath();g.arc(-R*.55,-R*.5,R*.035,0,7);g.arc(R*.55,-R*.5,R*.035,0,7);g.fill()}
 else if(d.k==='sunset'){const R=w*.34,cy=-w*.1;g.save();g.beginPath();g.arc(0,cy,R,0,7);g.clip();g.fillStyle=d.c2;g.fillRect(-R,cy-R,2*R,2*R);g.globalCompositeOperation='destination-out';for(let i=0;i<6;i++)g.fillRect(-R,cy+R*.1+i*R*.16,2*R,R*.03+i*R*.014);g.restore();
  g.fillStyle=d.c;fit(d.t,w*.95,w*.26,900);g.fillText(d.t,0,cy+R*.95);sp(d.sub,cy+R*1.5,w*.8,w*.06,d.c2)}
 g.restore();
}
export const loadImg=src=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=src});
// shrink an uploaded image to a dataURL that fits in localStorage / a poll
export function shrink(img,max=512){const r=Math.min(1,max/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=Math.round(img.width*r);c.height=Math.round(img.height*r);c.getContext('2d').drawImage(img,0,0,c.width,c.height);return c.toDataURL('image/png')}

// the print of one side of a saved design, as a canvas (null = nothing printed there)
export function sideArt(rec,side){const i=rec[side],src=rec[side+'Src'];if(src){const d={k:'img',img:imgCache(src)};return d}return i>=0&&DES[i]?DES[i]:null}
const IMGS={};const imgCache=src=>{if(!IMGS[src]){const i=new Image();i.src=src;IMGS[src]=i}return IMGS[src]};
export const ready=rec=>Promise.all(['front','back'].map(s=>rec[s+'Src']?new Promise(ok=>{const i=imgCache(rec[s+'Src']);i.complete?ok():(i.onload=i.onerror=ok)}):0));
export function printCanvas(rec,side,size=512){const c=document.createElement('canvas');c.width=c.height=size;drawDesign(c,sideArt(rec,side),1);return c}

// flat 2D mockup of a design: used for thumbnails, polls and the game lobby
export function mockup(rec,{w=320,h=320,side='front',bg=null}={}){
 const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');
 if(bg){g.fillStyle=bg;g.fillRect(0,0,w,h)}
 const f=FITS[rec.fit]||FITS[0],col=(COLS[rec.col]||COLS[0])[1],s=Math.min(w/50,h/42)*.92;
 g.save();g.translate(w/2-24*s,h/2-20*s);g.scale(s,s);if(side==='back'){g.translate(48,0);g.scale(-1,1)}
 const p=new Path2D(SIL[f.k].split('M').filter(Boolean)[0].replace(/^/,'M'));
 g.fillStyle=col;g.fill(p);
 const L=lum(col);g.lineWidth=.5;g.strokeStyle=L>.35?'#0003':'#fff3';g.stroke(p);
 // soft fold shading
 const gr=g.createLinearGradient(10,0,38,0);gr.addColorStop(0,'#0000');gr.addColorStop(.5,L>.35?'#fff2':'#fff1');gr.addColorStop(1,'#0000');g.fillStyle=gr;g.fill(p);
 if(f.k==='polo'){g.beginPath();g.moveTo(24,8);g.lineTo(24,16);g.stroke()}
 g.restore();
 const art=sideArt(rec,side);if(art){const top={crop:10,hoodie:12,polo:13}[f.k]||10,sz=(f.k==='oversize'?19:17)*s*(rec.ps!=null?[.8,1,1.15,1.35][rec.ps]:1);
  const t=document.createElement('canvas');t.width=t.height=256;drawDesign(t,art,1);g.drawImage(t,w/2-sz/2,h/2-20*s+top*s+(f.k==='hoodie'&&side==='front'?-2*s:0),sz,sz)}
 return c}

// ---------- my designs (localStorage)
const K='lotus-designs',KA='lotus-active-design';
const read=()=>{try{return JSON.parse(localStorage.getItem(K)||'[]')}catch{return []}};
const write=a=>{try{localStorage.setItem(K,JSON.stringify(a));return true}catch{return false}};
export const uid=()=>Math.random().toString(36).slice(2,8)+Date.now().toString(36).slice(-4);
export const designs={
 list:read,
 get:id=>read().find(x=>x.id===id)||null,
 save(rec){const a=read(),i=a.findIndex(x=>x.id===rec.id);rec.at=Date.now();if(i>=0)a[i]=rec;else a.unshift(rec);
  while(a.length>12)a.pop();if(!write(a)){a.forEach(x=>delete x.thumb);write(a)}return rec},
 remove(id){write(read().filter(x=>x.id!==id));if(localStorage.getItem(KA)===id)localStorage.removeItem(KA)},
 active(){const id=localStorage.getItem(KA);return (id&&designs.get(id))||null},
 setActive(id){id?localStorage.setItem(KA,id):localStorage.removeItem(KA)}};
export const label=rec=>`${(FITS[rec.fit]||FITS[0]).n} · ${(COLS[rec.col]||COLS[0])[0]}`;

// ---------- polls: compact URL payload for the demo (the real backend stores polls server-side)
const b64u={enc:s=>btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),
 dec:s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)))};
export function encodePoll(p){return b64u.enc(JSON.stringify({v:1,id:p.id,q:p.q,by:p.by||'',d:p.d.map(x=>[x.fit,x.col,x.front,x.back,x.ps??1,x.name||''])}))}
export function decodePoll(s){try{const o=JSON.parse(b64u.dec(s));if(o.v!==1||!Array.isArray(o.d)||!o.d.length||o.d.length>4)return null;
 const n=(v,max)=>Number.isInteger(v)&&v>=-2&&v<max?v:0;
 return {id:String(o.id||'').slice(0,16).replace(/[^a-z0-9]/gi,''),q:String(o.q||'').slice(0,80),by:String(o.by||'').slice(0,24),
  d:o.d.map(a=>({fit:n(a[0],FITS.length),col:n(a[1],COLS.length),front:n(a[2],PRESETS),back:n(a[3],PRESETS),ps:n(a[4],4),name:String(a[5]||'').slice(0,30)}))}}catch{return null}}
// API base: <meta name="lotus-api" content="https://api.lotus..."> turns on the real backend; empty = demo mode
export const API=(document.querySelector('meta[name=lotus-api]')?.content||'').replace(/\/$/,'');
