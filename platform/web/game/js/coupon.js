// Talks to /api/game. The server decides everything about coupons; this file only makes sure a win is not lost on a bad connection.
import { get, post } from '/js/api.js';
const KEY = 'tbox-game-win';
const store = { get() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }, set(v) { try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch {} } };
let mem = null;   // private mode: storage may be blocked

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const timed = (p, ms = 12000) => Promise.race([p, wait(ms).then(() => { throw Object.assign(new Error('timeout'), { status: 0, code: 'timeout' }); })]);
/** Worth trying again: no answer, busy, or the server failed. */
export const transient = (e) => !e.status || e.status === 408 || e.status === 429 || e.status >= 500;

export const info = () => timed(get('/game'));
export const startMatch = async () => (await timed(post('/game/matches', {}))).match;
export const pending = () => mem || store.get();

/** Report a finished match. Wins are written down first, so they survive a reload. `had` = coupon codes the player already owned. */
export function finish(match, rank, had = []) {
  if (rank !== 1) { post('/game/matches/finish', { match, rank }).catch(() => {}); return null; }
  mem = { match, had }; store.set(mem);
  return claim();
}
let running = null;
/** Send the saved win. Resolves to the server's answer; throws when it is still pending (or was refused, `gone: true`). */
export function claim(tries = 3) {
  return running ||= (async () => {
    const w = pending(); if (!w) return null;
    for (let i = 0; ; i++) {
      try { const r = await timed(post('/game/matches/finish', { match: w.match, rank: 1 })); mem = null; store.set(null); return r; }
      catch (e) {
        if (transient(e)) { if (i + 1 < tries) { await wait(900 * 3 ** i); continue; } throw e; }
        // our first try did arrive and only its answer was lost: the prize is the coupon we did not have before
        if (e.code === 'match_used') { const c = await info().then((i) => i.coupons.find((x) => !x.used && !(w.had || []).includes(x.code)), () => 0); if (c === 0) throw Object.assign(e, { status: 0 }); mem = null; store.set(null); return { won: true, coupon: c || null }; }
        if (e.status !== 401) { mem = null; store.set(null); e.gone = true; }   // a refusal is final; signed out is not
        throw e;
      }
    }
  })().finally(() => { running = null; });
}
