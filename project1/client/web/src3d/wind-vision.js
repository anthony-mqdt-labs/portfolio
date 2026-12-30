/** Wind vision: for a few seconds in flight the valley goes dark and neon, and the air shows. A ring runs out from the flyer;
 * behind it the ground turns to glowing contours and the wind to lines, coloured by what they do: magenta rises, blue sinks.
 *
 * The lines follow the game's own air (navigation.sampleEnvironment), the same that carries the wing: nothing is made up.
 * They are traced once a look, a few a frame, then stand still while light runs along them at the wind's speed.
 * Drawn on the canvas over the finished picture, against its depth; out of flight it costs nothing. */
import * as T from '../vendor/three.module.min.js';

export const VISION={seconds:6.5,fade_s:.6,front_mps:180,front_mps2:1100,lines:180,points:22,step_m:14,reach_m:620,lines_a_frame:10};

/** How strongly it shows, 0..1, `t` seconds in. */
export function visionAmount(t){
  const k=Math.max(0,Math.min(1,Math.min(t,VISION.seconds-t)/VISION.fade_s));return k*k*(3-2*k);
}
/** One line of air through `from` [x, y, z] (map axes, z up), half upwind and half down: [x, y, z, lift m/s] a point, evenly spaced.
 * `air(x,y,z)`: {wx, wy, lift}; `floor(x,y)`: the ground. */
export function traceWind(from,air,floor,{points=VISION.points,step_m=VISION.step_m}={}){
  const run=(way,n)=>{
    let [x,y,z]=from;const out=[];
    for(let i=0;i<n;i++){
      const a=air(x,y,z),v=Math.hypot(a.wx,a.wy,a.lift);if(!(v>.05))break;
      const k=way*step_m/v;x+=a.wx*k;y+=a.wy*k;z=Math.max(floor(x,y)+3,z+a.lift*k);out.push([x,y,z,a.lift]);
    }
    return out;
  };
  const back=run(-1,points>>1).reverse(),here=air(...from);
  return [...back,[...from,here.lift],...run(1,points-1-(points>>1))];
}

const SKY=`vec3 lift(float w){return w>0.?mix(vec3(.16,.85,1.),vec3(1.,.16,.72),smoothstep(.2,1.8,w)):mix(vec3(.16,.85,1.),vec3(.18,.28,1.),smoothstep(.2,1.8,-w));}`;

