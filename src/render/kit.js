// 天轴回响 — village houses assembled from modular CC0 building pieces
// (Quaternius "Medieval Village MegaKit", CC0 1.0). Layouts, colours and placement are our own.
import * as THREE from 'three';
import { loadAsset } from './assetload.js';
import { mergeGeometries } from '../../vendor/addons/utils/BufferGeometryUtils.js';
import { gradTex, outlineMat } from './models.js';

let KIT = null;
export async function loadKit(url = 'assets/village.json') {
  const g = await loadAsset(url);
  KIT = {}; for (const c of g.scene.children) KIT[c.name] = c;
  return KIT;
}
const toonCache = new Map();
function toonOf(std, tint) {
  const key = std.name + (tint || '');
  if (toonCache.has(key)) return toonCache.get(key);
  const m = new THREE.MeshToonMaterial({ map: std.map || null, color: std.color.clone(), gradientMap: gradTex, transparent: std.transparent, alphaTest: std.alphaTest || (std.map && std.transparent ? 0.5 : 0), side: std.side });
  if (tint) m.color.multiply(new THREE.Color(tint));
  if (m.alphaTest) m.transparent = false;
  toonCache.set(key, m); return m;
}

// collect piece meshes into per-material geometry buckets
function addPiece(buckets, name, x, y, z, ry, tints, sx = 1) {
  const src = KIT[name]; if (!src) { console.warn('kit piece missing', name); return; }
  const M = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sx, 1, 1));
  src.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(src.matrixWorld).invert();
  src.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const local = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const full = new THREE.Matrix4().multiplyMatrices(M, local);
    const parts = o.geometry.groups && o.geometry.groups.length ? o.geometry.groups : [{ start: 0, count: Infinity, materialIndex: 0 }];
    for (const gr of parts) {
      const mat = mats[gr.materialIndex || 0];
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      if (parts.length > 1) { const s = gr.start, c = Math.min(gr.count, g.attributes.position.count - s); const ng = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) if (g.attributes[k]) { const a = g.attributes[k]; ng.setAttribute(k, new THREE.BufferAttribute(a.array.slice(s * a.itemSize, (s + c) * a.itemSize), a.itemSize)); } g = ng; }
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.applyMatrix4(full);
      const key = mat.name; (buckets[key] ||= { mat: toonOf(mat, tints && tints[mat.name]), geos: [] }).geos.push(g);
    }
  });
}

/**
 * nx, nz: wall segments (2 m each) along x and z. style: 'plaster' | 'brick'. roofTint: colour multiplier for tiles.
 * Returns { group, w, d, h, roofTop }.
 */
