// 天轴回响 — original open-world adventure. All content original.
// ---------- stage 3: the 地脉之章 arc, side quests, companions and two new bosses ----------
// Story data and rules live in sim/story.js. Here: the three new people (built near the hero only, like
// stage 2's zones, so the world at load and the start view stay as they were), the bell shards on the sky
// islands, 岩冠巨像 on the surface and 渊瞳 in the dark layer (enemies with their own AI, see combat/enemies.js
// e.ai), and the companions 砾 and 翎 who follow the hero, chip at foes and have one skill each (G / 「灵」).
import * as THREE from 'three';
import { ClipBlend, buildSkinned } from '../render/skinned.js';
import { bake, buildBrute, mesh, outline, toon } from '../render/models.js';
import { $, S, angDiff, fn, lerp, rand } from '../core/util.js';
import { addBlob, scene } from '../core/renderer.js';
import { P, Q, dlg } from '../core/state.js';
import { toast } from '../core/hud.js';
import { emit } from '../core/particles.js';
import { audio } from '../core/audio.js';
import { groundAt, pushOut } from '../world/colliders.js';
import { markers } from '../world/poi.js';
import { hitBreakables } from '../world/breakables.js';
import { updraft, updrafts } from '../world/updrafts.js';
import { addZone } from '../world/zones.js';
import { DARK } from '../world/darklayer.js';
import { act } from '../player/input.js';
import { cam } from '../player/camera.js';
import { hurt } from '../player/locomotion.js';
import { damageEnemy, enemies, enemyShoot, spawnEnemy } from '../combat/enemies.js';
import { boss as crownBoss } from '../combat/boss.js';
import { npcs, say } from './npc.js';
import { DARK_OX, SKY_ISLES } from '../sim/atlas.js';
import { ABYSS, ARC, BELL_SHARDS, BOSSES, BOUNTY, COLOSSUS, COMPANIONS, STORY_NPCS, abyssEyeOpen, arcTalk, bellTalk, bossMove, bossReady, bountyTalk, colossusMul, followPoint, nextCompanion, pickTarget } from '../sim/story.js';

Object.assign(fn, { bossMesh, sideText, sideLog, sideBind, sideTarget, compSkill });
const lit = () => Q.roots.filter(Boolean).length;
const campsTaken = () => Object.values(Q.camps).filter(Boolean).length;
const bellFound = () => BELL_SHARDS.filter((b) => Q.bellGot[b.id]).length;
const saveSoon = () => fn.saveGame?.();
function reward(L) {
  if (L.weapon) fn.giveWeapon(L.weapon);
  if (L.cryst) { P.inv.cryst += L.cryst; toast(`获得 雾晶 ×${L.cryst}`); }
  if (L.maxHp) { P.maxHp += L.maxHp; P.hp = P.maxHp; setTimeout(() => toast('生命上限 +1'), 900); }
  audio.sfx('fanfare');
}

// ---------- people ----------
const people = {};
function person(def, talk) {
  const y = groundAt(def.x, def.z, 999).h, pos = new THREE.Vector3(def.x, y, def.z);
  const n = { name: def.name, pos, talk, g: null, h: null, blend: null, ph: rand() * 10, zone: null };
  markers.push({ x: def.x, z: def.z, label: def.name, type: 'npc' });
  n.zone = addZone({ id: 'npc-' + def.id, x: def.x, z: def.z, r: 60,
    build: (k) => {
      if (!n.g) { // made once, then kept: only added to and taken out of the scene
        n.h = buildSkinned({ scarf: !!def.look.accent, ...def.look }); n.g = n.h.root; n.g.position.copy(pos);
        if (def.look.cane) { const cn = mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.95, 8), toon(0x6b4a2e)); cn.position.set(0, -0.4, 0.04); n.h.bones.handR.add(cn); }
        n.blend = new ClipBlend(n.h); addBlob(() => n.pos, 0.4, () => !!n.zone.built);
      }
      scene.add(n.g); npcs.push(n);
      k.cyl(def.x, def.z, 0.38, y, y + 1.7, { climb: false, noStand: true, noCam: true });
      k.inter({ pos, r: 2.8, label: '与' + def.name + '交谈', act: () => { n.g.lookAt(P.pos.x, y, P.pos.z); n.g.rotateY(Math.PI); talk(); } });
    },
    drop: () => { scene.remove(n.g); const i = npcs.indexOf(n); if (i >= 0) npcs.splice(i, 1); },
  });
  people[def.id] = n; return n;
}
const NPC = Object.fromEntries(STORY_NPCS.map((d) => [d.id, d]));
const YAN = NPC.yan.name, MING = NPC.ming.name, TIE = NPC.tie.name;

