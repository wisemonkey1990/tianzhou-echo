// 天轴回响 — original open-world adventure. All content original.
// ---------- the wider world (stage 2): twelve more trials, 云阙列岛, chasms, fortified camps, 星籽 ----------
// Data lives in sim/atlas.js. Nothing here is built at load except map markers: each piece is a zone
// (world/zones.js) built when the hero comes near and dropped again when they leave.
import * as THREE from 'three';
import { mesh, outline, toon } from '../render/models.js';
import { fn, lerp } from '../core/util.js';
import { P, Q } from '../core/state.js';
import { toast } from '../core/hud.js';
import { emit } from '../core/particles.js';
import { audio } from '../core/audio.js';
import { groundAt } from './colliders.js';
import { STONE, STONE2, WOOD } from './structures.js';
import { markers } from './poi.js';
import { addZone, dropZone, updateZones, zones } from './zones.js';
import { addSquad, spawnEnemy } from '../combat/enemies.js';
import { CHASMS, FORTS, NEW_SHRINES, SEEDS, SKY_ISLES, SKY_TOWER, seedReward } from '../sim/atlas.js';

Object.assign(fn, { hitRocks, onSquadCleared });
// a small seeded random, so a zone looks the same every time it is built
function rng(seed) { let a = 0; for (const ch of String(seed)) a = (a * 31 + ch.charCodeAt(0)) | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const live = { chests: [], seeds: [], rocks: [] }; // what built zones put out that needs a per-frame look
const forget = (k) => { for (const key of Object.keys(live)) live[key] = live[key].filter((o) => o.kit !== k); };

// ---------- trials: the doorway outside ----------
const STUB = { material: { color: { set() {} } }, rotation: {}, position: {} }; // stands in for gem / portal while the doorway isn't built
const DONE = 0xffd36b, OPEN = 0x9fffd0;
const MINI_MAT = toon(0x4a5a52), MINI_TRIM = new THREE.MeshBasicMaterial({ color: OPEN });
function shrineDoor(k, s, x, y, z) {
  const g = new THREE.Group(); g.position.set(x, y, z); k.add(g);
  const base = mesh(new THREE.CylinderGeometry(5.5, 6.2, 0.8, 6), STONE2); base.position.y = 0.2; g.add(base); k.cyl(x, z, 5.6, y - 1, y + 0.6);
  for (const sx of [-1, 1]) {
    const p = mesh(new THREE.BoxGeometry(1.1, 7, 1.1), MINI_MAT); p.position.set(sx * 2.4, 4, 0); g.add(p); k.box(x + sx * 2.4, y, z, 1.1, 7.5, 1.1);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.15, 6, 0.15), MINI_TRIM); tl.position.set(sx * 2.4, 4, 0.58); g.add(tl);
  }
  const arch = mesh(new THREE.BoxGeometry(6.2, 1, 1.4), MINI_MAT); arch.position.y = 8; g.add(arch);
  const col = Q.shrines[s.id] ? DONE : OPEN;
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(1.1), k.mat(new THREE.MeshBasicMaterial({ color: col }))); gem.name = 'gem'; gem.position.y = 10.2; g.add(gem);
  const portal = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 6.4), k.mat(new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.35, side: THREE.DoubleSide }))); portal.position.y = 3.8; g.add(portal);
  s.gem = gem; s.portal = portal;
  k.inter({ pos: new THREE.Vector3(x, y, z), r: 3.4, label: '进入回响小试 · ' + s.name, act: () => fn.enterShrine(s) });
}
for (const s of NEW_SHRINES) {
  s.gem = s.portal = STUB; s.beam = { visible: false };
  const isl = s.sky && SKY_ISLES.find((i) => i.id === s.sky);
  s.y = isl ? isl.y : groundAt(s.x, s.z, 999).h;
  markers.push({ x: s.x, z: s.z, label: s.name, type: 'shrine', s });
  if (!isl) addZone({ id: 'shrine' + s.id, x: s.x, z: s.z, r: 110, build: (k) => shrineDoor(k, s, s.x, s.y, s.z), drop: () => { s.gem = s.portal = STUB; } });
}

