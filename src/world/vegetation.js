// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { broadleafGeos, bushGeo, outlineMat, pineGeo, rockGeo, toon } from '../render/models.js';
import { rand, rr, vnoise } from '../core/util.js';
import { scene } from '../core/renderer.js';
import { FLATS, biome, pathDist, terrainGrad, terrainH } from './terrain.js';
import { addCol } from './colliders.js';

// ---------- vegetation ----------
const windU = { value: 0 }; const leafSun = { value: new THREE.Vector3(0, 1, 0) };
const trees = []; // {x,z,y,type}
const outlineMeshes = [];
function canPlace(x, z) { if (Math.hypot(x, z) > 430) return false; for (const f of FLATS) if (Math.hypot(x - f.x, z - f.z) < f.r + 6) return false; return pathDist(x, z) > 5; }
{
  for (let n = 0; n < 9000 && trees.length < 2600; n++) {
    const x = rr(-450, 450), z = rr(-450, 450), h = terrainH(x, z); if (h < 2.5 || !canPlace(x, z)) continue;
    const [gx, gz] = terrainGrad(x, z); if (Math.hypot(gx, gz) > 0.7) continue;
    const b = biome(x, z, h); let p = b === 'forest' ? 0.9 : b === 'meadow' ? 0.12 : b === 'alpine' ? 0.5 : b === 'desert' ? 0.03 : 0.05;
    if (rand() > p) continue;
    const type = b === 'alpine' || b === 'snow' || (b === 'forest' && rand() < 0.3) ? 'pine' : b === 'desert' ? 'dry' : 'round';
    trees.push({ x, z, y: h, type, s: rr(0.8, 1.35) });
  }
  const groups = { round: [], pine: [], dry: [] }; trees.forEach((t) => groups[t.type].push(t));
  const BL = broadleafGeos(), PG = pineGeo(), RG = rockGeo(3), BG = bushGeo();
  const vc = (c) => toon(0xffffff, { vertexColors: true });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sv = new THREE.Vector3(), pv = new THREE.Vector3(), cc = new THREE.Color();
  const SWAY = 'float swk=max(p0.y+0.6,0.)*0.05; vec3 ip=vec3(instanceMatrix[3][0],0.,instanceMatrix[3][2]); p0.x+=sin(windT*1.3+ip.x*0.31+ip.z*0.17)*swk; p0.z+=sin(windT*1.05+ip.z*0.27)*swk*0.7;';
  const swayToon = (m) => { const c = m.clone(); c.onBeforeCompile = (sh) => { sh.uniforms.windT = windU; sh.uniforms.leafSun = leafSun; sh.vertexShader = 'uniform float windT;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec3 p0=transformed; ' + SWAY + ' transformed=p0; }'); sh.vertexShader = 'varying vec3 vLP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLP=position;'); sh.fragmentShader = 'uniform vec3 leafSun; varying vec3 vLP;\nfloat lh(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);} float ln3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(lh(i),lh(i+vec3(1,0,0)),f.x),mix(lh(i+vec3(0,1,0)),lh(i+vec3(1,1,0)),f.x),f.y),mix(mix(lh(i+vec3(0,0,1)),lh(i+vec3(1,0,1)),f.x),mix(lh(i+vec3(0,1,1)),lh(i+vec3(1,1,1)),f.x),f.y),f.z);}\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n{ float cl=ln3(vLP*3.2)*.65+ln3(vLP*7.5)*.35; diffuseColor.rgb*=mix(.72,1.16,smoothstep(.25,.75,cl)); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.08,1.1,.82),smoothstep(.6,.85,cl)*smoothstep(0.,.6,vLP.y)); }').replace('#include <opaque_fragment>', 'vec3 sv=normalize((viewMatrix*vec4(leafSun,0.)).xyz); float bk=pow(max(dot(-normalize(vViewPosition),sv),0.),5.)*step(0.,leafSun.y); outgoingLight+=diffuseColor.rgb*vec3(.55,.7,.25)*bk*.9;\n#include <opaque_fragment>'); }; c.customProgramCacheKey = () => 'sway'; return c; };
  const swayOutline = (w) => { const o = outlineMat.clone(); o.uniforms.w.value = w; o.uniforms.windT = windU; o.vertexShader = 'uniform float windT;\n' + o.vertexShader.replace('vec4 p=vec4(position,1.);', 'vec3 p0=position; ' + SWAY + ' vec4 p=vec4(p0,1.);'); return o; };
  // A shallow copy of a geometry: same attributes (and GPU buffers), new id. three caches vertex-array
  // objects per geometry+program, so chunks that share one geometry but have their own instanceMatrix
  // would rebind every attribute on each draw; giving each chunk its own geometry id avoids that.
  const shareGeo = (g) => { const c = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) c.setAttribute(k, a); c.setIndex(g.index); c.boundingBox = g.boundingBox; c.boundingSphere = g.boundingSphere; return c; };
  const mk = (geo0, mat, list, f, ol = 0.02, sway = false) => {
    if (sway) mat = swayToon(mat);
    const chunks = new Map(); for (const t of list) { const k = Math.floor(t.x / 160) + ',' + Math.floor(t.z / 160); if (!chunks.has(k)) chunks.set(k, []); chunks.get(k).push(t); }
    for (const part of chunks.values()) {
      const geo = shareGeo(geo0);
      const im = new THREE.InstancedMesh(geo, mat, part.length); im.castShadow = true; im.receiveShadow = true;
      part.forEach((t, i) => { f(t, pv, e, sv, cc); q.setFromEuler(e); m4.compose(pv, q, sv); im.setMatrixAt(i, m4); im.setColorAt(i, cc); });
      im.computeBoundingSphere(); im.matrixAutoUpdate = false; scene.add(im); // never moves: skip it in the per-frame matrix update
      if (ol) { const om = sway ? swayOutline(ol) : outlineMat.clone(); om.uniforms.w.value = ol; const o = new THREE.InstancedMesh(geo, om, part.length); o.instanceMatrix = im.instanceMatrix; o.boundingSphere = im.boundingSphere; o.matrixAutoUpdate = false; scene.add(o); outlineMeshes.push(o); }
    }
  };
  const trunkM = toon(0xffffff);
  mk(BL.trunk, trunkM, trees.filter((t) => t.type !== 'pine'), (t, p, e, s, c) => { p.set(t.x, t.y - 0.2, t.z); e.set(0, t.s * 9, 0); const H = t.type === 'dry' ? 2.8 : 3.4; s.set(t.s * 1.2, H * t.s, t.s * 1.2); c.set(t.type === 'dry' ? 0x9a7a55 : 0x6e4a30); });
  mk(new THREE.CylinderGeometry(0.15, 0.3, 1, 8).translate(0, 0.5, 0), trunkM, groups.pine, (t, p, e, s, c) => { p.set(t.x, t.y - 0.2, t.z); e.set(0, 0, 0); s.set(t.s, 2 * t.s, t.s); c.set(0x5e3e28); });
  mk(BL.crown, vc(), groups.round, (t, p, e, s, c) => { p.set(t.x, t.y + 3.9 * t.s, t.z); e.set(0, t.s * 7, 0); s.set(2.0 * t.s, 1.75 * t.s, 2.0 * t.s); c.setHSL(0.25 + vnoise(t.x * 0.02, t.z * 0.02) * 0.05, 0.55, 0.42 + rand() * 0.08); }, 0.02, true);
  mk(PG, vc(), groups.pine, (t, p, e, s, c) => { p.set(t.x, t.y, t.z); e.set(0, t.s * 5, 0); s.setScalar(t.s * 1.05); c.setHSL(0.38, 0.4, t.y > 90 ? 0.55 : 0.32); });
  mk(BL.crown, vc(), groups.dry, (t, p, e, s, c) => { p.set(t.x, t.y + 3 * t.s, t.z); e.set(0, t.s * 3, 0); s.set(1.7 * t.s, 0.8 * t.s, 1.7 * t.s); c.set(0xb7ad5a); });
  // bushes
  const bushes = [];
  for (let n = 0; n < 4000 && bushes.length < 900; n++) { const x = rr(-440, 440), z = rr(-440, 440), h = terrainH(x, z); if (h < 2.5 || !canPlace(x, z)) continue; const b = biome(x, z, h); if (b !== 'forest' && b !== 'meadow' || rand() > (b === 'forest' ? 0.8 : 0.3)) continue; bushes.push({ x, z, y: h, s: rr(0.7, 1.4) }); }
  mk(BG, vc(), bushes, (t, p, e, s, c) => { p.set(t.x, t.y + 0.3 * t.s, t.z); e.set(0, t.s * 9, 0); s.setScalar(t.s); c.setHSL(0.27, 0.5, 0.36 + rand() * 0.08); }, 0.015);
  for (const t of trees) addCol({ t: 'cyl', x: t.x, z: t.z, r: 0.45 * t.s, y0: t.y - 1, y1: t.y + 3 * t.s, climb: false, noStand: true, tree: t });
  // rocks
  const rocks = [];
  for (let n = 0; n < 2500 && rocks.length < 700; n++) { const x = rr(-450, 450), z = rr(-450, 450), h = terrainH(x, z); if (h < -2 || !canPlace(x, z)) continue; rocks.push({ x, z, y: h, s: rand() < 0.12 ? rr(2.5, 5) : rr(0.4, 1.3) }); }
  const rockM = toon(0xffffff, { vertexColors: true, noCache: true });
  rockM.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vRP; varying vec3 vRN;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n{ mat4 rm=modelMatrix;\n#ifdef USE_INSTANCING\n rm=rm*instanceMatrix;\n#endif\n vRP=(rm*vec4(transformed,1.)).xyz; vRN=normalize(mat3(rm)*objectNormal); }');
    sh.fragmentShader = 'varying vec3 vRP; varying vec3 vRN;\nfloat lh(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);} float ln3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(lh(i),lh(i+vec3(1,0,0)),f.x),mix(lh(i+vec3(0,1,0)),lh(i+vec3(1,1,0)),f.x),f.y),mix(mix(lh(i+vec3(0,0,1)),lh(i+vec3(1,0,1)),f.x),mix(lh(i+vec3(0,1,1)),lh(i+vec3(1,1,1)),f.x),f.y),f.z);}\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { float g=ln3(vRP*2.3)*.55+ln3(vRP*6.1)*.3+ln3(vRP*14.)*.15; float st=sin(vRP.y*5.5+ln3(vRP*.8)*6.)*.5+.5;
        diffuseColor.rgb*=mix(.78,1.12,g)*mix(.93,1.04,st);
        float crack=smoothstep(.47,.5,ln3(vRP*3.7))*(1.-smoothstep(.5,.53,ln3(vRP*3.7))); diffuseColor.rgb*=1.-crack*.35;
        float top=smoothstep(.45,.85,vRN.y)*smoothstep(.35,.6,ln3(vRP*1.4+3.))*(1.-smoothstep(70.,95.,vRP.y));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.36,.5,.22)*mix(.8,1.15,g),top*.85); }`);
  };
  const RG2 = rockGeo(11); RG2.scale(1.25, 0.7, 1.05);
  mk(RG2, rockM, rocks.filter((r, i) => i % 2), (t, p, e, s, c) => { p.set(t.x, t.y + t.s * 0.02, t.z); e.set(0, t.s * 5, 0); s.set(t.s * 1.1, t.s * 0.9, t.s); c.setHSL(0.08, 0.05, 0.58 + rand() * 0.14); });
  mk(RG, rockM, rocks.filter((r, i) => !(i % 2)), (t, p, e, s, c) => { p.set(t.x, t.y + t.s * 0.05, t.z); e.set(0, t.s * 3, 0); s.set(t.s * 1.2, t.s * 0.85, t.s); c.setHSL(0.08, 0.06, 0.55 + rand() * 0.15); });
  // big boulders: the cylinder only blocks; climbing follows the dome shape (player/locomotion.js domeH), not a vertical wall
  for (const r of rocks) if (r.s > 2) addCol({ t: 'cyl', x: r.x, z: r.z, r: r.s * 0.95, y0: r.y - 2, y1: r.y + r.s * 0.95, climb: false, dome: { R: r.s * 1.15, H: r.s * 0.8, y: r.y } });
}

export { trees, leafSun, outlineMeshes, windU };
