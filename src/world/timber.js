// 天轴回响 — original open-world adventure. All content original.
// ---------- timber: loose planks and logs for 缀合 (grab and bond) ----------
// A pile of planks and logs lies near the village. The pieces are physics props registered as things
// (wood, so they burn). They are made the first time the hero comes near, never at load, so the
// generated world (and its fingerprint) stays the same. Burnt or lost pieces are restocked once the
// hero is far away.
import * as THREE from 'three';
import { mesh, toon } from '../render/models.js';
import { S, fn } from '../core/util.js';
import { scene } from '../core/renderer.js';
import { P } from '../core/state.js';
import { emit } from '../core/particles.js';
import { terrainH } from './terrain.js';
import { CS, boxCol, cgrid, remCol } from './colliders.js';
import { addThing, removeThing } from './things.js';

const PILES = [{ x: -64, z: 115, made: false, pieces: [] }];
// [kind, half sizes, offset from the pile centre, yaw]
const LAYOUT = [
  ['plank', [1.2, 0.07, 0.3], [0, 0, 0], 0.1], ['plank', [1.2, 0.07, 0.3], [0.2, 0.15, 0.05], 0.15],
  ['plank', [1.2, 0.07, 0.3], [-0.1, 0.3, -0.05], 0.05], ['plank', [1.2, 0.07, 0.3], [0, 0, 1.1], -0.1],
  ['log', [1.4, 0.22, 0.22], [0.3, 0, -1.4], 1.4], ['log', [1.4, 0.22, 0.22], [-0.4, 0, -2.2], 1.55],
];
const parts = []; S.parts = parts;
let plankMat, logMat;
const LOOK = {
  plank: (h) => { plankMat ||= toon(0xb07a46, { rim: 0.2 }); return mesh(new THREE.BoxGeometry(h[0] * 2, h[1] * 2, h[2] * 2), plankMat); },
  log: (h) => { logMat ||= toon(0x7a5434, { rim: 0.2 }); return mesh(new THREE.CylinderGeometry(h[1], h[1], h[0] * 2, 10).rotateZ(Math.PI / 2), logMat); },
};
function addPiece(pile, slot) {
  const [kind, h, o, yaw] = LAYOUT[slot];
  const x = pile.x + o[0] * Math.cos(yaw) - o[2] * Math.sin(yaw), z = pile.z + o[2] * Math.cos(yaw) + o[0] * Math.sin(yaw);
  const m = LOOK[kind](h); m.position.set(x, terrainH(x, z) + h[1] + o[1] + 0.05, z); m.rotation.y = yaw; scene.add(m);
  const pr = S.phys.addBox(m, h[0], h[1], h[2], kind === 'log' ? 8 : 3);
  pr.kind = kind; pr.pile = pile; pr.slot = slot; pr.col = null; syncCol(pr);
  pr.thing = addThing({ kind, mat: 'wood', obj: m, pos: m.position, r: h[0] * 0.9, body: pr.body, pr, col: pr.col, gone: () => !!pr.gone, destroy: (cause) => destroyPiece(pr, cause) });
  parts.push(pr); pile.pieces.push(pr); return pr;
}
// the hero walks and stands on a piece through an axis-aligned box around it
const _b = new THREE.Box3();
function syncCol(pr) {
  if (pr.col) remCol(pr.col);
  _b.setFromObject(pr.mesh);
  pr.col = boxCol((_b.min.x + _b.max.x) / 2, _b.min.y, (_b.min.z + _b.max.z) / 2, _b.max.x - _b.min.x, _b.max.y - _b.min.y, _b.max.z - _b.min.z, { dyn: true, climb: false });
  if (pr.thing) pr.thing.col = pr.col;
}
function destroyPiece(pr, cause) {
  if (pr.gone) return; pr.gone = true;
  fn.onPartGone?.(pr); // abilities.js lets go of it and drops its bonds
  removeThing(pr.thing); scene.remove(pr.mesh); if (pr.col) remCol(pr.col); S.phys.remove(pr);
  parts.splice(parts.indexOf(pr), 1); pr.pile.pieces.splice(pr.pile.pieces.indexOf(pr), 1);
  if (cause !== 'burn') emit(pr.mesh.position.clone(), 12, 0xb07a46, 3, 0.5, 0.3, 6, 0.6);
}
function makePile(pile) {
  pile.made = true;
  // the scenery around the pile, so pieces rest on and bump into it
  for (let i = Math.floor((pile.x - 24) / CS); i <= Math.floor((pile.x + 24) / CS); i++) for (let j = Math.floor((pile.z - 24) / CS); j <= Math.floor((pile.z + 24) / CS); j++) for (const c of cgrid.get(i + ',' + j) || []) if (!c.temp && !c.dyn) S.phys.addStatic(c);
  LAYOUT.forEach((_, i) => addPiece(pile, i));
}
let restockT = 0;
function updateTimber(dt) {
  if (S.inShrine || !S.phys.world) return; // no physics engine: no loose timber
  for (const pile of PILES) {
    const d = Math.hypot(P.pos.x - pile.x, P.pos.z - pile.z);
    if (!pile.made && d < 120) makePile(pile);
  }
  for (const pr of parts) if (!pr.body.isSleeping()) syncCol(pr);
  // restock a pile the hero has left behind: pieces that burnt or fell far away come back
  if ((restockT -= dt) > 0) return; restockT = 5;
  for (const pile of PILES) {
    if (!pile.made || Math.hypot(P.pos.x - pile.x, P.pos.z - pile.z) < 90) continue;
    for (const pr of pile.pieces.slice()) if (!pr.bonded && !pr.held && Math.hypot(pr.mesh.position.x - pile.x, pr.mesh.position.z - pile.z) > 150) destroyPiece(pr, 'lost');
    LAYOUT.forEach((_, i) => { if (!pile.pieces.some((pr) => pr.slot === i)) addPiece(pile, i); });
  }
}

export { parts, PILES, updateTimber, destroyPiece };
