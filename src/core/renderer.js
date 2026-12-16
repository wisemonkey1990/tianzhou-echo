// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { initRapier } from '../world/physics.js';
import { loadKit } from '../render/kit.js';
import { loadRig } from '../render/skinned.js';
import { makeBlob } from '../render/models.js';
import { $, S } from './util.js';

// ---------- renderer / scene ----------
const canvas = $('#c');
let forcedRot = false;
const VW = () => (forcedRot ? innerHeight : innerWidth), VH = () => (forcedRot ? innerWidth : innerHeight);
// convert screen coords to (possibly rotated) UI coords
const toUI = (x, y) => (forcedRot ? [y, innerWidth - x] : [x, y]);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(VW(), VH());
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.matrixWorldAutoUpdate = false; // updated once per frame in main.js, not once per render() call
scene.fog = new THREE.Fog(0xbfd8e8, 120, 900);
const camera = new THREE.PerspectiveCamera(60, VW() / VH(), 0.1, 2200);
camera.layers.enable(1); // layer 1: drawn normally but left out of the water reflection (see render/tune.js)
S.post = null;
function onResize() { renderer.setSize(VW(), VH()); camera.aspect = VW() / VH(); camera.updateProjectionMatrix(); S.post && S.post.setSize(VW(), VH(), renderer.getPixelRatio()); }
function onViewportChange() { if (forcedRot && innerWidth > innerHeight) setForcedRot(false); onResize(); }
addEventListener('resize', onViewportChange);
// some phones fire resize before the new size is known; look again once the rotation has settled
addEventListener('orientationchange', () => { setTimeout(onViewportChange, 350); setTimeout(onViewportChange, 900); });
function setForcedRot(on) { forcedRot = on; document.documentElement.classList.toggle('rot', on); onResize(); }
async function goLandscape() {
  if (innerWidth > innerHeight) { if (forcedRot) setForcedRot(false); return; }
  let ok = false;
  try { if (!document.fullscreenElement && document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen(); await screen.orientation.lock('landscape'); ok = true; } catch (_) {}
  setTimeout(() => { if (!ok || innerWidth < innerHeight) setForcedRot(true); }, ok ? 400 : 0);
}
function toggleLandscape() { if (forcedRot) { setForcedRot(false); try { screen.orientation.unlock(); } catch (_) {} } else goLandscape(); }

{ // download + decode everything in parallel, with progress on the title screen
  const ld = document.querySelector('#loading'); let n = 0; const tick = (p) => p.then((v) => { n++; ld.textContent = `正在载入资源…… ${n}/3`; return v; });
  ld.textContent = '正在载入资源…… 0/3';
  const fail = (what) => (e) => { console.error(what, e); ld.textContent = what + '载入失败：' + (e && e.message || e); throw e; };
  const slow = setTimeout(() => { ld.textContent += '（网络较慢，请稍候）'; }, 15000);
  await Promise.all([tick(loadKit().catch(fail('建筑模型'))), tick(loadRig().catch(fail('角色模型'))), tick(initRapier().then(() => true, (e) => { console.warn('physics off', e); return false; }))]);
  clearTimeout(slow);
  ld.textContent = '正在生成世界……';
}

const blobs = [];
function addBlob(getPos, r, vis) { const m = makeBlob(r); scene.add(m); blobs.push({ m, getPos, r, vis }); return m; }
const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x4a5a3a, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 450 });
sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.5;
scene.add(sun, sun.target);

export { scene, renderer, camera, addBlob, VW, VH, toggleLandscape, hemi, sun, goLandscape, blobs, toUI, canvas };
