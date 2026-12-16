// Loads our glTF-in-JSON assets without data: or blob: URLs (some hosts block them by policy).
// Buffers are decoded from base64 by hand and handed to GLTFLoader as an in-memory GLB;
// textures are decoded with createImageBitmap and attached to their materials afterwards.
import * as THREE from './three.module.min.js';
import { GLTFLoader } from './addons/loaders/GLTFLoader.js';

const b64 = (s) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };

export async function loadAsset(url) {
  const res = await fetch(url); if (!res.ok) throw new Error(url + ' HTTP ' + res.status);
  const json = await res.json();
  // single BIN chunk = all buffers concatenated
  const parts = []; let off = 0; const bufOff = [];
  for (const b of json.buffers || []) { const d = b64(b.uri.slice(b.uri.indexOf(',') + 1)); bufOff.push(off); parts.push(d); off += d.length; const pad = (4 - (off % 4)) % 4; parts.push(new Uint8Array(pad)); off += pad; }
  for (const bv of json.bufferViews || []) { bv.byteOffset = (bv.byteOffset || 0) + bufOff[bv.buffer]; bv.buffer = 0; }
  const binLen = off; json.buffers = binLen ? [{ byteLength: binLen }] : [];
  // pull images out; we decode them ourselves
  const images = (json.images || []).map((im) => {
    if (im.uri && im.uri.startsWith('data:')) return { mime: im.uri.slice(5, im.uri.indexOf(';')), bytes: b64(im.uri.slice(im.uri.indexOf(',') + 1)) };
    return null;
  });
  const texOfMat = (json.materials || []).map((m) => { const t = m.pbrMetallicRoughness && m.pbrMetallicRoughness.baseColorTexture; return t ? json.textures[t.index].source : null; });
  for (const m of json.materials || []) { if (m.pbrMetallicRoughness) delete m.pbrMetallicRoughness.baseColorTexture; delete m.normalTexture; delete m.occlusionTexture; delete m.emissiveTexture; if (m.pbrMetallicRoughness) delete m.pbrMetallicRoughness.metallicRoughnessTexture; }
  delete json.images; delete json.textures; delete json.samplers;
  // assemble GLB
  const enc = new TextEncoder(); let js = enc.encode(JSON.stringify(json)); const jsPad = (4 - (js.length % 4)) % 4;
  const total = 12 + 8 + js.length + jsPad + (binLen ? 8 + binLen : 0);
  const glb = new Uint8Array(total); const dv = new DataView(glb.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, js.length + jsPad, true); dv.setUint32(16, 0x4e4f534a, true); glb.set(js, 20); for (let i = 0; i < jsPad; i++) glb[20 + js.length + i] = 0x20;
  if (binLen) { let p = 20 + js.length + jsPad; dv.setUint32(p, binLen, true); dv.setUint32(p + 4, 0x004e4942, true); p += 8; let q = 0; for (const part of parts) { glb.set(part, p + q); q += part.length; } }
  const gltf = await new GLTFLoader().parseAsync(glb.buffer, '');
  // textures
  const cache = {};
  await Promise.all(texOfMat.map(async (src, mi) => {
    if (src == null || !images[src]) return;
    try {
      cache[src] ||= createImageBitmap(new Blob([images[src].bytes], { type: images[src].mime }), { imageOrientation: 'none' }).then((bmp) => { const t = new THREE.Texture(bmp); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; });
      const tex = await cache[src];
      const mat = await gltf.parser.getDependency('material', mi);
      mat.map = tex; mat.needsUpdate = true;
    } catch (e) { console.warn('texture failed', e); }
  }));
  return gltf;
}
