// TikTok Pixel (browser) + relay to our server's Events API, with the same event_id so TikTok counts once.
// Nothing loads or leaves the page until the visitor agrees. Config in the page's <head>:
//   <meta name="lotus-tiktok-pixel" content="PIXEL_ID">   <meta name="lotus-api" content="https://api...">
// Add ?track=debug to any page to see the events in a small panel (works in the demo with no pixel).
const meta=n=>(document.querySelector(`meta[name="${n}"]`)?.content||'').trim();
const PIXEL=meta('lotus-tiktok-pixel'),API=meta('lotus-api').replace(/\/$/,'');
const DEBUG=new URLSearchParams(location.search).get('track')==='debug';
const CK='lotus-consent';
export const log=window.__lotusEvents=window.__lotusEvents||[];

// TikTok click id from an ad (?ttclid=...), kept 7 days so a later purchase is attributed
{const t=new URLSearchParams(location.search).get('ttclid');if(t)localStorage.setItem('lotus-ttclid',JSON.stringify({t:t.slice(0,200),at:Date.now()}))}
const ttclid=()=>{try{const o=JSON.parse(localStorage.getItem('lotus-ttclid')||'null');return o&&Date.now()-o.at<7*864e5?o.t:undefined}catch{return undefined}};
const ttp=()=>document.cookie.match(/(?:^|; )_ttp=([^;]+)/)?.[1];
export const consent=()=>localStorage.getItem(CK);
const eid=()=>'ev_'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);

let loaded=false;
function loadPixel(){if(loaded||!PIXEL)return;loaded=true;
 // stub queue, same contract as TikTok's base code; replace with the snippet from Events Manager at go-live if it differs
 const ttq=window.ttq=window.ttq||[];ttq.methods=['page','track','identify','instances','debug','on','off','once','ready','alias','group','enableCookie','disableCookie','holdConsent','revokeConsent','grantConsent'];
 ttq.setAndDefer=(t,e)=>{t[e]=function(){t.push([e].concat([].slice.call(arguments)))}};ttq.methods.forEach(m=>ttq.setAndDefer(ttq,m));
 const s=document.createElement('script');s.async=true;s.src='https://analytics.tiktok.com/i18n/pixel/events.js?sdkid='+encodeURIComponent(PIXEL)+'&lib=ttq';document.head.append(s);
 ttq._i=ttq._i||{};ttq._i[PIXEL]=[];ttq._t={[PIXEL]:+new Date};ttq.page()}

/** Track an event. Returns its event_id (reuse it if the server sends the same event). */
export function track(event,properties={},{eventId}={}){
 const id=eventId||eid(),rec={event,properties,event_id:id,at:new Date().toISOString(),sent:consent()==='yes'?[]:['held: no consent']};
 log.push(rec);
 if(consent()==='yes'){
  if(PIXEL){loadPixel();window.ttq.track(event,properties,{event_id:id});rec.sent.push('pixel')}
  if(API&&!['PlaceAnOrder','CompletePayment'].includes(event)){ // orders go server→TikTok from the backend
   const body=JSON.stringify({consent:true,event,event_id:id,properties,page:{url:location.href.split('#')[0],referrer:document.referrer||undefined},ttclid:ttclid(),ttp:ttp()});
   (navigator.sendBeacon&&navigator.sendBeacon(API+'/api/events',new Blob([body],{type:'text/plain'})))||fetch(API+'/api/events',{method:'POST',body,keepalive:true}).catch(()=>{});rec.sent.push('server')}
  if(!PIXEL&&!API)rec.sent.push('demo: not configured')}
 paint();return id}

/** After checkout: hashed contact details for better ad matching (hashing happens here, raw values never go to TikTok). */
export async function identify({phone,email}={}){if(consent()!=='yes'||!PIXEL)return;
 const h=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(b=>b.toString(16).padStart(2,'0')).join('');
 let d=(phone||'').replace(/\D/g,'');if(d.startsWith('01')&&d.length===11)d='20'+d.slice(1);
 const o={};if(/^201\d{9}$/.test(d))o.phone_number=await h('+'+d);if(email&&/@/.test(email))o.email=await h(email.trim().toLowerCase());
 loadPixel();window.ttq.identify(o)}

// ---------- consent banner (only when tracking is configured, or in debug)
function banner(){if(consent()||(!PIXEL&&!API&&!DEBUG))return;
 const b=document.createElement('div');b.setAttribute('role','dialog');b.setAttribute('aria-label','الكوكيز');
 b.style.cssText='position:fixed;inset-inline:12px;bottom:12px;z-index:50;max-width:520px;margin-inline:auto;background:#15130f;color:#f3efe8;border-radius:16px;padding:14px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;font:14px/1.5 "IBM Plex Sans Arabic",system-ui;box-shadow:0 10px 30px #0006';
 b.innerHTML='<span style="flex:1 1 240px">بنستخدم كوكيز تيك توك عشان نعرف الإعلانات اللي جابتك وتشوف عروض تهمّك. موافق؟</span><button data-c="no" style="border:0;border-radius:10px;padding:10px 14px;background:#2c2a26;color:#f3efe8;font:inherit;font-weight:700">لا شكرًا</button><button data-c="yes" style="border:0;border-radius:10px;padding:10px 14px;background:linear-gradient(90deg,#f0b54a,#e0602d);color:#1b120a;font:inherit;font-weight:700">موافق</button>';
 b.onclick=e=>{const c=e.target.closest('[data-c]')?.dataset.c;if(!c)return;localStorage.setItem(CK,c);b.remove();
  if(c==='yes'){loadPixel();const held=log.filter(r=>r.sent[0]==='held: no consent');for(const r of held)log.splice(log.indexOf(r),1);for(const r of held)track(r.event,r.properties,{eventId:r.event_id})}paint()};
 document.body.append(b)}
// ---------- debug panel
let panel=null;
function paint(){if(!DEBUG)return;if(!panel){panel=document.createElement('pre');panel.style.cssText='position:fixed;top:70px;inset-inline-start:8px;z-index:60;max-width:300px;max-height:40vh;overflow:auto;margin:0;padding:8px;border-radius:10px;background:#000c;color:#c6ff00;font:11px/1.4 ui-monospace,monospace;direction:ltr;text-align:left;pointer-events:none';document.body.append(panel)}
 panel.textContent='TikTok events ('+(PIXEL?'pixel '+PIXEL:'no pixel')+(API?' + server':'')+', consent: '+(consent()||'?')+')\n'+log.slice(-12).map(r=>`${r.event} ${r.properties.value!=null?r.properties.value+' EGP ':''}[${r.sent.join(',')}]`).join('\n')}
if(document.readyState==='loading')addEventListener('DOMContentLoaded',()=>{banner();paint()});else{banner();paint()}
