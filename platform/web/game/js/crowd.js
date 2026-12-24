// Draws all 16 players and the crates. Each body part is one instanced mesh, so the whole crowd costs about a dozen draw calls.
import * as THREE from './three.js';
import { merge } from './world.js';
import { instanced } from './fx.js';

const M = new THREE.Matrix4(), J = new THREE.Matrix4(), W = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), s = new THREE.Vector3(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0), UP = new THREE.Vector3(0, 1, 0), c = new THREE.Color(), WHITE = new THREE.Color('#fff'), DARK = new THREE.Color('#111');
const at = (g, x, y, z) => g.translate(x, y, z);
const box = (w, h, d, x, y, z) => at(new THREE.BoxGeometry(w, h, d), x, y, z);

export function createCrowd(scene, n, crateMax) {
  const lam = () => new THREE.MeshLambertMaterial(), part = (geo, count = n, mat = lam()) => { const m = instanced(scene, geo, mat, count); m.count = count; return m; };
  const torso = new THREE.CylinderGeometry(0.34, 0.3, 0.74, 12); torso.scale(1, 1, 0.72); at(torso, 0, 1.36, 0);
  const shirt = part(merge([torso, at(new THREE.SphereGeometry(0.212, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0, 2, 0), box(0.3, 0.03, 0.2, 0, 2.02, -0.2)]));
  const head = part(at(new THREE.SphereGeometry(0.2, 12, 8), 0, 1.98, 0));
  const nozzle = new THREE.CylinderGeometry(0.04, 0.05, 0.16, 6); nozzle.rotateX(Math.PI / 2);
  const gun = part(merge([box(0.14, 0.16, 0.6, 0, 1.28, 0.5), at(nozzle, 0, 1.28, 0.87)]), n, new THREE.MeshLambertMaterial({ color: '#2a2a2e' }));
  const tank = part(at(new THREE.SphereGeometry(0.12, 8, 6), 0, 1.43, 0.42));
  const sleeve = part(box(0.19, 0.28, 0.19, 0, -0.12, 0), n * 2), fore = part(box(0.14, 0.5, 0.14, 0, -0.45, 0), n * 2);
  const pants = part(box(0.21, 0.86, 0.23, 0, -0.43, 0), n * 2), shoe = part(box(0.23, 0.14, 0.34, 0, -0.88, 0.05), n * 2);
  const disc = new THREE.CircleGeometry(0.55, 14); disc.rotateX(-Math.PI / 2);
  const shadow = part(disc, n, new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.26, depthWrite: false }));
  const petal = new THREE.Shape(); petal.moveTo(0, 0); petal.bezierCurveTo(-1.1, 0.7, -1.1, 2.1, 0, 2.8); petal.bezierCurveTo(1.1, 2.1, 1.1, 0.7, 0, 0);
  const wing = part(merge([-0.9, 0, 0.9].map((a) => { const g = new THREE.ShapeGeometry(petal, 6); g.rotateZ(a); g.rotateX(-1.2); return at(g, 0, 3.1, -0.3); })), n, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }));
  const bg = new THREE.PlaneGeometry(1, 1); const bars = part(bg, n * 2, new THREE.MeshBasicMaterial({ depthTest: false, transparent: true })); bars.renderOrder = 5;
  const moving = [shirt, head, gun, tank, sleeve, fore, pants, shoe, shadow, wing, bars], singles = [shirt, head, gun, tank, shadow, wing], doubles = [sleeve, fore, pants, shoe];

  // prints wrap around the torso as thin shells: bots share one texture of names, the player has their own canvases
  const shell = (back) => { const g = new THREE.CylinderGeometry(0.342, 0.314, 0.507, 8, 1, true, -0.6, 1.2); g.scale(1, 1, 0.72); if (back) g.rotateY(Math.PI); return at(g, 0, 1.385, 0); };
  const atlasC = document.createElement('canvas'); atlasC.width = atlasC.height = 512; const ag = atlasC.getContext('2d');
  const atlas = new THREE.CanvasTexture(atlasC); atlas.colorSpace = THREE.SRGBColorSpace;
  const atlasMat = new THREE.MeshLambertMaterial({ map: atlas, transparent: true });
  const names = Array.from({ length: n }, (_, i) => { const g = shell(true), uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, ((i % 4) + uv.getX(k)) / 4, 1 - (Math.floor(i / 4) + 1 - uv.getY(k)) / 4); const m = new THREE.Mesh(g, atlasMat); m.matrixAutoUpdate = false; m.frustumCulled = false; m.visible = false; scene.add(m); return m; });
  const own = {};
  const patch = (side) => { const g = new THREE.PlaneGeometry(0.17, 0.17); g.rotateY((side * Math.PI) / 2); return at(g, side * 0.1, -0.1, 0); };
  for (const [id, g] of [['front', shell(false)], ['back', shell(true)], ['sleeve_l', patch(1)], ['sleeve_r', patch(-1)]]) { const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ transparent: true })); m.matrixAutoUpdate = false; m.frustumCulled = false; m.visible = false; scene.add(m); own[id] = m; }

  const crateBox = part(new THREE.BoxGeometry(0.9, 0.9, 0.9), crateMax), beam = part(at(new THREE.CylinderGeometry(0.18, 0.18, 9, 6, 1, true), 0, 4.5, 0), crateMax, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.24, depthWrite: false }));

  const limb = (mesh, i, x, y, rx, rz, second) => { J.compose(p.set(x, y, 0), q.setFromEuler(e.set(rx, 0, rz)), one); W.multiplyMatrices(M, J); mesh.setMatrixAt(i, W); second.setMatrixAt(i, W); };
  return {
    /** Colours and textures that stay the same for a whole match. `prints` = canvases of the player's shirt. */
    dress(F, prints) {
      ag.clearRect(0, 0, 512, 512); ag.textAlign = 'center'; ag.textBaseline = 'middle';
      F.forEach((f, i) => {
        head.setColorAt(i, f.skin); tank.setColorAt(i, f.paint); wing.setColorAt(i, c.set(i ? '#f3e3c3' : '#ffffff'));
        for (const k of [0, 1]) { fore.setColorAt(i * 2 + k, f.skin); pants.setColorAt(i * 2 + k, f.pants); shoe.setColorAt(i * 2 + k, WHITE); }
        bars.setColorAt(i * 2, DARK); bars.setColorAt(i * 2 + 1, f.paint);
        const txt = i ? f.name : 'T-BOX'; let px = 44; do ag.font = `700 ${px}px Alexandria, sans-serif`; while (ag.measureText(txt).width > 116 && (px -= 3) > 12);
        ag.fillStyle = f.base.getHSL({}).l > 0.45 ? '#161616' : '#fafafa'; ag.fillText(txt, (i % 4) * 128 + 64, Math.floor(i / 4) * 128 + 50);
      });
      atlas.needsUpdate = true;
      for (const id in own) { const m = own[id], cv = prints[id]; m.material.map?.dispose(); m.material.map = null; m.userData.on = !!cv; if (cv) { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; m.material.map = t; } m.material.needsUpdate = true; }
      this.plain = !Object.keys(prints).length;
      for (const m of moving) m.instanceColor.needsUpdate = true;
    },
    plain: true,
    crates(list) {
      crateBox.count = beam.count = list.length;
      list.forEach((k, i) => { crateBox.setColorAt(i, k.col); beam.setColorAt(i, k.col); beam.setMatrixAt(i, k.taken ? ZERO : M.makeTranslation(k.x, 0, k.z)); });
      crateBox.instanceColor.needsUpdate = beam.instanceColor.needsUpdate = beam.instanceMatrix.needsUpdate = true;
    },
    takeCrate(i) { beam.setMatrixAt(i, ZERO); beam.instanceMatrix.needsUpdate = true; },
    sync(F, crates, cam, time, dt, rt) {
      const pl = F[0];
      for (let i = 0; i < F.length; i++) {
        const f = F[i];
        if (!f.alive) {
          if (f.drawn) { f.drawn = false; for (const m of singles) m.setMatrixAt(i, ZERO); for (const m of doubles) { m.setMatrixAt(i * 2, ZERO); m.setMatrixAt(i * 2 + 1, ZERO); } bars.setMatrixAt(i * 2, ZERO); bars.setMatrixAt(i * 2 + 1, ZERO); names[i].visible = false; if (!i) for (const id in own) own[id].visible = false; }
          continue;
        }
        f.drawn = true; M.compose(f.pos, q.setFromAxisAngle(UP, f.yaw), one);
        shirt.setMatrixAt(i, M); head.setMatrixAt(i, M); gun.setMatrixAt(i, M); tank.setMatrixAt(i, M); wing.setMatrixAt(i, f.air ? M : ZERO);
        shadow.setMatrixAt(i, W.makeTranslation(f.pos.x, 0.03, f.pos.z));
        const k = f.air ? 0 : Math.min(1, f.speed / 6); f.walk += dt * (4 + f.speed * 1.3); const sw = Math.sin(f.walk) * 0.7 * k, ax = -1.25 + (f.cd > f.weapon.rate * 0.6 ? 0.12 : 0);
        limb(pants, i * 2, -0.13, 0.95, f.air ? 0.35 : sw, 0, shoe); limb(pants, i * 2 + 1, 0.13, 0.95, f.air ? -0.25 : -sw, 0, shoe);
        limb(sleeve, i * 2, -0.4, 1.66, ax, 0.32, fore); if (!i) own.sleeve_r.matrix.copy(W);
        limb(sleeve, i * 2 + 1, 0.4, 1.66, ax, -0.32, fore); if (!i) own.sleeve_l.matrix.copy(W);
        // the shirt takes the attacker's colour as health drops, and flashes when hit
        c.copy(f.base).lerp(f.cover, f.flash > 0 ? 0.95 : (1 - Math.max(0, f.hp) / 100) * 0.85);
        shirt.setColorAt(i, c); sleeve.setColorAt(i * 2, c); sleeve.setColorAt(i * 2 + 1, c);
        const d = f.pos.distanceTo(cam.position);
        names[i].visible = d < 45 && (i > 0 || this.plain); if (names[i].visible) names[i].matrix.copy(M);
        if (!i) { for (const id in own) own[id].visible = own[id].userData.on; own.front.matrix.copy(M); own.back.matrix.copy(M); }
        if (i && !f.air && (time - f.lastHit < 3.5 || (pl.alive && f.pos.distanceTo(pl.pos) < 14))) {
          const w = 0.82 * Math.max(0, f.hp) / 100, rx = cam.matrixWorld.elements; p.set(f.pos.x, f.pos.y + 2.55, f.pos.z);
          bars.setMatrixAt(i * 2, W.compose(p, cam.quaternion, s.set(0.88, 0.12, 1)));
          const o = (w - 0.82) / 2; p.x += rx[0] * o; p.y += rx[1] * o; p.z += rx[2] * o; bars.setMatrixAt(i * 2 + 1, W.compose(p, cam.quaternion, s.set(w, 0.07, 1)));
        } else { bars.setMatrixAt(i * 2, ZERO); bars.setMatrixAt(i * 2 + 1, ZERO); }
      }
      for (const m of moving) m.instanceMatrix.needsUpdate = true;
      shirt.instanceColor.needsUpdate = sleeve.instanceColor.needsUpdate = true;
      q.setFromAxisAngle(UP, rt * 0.9);
      for (let i = 0; i < crates.length; i++) { const k = crates[i]; crateBox.setMatrixAt(i, k.taken ? ZERO : W.compose(p.set(k.x, 0.6 + Math.sin(rt * 2 + k.x) * 0.08, k.z), q, one)); }
      crateBox.instanceMatrix.needsUpdate = true;
    },
  };
}
