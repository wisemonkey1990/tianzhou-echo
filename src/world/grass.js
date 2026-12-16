// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { rand } from '../core/util.js';
import { scene } from '../core/renderer.js';
import { HM_GLSL, hmTex } from './terrain.js';

// ---------- GPU grass ----------
const GRASS_SIZE = 110, GRASS_N = 70000;
const grassHoles = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -1, -1));
// burnt patches (world/elemental.js): x, z, radius (0 = unused); grass inside is gone until it regrows
const grassBurns = Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 0));
const grassU = { holes: { value: grassHoles }, burns: { value: grassBurns }, burnN: { value: 0 }, time: { value: 0 }, hmap: { value: hmTex }, center: { value: new THREE.Vector2() }, light: { value: 1 }, push: { value: new THREE.Vector3() } };
const grass = (() => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.06, 0, 0, 0.06, 0, 0, -0.035, 0.5, 0.02, 0.035, 0.5, 0.02, 0, 1, 0.05]), 3));
  g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  const off = new Float32Array(GRASS_N * 4);
  for (let i = 0; i < GRASS_N; i++) { off[i * 4] = rand(); off[i * 4 + 1] = rand(); off[i * 4 + 2] = rand(); off[i * 4 + 3] = rand(); }
  g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4));
  g.instanceCount = GRASS_N;
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, grassU]), fog: true, side: THREE.DoubleSide,
    vertexShader: `uniform vec4 holes[8]; uniform vec4 burns[4]; uniform float burnN; uniform float time; uniform vec2 center; uniform vec3 push; attribute vec4 aOff; varying float vy; varying float vr; varying vec3 vtint; ${HM_GLSL}
    #include <fog_pars_vertex>
    void main(){ float S=${GRASS_SIZE}.; vec2 wp=center+mod(aOff.xy*S-center+S*.5,S)-S*.5;
      float dens=hmG(wp); float h=hmH(wp); float d=distance(wp,center);
      float cd=distance(wp,cameraPosition.xz); float k=step(aOff.z,dens)*(1.-smoothstep(S*.32,S*.5,d))*smoothstep(1.5,5.,cd);
      for(int i=0;i<8;i++){ vec4 hq=holes[i]; if(abs(wp.x-hq.x)<hq.z&&abs(wp.y-hq.y)<hq.w) k=0.; }
      if(burnN>0.) for(int i=0;i<4;i++){ vec4 bq=burns[i]; if(bq.z>0.&&distance(wp,bq.xy)<bq.z*(.85+aOff.z*.3)) k=0.; }
      float sc=(.45+aOff.w*.45)*k; float a=aOff.w*31.4; float ca=cos(a),sa=sin(a);
      vec3 p=position*vec3(1.,sc*(.55+aOff.z*.45),1.); p.xz*=sc>0.?1.:0.; p=vec3(p.x*ca-p.z*sa,p.y,p.x*sa+p.z*ca);
      float wv=sin(time*1.8+wp.x*.15+wp.y*.11)*.5+sin(time*3.1+wp.x*.4)*.2;
      vec2 pd=wp-push.xz; float pl=length(pd); float pw=(1.-smoothstep(0.,1.6,pl))*step(abs(push.y-h),2.);
      p.xz+=(vec2(wv*.25,wv*.12)+normalize(pd+1e-4)*pw*.7)*position.y;
      p.y*=1.-pw*.4;
      vec4 mvPosition=viewMatrix*vec4(wp.x+p.x,h+p.y,wp.y+p.z,1.); gl_Position=projectionMatrix*mvPosition;
      vy=position.y; vr=aOff.z; vtint=mix(vec3(.30,.55,.18),vec3(.42,.62,.2),aOff.w);
      #include <fog_vertex>
    }`,
    fragmentShader: `uniform float light; varying float vy; varying float vr; varying vec3 vtint;
    #include <fog_pars_fragment>
    void main(){ vec3 c=mix(vtint*.55,vtint*1.45+vec3(.08,.08,0.),vy); c=mix(c,c*vec3(1.1,1.05,.6),step(.93,vr)); gl_FragColor=vec4(c*light,1.);
    #include <colorspace_fragment>
    #include <fog_fragment>
    }`
  });
  Object.assign(m.uniforms, { holes: grassU.holes, burns: grassU.burns, burnN: grassU.burnN, time: grassU.time, hmap: grassU.hmap, center: grassU.center, light: grassU.light, push: grassU.push });
  const me = new THREE.Mesh(g, m); me.frustumCulled = false; scene.add(me); return me;
})();

export { grassHoles, grassBurns, grass, grassU };
