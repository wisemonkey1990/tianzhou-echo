// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { gradTex } from '../render/models.js';
import { clamp, fbm, lerp, ridged, smooth, vnoise } from '../core/util.js';
import { scene } from '../core/renderer.js';

// ---------- world heightfield ----------
const WH = 500, N = 320, STEP = (WH * 2) / N, NP = N + 1;
const SEA = 0;
const FLATS = [
  { id: 'village', x: -60, z: 140, r: 46, f: 30 },
  { id: 'plaza', x: 0, z: 0, r: 34, f: 24 },
  { id: 's0', x: -130, z: 215, r: 9, f: 10 },
  { id: 's1', x: -285, z: -40, r: 9, f: 10 },
  { id: 's2', x: 70, z: -275, r: 10, f: 14 },
  { id: 's3', x: 285, z: 295, r: 9, f: 10 },
  { id: 't0', x: -175, z: 70, r: 8, f: 10 },
  { id: 't1', x: 205, z: -120, r: 8, f: 10 },
  { id: 'lakehut', x: 112, z: 78, r: 10, f: 10 },
  { id: 'camp1', x: -250, z: 60, r: 8, f: 8 },
  { id: 'camp2', x: 250, z: 210, r: 8, f: 8 },
  { id: 'camp3', x: 20, z: -200, r: 8, f: 10 },
  { id: 'm4', x: 60, z: 110, r: 8, f: 10 }, { id: 'm5', x: -200, z: -150, r: 8, f: 10 }, { id: 'm6', x: 175, z: -20, r: 8, f: 10 }, { id: 'm7', x: -70, z: -110, r: 8, f: 10 }, { id: 'm8', x: 300, z: 40, r: 8, f: 10 },
];
function baseH(x, z) {
  const d = Math.hypot(x, z);
  let h = 12 + fbm(x * 0.006, z * 0.006, 5) * 26;
  h += Math.max(0, fbm(x * 0.0032 + 7, z * 0.0032 - 3, 3)) * 46;
  const north = smooth(-110, -330, z);
  h += north * (40 + ridged(x * 0.0085, z * 0.0085, 4) * 150);
  const des = 1 - smooth(110, 210, Math.hypot(x - 260, z - 280));
  h = lerp(h, 7 + Math.sin(x * 0.045 + vnoise(x * 0.01, z * 0.01) * 3) * 2.5 + fbm(x * 0.02, z * 0.02, 2) * 3, des);
  const lk = 1 - smooth(36, 88, Math.hypot(x - 170, z - 115));
  h = lerp(h, -9, lk);
  const coast = smooth(370, 470, d + fbm(x * 0.01, z * 0.01, 2) * 40);
  h = lerp(h, -28, coast);
  return h;
}
for (const f of FLATS) f.h = Math.max(baseH(f.x, f.z), 4);
FLATS.find((f) => f.id === 'village').h = Math.max(FLATS.find((f) => f.id === 'village').h, 8);
function rawH(x, z) {
  let h = baseH(x, z);
  for (const f of FLATS) { const w = 1 - smooth(f.r, f.r + f.f, Math.hypot(x - f.x, z - f.z)); if (w > 0) h = lerp(h, f.h, w); }
  return h;
}
const HT = new Float32Array(NP * NP);
for (let j = 0; j < NP; j++) for (let i = 0; i < NP; i++) HT[j * NP + i] = rawH(-WH + i * STEP, -WH + j * STEP);
function terrainH(x, z) {
  if (x < -WH || x > WH || z < -WH || z > WH) return x > 1500 ? -9999 : -30;
  const gx = (x + WH) / STEP, gz = (z + WH) / STEP;
  const i = Math.min(Math.floor(gx), N - 1), j = Math.min(Math.floor(gz), N - 1);
  const fx = gx - i, fz = gz - j;
  const a = HT[j * NP + i], b = HT[j * NP + i + 1], c = HT[(j + 1) * NP + i], d = HT[(j + 1) * NP + i + 1];
  // match PlaneGeometry triangulation (diag from b to c)
  if (fx + fz <= 1) return a + (b - a) * fx + (c - a) * fz;
  return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}
