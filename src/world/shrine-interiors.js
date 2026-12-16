// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { bake, mesh, toon } from '../render/models.js';
import { S, fn } from '../core/util.js';
import { scene } from '../core/renderer.js';
import { P } from '../core/state.js';
import { toast } from '../core/hud.js';
import { audio } from '../core/audio.js';
import { addCol, boxCol, remCol } from './colliders.js';
import { sbox } from './structures.js';
import { interactables } from './poi.js';
import { updraft, windMat } from './updrafts.js';
import { SHRINES } from './shrines.js';

// ---------- shrine interiors ----------
const SFLOOR = toon(0x2f3742), SWALL = toon(0x46505e), SLINE = new THREE.MeshBasicMaterial({ color: 0x6fe3ff });
function sPlat(s, x, y, z, w, h, d, opt = {}) {
  const m = sbox(s.int, s.ox + x, y, z, w, h, d, opt.mat || SFLOOR, true, { climb: false, ...opt });
  const t = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.08, 0.12), SLINE); t.position.set(s.ox + x, y + h, z + d / 2); s.int.add(t);
  const t2 = t.clone(); t2.position.z = z - d / 2; s.int.add(t2);
  return m;
}
function buildShrine(s) {
  s.int = new THREE.Group(); s.int.visible = false; scene.add(s.int);
  const O = s.ox;
  const orb = (x, y, z) => {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 2), new THREE.MeshBasicMaterial({ color: 0xffe08a })); m.name = 'orb'; m.position.set(O + x, y + 1.6, z); s.int.add(m);
    const ped = mesh(new THREE.CylinderGeometry(0.8, 1, 0.8, 6), SWALL); ped.position.set(O + x, y + 0.4, z); s.int.add(ped);
    s.orb = m; s.orbPos = new THREE.Vector3(O + x, y, z);
    interactables.push({ pos: s.orbPos, r: 2.6, label: '触碰回响之核', cond: () => S.inShrine === s && m.visible, act: () => fn.completeShrine(s) });
  };
  s.start = new THREE.Vector3(O, 0, 4);
  if (s.id === 0) { // 光索
    sPlat(s, 0, -2, 0, 14, 2, 14);
    sPlat(s, 0, -2, -26, 10, 6, 10);
    sPlat(s, 0, -2, -44, 6, 6, 6);
    sPlat(s, 0, -2, -62, 12, 14, 12);
    orb(0, 12, -64);
    for (let i = 0; i < 6; i++) { const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.6), SLINE); c.position.set(O + (i % 2 ? 9 : -9), 4 + i * 2, -10 - i * 9); s.int.add(c); }
  } else if (s.id === 1) { // 构筑
    sPlat(s, 0, -2, -6, 20, 2, 24);
    sPlat(s, -10.5, -2, -6, 1, 16, 24); sPlat(s, 10.5, -2, -6, 1, 16, 24);
    sPlat(s, -6.5, 0, -18, 7, 9, 1.4); sPlat(s, 6.5, 0, -18, 7, 9, 1.4);
    s.gate = sbox(s.int, O, 0, -18, 6, 9, 1.2, new THREE.MeshBasicMaterial({ color: 0x3a8fb0, transparent: true, opacity: 0.7 }), true, { climb: false });
    // plate
    s.plate = { x: O + 7, z: -9, w: 2.6 };
    const pl = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.15, 2.6), new THREE.MeshBasicMaterial({ color: 0xffb347 })); pl.name = 'plate'; pl.position.set(O + 7, 0.08, -9); s.int.add(pl); s.plateMesh = pl;
    sPlat(s, 0, -2, -34, 20, 2, 30);
    sPlat(s, 0, 0, -42, 20, 3.6, 12);
    sPlat(s, -10.5, -2, -34, 1, 16, 30); sPlat(s, 10.5, -2, -34, 1, 16, 30);
    orb(0, 3.6, -45);
  } else if (s.id === 2) { // 风铃
    sPlat(s, 0, -2, -6, 16, 2, 22);
    sPlat(s, 0, 0, -18, 16, 13, 2);
    sPlat(s, 0, -2, -32, 16, 2, 22);
    sPlat(s, 0, 0, -40, 16, 16, 8);
    sPlat(s, -8.5, -2, -20, 1, 30, 50); sPlat(s, 8.5, -2, -20, 1, 30, 50);
    orb(0, 16, -41);
  } else if (s.mini) {
    buildMini(s, orb);
  } else { // 战
    sPlat(s, 0, -2, -10, 34, 2, 34);
    for (const [x, z, w, d] of [[-17.5, -10, 1, 34], [17.5, -10, 1, 34], [0, -27.5, 34, 1], [0, 7.5, 34, 1]]) sPlat(s, x, -2, z, w, 10, d);
    for (const [x, z] of [[-8, -4], [8, -4], [-8, -18], [8, -18]]) sPlat(s, x, 0, z, 2, 4, 2);
    orb(0, 0, -22); s.orb.visible = false;
  }
}
const PRISM_DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
function buildMini(s, orb) {
  const O = s.ox;
  const gate = (x, z, w = 6) => { s.gate = sbox(s.int, O + x, 0, z, w, 7, 1.2, new THREE.MeshBasicMaterial({ color: 0x3a8fb0, transparent: true, opacity: 0.7 }), true, { climb: false }); };
  const walls = (z0, z1, half = 12, h = 12) => { sPlat(s, -half - 0.5, -2, (z0 + z1) / 2, 1, h, Math.abs(z1 - z0)); sPlat(s, half + 0.5, -2, (z0 + z1) / 2, 1, h, Math.abs(z1 - z0)); };
  if (s.mini === 'prism') {
    // 5x5 grid, cell 6 units. grid (gx,gz) -> x = O-12+gx*6, z = -4-gz*6
    s.cell = (gx, gz) => [O - 12 + gx * 6, -4 - gz * 6];
    sPlat(s, 0, -2, -12, 34, 2, 44); walls(10, -34, 17);
    sPlat(s, 0, -2, -40, 12, 2, 12); orb(0, 0, -42);
    gate(0, -34.5, 8); sPlat(s, -10.5, 0, -34.5, 13, 9, 1.2); sPlat(s, 10.5, 0, -34.5, 13, 9, 1.2);
    s.emitter = { gx: -1, gz: 1, dir: 0 }; s.receiver = { gx: 4, gz: 5 };
    const [ex, ez] = s.cell(-1, 1); const em = mesh(new THREE.CylinderGeometry(0.7, 0.9, 2, 8), SWALL); em.position.set(ex + 1.5, 1, ez); s.int.add(em);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff2a0 })); lens.name = 'lens'; lens.position.set(ex + 2.1, 1.3, ez); s.int.add(lens);
    const [rx, rz] = s.cell(4, 5); const rc = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.2, 8, 20), new THREE.MeshBasicMaterial({ color: 0x556070 })); rc.name = 'recv'; rc.position.set(rx, 1.3, rz + 1.6); s.int.add(rc); s.recvMesh = rc;
    s.prisms = [[2, 1, 2], [2, 4, 3], [4, 4, 2], [0, 3, 0]].map(([gx, gz, d]) => {
      const [x, z] = s.cell(gx, gz); const g = new THREE.Group(); g.position.set(x, 0, z); s.int.add(g);
      const base = mesh(new THREE.CylinderGeometry(0.9, 1.1, 0.6, 6), SWALL); base.position.y = 0.3; g.add(base);
      const cr = new THREE.Mesh(new THREE.OctahedronGeometry(0.6), new THREE.MeshBasicMaterial({ color: 0x9ff0ff })); cr.name = 'cr'; cr.position.y = 1.3; cr.scale.set(0.7, 1.2, 0.7); g.add(cr);
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.8, 8).rotateZ(-Math.PI / 2).translate(1, 0, 0), new THREE.MeshBasicMaterial({ color: 0xffd36b })); arrow.name = 'arr'; arrow.position.y = 1.3; g.add(arrow);
      addCol({ t: 'cyl', x, z, r: 1.0, y0: 0, y1: 1.6, climb: false });
      const pr = { gx, gz, d, g, arrow };
      interactables.push({ pos: new THREE.Vector3(x, 0, z), r: 2.6, label: '转动棱晶', cond: () => S.inShrine === s && !s.gateOpen, act: () => { pr.d = (pr.d + 1) % 4; audio.sfx('tick'); } });
      return pr;
    });
    s.beamLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(new Array(16).fill(0).map(() => new THREE.Vector3())), new THREE.LineBasicMaterial({ color: 0xfff2a0 })); s.beamLine.frustumCulled = false; s.int.add(s.beamLine);
  } else if (s.mini === 'mover') {
    sPlat(s, 0, -2, 0, 12, 2, 12); sPlat(s, 0, -2, -50, 12, 2, 12); orb(0, 0, -52);
    s.movers = [[-14, 0], [-22, 1.6], [-30, 3.2], [-38, 4.8]].map(([z, ph], i) => {
      const m = mesh(new THREE.BoxGeometry(4.5, 1, 4.5), toon(0x7fbfa8)); m.name = 'mv'; m.position.set(O, -0.5, z); s.int.add(m);
      const c = boxCol(O, -1, z, 4.5, 1, 4.5, { climb: false, mover: true, dx: 0, dz: 0 });
      return { m, c, z, ph, amp: 7 + i, spd: 0.9 + i * 0.15 };
    });
  } else if (s.mini === 'race') {
    sPlat(s, 0, -2, -26, 16, 2, 64); walls(6, -58, 8, 10);
    const pl = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.15, 2.6), new THREE.MeshBasicMaterial({ color: 0xffb347 })); pl.name = 'plate'; pl.position.set(O, 0.08, -2); s.int.add(pl); s.plateMesh = pl; s.racePlate = { x: O, z: -2 };
    for (const [z, x, w] of [[-14, -3, 10], [-24, 3, 10], [-34, -3, 10]]) sPlat(s, x, 0, z, w, 1.6, 2);
    for (const z of [-42, -46]) { /* gaps */ }
    gate(0, -50, 16); orb(0, 0, -55);
  } else if (s.mini === 'target') {
    sPlat(s, 0, -2, -14, 30, 2, 36); walls(4, -32, 15, 16); sPlat(s, 0, -2, -32.5, 30, 16, 1);
    gate(0, -26, 8); sPlat(s, -9.5, 0, -26, 11, 8, 1); sPlat(s, 9.5, 0, -26, 11, 8, 1); orb(0, 0, -30);
    s.targets = [[-12, 9, -18], [12, 6, -10], [0, 12, -26.5]].map(([x, y, z]) => {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.2, 20), new THREE.MeshBasicMaterial({ color: 0xff7a5c })); t.name = 'tg'; t.position.set(O + x, y, z);
      t.rotation.set(Math.abs(x) > 5 ? 0 : Math.PI / 2, 0, Math.abs(x) > 5 ? Math.PI / 2 : 0); s.int.add(t);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.1, 6, 20), new THREE.MeshBasicMaterial({ color: 0xffffff })); ring.name = 'tr'; ring.rotation.x = Math.PI / 2; t.add(ring);
      return { m: t, lit: false };
    });
  } else if (s.mini === 'fan') {
    sPlat(s, 0, -2, 0, 12, 10, 12); sPlat(s, 0, -2, -64, 12, 18, 12); orb(0, 16, -66);
    s.start = new THREE.Vector3(O, 8, 4);
    sPlat(s, 0, -2, -30, 6, 4, 6);
    sPlat(s, 0, -2, -70.5, 14, 40, 1); walls(6, -71, 8, 40);
    for (const [z, top] of [[-18, 22], [-42, 30]]) {
      const u = updraft(O, z, 4.5, top, true, -2); u.mesh.material = windMat; s.int.add(u.mesh);
      const fan = mesh(new THREE.CylinderGeometry(4.5, 4.5, 0.5, 20), SWALL); fan.position.set(O, -1.6, z); s.int.add(fan);
      for (let k = 0; k < 4; k++) { const bl = mesh(new THREE.BoxGeometry(8.4, 0.1, 0.8), toon(0x9fffd0)); bl.name = 'blade'; bl.position.set(O, -1.2, z); bl.rotation.y = k * Math.PI / 4; s.int.add(bl); (s.blades ||= []).push(bl); }
    }
  }
}
function updatePuzzles(dt, tt) {
  const s = S.inShrine; if (!s || !s.mini) return;
  if (s.mini === 'prism') {
    const pts = []; let { gx, gz } = s.emitter, [dx, dz] = PRISM_DIRS[s.emitter.dir]; const [ex, ez] = s.cell(gx, gz); pts.push(new THREE.Vector3(ex + 2.1, 1.3, ez)); let hit = false;
    for (let k = 0; k < 14; k++) {
      gx += dx; gz += dz;
      if (gx === s.receiver.gx && gz === s.receiver.gz) { const [x, z] = s.cell(gx, gz); pts.push(new THREE.Vector3(x, 1.3, z + 1.6)); hit = true; break; }
      if (gx < -1 || gx > 5 || gz < 0 || gz > 5) { const [x, z] = s.cell(gx, gz); pts.push(new THREE.Vector3(x, 1.3, z)); break; }
      const pr = s.prisms.find((p) => p.gx === gx && p.gz === gz);
      if (pr) { const [x, z] = s.cell(gx, gz); pts.push(new THREE.Vector3(x, 1.3, z)); const nd = PRISM_DIRS[pr.d]; if (nd[0] === -dx && nd[1] === -dz) break; [dx, dz] = nd; }
    }
    const a = s.beamLine.geometry.attributes.position; for (let i = 0; i < 16; i++) { const p = pts[Math.min(i, pts.length - 1)]; a.setXYZ(i, p.x, p.y, p.z); } a.needsUpdate = true;
    for (const p of s.prisms) { p.arrow.rotation.y = -Math.atan2(-PRISM_DIRS[p.d][1], PRISM_DIRS[p.d][0]); }
    if (hit && !s.gateOpen) { fn.openGate(s); s.recvMesh.material.color.set(0xffd36b); }
  } else if (s.mini === 'mover') {
    for (const m of s.movers) {
      const nx = s.ox + Math.sin(tt * m.spd + m.ph) * m.amp; const c = m.c; const dx = nx - (c.x0 + c.x1) / 2;
      remCol(c); c.dead = false; c.x0 += dx; c.x1 += dx; c.dx = dx; addCol(c); m.m.position.x = nx;
    }
  } else if (s.mini === 'race') {
    const pl = s.racePlate;
    if (!s.gateOpen && !s.passed && P.state === 'ground' && Math.abs(P.pos.x - pl.x) < 1.4 && Math.abs(P.pos.z - pl.z) < 1.4) { fn.openGate(s, true); s.raceT = 9; toast('晶门开启 9 秒——快跑！'); }
    if (s.gateOpen && !s.passed) {
      s.raceT -= dt; if (Math.floor(s.raceT + dt) !== Math.floor(s.raceT)) audio.sfx('tick');
      if (P.pos.z < -50.8) { s.passed = true; toast('冲过去了！'); }
      else if (s.raceT <= 0) fn.closeGate(s);
    }
  } else if (s.mini === 'target') {
    if (!s.gateOpen && s.targets.every((t) => t.lit)) fn.openGate(s);
  } else if (s.mini === 'fan') {
    for (const b of s.blades) b.rotation.y += dt * 8;
  }
}
SHRINES.forEach(buildShrine);

bake(scene);

export { updatePuzzles };
