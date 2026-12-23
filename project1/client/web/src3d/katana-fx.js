/** Katana presentation: the sun's flare off the cutting edge, the light trail the blade sweeps while he attacks, the
 * shock rings, flash and sparks of a blow that lands, and the blade's glow
 * swelling with the fight. Everything is drawn in the character object's frame
 * (his feet stay put while he attacks), additive and unlit: no light is added,
 * so no scene shader recompiles. The group sits beside the character, following
 * his transform, so his own bounds stay his. Cues come from the katana clips' events. */
import * as T from '../vendor/three.module.min.js';
import {style,sunShadowShader} from './style.js';
import {BLADE_EDGE} from './character-surface.js';
const TRAIL_S=.28,HISTORY=40,SUB=8,SPARKS=120,GLOW=1.6,TIP_M=.16,INNER=.22;
// The tip's speed (m/s, full size) at which its trail starts to show, and is whole: a wind-up leaves none.
const TRAIL_MPS=[2,7];
// The flare: how square to the sun the blade must lie (radians either side), the least time between flashes (under three
// a second, for photosensitive eyes), its fade, and what stays while the blade is held in the light.
const FLARE_RAD=.02,FLARE_GAP_S=.45,FLARE_FADE_S=.22,FLARE_HELD=.22,BLADE_M=.6;
const GLOW_COLOR=new T.Color(.25,.95,.8);

