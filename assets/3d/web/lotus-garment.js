// LOTUS garment renderer for three.js (tested with three@0.170).
// Loads one of the models in ../models, gives it a fabric material with knit detail,
// rib knit on collars/cuffs/waistbands, baked seams + AO, and front/back print projection.
//
//   import { createGarment } from './lotus-garment.js';
//   import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
//   const g = await createGarment(THREE, GLTFLoader, '/3d/models/regular.glb', { fit: 'regular', meshopt: MeshoptDecoder });
//   scene.add(g.mesh);
//   g.setColor('#1c2a48');
//   g.setPrint('front', canvasOrImage, { size: 0.3 });   // size = print width in metres
//   g.setPrint('back', null);                           // remove
//
// Scene expectations: an environment map (e.g. RoomEnvironment through PMREMGenerator),
// renderer.outputColorSpace = SRGBColorSpace and AgX/ACES tone mapping.

// Print centre height (glTF y, metres) per model: front, back
export const PRINT_CENTRE = {
  regular: [1.24, 1.22], oversize: [1.20, 1.18], slim: [1.25, 1.23], crop: [1.29, 1.28],
  longsleeve: [1.24, 1.22], polo: [1.26, 1.22], hoodie: [1.29, 1.24],
};

function knitTexture(THREE) {
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), h = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x / N * 8) % 1, v = (y / N * 10) % 1, leg = Math.abs(u - .5);
    const s = Math.max(0, 1 - Math.abs(v - leg * 1.4 - .15) * 5); h[y * N + x] = s * (.6 + .4 * Math.sin(u * Math.PI));
  }
  const im = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const hx = h[y * N + (x + 1) % N] - h[y * N + (x + N - 1) % N], hy = h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x];
    const nx = -hx * 1.2, ny = -hy * 1.2, l = Math.hypot(nx, ny, 1), i = (y * N + x) * 4;
    im.data[i] = (nx / l * .5 + .5) * 255; im.data[i + 1] = (ny / l * .5 + .5) * 255; im.data[i + 2] = (1 / l * .5 + .5) * 255; im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8;
  return t;
}

const WHITE = (THREE) => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t; };
const EMPTY = (THREE) => { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; };

// Models are shipped meshopt-compressed + quantized (KHR_mesh_quantization), so the
// positions are normalised ints with a scale/offset on the node. Bake that back into
// float metres, because the shaders below read object-space position directly.
function bakeQ(THREE, o) {
  o.updateWorldMatrix(true, false); const g = o.geometry;
  for (const k of ['position', 'normal', 'tangent', 'uv']) {
    const a = g.attributes[k]; if (!a || a.array instanceof Float32Array) continue;
    const f = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) f[i * a.itemSize + j] = a.getComponent(i, j);
    g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
  }
  g.applyMatrix4(o.matrixWorld);
  const t = g.attributes.tangent;
  if (t) { const v = new THREE.Vector3(), n = new THREE.Matrix3().setFromMatrix4(o.matrixWorld);
    for (let i = 0; i < t.count; i++) { v.set(t.getX(i), t.getY(i), t.getZ(i)).applyMatrix3(n).normalize(); t.setXYZ(i, v.x, v.y, v.z); } }
  return g;
}

