// Share & vote API: create a poll, vote anonymously, abuse limits, OG page.
process.env.LOTUS_PUBLIC_URL = 'https://lotus.test';
process.env.LOTUS_VOTE_PAGE = 'https://lotus.test/vote.html';
process.env.SHARE_ORIGINS = 'https://shop.lotus.test';
process.env.PORT = '0';
import assert from 'node:assert/strict';
const { app, shares } = await import('../src/http.js');
const { LIMITS } = await import('../src/share.js');
const srv = app.listen(0); await new Promise(r => srv.once('listening', r));
const base = `http://127.0.0.1:${(srv.address() as any).port}`;
let n = 0; const ok = (m: string) => console.log(`✓ ${++n} ${m}`);
const J = (method: string, path: string, body?: unknown, h: Record<string, string> = {}) =>
  fetch(base + path, { method, headers: { 'content-type': 'application/json', ...h }, body: body === undefined ? undefined : JSON.stringify(body) });
const voter = (i: number) => ({ 'x-voter': i.toString(16).padStart(32, 'a') });
const png = 'data:image/png;base64,' + Buffer.from('\x89PNG\r\n\x1a\nfake').toString('base64');

// create
let r = await J('POST', '/api/polls', { question: '', designs: [] }); assert.equal(r.status, 400); ok('rejects empty poll');
r = await J('POST', '/api/polls', { question: 'x', designs: [{ fit: 99, col: 0, front: 0, back: -1 }] }); assert.equal(r.status, 400); ok('rejects out-of-range design');
r = await J('POST', '/api/polls', { question: 'أنهي أحلى؟', by: 'نون', designs: [{ name: 'أ', fit: 0, col: 2, front: 4, back: -1, thumb: png }, { name: 'ب', fit: 1, col: 0, front: 0, back: 1 }] });
assert.equal(r.status, 201); const created = await r.json() as any;
assert.match(created.id, /^[\w-]{8}$/); assert.equal(created.url, `https://lotus.test/p/${created.id}`); assert.ok(created.ownerToken); ok('creates poll ' + created.id);
const id = created.id;

// read
r = await J('GET', `/api/polls/${id}`); let p = await r.json() as any;
assert.equal(p.question, 'أنهي أحلى؟'); assert.equal(p.designs.length, 2); assert.equal(p.results.total, 0); assert.equal(p.myVote, null);
assert.equal(p.designs[0].thumb, `https://lotus.test/api/polls/${id}/thumb/0`); assert.equal(p.designs[1].thumb, undefined); assert.ok(!('ownerHash' in p)); ok('public poll has no owner secret');
r = await fetch(`${base}/api/polls/${id}/thumb/0`); assert.equal(r.headers.get('content-type'), 'image/png'); assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); ok('serves thumbnail');

// vote
r = await J('POST', `/api/polls/${id}/vote`, { fav: 1 }); assert.equal(r.status, 400); ok('needs anonymous voter id');
r = await J('POST', `/api/polls/${id}/vote`, { stars: { 0: 4 } }, voter(1)); assert.equal(r.status, 400); ok('multi-design poll needs a favourite');
r = await J('POST', `/api/polls/${id}/vote`, { fav: 5 }, voter(1)); assert.equal(r.status, 400); ok('rejects favourite out of range');
r = await J('POST', `/api/polls/${id}/vote`, { fav: 1, stars: { 0: 3, 1: 5 }, reaction: 'fire' }, voter(1)); assert.equal(r.status, 200);
p = await r.json(); assert.equal(p.results.total, 1); assert.equal(p.results.designs[1].fav, 1); assert.equal(p.results.designs[1].avg, 5); assert.deepEqual(p.myVote, { fav: 1, stars: { 0: 3, 1: 5 }, react: 'fire' }); ok('anonymous vote counted');
r = await J('POST', `/api/polls/${id}/vote`, { fav: 0, stars: { 0: 4 } }, voter(1)); p = await r.json();
assert.equal(p.results.total, 1); assert.equal(p.results.designs[0].fav, 1); assert.equal(p.results.designs[1].fav, 0); assert.equal(p.results.reactions.fire, undefined); ok('re-vote replaces, one vote per voter');
r = await J('POST', `/api/polls/${id}/vote`, { fav: 1, website: 'http://spam' }, voter(2)); assert.equal(r.status, 202);
p = await (await J('GET', `/api/polls/${id}`)).json(); assert.equal(p.results.total, 1); ok('honeypot accepted but not counted');
r = await J('GET', `/api/polls/${id}`, undefined, voter(1)); p = await r.json(); assert.equal(p.myVote.fav, 0); ok('voter sees own vote');

