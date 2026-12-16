// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { S, clamp, lerp } from '../core/util.js';
import { hemi, scene, sun } from '../core/renderer.js';
import { P, dayNight } from '../core/state.js';
import { clouds, skyU } from '../world/sky.js';
import { waterU } from '../world/water.js';
import { grassU } from '../world/grass.js';
import { leafSun } from '../world/vegetation.js';

// ---------- day / night ----------
const C = (h) => new THREE.Color(h);
const SKY_KEYS = [ // t, top, hor, sunCol, light
  [0.0, C(0x070b1c), C(0x1a2340), C(0x000000), 0.18],
  [0.22, C(0x1c2a55), C(0xe58a5c), C(0xff9a50), 0.5],
  [0.3, C(0x3f86d1), C(0xbfe2f0), C(0xfff0d0), 1],
  [0.5, C(0x2f7fd6), C(0xc8e8f4), C(0xffffff), 1.05],
  [0.7, C(0x3f86d1), C(0xbfe2f0), C(0xfff0d0), 1],
  [0.78, C(0x2c2f6a), C(0xf08a50), C(0xff8040), 0.55],
  [0.86, C(0x070b1c), C(0x1a2340), C(0x000000), 0.18],
  [1.0, C(0x070b1c), C(0x1a2340), C(0x000000), 0.18],
];
function updateDay(dt) {
  dayNight.t = (dayNight.t + dt / dayNight.len) % 1; const t = dayNight.t;
  let i = 0; while (SKY_KEYS[i + 1][0] < t) i++; const a = SKY_KEYS[i], b = SKY_KEYS[i + 1], k = (t - a[0]) / (b[0] - a[0]);
  skyU.top.value.copy(a[1]).lerp(b[1], k); skyU.hor.value.copy(a[2]).lerp(b[2], k); skyU.bot.value.copy(skyU.hor.value).multiplyScalar(0.6); skyU.sunCol.value.copy(a[3]).lerp(b[3], k);
  const L = lerp(a[4], b[4], k); dayNight.night = clamp(1 - (L - 0.18) / 0.5, 0, 1); skyU.night.value = dayNight.night;
  const ang = (t - 0.25) * Math.PI * 2; const sd = new THREE.Vector3(Math.cos(ang) * 0.8, Math.sin(ang), 0.45).normalize();
  skyU.sunDir.value.copy(sd); leafSun.value.copy(sd); { const cu = clouds.userData.mat.uniforms; cu.sunDir.value.copy(sd); cu.sunCol.value.copy(skyU.sunCol.value); cu.skyHor.value.copy(skyU.hor.value); cu.skyTop.value.copy(skyU.top.value); cu.night.value = dayNight.night; } waterU.sunDir.value.copy(sd); waterU.skyTop.value.copy(skyU.top.value); waterU.skyHor.value.copy(skyU.hor.value); waterU.sunCol.value.copy(skyU.sunCol.value);
  const lightDir = sd.y > 0 ? sd : sd.clone().negate(); // moon
  sun.position.copy(P.pos).addScaledVector(lightDir, 200); sun.target.position.copy(P.pos);
  sun.intensity = sd.y > 0 ? 2.3 * L : 0.5; sun.color.copy(sd.y > 0 ? skyU.sunCol.value : C(0x9fb4ff)).lerp(C(0xffffff), 0.4);
  hemi.intensity = 0.35 + 0.65 * L; hemi.color.copy(skyU.hor.value).lerp(C(0xffffff), 0.5);
  if (!S.inShrine) scene.fog.color.copy(skyU.hor.value);
  waterU.light.value = grassU.light.value = 0.35 + 0.65 * L;
  if (S.inShrine) { hemi.intensity = S.inShrine.dark ? 0.55 : 0.9; sun.intensity = S.inShrine.dark ? 0.35 : 1.2; hemi.color.set(S.inShrine.dark ? 0x8a7ad0 : 0x9fdfff); }
}

export { updateDay };
