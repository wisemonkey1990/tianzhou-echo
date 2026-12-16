// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { scene } from '../core/renderer.js';
import { HM_GLSL, SEA, WH, hmTex } from './terrain.js';

// ---------- water ----------
const reflRT = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType });
const waterU = { tRefl: { value: reflRT.texture }, reflOn: { value: 0 }, reflMat: { value: new THREE.Matrix4() }, skyTop: { value: new THREE.Color() }, skyHor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, time: { value: 0 }, hmap: { value: hmTex }, light: { value: 1 }, deep: { value: new THREE.Color(0x1f6f8b) }, shal: { value: new THREE.Color(0x5fc7c9) } };
const water = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000, 1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
  uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, waterU]), transparent: true, fog: true, depthWrite: false,
  vertexShader: `varying vec3 wp; #include <fog_pars_vertex>
  void main(){ vec4 w=modelMatrix*vec4(position,1.); wp=w.xyz; vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition; #include <fog_vertex> }`.replace(/#include <(\w+)>/g, '\n#include <$1>\n'),
  fragmentShader: `uniform float time,light,reflOn; uniform sampler2D tRefl; uniform mat4 reflMat; uniform vec3 deep,shal,skyTop,skyHor,sunCol,sunDir; varying vec3 wp; ${HM_GLSL}
  #include <fog_pars_fragment>
  float n2(vec2 p){ return sin(p.x)*sin(p.y); }
  void main(){ float h=(abs(wp.x)<${WH}.&&abs(wp.z)<${WH}.)?hmH(wp.xz):-30.;
   float depth=clamp(-h/12.,0.,1.); vec3 c=mix(shal,deep,depth);
   float r=n2(wp.xz*.35+vec2(time*.7,time*.5))+n2(wp.xz*.6-vec2(time*.4,-time*.6))*.6;
   // wave normal from two scrolling ripple fields
   vec2 q=wp.xz; float e=.25;
   float hA=n2(q*.35+vec2(time*.7,time*.5))+n2(q*.6-vec2(time*.4,-time*.6))*.6+n2(q*1.7+vec2(time*1.3,0.))*.25;
   float hX=n2((q+vec2(e,0.))*.35+vec2(time*.7,time*.5))+n2((q+vec2(e,0.))*.6-vec2(time*.4,-time*.6))*.6+n2((q+vec2(e,0.))*1.7+vec2(time*1.3,0.))*.25;
   float hZ=n2((q+vec2(0.,e))*.35+vec2(time*.7,time*.5))+n2((q+vec2(0.,e))*.6-vec2(time*.4,-time*.6))*.6+n2((q+vec2(0.,e))*1.7+vec2(time*1.3,0.))*.25;
   vec3 N=normalize(vec3(-(hX-hA)/e*.12,1.,-(hZ-hA)/e*.12));
   vec3 V=normalize(cameraPosition-wp);
   float fres=.04+.96*pow(1.-max(dot(N,V),0.),5.);
   vec3 R=reflect(-V,N); vec3 skyR=mix(skyHor,skyTop,smoothstep(0.,.5,R.y));
   if(reflOn>0.){ vec4 rp=reflMat*vec4(wp,1.); vec2 ruv=rp.xy/rp.w*.5+.5+N.xz*.04; skyR=mix(skyR,texture2D(tRefl,ruv).rgb,reflOn*(1.-smoothstep(.9,1.,max(abs(ruv.x-.5),abs(ruv.y-.5))*2.))); }
   c=mix(c,skyR,fres*.85);
   float spec=pow(max(dot(R,sunDir),0.),220.)*step(0.,sunDir.y);
   c+=sunCol*spec*3.;
   c+=vec3(.8,.95,1.)*smoothstep(1.15,1.45,r)*.35;
   // shoreline foam bands + clearer shallows
   float foam=smoothstep(-1.2,-.2,h)*(.6+.4*sin(time*2.+h*6.)) + smoothstep(-2.4,-1.6,h)*smoothstep(-1.,-1.6,h)*(.5+.5*sin(time*1.3-h*4.+q.x*.2))*.5;
   c=mix(c,vec3(1.),clamp(foam,0.,1.)*.8);
   c*=light; gl_FragColor=vec4(c, mix(.55,.96,depth)+fres*.2);
   #include <colorspace_fragment>
   #include <fog_fragment>
  }`
}));
water.position.y = SEA; water.renderOrder = 1;
scene.add(water);
Object.assign(water.material.uniforms, { tRefl: waterU.tRefl, reflOn: waterU.reflOn, reflMat: waterU.reflMat, skyTop: waterU.skyTop, skyHor: waterU.skyHor, sunDir: waterU.sunDir, sunCol: waterU.sunCol, time: waterU.time, hmap: waterU.hmap, light: waterU.light, deep: waterU.deep, shal: waterU.shal });

export { reflRT, waterU, water };
