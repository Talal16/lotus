// The match: fixed 60 Hz simulation, rendering on its own clock. Hot paths reuse scratch objects and never allocate.
import * as THREE from './three.js';
import { MAP, RIVER, BRIDGES, BOXES, buildWorld, boxAt, free, freeSpot, inWater, los, collide, clamp, rnd } from './world.js';
import { createFx } from './fx.js';
import { createCrowd } from './crowd.js';
import { sfx } from './audio.js';
import { t, nf, clock, BOTS } from './strings.js';

const TAU = Math.PI * 2, STEP = 1 / 60, wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a)), pick = (a) => a[(Math.random() * a.length) | 0];
// one difficulty, on purpose: bots react late, aim badly, and hurt each other less so there is always someone left to meet
const EASY = { errLo: 0.13, errHi: 0.2, react: 0.7, rate: 1.5, dmgTaken: 0.7, botVsBot: 0.45 };
const PHASES = [{ wait: 28, shrink: 16, r: 86, dps: 3 }, { wait: 22, shrink: 14, r: 56, dps: 5 }, { wait: 18, shrink: 12, r: 32, dps: 8 }, { wait: 14, shrink: 10, r: 15, dps: 12 }, { wait: 10, shrink: 10, r: 3, dps: 18 }];
const WEAPONS = {
  blaster: { id: 'blaster', rate: 0.15, dmg: 8, speed: 50, range: 34, spread: 0.03, pellets: 1, size: 0.15, want: 14 },
  spray: { id: 'spray', rate: 0.72, dmg: 9, speed: 42, range: 17, spread: 0.17, pellets: 7, size: 0.13, want: 7 },
  brush: { id: 'brush', rate: 1.1, dmg: 50, speed: 100, range: 78, spread: 0, pellets: 1, size: 0.2, want: 30 },
  balloon: { id: 'balloon', rate: 0.9, dmg: 24, speed: 32, range: 36, spread: 0.02, pellets: 1, size: 0.34, splash: 3.4, want: 14 },
};
const CRATES = [['spray', 0.2, '#ff7043'], ['brush', 0.15, '#7e57c2'], ['balloon', 0.18, '#ec407a'], ['shield', 0.25, '#42a5f5'], ['water', 0.22, '#26c6da']].map(([id, w, c]) => ({ id, w, col: new THREE.Color(c) })), CRATE_N = 54;
const BOTC = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#00acc1', '#1e88e5', '#8e24aa', '#ec407a', '#6d4c41', '#c0ca33', '#26a69a', '#5c6bc0', '#ff7043', '#ab47bc', '#7cb342', '#29b6f6', '#ffca28', '#d81b60'];
const SKIN = ['#c68863', '#a86b4c', '#8d5a3b', '#d9a27c', '#7a4a30', '#e0b190'].map((c) => new THREE.Color(c)), PANTS = ['#2b2f3a', '#3a4a66', '#4a4237', '#262626'].map((c) => new THREE.Color(c));
const GREY = new THREE.Color('#9aa0a6'), FOG = new THREE.Color('#8d939a'), DUST = new THREE.Color('#d9caa6'), WHITE = new THREE.Color('#ffffff');
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

const newFighter = () => ({
  name: '', f: false, bot: true, css: '', paint: new THREE.Color(), base: new THREE.Color(), cover: new THREE.Color(), skin: SKIN[0], pants: PANTS[0], pos: new THREE.Vector3(),
  yaw: 0, hp: 100, sh: 0, weapon: WEAPONS.blaster, cd: 0, kills: 0, alive: true, drawn: true, lastHit: -9, air: true, vy: -7.5, flash: 0, walk: 0, speed: 0, vx: 0, vz: 0, lastBy: null,
  ai: { think: 0, target: null, gx: 0, gz: 0, goal: false, acq: 0, strafe: 1, strafeT: 0, stuckT: 0, lx: 0, lz: 0, dx: 0, dz: 0, detourT: 0, err: 0.15 },
});

