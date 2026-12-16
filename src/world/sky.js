// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { mergeGeos } from '../render/models.js';
import { rand, rr } from '../core/util.js';
import { scene } from '../core/renderer.js';

// ---------- sky ----------
// cover/cTime/cWind/oct drive the cloud deck painted into the sky (stage 4 weather); grey dims a stormy sky, flash is lightning
// a small tiling value-noise texture: one lookup per octave of the cloud deck instead of four hashes (cheap on phones)
const NZ = 128, CELLS = 32;
const nzTex = (() => {
  const lat = new Float32Array(CELLS * CELLS); for (let i = 0; i < lat.length; i++) { const h = Math.sin(i * 127.1 + 311.7) * 43758.5453; lat[i] = h - Math.floor(h); } // its own hash: the world's seeded rand() stays untouched
  const d = new Uint8Array(NZ * NZ * 4), sm = (t) => t * t * (3 - 2 * t), L = (x, y) => lat[((y % CELLS) + CELLS) % CELLS * CELLS + ((x % CELLS) + CELLS) % CELLS];
  for (let y = 0; y < NZ; y++) for (let x = 0; x < NZ; x++) {
    const fx = x / NZ * CELLS, fy = y / NZ * CELLS, ix = Math.floor(fx), iy = Math.floor(fy), tx = sm(fx - ix), ty = sm(fy - iy);
    const v = (L(ix, iy) * (1 - tx) + L(ix + 1, iy) * tx) * (1 - ty) + (L(ix, iy + 1) * (1 - tx) + L(ix + 1, iy + 1) * tx) * ty;
    const o = (y * NZ + x) * 4; d[o] = d[o + 1] = d[o + 2] = Math.round(v * 255); d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, NZ, NZ, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
})();
const skyU = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() }, night: { value: 0 },
  cover: { value: 0.3 }, cTime: { value: 0 }, cWind: { value: new THREE.Vector2(0.6, 0.2) }, grey: { value: 0 }, flash: { value: 0 }, oct: { value: 4 }, nz: { value: nzTex } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), new THREE.ShaderMaterial({
  uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: `varying vec3 vd; void main(){ vd=normalize(position); vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position=p.xyww; }`,
  fragmentShader: `uniform vec3 top,hor,bot,sunDir,sunCol; uniform float night,cover,cTime,grey,flash,oct; uniform vec2 cWind; uniform sampler2D nz; varying vec3 vd;
  float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float n2(vec2 p){ return texture2D(nz,p*${(1 / CELLS).toFixed(5)}).r; }
  float fbm(vec2 p){ float s=0., a=.5, n=0.; for(int i=0;i<5;i++){ if(float(i)>=oct) break; s+=a*n2(p); n+=a; p=p*2.07+vec2(5.3,1.9); a*=.5; } return s/n; }
  float dens(vec2 p){ return smoothstep(1.-cover*.85, 1.25-cover*.75, fbm(p)); }
  void main(){ float y=vd.y; vec3 c= y>0.? mix(hor,top,pow(clamp(y,0.,1.),0.55)) : mix(hor,bot,clamp(-y*3.,0.,1.));
   vec3 g=vec3(dot(c,vec3(.3,.5,.2)))*.82; c=mix(c,g,grey);
   float s=max(dot(vd,sunDir),0.); c+=sunCol*(pow(s,600.)*3.+pow(s,8.)*.35)*(1.-grey*.8);
   vec3 md=-sunDir; float m=max(dot(vd,md),0.); c+=vec3(.85,.9,1.)*smoothstep(.9985,.999,m)*night*(1.-grey);
   vec2 sp=vec2(atan(vd.z,vd.x)*120., vd.y*240.); float st=step(.996,h21(floor(sp)))*smoothstep(0.,.3,y)*night*(1.-cover); c+=vec3(st);
   if(y>.015){ // a cloud deck on a plane overhead: density, plus a second look toward the sun for self-shadowing
    vec2 p=vd.xz/(y+.08)*1.1+cWind*mod(cTime,4000.);
    float d=dens(p); if(d>.001){ float ds=dens(p+sunDir.xz*.35);
     float lit=clamp(.55+(d-ds)*2.2,0.,1.)*(1.-grey*.6);
     vec3 shade=mix(hor,top,.35)*mix(.72,.42,grey); vec3 sunl=mix(vec3(1.),sunCol,.45)*mix(1.,.3,night);
     vec3 cl=mix(shade,sunl,lit)+sunCol*pow(s,6.)*(1.-d)*.8; // a bright rim where the sun shines through thin cloud
     c=mix(c,cl,d*smoothstep(.015,.2,y)*.92); } }
   c+=vec3(.75,.8,1.)*flash;
   gl_FragColor=vec4(c,1.);
   #include <colorspace_fragment>
  }`
}));
// drawn after the other opaque things: the depth test then skips every pixel they cover, so the cloud deck costs only open sky
sky.renderOrder = 1e5; sky.frustumCulled = false;
scene.add(sky);

// clouds
const clouds = new THREE.Group();
{
  const cg = new THREE.IcosahedronGeometry(1, 2);
  const cm = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(1, 1, 1) }, skyHor: { value: new THREE.Color() }, skyTop: { value: new THREE.Color() }, night: { value: 0 }, grey: skyU.grey, flash: skyU.flash }]), fog: true,
    vertexShader: `varying vec3 vN; varying vec3 vW; #include <fog_pars_vertex>
      void main(){ vec3 p=position; vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal);
        vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition; #include <fog_vertex> }`.replace(/#include <(\w+)>/g, '\n#include <$1>\n'),
    fragmentShader: `uniform vec3 sunDir,sunCol,skyHor,skyTop; uniform float night,grey,flash; varying vec3 vN; varying vec3 vW;
      #include <fog_pars_fragment>
      void main(){ vec3 N=normalize(vN); vec3 V=normalize(cameraPosition-vW);
        float l=dot(N,sunDir)*.5+.5; l=smoothstep(.15,.95,l);
        vec3 lit=mix(vec3(1.),sunCol,.35); vec3 shade=mix(skyHor,skyTop,.5)*.78;
        vec3 c=mix(shade,lit,l*.85+.15*max(N.y,0.));
        float back=pow(max(dot(-V,sunDir),0.),6.)*pow(1.-max(dot(N,V),0.),2.);   // silver lining when backlit
        c+=sunCol*back*1.2;
        c*=mix(1.,.28,night);
        c=mix(c,vec3(dot(c,vec3(.3,.5,.2)))*.62,grey)+vec3(.7,.75,.9)*flash; // storm clouds go dark grey; lightning lights them
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  clouds.userData.mat = cm;
  for (let i = 0; i < 46; i++) {
    const g = new THREE.Group(); const n = 4 + (rand() * 5 | 0), s = rr(8, 20);
    const parts = []; for (let k = 0; k < n; k++) { const pg = cg.clone(); pg.scale(s * rr(0.7, 1.2), s * rr(0.45, 0.7), s * rr(0.7, 1.1)); pg.translate(rr(-1.6, 1.6) * s, rr(-0.2, 0.5) * s, rr(-0.8, 0.8) * s); parts.push(pg); }
    g.add(new THREE.Mesh(mergeGeos(parts), cm));
    g.position.set(rr(-700, 700), rr(95, 230), rr(-700, 700)); g.userData.v = rr(1, 3);
    clouds.add(g);
  }
  scene.add(clouds);
}

export { sky, clouds, skyU };