function terrainGrad(x, z) { const e = 1.2; return [(terrainH(x + e, z) - terrainH(x - e, z)) / (2 * e), (terrainH(x, z + e) - terrainH(x, z - e)) / (2 * e)]; }
function biome(x, z, h) {
  if (Math.hypot(x - 260, z - 280) < 170 && h < 30) return 'desert';
  if (h > 95) return 'snow';
  if (z < -150 && h > 50) return 'alpine';
  if (fbm(x * 0.01 + 40, z * 0.01, 3) + (x < -150 ? 0.25 : 0) > 0.12) return 'forest';
  return 'meadow';
}

// terrain mesh with vertex colors
const grassDensity = new Float32Array(NP * NP);
const terrain = (() => {
  const g = new THREE.PlaneGeometry(WH * 2, WH * 2, N, N); g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
  const C = (h) => new THREE.Color(h);
  const cs = { grass: C(0x7fb84e), grass2: C(0x5c9a3c), forest: C(0x4d8636), sand: C(0xe3cf95), desert: C(0xe6b873), rock: C(0x8d8478), rock2: C(0x6c6a70), snow: C(0xf3f6fb), alpine: C(0x8fa56b), mud: C(0x7d6a4c), path: C(0xc8b088) };
  const c = new THREE.Color();
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k), z = pos.getZ(k), i = k % NP, j = Math.floor(k / NP);
    const h = HT[k]; pos.setY(k, h);
    const hx = HT[j * NP + Math.min(i + 1, N)] - HT[j * NP + Math.max(i - 1, 0)], hz = HT[Math.min(j + 1, N) * NP + i] - HT[Math.max(j - 1, 0) * NP + i];
    const slope = Math.hypot(hx, hz) / (2 * STEP);
    const b = biome(x, z, h); let gd = 0;
    if (h < 1.6) c.copy(h < -3 ? cs.mud : cs.sand);
    else if (b === 'desert') c.copy(cs.desert).lerp(cs.sand, (vnoise(x * 0.05, z * 0.05) + 1) * 0.3);
    else if (b === 'snow') c.copy(cs.snow);
    else if (b === 'alpine') { c.copy(cs.alpine).lerp(cs.rock, (vnoise(x * 0.04, z * 0.04) + 1) * 0.3); gd = 0.35; }
    else if (b === 'forest') { c.copy(cs.forest).lerp(cs.grass2, (vnoise(x * 0.03, z * 0.03) + 1) * 0.5); gd = 0.9; }
    else { c.copy(cs.grass).lerp(cs.grass2, (vnoise(x * 0.02, z * 0.02) + 1) * 0.45); gd = 1; }
    if (slope > 0.75) { c.lerp((vnoise(x * 0.1, z * 0.1) > 0 ? cs.rock : cs.rock2), smooth(0.75, 1.05, slope)); gd *= 1 - smooth(0.6, 0.9, slope); }
    // paths: village to plaza & shrines
    const pv = pathDist(x, z); if (pv < 3.2 && h > 1.6 && b !== 'snow') { c.lerp(cs.path, 0.75 * (1 - pv / 3.2)); gd *= pv / 3.2; }
    if (h < 2.2) gd = 0;
    grassDensity[k] = gd;
    col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  const tmat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradTex });
  // painterly ground detail: macro colour patches, fine grain, rock on steep slopes, warm dirt in hollows
  tmat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vWP; varying vec3 vWN;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz; vWN=normalize(mat3(modelMatrix)*objectNormal);');
    sh.fragmentShader = `varying vec3 vWP; varying vec3 vWN;
      float th(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float tn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(th(i),th(i+vec2(1,0)),f.x),mix(th(i+vec2(0,1)),th(i+vec2(1,1)),f.x),f.y); }
      ` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { float macro=tn(vWP.xz*.035)*.6+tn(vWP.xz*.11)*.4; float grain=tn(vWP.xz*1.7)*.5+tn(vWP.xz*4.3)*.5;
        float dist=length(vWP-cameraPosition); float near=1.-smoothstep(40.,140.,dist);
        diffuseColor.rgb*=mix(.9,1.08,macro)*mix(1.,mix(.92,1.06,grain),near);
        float slope=1.-clamp(vWN.y,0.,1.);
        vec3 rock=vec3(.52,.5,.47)*mix(.85,1.1,tn(vWP.xz*.6+vWP.y*.3));
        diffuseColor.rgb=mix(diffuseColor.rgb,rock,smoothstep(.32,.55,slope)*.85);
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.06,.98,.86),smoothstep(.55,.8,macro)*.4); }`);
  };
  // The whole field stays one mesh (the map reads its colours) but is drawn as CHUNKS×CHUNKS tiles, so
  // tiles behind the camera or off to the side are frustum-culled instead of all 205k triangles going
  // to the GPU every frame. Each tile copies the vertices it uses, normals included (computed on the
  // whole field above), so shading across tile edges is exactly what it was.
  const m = new THREE.Mesh(g, tmat);
  m.receiveShadow = true;
  const CHUNKS = 8, CS = N / CHUNKS, idx = g.index.array, keys = ['position', 'normal', 'color'], src = keys.map((k) => g.attributes[k].array);
  const tiles = new THREE.Group();
  for (let cj = 0; cj < CHUNKS; cj++) for (let ci = 0; ci < CHUNKS; ci++) {
    const remap = new Map(), dst = src.map(() => new Float32Array((CS + 1) * (CS + 1) * 3)), ix = [];
    const vert = (k) => { let r = remap.get(k); if (r === undefined) { r = remap.size; remap.set(k, r); for (let a = 0; a < 3; a++) dst[a].set(src[a].subarray(k * 3, k * 3 + 3), r * 3); } return r; };
    // the field's own triangles (PlaneGeometry: 6 indices per cell, row by row), same winding
    for (let j = cj * CS; j < (cj + 1) * CS; j++) for (let i = ci * CS; i < (ci + 1) * CS; i++) { const o = (j * N + i) * 6; for (let t = 0; t < 6; t++) ix.push(vert(idx[o + t])); }
    const cg = new THREE.BufferGeometry(); keys.forEach((k, a) => cg.setAttribute(k, new THREE.BufferAttribute(dst[a], 3)));
    cg.setIndex(ix); cg.computeBoundingSphere();
    const t = new THREE.Mesh(cg, tmat); t.receiveShadow = true; t.matrixAutoUpdate = false; tiles.add(t);
  }
  tiles.matrixAutoUpdate = false; scene.add(tiles);
  return m;
})();
function pathDist(x, z) {
  const segs = [[-60, 140, 0, 0], [-60, 140, -130, 215], [-60, 140, 112, 78], [0, 0, 205, -120], [0, 0, -175, 70], [-60, 140, -175, 70]];
  let best = 1e9;
  for (const [ax, az, bx, bz] of segs) {
    const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    const wob = vnoise(x * 0.05, z * 0.05) * 2;
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t) + wob);
  }
  return best;
}

// heightmap texture for GPU grass & water foam
const hmTex = (() => {
  const d = new Float32Array(NP * NP * 4);
  for (let k = 0; k < NP * NP; k++) { d[k * 4] = HT[k]; d[k * 4 + 1] = grassDensity[k]; d[k * 4 + 3] = 1; }
  const t = new THREE.DataTexture(d, NP, NP, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
})();
// grass density at a point (same nearest sample the grass shader's hmG takes)
function grassAt(x, z) { const i = Math.round((x + WH) / STEP), j = Math.round((z + WH) / STEP); if (i < 0 || j < 0 || i > N || j > N) return 0; return grassDensity[j * NP + i]; }
const HM_GLSL = `
uniform sampler2D hmap;
float hmH(vec2 p){ vec2 g=(p+${WH.toFixed(1)})/${STEP.toFixed(5)}; ivec2 i=ivec2(floor(g)); i=clamp(i,ivec2(0),ivec2(${N - 1})); vec2 f=clamp(g-vec2(i),0.,1.);
 float a=texelFetch(hmap,i,0).r,b=texelFetch(hmap,i+ivec2(1,0),0).r,c=texelFetch(hmap,i+ivec2(0,1),0).r,d=texelFetch(hmap,i+ivec2(1,1),0).r;
 return (f.x+f.y<=1.)? a+(b-a)*f.x+(c-a)*f.y : d+(c-d)*(1.-f.x)+(b-d)*(1.-f.y);}
float hmG(vec2 p){ vec2 g=(p+${WH.toFixed(1)})/${STEP.toFixed(5)}; ivec2 i=clamp(ivec2(floor(g+.5)),ivec2(0),ivec2(${N})); return texelFetch(hmap,i,0).g; }
`;

export { WH, SEA, hmTex, HM_GLSL, terrainH, terrainGrad, FLATS, biome, pathDist, NP, HT, terrain, grassAt };
