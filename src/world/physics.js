// 天轴回响 — rigid-body props on Rapier (Apache-2.0, dimforge).
// The hero keeps the hand-tuned character controller; Rapier runs the props (crates, built blocks)
// and a kinematic capsule that follows the hero so walking into a crate actually shoves it.
import RAPIER from '../../vendor/addons/rapier.es.js';

let ready = null;
export const initRapier = () => (ready ||= RAPIER.init());
export async function makePhysics({ terrainH, size = 1000, n = 256 }) {
  await initRapier();
  const world = new RAPIER.World({ x: 0, y: -22, z: 0 });
  world.timestep = 1 / 60;
  // terrain heightfield (column-major), centred on the origin
  const h = new Float32Array((n + 1) * (n + 1));
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
    const x = -size / 2 + (i / n) * size, z = -size / 2 + (j / n) * size;
    h[i * (n + 1) + j] = terrainH(x, z);
  }
  const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  world.createCollider(RAPIER.ColliderDesc.heightfield(n, n, h, { x: size, y: 1, z: size }).setFriction(0.9), ground);
  // static colliders are added lazily around props so we don't mirror the whole world
  const statics = new Map();
  function addStatic(c) {
    if (statics.has(c)) return;
    const b = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    let d;
    if (c.t === 'box') d = RAPIER.ColliderDesc.cuboid((c.x1 - c.x0) / 2, (c.y1 - c.y0) / 2, (c.z1 - c.z0) / 2).setTranslation((c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2, (c.z0 + c.z1) / 2);
    else d = RAPIER.ColliderDesc.cylinder((c.y1 - c.y0) / 2, c.r).setTranslation(c.x, (c.y0 + c.y1) / 2, c.z);
    world.createCollider(d.setFriction(0.8), b); statics.set(c, b);
  }
  function remStatic(c) { const b = statics.get(c); if (b) { world.removeRigidBody(b); statics.delete(c); } }
  // hero proxy
  const heroBody = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -500, 0));
  world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.5).setTranslation(0, 0.95, 0), heroBody);
  const props = [];
  function addBox(mesh, hx, hy, hz, mass = 1) {
    const p = mesh.position, q = mesh.quaternion;
    const b = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setLinearDamping(0.15).setAngularDamping(0.4).setCanSleep(true));
    world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setDensity(mass / (8 * hx * hy * hz)).setFriction(0.55).setRestitution(0.15), b);
    b.sleep();
    const pr = { mesh, body: b, hx, hy, hz, home: p.clone(), homeQ: q.clone() }; props.push(pr); return pr;
  }
  // bond two props where they touch, keeping how they sit against each other right now (缀合)
  const conj = (q) => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
  const qmul = (a, b) => ({ w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z, x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w });
  const rot = (q, v) => { const r = qmul(qmul(q, { x: v.x, y: v.y, z: v.z, w: 0 }), conj(q)); return { x: r.x, y: r.y, z: r.z }; };
  function glue(a, b) {
    const pa = a.body.translation(), qa = a.body.rotation(), pb = b.body.translation(), qb = b.body.rotation();
    const w = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2, z: (pa.z + pb.z) / 2 };
    const l1 = rot(conj(qa), { x: w.x - pa.x, y: w.y - pa.y, z: w.z - pa.z }), l2 = rot(conj(qb), { x: w.x - pb.x, y: w.y - pb.y, z: w.z - pb.z });
    const j = world.createImpulseJoint(RAPIER.JointData.fixed(l1, conj(qa), l2, conj(qb)), a.body, b.body, true);
    a.body.wakeUp(); b.body.wakeUp(); return j;
  }
  function unglue(j) { if (j && world.getImpulseJoint(j.handle)) world.removeImpulseJoint(j, true); }
  let acc = 0;
  return {
    RAPIER, world, props, addStatic, remStatic, addBox, glue, unglue,
    step(dt, hero) {
      heroBody.setNextKinematicTranslation({ x: hero.x, y: hero.y, z: hero.z });
      acc = Math.min(acc + dt, 0.1);
      while (acc >= 1 / 60) { world.step(); acc -= 1 / 60; }
      for (const pr of props) {
        const t = pr.body.translation(), r = pr.body.rotation();
        pr.mesh.position.set(t.x, t.y, t.z); pr.mesh.quaternion.set(r.x, r.y, r.z, r.w);
        if (t.y < -60) { pr.body.setTranslation({ x: pr.home.x, y: pr.home.y + 2, z: pr.home.z }, true); pr.body.setLinvel({ x: 0, y: 0, z: 0 }, true); }
      }
    },
    // drop a prop for good (e.g. a smashed crate): stop syncing it and free its body
    remove(pr) { const i = props.indexOf(pr); if (i >= 0) props.splice(i, 1); world.removeRigidBody(pr.body); },
    push(pr, vx, vz) { pr.body.wakeUp(); const v = pr.body.linvel(); pr.body.setLinvel({ x: vx, y: v.y, z: vz }, true); },
    impulse(pr, x, y, z, at) { pr.body.wakeUp(); if (at) pr.body.applyImpulseAtPoint({ x, y, z }, at, true); else pr.body.applyImpulse({ x, y, z }, true); },
  };
}
