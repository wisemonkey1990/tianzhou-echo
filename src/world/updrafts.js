// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { mesh, toon } from '../render/models.js';
import { scene } from '../core/renderer.js';
import { groundAt } from './colliders.js';
import { STONE, STONE2, scyl } from './structures.js';
import { AXLE, markers } from './poi.js';

// ---------- wind pillars (updrafts) ----------
const updrafts = []; // {x,z,r,y0,top,active,mesh}
const windMat = new THREE.ShaderMaterial({
  uniforms: { time: { value: 0 }, col: { value: new THREE.Color(0xbaffd8) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: `varying vec2 vu; void main(){ vu=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform float time; uniform vec3 col; varying vec2 vu; void main(){ float s=sin(vu.x*40.+vu.y*30.-time*14.)*.5+.5; float a=smoothstep(.55,1.,s)*.35*(1.-vu.y)*smoothstep(0.,.05,vu.y); gl_FragColor=vec4(col,a);
  #include <colorspace_fragment>
  }`
});
function updraft(x, z, r, top, active = true, baseY) {
  const y0 = baseY ?? groundAt(x, z, 999).h;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.15, top - y0, 20, 1, true), windMat); m.position.set(x, y0 + (top - y0) / 2, z); m.visible = active; scene.add(m);
  const u = { x, z, r, y0, top, active, mesh: m }; updrafts.push(u); return u;
}
function windTower(x, z, top, name) {
  const y = groundAt(x, z, 999).h, g = new THREE.Group(); scene.add(g);
  scyl(g, x, y - 0.5, z, 6, 0.9, STONE, true, 16);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; scyl(g, x + Math.cos(a) * 5.4, y, z + Math.sin(a) * 5.4, 0.5, 7, STONE2, true, 6); }
  const ring = mesh(new THREE.TorusGeometry(5.6, 0.35, 6, 24), toon(0x7fd9b0, { emissive: 0x2a6a50 })); ring.rotation.x = Math.PI / 2; ring.position.set(x, y + 7.2, z); g.add(ring);
  markers.push({ x, z, label: name, type: 'tower' });
  return updraft(x, z, 3.6, top, true, y + 0.4);
}
windTower(-175, 70, 205, '林间风塔');
windTower(205, -120, 215, '东原风塔');
const AXLE_DRAFT = updraft(0, 18, 4.5, 292, false, AXLE.y);

export { windMat, updraft, updrafts, AXLE_DRAFT };
