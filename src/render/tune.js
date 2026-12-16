// 天轴回响 — per-object render tuning for draw-call budget.
// Small details don't need to cast shadows (a 24 cm object is a few texels in the 2048 shadow map) or to
// appear in the half-resolution water reflection, and outlines never need to be reflected. Objects that
// are left out of the reflection go on layer 1: the main camera renders layers 0 and 1, the mirror only 0.
import * as THREE from 'three';

export const LAYER_NO_REFLECT = 1;
const SHADOW_MIN_R = 0.12, REFLECT_MIN_R = 0.3;
const _s = new THREE.Vector3();

export function tuneScene(root) {
  root.traverse((o) => {
    if (!o.isMesh || o.userData.tuned || o.isInstancedMesh || o.isSkinnedMesh) return;
    o.userData.tuned = true;
    if (o.userData.isOutline) { o.layers.set(LAYER_NO_REFLECT); return; }
    const geo = o.geometry; if (!geo.boundingSphere) geo.computeBoundingSphere();
    const r = geo.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis();
    if (r < SHADOW_MIN_R) o.castShadow = false;
    if (r < REFLECT_MIN_R) o.layers.set(LAYER_NO_REFLECT);
  });
}