// ---------- chests (string ids in Q.opened, so they never clash with the first islands' chests) ----------
function chest(k, x, y, z, id, loot, cond) {
  const g = new THREE.Group(); g.position.set(x, y, z); k.add(g);
  const b = outline(mesh(new THREE.BoxGeometry(1.4, 0.8, 0.9), toon(0x7a4a2a)), 1.05); b.position.y = 0.4; g.add(b);
  const lid = new THREE.Group(); lid.position.set(0, 0.8, -0.45); g.add(lid);
  const l = outline(mesh(new THREE.BoxGeometry(1.45, 0.35, 0.95), toon(0xc9963b)), 1.05); l.position.set(0, 0.17, 0.45); lid.add(l);
  k.box(x, y, z, 1.4, 0.8, 0.9);
  const c = { x, y, z, loot, lid, id, open: Q.opened.includes(id), kit: k };
  lid.rotation.x = c.open ? -1.9 : 0; live.chests.push(c);
  k.inter({ pos: new THREE.Vector3(x, y, z), r: 2.2, label: '打开宝箱', cond: () => !c.open && (!cond || cond()), act: () => fn.openChest(c) });
  return c;
}

// ---------- 星籽 ----------
const SEED_GEO = new THREE.OctahedronGeometry(0.34), GLOW_GEO = new THREE.SphereGeometry(0.25, 8, 6), SEED_MAT = new THREE.MeshBasicMaterial({ color: 0xe8ff7a });
const MOSS = toon(0x6f8a4a), GLOWSTONE = toon(0x3a3550);
function seedGot(id) { return !!Q.seedGot[id]; }
function seedOrb(k, sd, x, y, z, reach = 1.5) {
  const m = new THREE.Mesh(SEED_GEO, SEED_MAT); m.name = 'seed'; m.userData.shared = true; m.position.set(x, y, z); k.add(m);
  const o = { id: sd.id, m, x, y, z, reach, kit: k, hidden: false }; live.seeds.push(o); return o;
}
function collectSeed(o) {
  if (Q.seedGot[o.id]) return;
  Q.seedGot[o.id] = true; Q.seeds = Object.keys(Q.seedGot).length; o.m.visible = false; o.done = true;
  audio.sfx('chest'); emit(o.m.position.clone(), 24, 0xe8ff7a, 4, 0.8, 0.4, -1);
  toast(`找到了星籽（${Q.seeds} / ${SEEDS.length}）`);
  const r = seedReward(Q.seeds);
  if (r) { if (r.maxHp) { P.maxHp += r.maxHp; P.hp = P.maxHp; } if (r.maxSt) { P.maxSt += r.maxSt; P.st = P.maxSt; } setTimeout(() => toast(r.text), 900); }
  fn.saveGame();
}
// a seed in the world: on a stone stack, inside a mossy rock, in a ring between islands, on an island's edge,
// or by a glowing stone in the dark layer (x, y, z given for the last three)
function seedAt(k, sd, x, y, z) {
  const R = rng(sd.id), got = seedGot(sd.id);
  if (sd.kind === 'stack') {
    let h = 0; const n = 3 + Math.floor(R() * 2);
    for (let i = 0; i < n; i++) { const w = 3.2 - i * 0.55, hh = 1.6 + R() * 1.4; const m = k.mesh(new THREE.BoxGeometry(w, hh, w), i % 2 ? STONE2 : STONE, x + (R() - 0.5) * 0.6, y + h + hh / 2, z + (R() - 0.5) * 0.6); m.rotation.y = R() * 3; k.box(x, y + h, z, w * 0.9, hh, w * 0.9); h += hh; }
    if (!got) seedOrb(k, sd, x, y + h + 0.6, z);
  } else if (sd.kind === 'rock') {
    if (got) return;
    const m = k.mesh(new THREE.IcosahedronGeometry(1.3, 0), MOSS, x, y + 0.9, z); m.name = 'rock'; m.scale.set(1, 0.8, 1.1);
    const col = k.cyl(x, z, 1.2, y, y + 1.9);
    const o = seedOrb(k, sd, x, y + 0.7, z); o.hidden = true; o.m.visible = false;
    live.rocks.push({ x, y, z, r: 1.4, hp: 2, kit: k, brk() { m.visible = false; col.dead = true; o.hidden = false; o.m.visible = true; emit(m.position.clone(), 18, 0x8a8a70, 4, 0.7, 0.3, 6); audio.sfx('shatter'); } });
  } else if (sd.kind === 'ring') {
    const isl = (id) => SKY_ISLES.find((i) => i.id === id), a = isl(sd.from), b = isl(sd.to);
    const t = new THREE.Mesh(new THREE.TorusGeometry(3, 0.28, 8, 28), k.mat(new THREE.MeshBasicMaterial({ color: got ? 0x6a7a5a : 0xe8ff7a })));
    t.name = 'ring'; t.position.set(x, y, z); t.rotation.y = Math.atan2(b.x - a.x, b.z - a.z); k.add(t);
    if (!got) seedOrb(k, sd, x, y, z, 3);
  } else if (sd.kind === 'perch') {
    k.mesh(new THREE.CylinderGeometry(0.9, 1.1, 0.8, 7), STONE2, x, y + 0.4, z); k.cyl(x, z, 1, y, y + 0.8);
    if (!got) seedOrb(k, sd, x, y + 1.4, z);
  } else if (sd.kind === 'dark') {
    k.mesh(new THREE.DodecahedronGeometry(1.1, 0), GLOWSTONE, x, y + 0.8, z); k.cyl(x, z, 1, y, y + 1.6);
    const glow = new THREE.Mesh(GLOW_GEO, SEED_MAT); glow.name = 'glow'; glow.userData.shared = true; glow.position.set(x, y + 1.9, z); k.add(glow);
    if (!got) seedOrb(k, sd, x + 1.4, y + 0.6, z);
  }
}
for (const sd of SEEDS) if (sd.kind === 'stack' || sd.kind === 'rock') {
  const y = groundAt(sd.x, sd.z, 999).h;
  addZone({ id: 'seed-' + sd.id, x: sd.x, z: sd.z, r: 50, build: (k) => seedAt(k, sd, sd.x, y, sd.z), drop: forget });
}
// melee swings at seed rocks (and the dark layer's crystals): two hits break one
function hitRocks(pos, fx, fz) {
  let hit = false;
  for (const r of live.rocks) {
    if (r.hp <= 0) continue;
    const dx = r.x - pos.x, dz = r.z - pos.z, d = Math.hypot(dx, dz);
    if (d < 2.2 + r.r && Math.abs(r.y - pos.y) < 2.5 && (dx * fx + dz * fz) / (d || 1) > -0.1) { hit = true; r.hp--; audio.sfx('hit'); if (r.hp <= 0) r.brk(); }
  }
  return hit;
}

