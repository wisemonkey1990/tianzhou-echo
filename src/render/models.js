// 天轴回响 — original stylized model library (cel-shaded). All designs original.
import * as THREE from 'three';
import { WEAPONS } from '../sim/gear.js';

// ---------- cel shading ----------
export const gradTex = (() => {
  const d = new Uint8Array([95, 95, 175, 255, 255]);
  const t = new THREE.DataTexture(d, 5, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
})();
const cache = {};
// toon(color, {rim, emissive, side, ...})
export function toon(color, extra = {}) {
  const key = color + JSON.stringify(extra, (k, v) => (typeof v === 'object' && v && v.isTexture ? v.uuid : v));
  if (!extra.noCache && cache[key]) return cache[key];
  const { rim = 0, noCache, ...rest } = extra;
  const m = new THREE.MeshToonMaterial({ color, gradientMap: gradTex, ...rest });
  if (rim) {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.rimK = { value: rim };
      sh.fragmentShader = 'uniform float rimK;\n' + sh.fragmentShader.replace('#include <opaque_fragment>',
        `float rimF = 1.0 - max(dot(normalize(normal), normalize(vViewPosition)), 0.0);
         outgoingLight += diffuseColor.rgb * smoothstep(0.62, 0.72, rimF) * rimK;
         #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'rim' + rim;
  }
  if (!noCache) cache[key] = m;
  return m;
}
// smooth view-space outline (works for instanced meshes too)
export const outlineMat = new THREE.ShaderMaterial({
  uniforms: { w: { value: 0.012 }, col: { value: new THREE.Color(0x1d1820) } }, side: THREE.BackSide,
  vertexShader: `uniform float w; void main(){ vec4 p=vec4(position,1.); vec3 n=normal;
  #ifdef USE_INSTANCING
   p=instanceMatrix*p; n=mat3(instanceMatrix)*n;
  #endif
   vec4 mv=modelViewMatrix*p; vec3 vn=normalize(mat3(modelViewMatrix)*n); mv.xyz+=vn*w*clamp(-mv.z*.12,1.,9.); gl_Position=projectionMatrix*mv; }`,
  fragmentShader: `uniform vec3 col; void main(){ gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
  }`,
});
export function outline(m, w) {
  if (w && w >= 0.5) w = 0;
  const o = new THREE.Mesh(m.geometry, w ? outlineMat.clone() : outlineMat);
  if (w) o.material.uniforms.w.value = w;
  o.castShadow = false; o.receiveShadow = false; o.userData.isOutline = true; m.add(o); return m;
}
export function mesh(geo, mat, cast = true) { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; return m; }
const M = (geo, mat, ol = true, w) => { const m = mesh(geo, mat); if (ol) outline(m, w); return m; };

// ---------- geometry helpers ----------
export function mergeGeos(gs) {
  const parts = gs.map((g) => (g.index ? g.toNonIndexed() : g));
  let total = 0; parts.forEach((g) => (total += g.attributes.position.count));
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3).fill(1); let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.color) col.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
  }
  const r = new THREE.BufferGeometry();
  r.setAttribute('position', new THREE.BufferAttribute(pos, 3)); r.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); r.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return r;
}
function hash3(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
function snoise3(x, y, z) { // cheap smooth value noise
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z); let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t; const h = (a, b, c) => hash3(ix + a, iy + b, iz + c);
  return L(L(L(h(0, 0, 0), h(1, 0, 0), fx), L(h(0, 1, 0), h(1, 1, 0), fx), fy), L(L(h(0, 0, 1), h(1, 0, 1), fx), L(h(0, 1, 1), h(1, 1, 1), fx), fy), fz) * 2 - 1;
}
// displace a (non-indexed or indexed) geometry along normals, keeping seams welded
function displace(geo, amp, freq, seed = 0) {
  geo = geo.index ? geo : geo; const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const l = Math.hypot(x, y, z) || 1;
    const n = snoise3(x * freq + seed, y * freq, z * freq) + 0.5 * snoise3(x * freq * 2.1, y * freq * 2.1 + seed, z * freq * 2.1);
    const k = 1 + n * amp; p.setXYZ(i, x * k, y * k, z * k);
  }
  geo.computeVertexNormals(); return geo;
}
function vgrad(geo, bottom, top, y0, y1) { // vertex color gradient by height
  const p = geo.attributes.position, c = new Float32Array(p.count * 3), a = new THREE.Color(bottom), b = new THREE.Color(top), t = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const k = Math.min(1, Math.max(0, (p.getY(i) - y0) / (y1 - y0))); t.copy(a).lerp(b, k); c[i * 3] = t.r; c[i * 3 + 1] = t.g; c[i * 3 + 2] = t.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); return geo;
}
const smoothSphere = (r, w = 18, h = 12) => new THREE.SphereGeometry(r, w, h);

// ---------- vegetation assets ----------
export function broadleafGeos() {
  const parts = [];
  const blobs = [[0, 0.1, 0, 1], [0.75, -0.2, 0.2, 0.72], [-0.7, -0.15, -0.25, 0.75], [0.05, -0.2, 0.75, 0.68], [-0.15, -0.2, -0.75, 0.66]];
  for (const [x, y, z, r] of blobs) { const g = displace(new THREE.IcosahedronGeometry(r, 1), 0.07, 2.2, x * 9); g.translate(x, y, z); parts.push(g); }
  const crown = mergeGeos(parts);
  vgrad(crown, 0x7d9a6a, 0xffffff, -0.9, 1.2);
  const trunk = mergeGeos([
    new THREE.CylinderGeometry(0.16, 0.3, 1, 9).translate(0, 0.5, 0),
    new THREE.CylinderGeometry(0.05, 0.1, 0.8, 6).rotateZ(-0.9).translate(0.32, 0.95, 0),
    new THREE.CylinderGeometry(0.05, 0.1, 0.7, 6).rotateZ(0.9).translate(-0.28, 0.9, 0.05),
  ]);
  return { crown, trunk };
}
export function pineGeo() {
  const parts = [];
  const tiers = [[1.7, 1.9, 1.5], [1.4, 1.7, 2.6], [1.1, 1.5, 3.6], [0.75, 1.3, 4.5], [0.4, 1, 5.3]];
  for (const [r, h, y] of tiers) {
    const g = new THREE.ConeGeometry(r, h, 10, 1); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const py = p.getY(i); if (py < -h / 2 + 0.01) { const x = p.getX(i), z = p.getZ(i); const a = Math.atan2(z, x); const k = 1 + Math.sin(a * 7) * 0.08; p.setXYZ(i, x * k, py - 0.12 * (Math.sin(a * 7) * 0.5 + 0.5), z * k); } }
    g.computeVertexNormals(); g.translate(0, y, 0); vgrad(g, 0x6f8f78, 0xffffff, y - h / 2, y + h / 2); parts.push(g);
  }
  return mergeGeos(parts);
}
export function rockGeo(seed = 1) {
  const g = displace(new THREE.IcosahedronGeometry(1, 2), 0.22, 1.3, seed);
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < -0.3) p.setY(i, -0.3 + (p.getY(i) + 0.3) * 0.3);
  g.computeVertexNormals(); vgrad(g, 0x9a958c, 0xffffff, -0.3, 1); return g;
}
export function bushGeo() {
  const parts = [[0, 0, 0, 0.6], [0.45, -0.1, 0.1, 0.45], [-0.4, -0.1, -0.1, 0.48], [0.05, -0.1, 0.45, 0.42]].map(([x, y, z, r]) => displace(new THREE.IcosahedronGeometry(r, 1), 0.1, 3, x).translate(x, y, z));
  const g = mergeGeos(parts); vgrad(g, 0x88a070, 0xffffff, -0.5, 0.6); return g;
}

// ---------- humanoid (original characters) ----------
// opts: skin, hair, coat, coat2, shirt, pants, boots, accent, hairStyle('tail'|'long'|'short'|'bald'), beard, hat, height
export function buildHuman(o = {}) {
  const c = { skin: 0xf3cfb0, hair: 0x7a3b22, coat: 0x2f6f86, coat2: 0x24566a, shirt: 0xf2e6cc, pants: 0x4a3a33, boots: 0x8a5a36, accent: 0xe9a23b, belt: 0x5b3a24, eye: 0x2a7f7a, ...o };
  const R = 0.25; // rim strength
  const mt = (col) => toon(col, { rim: R });
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const hips = new THREE.Group(); hips.position.y = 0.88; body.add(hips);
  // torso (lathe)
  const tp = [[0, 0], [0.13, 0.0], [0.15, 0.06], [0.142, 0.18], [0.155, 0.3], [0.172, 0.38], [0.16, 0.44], [0.09, 0.49], [0.05, 0.5]].map(([x, y]) => new THREE.Vector2(x, y));
  const torsoG = new THREE.LatheGeometry(tp, 20); torsoG.scale(1, 1, 0.74);
  const torso = M(torsoG, mt(c.coat)); torso.position.y = 0.02; hips.add(torso);
  // shirt V at chest
  const vee = M(new THREE.SphereGeometry(0.045, 12, 8).scale(1, 1.4, 0.35), mt(c.shirt), false); vee.position.set(0, 0.43, -0.1); hips.add(vee);
  // coat skirt
  const sp = [[0.152, 0.06], [0.17, -0.04], [0.2, -0.16], [0.215, -0.24]].map(([x, y]) => new THREE.Vector2(x, y));
  const skirtG = new THREE.LatheGeometry(sp, 22, Math.PI * 0.12, Math.PI * 1.76); skirtG.scale(1, 1, 0.8);
  const skirt = M(skirtG, toon(c.coat2, { side: THREE.DoubleSide, rim: R })); skirt.rotation.y = Math.PI / 2 + Math.PI; hips.add(skirt);
  // belt + buckle + satchel
  const belt = M(new THREE.TorusGeometry(0.152, 0.022, 8, 28).scale(1, 0.74, 1), mt(c.belt), false); belt.rotation.x = Math.PI / 2; belt.position.y = 0.07; hips.add(belt);
  const buckle = M(new THREE.BoxGeometry(0.05, 0.04, 0.02), toon(0xd9b05a), false); buckle.position.set(0, 0.07, -0.118); hips.add(buckle);
  const bag = M(new THREE.CapsuleGeometry(0.05, 0.06, 6, 12).scale(1.2, 1, 0.7), mt(0x8a5a36)); bag.position.set(0.17, -0.02, 0.05); bag.rotation.z = Math.PI / 2; hips.add(bag);
  // neck + head
  const neck = M(new THREE.CylinderGeometry(0.045, 0.055, 0.1, 12), mt(c.skin), false); neck.position.y = 0.53; hips.add(neck);
  const head = new THREE.Group(); head.position.y = 0.7; hips.add(head);
  const skull = M(smoothSphere(0.15).scale(0.92, 1.0, 0.96), mt(c.skin)); head.add(skull);
  const jaw = M(smoothSphere(0.11).scale(0.95, 0.8, 0.95), mt(c.skin), false); jaw.position.set(0, -0.07, -0.03); head.add(jaw);
  const nose = M(new THREE.SphereGeometry(0.018, 10, 8).scale(1, 1, 1.4), mt(c.skin), false); nose.position.set(0, -0.03, -0.145); head.add(nose);
  for (const s of [-1, 1]) {
    const ear = M(new THREE.SphereGeometry(0.03, 10, 8).scale(0.6, 1, 0.9), mt(c.skin), false); ear.position.set(s * 0.138, -0.005, 0.0); head.add(ear);
    // eyes: white, iris, pupil, highlight
    const eg = new THREE.Group(); eg.position.set(s * 0.056, 0.0, -0.128); eg.rotation.y = s * 0.28; head.add(eg);
    const white = mesh(new THREE.SphereGeometry(0.032, 14, 10).scale(0.85, 1.15, 0.35), toon(0xfbfbf7), false); eg.add(white);
    const iris = mesh(new THREE.SphereGeometry(0.022, 14, 10).scale(0.85, 1.15, 0.3), new THREE.MeshBasicMaterial({ color: c.eye }), false); iris.position.z = -0.008; eg.add(iris);
    const pupil = mesh(new THREE.SphereGeometry(0.011, 10, 8).scale(0.9, 1.2, 0.3), new THREE.MeshBasicMaterial({ color: 0x111418 }), false); pupil.position.z = -0.012; eg.add(pupil);
    const hl = mesh(new THREE.SphereGeometry(0.006, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), false); hl.position.set(-0.006 * s, 0.01, -0.015); eg.add(hl);
    const lid = mesh(new THREE.CapsuleGeometry(0.006, 0.05, 4, 8).rotateZ(Math.PI / 2 + s * 0.12), new THREE.MeshBasicMaterial({ color: 0x2a1a18 }), false); lid.position.set(0, 0.036, -0.006); eg.add(lid);
    const brow = mesh(new THREE.CapsuleGeometry(0.006, 0.04, 4, 8).rotateZ(Math.PI / 2 - s * 0.18), new THREE.MeshBasicMaterial({ color: o.beard ? 0xdedad2 : c.hair }), false); brow.position.set(s * 0.058, 0.056, -0.13); head.add(brow);
    const blush = mesh(new THREE.CircleGeometry(0.018, 12), new THREE.MeshBasicMaterial({ color: 0xf2a08a, transparent: true, opacity: 0.45 }), false); blush.position.set(s * 0.085, -0.05, -0.118); blush.rotation.y = Math.PI + s * 0.5; head.add(blush);
  }
  const mouth = mesh(new THREE.CapsuleGeometry(0.004, 0.025, 3, 6).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x8a4a3a }), false); mouth.position.set(0, -0.085, -0.128); head.add(mouth);
  // hair
  const hm = mt(c.hair); const hs = o.hairStyle || 'tail';
  if (hs !== 'bald') {
    const cap = M(new THREE.SphereGeometry(0.162, 26, 18, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(0.95, 1.03, 1), hm); cap.position.set(0, 0.012, 0.008); cap.rotation.x = -0.18; head.add(cap);
    const back = M(smoothSphere(0.15).scale(0.95, 0.95, 0.8), hm); back.position.set(0, -0.02, 0.05); head.add(back);
    // bangs: teardrop locks
    const lock = (x, y, z, rz, rx, len = 0.11, r = 0.035) => { const g = new THREE.CapsuleGeometry(r, len, 6, 10); g.translate(0, -len / 2, 0); const l = M(g, hm); l.position.set(x, y, z); l.rotation.set(rx, 0, rz); l.scale.set(1, 1, 0.6); head.add(l); return l; };
    lock(-0.07, 0.1, -0.12, 0.35, -0.35); lock(-0.015, 0.115, -0.135, 0.12, -0.4, 0.12); lock(0.045, 0.11, -0.13, -0.2, -0.38); lock(0.1, 0.08, -0.1, -0.45, -0.3, 0.1);
    lock(-0.135, 0.04, -0.05, 0.15, -0.1, 0.14, 0.03); lock(0.135, 0.04, -0.05, -0.15, -0.1, 0.14, 0.03);
    if (hs === 'tail') {
      const band = M(new THREE.TorusGeometry(0.03, 0.012, 8, 16), mt(c.accent), false); band.position.set(0, 0.04, 0.15); head.add(band);
      const tail = new THREE.Group(); tail.position.set(0, 0.04, 0.16); head.add(tail);
      let r = 0.05; let y = 0; for (let i = 0; i < 4; i++) { const s2 = M(smoothSphere(r, 14, 10).scale(1, 1.5, 1), hm); s2.position.set(0, y, 0.02 * i); tail.add(s2); y -= r * 1.6; r *= 0.82; }
      tail.rotation.x = 0.5; root.userData.tail = tail;
    } else if (hs === 'long') {
      const fall = M(new THREE.CapsuleGeometry(0.11, 0.28, 8, 16).scale(1.15, 1, 0.5), hm); fall.position.set(0, -0.22, 0.09); head.add(fall);
    } else if (hs === 'short') { /* cap only */ }
  }
  if (o.beard) { const bd = M(new THREE.ConeGeometry(0.08, 0.22, 16).rotateX(Math.PI), mt(0xeeeae2)); bd.position.set(0, -0.16, -0.08); bd.rotation.x = 0.3; head.add(bd); const mus = M(new THREE.CapsuleGeometry(0.014, 0.07, 4, 8).rotateZ(Math.PI / 2), mt(0xeeeae2), false); mus.position.set(0, -0.065, -0.135); head.add(mus); }
  if (o.hat === 'wide') { const brim = M(new THREE.CylinderGeometry(0.3, 0.3, 0.02, 32), mt(o.hatCol || 0x6b4a2e)); brim.position.y = 0.11; head.add(brim); const crown = M(new THREE.CylinderGeometry(0.12, 0.15, 0.14, 24), mt(o.hatCol || 0x6b4a2e)); crown.position.y = 0.18; head.add(crown); const band2 = M(new THREE.CylinderGeometry(0.152, 0.152, 0.03, 24), mt(c.accent), false); band2.position.y = 0.13; head.add(band2); }
  if (o.hat === 'cap') { const hc = M(new THREE.SphereGeometry(0.17, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.45), mt(o.hatCol || 0x3a2a4a)); hc.position.y = 0.03; head.add(hc); const pom = M(smoothSphere(0.035, 12, 10), mt(c.accent)); pom.position.y = 0.2; head.add(pom); }
  // scarf
  const scarf = M(new THREE.TorusGeometry(0.085, 0.035, 10, 24).scale(1, 1, 0.85), mt(c.accent)); scarf.rotation.x = Math.PI / 2; scarf.position.y = 0.5; hips.add(scarf);
  const scarfTail = new THREE.Group(); scarfTail.position.set(0.05, 0.49, 0.07); hips.add(scarfTail);
  { const g = new THREE.CapsuleGeometry(0.03, 0.3, 4, 10).scale(1.6, 1, 0.4); g.translate(0, -0.17, 0); const st = M(g, mt(c.accent)); scarfTail.add(st); scarfTail.rotation.x = 0.4; }
  // limbs with joints
  const limb = (mat, r1, l1, r2, l2, endFn) => {
    const top = new THREE.Group(); const up = M(new THREE.CapsuleGeometry(r1, l1, 4, 10).translate(0, -l1 / 2 - r1 * 0.5, 0), mat); top.add(up);
    const joint = new THREE.Group(); joint.position.y = -l1 - r1 * 0.6; top.add(joint);
    const lo = M(new THREE.CapsuleGeometry(r2, l2, 4, 10).translate(0, -l2 / 2 - r2 * 0.5, 0), mat); joint.add(lo);
    const end = new THREE.Group(); end.position.y = -l2 - r2; joint.add(end); endFn && endFn(end);
    return { top, joint, end };
  };
  const hand = (end, glow) => {
    const h = M(smoothSphere(0.036, 14, 10).scale(0.85, 1.15, 0.7), mt(glow ? 0x3a3f4a : c.skin)); h.position.y = -0.02; end.add(h);
    const th = M(new THREE.CapsuleGeometry(0.012, 0.03, 4, 8), mt(glow ? 0x3a3f4a : c.skin), false); th.position.set(0, -0.005, -0.03); th.rotation.x = -0.8; end.add(th);
  };
  const armL = limb(mt(c.coat), 0.045, 0.2, 0.04, 0.19, (e) => hand(e, false));
  const armR = limb(mt(c.coat), 0.045, 0.2, 0.04, 0.19, (e) => hand(e, false));
  armL.top.position.set(-0.19, 0.44, 0); armR.top.position.set(0.19, 0.44, 0); hips.add(armL.top, armR.top);
  for (const a of [armL, armR]) { const cuff = M(new THREE.CylinderGeometry(0.047, 0.047, 0.04, 14), mt(c.coat2), false); cuff.position.y = -0.17; a.joint.add(cuff); const sh = M(smoothSphere(0.06, 16, 12), mt(c.coat)); sh.position.y = -0.02; a.top.add(sh); }
  // glowing gauntlet on left forearm (the 织光手甲 — original design: ring bands)
  if (o.gauntlet) {
    const gm = new THREE.MeshBasicMaterial({ color: 0x7fe8ff });
    const gb = M(new THREE.CylinderGeometry(0.05, 0.046, 0.14, 16), toon(0x2d3846, { rim: 0.4 })); gb.position.y = -0.1; armL.joint.add(gb);
    for (const y of [-0.06, -0.1, -0.14]) { const r = mesh(new THREE.TorusGeometry(0.051, 0.006, 6, 20), gm, false); r.rotation.x = Math.PI / 2; r.position.y = y; armL.joint.add(r); }
    const gem = mesh(new THREE.OctahedronGeometry(0.022), gm, false); gem.position.set(0, -0.1, -0.052); armL.joint.add(gem);
  }
  const legL = limb(mt(c.pants), 0.065, 0.38, 0.052, 0.36, null), legR = limb(mt(c.pants), 0.065, 0.38, 0.052, 0.36, null);
  legL.top.position.set(-0.085, 0.0, 0); legR.top.position.set(0.085, 0.0, 0); hips.add(legL.top, legR.top);
  for (const L of [legL, legR]) {
    const boot = M(new THREE.CylinderGeometry(0.062, 0.058, 0.22, 16), mt(c.boots)); boot.position.y = -0.25; L.joint.add(boot);
    const cuff = M(new THREE.TorusGeometry(0.064, 0.014, 8, 18), mt(c.boots), false); cuff.rotation.x = Math.PI / 2; cuff.position.y = -0.14; L.joint.add(cuff);
    const foot = M(new THREE.CapsuleGeometry(0.05, 0.1, 6, 12).rotateX(Math.PI / 2).scale(1, 0.75, 1), mt(c.boots)); foot.position.set(0, -0.01, -0.05); L.end.add(foot);
  }
  if (o.dress) { const dg = new THREE.LatheGeometry([[0.15, 0.06], [0.2, -0.1], [0.26, -0.35], [0.3, -0.55]].map(([x, y]) => new THREE.Vector2(x, y)), 24); const d = M(dg, toon(o.dress, { side: THREE.DoubleSide, rim: R })); hips.add(d); }
  if (o.pack) { const pk = M(new THREE.CapsuleGeometry(0.12, 0.18, 6, 14).scale(1.1, 1, 0.7), mt(0x8a6a3a)); pk.position.set(0, 0.3, 0.17); hips.add(pk); const roll = M(new THREE.CapsuleGeometry(0.04, 0.22, 4, 10).rotateZ(Math.PI / 2), mt(0xb04a3a)); roll.position.set(0, 0.5, 0.17); hips.add(roll); }
  if (o.cane) { const cn = M(new THREE.CylinderGeometry(0.015, 0.018, 0.95, 8), mt(0x6b4a2e)); cn.position.set(0, -0.45, -0.02); armR.end.add(cn); }
  const scale = o.height ? o.height / 1.75 : 1; root.scale.setScalar(scale);
  return { root, body, hips, head, torso, armL: armL.top, armR: armR.top, foreL: armL.joint, foreR: armR.joint, handL: armL.end, handR: armR.end, legL: legL.top, legR: legR.top, shinL: legL.joint, shinR: legR.joint, footL: legL.end, footR: legR.end, torsoMesh: torso, scarfTail, tail: root.userData.tail };
}

// ---------- props ----------
// a weapon's model comes from its look in sim/gear.js; a fused material sits at the tip
const FUSE_LOOK = {
  horn: () => mesh(new THREE.ConeGeometry(0.035, 0.16, 6), toon(0xe8dcc0, { rim: 0.4 }), false),
  cryst: () => mesh(new THREE.OctahedronGeometry(0.05), toon(0xb48cff, { emissive: 0x402070 }), false),
  pepper: () => mesh(new THREE.CapsuleGeometry(0.03, 0.08, 3, 6), toon(0xff3b1f, { emissive: 0x501000 }), false),
  lotus: () => mesh(new THREE.ConeGeometry(0.06, 0.06, 6, 1, true).rotateX(Math.PI), toon(0xf6d6ee, { side: THREE.DoubleSide, emissive: 0x403040 }), false),
  gold: () => mesh(new THREE.ConeGeometry(0.04, 0.12, 5), toon(0xf2c94c, { emissive: 0x6a5010 }), false),
};
export function buildSword(kind = 'travel', fuse = null) {
  const g = new THREE.Group(), lk = (WEAPONS[kind] || WEAPONS.travel).look;
  const len = lk.len, wid = lk.wid; let tip = len + 0.06;
  if (lk.shape === 'blade') {
    const shape = new THREE.Shape(); shape.moveTo(-wid, 0); shape.lineTo(-wid, len * 0.85); shape.lineTo(0, len); shape.lineTo(wid, len * 0.85); shape.lineTo(wid, 0); shape.lineTo(-wid, 0);
    const bg = new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.008, bevelSegments: 2 }); bg.translate(0, 0.06, -0.006);
    const blade = M(bg, toon(lk.blade, { rim: 0.5 }), true, 0.006); g.add(blade);
    const fuller = mesh(new THREE.BoxGeometry(0.012, len * 0.7, 0.03), new THREE.MeshBasicMaterial({ color: lk.fuller }), false); fuller.position.y = 0.06 + len * 0.4; g.add(fuller);
    const guard = M(new THREE.CapsuleGeometry(0.018, 0.16, 4, 10).rotateZ(Math.PI / 2), toon(0xd9a441, { rim: 0.4 }), true, 0.006); guard.position.y = 0.05; g.add(guard);
  } else if (lk.shape === 'club') { // a thick stick, wider at the striking end, with a cord binding
    const club = M(new THREE.CylinderGeometry(wid * 1.4, wid * 0.6, len, 8).translate(0, 0.04 + len / 2, 0), toon(lk.blade, { rim: 0.3 }), true, 0.006); g.add(club);
    const cord = mesh(new THREE.TorusGeometry(wid * 0.75, 0.01, 4, 10).rotateX(Math.PI / 2), toon(0x6b4a2e), false); cord.position.y = 0.1; g.add(cord);
    tip = len + 0.08;
  } else { // hammer: a shaft and a stone head
    const shaft = M(new THREE.CylinderGeometry(0.02, 0.022, len, 8).translate(0, 0.04 + len / 2, 0), toon(0x6b4a2e), true, 0.006); g.add(shaft);
    const head = M(new THREE.BoxGeometry(0.26, 0.16, 0.16), toon(lk.blade, { rim: 0.3 }), true, 0.008); head.position.y = 0.04 + len; g.add(head);
    tip = len + 0.16;
  }
  const grip = M(new THREE.CylinderGeometry(0.018, 0.02, 0.12, 10), toon(0x5b3a24), true, 0.006); grip.position.y = -0.02; g.add(grip);
  const pommel = M(new THREE.SphereGeometry(0.026, 12, 10), toon(0xd9a441), true, 0.006); pommel.position.y = -0.09; g.add(pommel);
  if (fuse && FUSE_LOOK[fuse]) { const f = FUSE_LOOK[fuse](); f.position.y = tip; g.add(f); }
  return g;
}
export function buildBow() {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.55, 0.0), new THREE.Vector3(0, -0.3, -0.1), new THREE.Vector3(0, 0, -0.06), new THREE.Vector3(0, 0.3, -0.1), new THREE.Vector3(0, 0.55, 0)]);
  const limb = M(new THREE.TubeGeometry(curve, 24, 0.018, 8), toon(0x7a4a2a, { rim: 0.3 }), true, 0.006); g.add(limb);
  const str = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -0.55, 0), new THREE.Vector3(0, 0.55, 0)]), new THREE.LineBasicMaterial({ color: 0xeeeeee })); g.add(str);
  const grip = M(new THREE.CylinderGeometry(0.025, 0.025, 0.12, 10), toon(0xe9a23b), false); grip.position.z = -0.06; g.add(grip);
  return g;
}
export function buildGlider() { // original: twin maple-like leaf wings on a wooden spar
  const g = new THREE.Group();
  const leaf = new THREE.Shape(); leaf.moveTo(0, 0); leaf.bezierCurveTo(0.4, 0.55, 1.4, 0.75, 2.3, 0.25); leaf.bezierCurveTo(1.7, 0.1, 2.0, -0.3, 1.6, -0.35); leaf.bezierCurveTo(1.0, -0.35, 0.5, -0.4, 0, 0);
  const lg = new THREE.ExtrudeGeometry(leaf, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.03, bevelSegments: 2, curveSegments: 18 }); lg.rotateX(-Math.PI / 2);
  vgrad(lg, 0xffffff, 0xffffff, 0, 1);
  const lm = toon(0x9bd36a, { side: THREE.DoubleSide, rim: 0.3 });
  const w1 = M(lg, lm, true, 0.01), w2 = M(lg, lm, true, 0.01); w2.scale.x = -1; w1.rotation.z = 0.12; w2.rotation.z = -0.12; g.add(w1, w2);
  for (const s of [-1, 1]) { const v = mesh(new THREE.CylinderGeometry(0.012, 0.012, 2, 6).rotateZ(Math.PI / 2), toon(0x5f8a46), false); v.position.set(s * 1.0, 0.03, 0.05); v.rotation.y = s * 0.15; g.add(v); }
  const spar = M(new THREE.CylinderGeometry(0.025, 0.025, 1.1, 8).rotateZ(Math.PI / 2), toon(0x8a5a36), true, 0.006); g.add(spar);
  return g;
}

// ---------- creatures (original enemies) ----------
export function buildMistling() { // 雾傀: round soot-spirit body, stubby legs, single lantern eye, bone horns
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const skin = toon(0x4b3566, { rim: 0.45 }), belly = toon(0x7a63a0, { rim: 0.3 });
  const b = M(displace(new THREE.IcosahedronGeometry(0.75, 3), 0.05, 2.5, 3), skin); b.position.y = 0.85; b.scale.set(1, 0.9, 0.95); body.add(b);
  const bl = M(smoothSphere(0.48).scale(1, 0.9, 0.5), belly, false); bl.position.set(0, 0.72, -0.48); body.add(bl);
  const socket = M(smoothSphere(0.22).scale(1, 0.85, 0.4), toon(0x231930), false); socket.position.set(0, 1.02, -0.66); body.add(socket);
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xffa030 });
  const eye = mesh(smoothSphere(0.14).scale(1, 0.85, 0.5), eyeM, false); eye.name = 'eye'; eye.position.set(0, 1.02, -0.7); body.add(eye);
  const pup = mesh(new THREE.SphereGeometry(0.05, 10, 8).scale(0.6, 1.3, 0.3), new THREE.MeshBasicMaterial({ color: 0x3a1006 }), false); pup.position.set(0, 1.02, -0.77); body.add(pup);
  for (const s of [-1, 1]) {
    const hn = M(new THREE.ConeGeometry(0.1, 0.42, 14).translate(0, 0.21, 0), toon(0xefe4c8, { rim: 0.3 })); hn.position.set(s * 0.36, 1.42, -0.05); hn.rotation.set(-0.2, 0, -s * 0.5); body.add(hn);
    const arm = M(new THREE.CapsuleGeometry(0.11, 0.28, 6, 12), skin); arm.position.set(s * 0.78, 0.68, -0.08); arm.rotation.z = s * 0.55; arm.name = 'arm' + s; body.add(arm);
    const leg = M(new THREE.CapsuleGeometry(0.13, 0.12, 6, 12), skin); leg.position.set(s * 0.3, 0.15, 0); body.add(leg);
    const tuft = M(new THREE.ConeGeometry(0.08, 0.3, 10), skin, false); tuft.position.set(s * 0.25, 1.48, 0.25); tuft.rotation.set(0.6, 0, s * 0.4); body.add(tuft);
  }
  const club = new THREE.Group(); club.position.set(0.95, 0.55, -0.25); club.rotation.x = -1.1; body.add(club);
  club.add(M(new THREE.CylinderGeometry(0.06, 0.13, 0.95, 12).translate(0, 0.45, 0), toon(0x8a5a36, { rim: 0.3 })));
  for (let i = 0; i < 4; i++) { const sp = M(new THREE.ConeGeometry(0.035, 0.12, 8), toon(0xd8d2c4), false); const a = i * Math.PI / 2; sp.position.set(Math.cos(a) * 0.12, 0.8, Math.sin(a) * 0.12); sp.rotation.set(Math.sin(a) * 1.4, 0, -Math.cos(a) * 1.4); club.add(sp); }
  g.userData.eye = eyeM; return g;
}
export function buildArcher() { // 雾射手: floating hooded wisp with a lantern orb
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const cloak = toon(0x3d2c55, { rim: 0.45, side: THREE.DoubleSide });
  const cg = new THREE.LatheGeometry([[0.08, 1.1], [0.3, 0.9], [0.42, 0.55], [0.5, 0.15], [0.56, 0.0]].map(([x, y]) => new THREE.Vector2(x, y)), 24);
  const p = cg.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.05) p.setY(i, Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 6) * 0.06);
  cg.computeVertexNormals();
  body.add(M(cg, cloak).translateY(0.35));
  const hood = M(new THREE.SphereGeometry(0.36, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.62), cloak); hood.position.y = 1.55; hood.rotation.x = -0.35; body.add(hood);
  const face = mesh(smoothSphere(0.25).scale(1, 1, 0.6), toon(0x150f20), false); face.position.set(0, 1.46, -0.12); body.add(face);
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xffa030 });
  for (const s of [-1, 1]) { const e = mesh(new THREE.SphereGeometry(0.045, 10, 8).scale(1, 0.6, 0.5), eyeM, false); e.position.set(s * 0.08, 1.48, -0.26); body.add(e); }
  const orb = mesh(smoothSphere(0.16), new THREE.MeshBasicMaterial({ color: 0xc47bff }), false); orb.position.set(0.55, 1.2, -0.25); orb.name = 'orb'; body.add(orb);
  const cage = mesh(new THREE.IcosahedronGeometry(0.2, 0), new THREE.MeshBasicMaterial({ color: 0x6a4a8a, wireframe: true }), false); orb.add(cage);
  g.userData.eye = eyeM; return g;
}
export function buildBrute() { // 岩甲兽: mossy boulder beast
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const rock = toon(0x7a7088, { rim: 0.35 }), moss = toon(0x6a9a4a, { rim: 0.2 });
  const b = M(displace(new THREE.IcosahedronGeometry(1.3, 3), 0.14, 1.1, 7), rock); b.position.y = 1.7; b.scale.set(1.1, 0.95, 0.95); body.add(b);
  const mo = M(displace(new THREE.SphereGeometry(1.0, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.4), 0.1, 3, 2), moss, false); mo.position.set(0, 2.15, 0.15); mo.scale.set(1.25, 1, 1.1); body.add(mo);
  for (let i = 0; i < 5; i++) { const cr = mesh(new THREE.OctahedronGeometry(0.22), new THREE.MeshBasicMaterial({ color: 0xc47bff }), false); const a = i * 1.3; cr.position.set(Math.cos(a) * 0.7, 2.6 + Math.sin(i) * 0.2, 0.4 + Math.sin(a) * 0.5); cr.rotation.set(a, a, 0); body.add(cr); }
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xffa030 });
  for (const s of [-1, 1]) {
    const e = mesh(new THREE.SphereGeometry(0.13, 12, 10).scale(1, 0.6, 0.5), eyeM, false); e.position.set(s * 0.32, 1.95, -1.18); body.add(e);
    const arm = new THREE.Group(); arm.position.set(s * 1.35, 2.0, -0.1); arm.name = 'arm' + s; body.add(arm);
    arm.add(M(displace(new THREE.IcosahedronGeometry(0.42, 2), 0.12, 2, s * 4), rock).translateY(-0.4));
    arm.add(M(displace(new THREE.IcosahedronGeometry(0.5, 2), 0.15, 2, s * 6), rock).translateY(-1.25));
    const leg = M(displace(new THREE.IcosahedronGeometry(0.45, 2), 0.1, 2, s), rock); leg.position.set(s * 0.6, 0.4, 0.1); body.add(leg);
  }
  const jaw = M(displace(new THREE.IcosahedronGeometry(0.55, 2), 0.1, 2, 11), toon(0x5d5568, { rim: 0.3 })); jaw.position.set(0, 1.3, -0.95); jaw.scale.set(1.4, 0.6, 0.8); body.add(jaw);
  for (const s of [-1, 1]) { const tusk = M(new THREE.ConeGeometry(0.08, 0.35, 10), toon(0xefe4c8), false); tusk.position.set(s * 0.4, 1.55, -1.2); tusk.rotation.x = -0.3; body.add(tusk); }
  g.userData.eye = eyeM; return g;
}
export function buildOwl() { // 萤: glowing spirit owlet
  const g = new THREE.Group();
  const bodyM = toon(0xfff1c4, { emissive: 0x806a30, rim: 0.5 });
  const b = M(smoothSphere(0.2).scale(1, 1.1, 0.95), bodyM, true, 0.008); g.add(b);
  const face = mesh(smoothSphere(0.13).scale(1.2, 0.9, 0.4), toon(0xffffff, { emissive: 0x907a50 }), false); face.position.set(0, 0.04, -0.15); g.add(face);
  for (const s of [-1, 1]) {
    const e = mesh(new THREE.SphereGeometry(0.04, 12, 10), new THREE.MeshBasicMaterial({ color: 0x1b2a3a }), false); e.position.set(s * 0.055, 0.05, -0.2); g.add(e);
    const hl = mesh(new THREE.SphereGeometry(0.012, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), false); hl.position.set(s * 0.05, 0.07, -0.235); g.add(hl);
    const ear = M(new THREE.ConeGeometry(0.04, 0.1, 10), bodyM, true, 0.006); ear.position.set(s * 0.1, 0.22, 0); ear.rotation.z = -s * 0.3; g.add(ear);
    const w = M(smoothSphere(0.13).scale(0.4, 0.9, 0.8), toon(0xffd36b, { emissive: 0x6a4a10 }), true, 0.006); w.position.set(s * 0.2, 0, 0.02); g.add(w); (g.userData.wings ||= []).push(w);
  }
  const beak = mesh(new THREE.ConeGeometry(0.025, 0.06, 8).rotateX(-Math.PI / 2 - 0.4), toon(0xe9a23b), false); beak.position.set(0, -0.01, -0.22); g.add(beak);
  return g;
}

// ---------- buildings ----------
export function buildHouse(w, d, opts = {}) {
  const g = new THREE.Group();
  const H = opts.h || 3.8, plaster = toon(opts.wall || 0xf2e6cc), wood = toon(0x7a4e2e), stone = toon(0x9e958a), roofM = toon(opts.roof || 0xb5523b);
  const found = M(new THREE.BoxGeometry(w + 0.3, 0.6, d + 0.3), stone, true, 0.02); found.position.y = 0.3; g.add(found);
  const wall = M(new THREE.BoxGeometry(w, H, d), plaster, true, 0.02); wall.position.y = 0.6 + H / 2; g.add(wall);
  // timber frame
  const beam = (x, y, z, bw, bh, bd) => { const b = mesh(new THREE.BoxGeometry(bw, bh, bd), wood); b.position.set(x, y, z); g.add(b); };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) beam(sx * w / 2, 0.6 + H / 2, sz * d / 2, 0.26, H, 0.26);
  for (const sz of [-1, 1]) { beam(0, 0.6 + H - 0.1, sz * d / 2, w, 0.22, 0.24); beam(0, 0.6 + H * 0.5, sz * d / 2, w, 0.16, 0.22); }
  for (const sx of [-1, 1]) { beam(sx * w / 2, 0.6 + H - 0.1, 0, 0.24, 0.22, d); }
  // gable roof: two slabs + gable triangles
  const pitch = 0.62, ov = 0.6, half = w / 2 + ov, slabL = half / Math.cos(pitch), rh = Math.tan(pitch) * (w / 2);
  for (const s of [-1, 1]) {
    const slab = M(new THREE.BoxGeometry(slabL, 0.22, d + ov * 2), roofM, true, 0.02);
    slab.position.set(s * (half / 2 - 0.05), 0.6 + H + Math.tan(pitch) * half / 2 - 0.1, 0); slab.rotation.z = -s * pitch; g.add(slab);
    // shingle rows
    for (let i = 1; i < 5; i++) { const row = mesh(new THREE.BoxGeometry(0.05, 0.05, d + ov * 2), toon(new THREE.Color(opts.roof || 0xb5523b).multiplyScalar(0.75).getHex()), false); const t = i / 5; row.position.set(s * (half * (1 - t)), 0.6 + H + Math.tan(pitch) * half * t + 0.04, 0); g.add(row); }
  }
  const tri = new THREE.Shape(); tri.moveTo(-w / 2, 0); tri.lineTo(w / 2, 0); tri.lineTo(0, rh); tri.lineTo(-w / 2, 0);
  for (const s of [-1, 1]) { const gb = mesh(new THREE.ShapeGeometry(tri), toon(opts.wall || 0xf2e6cc, { side: THREE.DoubleSide }), false); gb.position.set(0, 0.6 + H, s * d / 2); g.add(gb); beam(0, 0.6 + H + rh / 2, s * (d / 2 + 0.02), 0.16, rh, 0.16); }
  // chimney
  const ch = M(new THREE.BoxGeometry(0.7, 2.2, 0.7), stone, true, 0.02); ch.position.set(w * 0.25, 0.6 + H + 1.0, -d * 0.2); g.add(ch);
  // door & windows (front = +z)
  const door = M(new THREE.BoxGeometry(1.1, 2.1, 0.12), toon(0x6b4228), true, 0.01); door.position.set(0, 0.6 + 1.05, d / 2 + 0.06); g.add(door);
  const knob = mesh(new THREE.SphereGeometry(0.05, 8, 6), toon(0xd9a441), false); knob.position.set(0.35, 0.6 + 1.0, d / 2 + 0.14); g.add(knob);
  const winM = toon(0x34506a, { emissive: opts.lit ? 0x6a4a1a : 0x000000 });
  const win = (x, y, z, ry) => { const f = new THREE.Group(); f.position.set(x, y, z); f.rotation.y = ry; g.add(f); const gl = mesh(new THREE.BoxGeometry(0.8, 0.8, 0.06), winM, false); f.add(gl); const fr = mesh(new THREE.BoxGeometry(0.95, 0.1, 0.12), wood, false); fr.position.y = -0.45; f.add(fr); const cr = mesh(new THREE.BoxGeometry(0.06, 0.8, 0.08), wood, false); f.add(cr); const cr2 = mesh(new THREE.BoxGeometry(0.8, 0.06, 0.08), wood, false); f.add(cr2); for (const s of [-1, 1]) { const sh = mesh(new THREE.BoxGeometry(0.4, 0.9, 0.05), toon(opts.shutter || 0x3f6f5a), false); sh.position.set(s * 0.62, 0, 0.02); f.add(sh); } const pot = mesh(new THREE.BoxGeometry(0.85, 0.18, 0.22), toon(0x8a5a36), false); pot.position.set(0, -0.52, 0.12); f.add(pot); for (let i = 0; i < 4; i++) { const fl = mesh(new THREE.SphereGeometry(0.07, 8, 6), toon([0xff7a8a, 0xffd36b, 0xffffff, 0xc47bff][i]), false); fl.position.set(-0.3 + i * 0.2, -0.4, 0.14); f.add(fl); } };
  win(-w * 0.3, 0.6 + 2.2, d / 2 + 0.04, 0); win(w * 0.3, 0.6 + 2.2, d / 2 + 0.04, 0);
  win(w / 2 + 0.04, 0.6 + 2.2, 0, Math.PI / 2); win(-w / 2 - 0.04, 0.6 + 2.2, 0, -Math.PI / 2);
  // awning over door
  const aw = M(new THREE.BoxGeometry(1.8, 0.1, 0.9), roofM, true, 0.01); aw.position.set(0, 0.6 + 2.45, d / 2 + 0.4); aw.rotation.x = 0.3; g.add(aw);
  g.userData.roofTop = 0.6 + H + rh; g.userData.H = H + 0.6;
  return g;
}
export function buildFence(len) {
  const g = new THREE.Group(), wood = toon(0x8a6a44);
  const n = Math.max(2, Math.round(len / 1.6));
  for (let i = 0; i <= n; i++) { const p = M(new THREE.CylinderGeometry(0.07, 0.08, 1.1, 8), wood, true, 0.01); p.position.set(-len / 2 + (len * i) / n, 0.55, 0); g.add(p); }
  for (const y of [0.45, 0.85]) { const r = M(new THREE.BoxGeometry(len, 0.08, 0.06), wood, true, 0.008); r.position.y = y; g.add(r); }
  return g;
}
export function buildLamp() {
  const g = new THREE.Group();
  const post = M(new THREE.CylinderGeometry(0.06, 0.08, 2.4, 8), toon(0x3a3a44), true, 0.01); post.position.y = 1.2; g.add(post);
  const arm = mesh(new THREE.BoxGeometry(0.5, 0.05, 0.05), toon(0x3a3a44), false); arm.position.set(0.22, 2.3, 0); g.add(arm);
  const lan = mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.25, 6), new THREE.MeshBasicMaterial({ color: 0xffd38a }), false); lan.position.set(0.45, 2.15, 0); g.add(lan);
  const cap = mesh(new THREE.ConeGeometry(0.16, 0.12, 6), toon(0x3a3a44), false); cap.position.set(0.45, 2.33, 0); g.add(cap);
  g.userData.lantern = lan; return g;
}

// ---------- bake: merge static parts per node to cut draw calls ----------
const bakedMats = {};
function bakedToon(side) { const k = 'b' + side; return bakedMats[k] ||= toon(0xffffff, { vertexColors: true, rim: 0.25, side, noCache: true }); }
const bakedBasic = new THREE.MeshBasicMaterial({ vertexColors: true });
export function bake(root, keep = []) {
  const nodes = []; root.traverse((o) => { if (o.children.some((c) => c.isMesh && !c.userData.isOutline)) nodes.push(o); });
  for (const g of nodes) {
    const buckets = {};
    for (const c of g.children.slice()) {
      if (!c.isMesh || c.isInstancedMesh || c.userData.isOutline || c.name || keep.includes(c.material) || c.children.some((x) => !x.userData.isOutline)) continue;
      const m = c.material; let kind = null;
      const vc = m.vertexColors ? c.geometry.attributes.color : null;
      // vertex-coloured meshes: only small ones (rocks, props); big ones would balloon when de-indexed
      if (m.vertexColors && (!vc || (c.geometry.index ? c.geometry.index.count : vc.count) > 3000)) continue;
      if (m.isMeshToonMaterial && !m.transparent && !(m.emissive && m.emissive.getHex())) kind = 't' + m.side;
      else if (m.isMeshBasicMaterial && !m.transparent && !m.wireframe) kind = 'b';
      if (!kind) continue;
      c.updateMatrix();
      let geo = (c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone()); geo.applyMatrix4(c.matrix);
      const vcol = vc ? geo.attributes.color : null; // vertex colours survive toNonIndexed/clone
      for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
      const n = geo.attributes.position.count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const f = vcol ? [vcol.getX(i), vcol.getY(i), vcol.getZ(i)] : [1, 1, 1]; col[i * 3] = m.color.r * f[0]; col[i * 3 + 1] = m.color.g * f[1]; col[i * 3 + 2] = m.color.b * f[2]; }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      (buckets[kind] ||= { geos: [], ol: {} }).geos.push(geo);
      const o = c.children.find((x) => x.userData.isOutline);
      if (o) { const w = o.material.uniforms.w.value; (buckets[kind].ol[w] ||= []).push(geo); }
      g.remove(c);
    }
    for (const [kind, b] of Object.entries(buckets)) {
      const merged = mergeGeos(b.geos);
      const mm = new THREE.Mesh(merged, kind === 'b' ? bakedBasic : bakedToon(+kind.slice(1)));
      mm.castShadow = kind !== 'b'; mm.receiveShadow = true; g.add(mm);
      for (const [w, gs] of Object.entries(b.ol)) {
        const om = new THREE.Mesh(gs.length === b.geos.length ? merged : mergeGeos(gs), +w === 0.012 ? outlineMat : outlineMat.clone());
        if (+w !== 0.012) om.material.uniforms.w.value = +w; om.userData.isOutline = true; g.add(om);
      }
    }
  }
  return root;
}

// ---------- contact shadow ----------
const blobTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,0.75)'); g.addColorStop(0.5, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t; })();
const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
export function makeBlob(r) { const m = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.scale.set(r * 2, 1, r * 2); m.renderOrder = 2; m.userData.r = r; return m; }
