/** Under the water's surface. Presentation only: the core's `waterAt(x, y)` says where the water is and its surface.
 *
 * Each frame `update(dt, light)` asks whether the camera is below the surface and sets what the water does to light
 * (style.js `water*`): how fast it takes each colour, the sun as the waves bend it, the sky's glow. Three passes read it:
 * atmosphere-volume.js gathers the shafts and glow, clouds.js dims the world and throws the caustics on everything in
 * it, and the surface draws its own underside (Snell's window). While under, the scene's own fog stands aside and the far
 * plane comes in to where the water has taken all but a thousandth of the light, so nothing beyond needs drawing.
 * Drifting motes give the eye something to move past.
 */
import * as T from '../vendor/three.module.min.js';
import {style} from './style.js';
import {WATER_THROW} from './water-waves.js';

// Per water look (style.waterLook): how much of red, green and blue a metre takes. The first is the human's choice,
// a real alpine lake's 20 m (2026-11-22): at that range a twentieth of the green is left, which is what "visibility" means.
const TAKES=[[.36,.15,.142],[.2,.062,.07],[.4,.2,.17]];
const SUN_IN_WATER=new T.Vector3(.93,1,.9),f=x=>x.toFixed(2);  // f: a GLSL float literal
// A fixed sequence (an LCG), so every load and every capture places the motes alike.
const sequence=(seed=1)=>()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
const MOTES=900,MOTE_FIELD_M=16;

/** The sun's light inside the water: the downward direction it refracts into (Snell, n = 1.333). */
export function refractedSun(sun,into=new T.Vector3()){
  const i=into.copy(sun).normalize().negate(),eta=1/1.333,cos=-i.y,k=1-eta*eta*(1-cos*cos);
  return i.multiplyScalar(eta).add(new T.Vector3(0,eta*cos-Math.sqrt(Math.max(0,k)),0)).normalize();
}
/** What each colour keeps over 20 m of water, the human's visibility. */
export const keptOver=(metres,look=0)=>TAKES[look].map(k=>Math.exp(-k*metres));
/** The colour of open water at a depth, looking level: what the surface's underside mirrors past its window. */
export function waterGlow(depth,sun,sky,dim,into=new T.Color(),look=0){
  const at=(c,i)=>(sun[c]*.03+sky[c]*.0796)*Math.exp(-dim[c]*depth)*WATER_THROW[i]/TAKES[look][i];return into.setRGB(at('x',0),at('y',1),at('z',2));
}

export function createUnderwater({scene,camera,waterAt,sky=null}){
  const group=new T.Group();group.name='underwater';group.visible=false;scene.add(group);
  const shared={uTime:style.time,uSurface:style.waterSurface,uLight:{value:new T.Color()},uScale:{value:1}};
  // Motes: fine suspended particles, wrapped in a cube around the eye, drifting slowly. They write depth, so the
  // water dims each by its own distance.
  const next=sequence(7),at=new Float32Array(MOTES*3);for(let i=0;i<at.length;i++)at[i]=next()*MOTE_FIELD_M;
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.BufferAttribute(at,3));
  const motes=new T.Points(geometry,new T.ShaderMaterial({uniforms:shared,alphaToCoverage:true,
    vertexShader:`uniform float uTime,uScale,uSurface;varying float vFade;
      void main(){
        vec3 drift=position+vec3(uTime*.05+sin(uTime*.4+position.y*3.)*.12,uTime*.02,-uTime*.04+cos(uTime*.33+position.x*3.)*.12);
        vec3 world=cameraPosition+mod(drift-cameraPosition+${f(MOTE_FIELD_M/2)},${f(MOTE_FIELD_M)})-${f(MOTE_FIELD_M/2)};
        float d=distance(world,cameraPosition),size=.006+.016*fract(position.x*7.31)*fract(position.z*3.7);
        vec4 view=viewMatrix*vec4(world,1.);gl_Position=projectionMatrix*view;float pixels=uScale*size/-view.z;
        vFade=(1.-smoothstep(${f(MOTE_FIELD_M*.3)},${f(MOTE_FIELD_M/2)},d))*smoothstep(.4,1.4,d)*step(world.y,uSurface-.05)*min(1.,pixels);
        gl_PointSize=clamp(pixels,1.2,7.);}`,
    fragmentShader:`uniform vec3 uLight;varying float vFade;
      void main(){float a=vFade*(1.-smoothstep(.25,.5,length(gl_PointCoord-.5)));if(a<.05)discard;gl_FragColor=vec4(uLight,a*.8);}`}));
  motes.frustumCulled=false;group.add(motes);

  const sun=style.waterSun.value,glow=style.waterSky.value,dim=style.waterDim.value,c=new T.Color();
  let active=false,air=null,depthNow=0;
  return {
    group,
    get active(){return active;},
    /** The eye's depth under the surface in metres, 0 above it. */
    get depth(){return depthNow;},
    /** `light` is the current light preset; `seen` how much of the sun clears the skyline. Returns whether the eye is under. */
    update(dt,light,viewportHeight=900,seen=1){
      const overhead=waterAt(camera.position.x,-camera.position.z);
      const under=!!overhead&&camera.position.y<overhead.surface_z;
      if(under&&!active)air={near:scene.fog.near,far:scene.fog.far,cameraFar:camera.far};
      if(!under&&active&&air){scene.fog.near=air.near;scene.fog.far=air.far;camera.far=air.cameraFar;camera.updateProjectionMatrix();scene.fog.color.set(light.fog);scene.background.copy(scene.fog.color);}
      active=under;group.visible=under;style.underwater.value=under?1:0;
      if(sky)sky.visible=!under;
      depthNow=under?overhead.surface_z-camera.position.y:0;
      if(!under)return false;
      const take=TAKES[style.waterLook.value]??TAKES[0];style.waterTake.value.fromArray(take);
      dim.set(take[0]*.62,take[1]*.27,take[2]*.25);
      refractedSun(style.sun.value,style.waterRay.value);style.waterSurface.value=overhead.surface_z;
      c.set(light.color).multiplyScalar((light.intensity??2)*seen*Math.min(1,.35+style.sun.value.y*1.6)*3);sun.set(c.r,c.g,c.b).multiply(SUN_IN_WATER);
      c.set(light.fill??light.fog).multiplyScalar((light.ambient??1)*1.7);glow.set(c.r*.7,c.g,c.b*.92);
      waterGlow(depthNow,sun,glow,dim,scene.fog.color);scene.background.copy(scene.fog.color);
      // Past a kilometre the fog's curve is the open air's (style.js), which over this range is nothing.
      scene.fog.near=0;scene.fog.far=1e5;
      const far=Math.min(air.cameraFar,Math.log(1000)/take[1]);if(camera.far!==far){camera.far=far;camera.updateProjectionMatrix();}
      c.setRGB(sun.x*.11+glow.x*.1,sun.y*.11+glow.y*.1,sun.z*.11+glow.z*.1);
      shared.uLight.value.copy(c).multiplyScalar(Math.exp(-dim.y*depthNow));
      shared.uScale.value=viewportHeight/(2*Math.tan(camera.fov*Math.PI/360));
      return true;
    },
  };
}