// per-network cap on distinct voters for one poll
for (let i = 10; i < 10 + LIMITS.votersPerIpPerPoll - 1; i++) assert.equal((await J('POST', `/api/polls/${id}/vote`, { fav: 1 }, voter(i))).status, 200);
r = await J('POST', `/api/polls/${id}/vote`, { fav: 1 }, voter(99)); assert.equal(r.status, 429); ok(`caps voters per network at ${LIMITS.votersPerIpPerPoll}`);
assert.ok([...shares.polls.get(id)!.votes.values()].every(v => /^[a-f0-9]{24}$/.test(v.ip) && !v.ip.includes('127'))); ok('stores only a salted IP hash');

// single-design poll = star rating
const one = await (await J('POST', '/api/polls', { question: 'رأيك؟', designs: [{ fit: 6, col: 1, front: 2, back: -1 }] })).json() as any;
shares.polls.get(one.id); r = await J('POST', `/api/polls/${one.id}/vote`, {}, voter(3)); assert.equal(r.status, 400);
r = await J('POST', `/api/polls/${one.id}/vote`, { stars: { 0: 4 } }, voter(3)); p = await r.json(); assert.equal(p.results.designs[0].avg, 4); ok('single design is rated with stars');

// owner close
r = await J('POST', `/api/polls/${id}/close`, {}, { 'x-owner': 'nope' }); assert.equal(r.status, 403); ok('only the owner can close');
r = await J('POST', `/api/polls/${id}/close`, {}, { 'x-owner': created.ownerToken }); assert.equal(r.status, 200);
r = await J('POST', `/api/polls/${id}/vote`, { fav: 1 }, voter(1)); assert.equal(r.status, 409); ok('closed poll rejects votes');

// share page with Open Graph + redirect
r = await fetch(`${base}/p/${id}`, { redirect: 'manual' }); const html = await r.text();
assert.match(html, /og:title" content="أنهي أحلى؟"/); assert.match(html, new RegExp(`og:image" content="https://lotus.test/api/polls/${id}/thumb/0"`)); assert.match(html, /url=https:\/\/lotus.test\/vote.html\?id=/); ok('share page has OG preview and goes to vote page');
const xss = await (await J('POST', '/api/polls', { question: '"><script>alert(1)</script>', designs: [{ fit: 0, col: 0, front: 0, back: -1 }] })).json() as any;
assert.doesNotMatch(await (await fetch(`${base}/p/${xss.id}`)).text(), /<script>alert/); ok('share page escapes the question');

// CORS only for allowed origins
r = await fetch(`${base}/api/polls/${id}`, { method: 'OPTIONS', headers: { origin: 'https://shop.lotus.test' } }); assert.equal(r.status, 204); assert.equal(r.headers.get('access-control-allow-origin'), 'https://shop.lotus.test');
r = await fetch(`${base}/api/polls/${id}`, { headers: { origin: 'https://evil.test' } }); assert.equal(r.headers.get('access-control-allow-origin'), null); ok('CORS allowlist');
assert.equal((await J('GET', '/api/polls/nope')).status, 404); ok('unknown poll 404');

srv.close(); console.log(`\nall ${n} share checks passed`);
