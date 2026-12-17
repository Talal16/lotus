// Brand themes for every demo page. Load it in <head> (classic script, before the body) so there is no flash.
// T-BOX · تي بوكس is the main brand: the pages are written as T-BOX and this file gives them the T-BOX look.
// LOTUS (the old name) stays as an alternate theme: ?brand=lotus (remembered on this device) or the switch in the header.
(function(){
 const MARK_LOTUS='<svg width="28" height="22" viewBox="0 0 34 26" aria-hidden="true"><path d="M17 2C13 8 13 16 17 24C21 16 21 8 17 2Z" fill="var(--acc,#c9a24a)"/><path d="M17 24C11 20 6 15 3 8C10 9 15 14 17 24Z" fill="var(--acc,#c9a24a)" opacity=".6"/><path d="M17 24C23 20 28 15 31 8C24 9 19 14 17 24Z" fill="var(--acc,#c9a24a)" opacity=".6"/></svg>';
 // T-BOX: a gold box shaped like a folded tee, a tee inside it, a black T in the middle
 const MARK_TBOX=id=>`<svg viewBox="0 0 40 40" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ecd389"/><stop offset=".5" stop-color="#c79e42"/><stop offset="1" stop-color="#9b7427"/></linearGradient></defs>
  <path d="M4 3.5h10.2q5.8 5.6 11.6 0H36V37H4z" fill="url(#${id})"/><path d="M14.2 3.5q5.8 5.6 11.6 0q-5.8 3.6-11.6 0z" fill="#141210"/>
  <path d="M10.6 15.2l5.6-2.8q3.8 2.6 7.6 0l5.6 2.8 3.4 4.3-3.1 2.3-2.6-1.7V31H14.9V20.1l-2.6 1.7-3.1-2.3z" fill="none" stroke="#7d5c1b" stroke-width="1" stroke-linejoin="round"/>
  <path d="M15.6 16.6h8.8v4.6h-2.6v8.3h-3.6v-8.3h-2.6z" fill="#141210"/></svg>`;
 const BRANDS={
  lotus:{key:'lotus',name:'LOTUS',ar:'لوتس',tag:'صمّم تيشيرتك',hashtag:'#صممها_مع_لوتس',spaced:'L O T U S',gold:'#d6aa55',mark:()=>MARK_LOTUS},
  tbox:{key:'tbox',name:'T-BOX',ar:'تي بوكس',tag:'t.shirt dream box',hashtag:'#صممها_مع_تي_بوكس',spaced:'T - B O X',gold:'#d4af5a',mark:MARK_TBOX}};
 const q=new URLSearchParams(location.search).get('brand');
 if(q&&BRANDS[q])try{localStorage.setItem('lotus-brand',q)}catch(e){}
 let key='tbox';try{key=localStorage.getItem('lotus-brand')||'tbox'}catch(e){}
 const B=BRANDS[key]||BRANDS.tbox;window.BRAND=B;window.BRANDS=BRANDS;
 const root=document.documentElement;root.dataset.brand=B.key;if(/play\.html$/.test(location.pathname))root.dataset.page='game';
 const TB=B.key==='tbox';

 // ---------- T-BOX look: cream paper, brushed gold, black (LOTUS uses the pages' own palette)
 if(TB){
 const css=`
 @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@1,600;1,700&family=Aref+Ruqaa:wght@700&display=swap');
 :root[data-brand=tbox]:not([data-page=game]){--bg:light-dark(#f3ece1,#0e0d0b);--card:light-dark(#fffaf2,#171512);--ink:light-dark(#141210,#f3ece1);--mute:light-dark(#6b604f,#b5a891);
  --line:light-dark(#e4d9c6,#2c2720);--acc:light-dark(#86661c,#d4af5a);--onacc:light-dark(#fffaf2,#141210);--stage:light-dark(#ebe2d3,#13110e);--soft:light-dark(#f0e7d8,#201c17);
  --hot:#b8902f;--goldg:linear-gradient(135deg,#ecd389 0%,#c79e42 52%,#a07a2a 100%)}
 [data-brand=tbox] body{background-image:radial-gradient(120% 60% at 50% 0%,light-dark(#fbf6ec,#16140f),transparent 70%)}
 [data-brand=tbox] .logo{gap:10px!important;letter-spacing:0!important;text-decoration:none;color:var(--ink)}
 [data-brand=tbox] .bmark{display:block;width:30px;height:30px;flex:none;filter:drop-shadow(0 1px 1px #0003)}.bmark svg{width:100%;height:100%;display:block}
 [data-brand=tbox] .bword{display:flex;flex-direction:column;align-items:flex-start;line-height:1;direction:ltr}
 [data-brand=tbox] .bword b{font:italic 700 22px/1 'Playfair Display',Georgia,serif;letter-spacing:.02em;color:var(--ink)}
 [data-brand=tbox] .bword i{font:700 15px/1.2 'Aref Ruqaa','IBM Plex Sans Arabic',serif;font-style:normal;color:var(--acc);direction:rtl;margin-top:2px}
 [data-page=game][data-brand=tbox] .bword b{color:#f3e2b0}[data-page=game][data-brand=tbox] .bword i{color:#d4af5a}
 @media(max-width:640px){.brandsw .bl{display:none}[data-brand=tbox] header .bword b{font-size:19px}[data-brand=tbox] header .bmark{width:26px;height:26px}}
 [data-brand=tbox] .btn.acc,[data-brand=tbox] .btn.hot,[data-brand=tbox] .cta-top,[data-brand=tbox] .team.play,[data-brand=tbox] .dice,[data-brand=tbox] .go,[data-brand=tbox] .lvl{background:var(--goldg)!important;color:#141210!important;border-color:transparent!important}
 [data-brand=tbox] .dice{box-shadow:0 4px 14px #9b742755!important}
 [data-brand=tbox] .chip[aria-pressed=true],[data-brand=tbox] .seg button[aria-pressed=true]{background:#141210;color:#f3ece1;border-color:#141210}
 [data-brand=tbox] .tile[aria-pressed=true]{box-shadow:0 0 0 3px #c79e42}
 [data-brand=tbox] .gbar,[data-brand=tbox] .hero,[data-brand=tbox] .sec.big[style]{background:linear-gradient(110deg,light-dark(#fbf3e2,#1d1912),light-dark(#f1e3c4,#231d13))!important;box-shadow:inset 0 0 0 1px light-dark(#e2cf9f,#3a3020)!important}
 [data-brand=tbox] .xp .bar i,[data-brand=tbox] .row.win .track i{background:var(--goldg)!important}
 [data-brand=tbox] #scoreArc{stroke:#b8902f}[data-brand=tbox] .xpop{color:#a07a2a}
 [data-brand=tbox] .card.fav{box-shadow:0 0 0 3px #c79e42,0 10px 30px #9b742733!important}[data-brand=tbox] .card.fav .favb{background:#141210!important;color:#f3d98f!important}
 [data-brand=tbox] .drail button[aria-pressed=true]{box-shadow:0 0 0 3px #d4af5a}
 [data-brand=tbox] .brandsw{background:#141210;color:#e8cc7f;border-color:#141210}
 `;
 const st=document.createElement('style');st.id='brand-css';st.textContent=css;(document.head||root).appendChild(st);
 // favicon
 const fav=document.createElement('link');fav.rel='icon';fav.href='data:image/svg+xml,'+encodeURIComponent(MARK_TBOX('f').replace('aria-hidden="true"','xmlns="http://www.w3.org/2000/svg"'));(document.head||root).appendChild(fav);
 const meta=document.querySelector('meta[name=theme-color]');if(meta)meta.content='#141210';
 }

 // ---------- words: the pages say T-BOX / تي بوكس; LOTUS swaps them back (and T-BOX swaps any old LOTUS text, e.g. saved designs)
 const swap=TB?(t=>t.replace(/L O T U S/g,B.spaced).replace(/LOTUS/g,B.name).replace(/#صممها_مع_لوتس/g,B.hashtag).replace(/لوتس/g,B.ar))
  :(t=>t.replace(/T - B O X/g,B.spaced).replace(/T-BOX/g,B.name).replace(/#صممها_مع_تي_بوكس/g,B.hashtag).replace(/تي بوكس/g,B.ar));
 const RX=TB?/LOTUS|لوتس|L O T U S/:/T-BOX|تي بوكس|T - B O X/;
 const skip=n=>{const p=n.parentElement;return !p||/^(SCRIPT|STYLE|TEXTAREA)$/.test(p.tagName)||p.closest('[data-keep-brand],.bword')};
 const fixText=n=>{if(n.nodeType===3){if(!skip(n)&&RX.test(n.data)){const v=swap(n.data);if(v!==n.data)n.data=v}return}
  if(n.nodeType!==1)return;const w=document.createTreeWalker(n,NodeFilter.SHOW_TEXT);let t;while(t=w.nextNode())fixText(t);
  for(const a of ['aria-label','title','placeholder','alt'])n.querySelectorAll?.(`[${a}]`).forEach(e=>{const v=e.getAttribute(a);if(RX.test(v))e.setAttribute(a,swap(v))})};
 let mk=0;
 // logos are written as plain "T-BOX …": add the mark + wordmark (T-BOX) or the lotus mark + LOTUS
 function fixLogos(scope){(scope.querySelectorAll?scope:document).querySelectorAll('.logo:not([data-branded])').forEach(l=>{l.dataset.branded='1';
   [...l.childNodes].forEach(c=>{if(c.nodeName.toLowerCase()==='svg')c.remove();else if(c.nodeType===3&&/T-BOX|LOTUS/.test(c.data)){const rest=c.data.replace(/T-BOX|LOTUS/,'').trim();
     const w=document.createElement('span');w.className='bword';w.setAttribute('data-keep-brand','');w.innerHTML=TB?`<b>${B.name}</b><i>${B.ar}</i>`:B.name;l.insertBefore(w,c);c.data=rest?' '+rest+' ':''}});
   const m=document.createElement('span');m.className='bmark';m.innerHTML=B.mark('bm'+(mk++));if(!TB)m.style.cssText='display:inline-flex;width:28px;height:22px;margin-inline-end:6px;vertical-align:middle';l.prepend(m)})}
 function all(){fixLogos(document);fixText(document.body);document.title=swap(document.title)}
 const mo=new MutationObserver(ms=>{for(const m of ms){if(m.type==='characterData')fixText(m.target);else m.addedNodes.forEach(n=>{fixText(n);if(n.nodeType===1)fixLogos(n.parentNode||document)})}
  if(RX.test(document.title))document.title=swap(document.title)});
 const start=()=>{all();mo.observe(document.documentElement,{subtree:true,childList:true,characterData:true})};
 document.readyState==='loading'?document.addEventListener('DOMContentLoaded',start):start();
})();
// ---------- brand switch in the page header (both brands)
(function(){const st=document.createElement('style');st.textContent='@media(max-width:640px){.brandsw .bl{display:none}}';(document.head||document.documentElement).appendChild(st);
 const add=()=>{const h=document.querySelector('header');if(!h||h.querySelector('.brandsw'))return;
 const other=window.BRAND.key==='tbox'?window.BRANDS.lotus:window.BRANDS.tbox;
 const b=document.createElement('button');b.className='brandsw';b.type='button';b.innerHTML='🎨<span class="bl"> '+other.name+'</span>';b.setAttribute('aria-label','جرّب تصميم '+other.ar);b.title='جرّب تصميم '+other.ar;b.setAttribute('data-keep-brand','');
 b.style.cssText='font:600 12px/1 "IBM Plex Sans Arabic",system-ui;padding:7px 10px;border-radius:999px;border:1px solid var(--line);background:var(--card);color:var(--ink);cursor:pointer;white-space:nowrap';
 b.onclick=()=>{try{localStorage.setItem('lotus-brand',other.key)}catch(e){}const u=new URL(location.href);u.searchParams.delete('brand');location.href=u.href};
 const before=h.querySelector('.team, .cta-top, #toTry');before?before.before(b):h.append(b)};
 document.readyState==='loading'?document.addEventListener('DOMContentLoaded',add):add()})();