// ---------- 云阙列岛 ----------
const ISLE_GRASS = toon(0x8fc866), ISLE_DIRT = toon(0x9c7b52), ISLE_ROCK = toon(0x8b7a66), LEAF = toon(0x5d9e3d);
const VENT = toon(0x7fd9b0, { emissive: 0x2a6a50 });
function skyIsland(k, isl) {
  const { x, y, z, r } = isl, R = rng(isl.id);
  k.mesh(new THREE.CylinderGeometry(r, r * 0.96, 2.4, 24), ISLE_GRASS, x, y - 1.2, z);
  const ug = new THREE.ConeGeometry(r * 0.97, r * 1.25, 16, 3); ug.rotateX(Math.PI);
  k.mesh(ug, ISLE_ROCK, x, y - 2.4 - r * 0.625, z);
  k.mesh(new THREE.CylinderGeometry(r * 0.985, r * 0.97, 1.2, 24), ISLE_DIRT, x, y - 2.6, z);
  k.cyl(x, z, r * 0.98, y - 4, y);
  const shrine = NEW_SHRINES.find((s) => s.sky === isl.id);
  for (let i = 0; i < r / 3; i++) {
    const a = R() * 6.28, d = (0.3 + R() * 0.5) * r, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    if (shrine && d < r * 0.55) continue;
    if (R() < 0.6) { k.mesh(new THREE.IcosahedronGeometry(1.6, 1), LEAF, px, y + 3.4, pz); k.mesh(new THREE.CylinderGeometry(0.25, 0.35, 3, 6), WOOD, px, y + 1.5, pz); k.cyl(px, pz, 0.4, y, y + 3, { climb: false, noStand: true }); }
    else { const h = 2 + R() * 3; k.mesh(new THREE.BoxGeometry(1.2, h, 1.2), STONE, px, y + h / 2, pz).rotation.y = R(); k.box(px, y, pz, 1.2, h, 1.2); }
  }
  if (isl.vent) {
    const ring = k.mesh(new THREE.TorusGeometry(2.6, 0.3, 6, 20), VENT, x - r * 0.45, y + 0.3, z); ring.rotation.x = Math.PI / 2;
    k.draft(x - r * 0.45, z, 2.4, isl.vent, y + 0.2);
  }
  if (isl.chest) chest(k, x + r * 0.4, y, z + 2, 'sky-' + isl.id, isl.chest);
  if (shrine) shrineDoor(k, shrine, x, y, z);
  for (const sd of SEEDS) {
    if (sd.kind === 'perch' && sd.isle === isl.id) seedAt(k, sd, x + Math.cos(sd.ax) * (r - 1.6), y, z + Math.sin(sd.ax) * (r - 1.6));
    if (sd.kind === 'ring' && sd.from === isl.id) seedAt(k, sd, sd.x, sd.y, sd.z);
  }
}
for (const isl of SKY_ISLES) {
  const shrine = NEW_SHRINES.find((s) => s.sky === isl.id);
  addZone({ id: 'isle-' + isl.id, x: isl.x, z: isl.z, r: 240, bake: true, build: (k) => skyIsland(k, isl), drop: (k) => { forget(k); if (shrine) shrine.gem = shrine.portal = STUB; } });
}
// the wind tower that lifts you up to the chain
{
  const t = SKY_TOWER, y = groundAt(t.x, t.z, 999).h;
  markers.push({ x: t.x, z: t.z, label: t.name, type: 'tower' });
  addZone({ id: 'skytower', x: t.x, z: t.z, r: 200, bake: true, build: (k) => {
    k.mesh(new THREE.CylinderGeometry(6, 6, 0.9, 16), STONE, t.x, y - 0.05, t.z); k.cyl(t.x, t.z, 6, y - 0.5, y + 0.4);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, px = t.x + Math.cos(a) * 5.4, pz = t.z + Math.sin(a) * 5.4; k.mesh(new THREE.CylinderGeometry(0.5, 0.5, 7, 6), STONE2, px, y + 3.5, pz); k.cyl(px, pz, 0.5, y, y + 7); }
    const ring = k.mesh(new THREE.TorusGeometry(5.6, 0.35, 6, 24), VENT, t.x, y + 7.2, t.z); ring.rotation.x = Math.PI / 2;
    k.draft(t.x, t.z, 3.6, t.top, y + 0.4);
  } });
}

