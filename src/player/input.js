// 天轴回响 — original open-world adventure. All content original.
import { S, fn } from '../core/util.js';
import { canvas } from '../core/renderer.js';
import { P, dlg, isTouch } from '../core/state.js';
import { uiOpen } from '../core/hud.js';
import { audio } from '../core/audio.js';

// ---------- input ----------
const keys = new Set(), pressed = new Set(); let mbL = false, mbR = false; S.mouseDX = 0; S.mouseDY = 0; S.mbLp = false; S.wheel = 0;
const pad = { lx: 0, ly: 0, rx: 0, ry: 0, b: [], pb: [] };
addEventListener('keydown', (e) => { if (e.code === 'Tab') e.preventDefault(); if (!keys.has(e.code)) pressed.add(e.code); keys.add(e.code); fn.onAnyKey(e); });
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mbL = mbR = false; });
canvas.addEventListener('mousedown', (e) => {
  if (!locked && !uiOpen() && !isTouch) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (_) {} }
  if (e.button === 0) { mbL = true; S.mbLp = true; } if (e.button === 2) mbR = true;
  audio.init();
});
addEventListener('mouseup', (e) => { if (e.button === 0) mbL = false; if (e.button === 2) mbR = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
let locked = false, dragging = false;
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; if (!locked && S.gameOn && !uiOpen() && !dlg.open && !isTouch) fn.openMenu('sys'); /* not when a touch took over */ });
addEventListener('mousemove', (e) => { if (locked) { S.mouseDX += e.movementX; S.mouseDY += e.movementY; } else if (e.buttons & 1 && S.gameOn && !uiOpen()) { S.mouseDX += e.movementX * 1.5; S.mouseDY += e.movementY * 1.5; } });
addEventListener('wheel', (e) => { S.wheel += Math.sign(e.deltaY); }, { passive: true });
const down = (c) => keys.has(c), tap = (c) => pressed.has(c);
function pollPad() {
  const gp = navigator.getGamepads ? [...navigator.getGamepads()].find((g) => g) : null;
  pad.pb = pad.b; pad.b = [];
  if (!gp) { pad.lx = pad.ly = pad.rx = pad.ry = 0; return; }
  const dz = (v) => (Math.abs(v) < 0.15 ? 0 : v);
  pad.lx = dz(gp.axes[0]); pad.ly = dz(gp.axes[1]); pad.rx = dz(gp.axes[2]); pad.ry = dz(gp.axes[3]);
  pad.b = gp.buttons.map((b) => b.pressed);
}
const pb = (i) => !!pad.b[i], pbt = (i) => !!pad.b[i] && !pad.pb[i];
const act = {
  jump: () => tap('Space') || pbt(0), jumpHeld: () => down('Space') || pb(0),
  sprint: () => down('ShiftLeft') || down('ShiftRight') || pb(1),
  attack: () => S.mbLp || pbt(2) || (pbt(7) && !P.aim),
  interact: () => tap('KeyE') || pbt(3),
  aim: () => mbR || pb(6), shoot: () => S.mbLp || pbt(7),
  roll: () => tap('KeyC') || pbt(13),
  abilHeld: () => down('KeyQ') || pb(5), abilCycle: () => pbt(4),
  arrowCycle: () => tap('KeyX') || pbt(12),
  comp: () => tap('KeyG') || pbt(14), // companion skill (stage 3)
};

export { pad, down, act, tap, pbt, keys, pressed, pollPad };