// 砚秋: the 地脉之章
person(NPC.yan, () => {
  const a = Q.arc;
  if (a === 0) say([
    { n: YAN, t: '别靠地裂太近！……啊，抱歉。我叫砚秋，在这里记录地脉的起伏。' },
    { n: YAN, t: '天轴崩裂那夜，地底的萤根一盏接一盏地熄了。没有它们，地下的黑暗就会顺着地裂往上爬。' },
    { n: YAN, t: '更糟的是，暗层深处有一只「渊瞳」，它在吸萤根的光。你能先帮我唤醒三处萤根吗？', c: [
      ['交给我', () => { Q.arc = arcTalk(0, lit()); toast('新任务：地脉之章——唤醒三处萤根'); saveSoon(); }],
      ['以后再说', () => {}],
    ] },
  ]);
  else if (a === 1) {
    if (lit() >= ARC.roots) say([
      { n: YAN, t: `${lit()} 处萤根都亮了，地脉的脉搏稳了不少。现在能看清了——渊瞳藏在暗层西南的空洞里。` },
      { n: YAN, t: '这个小家伙叫砾，是萤根旁长出来的石灵。它认得暗层的路，让它跟着你吧。' },
    ], () => { Q.arc = arcTalk(1, lit()); joinCompanion('li'); toast('新任务：地脉之章——击败暗层深处的渊瞳'); saveSoon(); });
    else say([{ n: YAN, t: `已经亮了 ${lit()} 处萤根，还差 ${ARC.roots - lit()} 处。从任意地裂跳下去，萤根就在地裂正下方。` }]);
  } else if (a === 2) say([{ n: YAN, t: '渊瞳在暗层的西南空洞——大概在天轴遗址往西一些的正下方。它睁眼的时候，用箭射它的眼睛！' }]);
  else if (a === 3) say([
    { n: YAN, t: '你真的做到了……我在地面上都感觉到了，地脉像松了一口气。' },
    { n: YAN, t: '这把短刃是用萤根的芯削的，收下吧。还有这颗萤根的种子，它会让你的心更强健。' },
  ], () => { Q.arc = arcTalk(3, lit()); reward({ weapon: 'rootlight', maxHp: 4 }); saveSoon();
    setTimeout(() => fn.story(['萤根的光顺着地脉一路传开，地裂边缘长出了细小的发光苔藓。', '砚秋在笔记的最后一页写道：「地底并非只有黑暗。」', '—— 地脉之章 完 ——'], () => toast('地脉之章完成')), 1200); });
  else say([{ n: YAN, t: `还有 ${8 - lit()} 处萤根没亮。不急，地脉会等你的。` }]);
});

// 铁弦: the camp bounty and 岩冠巨像
person(NPC.tie, () => {
  const b = Q.side.bounty;
  if (b === 0) say([
    { n: TIE, t: '站住，旅人。我是晨钟村的守卫铁弦。四周的营寨越来越多，雾傀都学会结队了。' },
    { n: TIE, t: `帮我拔掉 ${BOUNTY.camps} 处营寨，我付你赏金。`, c: [
      ['接下悬赏', () => { Q.side.bounty = bountyTalk(0, campsTaken()); toast(`新任务：营寨悬赏——攻下 ${BOUNTY.camps} 处营寨`); saveSoon(); }],
      ['下次吧', () => {}],
    ] },
  ]);
  else if (b === 1) {
    if (campsTaken() >= BOUNTY.camps) say([
      { n: TIE, t: '干得漂亮！不过……营寨一倒，西边苔谷里的「岩冠巨像」就醒了。那些雾傀一直在供着它。' },
      { n: TIE, t: '它浑身是石头，砍上去跟砍山一样。但它头顶那块发光的晶冠是软肋——用箭射它！' },
    ], () => { Q.side.bounty = bountyTalk(1, campsTaken()); toast('新任务：营寨悬赏——击败苔谷的岩冠巨像'); saveSoon(); });
    else say([{ n: TIE, t: `已经攻下 ${campsTaken()} 处了，还差 ${BOUNTY.camps - campsTaken()} 处。地图上的 ⚑ 就是营寨。` }]);
  } else if (b === 2) say([{ n: TIE, t: '岩冠巨像在西边的苔谷，苔林营寨再往西北一点。射它的晶冠，它跪下的时候再砍！' }]);
  else if (b === 3) say([{ n: TIE, t: '巨像倒了？！好家伙。这是说好的赏金，还有用它的晶冠打的剑——你比我更配得上它。' }], () => { Q.side.bounty = bountyTalk(3, campsTaken()); reward(BOUNTY.reward); saveSoon(); });
  else say([{ n: TIE, t: '最近路上太平多了。有空来村口喝碗茶。' }]);
});

// 鸣姨: the bell shards and 翎
person(NPC.ming, () => {
  const s = Q.side.bell, f = bellFound();
  if (s === 0) say([
    { n: MING, t: '这座风塔顶上原本挂着一口风铃钟。天轴崩裂时，钟碎成了三片，被风卷到了云阙的浮岛上。' },
    { n: MING, t: '钟里住着一只风灵，叫翎。钟碎了，它就回不来了……你能帮我把钟片找回来吗？', c: [
      ['我去找', () => { Q.side.bell = bellTalk(0, f); toast('新任务：云阙钟片——找回三块钟片'); saveSoon(); }],
      ['下次吧', () => {}],
    ] },
  ]);
  else if (s === 1 && f < BELL_SHARDS.length) say([{ n: MING, t: `已经找到 ${f} 片了。乘风塔上去，钟片会在浮岛上发着金光。` }]);
  else if (s < 3) say([
    { n: MING, t: '三片都在这儿了！听——钟在响。' },
    { n: MING, t: '翎回来了。它说想跟着你去看看天空以外的地方。带上它吧，它会帮你乘风。' },
  ], () => { Q.side.bell = bellTalk(bellTalk(s, f), f); joinCompanion('ling'); reward({ cryst: 5 }); saveSoon(); });
  else say([{ n: MING, t: '风铃钟又会唱歌了。翎还好吗？' }]);
});

