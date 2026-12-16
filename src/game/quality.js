// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { makePost } from '../render/post.js';
import { S, fn } from '../core/util.js';
import { VH, VW, camera, renderer, scene, sun } from '../core/renderer.js';
import { isTouch } from '../core/state.js';
import { grass } from '../world/grass.js';
import { outlineMeshes } from '../world/vegetation.js';

// ---------- quality ----------
Object.assign(fn, { setQuality }); // called from earlier modules
S.quality = isTouch ? 'low' : 'high';
S.renderScale = 1;
function setQuality(q) {
  S.quality = q;
  renderer.setPixelRatio((q === 'low' ? Math.min(devicePixelRatio, 1) : Math.min(devicePixelRatio, 1.5)) * S.renderScale);
  sun.castShadow = q !== 'low';
  for (const o of outlineMeshes) o.visible = q !== 'low';
  renderer.setSize(VW(), VH());
  if (!S.post) S.post = makePost(renderer, scene, camera);
  S.post.enabled = q !== 'low'; S.post.setSize(VW(), VH(), renderer.getPixelRatio());
  grass.geometry.instanceCount = q === 'low' ? 14000 : 45000;
  sun.shadow.mapSize.set(q === 'low' ? 1024 : 2048, q === 'low' ? 1024 : 2048);
  { const e = q === 'low' ? 50 : 36; Object.assign(sun.shadow.camera, { left: -e, right: e, top: e, bottom: -e }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.radius = q === 'low' ? 1 : 3; } if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  camera.far = q === 'low' ? 1000 : 2000; if (!S.inShrine) scene.fog.far = q === 'low' ? 700 : 900; camera.updateProjectionMatrix();
  renderer.shadowMap.type = q === 'low' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
}
setQuality(S.quality);

export { setQuality };
