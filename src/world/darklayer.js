// 天轴回响 — original open-world adventure. All content original.
// ---------- 地脉暗层: the dark layer under the ground ----------
// A wide cavern far to the west (sim/atlas.js DARK_OX) that mirrors the surface: jump into a chasm and you
// land under it; wake a 萤根 and the dark around it lifts, and a lit root carries you back up. It uses the
// trial mode (S.inShrine = DARK, with dark: true): no swimming, its own fog, its own foes. The floor is
// built in cells around the hero (world/zones.js), so only a small part exists at a time.
import * as THREE from 'three';
import { mesh, toon } from '../render/models.js';
import { S, fn, lerp } from '../core/util.js';
import { scene } from '../core/renderer.js';
import { P, Q } from '../core/state.js';
import { toast } from '../core/hud.js';
import { emit } from '../core/particles.js';
import { audio } from '../core/audio.js';
import { groundAt } from './colliders.js';
import { addZone, updateZones } from './zones.js';
import { dropLayer, forget, live, rng, seedAt } from './frontier.js';
import { addItem } from '../game/items.js';
import { spawnEnemy } from '../combat/enemies.js';
import { enterShrine, exitShrine } from '../game/shrine-flow.js';
import { CHASMS, DARK_CELL, DARK_FOES, DARK_OX, DARK_R, ROOTS, SEEDS, darkSight } from '../sim/atlas.js';
import { BOSSES } from '../sim/story.js';

Object.assign(fn, { enterDark });
const int = new THREE.Group(); int.visible = false; // joins the scene the first time the hero goes down (the world at load stays as it was)
const DARK = { id: 'dark', dark: true, name: '地脉暗层', roots: ROOTS.length, ability: -3, int, start: new THREE.Vector3(DARK_OX, 1, 0), x: 0, y: 0, z: 0 };
DARK.onEnter = () => { updateZones(0, true); spawnFoes(); };
DARK.onExit = () => { dropLayer('dark'); updateZones(0, true); };
const keep = (x, z) => [...ROOTS, ...CHASMS].every((p) => Math.hypot(p.x - x, p.z - z) > 14) && Math.hypot(BOSSES.abyss.x - x, BOSSES.abyss.z - z) > 34; // 渊瞳's hall stays open

// ---------- floor cells ----------
const FLOOR = toon(0x2a2230), PILLAR = toon(0x3a3040), PILLAR2 = toon(0x2f2a3a);
const FUNGI = [new THREE.MeshBasicMaterial({ color: 0x5fe0c8 }), new THREE.MeshBasicMaterial({ color: 0xa07aff })];
const CRYST = new THREE.MeshBasicMaterial({ color: 0xc47bff });
function cell(k, i, j) {
  const C = DARK_CELL, cx = (i + 0.5) * C, cz = (j + 0.5) * C, R = rng('d' + i + ',' + j);
  k.mesh(new THREE.BoxGeometry(C, 2, C), FLOOR, DARK_OX + cx, -1, cz, k.g, false); k.box(DARK_OX + cx, -2, cz, C, 2, C);
  for (let n = 0; n < 5; n++) { // rock columns rising into the dark
    const x = cx + (R() - 0.5) * C * 0.9, z = cz + (R() - 0.5) * C * 0.9, r = 2 + R() * 4, h = 18 + R() * 30;
    if (!keep(x, z) || Math.hypot(x, z) > DARK_R) continue;
    k.mesh(new THREE.CylinderGeometry(r * 0.7, r, h, 7), n % 2 ? PILLAR : PILLAR2, DARK_OX + x, h / 2, z); k.cyl(DARK_OX + x, z, r * 0.9, 0, h);
  }
  for (let n = 0; n < 8; n++) { // glowing fungi, the only light besides the roots
    const x = cx + (R() - 0.5) * C, z = cz + (R() - 0.5) * C, s = 0.3 + R() * 0.5;
    const cap = k.mesh(new THREE.SphereGeometry(s, 7, 5, 0, Math.PI * 2, 0, Math.PI / 2), FUNGI[n % 2], DARK_OX + x, 0.5 * s + 0.2, z, k.g, false); cap.scale.y = 0.7;
  }
  if (R() < 0.6) { // a crystal cluster: two hits break it for 雾晶
    const x = cx + (R() - 0.5) * C * 0.7, z = cz + (R() - 0.5) * C * 0.7; if (!keep(x, z)) return;
    const g = new THREE.Group(); g.name = 'cryst'; g.position.set(DARK_OX + x, 0, z); k.add(g);
    for (let n = 0; n < 4; n++) { const m = mesh(new THREE.OctahedronGeometry(0.5 + R() * 0.4), CRYST, false); m.scale.y = 2; m.position.set((R() - 0.5) * 1.2, 0.7, (R() - 0.5) * 1.2); m.rotation.z = (R() - 0.5) * 0.6; g.add(m); }
    const col = k.cyl(DARK_OX + x, z, 1, 0, 1.6);
    const key = 'dc' + i + ',' + j;
    if (S.darkBroken?.[key]) { g.visible = false; col.dead = true; return; }
    live.rocks.push({ x: DARK_OX + x, y: 0, z, r: 1.2, hp: 2, kit: k, brk() { g.visible = false; col.dead = true; (S.darkBroken ||= {})[key] = true; emit(g.position.clone().setY(1), 20, 0xc47bff, 4, 0.7, 0.3, 6); audio.sfx('shatter'); addItem('cryst', 2); } });
  }
}
{
  const C = DARK_CELL, n = Math.ceil(DARK_R / C) + 1;
  for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) {
    const cx = (i + 0.5) * C, cz = (j + 0.5) * C;
    if (Math.hypot(cx, cz) - C * 0.71 > DARK_R) continue;
    addZone({ id: 'dark' + i + ',' + j, layer: 'dark', parent: int, x: DARK_OX + cx, z: cz, r: 160, bake: true, build: (k) => cell(k, i, j), drop: forget });
  }
}