// ---------- bell shards on the sky islands ----------
const SHARD_GEO = new THREE.TorusGeometry(0.55, 0.16, 6, 12, Math.PI * 1.3), SHARD_MAT = new THREE.MeshBasicMaterial({ color: 0xffd36b });
const shards = [];
for (const b of BELL_SHARDS) {
  const isl = SKY_ISLES.find((i) => i.id === b.isle), x = isl.x + b.dx, z = isl.z + b.dz, y = isl.y + 1.3;
  addZone({ id: 'bell-' + b.id, x, z, r: 240,
    build: (k) => { const m = k.mesh(SHARD_GEO, SHARD_MAT, x, y, z, k.g, false); m.userData.shared = true; shards.push({ b, m, x, y, z }); },
    drop: () => { for (let i = shards.length - 1; i >= 0; i--) if (shards[i].b === b) shards.splice(i, 1); } });
}
function takeShard(s) {
  Q.bellGot[s.b.id] = true; s.m.visible = false; audio.sfx('chest'); emit(s.m.position.clone(), 30, 0xffd36b, 4, 0.8, 0.4, -1);
  const f = bellFound();
  toast(Q.side.bell ? `找到了钟片（${f} / ${BELL_SHARDS.length}）` : `捡到一块钟片（${f} / ${BELL_SHARDS.length}）——云阙风塔下也许有人在找它`); saveSoon();
}

