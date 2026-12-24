// Lobby, coupon and result screens. three.js and the arena are only loaded when the player starts a match.
import { get } from '/js/api.js';
import { t, nf, pctText, dateText, clock, EN, applyLang, PAINTS } from './strings.js';
import * as coupon from './coupon.js';
import { readShirt, paintLobby, printCanvases } from './shirt.js';
import { isMuted, toggleMute, unlock, sleep } from './audio.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const show = (id, v) => { $(id).hidden = !v; };
const mq = (q) => matchMedia(q).matches, TOUCH = mq('(pointer:coarse)') || (navigator.maxTouchPoints > 0 && !mq('(hover:hover)')), REDUCED = mq('(prefers-reduced-motion:reduce)');
const msgOf = (e, k) => (!EN && e?.status >= 400 && e.message) || t(k);   // server messages are Arabic

applyLang(); if (TOUCH) document.body.classList.add('touch');
$('help').textContent = t(TOUCH ? 'helpT' : 'helpM');

let paint = PAINTS[0][0], info = null, shirt = readShirt(null), arena = null, input = null, engine = null, match = null, mode = 'fun', state = 'lobby', busy = false;
try { const p = localStorage.getItem('tbox-game-paint'); if (PAINTS.some((x) => x[0] === p)) paint = p; } catch {}

// ---- lobby
for (const [hex, ar, en] of PAINTS) {
  const b = el('button', { type: 'button' }); b.style.setProperty('--c', hex); b.setAttribute('aria-label', EN ? en : ar); b.setAttribute('aria-pressed', hex === paint);
  b.onclick = () => { paint = hex; try { localStorage.setItem('tbox-game-paint', hex); } catch {} for (const x of $('colors').children) x.setAttribute('aria-pressed', x === b); };
  $('colors').append(b);
}
get('/catalog').catch(() => null).then((c) => { shirt = readShirt(c); $('shirtN').textContent = t(shirt.sides ? 'shirtDraft' : 'shirtPlain'); return paintLobby($('shirtC'), shirt); });

/** 'coupon' = a win counts; anything else = the match is for fun, for that reason. */
const offerMode = () => (!info ? 'offline' : !info.enabled ? 'off' : !info.signed_in ? 'guest' : info.reason === 'limit' || info.coupons_left === 0 ? 'limit' : info.attempts_left === 0 ? 'none' : 'coupon');
function paintOffer() {
  const box = $('offer'), m = offerMode(), head = () => el('b', { textContent: t('offer', pctText(info.pct)) }), p = (s) => el('p', { textContent: s });
  box.replaceChildren(...({
    offline: () => [p(t('offerFail')), el('button', { type: 'button', className: 'lnk', textContent: t('retry'), onclick: loadInfo })],
    off: () => [p(t('off'))], guest: () => [head(), p(t('signin')), el('a', { className: 'lnk', href: '/#/account', textContent: t('signinGo') })],
    none: () => [head(), p(t('noAttempts'))], limit: () => [p(t('limit'))],
    coupon: () => [head(), p(info.attempts_left == null ? t('onlyFirst') : t('left', nf(info.attempts_left)))],
  })[m]());
  const mine = (info?.coupons || []).filter((c) => !c.used).slice(0, 5);
  $('mine').replaceChildren(...(mine.length ? [el('p', { className: 'note', textContent: t('mine') }), ...mine.map(couponCard)] : []));
}
async function loadInfo() { try { info = await coupon.info(); } catch { info = null; } paintOffer(); }

function couponCard(c) {
  const code = String(c.code), until = c.expires_at ? dateText(c.expires_at) : '';
  const copy = el('button', { type: 'button', className: 'btn', textContent: t('copy') }), use = el('button', { type: 'button', className: 'btn primary', textContent: t('use') }), codeEl = el('code', { textContent: code });
  copy.onclick = async () => { try { await navigator.clipboard.writeText(code); copy.textContent = t('copied'); setTimeout(() => { copy.textContent = t('copy'); }, 1600); } catch { getSelection().selectAllChildren(codeEl); } };
  use.onclick = () => { try { localStorage.setItem('tbox-coupon', code); } catch {} location.href = '/#/studio'; };
  return el('div', { className: 'coupon' }, el('b', { textContent: t('prize', pctText(c.pct)) }), codeEl, el('span', { className: 'note', textContent: until ? t('until', until) : t('once') }), el('div', { className: 'acts' }, use, copy));
}

