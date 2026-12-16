// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';

// ---------- shared state ----------
const P = {
  pos: new THREE.Vector3(-60, 0, 128), vel: new THREE.Vector3(), yaw: Math.PI, state: 'ground', hp: 12, maxHp: 12, st: 100, maxSt: 100, ex: false, en: 100,
  inv: { apple: 3, mush: 0, gold: 0, pepper: 0, lotus: 0, cryst: 0, horn: 0 }, foods: [], arrows: 10, weapons: ['travel'], weapon: 'travel', gear: { travel: { dur: 0, fuse: null } }, arrowFuse: null,
  abil: [false, false, false, false], sel: 0, inv0: 0, atkT: 0, combo: 0, comboT: 0, aim: false, bowCd: 0, climbT: 0, climb: null, zip: null, roll: 0, rollDir: new THREE.Vector3(),
  lastSafe: new THREE.Vector3(-60, 0, 128), safeT: 0, atkBuff: 0, hurtT: 0, stDelay: 0, fallStart: 0, airT: 0, anim: 0,
};
const RAD = 0.42, HEIGHT = 1.75;
const camFwd = new THREE.Vector3();
const dlg = { open: false, q: [], cb: null, typing: 0, full: '' };
const Q = { main: 0, shrines: [false, false, false, false], shroom: 0, opened: [], intro: 0, bossIntro: 0, seeds: 0, visited: {}, seedGot: {}, roots: [false, false, false, false, false, false, false, false], camps: {}, arc: 0, side: { bounty: 0, bell: 0 }, bellGot: {}, comp: { li: false, ling: false }, compOn: '', bossDown: {}, wx: { seed: 0, seg: 0, t: 0 }, pins: [] };
const dayNight = { t: 0.32, len: 600, night: 0 };
// Touch controls are the starting mode only when the primary pointer is coarse (phones, tablets).
// A touchscreen laptop starts with mouse controls and switches whenever the other input is used (game/touch.js).
let isTouch = matchMedia('(pointer: coarse)').matches;
const canTouch = isTouch || 'ontouchstart' in window || navigator.maxTouchPoints > 0;
function setTouchMode(on) { isTouch = on; }
const T = { lx: 0, ly: 0, jump: false, jumpHeld: false, attack: false, roll: false, use: false, sprint: false, abil: false, aim: false, cycle: false, comp: false };
const perf = { t: 0, n: 0, lowSince: 0, userSet: false };

export { P, RAD, HEIGHT, dayNight, camFwd, Q, T, dlg, isTouch, canTouch, setTouchMode, perf };
