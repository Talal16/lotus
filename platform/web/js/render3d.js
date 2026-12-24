// 3D preview: the simulated garment models with fabric shading; every print area is laid on the fabric
// by the shader, from the same drawings and the same frames the 2D pictures use.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createGarment } from '/garment.js';
import { AREAS } from '/shared/areas.js';
import { FRAMES, VIEW_CAMS } from '/shared/frames.js';
import { drawArea, layersKey } from './compose.js';

// One texture holds all areas: body prints at 26 px/cm, small ones at 36. 2048 px is safe on every phone.
const ATLAS = { w: 2048, h: 1024 }, CELLS = {};
{ let x = 4, y = 4; for (const a of AREAS) { const body = a.group === 'body', pc = body ? 26 : 36; CELLS[a.id] = { x, y, pc, w: a.w * pc, h: a.h * pc }; if (body) x += a.w * pc + 8; else y += a.h * pc + 8; } }
const still = matchMedia('(prefers-reduced-motion: reduce)');

export function create3d(canvas, onProgress) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  R.setPixelRatio(Math.min(2, devicePixelRatio)); R.toneMapping = THREE.NeutralToneMapping; R.toneMappingExposure = 0.72; R.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene(), pm = new THREE.PMREMGenerator(R), room = new RoomEnvironment(), env = pm.fromScene(room, 0.04);
  room.dispose(); pm.dispose();
  scene.environment = env.texture; scene.environmentIntensity = 0.9;
  const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 20); cam.position.set(0, 1.25, 2.4);
  const ctl = new OrbitControls(cam, canvas);
  Object.assign(ctl, { enableDamping: true, enablePan: false, minDistance: 0.9, maxDistance: 3.4, minPolarAngle: 1, maxPolarAngle: 1.9, autoRotate: false, autoRotateSpeed: 1.4 });
  ctl.target.set(0, 1.18, 0);
  const key = new THREE.DirectionalLight(0xfff4e6, 1.6); key.position.set(1.5, 2.6, 2.2);
  const rim = new THREE.DirectionalLight(0xffffff, 1.1); rim.position.set(-2, 2, -2.5);
  const lights = new THREE.Group().add(key, rim); scene.add(lights);   // turns with the viewer, so the back is lit like the front
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), models = new Map();
  let cur = null, turn = null, alive = true, job = 0, raf = 0, last = 0, atlas = null, sides = {}, stale = false;
  const drawn = {}, sph = new THREE.Spherical(), off = new THREE.Vector3();

  // frames are drawn only when something moves or changes
  const wake = () => { if (!raf && alive) raf = requestAnimationFrame(tick); };
  function tick(t) {
    raf = 0;
    const dt = Math.min(0.05, (t - last) / 1000 || 0.016); last = t;
    if (!cur || !canvas.clientWidth) return;   // hidden: the resize observer wakes it again
    if (stale) { stale = false; prints(); }
    if (turn) {
      sph.setFromVector3(off.copy(cam.position).sub(ctl.target));
      let a = turn[0] - sph.theta, e = turn[1] - sph.phi; a = Math.atan2(Math.sin(a), Math.cos(a));
      const k = still.matches || Math.hypot(a, e) < 0.004 ? 1 : 1 - Math.exp(-dt * 9);
      sph.theta += a * k; sph.phi += e * k; if (k === 1) turn = null;
      cam.position.copy(ctl.target).add(off.setFromSpherical(sph));
    }
    const moving = ctl.update(dt); lights.rotation.y = scene.environmentRotation.y = ctl.getAzimuthalAngle(); R.render(scene, cam);
    if (moving || turn || ctl.autoRotate) wake();
  }
  function frame(b) {
    const h = b.max.y - b.min.y, cy = (b.max.y + b.min.y) / 2, wd = b.max.x - b.min.x;
    const dist = Math.min(ctl.maxDistance, Math.max(1.9, h * 2.45, (wd * 2.2) / cam.aspect));
    off.copy(cam.position).sub(ctl.target).setLength(dist); ctl.target.y = cy; cam.position.copy(ctl.target).add(off); ctl.update();
  }
  function resize() { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); if (cur) frame(cur.bounds); wake(); }
  const ro = new ResizeObserver(resize); ro.observe(canvas);
  const grab = () => { turn = null; wake(); };
  ctl.addEventListener('start', grab); ctl.addEventListener('change', wake);

  /** Redraw the areas that changed and hand them to the garment. */
  function prints() {
    const used = AREAS.filter((a) => sides[a.id]?.layers?.length);
    if (!used.length) { cur.setAreas(null); return; }
    if (!atlas) { atlas = document.createElement('canvas'); atlas.width = ATLAS.w; atlas.height = ATLAS.h; }
    const g = atlas.getContext('2d'); let changed = cur.atlas !== atlas;
    for (const a of used) {
      const c = CELLS[a.id], l = sides[a.id].layers, k = layersKey(l);
      if (drawn[a.id] === k) continue;
      g.clearRect(c.x - 4, c.y - 4, c.w + 8, c.h + 8); drawArea(g, l, a.id, c.pc, c.x, c.y, again); drawn[a.id] = k; changed = true;
    }
    cur.setAreas(atlas, Object.fromEntries(used.map((a) => { const c = CELLS[a.id]; return [a.id, [c.x, c.y, c.w, c.h]]; })), changed);
    cur.atlas = atlas;
  }
  const again = () => { stale = true; wake(); };

  return {
    THREE, ctl,
    /** Show a fit. When fits are switched quickly only the last one is shown; resolves to false for the others. */
    async setFit(fit, hex) {
      const me = ++job, id = fit.model;
      let g = models.get(id);
      if (!g) {
        onProgress?.(true);
        try { g = await createGarment(THREE, loader, `/models/${id}.glb`, { fit: id, color: hex, areas: AREAS.filter((a) => FRAMES[id][a.id]).map((a) => ({ ...a, frame: FRAMES[id][a.id] })) }); }
        finally { if (me === job) onProgress?.(false); }
        if (!alive || models.has(id)) { g.dispose(); if (!alive) return false; g = models.get(id); }
        else models.set(id, g);
      }
      if (me !== job) return false;
      onProgress?.(false);
      if (cur && cur !== g) { scene.remove(cur.mesh); cur.setAreas(null); cur.atlas = null; }
      cur = g; scene.add(g.mesh); g.setColor(hex);
      models.delete(id); models.set(id, g);   // newest last; phones keep two models, not seven
      for (const [k, old] of models) { if (models.size <= 2) break; old.dispose(); models.delete(k); }
      frame(g.bounds); again();
      return true;
    },
    setColor(hex) { cur?.setColor(hex); wake(); },
    /** config.sides: every area is shown. Cheap to call often; the drawing happens once per frame. */
    setPrints(s) { sides = s || {}; again(); },
    /** Turn to one of the pictures: front, left, back, right. */
    face(view) { const [az, el] = VIEW_CAMS[view] || VIEW_CAMS.front; turn = [(az * Math.PI) / 180, ((90 - (el || 2)) * Math.PI) / 180]; wake(); },
    spin(on) { ctl.autoRotate = on; wake(); },
    dispose() {
      alive = false; job++; cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose();
      for (const g of models.values()) g.dispose(); models.clear(); cur = null;
      env.dispose(); if (atlas) atlas.width = atlas.height = 0; R.dispose();
    },
  };
}
