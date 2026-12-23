/** Air you can see: haze, canopy mist, the valley's fog and the light shafts through all three. A half-resolution march
 * along each view ray through the opaque world's depth, lit by the sun's (or moon's) shadow map near the player and
 * by the mountains' own shade beyond it (fog-flow.js `sunHeight`), so a backlit canopy throws shafts into the fog.
 *
 * The fog is not a slab at one height: it is the cold layer fog-flow.js runs down the real ground, so it pools, seeps
 * between trunks and falls over cliffs. The march walks to that layer in long strides and samples inside it, and each
 * frame's few, shifted samples are gathered over time (`resolve`), which is what keeps it smooth from high above.
 * Bodies stir it through fog-wake.js.
 *
 * Composited before tone mapping in clouds.js (AIR_UPSAMPLE_GLSL): colour * transmittance + light scattered to the eye.
 * Off (amount 0) for the presets that predate it, which therefore render exactly as before.
 */
import * as T from '../vendor/three.module.min.js';
import {style} from './style.js';
import {FOREST_FIELD_GLSL,forestUniforms} from './forest-field.js';
import {WATER_LIGHT_GLSL,WATER_THROWS} from './water-waves.js';

export const ATMOS_STEPS=28,FOG_STEPS=52,WATER_STEPS=18,ATMOS_MAX_GLOWS=16;
/** The half-size air read at full size: its four nearest pixels, each trusted by how close its distance is to this
 * pixel's, so a branch keeps its edge against the fog behind it. */
export const AIR_UPSAMPLE_GLSL=`
  uniform sampler2D uAir,uAirDepth;
  vec4 airAt(vec2 uv,float metres){
    vec2 size=vec2(textureSize(uAir,0)),at=uv*size-.5,cell=floor(at),f=at-cell;vec4 sum=vec4(0.);float weight=0.;
    for(int j=0;j<2;j++)for(int i=0;i<2;i++){
      ivec2 p=clamp(ivec2(cell)+ivec2(i,j),ivec2(0),ivec2(size)-1);float d=texelFetch(uAirDepth,p,0).g;
      float w=((i==0?1.-f.x:f.x)*(j==0?1.-f.y:f.y)+.02)/(.02+abs(d-metres)/max(metres,.5));
      sum+=texelFetch(uAir,p,0)*w;weight+=w;}
    return sum/weight;}`;
const VERTEX='out vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';

