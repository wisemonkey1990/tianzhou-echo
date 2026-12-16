// 天轴回响 — weapons, durability and fusing. Pure logic: no three.js, no DOM (unit tested in tests/unit.mjs).
// A weapon kind is owned at most once: P.weapons lists the kinds, P.gear[kind] holds { dur, fuse }.
// Every blade but the 旅者短剑 wears down with each hit and breaks at 0; a fused material adds
// damage, an element, or toughness, and is lost when the blade breaks.

// look: model style for render/models.js buildSword (shape, colours, length)
export const WEAPONS = {
  travel: { name: '旅者短剑', dmg: 9, spd: 1, dur: 0, desc: '陪你醒来的短剑，永远不会坏。', look: { shape: 'blade', blade: 0xe8edf2, fuller: 0xb8c2cc, len: 0.72, wid: 0.05 } },
  branch: { name: '橡木枝', dmg: 4, spd: 1.25, dur: 14, desc: '随手捡来的粗树枝，聊胜于无。', look: { shape: 'club', blade: 0x8a5a36, len: 0.7, wid: 0.05 } },
  reed: { name: '芦苇细剑', dmg: 7, spd: 1.35, dur: 22, desc: '轻巧的细剑，出手极快。', look: { shape: 'blade', blade: 0xe9e2c8, fuller: 0x9ab070, len: 0.8, wid: 0.032 } },
  mistclub: { name: '雾傀骨棒', dmg: 9, spd: 0.95, dur: 20, desc: '雾傀留下的骨棒，沉甸甸的。', look: { shape: 'club', blade: 0x9a8ab8, len: 0.78, wid: 0.065 } },
  tide: { name: '潮音刺', dmg: 12, spd: 1.2, dur: 30, el: 'water', desc: '刺中的东西会被打湿，湿了就怕电、不易着火。', look: { shape: 'blade', blade: 0x9fd6e8, fuller: 0x3f9ac0, len: 0.86, wid: 0.035 } },
  thunder: { name: '雷纹短剑', dmg: 12, spd: 1.15, dur: 26, el: 'shock', desc: '第三击放出电光，会沿着金属和湿物传开。', look: { shape: 'blade', blade: 0xf0e7a0, fuller: 0xffd23a, len: 0.7, wid: 0.05 } },
  ember: { name: '余烬弯刀', dmg: 14, spd: 1, dur: 28, el: 'fire', desc: '刀身还留着火种，第三击点燃前方。', look: { shape: 'blade', blade: 0xffb08a, fuller: 0xff5a20, len: 0.78, wid: 0.06 } },
  gale: { name: '青岚刃', dmg: 15, spd: 1.1, dur: 40, el: 'wind', desc: '汐的爷爷用过的剑，第三击卷起一阵风。', look: { shape: 'blade', blade: 0xd6f5ea, fuller: 0x6fd8b0, len: 0.72, wid: 0.05 } },
  glass: { name: '晶簇剑', dmg: 19, spd: 1.05, dur: 10, desc: '雾晶长成的剑，锋利却很脆。', look: { shape: 'blade', blade: 0xd8c4ff, fuller: 0xa070ff, len: 0.82, wid: 0.055 } },
  dawn: { name: '曦光长剑', dmg: 20, spd: 1, dur: 45, desc: '先民的长剑，剑身映着晨光。', look: { shape: 'blade', blade: 0xfff1c8, fuller: 0xffc860, len: 0.92, wid: 0.055 } },
  frost: { name: '霜脊大剑', dmg: 24, spd: 0.75, dur: 35, el: 'ice', desc: '第三击冻住前方的敌人，再打一下冰就碎。', look: { shape: 'blade', blade: 0xcfe9ff, fuller: 0x8fd0ff, len: 0.95, wid: 0.075 } },
  stone: { name: '岩甲重锤', dmg: 28, spd: 0.65, dur: 40, desc: '岩甲兽背上的石块绑成的锤子。', look: { shape: 'hammer', blade: 0x8a8478, len: 0.8, wid: 0.06 } },
  crag: { name: '岩冠重剑', dmg: 32, spd: 0.7, dur: 55, desc: '岩冠巨像额上的晶冠磨成的重剑，铁弦的谢礼。', look: { shape: 'blade', blade: 0xb8b0a0, fuller: 0x9fe0ff, len: 1.0, wid: 0.08 } },
  rootlight: { name: '萤根短刃', dmg: 22, spd: 1.25, dur: 45, el: 'shock', desc: '砚秋用萤根的芯削成的短刃，在暗处微微发光。', look: { shape: 'blade', blade: 0xe8ffd0, fuller: 0x9ae86a, len: 0.66, wid: 0.045 } },
  aster: { name: '星辉剑', dmg: 30, spd: 1, dur: 60, desc: '浮岛深处沉睡的剑，星砂在刃上流动。', look: { shape: 'blade', blade: 0xbfefff, fuller: 0x8fe8ff, len: 0.9, wid: 0.06 } },
};

