// 天轴回响 — the wider world added in stage 2: twelve more trials, the 云阙列岛 sky chain, the
// 地脉暗层 below the ground, 星籽 to find and fortified camps. Pure data and logic (no three.js,
// no DOM) so tests/unit.mjs can check it in plain Node. world/frontier.js and world/darklayer.js
// build all of it lazily, a zone at a time, when the hero comes near (world/zones.js).

// ---------- trials 9..20 (the first nine are in world/shrines.js) ----------
// mini: puzzle kind (world/shrine-interiors.js), v: its variant. sky: stands on a 云阙 island.
export const NEW_SHRINES = [
  { id: 9, name: '潮声小试', mini: 'mover', v: 2, x: -10, z: 380 },
  { id: 10, name: '雷纹小试', mini: 'target', v: 2, x: 370, z: -150 },
  { id: 11, name: '岩阶小试', mini: 'plate', v: 1, x: -360, z: -150 },
  { id: 12, name: '灼木小试', mini: 'burn', v: 1, x: -140, z: 360 },
  { id: 13, name: '霜岭小试', mini: 'race', v: 2, x: -280, z: -250 },
  { id: 14, name: '镜光小试', mini: 'prism', v: 2, x: 390, z: -30 },
  { id: 15, name: '守望小试', mini: 'duel', v: 1, x: -20, z: 260 },
  { id: 16, name: '双扇小试', mini: 'fan', v: 2, x: -390, z: -50 },
  { id: 17, name: '星垒小试', mini: 'plate', v: 2, x: 90, z: 350 },
  { id: 18, name: '燃灯小试', mini: 'burn', v: 2, x: 130, z: -180 },
  { id: 19, name: '连影小试', mini: 'duel', v: 2, x: -200, z: -10 },
  { id: 20, name: '云阙之试', mini: 'target', v: 3, x: -180, z: 385, sky: 'i3' },
].map((s, i) => ({ ...s, ability: -2, ox: 4800 + i * 300 }));
export const SHRINE_TOTAL = 9 + NEW_SHRINES.length;

// ---------- 云阙列岛: a chain of high islands, reached from a wind tower on the south-west coast ----------
// Each hop is short enough to glide (10 m/s ahead, 2.6 m/s down): from the tower's top to i1, on to
// i2 or i4; i2's vent lifts you for the long hop to i3, and i3 reaches i5.
export const SKY_TOWER = { x: -270, z: 250, top: 365, name: '云阙风塔' };
export const SKY_ISLES = [
  { id: 'i1', x: -310, y: 340, z: 295, r: 16 },
  { id: 'i2', x: -250, y: 314, z: 345, r: 14, vent: 358 },
  { id: 'i3', x: -180, y: 326, z: 385, r: 20, vent: 352 },
  { id: 'i4', x: -345, y: 300, z: 330, r: 13, chest: { weapon: 'ember', arrows: 10 } },
  { id: 'i5', x: -110, y: 300, z: 420, r: 15, chest: { weapon: 'stone', cryst: 6 } },
];
export const GLIDE = { speed: 10, sink: 2.6 };
// height lost gliding from a to b (centre to nearest edge)
export function glideDrop(a, b) { const d = Math.max(0, Math.hypot(a.x - b.x, a.z - b.z) - (b.r || 0)); return (d / GLIDE.speed) * GLIDE.sink; }

// ---------- 地脉暗层: the dark layer ----------
// It lies far off to the west at ground level and mirrors the surface: the point (x, z) on the surface is
// (x + DARK_OX, z) below. Chasms lead down; lit roots (萤根) lead back up and push the darkness away.
export const DARK_OX = -6000;
export const DARK_R = 430; // radius of the cavern floor around the mirrored origin
export const DARK_CELL = 100; // floor is built in cells of this size near the hero
export const CHASMS = [
  { id: 'c0', x: -340, z: 100, name: '林渊地裂' },
  { id: 'c1', x: 320, z: -240, name: '断崖地裂' },
  { id: 'c2', x: 60, z: 270, name: '南原地裂' },
];
export const ROOTS = [
  { id: 0, x: -340, z: 100, name: '林渊萤根' }, { id: 1, x: 320, z: -240, name: '断崖萤根' }, { id: 2, x: 60, z: 270, name: '南原萤根' },
  { id: 3, x: -66, z: 136, name: '钟下萤根' }, { id: 4, x: 12, z: 8, name: '轴心萤根' }, { id: 5, x: 250, z: 210, name: '砂下萤根' },
  { id: 6, x: -250, z: -170, name: '苔根萤根' }, { id: 7, x: 120, z: -150, name: '霜根萤根' },
];
export const ROOT_LIGHT = 95; // a lit root lights the dark this far around it
// how far you can see in the dark at a point: short, unless a lit root is near
export function darkSight(x, z, lit, base = 34, far = 230) {
  let best = 1e9; for (const r of ROOTS) if (lit[r.id]) best = Math.min(best, Math.hypot(r.x - x, r.z - z));
  if (best >= ROOT_LIGHT) return base;
  const k = 1 - best / ROOT_LIGHT; return base + (far - base) * Math.min(1, k * 1.6);
}
export const nearestRoot = (x, z) => ROOTS.reduce((b, r) => (Math.hypot(r.x - x, r.z - z) < Math.hypot(b.x - x, b.z - z) ? r : b));
// floor cells (ix, iz) that touch the cavern disk, and which ones should exist around (x, z)
export function darkCellsNear(x, z, reach = 150) {
  const out = [], C = DARK_CELL;
  for (let i = Math.floor((x - reach) / C); i <= Math.floor((x + reach) / C); i++) for (let j = Math.floor((z - reach) / C); j <= Math.floor((z + reach) / C); j++) {
    const cx = (i + 0.5) * C, cz = (j + 0.5) * C;
    if (Math.hypot(cx, cz) - C * 0.71 > DARK_R) continue;
    if (Math.abs(cx - x) - C / 2 > reach || Math.abs(cz - z) - C / 2 > reach) continue;
    out.push(i + ',' + j);
  }
  return out;
}
// dark foes, by mirrored position
export const DARK_FOES = [[-300, 120, 'mist'], [-320, 60, 'mist'], [280, -220, 'archer'], [300, -270, 'mist'], [40, 230, 'mist'], [90, 250, 'brute'], [-40, 120, 'mist'], [10, 40, 'archer'], [220, 190, 'mist'], [-230, -150, 'brute'], [130, -120, 'mist']];