// ---------- chasms down to the dark layer ----------
const HOLE = new THREE.MeshBasicMaterial({ color: 0x030206 }), LIP = toon(0x5a4a5e);
for (const c of CHASMS) {
  c.y = groundAt(c.x, c.z, 999).h;
  markers.push({ x: c.x, z: c.z, label: c.name, type: 'chasm' });
  addZone({ id: 'chasm-' + c.id, x: c.x, z: c.z, r: 120, build: (k) => {
    const hole = new THREE.Mesh(new THREE.CircleGeometry(5.5, 20), HOLE); hole.rotation.x = -Math.PI / 2; hole.position.set(c.x, c.y + 0.08, c.z); hole.name = 'hole'; k.add(hole);
    const R = rng(c.id);
    for (let i = 0; i < 11; i++) { const a = (i / 11) * Math.PI * 2 + R() * 0.3, d = 6 + R() * 1.5, px = c.x + Math.cos(a) * d, pz = c.z + Math.sin(a) * d, h = 0.8 + R() * 2.2; const m = k.mesh(new THREE.DodecahedronGeometry(1 + R() * 0.6, 0), LIP, px, c.y + h * 0.3, pz); m.scale.y = h; m.rotation.y = R() * 3; }
    k.inter({ pos: new THREE.Vector3(c.x, c.y, c.z), r: 6.5, label: '跃入地裂 · ' + c.name, act: () => fn.enterDark?.(c) });
  } });
}

