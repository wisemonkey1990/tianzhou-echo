// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { S, clamp, lerp } from '../core/util.js';
import { camera } from '../core/renderer.js';
import { P, camFwd } from '../core/state.js';
import { terrainH } from '../world/terrain.js';
import { nearCols } from '../world/colliders.js';
import { pad } from './input.js';

// ---------- camera ----------
const cam = { yaw: Math.PI, pitch: 0.28, dist: 7, sens: 0.0024, cur: new THREE.Vector3(), shake: 0 };
function camBlocked(q) {
  for (const c of nearCols(q.x, q.z, 0.3)) { if (c.dyn || c.temp || c.noCam) continue; if (c.t === 'box' ? (q.x > c.x0 - 0.2 && q.x < c.x1 + 0.2 && q.z > c.z0 - 0.2 && q.z < c.z1 + 0.2 && q.y > c.y0 - 0.2 && q.y < c.y1 + 0.2) : (Math.hypot(q.x - c.x, q.z - c.z) < c.r + 0.2 && q.y > c.y0 && q.y < c.y1)) return true; }
  return false;
}
function updateCamera(dt) {
  cam.yaw -= S.mouseDX * cam.sens + pad.rx * 2.6 * dt; cam.pitch += S.mouseDY * cam.sens + pad.ry * 1.8 * dt;
  S.mouseDX = S.mouseDY = 0;
  cam.pitch = clamp(cam.pitch, -0.9, 1.25);
  const aiming = P.aim || S.abilAiming;
  const dist = lerp(cam.dist, aiming ? 3.2 : P.state === 'glide' ? 8.5 : 6.5, 1);
  cam.dist = lerp(cam.dist, dist, Math.min(1, dt * 6));
  const tgt = P.pos.clone(); tgt.y += 1.55;
  if (aiming) { tgt.x += Math.cos(cam.yaw) * 0.9; tgt.z -= Math.sin(cam.yaw) * 0.9; tgt.y += 0.2; }
  const off = new THREE.Vector3(Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch));
  // terrain/collider occlusion
  let d = cam.dist;
  for (let t = 0.6; t < cam.dist; t += 0.3) { const q = tgt.clone().addScaledVector(off, t); if (q.y < terrainH(q.x, q.z) + 0.4 || camBlocked(q)) { d = t - 0.35; break; } }
  const want = tgt.clone().addScaledVector(off, Math.max(d, 0.8));
  const gh = terrainH(want.x, want.z) + 0.5; if (want.y < gh) want.y = gh;
  cam.cur.lerp(want, Math.min(1, dt * 18));
  if (cam.cur.distanceTo(want) > 20) cam.cur.copy(want);
  camera.position.copy(cam.cur);
  if (cam.shake > 0) { cam.shake -= dt; camera.position.x += (Math.random() - 0.5) * cam.shake * 0.8; camera.position.y += (Math.random() - 0.5) * cam.shake * 0.8; }
  camera.lookAt(tgt);
  camera.getWorldDirection(camFwd);
  const fovT = P.state === 'glide' || (P.state === 'ground' && P.sprinting) ? 68 : aiming ? 52 : 60;
  camera.fov = lerp(camera.fov, fovT, Math.min(1, dt * 4)); camera.updateProjectionMatrix();
}

export { cam, updateCamera };
