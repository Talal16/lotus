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
// Prints on every area (sleeves, sleeve edges, collar…): pass { areas: [{ id, w, h, frame }] } (cm; frames as in
// platform/web/shared/frames.js) and use g.setAreas(atlasCanvas, { front: [x, y, w, h], … }) instead of setPrint.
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

// Print areas in the shader: frames are packed so that only the areas in use cost anything.
const MAX_AREAS = 7;
/** areaAt(i, p, n) → (u, v in metres from the area centre, how much ink the fabric takes there). Twin of surface() in frames.js. */
export const AREA_GLSL = `
uniform vec3 aC[${MAX_AREAS}];uniform vec3 aX[${MAX_AREAS}];uniform vec3 aY[${MAX_AREAS}];uniform vec3 aN[${MAX_AREAS}];uniform vec4 aP[${MAX_AREAS}];
vec3 areaAt(int i,vec3 p,vec3 n){
  vec3 q=p-aC[i];float a=dot(q,aX[i]),d=dot(q,aN[i]),r=aP[i].x,u=a,off=abs(d);vec3 o=aN[i];
  if(r>0.){float h=length(vec2(a,d+r));u=r*atan(a,d+r);o=(aX[i]*a+aN[i]*(d+r))/max(h,1e-5);off=abs(h-r);}
  return vec3(u,dot(q,aY[i])+aP[i].y*u*u,smoothstep(.05,.3,dot(n,o))*(1.-smoothstep(aP[i].z*.8,aP[i].z,off)));
}`;
export function areaUniforms(THREE) {
  const v = (T) => ({ value: Array.from({ length: MAX_AREAS }, () => new T()) });
  return { aC: v(THREE.Vector3), aX: v(THREE.Vector3), aY: v(THREE.Vector3), aN: v(THREE.Vector3), aP: v(THREE.Vector4) };
}
export function putFrame(U, i, f) { U.aC.value[i].fromArray(f.c); U.aX.value[i].fromArray(f.x); U.aY.value[i].fromArray(f.y); U.aN.value[i].fromArray(f.n); U.aP.value[i].set(f.r, f.b, f.t, 0); }

const LEGACY = {
  head: `uniform sampler2D pF;uniform sampler2D pB;uniform vec3 fC;uniform vec3 bC;
vec4 tap(sampler2D t,vec2 uv){return (uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.)?vec4(0):texture2D(t,uv);}`,
  ink: `vec4 f=tap(pF,vec2(vOP.x/fC.z+.5,(vOP.y-fC.y)/fC.z+.5))*smoothstep(.05,.3,n.z)*step(0.,vOP.z)*(1.-rib);
  vec4 b=tap(pB,vec2(-vOP.x/bC.z+.5,(vOP.y-bC.y)/bC.z+.5))*smoothstep(.05,.3,-n.z)*step(vOP.z,0.)*(1.-rib);
  if(!gl_FrontFacing){f=vec4(0);b=vec4(0);}
  float ink=max(f.a,b.a);
  diffuseColor.rgb=mix(diffuseColor.rgb,f.rgb,f.a*.95);diffuseColor.rgb=mix(diffuseColor.rgb,b.rgb,b.a*.95);`,
};
// One atlas texture for all areas (cheap phones have few texture units). Colours are premultiplied, so edges have no dark
// fringe; the gradients are taken per area, so the borders between areas have no mip seams.
const AREAS_GL = {
  head: `uniform sampler2D aT;uniform int aCount;uniform vec2 aS[${MAX_AREAS}];uniform vec4 aR[${MAX_AREAS}];${AREA_GLSL}`,
  ink: `float ink=0.;
  for(int i=0;i<${MAX_AREAS};i++){if(i>=aCount)break;
    vec3 q=areaAt(i,vOP,n);vec2 s=q.xy/aS[i]+.5,uv=aR[i].xy+s*aR[i].zw,gx=dFdx(uv),gy=dFdy(uv);
    if(q.z>0.&&s.x>0.&&s.x<1.&&s.y>0.&&s.y<1.&&gl_FrontFacing){vec4 t=textureGrad(aT,uv,gx,gy);float k=t.a*q.z*.95;
      if(k>0.){diffuseColor.rgb=mix(diffuseColor.rgb,sRGBTransferEOTF(vec4(t.rgb/t.a,1.)).rgb,k);ink=max(ink,k);}}}`,
};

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
export async function createGarment(THREE, GLTFLoader, url, { fit = 'regular', color = '#f4f3ef', knit = 0.22, meshopt = null, areas = null } = {}) {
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
  const gl = areas ? AREAS_GL : LEGACY;
  const U = {
    ...(areas
      ? { ...areaUniforms(THREE), aT: { value: EMPTY(THREE) }, aCount: { value: 0 }, aS: { value: Array.from({ length: MAX_AREAS }, () => new THREE.Vector2(1, 1)) }, aR: { value: Array.from({ length: MAX_AREAS }, () => new THREE.Vector4()) } }
      : { pF: { value: EMPTY(THREE) }, pB: { value: EMPTY(THREE) },
        fC: { value: new THREE.Vector3(0, fy, 1e3) }, bC: { value: new THREE.Vector3(0, by, 1e3) } }),   // z = print width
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
uniform sampler2D knitT;uniform sampler2D aoT;uniform float knitS;uniform float ribProc;
varying vec3 vOP;varying vec3 vON;varying float vRib;varying float vAO;varying vec2 vKU;
${gl.head}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  float ao=texture2D(aoT,vNormalMapUv).r*vAO;float rib=smoothstep(.3,.7,vRib);
  vec3 n=normalize(vON);
  ${gl.ink}
  diffuseColor.rgb*=mix(1.,ao,.75)*(1.-rib*.06)*(gl_FrontFacing?1.:.7);`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.sheenColor*=1.-ink*.85;')   // ink has no fuzz: without this, prints look washed out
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
  /** Prints from one canvas: `rects` says where each area's drawing is in it (px); `redrawn` = upload it again. No canvas = no prints. */
  function setAreas(atlas, rects = {}, redrawn = true) {
    const on = atlas ? areas.filter((a) => rects[a.id]) : [];
    on.forEach((a, i) => { const [x, y, w, h] = rects[a.id]; putFrame(U, i, a.frame); U.aS.value[i].set(a.w / 100, a.h / 100); U.aR.value[i].set(x / atlas.width, y / atlas.height, w / atlas.width, h / atlas.height); });
    U.aCount.value = on.length;
    if (!on.length) { if (U.aT.value.isCanvasTexture) { U.aT.value.dispose(); U.aT.value = EMPTY(THREE); } return; }
    if (U.aT.value.image !== atlas) {
      U.aT.value.dispose();
      const t = new THREE.CanvasTexture(atlas); t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = true; t.flipY = false; t.anisotropy = 4; U.aT.value = t;
    }
    if (redrawn) U.aT.value.needsUpdate = true;
  }
  setColor(color);
  return { mesh, material: mat, geometry: geo, setColor, setPrint, setAreas, bounds: geo.boundingBox,
    dispose() { geo.dispose(); mat.dispose(); gm.dispose(); for (const t of [gm.normalMap, U.knitT.value, U.aoT.value, U.aT?.value, U.pF?.value, U.pB?.value]) t?.dispose(); } };
}
