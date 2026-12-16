// 天轴回响 — post-processing chain: soft depth-of-field (far blur), bloom, colour grade + vignette.
import * as THREE from 'three';
import { EffectComposer } from '../../vendor/addons/postprocessing/EffectComposer.js';
import { ShaderPass } from '../../vendor/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from '../../vendor/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../../vendor/addons/postprocessing/OutputPass.js';

// one full-screen pass on the scene colour + depth:
// depth-based ambient occlusion, height fog with sun in-scattering, sun shafts, far-field depth of field
const SceneFX = {
  uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, near: { value: 0.1 }, far: { value: 2000 }, focus: { value: 8 }, range: { value: 60 }, maxBlur: { value: 2.5 }, res: { value: new THREE.Vector2(1, 1) },
    projInv: { value: new THREE.Matrix4() }, camWorld: { value: new THREE.Matrix4() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunUV: { value: new THREE.Vector2(0.5, 0.5) }, sunVis: { value: 0 },
    fogCol: { value: new THREE.Color(0xbfd8e8) }, sunCol: { value: new THREE.Color(0xfff0d0) }, fogDen: { value: 0.0016 }, fogFall: { value: 0.012 }, aoK: { value: 1 }, rayK: { value: 1 }, night: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `
    #include <packing>
    uniform sampler2D tDiffuse, tDepth; uniform float near, far, focus, range, maxBlur, fogDen, fogFall, aoK, rayK, sunVis, night; uniform vec2 res, sunUV;
    uniform mat4 projInv, camWorld; uniform vec3 sunDir, fogCol, sunCol; varying vec2 vUv;
    float dAt(vec2 uv){ return texture2D(tDepth,uv).x; }
    float eyeZ(vec2 uv){ return -perspectiveDepthToViewZ(dAt(uv),near,far); }
    vec3 viewPos(vec2 uv,float d){ vec4 p=projInv*vec4(uv*2.-1.,d*2.-1.,1.); return p.xyz/p.w; }
    void main(){
      float d0=dAt(vUv); float z=eyeZ(vUv);
      vec4 c=texture2D(tDiffuse,vUv);
      // --- depth of field (far field only) ---
      float coc=clamp((z-focus-25.)/range,0.,1.)*maxBlur;
      if(coc>0.15){ vec2 px=coc/res; vec4 acc=c; float n=1.;
        for(int i=0;i<10;i++){ float a=float(i)*2.39996; float r=sqrt(float(i)+0.5)/3.2; vec2 o=vec2(cos(a),sin(a))*r*px*1.6;
          float w=eyeZ(vUv+o)>focus?1.:0.25; acc+=texture2D(tDiffuse,vUv+o)*w; n+=w; } c=acc/n; }
      bool sky=d0>0.99999;
      // --- ambient occlusion from depth (cheap SAO-style, view-space) ---
      if(aoK>0. && !sky && z<120.){
        vec3 P=viewPos(vUv,d0); vec3 N=normalize(cross(dFdx(P),dFdy(P)));
        float rad=clamp(0.6/max(z,0.5),0.004,0.08); float occ=0.;
        for(int i=0;i<10;i++){ float a=float(i)*2.39996+fract(sin(dot(vUv,vec2(12.9898,78.233)))*43758.5)*6.28; float r=(float(i)+1.)/10.;
          vec2 o=vec2(cos(a),sin(a))*r*rad*vec2(res.y/res.x,1.);
          vec3 S=viewPos(vUv+o,dAt(vUv+o)); vec3 v=S-P; float dl=length(v);
          occ+=max(dot(N,v/dl)-0.08,0.)*(1.-smoothstep(0.3,1.6,dl)); }
        occ=clamp(occ/10.*2.2,0.,1.)*(1.-smoothstep(60.,120.,z));
        c.rgb*=1.-occ*0.55*aoK;
      }
      // --- height fog with sun in-scattering (aerial perspective) ---
      vec3 vp=viewPos(vUv,sky?0.9999:d0); vec3 wp=(camWorld*vec4(vp,1.)).xyz; vec3 cp=camWorld[3].xyz;
      vec3 rd=wp-cp; float dist=length(rd); rd/=dist;
      float hf=fogDen*exp(-fogFall*max(cp.y,0.))*(1.-exp(-fogFall*rd.y*dist))/max(fogFall*rd.y,1e-4);
      if(abs(rd.y)<1e-3) hf=fogDen*exp(-fogFall*cp.y)*dist;
      float fog=sky?0.:clamp(1.-exp(-hf),0.,0.92);
      float sunAmt=pow(max(dot(rd,sunDir),0.),8.)*(1.-night);
      vec3 fc=mix(fogCol,sunCol,sunAmt*0.75);
      c.rgb=mix(c.rgb,fc,fog);
      // --- sun shafts: march toward the sun, gather unoccluded sky ---
      if(rayK>0. && sunVis>0.){
        vec2 dv=(sunUV-vUv)/24.; vec2 uv=vUv; float acc=0.; float wt=1.;
        for(int i=0;i<24;i++){ uv+=dv; if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.) break; acc+=step(0.99999,dAt(uv))*wt; wt*=0.94; }
        float shaft=acc/14.*sunVis*(1.-smoothstep(0.,0.9,length((vUv-sunUV)*vec2(res.x/res.y,1.))));
        c.rgb+=sunCol*shaft*0.32*rayK;
      }
      gl_FragColor=c;
    }`,
};
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, sat: { value: 1.12 }, vig: { value: 0.28 }, warm: { value: 0.04 }, night: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float sat, vig, warm, night; varying vec2 vUv;
    void main(){
      vec4 c=texture2D(tDiffuse,vUv);
      float l=dot(c.rgb,vec3(.299,.587,.114));
      c.rgb=mix(vec3(l),c.rgb,sat);
      c.rgb+=vec3(warm,warm*.4,-warm)*(1.-l)*(1.-night);                 // warm shadows by day
      c.rgb=mix(c.rgb,c.rgb*vec3(.85,.92,1.12),night*.5);                  // moonlit blue at night
      vec2 d=vUv-.5; c.rgb*=1.-dot(d,d)*vig*2.2;
      gl_FragColor=c;
    }`,
};

export function makePost(renderer, scene, camera) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  // scene is rendered into our own target (colour + depth); the composer only runs full-screen passes
  const sceneRT = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType });
  sceneRT.depthTexture = new THREE.DepthTexture(size.x, size.y); sceneRT.depthTexture.type = THREE.UnsignedIntType;
  const composer = new EffectComposer(renderer);
  const dof = new ShaderPass(SceneFX, 'none'); dof.material.extensions = { derivatives: true }; dof.uniforms.tDiffuse.value = sceneRT.texture; dof.uniforms.tDepth.value = sceneRT.depthTexture; composer.addPass(dof);
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.22, 0.5, 0.93); composer.addPass(bloom);
  const grade = new ShaderPass(GradeShader); composer.addPass(grade);
  composer.addPass(new OutputPass());
  const api = {
    composer, dof, bloom, grade, enabled: true,
    setSize(w, h, pr) { composer.setPixelRatio(pr); composer.setSize(w, h); sceneRT.setSize(Math.floor(w * pr), Math.floor(h * pr)); dof.uniforms.res.value.set(w * pr, h * pr); },
    fx(o) { for (const k in o) { const u = dof.uniforms[k]; if (u.value && u.value.copy) u.value.copy(o[k]); else u.value = o[k]; } },
    render(focusDist, night, dt) {
      dof.uniforms.projInv.value.copy(camera.projectionMatrixInverse); dof.uniforms.camWorld.value.copy(camera.matrixWorld);
      { const sd = dof.uniforms.sunDir.value; const sp = camera.position.clone().addScaledVector(sd, 1000).project(camera);
        dof.uniforms.sunUV.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5); const fwd = camera.getWorldDirection(new THREE.Vector3());
        dof.uniforms.sunVis.value = Math.max(0, fwd.dot(sd)) * (sp.z < 1 ? 1 : 0) * (1 - night) * (sd.y > 0 ? 1 : 0); }
      dof.uniforms.night.value = night;
      dof.uniforms.near.value = camera.near; dof.uniforms.far.value = camera.far;
      dof.uniforms.focus.value = focusDist; dof.uniforms.range.value = Math.max(140, focusDist * 12);
      grade.uniforms.night.value = night; bloom.strength = 0.2 + night * 0.3;
      renderer.setRenderTarget(sceneRT); renderer.render(scene, camera); renderer.setRenderTarget(null);
      composer.render(dt);
    },
  };
  return api;
}
