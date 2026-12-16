// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { S, clamp, fn } from '../core/util.js';
import { camera, renderer, scene } from '../core/renderer.js';
import { P, camFwd, dayNight } from '../core/state.js';
import { fadeTo, toast } from '../core/hud.js';
import { emit } from '../core/particles.js';
import { SEA, terrainH } from './terrain.js';
import { reflRT, water, waterU } from './water.js';
import { grass } from './grass.js';
import { houses } from './structures.js';

// ---------- ambient life: butterflies, birds, chimney smoke ----------
Object.assign(fn, { sitOn, sleepInBed }); // called from earlier modules
const life = (() => {
  const wingG = new THREE.PlaneGeometry(0.16, 0.12).translate(0.08, 0, 0);
  const cols = [0xffd36b, 0xff9a7a, 0x9ad8ff, 0xffffff, 0xd8a0ff];
  const bf = [];
  for (let i = 0; i < 14; i++) {
    const g = new THREE.Group(); const mat = new THREE.MeshBasicMaterial({ color: cols[i % cols.length], side: THREE.DoubleSide });
    const L = new THREE.Mesh(wingG, mat), R = new THREE.Mesh(wingG, mat); R.scale.x = -1; g.add(L, R); scene.add(g); g.visible = false;
    bf.push({ g, L, R, p: new THREE.Vector3(), v: new THREE.Vector3(), ph: Math.random() * 6, home: new THREE.Vector3(), t: 0 });
  }
  const birdG = new THREE.BufferGeometry(); birdG.setAttribute('position', new THREE.Float32BufferAttribute([-0.6, 0, 0.1, 0, 0, -0.15, 0, 0, 0.15, 0.6, 0, 0.1, 0, 0, -0.15, 0, 0, 0.15], 3)); birdG.computeVertexNormals();
  const birds = [];
  const flocks = [[-60, 140, 38], [40, -60, 55], [-180, 60, 70]];
  flocks.forEach(([cx, cz, h], fi) => { for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(birdG.clone(), new THREE.MeshBasicMaterial({ color: 0x2a2a30, side: THREE.DoubleSide })); scene.add(m); birds.push({ m, cx, cz, h: h + terrainH(cx, cz), r: 22 + i * 2.5, a: i * 0.35 + fi, sp: 0.22 + i * 0.01, ph: i }); } });
  return {
    update(dt, tt) {
      const day = dayNight.night < 0.5 && !S.inShrine;
      // butterflies stay near the player in grassy places by day
      for (const b of bf) {
        b.t -= dt;
        if (!day) { b.g.visible = false; continue; }
        if (!b.g.visible || b.p.distanceTo(P.pos) > 35) { const a = Math.random() * 6.28, r = 8 + Math.random() * 18; const x = P.pos.x + Math.cos(a) * r, z = P.pos.z + Math.sin(a) * r; const h = terrainH(x, z); if (h < 1.5) continue; b.home.set(x, h, z); b.p.set(x, h + 0.6 + Math.random(), z); b.g.visible = true; }
        if (b.t <= 0) { b.t = 0.6 + Math.random() * 1.2; b.v.set((Math.random() - 0.5) * 2.4, (Math.random() - 0.3) * 1.2, (Math.random() - 0.5) * 2.4); }
        const toHome = b.home.clone().sub(b.p); toHome.y = 0; b.v.addScaledVector(toHome, dt * 0.25);
        const dp = b.p.clone().sub(P.pos); if (dp.length() < 2.2) b.v.addScaledVector(dp.normalize(), dt * 12); // shy
        b.p.addScaledVector(b.v, dt); const gh = terrainH(b.p.x, b.p.z); b.p.y = clamp(b.p.y, gh + 0.25, gh + 2.5);
        b.g.position.copy(b.p); b.g.rotation.y = Math.atan2(b.v.x, b.v.z) + Math.PI / 2;
        const f = Math.sin(tt * 22 + b.ph) * 1.1; b.L.rotation.y = f; b.R.rotation.y = -f;
      }
      for (const b of birds) {
        b.a += b.sp * dt; const x = b.cx + Math.cos(b.a) * b.r, z = b.cz + Math.sin(b.a) * b.r, y = b.h + Math.sin(b.a * 3 + b.ph) * 2;
        b.m.position.set(x, y, z); b.m.rotation.set(0, -b.a, Math.sin(b.a) * 0.2);
        const f = Math.sin(tt * 9 + b.ph) * 0.35; const pa = b.m.geometry.attributes.position; pa.setY(0, f); pa.setY(3, f); pa.needsUpdate = true;
        b.m.visible = !S.inShrine;
      }
      // chimney smoke from nearby houses
      if (!S.inShrine) for (const h of houses) if (h.chimney && Math.random() < dt * 4 && h.chimney.distanceTo(P.pos) < 90) emit(h.chimney.clone(), 1, 0xd8d4cc, 0.6, 3.2, 0.9, -1.2, 0.3);
    },
  };
})();
// planar water reflection (high quality only): mirror the camera across the sea plane and render at low res
const mirrorCam = new THREE.PerspectiveCamera(); let reflTick = 0;
// Oblique near plane (Lengyel): the mirror camera's near plane becomes the water plane, so nothing below
// the water is drawn. Unlike renderer.clippingPlanes this needs no extra shader variants, so toggling the
// reflection on and off doesn't force every material through a program change.
const reflPlane = new THREE.Plane(), _cp = new THREE.Vector4(), _q = new THREE.Vector4();
function obliqueNear(cam, worldPlane) {
  reflPlane.copy(worldPlane).applyMatrix4(cam.matrixWorldInverse);
  _cp.set(reflPlane.normal.x, reflPlane.normal.y, reflPlane.normal.z, reflPlane.constant);
  const e = cam.projectionMatrix.elements;
  _q.set((Math.sign(_cp.x) + e[8]) / e[0], (Math.sign(_cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
  _cp.multiplyScalar(2 / _cp.dot(_q));
  e[2] = _cp.x; e[6] = _cp.y; e[10] = _cp.z + 1; e[14] = _cp.w;
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
}
const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -SEA);
function updateReflection() {
  const on = S.quality !== 'low' && !S.inShrine && camera.position.y > SEA && camera.position.y - SEA < 120;
  waterU.reflOn.value = on ? 0.9 : 0; if (!on || (reflTick++ & 1)) return;
  mirrorCam.copy(camera); mirrorCam.layers.set(0); mirrorCam.position.y = 2 * SEA - camera.position.y;
  const tgt = camera.position.clone().add(camFwd); tgt.y = 2 * SEA - tgt.y; mirrorCam.up.set(0, 1, 0); mirrorCam.lookAt(tgt); mirrorCam.updateMatrixWorld(); mirrorCam.updateProjectionMatrix();
  waterU.reflMat.value.multiplyMatrices(mirrorCam.projectionMatrix, mirrorCam.matrixWorldInverse);
  obliqueNear(mirrorCam, waterPlane);
  const wv = water.visible, gv = grass.visible; water.visible = false; grass.visible = false;
  const sh = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(reflRT); renderer.render(scene, mirrorCam); renderer.setRenderTarget(null);
  renderer.shadowMap.autoUpdate = sh; water.visible = wv; grass.visible = gv;
}
// sit / sleep
function sitOn(p, yaw) { P.sit = { pos: p.clone(), yaw }; P.pos.copy(p); P.yaw = yaw; P.vel.set(0, 0, 0); toast('移动即可起身'); }
function sleepInBed(p, rot) {
  if (!dayNight) return;
  fadeTo(() => { P.pos.copy(p); dayNight.t = 0.27; P.hp = P.maxHp; P.st = P.maxSt; toast('睡了个好觉，生命和体力都恢复了'); });
}

export { life, updateReflection };
