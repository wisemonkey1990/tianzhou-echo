// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { scene } from './renderer.js';

// ---------- particles ----------
const PMAX = 1500;
const parts = { pos: new Float32Array(PMAX * 3), col: new Float32Array(PMAX * 3), size: new Float32Array(PMAX), vel: new Float32Array(PMAX * 3), life: new Float32Array(PMAX), grav: new Float32Array(PMAX), n: 0 };
const pgeo = new THREE.BufferGeometry();
pgeo.setAttribute('position', new THREE.BufferAttribute(parts.pos, 3)); pgeo.setAttribute('color', new THREE.BufferAttribute(parts.col, 3)); pgeo.setAttribute('size', new THREE.BufferAttribute(parts.size, 1));
const pts = new THREE.Points(pgeo, new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
  vertexShader: `attribute float size; varying vec3 vc; void main(){ vc=color; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=size*300./-mv.z; gl_Position=projectionMatrix*mv; }`,
  fragmentShader: `varying vec3 vc; void main(){ float d=length(gl_PointCoord-.5); if(d>.5) discard; gl_FragColor=vec4(vc,(1.-d*2.)); }`
}));
pts.frustumCulled = false; scene.add(pts);
function emit(p, n, color, spd = 4, life = 0.8, size = 0.35, grav = 4, spread = 1) {
  const c = new THREE.Color(color);
  for (let k = 0; k < n; k++) {
    let i = parts.n < PMAX ? parts.n++ : (Math.random() * PMAX) | 0;
    parts.pos.set([p.x + (Math.random() - 0.5) * spread, p.y + (Math.random() - 0.5) * spread, p.z + (Math.random() - 0.5) * spread], i * 3);
    const a = Math.random() * 6.28, u = Math.random() * 2 - 1, s = spd * (0.4 + Math.random() * 0.6);
    parts.vel.set([Math.cos(a) * Math.sqrt(1 - u * u) * s, Math.abs(u) * s, Math.sin(a) * Math.sqrt(1 - u * u) * s], i * 3);
    parts.col.set([c.r, c.g, c.b], i * 3); parts.size[i] = size * (0.6 + Math.random() * 0.8); parts.life[i] = life * (0.6 + Math.random() * 0.6); parts.grav[i] = grav;
  }
}
function updateParticles(dt) {
  for (let i = 0; i < parts.n; i++) {
    parts.life[i] -= dt;
    if (parts.life[i] <= 0) { const j = --parts.n; parts.pos.copyWithin(i * 3, j * 3, j * 3 + 3); parts.vel.copyWithin(i * 3, j * 3, j * 3 + 3); parts.col.copyWithin(i * 3, j * 3, j * 3 + 3); parts.size[i] = parts.size[j]; parts.life[i] = parts.life[j]; parts.grav[i] = parts.grav[j]; i--; continue; }
    parts.vel[i * 3 + 1] -= parts.grav[i] * dt;
    parts.pos[i * 3] += parts.vel[i * 3] * dt; parts.pos[i * 3 + 1] += parts.vel[i * 3 + 1] * dt; parts.pos[i * 3 + 2] += parts.vel[i * 3 + 2] * dt;
    parts.size[i] *= 1 - dt * 0.8;
  }
  pgeo.setDrawRange(0, parts.n);
  pgeo.attributes.position.needsUpdate = pgeo.attributes.color.needsUpdate = pgeo.attributes.size.needsUpdate = true;
}

export { emit, updateParticles };
