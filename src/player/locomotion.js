// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { S, angDiff, clamp, fn, lerp } from '../core/util.js';
import { HEIGHT, P, RAD, T } from '../core/state.js';
import { flashHud, toast } from '../core/hud.js';
import { emit } from '../core/particles.js';
import { audio } from '../core/audio.js';
import { SEA, biome, terrainGrad, terrainH } from '../world/terrain.js';
import { groundAt, inFoot, nearCols, pushOut } from '../world/colliders.js';
import { houses } from '../world/structures.js';
import { updrafts } from '../world/updrafts.js';
import { WEAPONS } from './player.js';
import { weaponDmg } from '../sim/gear.js';
import { climbCost } from '../sim/weather.js';
import { act, down, pad } from './input.js';
import { cam } from './camera.js';

// ---------- player update ----------
Object.assign(fn, { wishDir, hurt }); // called from earlier modules
S.inShrine = null;
const G = 25;
function inUpdraft(p) {
  for (const u of updrafts) if (u.active && (p.x - u.x) ** 2 + (p.z - u.z) ** 2 < u.r * u.r && p.y > u.y0 - 2 && p.y < u.top) return u;
  return null;
}
const outsideWx = () => S.wx && !S.inShrine; // weather (game/weather.js) applies outdoors only
function useStamina(n) { P.st = Math.max(0, P.st - n); P.stDelay = 0.9; if (P.st <= 0) P.ex = true; }
function wishDir() {
  let mx = (down('KeyD') ? 1 : 0) - (down('KeyA') ? 1 : 0) + pad.lx + T.lx, my = (down('KeyW') ? 1 : 0) - (down('KeyS') ? 1 : 0) - pad.ly - T.ly;
  const l = Math.hypot(mx, my); if (l > 1) { mx /= l; my /= l; }
  const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
  return { x: fx * my + rx * mx, z: fz * my + rz * mx, mag: Math.min(1, l), mx, my };
}
function insideHouse(p, margin = 0) { for (const h of houses) { const dx = p.x - h.x, dz = p.z - h.z, c = Math.cos(h.rot), sn = Math.sin(h.rot); if (Math.abs(dx * c - dz * sn) < h.W / 2 + margin && Math.abs(dx * sn + dz * c) < h.D / 2 + margin && p.y < h.y + h.H + 0.5) return h; } return null; }
function headroom(x, y, z, h = 1.7) { for (const c of nearCols(x, z, 0.5)) { if (!c.house || !inFoot(c, x, z, 0.3)) continue; if (c.y0 < y + h && c.y1 > y + 0.05) return false; } return true; }
// the surface being climbed: terrain, or a boulder's dome (a half ellipsoid over its collider)
function domeH(c, x, z) { const D = c.dome, q = 1 - ((x - c.x) ** 2 + (z - c.z) ** 2) / (D.R * D.R); return Math.max(terrainH(x, z), D.y + D.H * Math.sqrt(Math.max(0, q))); }
function climbH(C, x, z) { return C.kind === 'dome' ? domeH(C.c, x, z) : terrainH(x, z); }
function climbGrad(C, x, z) { if (C.kind !== 'dome') return terrainGrad(x, z); const e = 0.3; return [(domeH(C.c, x + e, z) - domeH(C.c, x - e, z)) / (2 * e), (domeH(C.c, x, z + e) - domeH(C.c, x, z - e)) / (2 * e)]; }
// step onto a boulder: put the hero on its dome just inside the rim, facing it
function startDome(c, nx, nz) {
  const D = c.dome, d = Math.hypot(P.pos.x - c.x, P.pos.z - c.z) || 1, k = Math.min(d, D.R * 0.9) / d;
  const x = c.x + (P.pos.x - c.x) * k, z = c.z + (P.pos.z - c.z) * k, h = domeH(c, x, z);
  if (h - P.pos.y < 0.6) return false; // low enough to step over / stand on
  if (!startClimb('dome', new THREE.Vector3(nx, 0, nz), c)) return false;
  P.pos.set(x, h, z); return true;
}
function startClimb(kind, n, c) {
  if (P.st <= 1 || P.ex) return false;
  if (c && c.house && insideHouse(P.pos, -0.05)) return false; // no climbing house walls from the inside
  P.state = 'climb'; P.climb = { kind, nx: n.x, nz: n.z, c }; P.vel.set(0, 0, 0); P.yaw = Math.atan2(n.x, n.z); return true;
}
function land() {
  const vy = P.vel.y;
  if (P.state === 'air' && vy < -20) { const dmg = vy < -40 ? 99 : Math.ceil((-vy - 20) * 0.55); hurt(dmg, null, true); cam.shake = 0.3; }
  if (vy < -6) { P.landT = Math.min(0.35, -vy * 0.012); footDust(P.pos, Math.min(18, -vy * 0.8)); }
  P.state = 'ground'; P.vel.y = 0; P.airT = 0; audio.sfx('land');
}
function dustColor(x, z) { const h = terrainH(x, z), b = biome(x, z, h); return b === 'desert' ? 0xe8cf9a : b === 'snow' ? 0xffffff : S.inShrine ? 0x8fa0b0 : 0xc8b890; }
function footDust(p, n = 4) { emit(new THREE.Vector3(p.x, p.y + 0.08, p.z), n | 0, dustColor(p.x, p.z), 1.6, 0.5, 0.35, 1.5, 0.3); }
function updatePlayer(dt) {
  const w = wishDir();
  if (P.sit) { // seated on a chair: stay put until the player moves or jumps
    if (w.mag > 0.3 || act.jump() || P.state !== 'ground') { P.sit = null; }
    else { P.pos.copy(P.sit.pos); P.vel.set(0, 0, 0); P.yaw = P.sit.yaw; P.st = Math.min(P.maxSt, P.st + 30 * dt); return; }
  }
  P.sprinting = false; P.hurtT = Math.max(0, P.hurtT - dt); P.atkBuff = Math.max(0, P.atkBuff - dt);
  const up = inUpdraft(P.pos);
  // stamina regen
  P.stDelay -= dt;
  if ((P.state === 'ground' || P.state === 'roll') && P.stDelay <= 0) { P.st = Math.min(P.maxSt, P.st + (P.ex ? 26 : 40) * dt); if (P.ex && P.st >= P.maxSt * 0.35) P.ex = false; }
  P.en = Math.min(100, P.en + (P.state === 'ground' ? 14 : 5) * dt);
  P.aim = act.aim() && (P.state === 'ground' || P.state === 'air' || P.state === 'glide') && !S.abilAiming;
  const tryAttack = act.attack() && !P.aim && !S.abilAiming && P.atkT <= 0 && (P.state === 'ground' || P.state === 'air');
  if (tryAttack) { const wpn = WEAPONS[P.weapon]; P.combo = P.comboT > 0 ? (P.combo + 1) % 3 : 0; P.atkT = 0.42 / wpn.spd; P.atkHit = false; P.comboT = 0.75; audio.sfx('swing'); }
  P.comboT -= dt;
  if (P.atkT > 0) { P.atkT -= dt; const wpn = WEAPONS[P.weapon]; if (!P.atkHit && P.atkT < 0.3 / wpn.spd) { P.atkHit = true; fn.meleeHit(weaponDmg(P.weapon, P.gear[P.weapon]) * (P.combo === 2 ? 1.6 : 1) * (P.atkBuff > 0 ? 1.5 : 1)); } }
  // bow
  P.bowCd -= dt;
  if (P.aim && act.arrowCycle()) fn.cycleArrowFuse();
  if (P.aim && act.shoot() && P.bowCd <= 0) { if (P.arrows > 0) { fn.shootArrow(); P.bowCd = 0.45; } else toast('没有箭了'); }

  const st = P.state;
  if (st === 'ground') {
    if (act.roll()) { P.state = 'roll'; P.roll = 0.42; const l = Math.hypot(w.x, w.z); P.rollDir.set(l > 0.1 ? w.x / l : -Math.sin(P.yaw), 0, l > 0.1 ? w.z / l : -Math.cos(P.yaw)); P.hurtT = Math.max(P.hurtT, 0.35); audio.sfx('roll'); return; }
    let sp = 7.2;
    if (act.sprint() && w.mag > 0.2 && !P.ex && !P.aim) { sp = 11.5; P.sprinting = true; useStamina(16 * dt); }
    if (P.aim || P.atkT > 0) sp = 3;
    const ws = w.mag < 0.6 && w.mag > 0 ? sp * 0.55 : sp;
    const accR = w.mag > 0.1 ? 9 : 11; P.vel.x = lerp(P.vel.x, w.x * ws, Math.min(1, dt * accR)); P.vel.z = lerp(P.vel.z, w.z * ws, Math.min(1, dt * accR));
    // steep slope check
    const nx = P.pos.x + P.vel.x * dt, nz = P.pos.z + P.vel.z * dt;
    const [gx, gz] = terrainGrad(nx, nz), sl = Math.hypot(gx, gz);
    const onTerrain = groundAt(P.pos.x, P.pos.z, P.pos.y).col === null;
    if (onTerrain && sl > 1.15 && w.mag > 0.3 && (gx * w.x + gz * w.z) / sl / w.mag > -0.15) {
      // any approach except straight downhill can grab the slope and start climbing
      P.tclimbT = (P.tclimbT || 0) + dt;
      if (P.tclimbT > 0.12 && startClimb('terrain', new THREE.Vector3(-gx, 0, -gz).normalize(), null)) return;
      P.vel.x *= 0.1; P.vel.z *= 0.1;
    } else P.tclimbT = 0;
    P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt;
    const wall = pushOut(P.pos, RAD, HEIGHT);
    if (!wall) P.climbT = 0;
    if (wall && (wall.c.climb || wall.c.dome) && (w.x * -wall.nx + w.z * -wall.nz) > 0.6) { P.climbT += dt * 2; if (P.climbT > 0.2 && (wall.c.dome ? startDome(wall.c, wall.nx, wall.nz) : startClimb('col', new THREE.Vector3(wall.nx, 0, wall.nz), wall.c))) return; }
    const g = groundAt(P.pos.x, P.pos.z, P.pos.y);
    // slide down very steep terrain
    const [sgx, sgz] = terrainGrad(P.pos.x, P.pos.z);
    if (!g.col && Math.hypot(sgx, sgz) > 1.3 && (w.x * sgx + w.z * sgz) <= 0.2) { P.pos.x -= sgx * 4 * dt; P.pos.z -= sgz * 4 * dt; }
    if (g.h < P.pos.y - 0.5 - Math.hypot(P.vel.x, P.vel.z) * dt * 1.6) { P.state = 'air'; P.vel.y = 0; P.fallStart = P.pos.y; }
    else P.pos.y = g.h;
    if (g.col && g.col.mover) { P.pos.x += g.col.dx || 0; P.pos.z += g.col.dz || 0; }
    if (act.jump()) { P.state = 'air'; P.vel.y = 8.8; audio.sfx('jump'); }
    if (up && up.top - P.pos.y > 4) { P.state = 'air'; P.vel.y = 12; audio.sfx('wind'); }
    if (P.pos.y < SEA - 0.9 && terrainH(P.pos.x, P.pos.z) < SEA - 1 && !S.inShrine) P.state = 'swim';
    P.safeT += dt; if (P.safeT > 1 && !g.col?.temp && Math.hypot(sgx, sgz) < 0.6 && P.pos.y > SEA + 0.5) { P.safeT = 0; P.lastSafe.copy(P.pos); }
  } else if (st === 'roll') {
    P.roll -= dt; const sp = 12 * (P.roll / 0.42 + 0.3);
    P.pos.x += P.rollDir.x * sp * dt; P.pos.z += P.rollDir.z * sp * dt; pushOut(P.pos, RAD, HEIGHT);
    const g = groundAt(P.pos.x, P.pos.z, P.pos.y); if (g.h < P.pos.y - 0.8) { P.state = 'air'; P.vel.set(P.rollDir.x * 6, 0, P.rollDir.z * 6); } else P.pos.y = g.h;
    if (P.roll <= 0) P.state = 'ground';
  } else if (st === 'air' || st === 'glide') {
    P.airT += dt;
    const glide = st === 'glide';
    if (glide) {
      const l = Math.hypot(w.x, w.z); const dx = l > 0.1 ? w.x : -Math.sin(P.yaw) * 0.6, dz = l > 0.1 ? w.z : -Math.cos(P.yaw) * 0.6;
      const wv = outsideWx() ? S.wx.wind * 2.4 : 0; // the weather's wind carries the glider (stage 4)
      P.vel.x = lerp(P.vel.x, dx * 10 + Math.sin(S.wx?.windDir || 0) * wv, dt * 2.2); P.vel.z = lerp(P.vel.z, dz * 10 + Math.cos(S.wx?.windDir || 0) * wv, dt * 2.2);
      P.vel.y = up ? lerp(P.vel.y, up.top - P.pos.y > 6 ? 24 : 2, dt * 7) : lerp(P.vel.y, -2.6, dt * 4);
      if (!up) useStamina(3.2 * dt);
      if (P.st <= 0 || act.jump()) { P.state = 'air'; audio.sfx('fold'); }
    } else {
      P.vel.x = lerp(P.vel.x, w.x * 7, dt * (P.vel.y > 0 ? 3 : 2)); P.vel.z = lerp(P.vel.z, w.z * 7, dt * (P.vel.y > 0 ? 3 : 2));
      P.vel.y -= G * dt;
      if (up) P.vel.y = lerp(P.vel.y, up.top - P.pos.y > 4 ? 24 : 0, dt * 3);
      P.vel.y = Math.max(P.vel.y, -55);
      const gb = groundAt(P.pos.x, P.pos.z, P.pos.y);
      if (act.jump() && P.pos.y - gb.h > 2.2 && P.st > 0 && !P.ex) { P.state = 'glide'; audio.sfx('glide'); }
    }
    P.pos.addScaledVector(P.vel, dt);
    const wall = pushOut(P.pos, RAD, HEIGHT);
    if (wall && (wall.c.climb || wall.c.dome) && (w.x * -wall.nx + w.z * -wall.nz) > 0.5 && P.vel.y < 7) { if (wall.c.dome ? startDome(wall.c, wall.nx, wall.nz) : startClimb('col', new THREE.Vector3(wall.nx, 0, wall.nz), wall.c)) return; }
    const th = terrainH(P.pos.x, P.pos.z);
    if (th > P.pos.y + 0.3) {
      const [gx, gz] = terrainGrad(P.pos.x, P.pos.z);
      if (Math.hypot(gx, gz) > 1.1 && w.mag > 0.1 && startClimb('terrain', new THREE.Vector3(-gx, 0, -gz).normalize(), null)) { P.pos.y = th; return; }
    }
    const g = groundAt(P.pos.x, P.pos.z, P.pos.y - P.vel.y * dt);
    if (P.pos.y <= g.h && P.vel.y <= 0.5) { P.pos.y = g.h; if (glide) { P.state = 'ground'; P.vel.y = 0; P.landT = 0.12; footDust(P.pos, 6); } else land(); }
    if (P.pos.y < SEA - 0.9 && th < SEA - 1 && !S.inShrine) { P.state = 'swim'; P.vel.y = 0; audio.sfx('splash'); }
  } else if (st === 'climb') {
    const C = P.climb; const moving = Math.abs(w.my) + Math.abs(w.mx) > 0.1;
    useStamina((moving ? 9 : 2) * dt * (outsideWx() ? climbCost(S.wx.rain, S.wx.snow || S.wx.dust) : 1)); // wet rock is slippery
    let vUp = w.my * 2.8, vLat = w.mx * 2.6;
    if (act.jump() && P.st > 5) { P.climbBoost = 0.3; useStamina(18); audio.sfx('jump'); }
    const boost = P.climbBoost > 0;
    if (boost) { P.climbBoost -= dt; vUp = 9; }
    if (act.roll() || P.st <= 0 || P.ex) { P.state = 'air'; P.vel.set(C.nx * 3, 0, C.nz * 3); P.climb = null; return; }
    const tx = C.nz, tz = -C.nx; // tangent (right when facing wall)
    if (C.kind === 'terrain' || C.kind === 'dome') {
      // free climbing: movement follows the camera-relative stick/keys in any direction along the surface
      if (C.kind === 'dome' && C.c.dead) { P.state = 'air'; P.climb = null; return; }
      const wl = Math.hypot(w.x, w.z);
      let dx = 0, dz = 0;
      if (wl > 0.05) { dx = w.x / wl; dz = w.z / wl; }
      else if (boost) { const [gx0, gz0] = climbGrad(C, P.pos.x, P.pos.z); const l0 = Math.hypot(gx0, gz0) || 1; dx = gx0 / l0; dz = gz0 / l0; }
      if (dx || dz) {
        const [gx, gz] = climbGrad(C, P.pos.x, P.pos.z);
        const along = gx * dx + gz * dz; // rise per horizontal metre in the travel direction
        const spd = (boost ? 7.5 : 2.8) * Math.min(1, Math.max(wl, boost ? 1 : 0));
        const hs = spd / Math.sqrt(1 + along * along); // constant speed along the slope surface
        P.pos.x += dx * hs * dt; P.pos.z += dz * hs * dt;
      }
      pushOut(P.pos, RAD, HEIGHT, C.kind === 'dome' ? C.c : null);
      if (C.kind === 'dome' && Math.hypot(P.pos.x - C.c.x, P.pos.z - C.c.z) > C.c.dome.R * 0.97) { // slid off the rim
        P.pos.y = terrainH(P.pos.x, P.pos.z); P.state = 'ground'; P.climb = null; return;
      }
      P.pos.y = climbH(C, P.pos.x, P.pos.z);
      const [g2x, g2z] = climbGrad(C, P.pos.x, P.pos.z), s2 = Math.hypot(g2x, g2z);
      if (s2 < 0.95) { if (C.kind === 'dome') P.pos.y = groundAt(P.pos.x, P.pos.z, P.pos.y + 0.6).h; P.state = 'ground'; P.climb = null; return; }
      C.nx = -g2x / s2; C.nz = -g2z / s2; // outward (downhill) normal of the slope
      P.yaw = Math.atan2(C.nx, C.nz); // always face the slope while climbing, never turn with movement
    } else {
      const c = C.c;
      if (c.dead) { P.state = 'air'; P.climb = null; return; }
      const rightX = Math.cos(cam.yaw), rightZ = -Math.sin(cam.yaw); // screen right in world space
      const lat = vLat * ((tx * rightX + tz * rightZ) >= 0 ? 1 : -1);
      P.pos.y += vUp * dt;
      if (c.t === 'cyl') {
        const ang = Math.atan2(P.pos.z - c.z, P.pos.x - c.x) - (lat * dt) / (c.r + RAD);
        P.pos.x = c.x + Math.cos(ang) * (c.r + RAD); P.pos.z = c.z + Math.sin(ang) * (c.r + RAD); C.nx = Math.cos(ang); C.nz = Math.sin(ang);
      } else {
        P.pos.x += tx * lat * dt; P.pos.z += tz * lat * dt;
        P.pos.x = C.nx ? (C.nx > 0 ? c.x1 + RAD : c.x0 - RAD) : clamp(P.pos.x, c.x0 + 0.1, c.x1 - 0.1);
        P.pos.z = C.nz ? (C.nz > 0 ? c.z1 + RAD : c.z0 - RAD) : clamp(P.pos.z, c.z0 + 0.1, c.z1 - 0.1);
      }
      P.yaw = Math.atan2(C.nx, C.nz);
      if (P.pos.y > c.y1 - 1.0 && !headroom(P.pos.x - C.nx * (RAD + 0.5), c.y1, P.pos.z - C.nz * (RAD + 0.5))) { P.pos.y = Math.min(P.pos.y, c.y1 - 1.0); }
      else if (P.pos.y > c.y1 - 1.0) { // mantle
        P.pos.x -= C.nx * (RAD + 0.5); P.pos.z -= C.nz * (RAD + 0.5); P.pos.y = c.y1; P.state = 'ground'; P.climb = null; P.vel.set(0, 0, 0); return;
      }
      const g = groundAt(P.pos.x + C.nx * 0.3, P.pos.z + C.nz * 0.3, P.pos.y);
      if (P.pos.y <= g.h && w.my < 0) { P.pos.y = g.h; P.state = 'ground'; P.climb = null; return; }
      if (P.pos.y < g.h) P.pos.y = g.h;
      // another wall overrides
      pushOut(P.pos, RAD, HEIGHT);
    }
  } else if (st === 'swim') {
    let sp = 3.4; if (act.sprint() && !P.ex) { sp = 6.5; useStamina(22 * dt); }
    if (w.mag > 0.1) useStamina(1.5 * dt); else P.st = Math.min(P.maxSt, P.st + 4 * dt);
    P.vel.x = lerp(P.vel.x, w.x * sp, dt * 4); P.vel.z = lerp(P.vel.z, w.z * sp, dt * 4);
    P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt; P.pos.y = lerp(P.pos.y, SEA - 1.15, dt * 5);
    pushOut(P.pos, RAD, HEIGHT);
    const g = groundAt(P.pos.x, P.pos.z, P.pos.y + 0.6);
    if (g.h > SEA - 1.3) { P.pos.y = Math.max(P.pos.y, g.h); P.state = 'ground'; }
    if (P.ex && P.st <= 0) { hurt(4, null, true); toast('体力耗尽，被冲回了岸边'); P.pos.copy(P.lastSafe); P.state = 'ground'; P.st = P.maxSt; P.ex = false; }
  } else if (st === 'zip') {
    const Z = P.zip; Z.t += dt;
    const d = Z.to.clone().sub(P.pos); const L = d.length();
    if (L < 0.9 || Z.t > 2.2) { zipArrive(Z); return; }
    P.pos.addScaledVector(d.normalize(), Math.min(L, 34 * dt));
    P.yaw = Math.atan2(-d.x, -d.z);
  }
  // facing
  if (P.state === 'ground' || P.state === 'air' || P.state === 'glide' || P.state === 'swim' || P.state === 'roll') {
    let ty = null;
    if (P.aim || S.abilAiming) ty = cam.yaw; else if (P.state === 'roll') ty = Math.atan2(-P.rollDir.x, -P.rollDir.z); else if (w.mag > 0.1) ty = Math.atan2(-w.x, -w.z);
    if (ty !== null) P.yaw += angDiff(P.yaw, ty) * Math.min(1, dt * (P.aim || S.abilAiming ? 14 : P.state === 'glide' ? 4 : 10));
  }
  // fell out of world / shrine
  if (S.inShrine && P.pos.y < -18) { hurt(2, null, true); P.pos.copy(S.inShrine.start); P.vel.set(0, 0, 0); P.state = 'ground'; }
  if (!S.inShrine && P.pos.y < -40) { P.pos.copy(P.lastSafe); P.vel.set(0, 0, 0); P.state = 'ground'; }
  // world bounds
  if (!S.inShrine) { const d = Math.hypot(P.pos.x, P.pos.z); if (d > 490) { P.pos.x *= 490 / d; P.pos.z *= 490 / d; } }
}
function zipArrive(Z) {
  const n = Z.normal;
  if (n.y > 0.6) { P.pos.copy(Z.to); P.state = 'ground'; P.vel.set(0, 0, 0); return; }
  if (Z.col && Z.col.y1 - Z.to.y < 4.5) { P.pos.set(Z.to.x - n.x * (RAD + 0.6), Z.col.y1, Z.to.z - n.z * (RAD + 0.6)); P.state = 'ground'; P.vel.set(0, 0, 0); return; }
  if (Z.col && Z.col.dome) { P.pos.copy(Z.to); if (startDome(Z.col, n.x, n.z)) return; }
  if (Z.col && Z.col.climb) { P.pos.copy(Z.to); if (startClimb('col', new THREE.Vector3(n.x, 0, n.z).normalize(), Z.col)) return; }
  if (!Z.col) { const [gx, gz] = terrainGrad(Z.to.x, Z.to.z); if (Math.hypot(gx, gz) > 0.95) { P.pos.copy(Z.to); P.pos.y = terrainH(P.pos.x, P.pos.z); if (startClimb('terrain', new THREE.Vector3(-gx, 0, -gz).normalize(), null)) return; } else { P.pos.copy(Z.to); P.pos.y = terrainH(Z.to.x, Z.to.z); P.state = 'ground'; return; } }
  P.state = 'air'; P.vel.set(0, 6, 0);
}
function hurt(n, from, env = false) {
  if (P.hurtT > 0 && !env) return; if (P.state === 'dead') return;
  P.hp -= n; P.hurtT = 0.9; cam.shake = 0.25; audio.sfx('hurt'); flashHud();
  if (from && P.state !== 'climb') { const d = P.pos.clone().sub(from); d.y = 0; d.normalize(); P.vel.set(d.x * 8, 5, d.z * 8); if (P.state === 'ground') P.state = 'air'; }
  if (P.hp <= 0) { P.hp = 0; fn.die(); }
}

export { G, climbGrad, climbH, hurt, footDust, updatePlayer, wishDir };