// ---------- bosses ----------
const STONE = toon(0x8a8478), CROWN_MAT = new THREE.MeshBasicMaterial({ color: 0x9fe0ff }), VOID = toon(0x1c1626), EYE_MAT = new THREE.MeshBasicMaterial({ color: 0xffb030 });
function bossMesh(type) {
  if (type === 'colossus') {
    const w = new THREE.Group(), b = buildBrute(); bake(b, [b.userData.eye]); b.scale.setScalar(2.1); w.add(b);
    const crown = new THREE.Group(); crown.position.y = 5.4; w.add(crown);
    for (let i = 0; i < 5; i++) { const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), CROWN_MAT); c.scale.y = 2; const a = i / 5 * Math.PI * 2; c.position.set(Math.cos(a) * 0.6, 0.3, Math.sin(a) * 0.6); c.rotation.z = Math.cos(a) * 0.4; crown.add(c); }
    w.userData = { body: b, crown, eye: b.userData.eye }; return w;
  }
  if (type === 'abyss') {
    const w = new THREE.Group(), core = new THREE.Group(); w.add(core);
    core.add(outline(mesh(new THREE.IcosahedronGeometry(2.4, 1), VOID), 1.04));
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.95, 16, 12), EYE_MAT); eye.position.z = -2.05; core.add(eye);
    const ring = new THREE.Group(); w.add(ring);
    for (let i = 0; i < 6; i++) { const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), CROWN_MAT); const a = i / 6 * Math.PI * 2; s.position.set(Math.cos(a) * 4.2, 0, Math.sin(a) * 4.2); ring.add(s); }
    w.userData = { core, eye, ring }; return w;
  }
  return null;
}
const bossOf = {}; // id -> enemy
let bossOn = null;
const bar = () => $('#bossbar');
function showBar(id) { const B = bar(); B.firstChild.nodeValue = BOSSES[id].name; B.classList.remove('hide'); audio.mood = 'boss'; }
function hideBar() { bar().classList.add('hide'); if (audio.mood === 'boss' && !crownBoss.active) audio.mood = null; }
function bossHome(id) { const d = BOSSES[id]; return id === 'abyss' ? new THREE.Vector3(DARK_OX + d.x, 0, d.z) : new THREE.Vector3(d.x, groundAt(d.x, d.z, 999).h, d.z); }
function wakeBoss(id) {
  let e = bossOf[id]; const h = bossHome(id);
  if (!e) {
    e = bossOf[id] = spawnEnemy(id, h.x, h.z, id === 'abyss' ? 6 : h.y, h.clone());
    e.noRespawn = true; e.bossId = id; e.ai = id === 'abyss' ? abyssAI : colossusAI;
    if (id === 'abyss') e.shrine = DARK;
    e.onDeath = () => bossDown(id);
    e.dmgMul = id === 'abyss' ? (x) => (x.stun > 0 ? 1.4 : 0.3) : (x) => colossusMul(x.kneel > 0);
    e.onArrow = id === 'abyss' ? abyssArrow : colossusArrow;
  }
  e.alive = true; e.m.visible = true; e.hp = e.maxHp; e.pos.copy(h); if (id === 'abyss') e.pos.y = 6;
  e.t = 0; e.atkT = 2.5; e.move = null; e.mt = 0; e.stun = 0; e.kneel = 0; e.vel.set(0, 0, 0); e.minions = e.minions || [];
  bossOn = id; showBar(id); audio.sfx('alert'); cam.shake = 0.4;
  toast(`${BOSSES[id].name.split(' · ')[0]}出现了！`);
  if (id === 'abyss') { S.darkMin = 70; if (!Q.bossDown.abyssIntro) { Q.bossDown.abyssIntro = 1; say([{ n: '萤', t: '那只眼睛就是渊瞳！它睁眼的时候射它，掉下来就狠狠打！' }]); } }
}
function sleepBoss(id) {
  const e = bossOf[id]; if (e) { e.alive = false; e.m.visible = false; e.deadT = 0; for (const m of e.minions) if (m.alive) { m.alive = false; m.m.visible = false; } }
  bossOn = null; hideBar(); if (id === 'abyss') S.darkMin = 0;
}
function bossDown(id) {
  Q.bossDown[id] = true; bossOn = null; hideBar(); if (id === 'abyss') S.darkMin = 0;
  const e = bossOf[id]; for (const m of e.minions) if (m.alive) { m.hp = 0; m.alive = false; m.m.visible = false; }
  for (let i = 0; i < 5; i++) setTimeout(() => emit(e.pos.clone().setY(e.pos.y + 2), 50, [0xffd36b, 0x9fe0ff, 0xffffff][i % 3], 10, 1.4, 0.7, 1, 3), i * 280);
  audio.sfx('fanfare');
  if (id === 'abyss') { Q.arc = 3; toast('渊瞳碎裂了。回去告诉砚秋吧'); }
  else { Q.side.bounty = 3; toast('岩冠巨像倒下了。回去找铁弦领赏'); }
  saveSoon();
}
function updateBosses() {
  for (const id of Object.keys(BOSSES)) {
    const inDark = S.inShrine === DARK, here = id === 'abyss' ? inDark : !S.inShrine;
    const d = BOSSES[id], h = bossHome(id), dist = Math.hypot(P.pos.x - h.x, P.pos.z - h.z);
    if (bossOn === id) { if (!here || dist > d.leave || P.state === 'dead') sleepBoss(id); else bar().querySelector('i').style.width = (Math.max(0, bossOf[id].hp) / bossOf[id].maxHp * 100) + '%'; }
    else if (!bossOn && here && dist < d.wake && bossReady(id, Q) && P.state !== 'dead') wakeBoss(id);
  }
}
const toHero = (e) => { const x = P.pos.x - e.pos.x, z = P.pos.z - e.pos.z, l = Math.hypot(x, z) || 1; return { x: x / l, z: z / l, l }; };
function ground(e, r) { pushOut(e.pos, r, 3); e.pos.y = groundAt(e.pos.x, e.pos.z, e.pos.y + 1).h; }
function contact(e, r, dmg) { const t = toHero(e); if (t.l < r && Math.abs(P.pos.y - e.pos.y) < 3) hurt(dmg, e.pos); }
// 岩冠巨像: walks at you, stomps (jump to dodge the shockwave), hurls boulders, charges; an arrow in the crown makes it kneel
const RING_GEO = new THREE.TorusGeometry(1, 0.25, 6, 32), RING_MAT = new THREE.MeshBasicMaterial({ color: 0xe8d8a0, transparent: true, opacity: 0.8 });
function shockwave(e, r) {
  const m = new THREE.Mesh(RING_GEO, RING_MAT); m.rotation.x = Math.PI / 2; m.position.copy(e.pos).setY(e.pos.y + 0.3); scene.add(m);
  let t = 0; const step = () => { t += 1 / 30; m.scale.setScalar(1 + t * r * 2); if (t < 0.5) setTimeout(step, 33); else scene.remove(m); }; step();
  emit(e.pos.clone().setY(e.pos.y + 0.3), 50, 0xc0a080, 12, 0.7, 0.6, 6, 3); audio.sfx('slam'); cam.shake = 0.5;
  const t2 = toHero(e); if (t2.l < r && P.pos.y - e.pos.y < 1.2 && (P.state === 'ground' || P.state === 'roll')) hurt(e.d.dmg, e.pos);
}
function colossusAI(e, dt) {
  const U = e.m.userData, t = toHero(e), rage = e.hp < e.maxHp / 2;
  e.t += dt;
  if (e.kneel > 0) { // knocked down: crown low, every blow lands in full
    e.kneel -= dt; e.vel.set(0, 0, 0); U.body.rotation.x = lerp(U.body.rotation.x, 0.5, dt * 6); U.crown.position.y = lerp(U.crown.position.y, 3.4, dt * 6);
    if (Math.random() < 0.3) emit(e.pos.clone().setY(e.pos.y + 3.5), 1, 0xfff27a, 3, 0.4, 0.3, 0, 1.5);
    e.m.position.copy(e.pos); return;
  }
  U.body.rotation.x = lerp(U.body.rotation.x, 0, dt * 4); U.crown.position.y = lerp(U.crown.position.y, 5.4, dt * 4);
  U.crown.rotation.y += dt * 1.5;
  if (e.move) {
    e.mt += dt; const m = e.move;
    if (m === 'stomp') { U.body.position.y = Math.sin(Math.min(1, e.mt / 0.9) * Math.PI) * 1.4; if (e.mt > 0.9) { U.body.position.y = 0; shockwave(e, rage ? 11 : 9); e.move = null; } }
    else if (m === 'boulder') { if (e.mt > 0.7) { const n = rage ? 3 : 1; for (let i = 0; i < n; i++) setTimeout(() => e.alive && enemyShoot(e.pos.clone().setY(e.pos.y + 5), P.pos.clone().add(new THREE.Vector3((i - 1) * 2.5, 1, 0)), 20, 6, true), i * 220); audio.sfx('boom'); e.move = null; } }
    else if (m === 'charge') {
      if (e.mt < 0.6) { e.vel.set(0, 0, 0); e.yaw += angDiff(e.yaw, Math.atan2(-t.x, -t.z)) * dt * 6; }
      else { const s = rage ? 15 : 12; e.vel.set(-Math.sin(e.yaw) * s, 0, -Math.cos(e.yaw) * s); contact(e, e.d.r + 1, e.d.dmg); if (Math.random() < 0.6) emit(e.pos.clone(), 2, 0xc0a080, 3, 0.4, 0.5, 4, 2); }
      if (e.mt > 2) { e.move = null; e.vel.set(0, 0, 0); }
    }
  } else {
    e.yaw += angDiff(e.yaw, Math.atan2(-t.x, -t.z)) * dt * 3;
    const want = t.l > 7 ? e.d.spd : 0; e.vel.x = lerp(e.vel.x, t.x * want, dt * 3); e.vel.z = lerp(e.vel.z, t.z * want, dt * 3);
    e.atkT -= dt;
    if (e.atkT <= 0) { e.move = t.l < 10 ? 'stomp' : bossMove('colossus', Math.random(), e.hp / e.maxHp); e.mt = 0; e.atkT = rage ? 2.2 : 3; e.eyeFlash = 1; }
  }
  e.pos.x += e.vel.x * dt; e.pos.z += e.vel.z * dt; ground(e, 2);
  const home = e.home; if (Math.hypot(e.pos.x - home.x, e.pos.z - home.z) > 45) { e.pos.x = lerp(e.pos.x, home.x, dt); e.pos.z = lerp(e.pos.z, home.z, dt); }
  if (t.l < e.d.r + 0.6) { const k = e.d.r + 0.6 - t.l; P.pos.x += t.x * k; P.pos.z += t.z * k; }
  e.m.position.copy(e.pos); e.m.rotation.y = e.yaw;
  U.eye?.color?.setHex(e.move ? (Math.sin(e.t * 40) > 0 ? 0xffffff : 0xff3020) : 0xff7030);
}
function colossusArrow(e, p, dmg) {
  const c = e.m.userData.crown.getWorldPosition(new THREE.Vector3());
  if (p.distanceTo(c) > COLOSSUS.crownR + 0.4) return false;
  if (e.kneel <= 0) { e.kneel = COLOSSUS.kneel; e.move = null; audio.sfx('stun'); emit(c, 30, 0x9fe0ff, 6, 0.8, 0.4); toast('晶冠被击中，巨像跪倒了——快攻击！'); }
  damageEnemy(e, dmg, null, 0, 'arrow'); return true;
}
// 渊瞳: floats out of reach, its eye opens now and then; an arrow in the open eye brings it down
function abyssAI(e, dt) {
  const U = e.m.userData, t = toHero(e), rage = e.hp < e.maxHp * ABYSS.rage;
  e.t += dt; U.ring.rotation.y += dt * (rage ? 1.6 : 0.9);
  const open = e.stun <= 0 && abyssEyeOpen(e.t);
  U.eye.scale.y = lerp(U.eye.scale.y, open ? 1 : 0.12, dt * 8);
  EYE_MAT.color.setHex(e.stun > 0 ? 0xff6060 : open ? 0xffd36b : 0xa06020);
  if (e.stun > 0) { // fallen: on the floor, open to blows
    e.stun -= dt; e.pos.y = lerp(e.pos.y, 1.8, dt * 6); U.core.rotation.z = Math.sin(e.t * 6) * 0.2;
    if (e.stun <= 0) e.atkT = 1.5;
  } else {
    U.core.rotation.z *= 0.9;
    const a = e.t * 0.3, hx = e.home.x + Math.cos(a) * 12, hz = e.home.z + Math.sin(a) * 12;
    if (e.move === 'sweep') { // swoops low across the hall at you
      e.mt += dt; e.pos.y = lerp(e.pos.y, 2.6, dt * 3);
      const s = rage ? 13 : 10; if (e.mt < 0.5) { e.dx = t.x; e.dz = t.z; } else { e.pos.x += e.dx * s * dt; e.pos.z += e.dz * s * dt; contact(e, 3, 5); }
      if (e.mt > 2) e.move = null;
    } else {
      e.pos.x = lerp(e.pos.x, hx, dt * 0.8); e.pos.z = lerp(e.pos.z, hz, dt * 0.8); e.pos.y = lerp(e.pos.y, 7 + Math.sin(e.t * 1.3) * 1.2, dt * 2);
      e.atkT -= dt;
      if (e.atkT <= 0) {
        const m = bossMove('abyss', Math.random(), e.hp / e.maxHp);
        if (m === 'volley') { const n = rage ? 5 : 3; for (let i = 0; i < n; i++) setTimeout(() => e.alive && !(e.stun > 0) && enemyShoot(e.pos.clone(), P.pos.clone().add(new THREE.Vector3((rand() - 0.5) * 4, 1, (rand() - 0.5) * 4)), 20, 4, true), i * 260); audio.sfx('boom'); }
        else if (m === 'summon' && e.minions.filter((x) => x.alive).length < 3) {
          for (let i = 0; i < 2; i++) { const a2 = rand() * 6.28, x = spawnEnemy('mist', e.home.x + Math.cos(a2) * 16, e.home.z + Math.sin(a2) * 16, 0); x.shrine = DARK; x.noRespawn = true; x.state = 'chase'; e.minions.push(x); emit(x.pos, 30, 0x9a6ad0, 5, 1, 0.6, -2, 1.5); }
          toast('渊瞳唤来了雾傀');
        } else { e.move = 'sweep'; e.mt = 0; }
        e.atkT = rage ? 2.4 : 3.2;
      }
    }
    const look = Math.atan2(-t.x, -t.z); U.core.rotation.y += angDiff(U.core.rotation.y, look) * dt * 3;
  }
  e.m.position.copy(e.pos);
}
function abyssArrow(e, p, dmg) {
  const eye = e.m.userData.eye.getWorldPosition(new THREE.Vector3());
  if (e.stun <= 0 && abyssEyeOpen(e.t) && p.distanceTo(eye) < 1.5) {
    e.stun = ABYSS.stun; e.move = null; audio.sfx('stun'); emit(eye, 30, 0xffd36b, 6, 0.8, 0.5); toast('渊瞳坠落了——快攻击！');
    damageEnemy(e, dmg, null, 0, 'arrow'); return true;
  }
  if (p.distanceTo(e.pos) < 2.8) { damageEnemy(e, dmg, null, 0, 'arrow'); emit(p.clone(), 6, 0xffffff, 3, 0.3, 0.3); return true; }
  return false;
}
// both bosses' grounds are marked on the map once their quest leads there
markers.push({ x: BOSSES.colossus.x, z: BOSSES.colossus.z, label: '苔谷', type: 'boss', id: 'colossus' });
// 岩冠巨像's valley: a ring of standing stones (built near the hero)
addZone({ id: 'colossus-ring', x: BOSSES.colossus.x, z: BOSSES.colossus.z, r: 140, bake: true, build: (k) => {
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2, x = BOSSES.colossus.x + Math.cos(a) * 30, z = BOSSES.colossus.z + Math.sin(a) * 30, y = groundAt(x, z, 999).h, h = 4 + (i % 3) * 1.5;
    k.mesh(new THREE.BoxGeometry(1.6, h, 1.2), STONE, x, y + h / 2 - 0.3, z).rotation.y = a; k.box(x, y - 0.3, z, 1.6, h, 1.2);
  }
} });
// 渊瞳's hall: crystals around the open floor (dark layer)
addZone({ id: 'abyss-hall', layer: 'dark', parent: DARK.int, x: DARK_OX + BOSSES.abyss.x, z: BOSSES.abyss.z, r: 140, bake: true, build: (k) => {
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2, x = DARK_OX + BOSSES.abyss.x + Math.cos(a) * 30, z = BOSSES.abyss.z + Math.sin(a) * 30;
    const m = k.mesh(new THREE.OctahedronGeometry(1.2, 0), CROWN_MAT, x, 2.2, z, k.g, false); m.scale.y = 2.4;
  }
} });