export function buildKitHouse({ nx = 3, nz = 3, style = 'plaster', door = 'front', roofTint = null, wallTint = null, chimney = true, vines = false, seed = 1 } = {}) {
  const b = {}; const W = nx * 2, D = nz * 2, H = 3.12; let doorX = 0;
  const tints = { MI_RoundTiles: roofTint, MI_Plaster: wallTint || 0xe8dcc4 };
  const wallSet = style === 'brick'
    ? { plain: 'Wall_UnevenBrick_Straight', door: 'Wall_UnevenBrick_Door_Round', win: 'Wall_UnevenBrick_Window_Wide_Round' }
    : { plain: 'Wall_Plaster_Straight', door: 'Wall_Plaster_Door_Round', win: 'Wall_Plaster_Window_Wide_Round', grid: 'Wall_Plaster_WoodGrid' };
  let r = seed; const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  const side = (n, place) => { for (let i = 0; i < n; i++) place(i, -n + 1 + i * 2); };
  const pick = (isDoor) => isDoor ? wallSet.door : (rnd() < 0.55 ? wallSet.win : (wallSet.grid && rnd() < 0.5 ? wallSet.grid : wallSet.plain));
  side(nx, (i, o) => { const isDoor = door === 'front' && i === Math.floor(nx / 2); addPiece(b, pick(isDoor), o, 0, -D / 2, 0, tints); if (isDoor) doorX = o; });
  side(nx, (i, o) => addPiece(b, pick(false), o, 0, D / 2, Math.PI, tints));
  side(nz, (i, o) => addPiece(b, pick(door === 'side' && i === 0), -W / 2, 0, o, Math.PI / 2, tints));
  side(nz, (i, o) => addPiece(b, pick(false), W / 2, 0, o, -Math.PI / 2, tints));
  const corner = style === 'brick' ? 'Corner_Exterior_Brick' : 'Corner_Exterior_Wood';
  for (const [x, z] of [[-W / 2, -D / 2], [W / 2, -D / 2], [-W / 2, D / 2], [W / 2, D / 2]]) addPiece(b, corner, x, 0, z, 0, tints);
  // roof: pick the closest kit roof and stretch it to the footprint
  const roofs = { '4x4': [4, 4], '4x6': [4, 6], '6x6': [6, 6], '6x8': [6, 8], '8x8': [8, 8], '8x10': [8, 10] };
  let best = '6x8', bd = 1e9; for (const [k, [a, c]] of Object.entries(roofs)) { const dd = Math.abs(a - W) + Math.abs(c - D); if (dd < bd) { bd = dd; best = k; } }
  const [ra, rc] = roofs[best];
  const roof = KIT['Roof_RoundTiles_' + best];
  addPiece(b, 'Roof_RoundTiles_' + best, 0, H, 0, 0, tints, W / ra);
  // gable ends close the triangle under the roof
  const gw = W <= 4 ? 4 : W <= 6 ? 6 : 8;
  addPiece(b, 'Roof_Front_Brick' + gw, 0, H, -D / 2, 0, tints, W / gw); addPiece(b, 'Roof_Front_Brick' + gw, 0, H, D / 2, Math.PI, tints, W / gw);
  if (chimney) addPiece(b, 'Prop_Chimney', W / 2 - 1.2, H + 0.4, D / 2 - 1.5, 0, tints);
  if (vines) addPiece(b, 'Prop_Vine4', -W / 2 + 0.6, 0.2, -D / 2 - 0.35, 0, tints);
  const group = new THREE.Group(); const olGeos = [];
  for (const { mat, geos } of Object.values(b)) {
    const g = mergeGeometries(geos, false); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; group.add(m);
    if (!mat.alphaTest) olGeos.push(g);
  }
  // all pieces share the outline material, so the whole shell gets one outline mesh instead of one per material
  if (olGeos.length) { const og = mergeGeometries(olGeos.map((g) => { const c = new THREE.BufferGeometry(); c.setAttribute('position', g.attributes.position); c.setAttribute('normal', g.attributes.normal); return c; }), false); og.computeBoundingSphere();
    const o = new THREE.Mesh(og, outlineMat); o.userData.isOutline = true; group.add(o); }
  const rb = new THREE.Box3().setFromObject(roof);
  // the door is its own hinged mesh so it can swing open
  const doorG = new THREE.Group(); doorG.position.set(doorX - 0.55, 0, -D / 2 - 0.02); group.add(doorG);
  { const db = {}; addPiece(db, 'Door_1_Round', 0, 0, 0, 0, tints);
    for (const { mat, geos } of Object.values(db)) { const g = mergeGeometries(geos, false); const m = new THREE.Mesh(g, mat); m.castShadow = true; doorG.add(m); const o = new THREE.Mesh(g, outlineMat); o.userData.isOutline = true; doorG.add(o); } }
  return { group, door: doorG, doorX, w: W, d: D, h: H, roofTop: H + rb.max.y };
}

// a single kit prop as one merged, outlined mesh group (e.g. crates)
export function buildKitProp(name, tint) {
  const b = {}; addPiece(b, name, 0, 0, 0, 0, tint ? { MI_WoodTrim: tint, MI_WoodTrim_Wear: tint } : null);
  const group = new THREE.Group();
  for (const { mat, geos } of Object.values(b)) {
    const g = mergeGeometries(geos, false); g.computeBoundingBox(); const c = new THREE.Vector3(); g.boundingBox.getCenter(c); g.translate(-c.x, -c.y, -c.z); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; group.add(m);
    const o = new THREE.Mesh(g, outlineMat); o.userData.isOutline = true; group.add(o);
  }
  return group;
}

// interior floor tiles (2 m kit floor pieces)
export function buildKitFloor(nx, nz) {
  const b = {}; for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) addPiece(b, 'Floor_WoodDark', -nx + 1 + i * 2, 0, -nz + 1 + j * 2, 0, null);
  const group = new THREE.Group();
  for (const { mat, geos } of Object.values(b)) { const m = new THREE.Mesh(mergeGeometries(geos, false), mat); m.receiveShadow = true; group.add(m); }
  return group;
}