// materials that can be fused onto a blade (from the inventory) or an arrow (picked while aiming)
// dmg: added damage; el: element its third swing or its arrow lets out; dur: extra uses; arrow: usable on arrows
export const FUSE = {
  horn: { name: '雾傀角', dmg: 6, dur: 6, arrow: false, tip: '更锋利' },
  cryst: { name: '雾晶', dmg: 3, dur: 12, arrow: true, el: 'shock', tip: '更耐用，箭上带电' },
  pepper: { name: '赤焰椒', dmg: 2, el: 'fire', arrow: true, tip: '带火' },
  lotus: { name: '霜莲', dmg: 2, el: 'ice', arrow: true, tip: '带冰' },
  gold: { name: '金叶草', dmg: 1, el: 'wind', arrow: true, tip: '带风' },
};
export const ARROW_FUSE = Object.keys(FUSE).filter((k) => FUSE[k].arrow);

export const weaponDef = (k) => WEAPONS[k] || WEAPONS.travel;
export const unbreakable = (k) => !weaponDef(k).dur;
export function newGear(k) { return { dur: weaponDef(k).dur, fuse: null }; }

// damage of one swing, before combo / buffs
export function weaponDmg(k, g) { return weaponDef(k).dmg + (g?.fuse ? FUSE[g.fuse]?.dmg || 0 : 0); }
// the element a blade lets out on its third swing: its fused material's wins over its own
export function weaponEl(k, g) { return (g?.fuse && FUSE[g.fuse]?.el) || weaponDef(k).el || null; }
export function maxDur(k, g) { return weaponDef(k).dur + (g?.fuse ? FUSE[g.fuse]?.dur || 0 : 0); }

// fuse a material onto a blade. Returns null when it can't (unknown, already fused, unbreakable starter
// blade is allowed too), else the new gear. Fusing refreshes the material's toughness bonus.
export function fuse(k, g, mat) {
  if (!FUSE[mat] || !WEAPONS[k]) return null;
  const out = { ...(g || newGear(k)) };
  if (out.fuse) return null;
  out.fuse = mat; if (!unbreakable(k)) out.dur = Math.min(maxDur(k, out), out.dur + (FUSE[mat].dur || 0));
  return out;
}

// one landed hit. Returns 'ok', 'low' (just dropped under a fifth: warn), 'broke', or 'none' (never wears).
export function wear(k, g, n = 1) {
  if (unbreakable(k) || !g) return 'none';
  const before = g.dur; g.dur = Math.max(0, g.dur - n);
  if (g.dur <= 0) return 'broke';
  const lim = maxDur(k, g) * 0.2;
  return before > lim && g.dur <= lim ? 'low' : 'ok';
}

// make P.weapons / P.gear agree: every owned kind has gear, no gear for kinds not owned
export function syncGear(weapons, gear) {
  const out = {};
  for (const k of weapons) {
    const g = gear?.[k], d = weaponDef(k);
    if (g && typeof g === 'object') {
      const dur = Number.isFinite(g.dur) ? Math.max(0, Math.min(maxDur(k, g), Math.round(g.dur))) : d.dur;
      const fz = FUSE[g.fuse] ? g.fuse : null;
      out[k] = { dur: unbreakable(k) ? 0 : (dur > 0 ? dur : maxDur(k, { fuse: fz })), fuse: fz };
    } else out[k] = newGear(k);
  }
  return out;
}

// a kind picked up again: owned already → repaired to full (the new copy replaces the worn one)
export function gainWeapon(weapons, gear, k) {
  if (!WEAPONS[k]) return false;
  const had = weapons.includes(k); if (!had) weapons.push(k);
  gear[k] = newGear(k); return !had;
}
// a blade broke: drop it, fall back to the best one left
export function loseWeapon(weapons, gear, k) {
  const i = weapons.indexOf(k); if (i >= 0 && !unbreakable(k)) weapons.splice(i, 1);
  delete gear[k];
  return weapons.reduce((b, w) => (weaponDef(w).dmg > weaponDef(b).dmg ? w : b), weapons[0] || 'travel');
}

// what each enemy may drop besides its materials: [kind, chance]
export const WEAPON_DROPS = {
  mist: [['branch', 0.25], ['mistclub', 0.2], ['reed', 0.08]],
  archer: [['reed', 0.2], ['thunder', 0.1], ['tide', 0.08]],
  brute: [['stone', 0.6], ['ember', 0.2], ['glass', 0.15]],
};
