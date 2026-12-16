// 天轴回响 — weather and music rules. Pure logic: no three.js, no DOM, so tests/unit.mjs can run it in plain Node.
// Weather moves in "fronts": one global sequence of segments, each with a roll in [0,1). Each climate turns
// the same roll into its own weather, so the front that rains on the plains snows on 霜脊山 and is only
// wind and sand over 赤砂原. The world side (game/weather.js) draws it and feeds the effects in.

// cover: cloud cover 0..1; rain: precipitation 0..1; wind: 0..1; fog: fog density factor; light: daylight factor
// bolt: lightning; snow / dust: the precipitation is snow or blown sand instead of rain
export const WX = {
  clear: { name: '晴', icon: '☀', cover: 0.3, rain: 0, wind: 0.2, fog: 1, light: 1, bolt: 0, snow: 0, dust: 0 },
  cloudy: { name: '多云', icon: '⛅', cover: 0.62, rain: 0, wind: 0.4, fog: 1.2, light: 0.88, bolt: 0, snow: 0, dust: 0 },
  rain: { name: '雨', icon: '☂', cover: 0.85, rain: 0.7, wind: 0.5, fog: 1.7, light: 0.66, bolt: 0, snow: 0, dust: 0 },
  storm: { name: '雷雨', icon: '⚡', cover: 1, rain: 1, wind: 0.9, fog: 2, light: 0.5, bolt: 1, snow: 0, dust: 0 },
  mist: { name: '雾', icon: '≋', cover: 0.5, rain: 0, wind: 0.1, fog: 3.2, light: 0.84, bolt: 0, snow: 0, dust: 0 },
  snow: { name: '雪', icon: '❄', cover: 0.85, rain: 0.6, wind: 0.4, fog: 1.9, light: 0.8, bolt: 0, snow: 1, dust: 0 },
  dust: { name: '风沙', icon: '≈', cover: 0.3, rain: 0.5, wind: 1, fog: 2.4, light: 0.86, bolt: 0, snow: 0, dust: 1 },
};
const KEYS = ['cover', 'rain', 'wind', 'fog', 'light', 'bolt', 'snow', 'dust'];

// weights per climate, in order; the first is always 'clear' so a roll of 0 is clear everywhere
export const CLIMATES = {
  temperate: [['clear', 4], ['cloudy', 3], ['rain', 2], ['storm', 1], ['mist', 1]],
  cold: [['clear', 3], ['cloudy', 2], ['snow', 4], ['mist', 1]],
  arid: [['clear', 6], ['cloudy', 1], ['dust', 3]],
  sky: [['clear', 6], ['cloudy', 3], ['mist', 1]], // above the clouds: it never rains up there
  dark: [['clear', 1]], // under the ground
};

// which climate a place is in (the same circles as the region names in ui/ui.js)
export function climateAt(x, z, y = 0, dark = false) {
  if (dark) return 'dark';
  if (y > 120) return 'sky';
  if (Math.hypot(x, z + 320) < 190) return 'cold';
  if (Math.hypot(x - 260, z - 280) < 170) return 'arid';
  return 'temperate';
}

export function kindFor(climate, roll) {
  const w = CLIMATES[climate] || CLIMATES.temperate; const tot = w.reduce((s, [, n]) => s + n, 0);
  let acc = 0; for (const [k, n] of w) { acc += n / tot; if (roll < acc) return k; }
  return w[w.length - 1][0];
}

