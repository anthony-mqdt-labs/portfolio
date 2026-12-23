/** One small sea for all still water: a square tile of real waves that repeats, and the light it bends.
 *
 * `slopes`: r, g the surface's slope along scene x and z; b its height (m). Forty waves whose lengths fit the tile, each
 * running at its own speed (deep-water dispersion, with surface tension for the shortest), strongest along the wind.
 * `caustic`: sunlight let through that same surface and gathered below it: 1 where the light is as the sun sends it,
 * several times that along the bright threads. Mip levels are the same light blurred, as greater depth blurs it.
 * The surface (style.js), the bed and all that swims (clouds.js) and the shafts (atmosphere-volume.js) read these two, so
 * what glitters above and what dances below are one.
 */
import * as T from '../vendor/three.module.min.js';
import {style} from './style.js';

export const WAVE_TILE_M=17;
const SIZE=256,CAUSTIC=512,COUNT=40,GRID=200;
// How far below the surface the light is gathered, in tile lengths for a unit of slope: the look's calibration knob.
const THROW=.21;

/** The waves: whole numbers of crests across the tile each way, slope (m/m) and phase. Their slopes add to `rms`. */
export function waveSet(count=COUNT,rms=.075,seed=11){
  const next=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296,waves=[];
  for(let i=0;i<count;i++){
    const r=1.5*Math.pow(26,(i+next())/count),a=next()*Math.PI*2;let x=Math.round(Math.cos(a)*r),y=Math.round(Math.sin(a)*r);
    if(!x&&!y)x=1;
    const n=Math.hypot(x,y),k=2*Math.PI*n/WAVE_TILE_M;
    waves.push({x,y,k,slope:Math.pow(n,-.18),phase:next()*Math.PI*2,omega:Math.sqrt(9.81*k+7.3e-5*k**3)});
  }
  const total=Math.sqrt(waves.reduce((s,w)=>s+w.slope**2/2,0));for(const w of waves)w.slope*=rms/total;
  return waves;
}

/** Reading the light in the water: where the refracted sun entered the surface for a place under it. */
export const WATER_LIGHT_GLSL=`
  uniform sampler2D uCaustic;uniform vec3 uWaterRay;uniform float uSurface;
  float causticAt(vec3 p,float blur){
    float down=max(0.,uSurface-p.y);vec2 at=p.xz-uWaterRay.xz*(down/max(.2,-uWaterRay.y));
    float net=textureLod(uCaustic,at/${WAVE_TILE_M.toFixed(1)},blur).r,broad=textureLod(uCaustic,mat2(.8,.6,-.6,.8)*at/61.,blur*.6+1.).r;
    return net*(.35+.65*broad);}`;

/** How much light a metre of water throws aside, per colour: little of the red, so open water is blue-green. */
export const WATER_THROW=[.022,.058,.088],WATER_THROWS=`vec3(${WATER_THROW.join(',')})`;

export function createWaterWaves(renderer){
  const target=(size,filter=T.LinearMipmapLinearFilter)=>new T.WebGLRenderTarget(size,size,{type:T.HalfFloatType,format:T.RGBAFormat,depthBuffer:false,
    generateMipmaps:true,minFilter:filter,magFilter:T.LinearFilter,wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping,anisotropy:4});
  const slopes=target(SIZE),caustic=target(CAUSTIC),waves=waveSet();
  const waveA=waves.map(w=>new T.Vector4(w.x,w.y,0,0)),camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const surface=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{uWave:{value:waveA}},
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`uniform vec4 uWave[${COUNT}];varying vec2 vUv;
      void main(){vec2 s=vec2(0.);float h=0.;
        for(int i=0;i<${COUNT};i++){vec4 w=uWave[i];float a=6.2831853*dot(vUv,w.xy)-w.w,k=length(w.xy);
          s+=w.xy/k*w.z*cos(a);h+=w.z*${(WAVE_TILE_M/2/Math.PI).toFixed(5)}/k*sin(a);}
        gl_FragColor=vec4(s,h,1.);}`}));
  // A sheet of light: each corner is carried where the surface bends it; where the sheet bunches it is bright.
  const light=new T.Mesh(new T.PlaneGeometry(1.5,1.5,GRID,GRID),new T.ShaderMaterial({depthTest:false,depthWrite:false,transparent:true,side:T.DoubleSide,
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,blendEquation:T.AddEquation,uniforms:{uSlopes:{value:slopes.texture}},
    vertexShader:`uniform sampler2D uSlopes;varying vec2 vFrom,vTo;
      void main(){vFrom=position.xy+.5;vTo=vFrom-textureLod(uSlopes,vFrom,1.7).xy*${THROW};gl_Position=vec4(vTo*2.-1.,0.,1.);}`,
    fragmentShader:`varying vec2 vFrom,vTo;
      void main(){vec2 a=dFdx(vFrom),b=dFdy(vFrom),c=dFdx(vTo),d=dFdy(vTo);
        gl_FragColor=vec4(vec3(min(9.,abs(a.x*b.y-a.y*b.x)/max(1e-9,abs(c.x*d.y-c.y*d.x)))),1.);}`}));
  for(const m of [surface,light])m.frustumCulled=false;
  let time=0;const clear=new T.Color();
  function update(dt,wind){
    time+=dt;const strength=Math.min(1.5,Math.hypot(wind.x,wind.y)),wx=wind.x/(strength||1),wz=wind.y/(strength||1);
    waves.forEach((w,i)=>{
      const along=(w.x*wx+w.y*wz)/Math.hypot(w.x,w.y);
      // Mostly down the wind, some across it, hardly any against it.
      waveA[i].z=w.slope*(.45+.55*Math.min(1.2,strength))*(.35+1.05*Math.max(0,.5+.5*along)**2);waveA[i].w=(w.phase+w.omega*time)%(Math.PI*2);});
    const before=renderer.getRenderTarget(),auto=renderer.autoClear,alpha=renderer.getClearAlpha();renderer.getClearColor(clear);
    renderer.autoClear=true;renderer.setClearColor(0,0);
    renderer.setRenderTarget(slopes);renderer.render(surface,camera);renderer.setRenderTarget(caustic);renderer.render(light,camera);
    renderer.setRenderTarget(before);renderer.autoClear=auto;renderer.setClearColor(clear,alpha);
  }
  style.waterSlopes.value=slopes.texture;style.waterCaustic.value=caustic.texture;
  return {update,target:caustic,dispose(){slopes.dispose();caustic.dispose();for(const m of [surface,light]){m.geometry.dispose();m.material.dispose();}}};
}