// ---------- companions ----------
const comp = { id: '', g: null, pos: new THREE.Vector3(), t: 0, atk: 1, cd: 0, dash: 0, dir: { x: 0, z: -1 }, hits: new Set(), shots: [], gust: null };
const meshes = {};
function compMesh(id) {
  if (meshes[id]) return meshes[id];
  const g = new THREE.Group(), eyeM = new THREE.MeshBasicMaterial({ color: id === 'li' ? 0x9fffd0 : 0xffffff });
  if (id === 'li') {
    g.add(outline(mesh(new THREE.IcosahedronGeometry(0.45, 0), STONE), 1.06));
    const moss = mesh(new THREE.SphereGeometry(0.32, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), toon(0x5c9a3c)); moss.position.y = 0.3; g.add(moss);
  } else {
    const b = outline(mesh(new THREE.ConeGeometry(0.32, 0.8, 7), toon(0xbaffd8)), 1.06); b.rotation.x = Math.PI; g.add(b);
    for (const s of [-1, 1]) { const w = mesh(new THREE.ConeGeometry(0.12, 0.7, 4), toon(0xe8fff4)); w.position.set(s * 0.4, 0.1, 0); w.rotation.z = s * 1.2; w.name = 'wing' + s; g.add(w); }
  }
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), eyeM); e.position.set(s * 0.15, 0.08, -0.4); g.add(e); }
  g.visible = false; scene.add(g); addBlob(() => comp.pos, 0.35, () => comp.id === id && g.visible);
  return (meshes[id] = g);
}
function joinCompanion(id) {
  Q.comp[id] = true; setCompanion(id);
  const c = COMPANIONS[id]; toast(`${c.what}「${c.name}」成为了你的同伴`); setTimeout(() => toast(c.desc), 1400);
}
function setCompanion(id) {
  if (comp.g) comp.g.visible = false;
  Q.compOn = id || ''; comp.id = Q.compOn; comp.g = comp.id ? compMesh(comp.id) : null;
  if (comp.g) { const f = followPoint(P.pos.x, P.pos.z, P.yaw); comp.pos.set(f.x, P.pos.y + 1, f.z); }
}
const SHOT_GEO = new THREE.IcosahedronGeometry(0.18, 0), SHOT_MATS = { li: toon(0x8a8478), ling: new THREE.MeshBasicMaterial({ color: 0xbaffd8 }) };
const sameLayer = (e) => e.shrine === (S.inShrine || null);
function compSkill() {
  if (!comp.id || comp.cd > 0 || !comp.g?.visible) return false;
  const c = COMPANIONS[comp.id]; comp.cd = c.cd;
  if (comp.id === 'li') { // charge ahead where the hero faces
    comp.dir = { x: -Math.sin(P.yaw), z: -Math.cos(P.yaw) }; comp.dash = 0.5; comp.hits.clear(); comp.pos.set(P.pos.x, P.pos.y + 0.5, P.pos.z); audio.sfx('roll');
  } else { // a wind column under the hero for a few seconds
    if (comp.gust) endGust();
    const u = updraft(P.pos.x, P.pos.z, 2.6, P.pos.y + 34, true, P.pos.y - 1); comp.gust = { u, t: 6 };
    emit(P.pos.clone(), 30, 0xbaffd8, 6, 0.8, 0.5, -8, 2); audio.sfx('wind');
  }
  toast(`${c.name}：${c.skill}！`); return true;
}
function endGust() { const u = comp.gust.u, i = updrafts.indexOf(u); if (i >= 0) updrafts.splice(i, 1); scene.remove(u.mesh); u.mesh.geometry.dispose(); comp.gust = null; }
function updateCompanion(dt) {
  if (comp.gust) { comp.gust.t -= dt; if (comp.gust.t <= 0 || (S.inShrine && !S.inShrine.dark)) endGust(); }
  if (comp.id !== Q.compOn) setCompanion(Q.compOn);
  const show = !!comp.id && (!S.inShrine || S.inShrine.dark) && P.state !== 'dead';
  S.touchBtns?.comp?.classList.toggle('hide', !show);
  if (!comp.g) return; comp.g.visible = show; if (!show) return;
  comp.t += dt; comp.cd = Math.max(0, comp.cd - dt);
  if (act.comp?.()) compSkill();
  const c = COMPANIONS[comp.id];
  if (comp.dash > 0) {
    comp.dash -= dt; comp.pos.x += comp.dir.x * 24 * dt; comp.pos.z += comp.dir.z * 24 * dt;
    comp.pos.y = groundAt(comp.pos.x, comp.pos.z, comp.pos.y + 2).h + 0.5; comp.g.rotation.x -= dt * 20;
    for (const e of enemies) if (e.alive && e.m.visible && sameLayer(e) && !comp.hits.has(e) && e.pos.distanceTo(comp.pos) < e.d.r + 1.6) { comp.hits.add(e); damageEnemy(e, 14, comp.pos.clone().sub(new THREE.Vector3(comp.dir.x, 0, comp.dir.z)), 10, 'comp'); }
    emit(comp.pos.clone(), 2, 0xc0a080, 3, 0.4, 0.4, 3, 0.6);
    if (comp.dash <= 0) { // the end of the charge breaks rocks and crates in front
      for (let i = 0; i < 2; i++) fn.hitRocks?.(comp.pos.clone().sub(new THREE.Vector3(comp.dir.x * 1.5, 0, comp.dir.z * 1.5)), comp.dir.x, comp.dir.z, 20);
      hitBreakables(comp.pos.clone().setY(comp.pos.y + 0.3), 2, comp.dir, 2, comp.pos); cam.shake = Math.max(cam.shake, 0.15); audio.sfx('thunk');
    }
  } else {
    const f = followPoint(P.pos.x, P.pos.z, P.yaw, comp.id === 'li' ? 1 : -1), fy = comp.id === 'li' ? groundAt(f.x, f.z, P.pos.y + 3).h + 0.45 + Math.abs(Math.sin(comp.t * 6)) * 0.15 : P.pos.y + 1.7 + Math.sin(comp.t * 2.2) * 0.25;
    if (comp.pos.distanceTo(P.pos) > 40) comp.pos.set(f.x, fy, f.z); // fell behind (a jump down, a ride up): catch up at once
    const k = Math.min(1, dt * 4); comp.pos.x = lerp(comp.pos.x, f.x, k); comp.pos.z = lerp(comp.pos.z, f.z, k); comp.pos.y = lerp(comp.pos.y, fy, Math.min(1, dt * 8));
    comp.g.rotation.x = 0; comp.g.rotation.y += angDiff(comp.g.rotation.y, P.yaw) * Math.min(1, dt * 5);
    for (const s of [-1, 1]) { const w = comp.g.getObjectByName('wing' + s); if (w) w.rotation.z = s * (1.2 + Math.sin(comp.t * 14) * 0.4); }
    // chip at the nearest foe now and then
    comp.atk -= dt;
    if (comp.atk <= 0) {
      comp.atk = c.every;
      const list = enemies.map((e) => (e.alive && e.m.visible && sameLayer(e) ? [e.pos.x, e.pos.z] : null)), i = pickTarget(P.pos.x, P.pos.z, list, c.reach);
      if (i >= 0) { const m = new THREE.Mesh(SHOT_GEO, SHOT_MATS[comp.id]); m.position.copy(comp.pos); scene.add(m); comp.shots.push({ m, e: enemies[i], t: 0, from: comp.pos.clone() }); }
    }
  }
  comp.g.position.copy(comp.pos);
  for (let i = comp.shots.length - 1; i >= 0; i--) {
    const s = comp.shots[i]; s.t += dt / 0.35; const to = s.e.pos.clone().setY(s.e.pos.y + Math.min(2, s.e.d.r));
    s.m.position.lerpVectors(s.from, to, Math.min(1, s.t)); s.m.position.y += Math.sin(Math.min(1, s.t) * Math.PI) * 1.2;
    if (s.t >= 1) { if (s.e.alive) damageEnemy(s.e, c.hit, s.from, comp.id === 'ling' ? 5 : 3, 'comp'); emit(s.m.position.clone(), 6, comp.id === 'li' ? 0xc0a080 : 0xbaffd8, 3, 0.3, 0.3); scene.remove(s.m); comp.shots.splice(i, 1); }
  }
}