// ---------- 萤根: roots that light the dark and lead back up ----------
const BARK = toon(0x4a3a2e), BULB_OFF = 0x3a3050, BULB_ON = 0x9fffd0;
function root(k, r) {
  const x = DARK_OX + r.x, z = r.z, R = rng('root' + r.id);
  k.mesh(new THREE.CylinderGeometry(1.6, 2.6, 40, 8), BARK, x, 20, z); k.cyl(x, z, 2.2, 0, 40);
  for (let n = 0; n < 5; n++) { const a = (n / 5) * Math.PI * 2 + R(), m = k.mesh(new THREE.CylinderGeometry(0.4, 0.9, 7, 6), BARK, x + Math.cos(a) * 3.5, 1.2, z + Math.sin(a) * 3.5); m.rotation.z = Math.cos(a) * 1.1; m.rotation.x = -Math.sin(a) * 1.1; }
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(1.5, 14, 10), k.mat(new THREE.MeshBasicMaterial({ color: Q.roots[r.id] ? BULB_ON : BULB_OFF }))); bulb.name = 'bulb'; bulb.position.set(x, 2.4, z + 2.6); k.add(bulb);
  const at = new THREE.Vector3(x, 0, z + 2.6);
  k.inter({ pos: at, r: 3, label: '唤醒萤根 · ' + r.name, cond: () => !Q.roots[r.id], act: () => {
    Q.roots[r.id] = true; bulb.material.color.set(BULB_ON); audio.sfx('fanfare'); emit(at.clone().setY(3), 50, BULB_ON, 6, 1.4, 0.5, -1);
    toast(`${r.name}亮了（${Q.roots.filter(Boolean).length} / ${ROOTS.length}），周围的黑暗退去了`); fn.saveGame();
  } });
  k.inter({ pos: at, r: 3, label: '顺着萤根回到地面', cond: () => !!Q.roots[r.id], act: () => exitShrine(new THREE.Vector3(r.x + 3, groundAt(r.x + 3, r.z + 3, 999).h + 0.5, r.z + 3)) });
}
for (const r of ROOTS) addZone({ id: 'root' + r.id, layer: 'dark', parent: int, x: DARK_OX + r.x, z: r.z, r: 160, build: (k) => root(k, r) });
for (const sd of SEEDS) if (sd.kind === 'dark') addZone({ id: 'seed-' + sd.id, layer: 'dark', parent: int, x: DARK_OX + sd.x, z: sd.z, r: 60, build: (k) => seedAt(k, sd, DARK_OX + sd.x, 0, sd.z), drop: forget });

// ---------- foes: they come the first time each session ----------
let foesOut = false;
function spawnFoes() {
  if (foesOut) return; foesOut = true;
  for (const [x, z, t] of DARK_FOES) { const e = spawnEnemy(t, DARK_OX + x, z, 0); e.shrine = DARK; }
}

// ---------- in and out ----------
function enterDark(c) {
  if (!int.parent) scene.add(int);
  const at = new THREE.Vector3(DARK_OX + c.x, 0.2, c.z + 4);
  DARK.start = at.clone();
  enterShrine(DARK, { at, back: new THREE.Vector3(c.x + 8, groundAt(c.x + 8, c.z + 8, 999).h + 0.5, c.z + 8), yaw: 0 });
  audio.sfx('wind'); toast('跃入了「' + c.name + '」……');
}
function updateDark() {
  if (S.inShrine !== DARK) return;
  const lx = P.pos.x - DARK_OX, d = Math.hypot(lx, P.pos.z);
  if (d > DARK_R - 2) { const k = (DARK_R - 2) / d; P.pos.x = DARK_OX + lx * k; P.pos.z *= k; }
  const far = Math.max(darkSight(lx, P.pos.z, Q.roots), S.darkMin || 0); // a lit boss fight (game/quests.js)
  scene.fog.far = lerp(scene.fog.far, far, 0.05); scene.fog.near = scene.fog.far * 0.08;
}

export { DARK, enterDark, updateDark };
