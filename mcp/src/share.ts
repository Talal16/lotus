// Share & vote API: a designer shares 1–4 designs, anyone with the link votes without signing up.
// Anti-abuse without accounts: an anonymous voter id (random, kept in the voter's browser) + a salted,
// daily-rotated IP hash (never the raw IP) + per-IP limits + a honeypot field.
import express, { type Request, type Response, type NextFunction } from 'express';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const FITS = 7, COLS = 8, PRESETS = 12;
const PUBLIC_BASE = (process.env.LOTUS_PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, '');
const VOTE_PAGE = process.env.LOTUS_VOTE_PAGE || 'https://lotus.example/vote.html';
const ORIGINS = (process.env.SHARE_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
const SALT = process.env.SHARE_SALT || randomBytes(16).toString('hex');

export const LIMITS = { pollsPerIpHour: 20, votersPerIpPerPoll: 8, votesPerIp10Min: 40, thumbBytes: 200_000 };

const Thumb = z.string().regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/).max(Math.ceil(LIMITS.thumbBytes * 4 / 3) + 40);
const DesignIn = z.object({
  name: z.string().trim().max(40).default(''),
  fit: z.number().int().min(0).max(FITS - 1),
  col: z.number().int().min(0).max(COLS - 1),
  front: z.number().int().min(-2).max(PRESETS - 1),
  back: z.number().int().min(-2).max(PRESETS - 1),
  ps: z.number().int().min(0).max(3).default(1),
  thumb: Thumb.optional(),
});
const PollIn = z.object({ question: z.string().trim().min(1).max(80), by: z.string().trim().max(24).default(''), designs: z.array(DesignIn).min(1).max(4) });
const REACTIONS = ['fire', 'love', 'lol', 'hmm'] as const;
const VoteIn = z.object({
  fav: z.number().int().min(-1).max(3).default(-1),
  stars: z.record(z.string().regex(/^[0-3]$/), z.number().int().min(1).max(5)).default({}),
  reaction: z.enum(REACTIONS).nullable().optional(),
  website: z.string().optional(), // honeypot: humans never see it
});
type Vote = { fav: number; stars: Record<string, number>; reaction: string | null; at: number; ip: string };
type Poll = { id: string; question: string; by: string; createdAt: number; closed: boolean; ownerHash: string;
  designs: (z.infer<typeof DesignIn> & { thumbBuf?: Buffer; thumbType?: string })[]; votes: Map<string, Vote> };

export class ShareStore {
  polls = new Map<string, Poll>();
  private hits = new Map<string, number[]>();
  /** sliding-window rate limit; returns false when over */
  allow(key: string, max: number, windowMs: number, now = Date.now()) {
    const a = (this.hits.get(key) || []).filter(t => now - t < windowMs);
    if (a.length >= max) { this.hits.set(key, a); return false; }
    a.push(now); this.hits.set(key, a); return true;
  }
}
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const day = () => new Date().toISOString().slice(0, 10);
export const ipHash = (ip: string) => sha(`${SALT}|${day()}|${ip}`).slice(0, 24);
const newId = () => randomBytes(6).toString('base64url');
const voterOf = (req: Request) => { const v = String(req.get('x-voter') || ''); return /^[a-f0-9]{16,64}$/.test(v) ? v : null; };