// ---------- quest log hooks (ui/ui.js) ----------
function sideText() {
  const out = [];
  if (Q.arc > 0 && Q.arc < 4) out.push(['<b>地脉之章</b>', Q.arc === 1 ? `唤醒三处萤根（${Math.min(lit(), ARC.roots)}/${ARC.roots}）` : Q.arc === 2 ? '击败暗层西南的渊瞳' : '回去告诉砚秋'].join(''));
  const b = Q.side.bounty; if (b > 0 && b < 4) out.push('<b>营寨悬赏</b>' + (b === 1 ? `攻下营寨（${Math.min(campsTaken(), BOUNTY.camps)}/${BOUNTY.camps}）` : b === 2 ? '击败苔谷的岩冠巨像' : '回去找铁弦领赏'));
  const s = Q.side.bell; if (s > 0 && s < 3) out.push('<b>云阙钟片</b>' + (bellFound() < BELL_SHARDS.length ? `找回钟片（${bellFound()}/${BELL_SHARDS.length}）` : '把钟片交给鸣姨'));
  return out.length ? '<br><br>' + out.join('<br>') : '';
}
function sideLog() {
  const row = (done, t, d) => `<div class="${done ? 'done' : ''}"><b>${t}</b><br>${d}</div>`;
  const comps = Object.keys(COMPANIONS).filter((k) => Q.comp[k]);
  return [
    row(Q.arc >= 4, '地脉之章', Q.arc === 0 ? '林渊地裂边有位学者在记录地脉。' : `和砚秋一起守住地脉：唤醒萤根（${Math.min(lit(), ARC.roots)}/${ARC.roots}）${Q.arc >= 2 ? '，击败渊瞳' : ''}${Q.arc >= 3 ? ' ✓' : ''}。`),
    row(Q.side.bounty >= 4, '营寨悬赏', Q.side.bounty === 0 ? '晨钟村东边的守卫铁弦在招人。' : `攻下 ${BOUNTY.camps} 处营寨（${Math.min(campsTaken(), BOUNTY.camps)}/${BOUNTY.camps}）${Q.side.bounty >= 2 ? '，击败苔谷的岩冠巨像' : ''}${Q.side.bounty >= 3 ? ' ✓' : ''}。`),
    row(Q.side.bell >= 3, '云阙钟片', Q.side.bell === 0 ? '云阙风塔下的鸣姨好像在找什么。' : `为鸣姨找回浮岛上的钟片（${bellFound()}/${BELL_SHARDS.length}）。`),
    comps.length ? `<div><b>同伴</b><br>${comps.map((k) => `<button class="btn${Q.compOn === k ? ' sel' : ''}" data-comp="${k}">${COMPANIONS[k].what} ${COMPANIONS[k].name}${Q.compOn === k ? '（同行中）' : ''}</button>`).join(' ')} <button class="btn" data-comp="">让同伴休息</button><br><small>${Q.compOn ? COMPANIONS[Q.compOn].desc : '点一下就能带上同伴。'}</small></div>` : '',
  ].join('');
}
function sideBind(root) {
  for (const b of root.querySelectorAll('[data-comp]')) b.onclick = (ev) => { ev.stopPropagation(); setCompanion(b.dataset.comp); audio.sfx('tick'); fn.renderMenu?.(); };
}
// the next place to go once the main quest is done
function sideTarget() {
  if (Q.arc === 0) return NPC.yan;
  if (Q.arc === 1) return lit() >= ARC.roots ? NPC.yan : null;
  if (Q.arc === 3) return NPC.yan;
  if (Q.side.bounty === 2) return BOSSES.colossus;
  if (Q.side.bounty === 3) return NPC.tie;
  return null;
}

// ---------- per frame ----------
function updateQuests(dt) {
  if (dlg.open) return;
  updateBosses(); updateCompanion(dt);
  for (const s of shards) if (!Q.bellGot[s.b.id]) {
    s.m.rotation.y += dt * 2; s.m.position.y = s.y + Math.sin(S.animT * 2 + s.x) * 0.2;
    if (Math.hypot(P.pos.x - s.x, P.pos.z - s.z) < 1.8 && Math.abs(P.pos.y + 0.9 - s.y) < 2) takeShard(s);
  } else s.m.visible = false;
}
// restore the companion after loading a save
setCompanion(Q.compOn);

export { updateQuests, people, bossOf, comp, compSkill, setCompanion, joinCompanion, shards, takeShard, updateBosses, wakeBoss };