// ---------- 星籽: small seeds hidden around the world ----------
// stack: on top of a stone stack to climb; rock: inside a mossy rock to break; ring: glide through a
// ring between sky islands; perch: on a sky island's edge; dark: by a glowing stone in the dark layer
const GROUND = [[88, 233], [235, -69], [-22, 296], [-37, -329], [10, 178], [314, 105], [161, 218], [-108, -78], [-147, 323], [-336, -96], [-307, 222], [6, -77], [149, -223], [-214, -58], [-286, 132], [-80, -8], [50, -21], [153, 295], [298, 223], [-112, -250]];
export const SEEDS = [
  ...GROUND.map(([x, z], i) => ({ id: 's' + i, kind: i % 2 ? 'rock' : 'stack', x, z })),
  { id: 'r0', kind: 'ring', x: -280, z: 320, y: 334, from: 'i1', to: 'i2' },
  { id: 'r1', kind: 'ring', x: -215, z: 365, y: 346, from: 'i2', to: 'i3' },
  { id: 'r2', kind: 'ring', x: -145, z: 402, y: 322, from: 'i3', to: 'i5' },
  { id: 'p0', kind: 'perch', isle: 'i1', ax: 0.8 },
  { id: 'p1', kind: 'perch', isle: 'i4', ax: 2.4 },
  { id: 'p2', kind: 'perch', isle: 'i5', ax: 4.1 },
  { id: 'd0', kind: 'dark', x: -330, z: 140 }, { id: 'd1', kind: 'dark', x: 300, z: -200 },
  { id: 'd2', kind: 'dark', x: 20, z: 300 }, { id: 'd3', kind: 'dark', x: 30, z: 20 },
];
// rewards: every 5th seed raises stamina, every 10th adds a heart (4 hp)
export function seedReward(n) {
  if (n > 0 && n % 10 === 0) return { maxHp: 4, text: '星籽在手甲上发芽了：生命上限 +1' };
  if (n > 0 && n % 5 === 0) return { maxSt: 10, text: '星籽的光渗进身体：精力上限 +10' };
  return null;
}

// ---------- fortified camps ----------
// a leader (bigger, calls the others), a squad around it and an archer on the watchtower.
// The chest opens once the camp is cleared.
export const FORTS = [
  { id: 'f0', name: '苔林营寨', x: -250, z: 150, squad: ['brute', 'mist', 'mist', 'mist'], tower: 'archer', loot: { weapon: 'frost', arrows: 15 } },
  { id: 'f1', name: '遗址前哨', x: 80, z: 10, squad: ['mist', 'mist', 'mist'], tower: 'archer', loot: { weapon: 'thunder', cryst: 5 } },
  { id: 'f2', name: '南坡营寨', x: -100, z: 290, squad: ['brute', 'mist', 'archer', 'mist'], tower: 'archer', loot: { weapon: 'dawn', arrows: 10 } },
  { id: 'f3', name: '西崖营寨', x: -380, z: 30, squad: ['brute', 'brute', 'mist', 'archer'], tower: 'archer', loot: { weapon: 'aster' } },
];

// ---------- zones ----------
// whether a zone at distance d should be built, given whether it is now: build inside r, drop past
// r * 1.3, so walking along the edge doesn't build and drop it every frame
export function zoneWant(d, built, r) { return built ? d < r * 1.3 : d < r; }
