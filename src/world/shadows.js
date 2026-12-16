// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { clamp } from '../core/util.js';
import { blobs, camera } from '../core/renderer.js';
import { terrainGrad } from './terrain.js';
import { groundAt } from './colliders.js';

// ---------- contact shadows ----------
const _up = new THREE.Vector3(0, 1, 0), _n = new THREE.Vector3();
function updateBlobs() {
  for (const b of blobs) {
    const p = b.getPos(); if (!p || (b.vis && !b.vis())) { b.m.visible = false; continue; }
    if (p.distanceToSquared(camera.position) > 3600) { b.m.visible = false; continue; }
    const g = groundAt(p.x, p.z, p.y + 0.3); const hgt = p.y - g.h;
    if (hgt > 30 || hgt < -1) { b.m.visible = false; continue; }
    b.m.visible = true; b.m.position.set(p.x, g.h + 0.04, p.z);
    if (!g.col) { const [gx, gz] = terrainGrad(p.x, p.z); _n.set(-gx, 1, -gz).normalize(); b.m.quaternion.setFromUnitVectors(_up, _n); } else b.m.quaternion.identity();
    const k = clamp(1 - hgt / 12, 0.15, 1); const sc = b.r * 2 * (1 + (1 - k) * 0.8); b.m.scale.set(sc, 1, sc); b.m.material.opacity = k * 0.85;
  }
}

export { updateBlobs };
