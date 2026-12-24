// Reads the geometry of one of our GLB models in plain node (meshopt + quantization), in metres.
import { readFileSync } from 'node:fs';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }, SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

/** { count, pos, nor, rib, index } of a model file; pos and nor are flat xyz arrays. */
export async function readGlb(path) {
  await MeshoptDecoder.ready;
  const f = readFileSync(path), n = f.readUInt32LE(12), j = JSON.parse(f.subarray(20, 20 + n)), bin = f.subarray(28 + n);
  const view = (i) => {
    const v = j.bufferViews[i], m = v.extensions?.EXT_meshopt_compression;
    if (!m) return { data: Uint8Array.from(bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength)), stride: v.byteStride };
    const out = new Uint8Array(m.count * m.byteStride);
    MeshoptDecoder.decodeGltfBuffer(out, m.count, m.byteStride, bin.subarray(m.byteOffset || 0, (m.byteOffset || 0) + m.byteLength), m.mode, m.filter);
    return { data: out, stride: m.byteStride };
  };
  const read = (i) => {
    const a = j.accessors[i], T = TYPES[a.componentType], k = SIZE[a.type];
    if (a.bufferView == null) return new Float64Array(a.count * k);   // glTF: no buffer means all zeros
    const { data, stride } = view(a.bufferView);
    const st = (stride || k * T.BYTES_PER_ELEMENT) / T.BYTES_PER_ELEMENT, src = new T(data.buffer, a.byteOffset || 0), out = new Float64Array(a.count * k);
    for (let r = 0; r < a.count; r++) for (let c = 0; c < k; c++) out[r * k + c] = a.normalized ? Math.max(-1, src[r * st + c] / NORM[a.componentType]) : src[r * st + c];
    return out;
  };
  const p = j.meshes[0].primitives[0], node = j.nodes.find((x) => x.mesh === 0), A = p.attributes;
  const pos = read(A.POSITION), nor = read(A.NORMAL), s = node.scale || [1, 1, 1], t = node.translation || [0, 0, 0];
  for (let i = 0; i < pos.length; i++) pos[i] = pos[i] * s[i % 3] + t[i % 3];
  return { count: pos.length / 3, pos, nor, rib: A._RIB == null ? null : read(A._RIB), index: read(p.indices) };
}