export function createKatanaFx(object,model,scale){
  const handle=model.getObjectByName('katana'),tipBone=model.getObjectByName('blade.4');
  const glows=new Set();model.traverse(n=>{if(n.isMesh&&n.material.name==='glow')glows.add(n.material);});
  const additive=extra=>({transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false,...extra});
  const group=new T.Group();group.name='katana_fx';group.matrixAutoUpdate=false;

  // Trail: a ribbon between a point low on the blade and its tip, over the last TRAIL_S seconds, smoothed with
  // Catmull-Rom so a 30 FPS spin still reads as an arc. Drawn as swept steel: a silver sheet with fine streaks along the
  // cut, drawing in to a bright line at the tip as it ages, and warmed when the sun flashes off the edge.
  const points=(HISTORY-1)*SUB+1,trailPos=new Float32Array(points*6),trailData=new Float32Array(points*8),index=[];
  for(let i=0;i<points-1;i++){const a=i*2;index.push(a,a+1,a+2,a+1,a+3,a+2);}
  const trailGeometry=new T.BufferGeometry();
  trailGeometry.setAttribute('position',new T.BufferAttribute(trailPos,3).setUsage(T.DynamicDrawUsage));
  // Across (0 hilt side .. 1 tip), age (0 .. 1), metres the tip has swept, how fast it was (0 .. 1).
  trailGeometry.setAttribute('aTrail',new T.BufferAttribute(trailData,4).setUsage(T.DynamicDrawUsage));
  trailGeometry.setIndex(index);
  const trailUniforms={uFlash:{value:0},uSelf:style.selfLight};
  // Premultiplied: mostly added light, with a little cover so that it still shows over snow and bright sky.
  const trail=new T.Mesh(trailGeometry,new T.ShaderMaterial({uniforms:trailUniforms,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false,
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
    vertexShader:`attribute vec4 aTrail;varying vec4 vTrail;void main(){vTrail=aTrail;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float uFlash,uSelf;varying vec4 vTrail;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      void main(){float a=vTrail.x,t=clamp(vTrail.y,0.,1.),fade=pow(1.-t,1.15)*vTrail.w;
        float low=.8*pow(t,1.25),sheet=smoothstep(low,low+.5,a)*(1.-smoothstep(.97,1.,a));
        // Streaks lie along the sweep; far off, where they are finer than a pixel, they even out.
        float fine=1.-smoothstep(.25,.9,fwidth(a)*34.),streak=noise(vec2(a*34.,vTrail.z*1.1))*.6+noise(vec2(a*13.+7.,vTrail.z*.6))*.4;
        streak=mix(.4,smoothstep(.28,.82,streak),fine);
        float rimWide=max(.022,fwidth(a)*1.2),rim=exp(-pow((a-(1.-rimWide*1.6))/rimWide,2.)),head=exp(-t*11.);
        vec3 silver=mix(vec3(.62,.78,1.),vec3(1.,.98,.94),head),sun=vec3(1.,.72,.36);
        vec3 light=silver*(sheet*(.2+1.05*streak)*(.7+.8*head)+rim*1.2)+sun*uFlash*(sheet*(.25+.5*streak)+rim*.6)*(1.-t);
        float gain=fade*mix(.3,1.,uSelf);gl_FragColor=vec4(light*gain,clamp((sheet*(.2+.35*streak)+rim*.5)*fade,0.,.65));
        #include <colorspace_fragment>
      }`}));
  trail.frustumCulled=false;group.add(trail);
  const history=[];

  // A soft round dot for sparks.
  const dot=new Uint8Array(16*16*4);
  for(let y=0;y<16;y++)for(let x=0;x<16;x++){const r=Math.hypot(x-7.5,y-7.5)/7.5;dot.set([255,255,255,Math.round(255*Math.max(0,1-r)**2)],(y*16+x)*4);}
  const dotTexture=new T.DataTexture(dot,16,16);dotTexture.needsUpdate=true;
  const sparkPos=new Float32Array(SPARKS*3),sparkColor=new Float32Array(SPARKS*4),sparkVel=new Float32Array(SPARKS*3),sparkLife=new Float32Array(SPARKS),sparkAge=new Float32Array(SPARKS).fill(1);
  const sparkGeometry=new T.BufferGeometry();
  sparkGeometry.setAttribute('position',new T.BufferAttribute(sparkPos,3).setUsage(T.DynamicDrawUsage));
  sparkGeometry.setAttribute('color',new T.BufferAttribute(sparkColor,4).setUsage(T.DynamicDrawUsage));
  const sparks=new T.Points(sparkGeometry,new T.PointsMaterial(additive({size:.07*scale,map:dotTexture,vertexColors:true})));
  sparks.frustumCulled=false;group.add(sparks);
  let nextSpark=0;

  // Shock rings and a flash where a blow meets the ground.
  const ringGeometry=new T.RingGeometry(.86,1,64).rotateX(-Math.PI/2);
  const rings=[0,1].map(()=>{const m=new T.Mesh(ringGeometry,new T.MeshBasicMaterial(additive({color:GLOW_COLOR,side:T.DoubleSide,opacity:0})));m.visible=false;group.add(m);return {mesh:m,age:1,life:1,reach:1};});
  const flash=new T.Mesh(new T.SphereGeometry(1,16,12),new T.MeshBasicMaterial(additive({color:new T.Color(.8,1,.95),opacity:0})));flash.visible=false;group.add(flash);
  let flashAge=1;

  // The sun off the edge: a star with a long streak, facing the eye. Only in direct sun: its middle asks the same
  // shadows everything else does, a little toward the sun so that the blade does not shade itself.
  const flareUniforms={uSun:style.sun,uSelf:style.selfLight,uAt:{value:new T.Vector3()},uSize:{value:1},uGain:{value:0},uTurn:{value:0}};
  const flareMaterial=new T.ShaderMaterial({uniforms:flareUniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false,
    vertexShader:`uniform vec3 uAt;uniform float uSize;varying vec2 vP;
      void main(){vP=position.xy;vec4 eye=viewMatrix*vec4(uAt,1.);eye.xyz-=normalize(eye.xyz)*min(.12,length(eye.xyz)*.1);eye.xy+=position.xy*uSize;gl_Position=projectionMatrix*eye;}`,
    fragmentShader:`uniform vec3 uSun,uAt;uniform float uGain,uTurn,uSelf;varying vec2 vP;
      float ray(vec2 p,float thin,float reach){return exp(-abs(p.y)*thin)*exp(-abs(p.x)*reach);}
      void main(){float r=length(vP),edge=1.-smoothstep(.65,1.,r);if(edge<=0.)discard;
        vec3 at=uAt+uSun*.06;float sun=actorSunLight(at)*cloudObjectLight(at,uSun)*scenerySunLight(at,uSun);
        float c=cos(uTurn),s=sin(uTurn);vec2 q=mat2(c,-s,s,c)*vP,d=mat2(.7071,-.7071,.7071,.7071)*q;
        float star=ray(q,75.,4.)+ray(q.yx,75.,5.5)+.45*(ray(d,95.,9.)+ray(d.yx,95.,9.)),streak=ray(vP,130.,2.2)*.7;
        vec3 light=vec3(1.,.97,.9)*(exp(-r*r*260.)*2.5+star)+vec3(1.,.82,.5)*(streak+exp(-r*7.)*.3);
        gl_FragColor=vec4(light*uGain*uSelf*sun*edge,1.);
        #include <colorspace_fragment>
      }`});
  flareMaterial.onBeforeCompile=sunShadowShader;
  const flare=new T.Mesh(new T.PlaneGeometry(2,2),flareMaterial);flare.name='katana_flare';flare.frustumCulled=false;flare.castShadow=false;flare.visible=false;flare.renderOrder=7;group.add(flare);
  let out=false,flareLevel=0,flareSince=9,flareSize=1,lastSquare=null;
  const root=new T.Vector3(),end=new T.Vector3(),axis=new T.Vector3(),keen=new T.Vector3(),at=new T.Vector3(),half=new T.Vector3(),turn=new T.Quaternion();

  const v=new T.Vector3(),base=new T.Vector3(),tip=new T.Vector3();
  let glow=GLOW,charge=0;
  function bladePoints(){
    tipBone.updateWorldMatrix(true,false);  // this frame's pose, or the trail's outer edge lags its inner one
    object.worldToLocal(base.setFromMatrixPosition(handle.matrixWorld));
    object.worldToLocal(tipBone.localToWorld(tip.set(0,TIP_M,0)));
    return [base.clone().lerp(tip,INNER),tip.clone()];
  }
  function spawn(count,at,speed,lift,life){
    for(let k=0;k<count;k++){
      const i=nextSpark;nextSpark=(nextSpark+1)%SPARKS;
      const a=Math.random()*Math.PI*2,u=Math.random(),s=speed*(.4+.6*Math.random());
      sparkPos.set([at.x,at.y,at.z],i*3);
      sparkVel.set([Math.cos(a)*s*Math.sqrt(1-u*u),lift*(.5+Math.random())+s*u*.5,Math.sin(a)*s*Math.sqrt(1-u*u)],i*3);
      sparkAge[i]=0;sparkLife[i]=life*(.5+Math.random()*.5);
    }
  }
  function ring(slot,at,reach,life){const r=rings[slot];r.age=0;r.life=life;r.reach=reach;r.mesh.position.set(at.x,.04*scale,at.z);r.mesh.visible=true;}
  function cue(name){
    if(name==='charge')charge=1;
    else if(name==='impact'){
      const [,t]=bladePoints();t.y=Math.max(.04*scale,t.y);
      ring(0,t,2.6*scale,.45);ring(1,t,1.4*scale,.7);
      flash.position.copy(t);flashAge=0;flash.visible=true;
      spawn(70,t,3.2*scale,2.2*scale,.8);charge=.6;
    }
    else if(name==='ring'||name==='flick'){const [,t]=bladePoints();spawn(name==='ring'?14:20,t,1.2*scale,.6*scale,.45);}
    else if(name==='land'){object.worldToLocal(model.getWorldPosition(v));v.y=0;ring(1,v,1.1*scale,.4);spawn(16,v.setY(.05*scale),1.4*scale,.5*scale,.35);}
  }
  /** The sun on the blade, once the camera is placed. A straight edge mirrors the sun where it lies square to halfway between
   * the sun and the eye: that place slides along it as he moves, and a swing sweeps through it between two frames, so a
   * change of side counts too. `flashes` false (reduced motion): only the held light, eased. */
  function glint(eye,dt,flashes=true){
    flareSince+=dt;let held=0,crossed=false;
    if(out&&object.visible){
      tipBone.updateWorldMatrix(true,false);root.setFromMatrixPosition(handle.matrixWorld);tipBone.localToWorld(end.set(0,TIP_M,0));axis.subVectors(end,root);const size=axis.length();
      if(size>BLADE_M*scale*.6){
        axis.divideScalar(size);keen.copy(BLADE_EDGE).applyQuaternion(tipBone.getWorldQuaternion(turn));
        const square=k=>{at.copy(root).addScaledVector(axis,size*k);return axis.dot(half.subVectors(eye,at).normalize().add(style.sun.value).normalize());};
        const a=square(.25),b=square(1),k=T.MathUtils.clamp(.25+.75*a/((a-b)||1e-6),.25,1),off=square(k),side=Math.sign(a+b);
        // The ground sides carry the sun as well as the edge itself: only light straight onto the spine shows nothing.
        const faces=T.MathUtils.smoothstep(keen.dot(half),-.98,-.8);
        held=Math.exp(-((off/FLARE_RAD)**2))*faces;crossed=lastSquare!==null&&side!==lastSquare&&faces>.5;lastSquare=side;
        flareUniforms.uAt.value.copy(at).addScaledVector(keen,.018*scale);
        flareSize=Math.max(.6*scale,eye.distanceTo(at)*.11);flareUniforms.uTurn.value=k*.9;
      }else lastSquare=null;
    }else lastSquare=null;
    if(flashes&&flareSince>FLARE_GAP_S&&(crossed||held>.5&&flareLevel<.05)){flareLevel=1;flareSince=0;}
    const rest=held*FLARE_HELD;flareLevel=rest+(flareLevel-rest)*Math.exp(-dt/FLARE_FADE_S);
    flareUniforms.uGain.value=flareLevel*2;flareUniforms.uSize.value=flareSize*(1+1.6*flareLevel);  // a flash swells, then draws in
    flare.visible=flareLevel>.01;
  }
  /** attacking: emit the trail; drawn: the blade is out (its glow idles brighter). */
  function update(dt,attacking,drawn){
    if(!group.parent&&object.parent)object.parent.add(group);
    out=drawn;
    group.matrix.copy(object.matrix);group.matrixWorldNeedsUpdate=true;group.visible=object.visible;
    // Trail history: age out old samples, add this frame's while attacking.
    for(const h of history)h.age+=dt;
    while(history.length&&history[0].age>TRAIL_S)history.shift();
    if(attacking){
      const [a,b]=bladePoints(),last=history.at(-1),step=last&&last.age<.1?b.distanceTo(last.b):0;
      history.push({a,b,age:0,swept:(last?.swept??0)+step,fast:T.MathUtils.smoothstep(step/Math.max(dt,1e-3)/scale,...TRAIL_MPS)});if(history.length>HISTORY)history.shift();}
    const n=history.length;let count=0;
    if(n>=2){
      const at=(i,k)=>history[Math.max(0,Math.min(n-1,i))][k];
      const cr=(p0,p1,p2,p3,t,out)=>{const t2=t*t,t3=t2*t;
        return out.set(0,0,0).addScaledVector(p0,-.5*t3+t2-.5*t).addScaledVector(p1,1.5*t3-2.5*t2+1).addScaledVector(p2,-1.5*t3+2*t2+.5*t).addScaledVector(p3,.5*t3-.5*t2);};
      for(let i=0;i<n-1;i++)for(let s=0;s<(i===n-2?SUB+1:SUB);s++){
        const t=s/SUB,age=history[i].age+(history[i+1].age-history[i].age)*t,o=count*6,c=count*8;
        cr(at(i-1,'a'),at(i,'a'),at(i+1,'a'),at(i+2,'a'),t,v);trailPos.set([v.x,v.y,v.z],o);
        cr(at(i-1,'b'),at(i,'b'),at(i+1,'b'),at(i+2,'b'),t,v);trailPos.set([v.x,v.y,v.z],o+3);
        const next=history[i+1],here=history[i],old=Math.min(1,age/TRAIL_S),swept=here.swept+(next.swept-here.swept)*t,fast=here.fast+(next.fast-here.fast)*t;
        trailData.set([0,old,swept,fast,1,old,swept,fast],c);
        count++;
      }
    }
    trailGeometry.setDrawRange(0,Math.max(0,count-1)*6);
    trail.visible=count>1;
    trailGeometry.attributes.position.needsUpdate=trailGeometry.attributes.aTrail.needsUpdate=true;trailUniforms.uFlash.value=flareLevel;
    // Sparks: gravity and drag, white-hot to glow colour to nothing.
    let live=false;
    for(let i=0;i<SPARKS;i++){
      if(sparkAge[i]>=1){sparkColor[i*4+3]=0;continue;}
      live=true;sparkAge[i]+=dt/sparkLife[i];
      const drag=Math.exp(-dt*2.5);sparkVel[i*3]*=drag;sparkVel[i*3+2]*=drag;sparkVel[i*3+1]-=9.8*scale*dt;
      for(let k=0;k<3;k++)sparkPos[i*3+k]+=sparkVel[i*3+k]*dt;
      if(sparkPos[i*3+1]<.02*scale){sparkPos[i*3+1]=.02*scale;sparkVel[i*3+1]*=-.35;}
      const f=Math.max(0,1-sparkAge[i]),w=f*f;
      sparkColor.set([GLOW_COLOR.r+w*.75,GLOW_COLOR.g+w*.05,GLOW_COLOR.b+w*.2,f],i*4);
    }
    sparks.visible=live;
    sparkGeometry.attributes.position.needsUpdate=sparkGeometry.attributes.color.needsUpdate=true;
    for(const r of rings){
      if(!r.mesh.visible)continue;r.age+=dt/r.life;
      if(r.age>=1){r.mesh.visible=false;continue;}
      const e=1-(1-r.age)**3;r.mesh.scale.setScalar(.1+r.reach*e);r.mesh.material.opacity=(1-r.age)**1.5;
    }
    if(flash.visible){flashAge+=dt/.18;flash.visible=flashAge<1;flash.scale.setScalar((.08+.25*flashAge)*scale);flash.material.opacity=(1-flashAge)**2;}
    // Glow: idles at the material's own level holstered, warmer drawn, hot in a
    // swing, and flares on a charge cue.
    charge=Math.max(0,charge-dt*1.6);
    const goal=(attacking?4:drawn?2.2:GLOW)+charge*8;
    glow+=(goal-glow)*(1-Math.exp(-dt*12));
    for(const m of glows)m.emissiveIntensity=glow;
  }
  function dispose(){
    group.removeFromParent();flare.geometry.dispose();flareMaterial.dispose();trailGeometry.dispose();trail.material.dispose();sparkGeometry.dispose();sparks.material.dispose();dotTexture.dispose();
    ringGeometry.dispose();for(const r of rings)r.mesh.material.dispose();flash.geometry.dispose();flash.material.dispose();
  }
  return {update,cue,glint,dispose,get flare(){return flareLevel;},get trailPoints(){return trail.visible?trailGeometry.drawRange.count/6+1:0;},get sparksLive(){return sparks.visible;}};
}
