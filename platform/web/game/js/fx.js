// Paint balls, splats and confetti: fixed pools drawn with one instanced mesh each. Nothing is allocated during a match.
import * as THREE from './three.js';
const m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3(), n3 = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
const rnd = (a, b) => a + Math.random() * (b - a);

export function instanced(scene, geo, mat, n) {
  const m = new THREE.InstancedMesh(geo, mat, n);
  m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false; m.count = 0; scene.add(m); return m;
}

export function createFx(scene, { small }) {
  const PM = 260, SM = small ? 160 : 320, QM = small ? 260 : 600;
  const balls = instanced(scene, new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial(), PM);
  const splats = instanced(scene, new THREE.CircleGeometry(1, 12), new THREE.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), SM);
  const bits = instanced(scene, new THREE.BoxGeometry(0.12, 0.12, 0.12), new THREE.MeshLambertMaterial(), QM);
  // live items are shots[0..shotN) and parts[0..partN); removing one swaps it with the last
  const shots = Array.from({ length: PM }, () => ({ x: 0, y: 0, z: 0, vx: 0, vz: 0, speed: 0, life: 0, owner: null, w: null, col: new THREE.Color() }));
  const parts = Array.from({ length: QM }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, s: 1, c: new THREE.Color() }));
  let shotN = 0, partN = 0, splatI = 0;
  const drop = (a, i, last) => { const t = a[i]; a[i] = a[last]; a[last] = t; };
  return {
    shots, get shotN() { return shotN; },
    shoot() { return shotN < PM ? shots[shotN++] : null; },
    endShot(i) { drop(shots, i, --shotN); },
    splat(x, y, z, nx, ny, nz, col, size) {
      n3.set(nx, ny, nz); q1.setFromUnitVectors(Z, n3); s3.setScalar(size * rnd(0.7, 1.15)); p3.set(x + nx * 0.03, y + ny * 0.03, z + nz * 0.03);
      splats.setMatrixAt(splatI, m4.compose(p3, q1, s3)); splats.setColorAt(splatI, col);
      splatI = (splatI + 1) % SM; if (splats.count < SM) splats.count = Math.max(splats.count, splatI || SM);
      splats.instanceMatrix.needsUpdate = splats.instanceColor.needsUpdate = true;
    },
    /** `cols`: a THREE.Color or an array of them. */
    burst(x, y, z, cols, n, speed = 6, size = 1) {
      for (let k = 0; k < n && partN < QM; k++) {
        const q = parts[partN++]; q.p.set(x, y, z); q.v.set(rnd(-1, 1), rnd(0.3, 1.4), rnd(-1, 1)).normalize().multiplyScalar(speed * rnd(0.4, 1));
        q.life = rnd(0.6, 1.3); q.s = size * rnd(0.6, 1.4); q.c.copy(cols.isColor ? cols : cols[(Math.random() * cols.length) | 0]);
      }
    },
    step(dt) { for (let i = partN - 1; i >= 0; i--) { const q = parts[i]; q.life -= dt; if (q.life <= 0) { drop(parts, i, --partN); continue; } q.v.y -= 18 * dt; q.p.addScaledVector(q.v, dt); if (q.p.y < 0.05) { q.p.y = 0.05; q.v.multiplyScalar(0.4); } } },
    sync() {
      for (let i = 0; i < shotN; i++) { const q = shots[i]; balls.setMatrixAt(i, m4.compose(p3.set(q.x, q.y, q.z), q0, s3.setScalar(q.w.size))); balls.setColorAt(i, q.col); }
      if (shotN || balls.count) balls.instanceMatrix.needsUpdate = balls.instanceColor.needsUpdate = true; balls.count = shotN;
      for (let i = 0; i < partN; i++) { const q = parts[i]; bits.setMatrixAt(i, m4.compose(q.p, q0, s3.setScalar(q.s * Math.min(1, q.life * 2)))); bits.setColorAt(i, q.c); }
      if (partN || bits.count) bits.instanceMatrix.needsUpdate = bits.instanceColor.needsUpdate = true; bits.count = partN;
    },
    clear() { shotN = partN = splatI = 0; splats.count = 0; },
  };
}