export function createAtmosphereVolume(renderer,{depth,noise,camera}){
  const mrt=()=>{const t=new T.WebGLRenderTarget(1,1,{count:2,depthBuffer:false,type:T.HalfFloatType,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
    t.textures[1].minFilter=t.textures[1].magFilter=T.NearestFilter;return t;};
  const march=mrt(),history=[mrt(),mrt()];
  const none=new T.DataTexture(new Uint8Array(4),1,1);none.needsUpdate=true;
  const u={
    uDepth:{value:depth},uNoise:{value:noise},uShadow:{value:null},uShadowMatrix:{value:new T.Matrix4()},uShadowOn:{value:0},
    uProjectionInverse:{value:new T.Matrix4()},uCameraWorld:{value:new T.Matrix4()},uTime:style.time,uSun:style.sun,
    uSunColour:{value:new T.Vector3(1,1,1)},uAmbient:{value:new T.Vector3(.3,.35,.4)},
    // Haze: density per metre at the reference altitude, the reference altitude, scale height, forward scattering g.
    uHaze:{value:new T.Vector4(0,1200,700,.7)},
    // Fog: extinction per metre inside the layer, how much of its thickness its top heaves, thickness (m) where it shows
    // fully, and the most the layer's top can stand over the sea level the grid knows (m).
    uFog:{value:new T.Vector4(0,.7,12,900)},
    uFlow:{value:none},uSunHeight:{value:none},uFlowSpan:{value:0},uFogColour:{value:new T.Vector3(1,1,1)},uFogWind:{value:new T.Vector2()},
    uWake:{value:none},uWakeArea:{value:new T.Vector4(0,0,1,0)},uWakeBase:{value:0},
    uGlows:{value:Array.from({length:ATMOS_MAX_GLOWS},()=>new T.Vector4())},uGlowCount:{value:0},uGlowBound:{value:new T.Vector4(0,0,0,0)},uGlowColour:{value:new T.Vector3(1,.6,.3)},
    // Mist under the canopy, density per metre where the crowns close (forest-field.js): the air the shafts light.
    uMist:{value:0},...forestUniforms(),
    // Inside the water (underwater.js): see style.js.
    uCaustic:style.waterCaustic,uWaterRay:style.waterRay,uSurface:style.waterSurface,uWaterSun:style.waterSun,uWaterSky:style.waterSky,uWaterTake:style.waterTake,uWaterDim:style.waterDim,
    uMaxDistance:{value:4000},uEye:{value:new T.Vector3()},uFrame:{value:0},uPixel:{value:.002},
    // Beyond the shadow map: how much of the key light the eye sees over the skyline (main.js sunSeen).
    uSunSeen:{value:1},
  };
  const HEAD=`precision highp sampler3D;precision highp sampler2DShadow;
      in vec2 vUv;layout(location=0) out vec4 fragColor;layout(location=1) out vec4 fragDistance;
      uniform sampler2D uDepth,uFlow,uSunHeight,uWake;uniform sampler3D uNoise;uniform sampler2DShadow uShadow;uniform mat4 uShadowMatrix,uProjectionInverse,uCameraWorld;
      uniform float uShadowOn,uTime,uMaxDistance,uMist,uSunSeen,uFlowSpan,uFrame,uPixel,uWakeBase;uniform vec3 uEye;uniform int uGlowCount;uniform vec2 uFogWind;
      uniform vec3 uSun,uSunColour,uAmbient,uFogColour,uGlowColour;uniform vec4 uHaze,uFog,uWakeArea,uGlowBound,uGlows[${ATMOS_MAX_GLOWS}];
      ${FOREST_FIELD_GLSL}
      float farSun(vec3 p){
        #ifdef FOG
        // The mountains' shade over this place, soft over the sun's disc and the air between.
        vec2 uv=p.xz/uFlowSpan+.5;if(all(greaterThan(uv,vec2(0.)))&&all(lessThan(uv,vec2(1.))))return smoothstep(-14.,22.,p.y-texture(uSunHeight,uv).r);
        #endif
        return uSunSeen;}
      float openSun=1.;  // the sun past the mountains alone, from the last sunLight
      float sunLight(vec3 p){
        #ifdef FOG
        openSun=farSun(p);
        if(uShadowOn<.5)return openSun;
        #else
        if(uShadowOn<.5)return farSun(p);
        #endif
        vec4 s=uShadowMatrix*vec4(p,1.);s.xyz/=s.w;
        // Past the shadow map's reach, air is lit only as much as the sun clears the skyline.
        if(any(lessThan(s.xyz,vec3(0.)))||any(greaterThan(s.xyz,vec3(1.))))
          #ifdef FOG
          return openSun;
          #else
          return farSun(p);
          #endif
        #ifdef FOG
        return min(openSun,texture(uShadow,s.xyz));
        #else
        return texture(uShadow,s.xyz);
        #endif
      }
      float hazeAt(vec3 p){
        float haze=uHaze.x*exp(-max(-400.,p.y-uHaze.y)/uHaze.z);
        if(uMist>0.){
          vec4 f=forestAt(p);float floorY=f.a*1500.,topY=f.g*1500.;
          float stand=f.r*smoothstep(floorY-1.,floorY+3.,p.y)*(1.-smoothstep(mix(floorY,topY,.35),topY,p.y));
          if(stand>0.)haze+=uMist*stand*(.45+texture(uNoise,vec3(p.xz*.02,p.y*.03+uTime*.006)).r);
        }
        return haze;}
      // Interleaved gradient noise, a new pattern each frame: the resolve gathers them.
      float dither(){return fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*uFrame,vec2(.06711056,.00583715))));}`;
  const RAY=`
        float depth=texture(uDepth,vUv).r;
        vec4 view=uProjectionInverse*vec4(vUv*2.-1.,depth*2.-1.,1.);view/=view.w;
        // The quad is drawn by its own camera: the eye comes in as a uniform, never cameraPosition.
        vec3 world=(uCameraWorld*view).xyz,origin=uEye,ray=world-origin;
        float far=length(ray);ray/=far;float solid=far,viewZ=-view.z;
        if(depth>=.9999998){far=uMaxDistance;viewZ=6e4;}far=min(far,uMaxDistance);
        float mu=dot(ray,uSun),g=uHaze.w,hg=(1.-g*g)/(12.566*pow(1.+g*g-2.*g*mu,1.5)),soft=(1.-.09)/(12.566*pow(1.09-.6*mu,1.5));
        // Two lobes: the bright forward one makes the shafts toward the light, the soft one keeps them seen from the side.
        // With the sun set behind a ridge the bright lobe has nothing to look at: the far ranges are in no shadow
        // map, so without this the near air would glow in the shape of a sun the mountain hides.
        float phase=.65*hg*uSunSeen+.35*soft;
        vec3 light=vec3(0.);float trans=1.,jitter=dither();
        // The glows only matter within ~80 m of the rope lights: rays that pass farther skip them entirely.
        vec3 toGlow=uGlowBound.xyz-origin;float along=clamp(dot(toGlow,ray),0.,far);
        int glows=length(toGlow-ray*along)<uGlowBound.w+80.?uGlowCount:0;`;
  const GLOWS=`for(int k=0;k<${ATMOS_MAX_GLOWS};k++){if(k>=glows)break;vec3 d=uGlows[k].xyz-p;scatter+=uGlowColour*uGlows[k].w/(dot(d,d)+4.);}`;
  const haze=`${HEAD}
      void main(){${RAY}
        float last=0.;
        for(int i=0;i<${ATMOS_STEPS};i++){
          // Samples crowd near the eye, where shafts through the trees are narrow.
          float a=(float(i)+jitter)/${ATMOS_STEPS}.,t=far*a*a,dt=t-last;last=t;
          vec3 p=origin+ray*t;float sigma=hazeAt(p);
          if(sigma<1e-6)continue;
          vec3 scatter=uSunColour*sunLight(p)*phase+uAmbient*.0796;
          ${GLOWS}
          float ext=exp(-sigma*dt);light+=trans*scatter*(1.-ext);trans*=ext;
          if(trans<.01)break;
        }
        fragColor=vec4(light,trans);fragDistance=vec4(min(solid,uMaxDistance),viewZ,0.,1.);}`;
  const fog=`${HEAD}
      const float FLOW_S=22.;
      // The layer here: x its floor, y its thickness, zw its velocity.
      vec4 layerAt(vec2 xz){vec2 uv=xz/uFlowSpan+.5;return any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))?vec4(0.):texture(uFlow,uv);}
      // Two passes of the pattern, each carried by the flow and restarted while the other covers for it.
      float billow(vec3 p,vec2 v,float fine){
        float n=0.;
        for(int k=0;k<2;k++){
          float c=uTime/FLOW_S+float(k)*.5,age=fract(c),w=1.-abs(2.*age-1.);
          vec2 q=p.xz-v*(age-.5)*FLOW_S+vec2(37.,91.)*mod(floor(c),7.)+float(k)*211.;
          float broad=texture(uNoise,vec3(q.x*.0011,p.y*.0019,q.y*.0011)).r;
          vec2 bent=q+(broad-.5)*vec2(90.,-70.);
          vec4 mid=texture(uNoise,vec3(bent.x*.0042,p.y*.007-uTime*.0014,bent.y*.0042));
          n+=w*(.55*broad+.33*mid.r+.12*mid.g);
          if(fine>.01)n+=w*fine*(texture(uNoise,vec3(bent.x*.015,p.y*.022-uTime*.006,bent.y*.015)).r-.5)*.36;
        }
        return n;}
      float fogDensity(vec3 p,vec4 l,float t,float seen,out float under){
        under=0.;
        vec2 v=l.zw*.8+uFogWind;vec3 q=p;float torn=0.,close=0.,cut=0.;
        #ifdef WAKE
        vec2 wuv=(p.xz-uWakeArea.xy)/uWakeArea.z;
        if(uWakeArea.w>.5&&all(greaterThan(wuv,vec2(0.)))&&all(lessThan(wuv,vec2(1.)))){
          vec4 w=texture(uWake,wuv);float reach=1.-smoothstep(1.5,6.5,abs(p.y-uWakeBase-w.w-.6));
          q.xz-=w.xy*reach;torn=w.z*reach;cut=w.z*(1.-smoothstep(2.,9.,abs(l.x+l.y-uWakeBase-w.w)));close=min(1.,length(w.xy)*.4)*reach;}
        #endif
        // Higher than any billow here can stand (or a wing's banks): no need to look one up. Most of the march's time was going on this.
        if(p.y>l.x+l.y*(1.+uFog.y*1.1)+6.*step(.01,cut))return 0.;
        float n=billow(q,v,(1.-smoothstep(150.,900.,t))*smoothstep(.25,.5,seen));
        // The top heaves with the pattern: towers and troughs in proportion to how deep the fog lies.
        float top=l.x+l.y*(1.+uFog.y*(n-.48)*2.4);
        // Deep fog shows only its top: a wing skimming it leaves a trench there, with banks thrown up along both sides.
        top+=min(l.y*.8,11.)*(2.8*cut*(1.-cut)-1.15*cut*cut);under=top-p.y;
        if(under<=0.)return 0.;
        // Frayed near its top and along thin edges, closed deep inside.
        float deep=under/(4.+l.y*.42),d=smoothstep(.0,1.,deep+(n-.62)*1.6);
        // Close by, threads and gaps a few metres and less across drift through it, so it is something to walk in.
        float near=1.-smoothstep(12.,70.,t);
        if(near>0.){
          vec2 r=q.xz-v*uTime*.5;float thread=texture(uNoise,vec3(r.x*.11,q.y*.16-uTime*.02,r.y*.11)).g*.6+texture(uNoise,vec3(r.x*.31,q.y*.4,r.y*.31)).g*.4;
          d*=mix(1.,.25+1.9*smoothstep(.28,.75,thread),near*(.75+.25*close));
          // The coldest air lies on the ground: a knee-deep pool, thick and ragged, that feet and wings tear and swirl.
          // Along the edges of a fresh path, and over all of it as it closes, that pool is rolled up into curling banks (not next to the eye: the chase camera rides in his wake).
          float low=max(0.,q.y-l.x),roll=4.*torn*(1.-torn)*smoothstep(3.5,8.,t);
          d+=near*near*(4.2+3.*close+14.*roll)*exp(-low*low/(2.6+4.*roll))*smoothstep(.34-.02*roll,.72-.16*roll,thread+.12*close);}
        return uFog.x*d*smoothstep(1.,uFog.z,l.y)*(1.-torn)*(1.+3.*cut*(1.-cut));}
      void main(){${RAY}
        float t=0.,weight=0.,meet=0.,shade=.7;vec3 hazeLight=uAmbient*.0796;
        for(int i=0;i<${FOG_STEPS};i++){
          vec3 at=origin+ray*t;vec4 l=layerAt(at.xz);
          float above=at.y-(l.x+l.y*(1.+uFog.y*1.1));
          // Inside, strides grow with distance but never outrun the layer; over it, as far as the clear air allows.
          // Behind fog already gathered the eye can tell less apart: longer strides, and the last billow's shading.
          float inside=min((1.+t*.14)*(2.2-1.2*trans),max(5.,(6.+l.y*.3)/max(.12,-ray.y))),stride=above>0.?max(inside,min(above*.75,uMist>0.&&t<120.?6.+t*.2:900.)):inside;
          if(ray.y>=0.&&above>0.&&at.y>uFog.w){stride=far-t;}
          stride=min(stride,far-t);
          float s=t+stride*jitter;vec3 p=origin+ray*s;
          vec4 here=layerAt(p.xz);float under=0.,sigmaFog=here.y>1.?fogDensity(p,here,s,trans,under):0.,sigmaHaze=hazeAt(p),sigma=sigmaFog+sigmaHaze;
          if(sigma>1e-6){
            float sun=sunLight(p);vec3 scatter=(uSunColour*sun*phase+hazeLight)*sigmaHaze;
            if(sigmaFog>0.){
              // Light reaches down through the fog from the sun's side; a second look toward the sun gives each billow
              // a bright flank and a blue one.
              if(trans>.22){vec3 toward=p+uSun*(9.+min(22.,s*.02));vec4 tl=layerAt(toward.xz);
              vec3 fr=vec3(.0042,.007,.0042);float tn=texture(uNoise,toward*fr).r,pn=texture(uNoise,p*fr).r;
              float over=max(0.,tl.x+tl.y*(1.+uFog.y*(tn-.48)*1.2)-toward.y);shade=exp(-over*uFog.x*(.55+.35/max(.2,uSun.y)))*clamp(1.+(pn-tn)*3.2,.35,1.6);}
              // Water droplets throw light forward: a bright rim toward the sun, and a white body from many scatterings.
              float rim=.34*hg*uSunSeen+.16,body=.17;
              // Fog in a mountain's shade still has the sunlit walls across the valley to light it.
              float sky=.5+.5*exp(-under*uFog.x*.55);
              vec3 white=mix(uSunColour,vec3(dot(uSunColour,vec3(.3,.5,.2))),.3),lit=white*sun*(rim*shade+body*mix(.35,1.,shade))+(uAmbient*uFogColour*.42+white*(1.-openSun)*.1)*sky;
              scatter+=lit*sigmaFog;}
            scatter/=sigma;
            ${GLOWS}
            float ext=exp(-sigma*stride),add=trans*(1.-ext);light+=add*scatter;trans*=ext;weight+=add;meet+=add*s;
          }
          t+=stride;if(t>=far-.01||trans<.025)break;
        }
        // Clear air past the last sample: the haze's own depth, worked out rather than marched.
        if(t<far-.01&&trans>.012){vec3 a=origin+ray*t,b=origin+ray*far;float sigma=.5*(uHaze.x*exp(-max(-400.,a.y-uHaze.y)/uHaze.z)+uHaze.x*exp(-max(-400.,b.y-uHaze.y)/uHaze.z)),ext=exp(-sigma*(far-t));
          light+=trans*(1.-ext)*(uSunColour*uSunSeen*phase+hazeLight);trans*=ext;}
        fragColor=vec4(light,trans);fragDistance=vec4(weight>.02?meet/weight:min(solid,uMaxDistance),viewZ,0.,1.);}`;
  // Under water every colour is taken at its own pace, so `clouds.js` works out what is left of the world exactly and this
  // gathers only the light the water itself throws to the eye: the sun through the waves' own caustics, which stand in
  // the water as shafts, and the sky's glow, brightest looking up.
  const water=`${HEAD}
      ${WATER_LIGHT_GLSL}
      uniform vec3 uWaterSun,uWaterSky,uWaterTake,uWaterDim;
      void main(){${RAY}
        if(ray.y>0.)far=min(far,(uSurface-origin.y)/ray.y);
        // Samples are spread as the light that reaches the eye is.
        float k=uWaterTake.g,span=1.-exp(-k*far),mw=dot(ray,-uWaterRay),fw=(1.-.55)/(12.566*pow(1.55-1.4832*mw,1.5))+.022;
        fw/=1.+fw*1.1;  // looking into the sun: bright, never a white hole
        float path=1./max(.25,-uWaterRay.y);
        for(int i=0;i<${WATER_STEPS};i++){
          float t=-log(1.-(float(i)+jitter)/${WATER_STEPS}.*span)/k;vec3 p=origin+ray*t;float down=max(0.,uSurface-p.y);
          float net=causticAt(p,1.4+min(2.5,t*.07+down*.05));
          // What stands over the water shades it: looked up where this light came through the surface.
          float open=sunLight(vec3(p.x-uWaterRay.x*down*path,uSurface+.3,p.z-uWaterRay.z*down*path));
          vec3 sunlit=uWaterSun*exp(-uWaterDim*down*path)*open*fw*(.25+.75*net*net),sky=uWaterSky*exp(-uWaterDim*down*1.15)*.0796;
          light+=(sunlit+sky)*exp(-(uWaterTake-k)*t);}
        // Each sample stands for an equal share of what green light reaches the eye.
        light*=span/(k*${WATER_STEPS}.)*${WATER_THROWS};
        fragColor=vec4(light,1.);fragDistance=vec4(min(far,9.),viewZ,0.,1.);}`;
  const make=(fragmentShader,defines={})=>new T.ShaderMaterial({glslVersion:T.GLSL3,depthTest:false,depthWrite:false,uniforms:u,vertexShader:VERTEX,fragmentShader,defines});
  const materials={haze:make(haze),fog:make(fog,{FOG:1,WAKE:1}),water:make(water)};
  // Gather frames: each pixel's fog is looked up where it stood last frame, kept within what its neighbours show now.
  const r={uNow:{value:null},uNowDistance:{value:null},uWas:{value:null},uWasDistance:{value:null},uKeep:{value:0},uPrevious:{value:new T.Matrix4()},uEye:u.uEye,uProjectionInverse:u.uProjectionInverse,uCameraWorld:u.uCameraWorld};
  const resolve=new T.ShaderMaterial({glslVersion:T.GLSL3,depthTest:false,depthWrite:false,uniforms:r,vertexShader:VERTEX,
    fragmentShader:`in vec2 vUv;layout(location=0) out vec4 fragColor;layout(location=1) out vec4 fragDistance;
      uniform sampler2D uNow,uNowDistance,uWas,uWasDistance;uniform float uKeep;uniform mat4 uPrevious,uProjectionInverse,uCameraWorld;uniform vec3 uEye;
      void main(){
        ivec2 p=ivec2(gl_FragCoord.xy),size=textureSize(uNow,0);vec4 now=texelFetch(uNow,p,0),d=texelFetch(uNowDistance,p,0);
        vec4 sum=vec4(0.),square=vec4(0.);float weight=0.;
        for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ivec2 q=clamp(p+ivec2(i,j),ivec2(0),size-1);vec4 c=texelFetch(uNow,q,0);
          float w=((i==0?2.:1.)*(j==0?2.:1.))/(.03+abs(texelFetch(uNowDistance,q,0).g-d.g)/max(d.g,1.));sum+=c*w;square+=c*c*w;weight+=w;}
        vec4 mean=sum/weight,spread=sqrt(max(vec4(0.),square/weight-mean*mean));
        vec4 v=uProjectionInverse*vec4(vUv*2.-1.,1.,1.);vec3 ray=normalize((uCameraWorld*vec4(v.xyz/v.w,0.)).xyz);
        vec4 c=uPrevious*vec4(uEye+ray*d.r,1.);vec2 uv=c.xy/c.w*.5+.5;
        float keep=c.w>0.&&all(greaterThan(uv,vec2(0.)))&&all(lessThan(uv,vec2(1.)))?uKeep:0.;
        // Something else stood here last frame (a swimmer moved on): what was gathered behind it says nothing about this.
        float then=texture(uWasDistance,uv).g;keep*=1.-.85*smoothstep(.08,.3,abs(then-d.g)/max(1.,min(then,d.g)));
        vec4 was=clamp(texture(uWas,uv),mean-spread*1.6-.004,mean+spread*1.6+.004);
        fragColor=mix(mean,was,keep);fragDistance=d;}`});
  const scene=new T.Scene(),quadCamera=new T.OrthographicCamera(-1,1,1,-1,0,1),quad=new T.Mesh(new T.PlaneGeometry(2,2),materials.haze);scene.add(quad);
  const amount={value:0},previous=new T.Matrix4(),lastEye=new T.Vector3();let current=0,kept=false,kind='haze',frame=0;
  const draw=(material,to)=>{quad.material=material;renderer.setRenderTarget(to);renderer.render(scene,quadCamera);};
  function render(sun,width,height,submerged=false){
    if(amount.value<=0&&!submerged){kept=false;return;}
    const w=Math.ceil(width*.5),h=Math.ceil(height*.5);
    if(march.width!==w||march.height!==h){march.setSize(w,h);for(const t of history)t.setSize(w,h);kept=false;}
    u.uProjectionInverse.value.copy(camera.projectionMatrixInverse);u.uEye.value.setFromMatrixPosition(camera.matrixWorld);u.uCameraWorld.value.copy(camera.matrixWorld);
    const map=sun?.shadow?.map?.depthTexture;
    u.uShadowOn.value=map?1:0;if(map){u.uShadow.value=map;u.uShadowMatrix.value.copy(sun.shadow.matrix);}
    const want=submerged?'water':u.uFog.value.x>0&&u.uFlowSpan.value>0?'fog':'haze';if(want!==kind||u.uEye.value.distanceTo(lastEye)>30)kept=false;kind=want;
    u.uFrame.value=frame=(frame+1)%64;
    u.uMaxDistance.value=kind==='fog'?9000:kind==='water'?70:4000;
    draw(materials[kind],march);
    r.uNow.value=march.textures[0];r.uNowDistance.value=march.textures[1];r.uWas.value=history[current].textures[0];r.uWasDistance.value=history[current].textures[1];r.uKeep.value=kept?.9:0;r.uPrevious.value.copy(previous);
    current^=1;draw(resolve,history[current]);kept=true;
    previous.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);lastEye.copy(u.uEye.value);
  }
  /** Build every shader now, behind the loading screen, rather than at the first fog or the first dive. */
  function prepare(){const before=renderer.getRenderTarget();for(const m of [...Object.values(materials),resolve])draw(m,march);renderer.setRenderTarget(before);kept=false;}
  return {uniforms:u,amount,render,prepare,get texture(){return history[current].textures[0];},get distance(){return history[current].textures[1];},reset(){kept=false;},
    dispose(){for(const t of [march,...history])t.dispose();quad.geometry.dispose();for(const m of [...Object.values(materials),resolve])m.dispose();none.dispose();}};
}