export function createWindVision(renderer,camera,{air,floor,random=Math.random}){
  const {lines,points}=VISION,count=lines*points*2;
  const at=new Float32Array(count*4),toward=new Float32Array(count*3),along=new Float32Array(count*3),index=[];
  for(let l=0;l<lines;l++)for(let p=0;p<points;p++)for(const s of [0,1]){
    const v=(l*points+p)*2+s;along.set([p/(points-1),s*2-1,l],v*3);
    if(p+1<points&&s===0)index.push(v,v+1,v+2,v+1,v+3,v+2);
  }
  const geometry=new T.BufferGeometry(),position=new T.BufferAttribute(at,4),next=new T.BufferAttribute(toward,3);
  geometry.setAttribute('aAt',position);geometry.setAttribute('aToward',next);geometry.setAttribute('aAlong',new T.BufferAttribute(along,3));geometry.setIndex(index);
  const uniforms={uDepth:{value:null},uBack:{value:new T.Matrix4()},uEye:{value:new T.Vector3()},uFrom:{value:new T.Vector3()},uAmount:{value:0},uFront:{value:0},uTime:{value:0},uSize:{value:new T.Vector2()},uRange:{value:new T.Vector2()}};
  // The canvas keeps its own alpha, or the page behind it shows through.
  const blend={blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor,transparent:true,depthTest:false,depthWrite:false,uniforms,blending:T.CustomBlending,blendSrc:T.OneFactor};
  // The world, dimmed: colour is added to what is left of the picture (alpha).
  const world=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({...blend,blendDst:T.SrcAlphaFactor,
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`uniform sampler2D uDepth;uniform mat4 uBack;uniform vec3 uEye,uFrom;uniform float uAmount,uFront;varying vec2 vUv;
      float rule(float v,float gap,float wide){float g=v/gap,w=fwidth(g);return (1.-smoothstep(w*wide,w*(wide+1.),abs(fract(g-.5)-.5)))*(1.-smoothstep(.12,.45,w));}
      void main(){
        float d=texture2D(uDepth,vUv).r;vec4 h=uBack*vec4(vUv*2.-1.,d*2.-1.,1.);vec3 p=h.xyz/h.w;
        bool sky=d>.99999;float far=sky?1e5:distance(p,uFrom),near=sky?1.:smoothstep(5.,26.,distance(p,uEye));
        // Peaks past 4 km go dark with the sky, or their snow would hang in it as white scraps.
        float dusk=smoothstep(1200.,8000.,uFront),seen=mix(smoothstep(0.,60.,uFront-far),dusk,sky?1.:smoothstep(3000.,4000.,far))*uAmount;
        float ring=sky?0.:exp(-abs(uFront-far)/22.)*uAmount;
        // Contours of the land, and a square grid that fades with distance.
        float hills=max(rule(p.y,20.,.6)*.55,rule(p.y,100.,1.2)),grid=max(rule(p.x,50.,.4),rule(p.z,50.,.4))*(1.-smoothstep(300.,1400.,far));
        vec3 neon=sky?mix(vec3(.10,.02,.16),vec3(.005,.01,.05),smoothstep(.35,.95,vUv.y)):
          vec3(.015,.02,.06)+vec3(.05,.75,.85)*hills*.55*exp(-far/3800.)+vec3(.45,.1,.8)*grid*.22;
        gl_FragColor=vec4(neon*seen*near+vec3(.25,.95,1.)*ring*.8*near,1.-.84*seen*near);
      }`}));
  const wind=new T.Mesh(geometry,new T.ShaderMaterial({...blend,blendDst:T.OneFactor,side:T.DoubleSide,
    vertexShader:`attribute vec4 aAt;attribute vec3 aToward,aAlong;uniform vec3 uFrom;uniform vec2 uSize;varying vec3 vLine;varying float vLift,vFar,vDepth;varying vec2 vPx;
      void main(){
        vec4 a=projectionMatrix*viewMatrix*vec4(aAt.xyz,1.),b=projectionMatrix*viewMatrix*vec4(aAt.xyz+aToward,1.);
        vec2 run=(b.xy/max(b.w,.01)-a.xy/max(a.w,.01))*uSize;run=length(run)>.0001?normalize(run):vec2(1.,0.);
        // About a metre and a half across, never thinner than 1.5 pixels nor thicker than 6.
        float px=clamp(1.5*projectionMatrix[1][1]*uSize.y*.5/max(a.w,.01),1.5,6.)*uSize.y/900.;
        a.xy+=vec2(-run.y,run.x)*aAlong.y*px/uSize*a.w;
        vLine=aAlong;vLift=aAt.w;vFar=distance(aAt.xyz,uFrom);vDepth=a.w;gl_Position=length(aToward)>0.?a:vec4(2.,2.,2.,1.);
      }`,
    fragmentShader:`uniform sampler2D uDepth;uniform vec2 uRange,uSize;uniform float uAmount,uFront,uTime;varying vec3 vLine;varying float vLift,vFar,vDepth;
      ${SKY}
      void main(){
        float d=texture2D(uDepth,gl_FragCoord.xy/uSize).r,ground=uRange.x*uRange.y/(uRange.y-d*(uRange.y-uRange.x));
        float open=smoothstep(-6.,2.,ground-vDepth),shown=smoothstep(0.,40.,uFront-vFar)*smoothstep(4.,18.,vDepth);
        float ends=smoothstep(0.,.18,vLine.x)*smoothstep(1.,.8,vLine.x),soft=1.-abs(vLine.y)*abs(vLine.y);
        float pulse=fract(vLine.x*2.-uTime*.55+vLine.z*.618);pulse=pow(pulse,5.);
        gl_FragColor=vec4(lift(vLift)*(.3+1.5*pulse)*ends*soft*open*shown*uAmount*(1.-smoothstep(500.,900.,vFar)),1.);
      }`}));
  world.frustumCulled=wind.frustumCulled=false;wind.renderOrder=1;
  const scene=new T.Scene();scene.add(world,wind);
  let t=Infinity,traced=lines;const view=new T.Matrix4();
  /** A few lines a frame, nearest the flyer first, so the ring always runs out over lines that are there. */
  function trace(){
    for(let n=0;n<VISION.lines_a_frame&&traced<lines;n++,traced++){
      const r=VISION.reach_m*Math.sqrt((traced+.5)/lines),a=traced*2.39996+random()*.5,f=uniforms.uFrom.value;
      const x=f.x+Math.cos(a)*r,y=-f.z+Math.sin(a)*r,low=floor(x,y)+8,z=Math.max(low,f.y+(random()*2-1.25)*90);
      const line=traceWind([x,y,z],air,floor);
      for(let p=0;p<points;p++){
        const here=line[Math.min(p,line.length-1)],a0=line[Math.min(p,line.length-2)],b0=line[Math.min(p+1,line.length-1)];
        for(const s of [0,1]){const v=(traced*points+p)*2+s;at.set([here[0],here[2],-here[1],here[3]],v*4);
          toward.set(line.length>1?[b0[0]-a0[0],b0[2]-a0[2],a0[1]-b0[1]]:[0,0,0],v*3);}
      }
    }
    position.needsUpdate=next.needsUpdate=true;
  }
  return {
    scene,get active(){return t<VISION.seconds;},
    /** Look: the ring starts at `from` (scene coordinates). While one is out, asking again does nothing. */
    look(from){if(t<VISION.seconds)return false;t=0;traced=0;toward.fill(0);uniforms.uFrom.value.copy(from);return true;},
    /** Put away, softly. */
    end(){if(t<VISION.seconds)t=Math.max(t,VISION.seconds-Math.min(t,VISION.fade_s));},
    update(dt){if(t>=VISION.seconds)return;t+=dt;if(traced<lines)trace();uniforms.uAmount.value=visionAmount(t);uniforms.uFront.value=t*(VISION.front_mps+t*VISION.front_mps2);uniforms.uTime.value=t;},
    render(depth){
      if(t>=VISION.seconds)return;
      renderer.getDrawingBufferSize(uniforms.uSize.value);uniforms.uDepth.value=depth;uniforms.uRange.value.set(camera.near,camera.far);
      uniforms.uEye.value.copy(camera.position);uniforms.uBack.value.copy(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)).invert();
      const auto=renderer.autoClear;renderer.autoClear=false;renderer.setRenderTarget(null);renderer.render(scene,camera);renderer.autoClear=auto;
    },
    warm(){renderer.compile(scene,camera);},
  };
}
