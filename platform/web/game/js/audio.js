// Tiny synth, no files. Shares the mute choice between matches.
const KEY = 'tbox-game-mute';
let ac = null, muted = false, last = 0; try { muted = localStorage.getItem(KEY) === '1'; } catch {}
const S = { shoot: ['square', 520, 180, 0.05, 0.035], hit: ['triangle', 900, 500, 0.07, 0.09], hurt: ['sawtooth', 220, 90, 0.12, 0.08], kill: ['triangle', 660, 1320, 0.25, 0.12], pick: ['sine', 500, 1000, 0.15, 0.1], zone: ['sine', 300, 260, 0.3, 0.06], win: ['triangle', 520, 1560, 0.6, 0.12] };
export const isMuted = () => muted;
export function toggleMute() { muted = !muted; try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch {} return muted; }
/** Must run inside a tap or click: browsers only allow sound after one. */
export function unlock() { try { ac ??= new AudioContext(); if (ac.state === 'suspended') ac.resume().catch(() => {}); } catch {} }
export const sleep = () => { ac?.suspend().catch(() => {}); };
export function sfx(kind, vol = 1) {
  if (muted || !ac || ac.state !== 'running' || vol < 0.03) return;
  const now = ac.currentTime; if (vol < 0.6 && now - last < 0.07) return; last = now;   // distant shots are thinned out
  const [type, f0, f1, d, v] = S[kind], o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, now); o.frequency.exponentialRampToValueAtTime(f1, now + d);
  g.gain.setValueAtTime(v * vol, now); g.gain.exponentialRampToValueAtTime(0.0001, now + d + 0.02);
  o.connect(g).connect(ac.destination); o.start(now); o.stop(now + d + 0.03);
}