// ---------- fortified camps ----------
const TENT = toon(0x8a6a4a), TENT2 = toon(0x6a5a7a);
function onSquadCleared(sq) {
  const f = sq.fort; if (!f || Q.camps[f.id]) return;
  Q.camps[f.id] = true; audio.sfx('fanfare'); toast(`攻下了「${f.name}」！营中的宝箱可以打开了`); fn.saveGame();
}
function fort(k, f) {
  const y0 = groundAt(f.x, f.z, 999).h, R = rng(f.id);
  // palisade: a ring of sharpened logs with a gap to the south
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2; if (Math.abs(a - Math.PI / 2) < 0.38) continue;
    const px = f.x + Math.cos(a) * 15, pz = f.z + Math.sin(a) * 15, y = groundAt(px, pz, 999).h, h = 3.4 + R() * 0.8;
    k.mesh(new THREE.CylinderGeometry(0.42, 0.48, h, 6), WOOD, px, y + h / 2 - 0.3, pz); k.mesh(new THREE.ConeGeometry(0.42, 0.8, 6), WOOD, px, y + h - 0.3 + 0.4, pz);
    k.cyl(px, pz, 0.5, y - 0.5, y + h - 0.3);
  }
  for (const [dx, dz, m] of [[-6, -5, TENT], [5, -7, TENT2]]) { const y = groundAt(f.x + dx, f.z + dz, 999).h; k.mesh(new THREE.ConeGeometry(3, 3.4, 4), m, f.x + dx, y + 1.7, f.z + dz).rotation.y = Math.PI / 4; k.cyl(f.x + dx, f.z + dz, 2, y, y + 2.6); }
  // watchtower: four posts and a platform the archer stands on
  const tx = f.x + 9, tz = f.z - 6, ty = groundAt(tx, tz, 999).h;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { k.mesh(new THREE.BoxGeometry(0.35, 7, 0.35), WOOD, tx + sx * 1.4, ty + 3.5, tz + sz * 1.4); k.box(tx + sx * 1.4, ty, tz + sz * 1.4, 0.4, 7, 0.4); }
  k.mesh(new THREE.BoxGeometry(3.6, 0.3, 3.6), WOOD, tx, ty + 7.05, tz); k.box(tx, ty + 6.9, tz, 3.6, 0.3, 3.6);
  k.mesh(new THREE.ConeGeometry(2.6, 1.6, 4), TENT, tx, ty + 9.6, tz).rotation.y = Math.PI / 4;
  // a crate stack to climb the tower from
  for (const [dx, h] of [[2.6, 1.2], [3.4, 2.6]]) { k.mesh(new THREE.BoxGeometry(1.4, h, 1.4), WOOD, tx + dx, ty + h / 2, tz + 1); k.box(tx + dx, ty, tz + 1, 1.4, h, 1.4); }
  chest(k, f.x, y0, f.z, 'camp-' + f.id, f.loot, () => !!Q.camps[f.id]);
  // the squad comes once a session; a cleared camp stays quiet
  if (!f.spawned && !Q.camps[f.id]) {
    f.spawned = true;
    const ms = f.squad.map((t, i) => { const a = (i / f.squad.length) * Math.PI * 2, px = f.x + Math.cos(a) * 6, pz = f.z + 3 + Math.sin(a) * 5; return spawnEnemy(t, px, pz); });
    const lead = ms.find((e) => e.type === 'brute') || ms[0];
    lead.m.scale.multiplyScalar(1.25); lead.hp = lead.maxHp = Math.round(lead.maxHp * 1.5);
    const arch = spawnEnemy(f.tower, tx, tz, ty + 7.2); arch.post = true;
    const sq = addSquad([...ms, arch], lead); sq.fort = f;
  }
}
for (const f of FORTS) {
  markers.push({ x: f.x, z: f.z, label: f.name, type: 'camp', id: f.id });
  addZone({ id: 'fort-' + f.id, x: f.x, z: f.z, r: 140, bake: true, build: (k) => fort(k, f), drop: forget });
}

// ---------- per frame ----------
function updateFrontier(dt, tt) {
  updateZones(dt);
  for (const s of NEW_SHRINES) if (s.gem !== STUB) { s.gem.rotation.y = tt; s.gem.position.y = 10.2 + Math.sin(tt * 1.5 + s.id) * 0.3; if (s.orb) s.orb.rotation.y = tt; }
  for (const c of live.chests) c.lid.rotation.x = lerp(c.lid.rotation.x, c.open ? -1.9 : 0, 0.1);
  const hx = P.pos.x, hy = P.pos.y + 0.9, hz = P.pos.z;
  for (const o of live.seeds) {
    if (o.done || o.hidden) continue;
    o.m.rotation.y = tt * 2; o.m.position.y = o.y + Math.sin(tt * 2.4 + o.x) * 0.15;
    if (Math.abs(o.x - hx) < o.reach + 1 && Math.abs(o.z - hz) < o.reach + 1 && Math.hypot(o.x - hx, o.y - hy, o.z - hz) < o.reach) collectSeed(o);
  }
}
// drop every zone of a layer (leaving the dark layer drops its floor)
function dropLayer(layer) { for (const z of zones) if (z.layer === layer && z.built) dropZone(z); }

export { seedAt, forget, chest, rng, live, updateFrontier, dropLayer };