// ---- starting
function note(text, ...acts) { $('err').hidden = !text; $('err').replaceChildren(text || '', ...(acts.length ? [el('span', { className: 'acts' }, ...acts)] : [])); if (text) $('err').scrollIntoView({ block: 'nearest' }); }
const act = (k, fn) => el('button', { type: 'button', className: 'btn', textContent: t(k), onclick: fn });
async function play(forFun = false) {
  if (busy) return; busy = true; unlock(); note(''); const b = [$('play'), $('again')]; for (const x of b) { x.disabled = true; x.textContent = t('loading'); }
  try {
    try { await loadArena(); } catch (e) { console.warn('arena', e); toLobby(); return note(t('engineFail')); }
    const prints = await printCanvases(shirt);
    match = null; mode = forFun ? 'fun' : offerMode();
    if (mode === 'coupon') {
      // starting a match closes the previous one on the server, so an unsent win goes first
      if (coupon.pending()) { toLobby(); return void claimSaved(); }
      try { match = await coupon.startMatch(); }
      catch (e) {
        if (e.status >= 400 && e.status < 500) await loadInfo();
        toLobby(); return note(e.status ? msgOf(e, 'startFail') : t('startFail'), act('retry', () => play()), act('noCoupon', () => play(true)));
      }
      if (info?.attempts_left > 0) { info.attempts_left--; paintOffer(); }
    }
    state = 'play'; for (const id of ['lobby', 'head', 'end', 'paused']) show(id, false); show('gl', true); show('hud', true); document.body.classList.add('playing'); scrollTo(0, 0);
    input.set(true); arena.start({ shirtHex: shirt.hex, prints, paint });
    if (document.hidden) pause();
  } finally { busy = false; $('play').disabled = $('again').disabled = false; $('play').textContent = t('play'); $('again').textContent = t('again'); }
}
async function loadArena() {
  if (arena) return;
  const [E, I] = await Promise.all([engine ??= import('./engine.js').catch((e) => { engine = null; throw e; }), import('./input.js')]);
  input ??= I.createInput({ hud: $('hud'), look: $('look'), joyZone: $('joy'), stick: $('stick'), fire: $('fireB'), lockHint: $('lockHint'), touch: TOUCH, onPause: pause, onMute: mute });
  const ui = { alive: $('alive'), kills: $('kills'), zone: $('zone'), mini: $('mini'), feed: $('feed'), msg: $('msg'), hurt: $('hurt'), grey: $('grey'), hp: $('hpF'), sh: $('shF'), weapon: $('wname'), xh: $('xh') };
  arena = E.createArena({ canvas: $('gl'), ui, input: input.state, touch: TOUCH, reduced: REDUCED, onEnd: end, onLost: lostGl });
}

// ---- pause, tab switches, lost graphics
let lost = false, settled = 0;   // settled: the timer that stops drawing behind the result card, then true
function pauseCard() { $('pT').textContent = t(lost ? 'lost' : 'paused'); $('pN').textContent = t(lost ? 'lostN' : 'pausedN'); $('resume').disabled = lost; }
function pause() { if (state !== 'play' || !$('paused').hidden) return; arena.pause(); input.set(false); sleep(); pauseCard(); show('paused', true); $('pT').focus(); }
function resume() { if (lost) return; show('paused', false); unlock(); input.set(true); arena.resume(); }
function lostGl(v) { lost = v; if (state === 'play') { pause(); pauseCard(); } else if (!v) redraw(); }
function redraw() { if (state === 'end' && settled !== true && !lost) arena.resume(); }
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); if (state === 'end') arena.pause(); sleep(); } else redraw(); });
function toLobby() { state = 'lobby'; arena?.pause(); input?.set(false); for (const id of ['gl', 'hud', 'end', 'paused']) show(id, false); show('lobby', true); show('head', true); document.body.classList.remove('playing'); }
function mute() { $('muteB').setAttribute('aria-pressed', !toggleMute()); }

// ---- result
function end({ rank, kills, secs, by }) {
  state = 'end'; input.set(false); show('hud', false); show('end', true); const win = rank === 1;
  $('eRank').textContent = '#' + nf(rank); $('eTitle').textContent = win ? t('win') : by ? t(by.f ? 'loseF' : 'lose', by.name) : t('loseZone');
  $('eStats').textContent = t('stats', nf(kills), clock(secs)); $('eTitle').focus({ preventScroll: true });
  const say = (k) => prize(...(k ? [el('p', { className: 'note', textContent: t(k) })] : []));
  if (!match) say(!win ? '' : mode === 'guest' ? 'prizeGuest' : 'prizeFun');
  else { const p = coupon.finish(match, rank, (info?.coupons || []).map((c) => c.code)); if (p) claimInto(prize, p); else say(rank <= 3 ? 'near' : ''); }
  match = null;
  clearTimeout(settled); settled = setTimeout(() => { settled = true; if (state === 'end') arena.pause(); }, 2500);   // let the confetti land, then stop drawing behind the card
}
const prize = (...n) => $('prize').replaceChildren(...n);
/** Shows the answer for a win in `put`: the coupon, the reason there is none, or a way to try again. */
async function claimInto(put, promise) {
  const p = (s) => el('p', { className: 'note', textContent: s }); put(p(t('getting')));
  try {
    const r = await promise; if (!r) return put();
    put(r.coupon ? couponCard(r.coupon) : p((!EN && typeof r.message === 'string' && r.message) || t(/limit/.test(r.reason || '') ? 'limit' : 'prizeNo'))); loadInfo();   // the win may have used up the limit, and "again" decides from this
  } catch (e) {
    if (e.gone) return put(p(msgOf(e, 'prizeNo')));
    const again = act('retry', () => claimInto(put, coupon.claim()));
    put(p(t(e.status === 401 ? 'prizeSign' : 'prizeFail')), el('div', { className: 'acts' }, e.status === 401 ? el('a', { className: 'btn', href: '/#/account', textContent: t('signinGo') }) : again));
  }
}
let saved = null;   // a win from an earlier visit that never reached the server
function claimSaved() { if (!coupon.pending() || state === 'play') return; if (state === 'end') return claimInto(prize, coupon.claim()); if (!saved) { saved = el('div'); $('offer').before(saved); } claimInto((...n) => saved.replaceChildren(...n), coupon.claim()); }
addEventListener('online', () => { claimSaved(); if (!info) loadInfo(); });

$('play').onclick = () => play(); $('again').onclick = () => play(); $('toLobby').onclick = () => { toLobby(); loadInfo(); };
$('resume').onclick = resume; $('quit').onclick = () => { match = null; toLobby(); loadInfo(); }; $('pauseB').onclick = pause; $('muteB').onclick = mute; $('muteB').setAttribute('aria-pressed', !isMuted());
addEventListener('pageshow', (e) => { if (e.persisted) loadInfo(); });   // back from signing in
loadInfo().then(claimSaved);
