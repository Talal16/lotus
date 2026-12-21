// 3D preview: the simulated garment models with fabric shading; the print is projected
// onto the front and back from the same side canvases the 2D view uses.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createGarment } from '/garment.js';
import { AREA_DY, sideCanvas } from './compose.js';

const SQ = 0.5, PX = 1000;   // the projected print square: 50 cm, 1000 px (20 px/cm)

export function create3d(canvas, onProgress) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  R.setPixelRatio(Math.min(2, devicePixelRatio)); R.toneMapping = THREE.AgXToneMapping; R.toneMappingExposure = 1.15; R.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene(), pm = new THREE.PMREMGenerator(R);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.9;
  const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 20); cam.position.set(0, 1.25, 2.4);
  const ctl = new OrbitControls(cam, canvas);
  Object.assign(ctl, { enableDamping: true, enablePan: false, minDistance: 0.9, maxDistance: 3.4, minPolarAngle: 1.1, maxPolarAngle: 1.9, autoRotate: false, autoRotateSpeed: 1.4 });
  ctl.target.set(0, 1.18, 0);
  const key = new THREE.DirectionalLight(0xfff4e6, 1.6); key.position.set(1.5, 2.6, 2.2); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 1.1); rim.position.set(-2, 2, -2.5); scene.add(rim);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), models = new Map();
  let cur = null, fitId = 'regular', targetAz = null, alive = true;

  function frame(b) {
    const h = b.max.y - b.min.y, cy = (b.max.y + b.min.y) / 2, wd = b.max.x - b.min.x;
    ctl.target.y = cy;
    const dist = Math.max(1.9, h * 2.45, (wd * 2.2) / cam.aspect);
    const off = cam.position.clone().sub(ctl.target).setY(0).normalize().multiplyScalar(dist);
    cam.position.set(ctl.target.x + off.x, cy + 0.08, ctl.target.z + off.z); ctl.update();
  }
  function resize() { const r = canvas.getBoundingClientRect(); if (!r.width) return; R.setSize(r.width, r.height, false); cam.aspect = r.width / r.height; cam.updateProjectionMatrix(); if (cur) frame(cur.bounds); }
  const ro = new ResizeObserver(resize); ro.observe(canvas);
  R.setAnimationLoop(() => {
    if (targetAz !== null) {
      let d = targetAz - ctl.getAzimuthalAngle(); d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) < 0.01) targetAz = null;
      else { const off = cam.position.clone().sub(ctl.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), d * 0.14); cam.position.copy(ctl.target).add(off); }
    }
    ctl.update(); R.render(scene, cam);
  });
  ctl.addEventListener('start', () => { targetAz = null; });

  const square = (layers, fit) => {
    if (!layers.length) return null;
    const c = document.createElement('canvas'); c.width = c.height = PX;
    const sc = sideCanvas(layers, PX / (SQ * 100));
    c.getContext('2d').drawImage(sc, (PX - sc.width) / 2, (PX - sc.height) / 2 + (AREA_DY[fit] ?? 0.04) * 100 * (PX / (SQ * 100)));
    return c;
  };

  return {
    THREE, ctl,
    async setFit(fit, hex) {
      fitId = fit.id;
      let g = models.get(fit.model);
      if (!g) {
        onProgress?.(true);
        g = await createGarment(THREE, loader, `/models/${fit.model}.glb`, { fit: fit.model, color: hex });
        models.set(fit.model, g); onProgress?.(false);
      }
      if (!alive) return;
      if (cur) scene.remove(cur.mesh);
      cur = g; scene.add(g.mesh); g.setColor(hex); frame(g.bounds);
    },
    setColor(hex) { cur?.setColor(hex); },
    setPrints(front, back) { if (!cur) return; cur.setPrint('front', square(front, fitId), { size: SQ }); cur.setPrint('back', square(back, fitId), { size: SQ }); },
    face(side) { targetAz = side === 'back' ? Math.PI : 0; },
    spin(on) { ctl.autoRotate = on; },
    dispose() { alive = false; ro.disconnect(); R.setAnimationLoop(null); for (const g of models.values()) g.dispose(); R.dispose(); },
  };
}
