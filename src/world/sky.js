// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { mergeGeos } from '../render/models.js';
import { rand, rr } from '../core/util.js';
import { scene } from '../core/renderer.js';

// ---------- sky ----------
const skyU = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() }, night: { value: 0 } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), new THREE.ShaderMaterial({
  uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: `varying vec3 vd; void main(){ vd=normalize(position); vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position=p.xyww; }`,
  fragmentShader: `uniform vec3 top,hor,bot,sunDir,sunCol; uniform float night; varying vec3 vd;
  float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  void main(){ float y=vd.y; vec3 c= y>0.? mix(hor,top,pow(clamp(y,0.,1.),0.55)) : mix(hor,bot,clamp(-y*3.,0.,1.));
   float s=max(dot(vd,sunDir),0.); c+=sunCol*(pow(s,600.)*3.+pow(s,8.)*.35);
   vec3 md=-sunDir; float m=max(dot(vd,md),0.); c+=vec3(.85,.9,1.)*smoothstep(.9985,.999,m)*night;
   vec2 sp=vec2(atan(vd.z,vd.x)*120., vd.y*240.); float st=step(.996,h21(floor(sp)))*smoothstep(0.,.3,y)*night; c+=vec3(st);
   gl_FragColor=vec4(c,1.);
   #include <colorspace_fragment>
  }`
}));
sky.renderOrder = -1; sky.frustumCulled = false;
scene.add(sky);

// clouds
const clouds = new THREE.Group();
{
  const cg = new THREE.IcosahedronGeometry(1, 2);
  const cm = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(1, 1, 1) }, skyHor: { value: new THREE.Color() }, skyTop: { value: new THREE.Color() }, night: { value: 0 } }]), fog: true,
    vertexShader: `varying vec3 vN; varying vec3 vW; #include <fog_pars_vertex>
      void main(){ vec3 p=position; vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal);
        vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition; #include <fog_vertex> }`.replace(/#include <(\w+)>/g, '\n#include <$1>\n'),
    fragmentShader: `uniform vec3 sunDir,sunCol,skyHor,skyTop; uniform float night; varying vec3 vN; varying vec3 vW;
      #include <fog_pars_fragment>
      void main(){ vec3 N=normalize(vN); vec3 V=normalize(cameraPosition-vW);
        float l=dot(N,sunDir)*.5+.5; l=smoothstep(.15,.95,l);
        vec3 lit=mix(vec3(1.),sunCol,.35); vec3 shade=mix(skyHor,skyTop,.5)*.78;
        vec3 c=mix(shade,lit,l*.85+.15*max(N.y,0.));
        float back=pow(max(dot(-V,sunDir),0.),6.)*pow(1.-max(dot(N,V),0.),2.);   // silver lining when backlit
        c+=sunCol*back*1.2;
        c*=mix(1.,.28,night);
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
