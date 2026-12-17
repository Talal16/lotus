// Preview card shown inside the chat (ChatGPT Apps SDK "skybridge" widget / MCP Apps UI resource).
// It draws the garment with the user's print from the tool's structuredContent; no network access needed.
export const WIDGET_URI = 'ui://lotus/preview-v1.html';          // ChatGPT (text/html+skybridge)
export const APP_URI = 'ui://lotus/app-preview-v1.html';        // MCP Apps hosts (text/html;profile=mcp-app)

export const WIDGET_HTML = /* html */ `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{color-scheme:light dark;--bg:light-dark(#fbf9f5,#1f1d1a);--card:light-dark(#fff,#2a2824);--ink:light-dark(#1d1b18,#f1ede6);--mute:light-dark(#6c665d,#b3aca1);--line:light-dark(#e7e1d6,#3b3833);--acc:#8a6a1c}
*{box-sizing:border-box}body{margin:0;font:14px/1.5 system-ui,"Cairo",sans-serif;background:var(--bg);color:var(--ink)}
.w{display:flex;gap:14px;padding:14px;align-items:center;flex-wrap:wrap}
.views{display:flex;gap:8px}.v{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:6px;text-align:center;font-size:12px;color:var(--mute)}
.v svg{display:block;width:150px;height:160px}
.info{flex:1;min-width:180px}.t{font-weight:700;font-size:16px}.row{display:flex;justify-content:space-between;gap:12px;border-bottom:1px dashed var(--line);padding:3px 0}
.tot{font-weight:800;font-size:18px}.pill{display:inline-block;padding:2px 10px;border-radius:999px;background:color-mix(in srgb,var(--acc) 15%,transparent);color:var(--acc);font-weight:700;font-size:12px}
.steps{display:flex;gap:4px;margin-top:8px}.steps i{flex:1;height:6px;border-radius:3px;background:var(--line)}.steps i.on{background:var(--acc)}
.logo{font-weight:800;letter-spacing:.3em;font-size:12px;color:var(--acc)}
</style></head><body><div class="w" id="app"><div class="logo">T-BOX · تي بوكس</div></div>
<script>
(()=>{
const SHIRT={regular:'M40 20 L62 12 Q75 22 88 12 L110 20 L135 45 L118 62 L108 54 L108 150 L42 150 L42 54 L32 62 L15 45Z',
 hoodie:'M40 22 L60 12 Q75 4 90 12 L110 22 L140 110 L126 116 L108 64 L108 150 L42 150 L42 64 L24 116 L10 110Z',
 longsleeve:'M40 20 L62 12 Q75 22 88 12 L110 20 L140 110 L126 116 L108 60 L108 150 L42 150 L42 60 L24 116 L10 110Z'};
SHIRT.oversize=SHIRT.regular;SHIRT.slim=SHIRT.regular;SHIRT.polo=SHIRT.regular;SHIRT.crop='M40 20 L62 12 Q75 22 88 12 L110 20 L135 45 L118 62 L108 54 L108 118 L42 118 L42 54 L32 62 L15 45Z';
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function view(d,side){const L=(d.layers||[]).find(l=>l.side===side);const sz={S:.45,M:.75,L:1}[L?.print_size||'M'];
 let art='';if(L){if(L.image_url)art='<image href="'+esc(L.image_url)+'" x="'+(75-30*sz)+'" y="'+(62)+'" width="'+60*sz+'" height="'+60*sz+'" preserveAspectRatio="xMidYMid meet"/>';
 else art='<text data-max="'+(28+34*sz)+'" x="75" y="'+(80+10*sz)+'" text-anchor="middle" font-family="'+esc(L.font||'Cairo')+'" font-weight="800" font-size="'+Math.min(9+14*sz,(52*sz+10)/Math.max(1,String(L.text).length)*1.9).toFixed(1)+'" fill="'+esc(L.color||'#111')+'" style="unicode-bidi:plaintext">'+esc(L.text)+'</text>'}
 return '<div class="v"><svg viewBox="0 0 150 160" style="direction:ltr"><path d="'+(SHIRT[d.fit]||SHIRT.regular)+'" fill="'+esc(d.color_hex||'#eee')+'" stroke="#0003"/>'+art+'</svg>'+(side==='front'?'الأمام':'الضهر')+'</div>'}
const ORDER=['confirmed','printing','quality_check','ready_to_ship','shipped','out_for_delivery','delivered'];
function render(o){if(!o)return;const app=document.getElementById('app');let h='';
 const d=o.design||(o.order&&o.order.designs&&o.order.designs[0]);
 if(d)h+='<div class="views">'+view(d,'front')+view(d,'back')+'</div>';
 h+='<div class="info">';
 if(o.order){const r=o.order;const i=Math.max(0,ORDER.indexOf(r.status));h+='<div class="t">'+esc(r.id)+' <span class="pill">'+esc(r.status_ar)+'</span></div>'+(r.courier?'<div>'+esc(r.courier.name)+' · '+esc(r.courier.awb)+'</div>':'')+'<div class="steps">'+ORDER.map((s,k)=>'<i class="'+(k<=i&&ORDER.includes(r.status)?'on':'')+'"></i>').join('')+'</div>';if(r.quote)h+='<div class="row tot"><span>الإجمالي</span><span>'+r.quote.total+' ج.م</span></div>'}
 else if(o.quote){const q=o.quote;h+=q.lines.map(l=>'<div class="row"><span>'+esc(l.label)+' · '+esc(l.size)+' × '+l.qty+'</span><span>'+l.total+'</span></div>').join('')+(q.discount?'<div class="row"><span>خصم</span><span>-'+q.discount+'</span></div>':'')+'<div class="row"><span>الشحن ('+esc(q.eta_days)+' يوم)</span><span>'+q.shipping+'</span></div>'+(q.cod_fee?'<div class="row"><span>رسوم الدفع عند الاستلام</span><span>'+q.cod_fee+'</span></div>':'')+'<div class="row tot"><span>الإجمالي</span><span>'+q.total+' ج.م</span></div>'}
 else if(d)h+='<div class="t">'+esc(d.fit_name)+' · '+esc(d.color_name)+'</div><div style="color:var(--mute)">'+esc(d.id)+'</div>';
 app.innerHTML=h+'</div>';fit()}
// shrink long text to the print area and centre it by its measured box (bidi-safe)
function fit(){document.querySelectorAll('text[data-max]').forEach(t=>{const max=+t.dataset.max;let b=t.getBBox();if(b.width>max){t.setAttribute('font-size',(+t.getAttribute('font-size')*max/b.width).toFixed(1));b=t.getBBox()}t.setAttribute('x',(+t.getAttribute('x')+75-(b.x+b.width/2)).toFixed(1))})}
// ChatGPT Apps SDK
if(window.openai){render(window.openai.toolOutput);window.addEventListener('openai:set_globals',e=>render(e.detail?.globals?.toolOutput??window.openai.toolOutput))}
// MCP Apps (Claude and other hosts): JSON-RPC over postMessage
let rid=1;const rpc=(method,params)=>parent.postMessage({jsonrpc:'2.0',id:rid++,method,params},'*');
window.addEventListener('message',e=>{const m=e.data;if(!m||m.jsonrpc!=='2.0')return;if(m.method==='ui/notifications/tool-result')render(m.params?.structuredContent)});
if(!window.openai&&parent!==window){rpc('ui/initialize',{appInfo:{name:'lotus-preview',version:'1.0.0'},appCapabilities:{},protocolVersion:'2026-01-26'});parent.postMessage({jsonrpc:'2.0',method:'ui/notifications/initialized',params:{}},'*')}
})();
</script></body></html>`;
