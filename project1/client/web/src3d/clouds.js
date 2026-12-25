/** Raymarched cumulus volumes. The core owns each cloud cell and its altitude.
 * Render at half scale and stop every ray at the opaque world's depth. The
 * same shader works inside a cloud; no opaque sphere or camera-facing sprite.
 */
import * as T from '../vendor/three.module.min.js';
import {style} from './style.js';
import {createCloudShadows} from './cloud-shadows.js';
import {createCloudLighting,CLOUD_LIGHT_GLSL} from './cloud-lighting.js';
import {cloudCellBounds,skyFor} from './cloud-shadow-field.js';
import {createSunRays} from './sun-rays.js';
import {WATER_LIGHT_GLSL} from './water-waves.js';
import {createAtmosphereVolume,AIR_UPSAMPLE_GLSL} from './atmosphere-volume.js';
import {buildCloudNoise,cloudForm,CLOUD_DENSITY_GLSL} from './cloud-field.js';
import {ATMOSPHERE_SKY_GLSL} from './atmosphere-sky.js';
import {REPROJECT_ORDER,REPROJECT_JUMP_M,REPROJECT_SKY_M,phaseShift,shiftProjection,createCloudResolve} from './cloud-reprojection.js';
// Denser view rays retain eroded cloud detail during close flight.
export const CLOUD_VIEW_STEPS=96;
// Clouds whose centre lies farther than this from the valley's centre (either axis) are the
// distant sky: drawn by the same shape and light recipe with fewer samples and no light cache;
// they compute the cached light per sample instead. A height-in-cell guess at that light left
// their bases pale beside the near clouds' shade; the exact light cost ~0.7 ms at most (M2 Air).
export const CLOUD_NEAR_M=6500,CLOUD_FAR_STEPS=40;
// Samples are never closer than this along a ray. A long span through a tower still gets the full
// count (about 25 m apart on a 2.5 km span); a short one, such as a ray through a thin dusk deck,
// gets fewer instead of being sampled every few metres.
export const CLOUD_MIN_STEP_M=10;
export const isDistantCell=cell=>Math.max(Math.abs(cell.centre_xy_m[0]),Math.abs(cell.centre_xy_m[1]))>CLOUD_NEAR_M;
/** `march`: 'reproject' marches a quarter of the cloud pixels a frame and carries the rest (cloud-reprojection.js);
 * 'full' marches every pixel every frame, as before. */