// deterministic hash in [0,1)
export function hash01(seed, i) { let h = (seed * 374761393 + i * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }

// segment i of the front sequence: how long it lasts, its roll and its wind direction
export const SEG_MIN = 150, SEG_MAX = 300, FADE = 25;
export function front(seed, i) {
  if (i === 0) return { len: 240, roll: 0, windDir: 0.6 }; // a new game starts with four calm minutes
  return { len: SEG_MIN + hash01(seed, i * 3 + 1) * (SEG_MAX - SEG_MIN), roll: hash01(seed, i * 3 + 2), windDir: hash01(seed, i * 3 + 3) * Math.PI * 2 };
}

// advance a weather clock { seed, seg, t } by dt; returns true when a new segment began
export function stepFront(w, dt) {
  w.t += dt; let moved = false;
  while (w.t >= front(w.seed, w.seg).len) { w.t -= front(w.seed, w.seg).len; w.seg++; moved = true; }
  return moved;
}

export function blendParams(a, b, k) {
  const o = {}; for (const key of KEYS) o[key] = a[key] + (b[key] - a[key]) * k; return o;
}

// the weather at the hero right now: the current segment blends in from the last one over FADE seconds
export function weatherNow(w, climate) {
  const cur = front(w.seed, w.seg), kind = kindFor(climate, cur.roll);
  const prev = w.seg > 0 ? kindFor(climate, front(w.seed, w.seg - 1).roll) : kind;
  const k = Math.min(1, w.t / FADE);
  return { kind, prev, k, p: blendParams(WX[prev], WX[kind], k), windDir: cur.windDir };
}

// the next n segments' weather for a climate (the map's forecast)
export function forecast(w, climate, n = 2) {
  const out = []; let left = front(w.seed, w.seg).len - w.t;
  for (let i = 1; i <= n; i++) { out.push({ kind: kindFor(climate, front(w.seed, w.seg + i).roll), inSec: left }); left += front(w.seed, w.seg + i).len; }
  return out;
}

// rain and fire: rain makes fires burn out faster (sim/elements.js) and a downpour stops dry grass catching
export const RAIN_GRASS = 0.3; // above this much rain dry grass will not catch (lightning still lights it)
export const grassCatches = (rain, bolt = false) => bolt || !(rain > RAIN_GRASS);
// climbing wet rock costs more stamina
export const climbCost = (rain, snow) => 1 + (snow ? 0 : rain * 0.45);

// lightning: seconds until the next strike in a storm, and where it lands relative to the hero
export const BOLT = { gapMin: 6, gapMax: 14, warn: 1.1, near: 0.18, r: 4, dmg: 4, foeDmg: 16 };
export function nextBolt(r1, bolt) { return bolt > 0.5 ? BOLT.gapMin + r1 * (BOLT.gapMax - BOLT.gapMin) : Infinity; }
export function boltSpot(r1, r2, r3) { // one strike in five lands close enough to be a threat
  const near = r1 < BOLT.near, d = near ? 6 + r2 * 4 : 22 + r2 * 40, a = r3 * Math.PI * 2;
  return { dx: Math.sin(a) * d, dz: Math.cos(a) * d, near };
}

// the game clock shown on the HUD: day fraction → "08:24"
export function clockText(t) { const m = Math.floor((((t % 1) + 1) % 1) * 1440 + 1e-6) % 1440; return `${String(m / 60 | 0).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }

// ---------- music ----------
// ctx: { region, night (0..1), wx (weather kind), combat (foes on the hero), boss, shrine, dark, alt }
// Returns the piece to play: its key (a change cross-fades), tempo, scale and which layers sound.
export const PIECES = {
  village: { bpm: 84, scale: [62, 64, 66, 69, 71, 74, 76, 78], layers: ['pad', 'mel', 'bass'], energy: 0.5 },
  field: { bpm: 80, scale: [62, 64, 66, 68, 69, 71, 73, 74, 76], layers: ['pad', 'mel', 'arp'], energy: 0.55 },
  forest: { bpm: 70, scale: [62, 64, 65, 67, 69, 71, 72, 74], layers: ['pad', 'mel', 'bass'], energy: 0.4 },
  lake: { bpm: 64, scale: [64, 66, 68, 71, 73, 76, 78], layers: ['pad', 'mel'], energy: 0.3 },
  desert: { bpm: 92, scale: [62, 63, 66, 67, 69, 70, 73, 74], layers: ['pad', 'mel', 'bass', 'perc'], energy: 0.6 },
  frost: { bpm: 56, scale: [69, 71, 72, 76, 77, 81, 83], layers: ['pad', 'bell'], energy: 0.25 },
  sky: { bpm: 72, scale: [67, 69, 71, 74, 76, 79, 81, 83], layers: ['pad', 'arp', 'bell'], energy: 0.45 },
  night: { bpm: 60, scale: [57, 60, 62, 64, 67, 69, 72, 74], layers: ['pad', 'mel'], energy: 0.25 },
  rain: { bpm: 58, scale: [57, 59, 60, 62, 64, 65, 67, 69], layers: ['pad', 'mel'], energy: 0.2 },
  storm: { bpm: 66, scale: [50, 53, 55, 57, 58, 60, 62], layers: ['pad', 'bass', 'perc'], energy: 0.45 },
  dark: { bpm: 48, scale: [48, 51, 53, 54, 58, 60, 63], layers: ['pad', 'bass', 'bell'], energy: 0.2 },
  shrine: { bpm: 52, scale: [60, 62, 64, 66, 68, 70, 72, 76], layers: ['pad', 'mel'], energy: 0.25 },
  combat: { bpm: 118, scale: [57, 60, 62, 63, 64, 67, 69], layers: ['bass', 'perc', 'mel'], energy: 0.85 },
  boss: { bpm: 132, scale: [50, 53, 55, 56, 58, 62, 65], layers: ['bass', 'perc', 'mel', 'pad'], energy: 1 },
};
const REGION_PIECE = { 晨钟村: 'village', 苔语林: 'forest', 镜湖: 'lake', 赤砂原: 'desert', 霜脊山: 'frost', 天轴遗址: 'field', 苍垣原野: 'field', 云上浮岛: 'sky', 天轴之冠: 'sky' };
export function pickPiece(c) {
  if (c.boss) return 'boss';
  if (c.shrine) return 'shrine';
  if (c.combat > 0) return 'combat';
  if (c.dark) return 'dark';
  if (c.wx === 'storm') return 'storm';
  if (c.wx === 'rain' || (c.wx === 'snow' && c.region !== '霜脊山')) return 'rain';
  if (c.alt > 120) return 'sky';
  if (c.night > 0.5) return 'night';
  return REGION_PIECE[c.region] || 'field';
}
