// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { aimBone, limbIK, worldRot } from '../render/skinned.js';
import { S, angDiff, clamp, lerp } from '../core/util.js';
import { P, dlg } from '../core/state.js';
import { audio } from '../core/audio.js';
import { groundAt } from '../world/colliders.js';
import { WEAPONS, owl, pm, setSwordModel, swordToBack, swordToHand } from './player.js';
import { climbGrad, climbH, footDust } from './locomotion.js';
import { promptTarget } from '../ui/ui.js';

// ---------- animation ----------
S.animT = 0;
const SPR = {};
// critically-damped-ish spring per channel; sub-stepped so it stays stable on slow frames
function spring(key, target, dt, k = 170, c = 22) {
  let st = SPR[key]; if (!st) st = SPR[key] = { x: target, v: 0 };
  let t = dt; while (t > 0) { const h = Math.min(t, 1 / 120); st.v += (k * (target - st.x) - c * st.v) * h; st.x += st.v * h; t -= h; }
  return st.x;
}
// gait table: clip, game speed at which it plays 1:1, metres travelled per clip cycle
const GAIT = [['Walk_Loop', 1.6, 1.5], ['Jog_Fwd_Loop', 4.2, 3.7], ['Sprint_Loop', 9.5, 5.2]];
const UP = new THREE.Vector3(0, 1, 0), _rq = new THREE.Quaternion(), _d = new THREE.Vector3();
const _pole = new THREE.Vector3(), _ip = new THREE.Vector3(), _tq = new THREE.Quaternion(), _clN = new THREE.Vector3(), _clU = new THREE.Vector3(), _clR = new THREE.Vector3(), _clM = new THREE.Matrix4();
const rootDir = (x, y, z) => _d.set(x, y, z).applyQuaternion(pm.root.getWorldQuaternion(_rq)).clone();
function animatePlayer(dt) {
  S.animT += dt; const r = pm.root; r.position.copy(P.pos);
  const surfClimb = P.state === 'climb' && (P.climb.kind === 'terrain' || P.climb.kind === 'dome');
  let off = 0;
  if (surfClimb) {
    // lie flat on the slope: +Y follows the uphill tangent, -Z faces into the rock, +X stays along the contour
    const [gx, gz] = climbGrad(P.climb, P.pos.x, P.pos.z), sl = Math.max(0.01, Math.hypot(gx, gz));
    const inv = 1 / Math.sqrt(1 + sl * sl);
    _clN.set(-gx * inv, inv, -gz * inv); // outward surface normal
    _clU.set((gx / sl) * inv, sl * inv, (gz / sl) * inv); // uphill tangent
    _clR.crossVectors(_clU, _clN).normalize(); // across the slope
    _clM.makeBasis(_clR, _clU, _clN);
    _tq.setFromRotationMatrix(_clM); off = 0.26;
  } else {
    if (P.state === 'climb') { r.position.x += P.climb.nx * -0.05; r.position.z += P.climb.nz * -0.05; }
    _tq.setFromAxisAngle(UP, P.yaw);
  }
  // ease into and out of the climbing pose instead of snapping the body upright or flat
  if (surfClimb) P.qBlendT = 0.45; else P.qBlendT = Math.max(0, (P.qBlendT || 0) - dt);
  if (P.qBlendT > 0) r.quaternion.slerp(_tq, Math.min(1, dt * 11)); else r.quaternion.copy(_tq);
  P.clOff = lerp(P.clOff || 0, off, Math.min(1, dt * 11));
  if (P.clOff > 0.002) r.position.addScaledVector(_clN, P.clOff);
  setSwordModel(P.weapon, P.gear[P.weapon]?.fuse);
  const sp = Math.hypot(P.vel.x, P.vel.z);
  P.gSp = lerp(P.gSp ?? 0, P.state === 'ground' ? sp : 0, Math.min(1, dt * 10));
  const gs = P.gSp;
  const acc = (gs - (P.prevSp ?? gs)) / Math.max(dt, 1e-3); P.prevSp = gs;
  const T = {}; let rate = 9;
  const st = P.state;
  if (P.prevState !== st) { P.stateT = 0; P.prevState = st; } P.stateT = (P.stateT || 0) + dt;
  pm.wing.visible = st === 'glide';
  // --- base layer ---
  if (st === 'ground') {
    // locomotion blend tree: idle -> walk -> jog -> sprint, all sharing one normalised gait phase
    let wIdle = clamp(1 - gs / 1.0, 0, 1);
    const ws = [0, 0, 0];
    if (gs < GAIT[1][1]) { const k = clamp((gs - 0.3) / (GAIT[1][1] - 0.3), 0, 1); ws[0] = 1 - k; ws[1] = k; }
    else { const k = clamp((gs - GAIT[1][1]) / (GAIT[2][1] - GAIT[1][1]), 0, 1); ws[1] = 1 - k; ws[2] = k; }
    let cyc = 0; for (let i = 0; i < 3; i++) cyc += ws[i] * GAIT[i][2];
    P.gait = ((P.gait || 0) + dt * gs / Math.max(cyc, 0.5)) % 1;
    const prevHalf = P.gHalf; P.gHalf = P.gait < 0.5 ? 0 : 1;
    if (gs > 1.5 && prevHalf !== undefined && prevHalf !== P.gHalf) {
      const side = P.gHalf ? 1 : -1, cy = Math.cos(P.yaw), sy = Math.sin(P.yaw);
      footDust(new THREE.Vector3(P.pos.x + cy * 0.1 * side, P.pos.y, P.pos.z - sy * 0.1 * side), P.sprinting ? 4 : 2); audio.sfx(P.sprinting ? 'stepRun' : 'step');
    }
    P.idleT = (P.idleT || 0) + dt;
    T.Idle_Loop = { w: wIdle, t: P.idleT % 2.5 };
    for (let i = 0; i < 3; i++) if (ws[i] > 0.001) T[GAIT[i][0]] = { w: ws[i] * (1 - wIdle), u: P.gait };
    if (P.landT > 0) { const k = 1 - P.landT / 0.35; for (const n in T) T[n].w *= k; T.Jump_Land = { w: 1 - k, t: 0.15 + k * 0.45, rate: 30 }; }
  } else if (st === 'air') {
    if (P.vel.y > 1 && P.stateT < 0.5) T.Jump_Start = { w: 1, t: 0.55 + P.stateT * 1.4, rate: 18 };
    else T.Jump_Loop = { w: 1, t: (S.animT * 1.0) % 2.5 };
  } else if (st === 'glide' || st === 'zip') {
    T.Jump_Loop = { w: 1, t: (S.animT * 0.6) % 2.5 };
  } else if (st === 'climb') {
    T.Idle_Loop = { w: 1, t: 0.4 }; rate = 14;
  } else if (st === 'swim') {
    if (sp > 0.6) T.Swim_Fwd_Loop = { w: 1, t: (S.animT * clamp(sp / 3.4, 0.6, 1.6)) % 1.333 }; else T.Swim_Idle_Loop = { w: 1, t: S.animT % 3.333 };
  } else if (st === 'roll') {
    T.Roll = { w: 1, t: (1 - P.roll / 0.42) * 1.2 + 0.1, rate: 25 };
  } else if (st === 'dead') {
    T.Death01 = { w: 1, t: Math.min(P.stateT * 1.2, 2.3), rate: 12 };
  }
  // --- action overrides ---
  let atk = false;
  // upper/lower body layering: while moving, the legs keep their gait and the arms/torso play the action on top;
  // standing still, the whole-body clip (footwork, lunge) plays as before
  const moveK = clamp(gs / 2.2, 0, 1);
  const layer = (name, tt, rate) => { T[name] = { w: 1 - moveK, t: tt, rate }; if (pm.anim.ch.actions[name + '_U']) T[name + '_U'] = { w: 1, t: tt, rate };
    for (const n in T) if (T[n] && n !== name && n !== name + '_U') T[n].w *= moveK; };
  if (P.atkT > 0) {
    atk = true;
    const w = WEAPONS[P.weapon]; const k = clamp(1 - P.atkT / (0.42 / w.spd), 0, 1);
    if (P.combo === 1) layer('Punch_Cross', 0.1 + k * 0.6, 30);
    else layer('Sword_Attack', (P.combo === 2 ? 0.25 : 0.35) + k * 0.75, 30);
  }
  if (P.crouchT > 0 && st === 'ground') { const k = 1 - P.crouchT / 0.45; for (const n in T) T[n].w = 0; T.PickUp_Table = { w: 1, t: k * 0.8, rate: 25 }; }
  P.landT = Math.max(0, (P.landT || 0) - dt); P.crouchT = Math.max(0, (P.crouchT || 0) - dt);
  if (P.aim && st !== 'swim') { if (st === 'ground') layer('Spell_Simple_Idle_Loop', S.animT % 2.08, 14); else { for (const n in T) if (T[n] && n === 'Idle_Loop') T[n].w *= 0.3; T.Spell_Simple_Idle_Loop = { w: 1, t: S.animT % 2.08 }; } }
  P.pushT = Math.max(0, (P.pushT || 0) - dt);
  if (P.pushT > 0 && st === 'ground' && !atk) { for (const n in T) T[n].w *= 0.15; T.Push_Loop = { w: 1, u: (P.gait || 0) }; }
  if (P.sit) { for (const n in T) T[n].w = 0; T.Sitting_Idle_Loop = { w: 1, t: S.animT % 1.66 }; }
  if (dlg.open && st === 'ground' && gs < 0.5) { T.Idle_Talking_Loop = { w: 1, t: S.animT % 2.9 }; T.Idle_Loop.w = 0; }
  pm.anim.apply(T, dt, atk ? 30 : rate);
  // --- procedural layer on top of clips ---
  const B = pm.B;
  // body lean from acceleration / speed, bank into turns
  const turn = angDiff(P.prevYaw ?? P.yaw, P.yaw) / Math.max(dt, 1e-3); P.prevYaw = P.yaw;
  const leanF = st === 'ground' ? clamp(acc * 0.015, -0.17, 0.17) : st === 'glide' ? 0.15 : 0;
  const bank = st === 'ground' ? clamp(-turn * 0.035 * Math.min(1, gs / 6), -0.22, 0.22) : st === 'glide' ? clamp(-turn * 0.09, -0.45, 0.45) : 0;
  const flinch = clamp((P.hurtT - 0.55) / 0.35, 0, 1); // knocked back for the first moments after a hit
  pm.model.rotation.x = spring('lean', -leanF + flinch * 0.34, dt, flinch > 0 ? 220 : 80, 14); pm.model.rotation.z = spring('bank', bank, dt, 60, 12);
  // ground contact on slopes: drop the body onto the lower foot
  let drop = 0;
  if (st === 'ground') {
    const cy = Math.cos(P.yaw), sy = Math.sin(P.yaw);
    const gL = groundAt(P.pos.x - cy * 0.1, P.pos.z + sy * 0.1, P.pos.y + 0.5).h - P.pos.y, gR = groundAt(P.pos.x + cy * 0.1, P.pos.z - sy * 0.1, P.pos.y + 0.5).h - P.pos.y;
    drop = clamp(Math.min(gL, gR, 0), -0.25, 0);
  }
  pm.model.position.y = spring('drop', drop + (st === 'swim' ? -0.35 : 0) - 0.2 * clamp((P.landT || 0) / 0.35, 0, 1), dt, 120, 20); // landing absorbs into the knees
  if (st === 'glide') {
    for (const sd of [-1, 1]) { const L = sd < 0 ? 'L' : 'R';
      aimBone(B['upper_arm' + L], rootDir(sd * 0.25, 1, 0.05)); aimBone(B['forearm' + L], rootDir(sd * 0.08, 1, 0)); }
    for (const sd of [-1, 1]) { const L = sd < 0 ? 'L' : 'R'; const sw = Math.sin(S.animT * 2.4 + (sd > 0 ? Math.PI : 0)) * 0.25;
      aimBone(B['thigh' + L], rootDir(sd * 0.05, -1, -0.15 - sw), 0.8); aimBone(B['shin' + L], rootDir(0, -1, 0.35 - sw), 0.8); }
    pm.wing.rotation.x = -0.1 + Math.sin(S.animT * 1.7) * 0.03;
  } else if (st === 'zip') {
    aimBone(B.upper_armL, rootDir(-0.1, 1, -0.2)); aimBone(B.forearmL, rootDir(0, 1, -0.2));
  } else if (st === 'climb') {
    // climb rhythm follows how far we actually moved on the wall (velocity is zeroed while climbing)
    const cp = P.climbPrev || P.pos; const moved = Math.hypot(P.pos.x - cp.x, P.pos.y - cp.y, P.pos.z - cp.z); P.climbPrev = P.pos.clone();
    P.climbPh = (P.climbPh || 0) + Math.min(moved, 0.5) * 4.2;
    const c = Math.sin(P.climbPh);
    // hang: body sways slightly toward the reaching hand
    pm.model.rotation.z = c * 0.08;
    // on a slope/dome the body lies closer to the surface than on a vertical wall, so limbs reach less inward
    const surf = P.climb.kind !== 'col', cw = Math.min(1, Math.max(0, spring('climbw', 1, dt, 90, 16)));
    if (surf) {
      // hands and feet are planted on the actual surface, reaching in turn (diagonal pairs). Elbows bend out to the sides;
      // knees bend forward, i.e. toward the rock (-normal, the body faces into the slope), splayed a little to the sides
      const ph = P.climbPh, Cc = P.climb;
      const spot = (up, lat, lift, off) => { _ip.copy(P.pos).addScaledVector(_clU, up).addScaledVector(_clR, lat); _ip.y = climbH(Cc, _ip.x, _ip.z); return _ip.addScaledVector(_clN, off + lift); };
      for (const sd of [-1, 1]) { const L = sd < 0 ? 'L' : 'R';
        const sh = Math.sin(ph + (sd > 0 ? 0 : Math.PI)), sf = Math.sin(ph + (sd > 0 ? Math.PI : 0));
        _pole.copy(_clR).multiplyScalar(sd * 0.8).addScaledVector(_clN, 0.3).addScaledVector(_clU, -0.2);
        limbIK(B['upper_arm' + L], B['forearm' + L], B['hand' + L], spot(1.58 + 0.26 * sh, 0.3 * sd, 0.1 * Math.max(0, sh), 0.2), _pole, cw);
        _pole.copy(_clN).multiplyScalar(-0.7).addScaledVector(_clR, sd * 0.55);
        limbIK(B['thigh' + L], B['shin' + L], B['foot' + L], spot(0.12 + 0.24 * sf, 0.17 * sd, 0.1 * Math.max(0, sf), 0.28), _pole, cw);
      }
    } else {
      for (const sd of [-1, 1]) { const L = sd < 0 ? 'L' : 'R'; const k = c * sd;
      aimBone(B['upper_arm' + L], rootDir(sd * 0.4, 0.35 + Math.max(0, k) * 0.9, surf ? -0.18 : -0.55), cw); aimBone(B['forearm' + L], rootDir(sd * 0.1, 0.6 + k * 0.5, (surf ? -0.1 : -0.5) + Math.max(0, -k) * (surf ? 0.1 : 0.3)), cw);
      aimBone(B['thigh' + L], rootDir(sd * 0.25, -0.6 - k * 0.55, surf ? -0.35 : -0.75), cw); aimBone(B['shin' + L], rootDir(0, -1, (surf ? 0.42 : 0.3) + Math.max(0, -k) * 0.36), cw); }
    }
    worldRot(B.head, rootDir(1, 0, 0), -0.35 * cw);
  }
  if (st !== 'climb') { const o = (SPR.climbw ||= { x: 0, v: 0 }); o.x = 0; o.v = 0; }
  // breathing on the chest when idle
  if (st === 'ground' && gs < 0.5) worldRot(B.spine003, rootDir(1, 0, 0), Math.sin(S.animT * 1.9) * 0.02);
  // head: look at the interactable in front of us
  let lookY = 0; const lt = promptTarget ? promptTarget.pos : null;
  if (lt && st === 'ground' && !atk) lookY = clamp(angDiff(P.yaw, Math.atan2(-(lt.x - P.pos.x), -(lt.z - P.pos.z))), -1, 1);
  worldRot(B.head, UP, spring('look', lookY * 0.8, dt, 60, 12));
  // bow when aiming: in the left hand
  if (P.aim) { if (pm.bow.parent !== B.handL) { B.handL.add(pm.bow); pm.bow.position.set(0, 0.08, 0); pm.bow.rotation.set(0, 0, 0); } }
  else if (pm.bow.parent !== B.spine003) { B.spine003.add(pm.bow); pm.bow.position.set(0.05, 0.0, -0.17); pm.bow.rotation.set(0, Math.PI / 2, 0.6); }
  // secondary motion: scarf tail & ponytail lag behind body motion (bouncy springs)
  const vy = st === 'climb' ? 0 : P.vel.y;
  const drag = Math.min(sp, 14) * 0.075 + clamp(-vy * 0.03, -0.3, 0.6) + (st === 'glide' ? 0.6 : 0) + leanF;
  if (pm.tailS) { pm.tailS.rotation.x = -0.3 - spring('scx', drag + Math.sin(S.animT * 11) * 0.05 * Math.min(1, sp / 6), dt, 45, 5); pm.tailS.rotation.z = spring('scz', clamp(turn * 0.08, -0.6, 0.6) + Math.sin(S.animT * 3.1) * 0.08, dt, 40, 4); }
  if (pm.tail) { pm.tail.rotation.x = 0.4 + spring('tlx', drag * 0.8, dt, 55, 5); pm.tail.rotation.z = spring('tlz', clamp(turn * 0.07, -0.5, 0.5) + bank * 1.5, dt, 45, 4); }
  const inHand = P.atkT > 0 || P.comboT > -2.5;
  if (inHand && pm.sword.parent !== B.handR) swordToHand(pm.sword);
  if (!inHand && pm.sword.parent === B.handR) swordToBack(pm.sword);
  r.visible = !(P.hurtT > 0.3 && Math.sin(S.animT * 50) > 0);
  // owl
  const ot = P.pos.clone().add(new THREE.Vector3(Math.cos(P.yaw) * 1.2 + Math.sin(P.yaw) * 0.8, 2.6 + Math.sin(S.animT * 2) * 0.25, -Math.sin(P.yaw) * 1.2 + Math.cos(P.yaw) * 0.8));
  owl.position.lerp(ot, Math.min(1, dt * 3)); if (owl.position.distanceTo(ot) > 30) owl.position.copy(ot);
  owl.rotation.y = P.yaw; owl.userData.wings[0].rotation.z = Math.sin(S.animT * 14) * 0.6; owl.userData.wings[1].rotation.z = -Math.sin(S.animT * 14) * 0.6;
}

export { UP, animatePlayer };
