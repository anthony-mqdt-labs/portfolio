/** Air you can see: haze, a rolling ground-fog bank and the light shafts through both. A half-resolution march
 * along each view ray through the opaque world's depth, lit by the sun's (or moon's) shadow map, so a backlit
 * canopy throws crepuscular rays into the fog. The player's fog field (fog-sim.js) parts the bank around them.
 * Composited before tone mapping in clouds.js: colour * transmittance + light scattered toward the eye.
 * Off (amount 0) for the presets that predate it, which therefore render exactly as before.
 */
import * as T from '../vendor/three.module.min.js';
import {style} from './style.js';
import {FOREST_FIELD_GLSL,forestUniforms} from './forest-field.js';

export const ATMOS_STEPS=28,ATMOS_MAX_GLOWS=16;
export function createAtmosphereVolume(renderer,{depth,noise,camera}){
  const target=new T.WebGLRenderTarget(1,1,{depthBuffer:false,type:T.HalfFloatType});
  target.texture.minFilter=target.texture.magFilter=T.LinearFilter;
  const u={
    uDepth:{value:depth},uNoise:{value:noise},uShadow:{value:null},uShadowMatrix:{value:new T.Matrix4()},uShadowOn:{value:0},
    uProjectionInverse:{value:new T.Matrix4()},uCameraWorld:{value:new T.Matrix4()},uTime:style.time,uSun:style.sun,
    uSunColour:{value:new T.Vector3(1,1,1)},uAmbient:{value:new T.Vector3(.3,.35,.4)},
    // Haze: density per metre at the reference altitude, the reference altitude, scale height, forward scattering g.
    uHaze:{value:new T.Vector4(0,1200,700,.7)},
    // Fog bank: density per metre, the bank's mean top (scene y), how far the top heaves (m), thickness of its edge.
    uFog:{value:new T.Vector4(0,1220,18,22)},
    // How far the bank has arrived (0 none, 1 everywhere) and its source (scene x, z); how far the air has drifted (m).
    uArrival:{value:new T.Vector4(1,0,0,0)},uDrift:{value:new T.Vector2(0,0)},uFogColour:{value:new T.Vector3(1,1,1)},
    uSim:{value:null},uSimGrid:{value:new T.Vector4(0,0,1,0)},uSimY:{value:0},
    uGlows:{value:Array.from({length:ATMOS_MAX_GLOWS},()=>new T.Vector4())},uGlowCount:{value:0},uGlowBound:{value:new T.Vector4(0,0,0,0)},uGlowColour:{value:new T.Vector3(1,.6,.3)},
    // Mist under the canopy, density per metre where the crowns close (forest-field.js): the air the shafts light.
    uMist:{value:0},...forestUniforms(),
    uMaxDistance:{value:4000},uEye:{value:new T.Vector3()},
    // Beyond the shadow map: how much of the key light the eye sees over the skyline (main.js sunSeen).
    uSunSeen:{value:1},
  };
  const material=new T.ShaderMaterial({glslVersion:T.GLSL3,depthTest:false,depthWrite:false,uniforms:u,
    vertexShader:'out vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`precision highp sampler3D;precision highp sampler2DShadow;
      in vec2 vUv;out vec4 fragColor;
      uniform sampler2D uDepth,uSim;uniform sampler3D uNoise;uniform sampler2DShadow uShadow;uniform mat4 uShadowMatrix,uProjectionInverse,uCameraWorld;
      uniform float uShadowOn,uTime,uSimY,uMaxDistance,uMist,uSunSeen;uniform vec3 uEye;uniform int uGlowCount;
      uniform vec3 uSun,uSunColour,uAmbient,uFogColour,uGlowColour;uniform vec4 uHaze,uFog,uArrival,uSimGrid,uGlowBound,uGlows[${ATMOS_MAX_GLOWS}];uniform vec2 uDrift;
      ${FOREST_FIELD_GLSL}
      float sunLight(vec3 p){
        if(uShadowOn<.5)return uSunSeen;
        vec4 s=uShadowMatrix*vec4(p,1.);s.xyz/=s.w;
        // Past the shadow map's reach, air is lit only as much as the sun clears the skyline.
        if(any(lessThan(s.xyz,vec3(0.)))||any(greaterThan(s.xyz,vec3(1.))))return uSunSeen;
        return texture(uShadow,s.xyz);
      }
      vec4 sim(vec3 p){
        vec2 uv=(p.xz-uSimGrid.xy)/uSimGrid.z;
        if(uSimGrid.w<.5||any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return vec4(1.,0.,0.,0.);
        // The field is the player's layer of air: the body only reaches a few metres up.
        vec4 f=texture(uSim,uv);float reach=1.-smoothstep(5.,16.,abs(p.y-uSimY));
        return vec4(mix(1.,f.r,reach),f.gb*reach,f.a*reach);
      }
      float density(vec3 p,out float fog){
        float haze=uHaze.x*exp(-max(-400.,p.y-uHaze.y)/uHaze.z);
        fog=0.;
        if(uMist>0.){
          vec4 f=forestAt(p);float floorY=f.a*1500.,topY=f.g*1500.;
          float stand=f.r*smoothstep(floorY-1.,floorY+3.,p.y)*(1.-smoothstep(mix(floorY,topY,.35),topY,p.y));
          if(stand>0.)haze+=uMist*stand*(.45+texture(uNoise,vec3(p.xz*.02,p.y*.03+uTime*.006)).r);
        }
        if(uFog.x>0.){
          vec4 s=sim(p);
          // The flow the player stirred bends the billows around them.
          vec2 q=p.xz-uDrift-s.yz*2.5;
          float heave=texture(uNoise,vec3(q*.0021,uTime*.004)).r*2.-1.;
          float top=uFog.y+uFog.z*heave;
          float layer=1.-smoothstep(top-uFog.w,top,p.y);
          if(layer>0.){
            float billow=texture(uNoise,vec3(q.x*.011,p.y*.028-uTime*.01,q.y*.011)).r;
            billow=.6*billow+.4*texture(uNoise,vec3(q.x*.043,p.y*.06,q.y*.043)+s.w*.15).g;
            // Fingers and holes, not a slab: deep inside the layer it closes up, near the top it frays.
            float body=smoothstep(.25,.75,billow+layer*.45-.15);
            // Banks and gaps of a kilometre and more, frayed at a few hundred metres: the valley is never one slab of fog.
            float cover=texture(uNoise,vec3(q*.00022,.37)).b*.7+texture(uNoise,vec3(q*.0009,.61)).g*.3;body*=smoothstep(.26,.5,cover);
            // The bank arrives from its source: distance from it against how far it has come.
            float front=1.-smoothstep(uArrival.x*5200.-400.,uArrival.x*5200.,length(p.xz-uArrival.yz));
            // Radiation fog pools: densest in its bottom metres over the lake and the shore, where a walker wades it.
            float pool=1.+2.2*(1.-smoothstep(uHaze.y,uHaze.y+9.,p.y));
            fog=uFog.x*layer*body*front*s.x*pool;
          }
        }
        return haze+fog;
      }
      void main(){
        float depth=texture(uDepth,vUv).r;
        vec4 view=uProjectionInverse*vec4(vUv*2.-1.,depth*2.-1.,1.);view/=view.w;
        // The quad is drawn by its own camera: the eye comes in as a uniform, never cameraPosition.
        vec3 world=(uCameraWorld*view).xyz,origin=uEye,ray=world-origin;
        float far=length(ray);ray/=far;
        if(depth>=.9999998)far=uMaxDistance;far=min(far,uMaxDistance);
        // Interleaved gradient noise spreads the sample positions so 28 steps read as smooth.
        float jitter=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        float mu=dot(ray,uSun),g=uHaze.w,hg=(1.-g*g)/(12.566*pow(1.+g*g-2.*g*mu,1.5)),soft=(1.-.09)/(12.566*pow(1.09-.6*mu,1.5));
        // Two lobes: the bright forward one makes the shafts toward the light, the soft one keeps them seen from the side.
        // With the sun set behind a ridge the bright lobe has nothing to look at: the far ranges are in no shadow
        // map, so without this the near air would glow in the shape of a sun the mountain hides.
        float phase=.65*hg*uSunSeen+.35*soft;
        vec3 light=vec3(0.);float trans=1.,last=0.;
        // The glows only matter within ~80 m of the rope lights: rays that pass farther skip them entirely.
        vec3 toGlow=uGlowBound.xyz-origin;float along=clamp(dot(toGlow,ray),0.,far);
        int glows=length(toGlow-ray*along)<uGlowBound.w+80.?uGlowCount:0;
        for(int i=0;i<${ATMOS_STEPS};i++){
          // Samples crowd near the eye, where shafts through the trees are narrow.
          float a=(float(i)+jitter)/${ATMOS_STEPS}.,t=far*a*a,dt=t-last;last=t;
          vec3 p=origin+ray*t;float fog;
          float sigma=density(p,fog);
          if(sigma<1e-6)continue;
          float sun=sunLight(p);
          // Fog scatters every way and lights itself (more ambient); haze is the forward-scattering shaft maker.
          float wet=fog/sigma;
          // Fog is lit from above through itself: the deeper below the bank's top, the less sun reaches in.
          float under=exp(-max(0.,uFog.y+uFog.z-p.y)*uFog.x*.6);
          vec3 scatter=uSunColour*sun*mix(phase,phase*under+.06*under,wet)+uAmbient*(.0796+wet*.85)*mix(vec3(1.),uFogColour,wet);
          for(int k=0;k<${ATMOS_MAX_GLOWS};k++){
            if(k>=glows)break;
            vec3 d=uGlows[k].xyz-p;scatter+=uGlowColour*uGlows[k].w/(dot(d,d)+4.);
          }
          float ext=exp(-sigma*dt);
          light+=trans*scatter*(1.-ext);trans*=ext;
          if(trans<.01)break;
        }
        fragColor=vec4(light,trans);
      }`});
  const scene=new T.Scene(),quadCamera=new T.OrthographicCamera(-1,1,1,-1,0,1),quad=new T.Mesh(new T.PlaneGeometry(2,2),material);scene.add(quad);
  const amount={value:0};
  function render(sun,width,height){
    if(amount.value<=0)return;
    const w=Math.ceil(width*.5),h=Math.ceil(height*.5);
    if(target.width!==w||target.height!==h)target.setSize(w,h);
    u.uProjectionInverse.value.copy(camera.projectionMatrixInverse);u.uEye.value.setFromMatrixPosition(camera.matrixWorld);u.uCameraWorld.value.copy(camera.matrixWorld);
    const map=sun?.shadow?.map?.depthTexture;
    u.uShadowOn.value=map?1:0;if(map){u.uShadow.value=map;u.uShadowMatrix.value.copy(sun.shadow.matrix);}
    renderer.setRenderTarget(target);renderer.render(scene,quadCamera);
  }
  return {target,uniforms:u,amount,render,dispose(){target.dispose();quad.geometry.dispose();material.dispose();}};
}
