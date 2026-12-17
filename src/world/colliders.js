// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { clamp } from '../core/util.js';
import { terrainGrad, terrainH } from './terrain.js';

// ---------- colliders (spatial hash) ----------
const CS = 16, cgrid = new Map(); let colStamp = 0;
function cellsOf(c, fn) {
  const x0 = c.t === 'box' ? c.x0 : c.x - c.r, x1 = c.t === 'box' ? c.x1 : c.x + c.r, z0 = c.t === 'box' ? c.z0 : c.z - c.r, z1 = c.t === 'box' ? c.z1 : c.z + c.r;
  for (let i = Math.floor(x0 / CS); i <= Math.floor(x1 / CS); i++) for (let j = Math.floor(z0 / CS); j <= Math.floor(z1 / CS); j++) fn(i + ',' + j);
}
function addCol(c) { c.climb ??= true; cellsOf(c, (k) => { let a = cgrid.get(k); if (!a) cgrid.set(k, (a = [])); a.push(c); }); return c; }
function remCol(c) { c.dead = true; cellsOf(c, (k) => { const a = cgrid.get(k); if (a) { const i = a.indexOf(c); if (i >= 0) a.splice(i, 1); } }); }
function boxCol(x, y, z, w, h, d, o = {}) { return addCol({ t: 'box', x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + h, z0: z - d / 2, z1: z + d / 2, ...o }); }
function nearCols(x, z, r = 2) {
  colStamp++; const out = [];
  for (let i = Math.floor((x - r) / CS); i <= Math.floor((x + r) / CS); i++) for (let j = Math.floor((z - r) / CS); j <= Math.floor((z + r) / CS); j++) {
    const a = cgrid.get(i + ',' + j); if (!a) continue;
    for (const c of a) if (c._s !== colStamp) { c._s = colStamp; out.push(c); }
  }
  return out;
}
function inFoot(c, x, z, pad = 0) { return c.t === 'box' ? x > c.x0 - pad && x < c.x1 + pad && z > c.z0 - pad && z < c.z1 + pad : (x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + pad) ** 2; }
function groundAt(x, z, y, pad = 0.25) {
  let g = terrainH(x, z), col = null;
  for (const c of nearCols(x, z, 1)) { if (c.noStand || !inFoot(c, x, z, pad)) continue; if (c.y1 <= y + 0.7 && c.y1 > g) { g = c.y1; col = c; } }
  return { h: g, col };
}
function pushOut(p, rad, height, skip = null) {
  let wall = null;
  for (const c of nearCols(p.x, p.z, rad + 1)) {
    if (c === skip || c.y1 <= p.y + 0.55 || c.y0 >= p.y + height) continue;
    if (c.t === 'box') {
      const cx = clamp(p.x, c.x0, c.x1), cz = clamp(p.z, c.z0, c.z1); let dx = p.x - cx, dz = p.z - cz; const d = Math.hypot(dx, dz);
      if (d >= rad) continue;
      if (d > 1e-5) { dx /= d; dz /= d; p.x = cx + dx * rad; p.z = cz + dz * rad; wall = { nx: dx, nz: dz, c }; }
      else {
        const opts = [[p.x - c.x0, -1, 0], [c.x1 - p.x, 1, 0], [p.z - c.z0, 0, -1], [c.z1 - p.z, 0, 1]].sort((a, b) => a[0] - b[0])[0];
        if (opts[1]) p.x = opts[1] < 0 ? c.x0 - rad : c.x1 + rad; else p.z = opts[2] < 0 ? c.z0 - rad : c.z1 + rad;
        wall = { nx: opts[1], nz: opts[2], c };
      }
    } else {
      let dx = p.x - c.x, dz = p.z - c.z; const d = Math.hypot(dx, dz) || 1e-4;
      if (d >= c.r + rad) continue;
      dx /= d; dz /= d; p.x = c.x + dx * (c.r + rad); p.z = c.z + dz * (c.r + rad); wall = { nx: dx, nz: dz, c };
    }
  }
  return wall;
}
function pointSolid(x, y, z) {
  if (y < terrainH(x, z)) return { terrain: true };
  for (const c of nearCols(x, z, 0.5)) { if (y > c.y0 && y < c.y1 && inFoot(c, x, z)) return { c }; }
  return null;
}
const _rv = new THREE.Vector3();
function raycast(o, dir, maxD, step = 0.35) {
  let prev = o.clone();
  for (let t = step; t <= maxD; t += step) {
    _rv.copy(o).addScaledVector(dir, t);
    const s = pointSolid(_rv.x, _rv.y, _rv.z);
    if (s) {
      // refine
      let a = t - step, b = t; for (let k = 0; k < 6; k++) { const m = (a + b) / 2; _rv.copy(o).addScaledVector(dir, m); if (pointSolid(_rv.x, _rv.y, _rv.z)) b = m; else a = m; }
      const p = o.clone().addScaledVector(dir, a);
      let n = new THREE.Vector3(0, 1, 0);
      if (s.terrain) { const [gx, gz] = terrainGrad(p.x, p.z); n.set(-gx, 1, -gz).normalize(); }
      else if (s.c.t === 'box') { const c = s.c; const ds = [[Math.abs(p.y - c.y1), 0, 1, 0], [Math.abs(p.y - c.y0), 0, -1, 0], [Math.abs(p.x - c.x0), -1, 0, 0], [Math.abs(p.x - c.x1), 1, 0, 0], [Math.abs(p.z - c.z0), 0, 0, -1], [Math.abs(p.z - c.z1), 0, 0, 1]].sort((u, v) => u[0] - v[0])[0]; n.set(ds[1], ds[2], ds[3]); }
      else { const c = s.c; if (Math.abs(p.y - c.y1) < 0.4) n.set(0, 1, 0); else n.set(p.x - c.x, 0, p.z - c.z).normalize(); }
      return { point: p, normal: n, col: s.c || null, dist: a };
    }
  }
  return null;
}

export { addCol, remCol, boxCol, pushOut, nearCols, groundAt, inFoot, pointSolid, raycast, CS, cgrid };