export function results(p: Poll) {
  const d = p.designs.map(() => ({ fav: 0, sum: 0, n: 0 }));
  const reactions: Record<string, number> = {};
  for (const v of p.votes.values()) {
    if (v.fav >= 0 && d[v.fav]) d[v.fav].fav++;
    for (const [i, s] of Object.entries(v.stars)) if (d[+i]) { d[+i].sum += s; d[+i].n++; }
    if (v.reaction) reactions[v.reaction] = (reactions[v.reaction] || 0) + 1;
  }
  return { total: p.votes.size, designs: d.map(x => ({ fav: x.fav, avg: x.n ? Math.round(x.sum / x.n * 10) / 10 : 0, n: x.n })), reactions };
}
const publicPoll = (p: Poll, voter: string | null) => {
  const mine = voter ? p.votes.get(voter) : undefined;
  return {
    id: p.id, question: p.question, by: p.by, closed: p.closed, createdAt: p.createdAt,
    designs: p.designs.map(({ thumbBuf, thumb, ...d }, i) => ({ ...d, thumb: thumbBuf ? `${PUBLIC_BASE}/api/polls/${p.id}/thumb/${i}` : undefined })),
    results: results(p),
    myVote: mine ? { fav: mine.fav, stars: mine.stars, react: mine.reaction } : null,
  };
};
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export function shareRouter(store = new ShareStore()) {
  const r = express.Router();
  // CORS for the vote page / studio when they live on another origin (e.g. the storefront CDN)
  r.use('/api/polls', (req: Request, res: Response, next: NextFunction) => {
    const o = req.get('origin');
    if (o && ORIGINS.includes(o)) { res.set({ 'Access-Control-Allow-Origin': o, Vary: 'Origin', 'Access-Control-Allow-Headers': 'content-type,x-voter,x-owner', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Max-Age': '600' }); }
    if (req.method === 'OPTIONS') { res.status(204).end(); return; }
    res.set('Cache-Control', 'no-store'); next();
  });
  const ipOf = (req: Request) => ipHash(req.ip || req.socket.remoteAddress || '?');

  r.post('/api/polls', express.json({ limit: '1.2mb' }), (req, res) => {
    const ip = ipOf(req);
    if (!store.allow('poll:' + ip, LIMITS.pollsPerIpHour, 3600_000)) { res.status(429).json({ error: 'too many polls, try later' }); return; }
    const parsed = PollIn.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'invalid poll', issues: parsed.error.issues.map(i => i.path.join('.') + ': ' + i.message) }); return; }
    const owner = randomBytes(18).toString('base64url');
    const p: Poll = { id: newId(), question: parsed.data.question, by: parsed.data.by, createdAt: Date.now(), closed: false, ownerHash: sha(owner), votes: new Map(),
      designs: parsed.data.designs.map(d => {
        if (!d.thumb) return d;
        const m = /^data:(image\/\w+);base64,(.*)$/.exec(d.thumb)!; const buf = Buffer.from(m[2], 'base64');
        return buf.length <= LIMITS.thumbBytes ? { ...d, thumb: undefined, thumbBuf: buf, thumbType: m[1] } : { ...d, thumb: undefined };
      }) };
    store.polls.set(p.id, p);
    res.status(201).json({ id: p.id, url: `${PUBLIC_BASE}/p/${p.id}`, ownerToken: owner });
  });

  r.get('/api/polls/:id', (req, res) => {
    const p = store.polls.get(req.params.id); if (!p) { res.status(404).json({ error: 'not found' }); return; }
    res.json(publicPoll(p, voterOf(req)));
  });

  r.post('/api/polls/:id/vote', express.json({ limit: '4kb' }), (req, res) => {
    const p = store.polls.get(req.params.id); if (!p) { res.status(404).json({ error: 'not found' }); return; }
    if (p.closed) { res.status(409).json({ error: 'poll closed' }); return; }
    const voter = voterOf(req); if (!voter) { res.status(400).json({ error: 'missing x-voter' }); return; }
    const parsed = VoteIn.safeParse(req.body); if (!parsed.success) { res.status(400).json({ error: 'invalid vote' }); return; }
    const v = parsed.data, n = p.designs.length;
    // a honeypot hit looks accepted but is not counted
    if (v.website) { res.status(202).json(publicPoll(p, null)); return; }
    if (v.fav >= n || Object.keys(v.stars).some(k => +k >= n)) { res.status(400).json({ error: 'design out of range' }); return; }
    if (n > 1 && v.fav < 0) { res.status(400).json({ error: 'pick a favourite' }); return; }
    if (n === 1 && !Object.keys(v.stars).length) { res.status(400).json({ error: 'rate it' }); return; }
    const ip = ipOf(req), prev = p.votes.get(voter);
    if (!store.allow('vote:' + ip, LIMITS.votesPerIp10Min, 600_000)) { res.status(429).json({ error: 'slow down' }); return; }
    if (!prev) {
      let same = 0; for (const x of p.votes.values()) if (x.ip === ip) same++;
      if (same >= LIMITS.votersPerIpPerPoll) { res.status(429).json({ error: 'too many voters from this network' }); return; }
    }
    p.votes.set(voter, { fav: v.fav, stars: v.stars, reaction: v.reaction ?? null, at: Date.now(), ip }); // one vote per voter: re-voting replaces it
    res.json(publicPoll(p, voter));
  });

  const isOwner = (req: Request, p: Poll) => { const t = String(req.get('x-owner') || ''); const a = Buffer.from(sha(t)), b = Buffer.from(p.ownerHash); return t.length > 0 && timingSafeEqual(a, b); };
  r.post('/api/polls/:id/close', (req, res) => {
    const p = store.polls.get(req.params.id); if (!p) { res.status(404).json({ error: 'not found' }); return; }
    if (!isOwner(req, p)) { res.status(403).json({ error: 'not your poll' }); return; }
    p.closed = true; res.json({ id: p.id, closed: true, results: results(p) });
  });

  r.get('/api/polls/:id/thumb/:i', (req, res) => {
    const d = store.polls.get(req.params.id)?.designs[+req.params.i];
    if (!d?.thumbBuf) { res.status(404).end(); return; }
    res.set({ 'Content-Type': d.thumbType!, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' }).send(d.thumbBuf);
  });

  // share link: real HTML with Open Graph tags so WhatsApp / Facebook show a preview, then on to the vote page
  r.get('/p/:id', (req, res) => {
    const p = store.polls.get(req.params.id);
    if (!p) { res.status(404).type('html').send('<!doctype html><meta charset="utf-8"><p dir="rtl">التصويت ده مش موجود.</p>'); return; }
    const to = `${VOTE_PAGE}?id=${encodeURIComponent(p.id)}${req.query.me === '1' ? '&me=1' : ''}`, img = p.designs.findIndex(d => d.thumbBuf);
    const title = esc(p.question), desc = esc(`${p.by ? p.by + ' عايز رأيك' : 'صاحبك عايز رأيك'} · صوّت في ثانية من غير تسجيل`);
    res.type('html').set('Cache-Control', 'public, max-age=300').send(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${title} · LOTUS</title>
<meta property="og:title" content="${title}"><meta property="og:description" content="${desc}"><meta property="og:type" content="website"><meta property="og:url" content="${PUBLIC_BASE}/p/${p.id}">
${img >= 0 ? `<meta property="og:image" content="${PUBLIC_BASE}/api/polls/${p.id}/thumb/${img}"><meta name="twitter:card" content="summary_large_image">` : ''}
<meta http-equiv="refresh" content="0;url=${esc(to)}"></head><body><a href="${esc(to)}">افتح التصويت</a></body></html>`);
  });
  return r;
}
