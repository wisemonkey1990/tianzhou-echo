// 天轴回响 — skinned, skeletal-animated characters.
// Body rig + motion clips: Quaternius "Universal Animation Library" (CC0 1.0).
// Outfits, faces, hair, colours and accessories are original designs built here.
import * as THREE from 'three';
import { loadAsset } from './assetload.js';
import * as SkeletonUtils from '../../vendor/addons/utils/SkeletonUtils.js';
import { toon, gradTex, buildHuman, bake, mesh } from './models.js';

let BASE = null;
export async function loadRig(url = 'assets/hero.json') {
  const g = await loadAsset(url);
  // drop scale tracks (we scale the head bone for cartoon proportions)
  for (const c of g.animations) c.tracks = c.tracks.filter((t) => !t.name.endsWith('.scale'));
  BASE = g; return g;
}
export const clips = () => BASE.animations;

const skinOutline = new THREE.MeshBasicMaterial({ color: 0x1d1820, side: THREE.BackSide });
skinOutline.onBeforeCompile = (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', 'transformed += normalize(objectNormal) * 0.016;\n#include <project_vertex>');
};
const skinMats = {};
function skinToon(rim = 0.25) {
  if (skinMats[rim]) return skinMats[rim];
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradTex });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>',
      `float rimF = 1.0 - max(dot(normalize(normal), normalize(vViewPosition)), 0.0);
       outgoingLight += diffuseColor.rgb * smoothstep(0.6, 0.72, rimF) * ${rim.toFixed(2)};
       #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'skinrim' + rim;
  return (skinMats[rim] = m);
}

const C = (h) => new THREE.Color(h);
// region colour by dominant bone + rest-pose height
function regionColor(bone, y, x, c) {
  if (/hand|f_|thumb/.test(bone)) return c.glove && bone.endsWith('L') ? c.glove : c.skin;
  if (/neck|head/.test(bone)) return c.skin;
  if (/forearm/.test(bone)) return y < 1.04 && !/f_/.test(bone) ? c.coat2 : c.coat;
  if (/upper_arm|shoulder/.test(bone)) return c.coat;
  if (/foot|toe/.test(bone)) return c.boots;
  if (/shin/.test(bone)) return y < 0.36 ? c.boots : (y < 0.4 ? c.belt : c.pants);
  if (/thigh/.test(bone)) return c.dress ? c.dress : c.pants;
  if (/hips/.test(bone)) return y > 0.94 && y < 1.0 ? c.belt : (c.dress || c.coat2);
  if (/spine/.test(bone)) { if (y > 1.43 && Math.abs(x) < 0.07) return c.shirt; if (y < 1.02 && y > 0.96) return c.belt; return c.coat; }
  return c.coat;
}

/**
 * Build a skinned character.
 * o: colours (skin, hair, coat, coat2, shirt, pants, boots, belt, accent, dress), hairStyle, beard, hat, height,
 *    gauntlet, scarf, skirt, pack
 */
export function buildSkinned(o = {}) {
  const c = { skin: 0xf3cfb0, hair: 0x7a3b22, coat: 0x2f6f86, coat2: 0x24566a, shirt: 0xf2e6cc, pants: 0x4a3a33, boots: 0x8a5a36, accent: 0xe9a23b, belt: 0x5b3a24, ...o };
  const cc = {}; for (const k of ['skin', 'coat', 'coat2', 'shirt', 'pants', 'boots', 'belt', 'dress', 'glove']) if (c[k] != null) cc[k] = C(c[k]);
  const model = SkeletonUtils.clone(BASE.scene);
  const root = new THREE.Group(); root.add(model);
  model.rotation.y = Math.PI; // rig faces +Z, game forward is -Z
  const bones = {}; let skel = null; const skinned = [];
  model.traverse((n) => { if (n.isBone) bones[n.name.replace('DEF-', '')] = n; if (n.isSkinnedMesh) skinned.push(n); });
  model.updateMatrixWorld(true);
  // head centre in model space (rest)
  const headW = new THREE.Vector3(); bones.head.getWorldPosition(headW);
  for (const sm of skinned) {
    skel = sm.skeleton;
    const g = sm.geometry.clone(); sm.geometry = g;
    const p = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      let best = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } }
      const bn = skel.bones[best].name.replace('DEF-', '');
      const y = p.getY(i), x = p.getX(i);
      // the original rig head is replaced by our own stylised head: collapse it
      if (bn === 'head' && y > headW.y + 0.02) p.setXYZ(i, x * 0.5, headW.y + 0.06 + (y - headW.y) * 0.3, p.getZ(i) * 0.5);
      const cl = regionColor(bn, y, x, cc); col[i * 3] = cl.r; col[i * 3 + 1] = cl.g; col[i * 3 + 2] = cl.b;
    }
    p.needsUpdate = true;
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    sm.material = skinToon(0.25); sm.castShadow = true; sm.receiveShadow = true;
    // Frustum culling with a fixed sphere: the bind-pose bounds, padded so any animated pose (arms up,
    // rolling, lying down) stays inside. Without it every character body and its outline was drawn each
    // frame, behind the camera too. The outline shares the body's sphere.
    g.computeBoundingSphere(); sm.boundingSphere = g.boundingSphere.clone(); sm.boundingSphere.radius = sm.boundingSphere.radius * 1.5 + 0.5;
    const ol = new THREE.SkinnedMesh(g, skinOutline); ol.bind(sm.skeleton, sm.bindMatrix); ol.boundingSphere = sm.boundingSphere; ol.userData.isOutline = true; sm.parent.add(ol);
  }
  // --- original stylised head (face, hair, ponytail, hats) from the model library ---
  const h = buildHuman({ ...o, height: undefined });
  const head = h.head; head.parent.remove(head);
  head.position.set(0, 0, 0); head.rotation.set(0, Math.PI, 0); // face -Z -> rig +Z
  const hg = new THREE.Group(); hg.add(head);
  hg.position.set(headW.x, headW.y + 0.13, headW.z + 0.01); hg.scale.setScalar(1.05);
  model.add(hg); model.updateMatrixWorld(true); bones.head.attach(hg);
  const tail = h.tail || null;
  // --- outfit pieces attached to bones (all original) ---
  const att = (bone, obj, pos) => { obj.position.copy(pos); model.add(obj); model.updateMatrixWorld(true); bones[bone].attach(obj); return obj; };
  const hipsW = new THREE.Vector3(); bones.hips.getWorldPosition(hipsW);
  const chestW = new THREE.Vector3(); bones.spine003.getWorldPosition(chestW);
  const neckW = new THREE.Vector3(); bones.neck.getWorldPosition(neckW);
  const tm = (col, side) => toon(col, { rim: 0.25, ...(side ? { side } : {}) });
  if (o.skirt !== false) {
    const sp = (o.dress ? [[0.16, 0.1], [0.19, -0.05], [0.25, -0.35], [0.3, -0.62]] : [[0.16, 0.1], [0.18, 0.0], [0.21, -0.14], [0.23, -0.26]]).map(([x, y]) => new THREE.Vector2(x, y));
    const sg = o.dress ? new THREE.LatheGeometry(sp, 24) : new THREE.LatheGeometry(sp, 22, Math.PI * 0.12, Math.PI * 1.76); sg.scale(1.05, 1, 0.85);
    const skirt = mesh(sg, tm(o.dress || c.coat2, THREE.DoubleSide)); skirt.rotation.y = Math.PI / 2;
    att('hips', skirt, new THREE.Vector3(hipsW.x, hipsW.y - 0.02, hipsW.z));
  }
  let scarfTail = null;
  if (o.scarf !== false) {
    const sc = mesh(new THREE.TorusGeometry(0.085, 0.038, 10, 24).scale(1, 1, 0.85), tm(c.accent)); sc.rotation.x = Math.PI / 2;
    att('spine003', sc, new THREE.Vector3(neckW.x, neckW.y - 0.01, neckW.z + 0.01));
    scarfTail = new THREE.Group();
    const g = new THREE.CapsuleGeometry(0.032, 0.32, 4, 10).scale(1.6, 1, 0.4); g.translate(0, -0.18, 0);
    scarfTail.add(mesh(g, tm(c.accent)));
    att('spine003', scarfTail, new THREE.Vector3(neckW.x - 0.05, neckW.y - 0.02, neckW.z - 0.08));
  }
  if (o.gauntlet) {
    const fa = bones.forearmL; const gp = new THREE.Group(); fa.add(gp); gp.position.set(0, 0.15, 0);
    const gm = new THREE.MeshBasicMaterial({ color: 0x7fe8ff });
    gp.add(mesh(new THREE.CylinderGeometry(0.052, 0.046, 0.15, 16), toon(0x2d3846, { rim: 0.4 })));
    for (const y of [-0.045, 0, 0.045]) { const r = mesh(new THREE.TorusGeometry(0.053, 0.006, 6, 20), gm, false); r.rotation.x = Math.PI / 2; r.position.y = y; gp.add(r); }
    const gem = mesh(new THREE.OctahedronGeometry(0.022), gm, false); gem.position.set(0, 0, 0.054); gp.add(gem);
  }
  if (o.pack) {
    const pk = mesh(new THREE.CapsuleGeometry(0.12, 0.18, 6, 14).scale(1.1, 1, 0.7), tm(0x8a6a3a));
    att('spine002', pk, new THREE.Vector3(chestW.x, chestW.y - 0.12, chestW.z - 0.2));
  }
  bake(hg, []);
  const scale = (o.height || 1.7) / 1.83; model.scale.setScalar(scale);
  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  for (const clip of BASE.animations) actions[clip.name] = mixer.clipAction(clip);
  return { root, model, bones, mixer, actions, head: hg, tail, scarfTail, scale, skinned };
}

// --- tiny animation controller: cross-fades between named clips, one-shots, blended locomotion ---
export class Animator {
  constructor(ch) { this.ch = ch; this.cur = null; this.loco = null; this.w = {}; this.oneShot = null; }
  a(name) { return this.ch.actions[name]; }
  play(name, fade = 0.2, { loop = true, ts = 1, clamp = false, restart = false } = {}) {
    const act = this.a(name); if (!act) return;
    if (this.cur === name && !restart) { act.timeScale = ts; return act; }
    act.reset(); act.enabled = true; act.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); act.clampWhenFinished = clamp; act.timeScale = ts;
    act.setEffectiveWeight(1); act.play();
    if (this.cur && this.cur !== name) { const prev = this.a(this.cur); prev.crossFadeTo(act, fade, false); }
    else act.fadeIn(fade);
    this.cur = name; return act;
  }
}

// ---- procedural bone helpers (applied after the mixer) ----
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _v1 = new THREE.Vector3(), _id = new THREE.Quaternion();
// rotate bone so its +Y (bone direction) points along world dir, blended by w
export function aimBone(b, dir, w = 1) {
  b.getWorldQuaternion(_q1);
  _v1.set(0, 1, 0).applyQuaternion(_q1);
  _q2.setFromUnitVectors(_v1, dir.clone().normalize());
  if (w < 1) _q2.slerp(_id, 1 - w);
  _q2.multiply(_q1);
  b.parent.getWorldQuaternion(_q3).invert();
  b.quaternion.copy(_q3.multiply(_q2));
}
// two-bone IK: swing a limb (upper, lower, end bone) so its end reaches the world point T; the middle joint bends towards
// the world direction `pole`. Used to plant hands and feet on a slope.
const _ia = new THREE.Vector3(), _ib = new THREE.Vector3(), _ic = new THREE.Vector3(), _id2 = new THREE.Vector3(), _ip = new THREE.Vector3(), _in = new THREE.Vector3(), _ie = new THREE.Vector3();
export function limbIK(up, lo, end, T, pole, w = 1) {
  up.getWorldPosition(_ia); lo.getWorldPosition(_ib); end.getWorldPosition(_ic);
  const l1 = _ia.distanceTo(_ib), l2 = _ib.distanceTo(_ic);
  _id2.copy(T).sub(_ia); let d = _id2.length(); if (d < 1e-4) return;
  _id2.divideScalar(d); d = Math.min(Math.max(d, Math.abs(l1 - l2) + 0.02), l1 + l2 - 0.005);
  _ip.copy(pole); _ip.addScaledVector(_id2, -_ip.dot(_id2)); if (_ip.lengthSq() < 1e-6) return; _ip.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  _in.copy(_ia).addScaledVector(_id2, x).addScaledVector(_ip, h); // the new elbow / knee
  _ie.copy(_ia).addScaledVector(_id2, d);
  aimBone(up, _id2.copy(_in).sub(_ia), w);
  aimBone(lo, _id2.copy(_ie).sub(_in), w);
}
// extra rotation of a bone about a world axis
export function worldRot(b, axis, ang) {
  if (!ang) return;
  b.getWorldQuaternion(_q1); _q2.setFromAxisAngle(axis, ang).multiply(_q1);
  b.parent.getWorldQuaternion(_q3).invert(); b.quaternion.copy(_q3.multiply(_q2));
}
// weight-blended clip driver with manual clip time (lets us sync gait phase to ground speed)
export class ClipBlend {
  constructor(ch) {
    this.ch = ch; this.w = {}; this.on = new Set(); this.ov = new Set();
    // rest pose: bones a clip doesn't animate get reset to this every frame, so procedural tweaks never accumulate
    this.rest = Object.values(ch.bones).map((b) => [b, b.quaternion.clone(), b.position.clone()]);
    // upper-body-only copies ("Name_U") of some clips: they only drive the spine and up, so the legs keep walking underneath
    const UPPER = /^DEF-(spine|neck|head|shoulder|upper_arm|forearm|hand)/;
    for (const name of ['Sword_Attack', 'Punch_Cross', 'Spell_Simple_Idle_Loop']) {
      const src = ch.actions[name]?.getClip(); if (!src) continue;
      const tr = src.tracks.filter((t) => UPPER.test(t.name));
      if (tr.length) { const c = new THREE.AnimationClip(name + '_U', src.duration, tr.map((t) => t.clone())); ch.actions[name + '_U'] = ch.mixer.clipAction(c); this.ov.add(name + '_U'); }
    }
  }
  ensure(n) { const a = this.ch.actions[n]; if (!this.on.has(n)) { a.reset(); a.setLoop(THREE.LoopRepeat, Infinity); a.timeScale = 0; a.setEffectiveWeight(0); a.play(); this.on.add(n); this.w[n] = 0; } return a; }
  // targets: {name: {w, t (seconds) | u (0..1 normalised)}}. Overlay clips (Name_U) sit on top: w is how much of the
  // upper body they own (1 = fully), whatever the base clips are doing.
  apply(targets, dt, rate = 10) {
    for (const n of Object.keys(targets)) this.ensure(n);
    let sum = 0;
    for (const n of this.on) { const tg = targets[n] ? targets[n].w : 0; this.w[n] += (tg - this.w[n]) * Math.min(1, dt * (targets[n] && targets[n].rate || rate)); if (this.w[n] < 0.002 && tg === 0) this.w[n] = 0; if (!this.ov.has(n)) sum += this.w[n]; }
    for (const n of this.on) {
      const a = this.ch.actions[n], d = a.getClip().duration, tg = targets[n];
      if (tg) a.time = tg.u != null ? ((tg.u % 1) + 1) % 1 * d : Math.min(d - 1e-3, Math.max(0, tg.t));
      // three.js averages the actions that animate a bone by weight, so an overlay of weight x/(1-x) ends up owning a share x
      a.setEffectiveWeight(this.ov.has(n) ? this.w[n] / Math.max(1 - Math.min(this.w[n], 0.999), 1e-3) : sum > 0 ? this.w[n] / sum : 0);
    }
    for (const [b, q, p] of this.rest) { b.quaternion.copy(q); b.position.copy(p); }
    this.ch.mixer.update(0);
  }
}