/** `ui` = HUD elements, `onEnd({ rank, kills, secs, by })`, `onLost(lost)` when the GPU context goes away or returns. */
export function createArena({ canvas, ui, input, touch, reduced, onEnd, onLost }) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: !touch, powerPreference: 'high-performance', stencil: false });
  R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#b9d0e4'); scene.fog = new THREE.Fog('#cad6df', 70, 210);
  const cam = new THREE.PerspectiveCamera(66, 1, 0.1, 500);
  scene.add(new THREE.HemisphereLight('#fff4e2', '#7c6c56', 1.25)); const sun = new THREE.DirectionalLight('#fff0d4', 1.7); sun.position.set(60, 110, 25); scene.add(sun);
  const world = buildWorld(scene, { small: touch }), fx = createFx(scene, { small: touch }), crowd = createCrowd(scene, 16, CRATE_N);

  const F = Array.from({ length: 16 }, newFighter), me = F[0], crates = Array.from({ length: CRATE_N }, () => ({ id: '', col: null, x: 0, z: 0, taken: false }));
  me.bot = false;
  const zone = { phase: 0, t: 0, x: 0, z: 0, r: 150, fx: 0, fz: 0, fr: 150, nx: 0, nz: 0, nr: 150, left: 0, shrinking: false };
  let time = 0, aliveN = 16, result = null, endAt = 0, ended = true, running = false, lost = false, raf = 0, last = 0, acc = 0, msgT = 0, shake = 0, lock = null, lockTick = 0, camInit = false, hudT = 0;
  const sp = { x: 0, z: 0 }, mv = { x: 0, z: 0 };

  // ---- zone
  function nextCircle(r) {
    zone.fx = zone.x; zone.fz = zone.z; zone.fr = zone.r; zone.nr = r; zone.nx = zone.x * 0.5; zone.nz = zone.z * 0.5;
    for (let k = 0; k < 50; k++) {
      const a = Math.random() * TAU, d = Math.random() * Math.max(0, zone.r - r) * 0.85, x = zone.x + Math.cos(a) * d, z = zone.z + Math.sin(a) * d;
      if (Math.abs(x) < MAP - r * 0.6 && Math.abs(z) < MAP - r * 0.6 && !(z > RIVER.z0 - 2 && z < RIVER.z1 + 2 && r < 20)) { zone.nx = x; zone.nz = z; break; }
    }
  }
  function stepZone(dt) {
    if (zone.phase >= PHASES.length) return;
    const ph = PHASES[zone.phase]; zone.t += dt;
    if (zone.t < ph.wait) { zone.shrinking = false; zone.left = ph.wait - zone.t; }
    else if (zone.t < ph.wait + ph.shrink) {
      if (!zone.shrinking) { zone.shrinking = true; if (me.alive) { say(t('closeT'), t('closeN'), 2); sfx('zone'); } }
      const k = (zone.t - ph.wait) / ph.shrink; zone.x = zone.fx + (zone.nx - zone.fx) * k; zone.z = zone.fz + (zone.nz - zone.fz) * k; zone.r = zone.fr + (zone.nr - zone.fr) * k; zone.left = ph.wait + ph.shrink - zone.t;
    } else { zone.x = zone.nx; zone.z = zone.nz; zone.r = zone.nr; zone.phase++; zone.t = 0; zone.shrinking = false; if (zone.phase < PHASES.length) nextCircle(PHASES[zone.phase].r); }
    world.setZone(zone.x, zone.z, zone.r);
  }
  const outside = (f) => Math.hypot(f.pos.x - zone.x, f.pos.z - zone.z) > zone.r;

  // ---- paint
  function fire(f, yaw) {
    const w = f.weapon; f.cd = w.rate * (f.bot ? EASY.rate : 1);
    for (let k = 0; k < w.pellets; k++) {
      const s = fx.shoot(); if (!s) break;
      const a = yaw + (Math.random() - 0.5) * 2 * w.spread, dx = Math.sin(a), dz = Math.cos(a);
      s.x = f.pos.x + dx * 0.75; s.y = f.pos.y + 1.32; s.z = f.pos.z + dz * 0.75; s.vx = dx; s.vz = dz; s.speed = w.speed; s.life = w.range / w.speed; s.owner = f; s.w = w; s.col.copy(f.paint);
    }
    sfx('shoot', f === me ? 1 : clamp(1 - f.pos.distanceTo(me.pos) / 30, 0, 0.5));
  }
  function hurt(f, amount, src) {
    if (!f.alive || f.air || (result && f === me)) return;
    let a = amount * (f === me ? EASY.dmgTaken : src?.bot ? EASY.botVsBot : 1);
    if (f.sh > 0) { const s = Math.min(f.sh, a); f.sh -= s; a -= s; }
    f.hp -= a; f.lastHit = time; if (src) { f.flash = 0.12; f.lastBy = src; f.cover.copy(src.paint); }
    if (f === me) { ui.hurt.style.setProperty('--hc', src ? src.css : '#8d939a'); hurtT = 0.14; if (src) { sfx('hurt', 0.8); if (!reduced) shake = Math.min(0.25, shake + a * 0.012); } }
    if (src === me) { hitT = 0.09; sfx('hit'); }
    if (f.hp <= 0) out(f, src);
  }
  let hurtT = -1, hitT = -1;
  function out(f, src) {
    f.alive = false; f.hp = 0; aliveN--; const col = src ? src.paint : FOG;
    fx.burst(f.pos.x, 1.3, f.pos.z, trio(col, f.paint), reduced ? 12 : 50, 9, 1.2); fx.splat(f.pos.x, 0.02, f.pos.z, 0, 1, 0, col, 1.8);
    if (src) { src.kills++; if (src === me) sfx('kill'); }
    feed(f, src);
    // the place is fixed at this moment: players who go out later do not improve it
    if (f === me) finish(aliveN + 1, 1.8); else if (me.alive && aliveN === 1) finish(1, 1.6);
  }
  const TRIO = [WHITE, null, null], trio = (a, b) => { TRIO[1] = a; TRIO[2] = b; return TRIO; };
  function finish(rank, delay) {
    if (result) return;
    result = { rank, kills: me.kills, secs: Math.round(time), by: rank === 1 ? null : me.lastBy && me.lastHit > time - 0.1 && !outsideKill ? me.lastBy : null }; endAt = time + delay;
    if (rank === 1) { sfx('win'); if (!reduced) fx.burst(me.pos.x, 2.2, me.pos.z, F.map((f) => f.paint), 160, 11, 1.3); }
  }
  let outsideKill = false;

  // ---- moving
  function move(f, x, z, dt, run) {
    if (f.air) {
      f.pos.x += x * 14 * dt; f.pos.z += z * 14 * dt; f.pos.y += f.vy * dt;
      if (f.pos.y <= 0) { f.pos.y = 0; f.air = false; fx.burst(f.pos.x, 0.2, f.pos.z, DUST, 8, 3, 0.8); if (f === me) say(t('landed'), '', 1.6); }
      collide(f.pos, 0.55); f.vx = f.vz = 0; return;
    }
    const v = (run ? 8.6 : 6.6) * (inWater(f.pos.x, f.pos.z) ? 0.55 : 1), ox = f.pos.x, oz = f.pos.z;
    f.pos.x += x * v * dt; f.pos.z += z * v * dt; collide(f.pos, 0.55); f.vx = (f.pos.x - ox) / dt; f.vz = (f.pos.z - oz) / dt; f.speed = Math.hypot(f.vx, f.vz);
  }
  const wants = (f, k) => (k.id === 'shield' ? f.sh < 60 : k.id === 'water' ? f.hp < 75 : f.weapon === WEAPONS.blaster);
  function pickup(f) {
    for (let i = 0; i < CRATE_N; i++) {
      const k = crates[i]; if (k.taken || Math.abs(k.x - f.pos.x) > 1.4 || Math.abs(k.z - f.pos.z) > 1.4 || (f.bot && !wants(f, k))) continue;
      k.taken = true; crowd.takeCrate(i);
      if (k.id === 'shield') f.sh = Math.min(100, f.sh + 50); else if (k.id === 'water') f.hp = Math.min(100, f.hp + 40); else f.weapon = WEAPONS[k.id];
      fx.burst(k.x, 0.8, k.z, k.col, 10, 4, 0.8); if (f === me) { sfx('pick'); say(t(k.id), '', 1.2); }
    }
  }
  function assist(max) {   // the closest visible rival to where the player looks
    let best = null, bA = max;
    for (let i = 1; i < 16; i++) { const e = F[i]; if (!e.alive || e.air) continue; const dx = e.pos.x - me.pos.x, dz = e.pos.z - me.pos.z; if (Math.hypot(dx, dz) > me.weapon.range * 1.05) continue; const a = Math.abs(wrapA(Math.atan2(dx, dz) - input.yaw)); if (a < bA && los(me.pos, e.pos)) { bA = a; best = e; } }
    return best;
  }

  // ---- bots
  function bot(b, dt) {
    const A = b.ai; A.think -= dt;
    const aim = (r) => { freeSpot(sp, 1.5, r, zone.nx, zone.nz); A.gx = sp.x; A.gz = sp.z; A.goal = true; };
    if (b.air) { if (!A.goal) aim(zone.nr * 0.9); const dx = A.gx - b.pos.x, dz = A.gz - b.pos.z, d = Math.hypot(dx, dz); return move(b, d > 1 ? dx / d : 0, d > 1 ? dz / d : 0, dt); }
    if (A.think <= 0) {
      A.think = rnd(0.22, 0.4); let best = null, bd = 40;
      for (let i = 0; i < 16; i++) { const e = F[i]; if (e === b || !e.alive || e.air) continue; const d = b.pos.distanceTo(e.pos); if (d < bd) { bd = d; best = e; } }
      if (best && los(b.pos, best.pos)) { if (A.target !== best) { A.target = best; A.acq = EASY.react * rnd(0.8, 1.3); } } else if (!best || (A.target && !los(b.pos, A.target.pos))) A.target = null;
      const far = Math.hypot(b.pos.x - zone.nx, b.pos.z - zone.nz) > zone.nr * 0.85;
      if (far && (zone.shrinking || zone.left < 16 || outside(b))) aim(zone.nr * 0.6);
      else if (!A.target) {
        let c = null, cd = 30; for (let i = 0; i < CRATE_N; i++) { const k = crates[i]; if (k.taken || !wants(b, k)) continue; const d = Math.hypot(k.x - b.pos.x, k.z - b.pos.z); if (d < cd) { cd = d; c = k; } }
        if (c) { A.gx = c.x; A.gz = c.z; A.goal = true; } else if (!A.goal || Math.hypot(A.gx - b.pos.x, A.gz - b.pos.z) < 2) aim(Math.min(zone.r, zone.nr) * 0.8);
      }
    }
    let x = 0, z = 0; const T = A.target?.alive ? A.target : null, gx = A.gx - b.pos.x, gz = A.gz - b.pos.z, gd = Math.hypot(gx, gz) || 1;
    if (T) {
      const dx = T.pos.x - b.pos.x, dz = T.pos.z - b.pos.z, d = Math.hypot(dx, dz) || 1, w = b.weapon.want, k = d > w + 3 ? 1 : d < w - 3 ? -0.8 : 0;
      A.strafeT -= dt; if (A.strafeT <= 0) { A.strafeT = rnd(0.8, 1.8); A.strafe = Math.random() < 0.5 ? -0.8 : 0.8; }
      x = (dx * k + dz * A.strafe) / d; z = (dz * k - dx * A.strafe) / d; b.yaw = Math.atan2(dx, dz); A.acq -= dt;
      if (A.goal && outside(b)) { x += (gx / gd) * 1.4; z += (gz / gd) * 1.4; }
      if (A.acq <= 0 && b.cd <= 0 && d < b.weapon.range * 0.95) fire(b, b.yaw + (Math.random() - 0.5) * 2 * A.err * (1 + T.speed / 12));
    } else if (A.goal && gd > 0.8) { x = gx / gd; z = gz / gd; b.yaw = Math.atan2(x, z); }
    if (A.detourT > 0) { A.detourT -= dt; x += A.dx; z += A.dz; }
    const l = Math.hypot(x, z); if (l > 1) { x /= l; z /= l; }
    move(b, x, z, dt, !T && outside(b));
    A.stuckT += dt; if (A.stuckT > 0.6) { if (l > 0.55 && Math.hypot(b.pos.x - A.lx, b.pos.z - A.lz) < 1.2) { const s = Math.random() < 0.5 ? 1.6 : -1.6; A.dx = -z * s; A.dz = x * s; A.detourT = 0.8; } A.stuckT = 0; A.lx = b.pos.x; A.lz = b.pos.z; }
    pickup(b);
  }

  // ---- one step
  function step(dt) {
    time += dt; stepZone(dt);
    if (me.alive) {
      if (input.turn) input.yaw += input.turn * 2.2 * dt;
      const s = Math.sin(input.yaw), c = Math.cos(input.yaw); mv.x = s * input.y - c * input.x; mv.z = c * input.y + s * input.x; const l = Math.hypot(mv.x, mv.z); if (l > 1) { mv.x /= l; mv.z /= l; }
      move(me, mv.x, mv.z, dt, input.run); me.yaw = input.yaw;
      if (me.air) lock = null; else if (--lockTick <= 0 || (lock && !lock.alive)) { lockTick = 4; lock = assist(touch ? 0.3 : 0.1); }
      if (!me.air && me.cd <= 0 && (input.fire || (touch && lock)) && !result) {
        let yaw = input.yaw; if (lock) { const k = me.pos.distanceTo(lock.pos) / me.weapon.speed; yaw = Math.atan2(lock.pos.x + lock.vx * k - me.pos.x, lock.pos.z + lock.vz * k - me.pos.z); }
        fire(me, yaw);
      }
      pickup(me);
    }
    const dps = PHASES[Math.min(zone.phase, PHASES.length - 1)].dps;
    for (let i = 0; i < 16; i++) {
      const f = F[i]; if (!f.alive) continue; f.cd -= dt; f.flash -= dt; if (f.bot) bot(f, dt); if (f.air) continue;
      if (outside(f)) { outsideKill = f === me; hurt(f, (dps * dt) / (f === me ? EASY.dmgTaken : 1), null); outsideKill = false; } else if (time - f.lastHit > 5 && f.hp < 100) f.hp = Math.min(100, f.hp + 6 * dt);
    }
    // paint balls, in sub-steps short enough not to skip through a wall or a player
    for (let i = fx.shotN - 1; i >= 0; i--) {
      const q = fx.shots[i], n = Math.max(1, Math.ceil((q.speed * dt) / 0.45)), sd = dt / n; let dead = false;
      for (let s = 0; s < n && !dead; s++) {
        q.x += q.vx * q.speed * sd; q.z += q.vz * q.speed * sd; q.life -= sd;
        const b = boxAt(q.x, q.y, q.z);
        if (b) {
          const l = q.x - b.x0, r = b.x1 - q.x, k = q.z - b.z0, o = b.z1 - q.z, m = Math.min(l, r, k, o), sz = q.w.splash ? 1.1 : 0.45;
          if (m === l) fx.splat(b.x0, q.y, q.z, -1, 0, 0, q.col, sz); else if (m === r) fx.splat(b.x1, q.y, q.z, 1, 0, 0, q.col, sz); else if (m === k) fx.splat(q.x, q.y, b.z0, 0, 0, -1, q.col, sz); else fx.splat(q.x, q.y, b.z1, 0, 0, 1, q.col, sz);
          splash(q, null); dead = true; break;
        }
        for (let j = 0; j < 16; j++) { const f = F[j]; if (f === q.owner || !f.alive || f.air) continue; const dx = f.pos.x - q.x, dz = f.pos.z - q.z, rad = 0.5 + q.w.size; if (dx * dx + dz * dz < rad * rad) { hurt(f, q.w.dmg, q.owner); fx.burst(q.x, q.y, q.z, q.col, 5, 4, 0.7); splash(q, f); dead = true; break; } }
        if (!dead && q.life <= 0) { fx.splat(q.x, 0.02, q.z, 0, 1, 0, q.col, q.w.splash ? 1.1 : 0.4); splash(q, null); dead = true; }
      }
      if (dead) fx.endShot(i);
    }
    fx.step(dt);
    if (result && !ended && time >= endAt) { ended = true; const r = result; onEnd(r); }
  }
  function splash(q, hit) {
    if (!q.w.splash) return; fx.burst(q.x, q.y, q.z, q.col, 14, 6, 1);
    for (let i = 0; i < 16; i++) { const f = F[i]; if (f === q.owner || f === hit || !f.alive || f.air) continue; const d = Math.hypot(f.pos.x - q.x, f.pos.z - q.z); if (d < q.w.splash) hurt(f, q.w.dmg * 0.6 * (1 - d / q.w.splash), q.owner); }
  }

  // ---- camera
  const cp = new THREE.Vector3(), cl = new THREE.Vector3(), tg = new THREE.Vector3(), wn = new THREE.Vector3(), lk = new THREE.Vector3();
  function camera(dt) {
    const T = !me.alive && me.lastBy?.alive ? me.lastBy : me; if (!me.alive && !reduced) input.yaw += dt * 0.3;
    const s = Math.sin(input.yaw), c = Math.cos(input.yaw), dist = T.air ? 11 : 5.8, pitch = T.air ? 0.55 : input.pitch, side = T.air ? 0 : 0.75, back = -dist * Math.cos(pitch);
    tg.set(T.pos.x, T.pos.y + 1.75, T.pos.z); wn.set(tg.x + s * back - c * side, tg.y + dist * Math.sin(pitch), tg.z + c * back + s * side);
    for (let k = 0.15; k <= 1.0001; k += 0.08) if (boxAt(tg.x + (wn.x - tg.x) * k, tg.y + (wn.y - tg.y) * k, tg.z + (wn.z - tg.z) * k)) { wn.sub(tg).multiplyScalar(Math.max(0.08, k - 0.1)).add(tg); break; }
    lk.set(T.pos.x + s * 14, T.air ? T.pos.y - 6 : T.pos.y + 1.35, T.pos.z + c * 14);
    if (!camInit) { cp.copy(wn); cl.copy(lk); camInit = true; } const a = 1 - Math.exp(-dt * 14); cp.lerp(wn, a); cl.lerp(lk, a);
    cam.position.copy(cp); if (shake > 0.002) { cam.position.x += rnd(-shake, shake); cam.position.y += rnd(-shake, shake); shake *= Math.exp(-dt * 9); }
    cam.lookAt(cl); cam.updateMatrixWorld();
  }

  // ---- HUD: DOM is touched ten times a second, and only when the text changed
  const cache = new Map(), text = (el, v) => { if (cache.get(el) !== v) { cache.set(el, v); el.textContent = v; } }, flag = (el, cls, v) => { const k = el.id + cls; if (cache.get(k) !== v) { cache.set(k, v); el.classList.toggle(cls, v); } };
  function say(a, b, secs) { ui.msg.children[0].textContent = a; ui.msg.children[1].textContent = b; ui.msg.classList.add('on'); msgT = secs; }
  function feed(f, src) {
    const d = document.createElement('div'), i = document.createElement('i'); i.style.background = src ? src.css : '#8d939a';
    d.append(i, src ? (src === me ? t('fPaintMe', '', f.name) : t(src.f ? 'fPaintF' : 'fPaint', src.name, f.name)) : t('fZone', '', f.name)); ui.feed.prepend(d);
    while (ui.feed.children.length > 3) ui.feed.lastChild.remove(); setTimeout(() => d.remove(), 4500);
  }
  const K = 240 / (2 * MAP), P = (v) => (v + MAP) * K, map = document.createElement('canvas'), mg = ui.mini.getContext('2d'); map.width = map.height = 240;
  { const g = map.getContext('2d'); g.fillStyle = '#cdbd98'; g.fillRect(0, 0, 240, 240); g.fillStyle = '#5a5652'; for (let i = 0; i <= 10; i++) { const l = i * 24 * K; g.fillRect(l - 3 * K, 0, 6 * K, 240); g.fillRect(0, l - 3 * K, 240, 6 * K); }
    g.fillStyle = '#4f8fae'; g.fillRect(0, P(RIVER.z0), 240, (RIVER.z1 - RIVER.z0) * K); g.fillStyle = '#9c8f7c'; for (const b of BRIDGES) g.fillRect(P(b - 4), P(RIVER.z0), 8 * K, (RIVER.z1 - RIVER.z0) * K); g.fillStyle = '#8b7558'; for (const b of BOXES) if (b.h > 3) g.fillRect(P(b.x0), P(b.z0), (b.x1 - b.x0) * K, (b.z1 - b.z0) * K); }
  const DASH = [5, 4], SOLID = [];
  function hud() {
    text(ui.alive, t('alive', nf(aliveN))); text(ui.kills, t('kills', nf(me.kills)));
    text(ui.zone, zone.phase >= PHASES.length ? t('last') : t(zone.shrinking ? 'closing' : 'closes', clock(zone.left)));
    const off = me.alive && !me.air && outside(me); flag(ui.zone, 'hot', zone.shrinking || off); ui.grey.style.opacity = off ? 1 : 0;
    ui.hp.style.transform = `scaleX(${clamp(me.hp, 0, 100) / 100})`; ui.sh.style.transform = `scaleX(${me.sh / 100})`; flag(ui.hp, 'low', me.hp < 30); text(ui.weapon, t(me.weapon.id)); flag(ui.xh, 'lock', !!lock);
    mg.drawImage(map, 0, 0); mg.beginPath(); mg.rect(0, 0, 240, 240); mg.arc(P(zone.x), P(zone.z), zone.r * K, 0, 7, true); mg.fillStyle = '#6e737a9e'; mg.fill('evenodd'); mg.strokeStyle = '#fff'; mg.lineWidth = 2;
    if (zone.phase < PHASES.length) { mg.beginPath(); mg.arc(P(zone.nx), P(zone.nz), zone.nr * K, 0, 7); mg.stroke(); }
    if (!me.alive) return; const x = P(me.pos.x), y = P(me.pos.z);
    if (Math.hypot(me.pos.x - zone.nx, me.pos.z - zone.nz) > zone.nr) { mg.setLineDash(DASH); mg.beginPath(); mg.moveTo(x, y); mg.lineTo(P(zone.nx), P(zone.nz)); mg.stroke(); mg.setLineDash(SOLID); }
    mg.save(); mg.translate(x, y); mg.rotate(Math.PI - input.yaw); mg.fillStyle = me.css; mg.beginPath(); mg.moveTo(0, -11); mg.lineTo(7, 8); mg.lineTo(-7, 8); mg.closePath(); mg.fill(); mg.stroke(); mg.restore();
  }

  // ---- quality: start modest, then follow the measured frame time
  const cap = Math.min(window.devicePixelRatio || 1, touch ? 1.5 : 2), LEVELS = [1, 0.8, 0.62, 0.48]; let q = touch && (navigator.hardwareConcurrency || 4) <= 4 ? 1 : 0, qN = 0, qT = 0, calm = 0;
  function resize() { const w = innerWidth, h = innerHeight; R.setPixelRatio(cap * LEVELS[q]); R.setSize(w, h, false); cam.aspect = w / h; cam.fov = w < h ? 78 : 66; cam.updateProjectionMatrix(); }
  function quality(ms) {
    if (ms > 250) return; qN++; qT += ms; if (qN < 90) return; const avg = qT / qN; qN = qT = 0;
    if (avg > 24 && q < LEVELS.length - 1) { q++; calm = -6; scene.fog.far = q > 1 ? 150 : 210; cam.far = q > 1 ? 260 : 500; resize(); }
    else if (avg < 17.5 && q > 0 && ++calm > 6) { q--; calm = -12; resize(); }   // go back up rarely, so it does not flip-flop
  }
  addEventListener('resize', () => { if (!lost) resize(); }); resize();

  function frame(now) {
    if (!running) return; raf = requestAnimationFrame(frame);
    const ms = Math.max(0, now - last), dt = Math.min(0.05, ms / 1000); last = now; quality(ms); acc += dt;
    let n = 0; while (acc >= STEP && n < 3) { step(STEP); acc -= STEP; n++; } if (n === 3) acc = 0;
    if (msgT > 0 && (msgT -= dt) <= 0) ui.msg.classList.remove('on');
    if (hurtT > -1) { hurtT -= dt; ui.hurt.style.opacity = hurtT > 0 ? (reduced ? 0.4 : 0.85) : 0; if (hurtT <= 0) hurtT = -1; }
    if (hitT > -1) { hitT -= dt; flag(ui.xh, 'hit', hitT > 0); if (hitT <= 0) hitT = -1; }
    draw(dt, now / 1000); if ((hudT += dt) > 0.1) { hudT = 0; if (!ended) hud(); }
  }
  function draw(dt, rt) { camera(dt); crowd.sync(F, crates, cam, time, dt, rt); fx.sync(); R.render(scene, cam); }

  // three rebuilds its GL objects itself after a restore; we only have to stop and go on
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; api.pause(); onLost(true); });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; resize(); onLost(false); });

  const api = {
    get running() { return running; }, get over() { return ended; },
    start({ shirtHex, prints, paint }) {
      const cols = shuffle(BOTC.filter((c) => c !== paint)), who = shuffle([...BOTS]);
      F.forEach((f, i) => {
        const b = i ? who[i - 1] : { name: t('me'), f: true }; f.name = b.name; f.f = b.f; f.css = i ? cols[i - 1] : paint; f.paint.set(f.css); f.base.set(i ? f.css : shirtHex); f.cover.copy(GREY); f.skin = pick(SKIN); f.pants = pick(PANTS);
        freeSpot(sp, 1.5, i ? undefined : 70); f.pos.set(sp.x, i ? rnd(38, 52) : 48, sp.z); f.vy = i ? rnd(-8, -7) : -7.5; f.yaw = Math.random() * 7;
        Object.assign(f, { hp: 100, sh: 0, weapon: WEAPONS.blaster, cd: 0, kills: 0, alive: true, drawn: true, lastHit: -9, air: true, flash: 0, walk: 0, speed: 0, vx: 0, vz: 0, lastBy: null });
        Object.assign(f.ai, { think: 0, target: null, goal: false, acq: 0, strafeT: 0, stuckT: 0, detourT: 0, err: rnd(EASY.errLo, EASY.errHi) });
      });
      for (const k of crates) { let r = Math.random(), c = CRATES[4]; for (const o of CRATES) if ((r -= o.w) < 0) { c = o; break; } freeSpot(sp, 1.3); k.id = c.id; k.col = c.col; k.x = sp.x; k.z = sp.z; k.taken = false; }
      fx.clear(); crowd.dress(F, prints); crowd.crates(crates);
      Object.assign(zone, { phase: 0, t: 0, x: 0, z: 0, r: 150, left: PHASES[0].wait, shrinking: false }); nextCircle(PHASES[0].r); world.setZone(0, 0, 150);
      time = acc = hudT = shake = 0; aliveN = 16; result = null; ended = false; camInit = false; lock = null; ui.feed.textContent = '';
      input.yaw = Math.atan2(-me.pos.x, -me.pos.z); input.pitch = 0.3;
      say(t('drop'), t('dropN'), 3.2); hud(); draw(0.016, 0); api.resume();
    },
    resume() { if (running || lost) return; running = true; last = performance.now(); acc = 0; qN = qT = 0; raf = requestAnimationFrame(frame); },
    pause() { running = false; cancelAnimationFrame(raf); },
  };
  return api;
}