export function createCloudPass(renderer,scene,camera,atmosphereByTime,ground,{march='reproject',samples=4}={}){
  // Depth with stencil: the water marks each pixel it covers so overlapping water blends once (style.js waterMaterial).
  const opaqueDepth=new T.DepthTexture(1,1,T.UnsignedInt248Type);opaqueDepth.format=T.DepthStencilFormat;
  const opaque=new T.WebGLRenderTarget(1,1,{samples:Math.min(samples,renderer.capabilities.maxSamples),stencilBuffer:true,depthTexture:opaqueDepth});
  opaque.texture.colorSpace=T.LinearSRGBColorSpace;
  const cloudy=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
  // Reprojection: the quarter march (colour and distances) and two half-size pictures, last frame's and this one's.
  // Colour stays 8-bit like `cloudy`: it clips bright rims at 1 exactly as the full march's picture does. Distances need half floats.
  const mrt=()=>{const t=new T.WebGLRenderTarget(1,1,{count:2,type:T.HalfFloatType,depthBuffer:false});t.textures[0].type=T.UnsignedByteType;return t;};
  const low=mrt(),history=[mrt(),mrt()],resolve=createCloudResolve(),shifted=new T.PerspectiveCamera(),previous=new T.Matrix4(),rotation=new T.Matrix4(),lastEye=new T.Vector3();
  let current=0,historyValid=false,frame=0;
  const volumes=new T.Scene(),size=new T.Vector2();
  const forward={value:new T.Vector3()};
  // Which half-size pixel a cloud fragment marches (cloud-reprojection.js); identity for the full march.
  const stride={value:1},jitter={value:new T.Vector2()};
  const texture=new T.Data3DTexture(buildCloudNoise(),48,48,48);texture.format=T.RGBAFormat;
  texture.minFilter=texture.magFilter=T.LinearFilter;texture.wrapS=texture.wrapT=texture.wrapR=T.RepeatWrapping;texture.needsUpdate=true;
  const geometry=new T.BoxGeometry(1,1,1);
  // Each time of day has its own sky (skyFor). One is built the first time its light is
  // used and kept, so changing the light swaps cloud sets without rebuilding them.
  const built=new Map();let sky=null;
  function buildSky(atmosphere){
  // Only near clouds get a light cache; distant ones estimate sunlight from height.
  const near=atmosphere.cloud_cells.filter(cell=>!isDistantCell(cell));
  const lighting=createCloudLighting(renderer,{...atmosphere,cloud_cells:near},texture,style);
  const shadows=createCloudShadows(renderer,atmosphere,texture,ground);
  const boxes=[];
  for(const cell of atmosphere.cloud_cells){
    const index=near.indexOf(cell),far=index<0;
    const bounds=cloudCellBounds(cell,atmosphere),centre=new T.Vector3(...bounds.centre),extent=new T.Vector3(...bounds.extent);
    const form=cloudForm(cell.seed,bounds.extent);
    const material=new T.ShaderMaterial({glslVersion:T.GLSL3,side:T.BackSide,transparent:true,depthWrite:false,depthTest:false,
      uniforms:{uCloudLight:{value:lighting.target.texture},uCloudLightOrigin:{value:far?new T.Vector2():lighting.origins[index]},uCloudLightSize:{value:lighting.size},uDepth:{value:opaque.depthTexture},uNoise:{value:texture},uCentre:{value:centre},uExtent:{value:extent},uResolution:{value:size},uNear:{value:camera.near},uFar:{value:camera.far},uForward:forward,uSun:style.sun,uTime:style.time,uWind:style.cloudWind,uSeed:{value:cell.seed},uBillow:{value:form.billows},uForm:{value:new T.Vector4(...form.form)},uBillowRate:{value:form.rate},uSupport:{value:form.support},uRelief:{value:.045*form.form[3]/form.form[1]},uWarmth:style.warmth,uCloudTint:style.cloudTint,uSkySun:style.skySun,uTwilight:style.twilight,uStride:stride,uJitter:jitter},
      vertexShader:`out vec3 vWorld;void main(){vWorld=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`,
      defines:far?{CLOUD_FAR:1}:{},
      fragmentShader:`precision highp sampler3D;
        #ifdef CLOUD_FAR
        #define STEPS ${CLOUD_FAR_STEPS}
        #else
        #define STEPS ${CLOUD_VIEW_STEPS}
        #endif
        in vec3 vWorld;layout(location=0) out vec4 fragColor;
        // Second target (reprojection only): cover-weighted cloud distance and the terrain's, both in metres along the ray.
        layout(location=1) out vec4 fragDistance;
        uniform sampler2D uDepth;uniform sampler3D uNoise;uniform vec3 uCentre,uExtent,uForward,uSun;uniform vec2 uResolution,uWind;uniform float uNear,uFar,uTime,uSeed;
        uniform float uWarmth,uBillowRate,uRelief,uSupport,uStride;uniform vec3 uCloudTint;uniform vec2 uJitter;
        ${ATMOSPHERE_SKY_GLSL}
        ${CLOUD_DENSITY_GLSL}
        ${CLOUD_LIGHT_GLSL}
        void main(){
          vec3 ray=normalize(vWorld-cameraPosition);
          // The half-size pixel this fragment marches: itself, or in reprojection the one its 2x2 phase stands for.
          vec2 fc=(gl_FragCoord.xy-.5)*uStride+uJitter+.5;
          vec3 inv=1./ray;vec3 a=(uCentre-uExtent*.5-cameraPosition)*inv,b=(uCentre+uExtent*.5-cameraPosition)*inv;
          vec3 lo=min(a,b),hi=max(a,b);
          float entry=max(0.,max(max(lo.x,lo.y),lo.z)),exit=min(min(hi.x,hi.y),hi.z);
          float depth=texture(uDepth,fc/uResolution).r;
          float viewDepth=uNear*uFar/(uFar-depth*(uFar-uNear));
          float ground=viewDepth/max(.001,dot(ray,uForward));exit=min(exit,ground);
          if(exit<=entry)discard;
          vec2 span=cloudSpan(cameraPosition,ray,entry,exit,uSupport);entry=span.x;exit=span.y;
          if(exit<=entry)discard;
          int steps=int(clamp(ceil((exit-entry)/${CLOUD_MIN_STEP_M}.),1.,float(STEPS)));
          float stepM=(exit-entry)/float(steps);float trans=1.;vec3 light=vec3(0.);float along=0.;
#ifdef CLOUD_EMPTY_SKIP
          cloudDensityRate=uBillowRate*length(ray/uExtent)*stepM;
#endif
          float jitter=fract(sin(dot(fc,vec2(12.9898,78.233)))*43758.5453);
          float forward=pow(max(0.,dot(ray,uSun)),12.);
          // Low sun lights cloud cream and peach; the sky's blue fill keeps the shade cool, not lavender.
          vec3 sunTint=mix(vec3(1.,.98,.90),vec3(1.16,.83,.53),uWarmth);
          for(int i=0;i<STEPS;i++){
            if(i>=steps)break;
#ifdef CLOUD_EMPTY_SKIP
            cloudEmptySteps=0.;
#endif
            vec3 p=cameraPosition+ray*(entry+(float(i)+jitter)*stepM);float t=entry+(float(i)+jitter)*stepM,d=cloudDensity(p,true);
            // Cloud thins over its last 90 m before terrain, so a base meeting a ridge fades instead of cutting.
            d*=clamp((ground-t)/90.,0.,1.);
            if(d>.001){
#ifdef CLOUD_FAR
              // No light cache this far out: the same light, computed where it is needed.
              vec2 sunTransmission=cloudSunLight(p);
#else
              vec2 sunTransmission=cachedCloudLight(p);
#endif
              // Beer-Lambert extinction plus a softer second scattering lobe.
              float direct=sunTransmission.r+.20*sunTransmission.g;
              // The light is too coarse to see one billow shade its neighbour;
              // a single nearby sample toward the sun restores that relief.
              direct*=exp(-cloudDensity(p+uSun*uRelief,true)*uRelief*.02);
              // A second, farther sample lets one lobe shade the next: deep creases between plumes.
              float crease=cloudDensity(p+uSun*uRelief*3.5,false);direct*=exp(-crease*uRelief*3.5*.02);
              // Thin cloud at a sunlit surface scatters less back toward the eye than deep cloud
              // (the 'powder' look), so lobe edges darken; looking toward the sun they glow instead.
              direct*=mix(.68+.32*(1.-exp(-d*2.4)),1.,pow(max(0.,dot(ray,uSun)),2.));
              // Shade deepens toward the base over a fixed depth, however tall the tower.
              float height=clamp((p.y-uCentre.y+.5*uExtent.y)/max(620.,.6*uExtent.y),0.,1.);
              // Sky light reaches a sunless flank less than the open crown: slide it toward
              // the base tone, never below it, so shade and base do not darken each other twice.
              // Sky light follows the time of day: cool by day, rose-grey when the sun is low.
              vec3 ambient=mix(mix(vec3(.065,.12,.21),vec3(.12,.13,.16),uWarmth),mix(vec3(.28,.39,.54),vec3(.45,.47,.52),uWarmth),height*mix(.45,1.,sunTransmission.g));
              // Thin outer cloud catches more sky than a crease does, which gives shaded billows their form.
              ambient*=mix(1.22,.80,d);
              // Deep in a crease the sky is half hidden too: shade there goes darker and bluer.
              ambient*=mix(vec3(.70,.77,.92),vec3(1.),exp(-crease*1.6));
              vec3 col=ambient+sunTint*(direct*1.3+forward*.38*sunTransmission.g);
              float absorb=1.-exp(-d*stepM*.014);
              light+=col*absorb*trans;along+=t*absorb*trans;trans*=1.-absorb;if(trans<.012)break;
            }
#ifdef CLOUD_EMPTY_SKIP
            i+=int(cloudEmptySteps);
#endif
          }
          float alpha=1.-trans;if(alpha<.008)discard;
          // Haze uses the same clear-air colour as the background at this ray.
          float haze=1.-exp(-entry*.000065);
          vec3 colour=mix(light/max(.001,alpha)*uCloudTint,clearSky(ray,uSun,uWarmth,cameraPosition.y),haze);
          fragColor=vec4(colour,alpha);
          fragDistance=vec4(along/alpha,min(ground,${REPROJECT_SKY_M}.),0.,alpha);
        }`
    });
    const exterior=new T.ShaderMaterial({glslVersion:T.GLSL3,side:T.BackSide,transparent:true,depthWrite:false,depthTest:false,
      defines:{...material.defines,CLOUD_EMPTY_SKIP:1},uniforms:material.uniforms,vertexShader:material.vertexShader,fragmentShader:material.fragmentShader});
    const box=new T.Mesh(geometry,material);box.userData.cloudMarch={full:material,skip:exterior};box.position.copy(centre);box.scale.copy(extent);box.name=`cumulus_${cell.seed}`;boxes.push(box);
  }
  return {atmosphere,lighting,shadows,boxes};
  }
  /** Show the sky for a light preset (day, golden, dusk); see skyFor. */
  function setSky(name){
    const atmosphere=skyFor(atmosphereByTime,name);
    if(sky?.atmosphere===atmosphere)return;
    if(!built.has(atmosphere))built.set(atmosphere,buildSky(atmosphere));
    sky=built.get(atmosphere);
    volumes.clear();for(const box of sky.boxes)volumes.add(box);
    sky.shadows.activate();sky.lighting.update(true);sky.shadows.update(true);marchWarm=false;historyValid=false;
  }
  const fullscreen=new T.Scene(),quadCamera=new T.OrthographicCamera(-1,1,1,-1,0,1);
  // Under the water the clouds are seen only through Snell's window, at refracted angles: a small dome looking
  // straight up (150 deg) is marched instead of the full view, and the water's underside looks up into it
  // (style.cloudDome). With no depth of its own, nothing hides a cloud in it: overhead, nothing does.
  const DOME=256,dome=new T.WebGLRenderTarget(DOME,DOME,{depthBuffer:false}),domeCamera=new T.PerspectiveCamera(150,1,1,60000);
  domeCamera.up.set(0,0,-1);dome.texture.colorSpace=T.LinearSRGBColorSpace;style.cloudDome.value=dome.texture;
  const open=new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)}),domeSize=new T.Vector2(DOME,DOME),viewSize=new T.Vector2();
  function renderDome(){
    renderer.setRenderTarget(open);renderer.clear();  // depth 1 everywhere: open sky
    domeCamera.position.copy(camera.position);domeCamera.lookAt(camera.position.x,camera.position.y+1,camera.position.z);domeCamera.updateMatrixWorld();
    style.cloudDomeMatrix.value.multiplyMatrices(domeCamera.projectionMatrix,domeCamera.matrixWorldInverse);
    const view=forward.value.clone();forward.value.set(0,1,0);viewSize.copy(size);size.copy(domeSize);
    const depths=volumes.children.map(b=>{const u=b.material.uniforms;if(!u.uDepth)return null;const d=u.uDepth.value;u.uDepth.value=open.depthTexture;return d;});
    renderer.setRenderTarget(dome);renderer.clear();renderer.render(volumes,domeCamera);
    volumes.children.forEach((b,i)=>{if(depths[i])b.material.uniforms.uDepth.value=depths[i];});forward.value.copy(view);size.copy(viewSize);
  }
  const rays=createSunRays(opaque.depthTexture,cloudy.texture,opaque.texture);
  const airOn={value:0};
  const air=createAtmosphereVolume(renderer,{depth:opaque.depthTexture,noise:texture,camera});
  // A screen rectangle (uv x0,y0,x1,y1) the clouds thin out of by `clear` (0..1): the map menu looks
  // through them at the ground it charts.
  const clearRect={value:new T.Vector4(0,0,1,1)},clear={value:0};
  const nearFar={value:new T.Vector2(camera.near,camera.far)};
  // Glass, smoke and light that hang in the air (`over.objects`: Boltzman) write no depth, so clouds march on behind them
  // and would be laid over them. They are left out of the world, drawn into a layer of their own against its depth, and put
  // on after the clouds; a cloud nearer than them (`uOverAt`, metres) still covers them.
  // ponytail: one distance for the whole layer (its first object's); give each pixel its own if something spans a cloud.
  const overTarget=new T.WebGLRenderTarget(1,1,{samples:opaque.samples});overTarget.texture.colorSpace=T.LinearSRGBColorSpace;
  const over={objects:[],texture:overTarget.texture,on:{value:0}},overAt={value:0},cloudAt={value:null},cloudAtOn={value:0};
  const overDepth=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({colorWrite:false,depthFunc:T.AlwaysDepth,uniforms:{uDepth:{value:opaque.depthTexture}},
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:'uniform sampler2D uDepth;void main(){gl_FragDepth=texelFetch(uDepth,ivec2(gl_FragCoord.xy),0).r;}'}));
  overDepth.frustumCulled=false;
  // One render for the depth and the objects: a multisampled target does not keep its samples between two. The objects stay
  // where they are in the world's own graph (already up to date this frame); this scene only lists them.
  const overScene=new T.Scene(),overEye=new T.Vector3();overScene.matrixWorldAutoUpdate=false;
  function renderOver(shown,warm=false){
    overScene.children=[overDepth,...shown];renderer.setRenderTarget(overTarget);
    if(warm)renderer.compile(overScene,camera);
    else{overAt.value=overEye.setFromMatrixPosition(shown[0].matrixWorld).distanceTo(camera.position);renderer.render(overScene,camera);}
  }
  const composite={uWorld:{value:opaque.texture},uCloud:{value:cloudy.texture},uAir:{value:null},uAirDepth:{value:null},uUnder:{value:0},uInverse:{value:camera.projectionMatrixInverse},uFrame:{value:camera.matrixWorld},
    uCaustic:style.waterCaustic,uWaterRay:style.waterRay,uSurface:style.waterSurface,uWaterSun:style.waterSun,uWaterSky:style.waterSky,uWaterTake:style.waterTake,uWaterDim:style.waterDim};
  fullscreen.add(new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({depthWrite:false,depthTest:false,
    uniforms:{...composite,uDepth:{value:opaque.depthTexture},uRays:{value:rays.target.texture},uRayStrength:rays.strength,uRayDepth:nearFar,uWarmth:style.warmth,uAirOn:airOn,uRayTint:style.rayTint,uDither:style.dither,uClearRect:clearRect,uClear:clear,uOver:{value:overTarget.texture},uOverOn:over.on,uOverAt:overAt,uCloudAt:cloudAt,uCloudAtOn:cloudAtOn},
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`uniform sampler2D uWorld,uCloud,uDepth,uRays,uOver,uCloudAt;uniform float uOverOn,uOverAt,uCloudAtOn;${AIR_UPSAMPLE_GLSL}${WATER_LIGHT_GLSL}uniform float uUnder;uniform mat4 uInverse,uFrame;uniform vec3 uWaterSun,uWaterSky,uWaterTake,uWaterDim;uniform float uRayStrength,uWarmth,uClear,uAirOn,uDither;uniform vec3 uRayTint;uniform vec2 uRayDepth;uniform vec4 uClearRect;varying vec2 vUv;
      float viewZ(float z){return uRayDepth.x*uRayDepth.y/(uRayDepth.y-z*(uRayDepth.y-uRayDepth.x));}
      vec3 composite(vec2 uv){vec4 c=texture2D(uCloud,uv);
        // Feathered outward, so the rectangle itself stays clear; wider as the clouds return, so no edge shows.
        vec2 e=vec2(mix(.06,.4,1.-uClear));vec2 inside=smoothstep(uClearRect.xy-e,uClearRect.xy,uv)*(1.-smoothstep(uClearRect.zw,uClearRect.zw+e,uv));
        c*=1.-uClear*inside.x*inside.y;  // premultiplied: colour and cover thin together
        vec3 color=texture2D(uWorld,uv).rgb*(1.-c.a)+c.rgb;
        if(uOverOn>.5){vec4 o=texture2D(uOver,uv);
          // The march's own record of how far this pixel's cloud is (cover-weighted): in front, it hides what it covers.
          if(uCloudAtOn>.5&&o.a>0.){vec4 z=texture2D(uCloudAt,uv);if(z.a>.01)o*=1.-c.a*(1.-smoothstep(.5,1.5,z.r/z.a/uOverAt));}
          color=color*(1.-o.a)+o.rgb;}
        return color;}
      // The world as the water lets it through (underwater.js): the waves' light on everything that lies or swims in it, each
      // colour dimmed on its way down from the surface and again on its way to the eye.
      vec3 inWater(vec3 color){
        float z=texture2D(uDepth,vUv).r;vec4 v=uInverse*vec4(vUv*2.-1.,z*2.-1.,1.);v/=v.w;
        vec3 eye=uFrame[3].xyz,p=(uFrame*v).xyz,ray=p-eye;float d=length(ray);ray/=d;
        vec3 n=cross(dFdx(p),dFdy(p));n*=sign(dot(n,-ray))/max(1e-9,length(n));
        // The surface writes no depth: looking up, the water ends there.
        float top=ray.y>0.?(uSurface-eye.y)/ray.y:1e9,down=uSurface-p.y;
        if(d<top&&z<.9999998){
          float facing=smoothstep(-.35,.6,dot(n,-uWaterRay)),blur=clamp(log2(max(.6,down)*.5),0.,3.);
          vec3 off=vec3(.018,0.,.018)*down*.5;vec3 net=vec3(causticAt(p-off,blur),causticAt(p,blur),causticAt(p+off,blur));
          color*=exp(-uWaterDim*max(0.,down))*1.32*(mix(.7,1.,facing)+(net-.75)*.95*facing*smoothstep(.0,.5,down));}
        d=min(d,top);
        float grey=viewZ(z);
        return color*exp(-uWaterTake*d)+airAt(vUv,z>=.9999998?6e4:grey).rgb;}
      void main(){
        vec3 color=composite(vUv);
        if(uUnder>.5)color=inWater(color);else
        // Haze and fog in front of the world and its clouds (atmosphere-volume.js); off for the original presets.
        if(uAirOn>0.){float z=texture2D(uDepth,vUv).r;vec4 a=airAt(vUv,z>=.9999998?6e4:uRayDepth.x*uRayDepth.y/(uRayDepth.y-z*(uRayDepth.y-uRayDepth.x)));color=color*mix(1.,a.a,uAirOn)+a.rgb*uAirOn;}
        // A small amount of aerial scattering is visible in front of distant
        // forest surfaces too. Reject nearby solids with full-resolution depth;
        // the source aperture itself rejects a sun hidden behind a ridge.
        if(uRayStrength>.001){
          float depth=texture2D(uDepth,vUv).r,sky=step(.9999998,depth);
          float metres=uRayDepth.x*uRayDepth.y/(uRayDepth.y-depth*(uRayDepth.y-uRayDepth.x));
          float airPath=mix(smoothstep(8.,100.,metres)*.38,1.,sky);
          color+=texture2D(uRays,vUv).r*uRayStrength*.13*airPath*(1.-texture2D(uCloud,vUv).a)
            *mix(vec3(1.,.91,.72),vec3(1.,.73,.40),uWarmth)*uRayTint;
        }
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        // Dark skies are only a few 8-bit steps deep: one step of noise breaks the rings (new presets only).
        gl_FragColor.rgb+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.*uDither;
      }`

  })));
  const dimensions=new T.Vector2(),savedColor=new T.Color();
  let marchWarm=false;setSky('golden');
  const resetMarch=()=>{marchWarm=false;historyValid=false;};renderer.domElement.addEventListener('webglcontextrestored',resetMarch);
  function selectMarch(){
    // Only above-cloud views showed a repeatable gain. Edge and inside views
    // retain the original shader, including its cost and sample locations.
    const above=camera.position.y>sky.atmosphere.cloud_top_m;
    for(const box of volumes.children)box.material=box.userData.cloudMarch[above?'skip':'full'];
  }
  // `submerged`: the eye is under water. The surface writes no depth, so the full view's clouds would paint over
  // it from below: the dome is marched instead, and sun rays skipped (underwater.js draws its own shafts).
  function render({strength=1,target=null,submerged=false,sun=null}={}){
    style.cloudDomeOn.value=submerged?1:0;
    style.sunEffects.value=strength;
    renderer.getDrawingBufferSize(dimensions);
    if(opaque.width!==dimensions.x||opaque.height!==dimensions.y){
      opaque.setSize(dimensions.x,dimensions.y);overTarget.setSize(dimensions.x,dimensions.y);cloudy.setSize(Math.ceil(dimensions.x*.5),Math.ceil(dimensions.y*.5));size.set(cloudy.width,cloudy.height);
      // Reprojection needs an even half-size picture, so each quarter pixel stands for exactly one 2x2 block.
      const w=2*Math.ceil(dimensions.x/4),h=2*Math.ceil(dimensions.y/4);
      for(const t of history)t.setSize(w,h);low.setSize(w/2,h/2);if(march==='reproject')size.set(w,h);historyValid=false;
    }
    sky.lighting.update();sky.shadows.update();
    selectMarch();
    camera.getWorldDirection(forward.value);
    // Under water no clouds are laid over the view, and the water's light falls on everything: they stay in the world.
    const shown=submerged?[]:over.objects.filter(o=>o.visible);over.on.value=shown.length?1:0;
    for(const o of shown)o.visible=false;
    try{renderer.setRenderTarget(opaque);renderer.render(scene,camera);}finally{for(const o of shown)o.visible=true;}
    const color=renderer.getClearColor(savedColor),alpha=renderer.getClearAlpha();
    renderer.setClearColor(0,0);
    if(!marchWarm&&over.objects.length)renderOver(over.objects,true);
    if(shown.length)renderOver(shown);
    const reproject=march==='reproject'&&!submerged,next=history[current^1];
    if(!reproject)historyValid=false;
    renderer.setRenderTarget(reproject?next:cloudy);renderer.clear();
    if(!marchWarm){
      // Draw both real pipelines against initialized world depth. The journal's
      // GPU fence includes this work, so crossing cloud top cannot compile a
      // new path after the scene has been revealed. Repeat after context loss.
      for(const box of volumes.children)box.material=box.userData.cloudMarch.full;
      renderer.render(volumes,camera);
      for(const box of volumes.children)box.material=box.userData.cloudMarch.skip;
      renderer.render(volumes,camera);marchWarm=true;selectMarch();
    }
    let picture=cloudy.texture;
    if(submerged)renderDome();
    else if(!reproject)renderer.render(volumes,camera);
    else{
      if(!historyValid||camera.position.distanceTo(lastEye)>REPROJECT_JUMP_M)renderer.render(volumes,camera);
      else{
        const phase=REPROJECT_ORDER[frame%REPROJECT_ORDER.length],[dx,dy]=phaseShift(phase,low.width,low.height);
        shifted.copy(camera);shiftProjection(camera.projectionMatrix,shifted.projectionMatrix,dx,dy);shifted.projectionMatrixInverse.copy(shifted.projectionMatrix).invert();
        stride.value=2;jitter.value.fromArray(phase);
        try{renderer.setRenderTarget(low);renderer.clear();renderer.render(volumes,shifted);}
        finally{stride.value=1;jitter.value.set(0,0);}
        const u=resolve.uniforms,prior=history[current];
        u.uLowColor.value=low.textures[0];u.uLowDepth.value=low.textures[1];u.uHistColor.value=prior.textures[0];u.uHistDepth.value=prior.textures[1];
        u.uDepth.value=opaque.depthTexture;u.uPhase.value.fromArray(phase);u.uSize.value.set(next.width,next.height);u.uNearFar.value.set(camera.near,camera.far);
        u.uProjectionInverse.value.copy(camera.projectionMatrixInverse);u.uRotation.value.setFromMatrix4(camera.matrixWorld);u.uPrevious.value.copy(previous);
        u.uMoved.value.subVectors(camera.position,lastEye);u.uForward.value.copy(forward.value);
        resolve.render(renderer,next);
      }
      // Last frame's projection and view rotation; its eye is kept apart (lastEye) so no matrix holds a translation.
      previous.multiplyMatrices(camera.projectionMatrix,rotation.extractRotation(camera.matrixWorldInverse));lastEye.copy(camera.position);
      current^=1;historyValid=true;frame++;picture=next.textures[0];cloudAt.value=next.textures[1];
    }
    cloudAtOn.value=reproject?1:0;
    rays.material.uniforms.uCloud.value=picture;composite.uCloud.value=picture;
    rays.render(renderer,camera,dimensions.x,dimensions.y,submerged?0:strength*style.rayGain.value);
    airOn.value=submerged?0:air.amount.value;composite.uUnder.value=submerged?1:0;
    nearFar.value.set(camera.near,camera.far);
    if(submerged||airOn.value>0){air.render(sun,dimensions.x,dimensions.y,submerged);composite.uAir.value=air.texture;composite.uAirDepth.value=air.distance;}
    renderer.setClearColor(color,alpha);renderer.setRenderTarget(target);renderer.render(fullscreen,quadCamera);
  }
  // Edge smoothing samples for the scene; a change re-allocates the target on the next frame.
  function setSamples(n){const v=Math.min(n,renderer.capabilities.maxSamples);for(const t of [opaque,overTarget])if(t.samples!==v){t.samples=v;t.dispose();}}
  return {render,setSamples,rays,air,volumes,opaque,over,cloudy,get march(){return march;},set march(v){march=v;historyValid=false;},setSky,clearRect,clear,get sky(){return sky.atmosphere;},get shadows(){return sky.shadows;},get lighting(){return sky.lighting;},dispose(){renderer.domElement.removeEventListener('webglcontextrestored',resetMarch);for(const b of built.values()){b.lighting.dispose();b.shadows.dispose();}rays.dispose();air.dispose();opaque.dispose();overTarget.dispose();overDepth.geometry.dispose();overDepth.material.dispose();cloudy.dispose();low.dispose();history.forEach(t=>t.dispose());resolve.dispose();texture.dispose();geometry.dispose();fullscreen.children.forEach(m=>{m.geometry.dispose();m.material.dispose();});[...built.values()].flatMap(b=>b.boxes).forEach(m=>{m.userData.cloudMarch.full.dispose();m.userData.cloudMarch.skip.dispose();});}};
}