// Pass a GLTFLoader that already has setMeshoptDecoder(MeshoptDecoder) (three/addons/libs/meshopt_decoder.module.js),
// or the GLTFLoader class plus { meshopt: MeshoptDecoder } in options.
export async function createGarment(THREE, GLTFLoader, url, { fit = 'regular', color = '#f4f3ef', knit = 0.22, meshopt = null } = {}) {
  const ld = typeof GLTFLoader === 'function' ? new GLTFLoader() : GLTFLoader;
  if (meshopt) ld.setMeshoptDecoder(meshopt);
  const gltf = await ld.loadAsync(url);
  let src; gltf.scene.traverse(o => { if (o.isMesh) src = o; });
  const geo = bakeQ(THREE, src), gm = src.material;

  // cylindrical coords for the knit pattern (independent of the bake UVs)
  const p = geo.attributes.position, kuv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { kuv[i * 2] = Math.atan2(p.getX(i), p.getZ(i)) / (2 * Math.PI) * 34; kuv[i * 2 + 1] = p.getY(i) * 34; }
  geo.setAttribute('kuv', new THREE.BufferAttribute(kuv, 2));
  if (!geo.attributes._rib) geo.setAttribute('_rib', new THREE.BufferAttribute(new Float32Array(p.count), 1));
  const hasAO = !!geo.attributes._ao;   // simulated models carry AO per vertex and ribs in the normal map
  if (!hasAO) geo.setAttribute('_ao', new THREE.BufferAttribute(new Float32Array(p.count).fill(1), 1));
  geo.computeBoundingBox();

  const [fy, by] = PRINT_CENTRE[fit] || PRINT_CENTRE.regular;
  const U = {
    pF: { value: EMPTY(THREE) }, pB: { value: EMPTY(THREE) },
    fC: { value: new THREE.Vector3(0, fy, 1e3) }, bC: { value: new THREE.Vector3(0, by, 1e3) },   // z = print width
    knitT: { value: knitTexture(THREE) }, aoT: { value: gm.aoMap || WHITE(THREE) }, knitS: { value: knit }, ribProc: { value: hasAO ? 0 : 1 },
  };
  gm.normalMap.anisotropy = 8;
  const mat = new THREE.MeshPhysicalMaterial({
    color, roughness: .9, metalness: 0, sheen: 1, sheenRoughness: .55, side: THREE.DoubleSide,
    normalMap: gm.normalMap, normalScale: gm.normalScale.clone(),
  });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float _rib;attribute float _ao;attribute vec2 kuv;\nvarying vec3 vOP;varying vec3 vON;varying float vRib;varying float vAO;varying vec2 vKU;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP=position;vON=normal;vRib=_rib;vAO=_ao;vKU=kuv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D pF;uniform sampler2D pB;uniform vec3 fC;uniform vec3 bC;uniform sampler2D knitT;uniform sampler2D aoT;uniform float knitS;uniform float ribProc;
varying vec3 vOP;varying vec3 vON;varying float vRib;varying float vAO;varying vec2 vKU;
vec4 tap(sampler2D t,vec2 uv){return (uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.)?vec4(0):texture2D(t,uv);}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  float ao=texture2D(aoT,vNormalMapUv).r*vAO;float rib=smoothstep(.3,.7,vRib);
  vec3 n=normalize(vON);
  vec4 f=tap(pF,vec2(vOP.x/fC.z+.5,(vOP.y-fC.y)/fC.z+.5))*smoothstep(.05,.3,n.z)*step(0.,vOP.z)*(1.-rib);
  vec4 b=tap(pB,vec2(-vOP.x/bC.z+.5,(vOP.y-bC.y)/bC.z+.5))*smoothstep(.05,.3,-n.z)*step(vOP.z,0.)*(1.-rib);
  if(!gl_FrontFacing){f=vec4(0);b=vec4(0);}
  float ink=max(f.a,b.a);
  diffuseColor.rgb=mix(diffuseColor.rgb,f.rgb,f.a*.95);diffuseColor.rgb=mix(diffuseColor.rgb,b.rgb,b.a*.95);
  diffuseColor.rgb*=mix(1.,ao,.75)*(1.-rib*.06)*(gl_FrontFacing?1.:.7);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor-ink*.12+rib*.04,0.,1.);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition);vec2 s0=dFdx(vKU),s1=dFdy(vKU);vec3 N=normal;
   vec3 q1p=cross(q1,N),q0p=cross(N,q0);vec3 T=q1p*s0.x+q0p*s1.x,B=q1p*s0.y+q0p*s1.y;float dt=max(dot(T,T),dot(B,B));float sc=dt==0.?0.:inversesqrt(dt);
   vec3 kn=texture2D(knitT,vKU).xyz*2.-1.;vec3 rn=normalize(vec3(cos(vKU.x*25.13)*.55,0.,1.));
   kn=mix(kn,mix(vec3(0,0,1),rn,ribProc),rib);kn.xy*=mix(knitS,1.,rib*ribProc)*(1.-ink*.85);
   normal=normalize(mat3(T*sc,B*sc,N)*normalize(kn));}`);
  };
  const mesh = new THREE.Mesh(geo, mat);

  function setColor(hex) {
    mat.color.set(hex);
    const c = new THREE.Color(hex), L = .2126 * c.r + .7152 * c.g + .0722 * c.b;   // linear luminance
    mat.sheenColor.set(hex).lerp(new THREE.Color('#ffffff'), L > .3 ? .55 : .22); mat.sheen = L > .3 ? 1 : .6;
  }
  function setPrint(side, image, { size = .3 } = {}) {
    const u = side === 'back' ? U.pB : U.pF, cen = side === 'back' ? U.bC : U.fC;
    if (u.value.isCanvasTexture || u.value.isTexture && u.value.image?.width > 1) u.value.dispose?.();
    if (!image) { u.value = EMPTY(THREE); cen.value.z = 1e3; return; }
    const t = new THREE.CanvasTexture(image); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    u.value = t; cen.value.z = size;
  }
  setColor(color);
  return { mesh, material: mat, geometry: geo, setColor, setPrint, bounds: geo.boundingBox,
    dispose() { geo.dispose(); mat.dispose(); U.knitT.value.dispose(); } };
}
