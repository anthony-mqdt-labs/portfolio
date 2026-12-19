/** The frozen lake's look (S2 D2): a sheet on the lake's own outline a few centimetres over the water,
 * so it also covers any river ribbon inside the shoreline. Wind-packed snow lies in drifts, swept patches
 * show dark clear ice, and near the camera thin white cracks run through it. What is walkable is the
 * core's (walk.js createWalkHeight with skate.json); this only draws it. */
import * as T from '../vendor/three.module.min.js';
import {style,toonMaterial} from './style.js';
import {ATMOSPHERE_SKY_GLSL} from './atmosphere-sky.js';

const ICE_GLSL=`
float iceHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float iceNoise(vec2 x){vec2 i=floor(x),f=fract(x),u=f*f*(3.-2.*f);
  return mix(mix(iceHash(i),iceHash(i+vec2(1,0)),u.x),mix(iceHash(i+vec2(0,1)),iceHash(i+1.),u.x),u.y);}
// Distance to the nearest edge between plates (Voronoi cells), in cells: straight runs that meet at angles.
float icePlates(vec2 x){vec2 n=floor(x),f=fract(x),mr=vec2(0.),mg=vec2(0.);float md=8.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(i,j),r=g+vec2(iceHash(n+g),iceHash(n+g+37.))-f;float d=dot(r,r);if(d<md){md=d;mr=r;mg=g;}}
  md=8.;for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){vec2 g=mg+vec2(i,j),r=g+vec2(iceHash(n+g),iceHash(n+g+37.))-f;if(dot(mr-r,mr-r)>.00001)md=min(md,dot(.5*(mr+r),normalize(r-mr)));}
  return md;}
`;

export function buildIce(lake,{lift=.03}={}){
  if(!lake)return null;
  const material=toonMaterial({color:'#ffffff'});
  const compile=material.onBeforeCompile;
  material.onBeforeCompile=shader=>{
    compile(shader);
    shader.uniforms.uIceWarmth=style.warmth;
    shader.uniforms.uSkySun=style.skySun;shader.uniforms.uTwilight=style.twilight;shader.uniforms.uWaterLight=style.waterLight;  // the sky it reflects is the night's after dark
    shader.fragmentShader='uniform float uIceWarmth;uniform vec3 uWaterLight;\n'+ATMOSPHERE_SKY_GLSL+ICE_GLSL+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 icePlace=vec2(vPlace.x,-vPlace.z);
      float iceFootprint=max(length(dFdx(vPlace)),length(dFdy(vPlace)));
      float n=iceNoise(icePlace*.018)*.6+iceNoise(icePlace*.09+7.)*.3+iceNoise(icePlace*.55-3.)*.1*(1.-smoothstep(.5,2.,iceFootprint));
      float drift=smoothstep(.55,.63,n),swept=1.-smoothstep(.34,.52,n);
      // Cracks: the edges of big plates, and finer ones inside some of them, a few centimetres wide with a paler
      // feathered side, broken up and faded before they alias. Skipped where they would not show.
      float crack=0.,crackFade=(1.-drift)*(1.-smoothstep(.15,.6,iceFootprint));
      if(crackFade>.01){
        vec2 bent=icePlace+vec2(iceNoise(icePlace*.8),iceNoise(icePlace*.8+5.))*.5;
        float wide=icePlates(bent/17.)*17.,thin=icePlates(bent/5.+31.)*5.,some=iceNoise(icePlace*.06+23.);
        float torn=smoothstep(.3,.6,iceNoise(icePlace*.45+3.));
        crack=max((1.-smoothstep(.01,.025+iceFootprint*.7,wide))*smoothstep(.36,.5,some)*mix(.35,1.,torn)+.12*(1.-smoothstep(0.,.22,wide))*smoothstep(.45,.6,some)*torn,
          .45*(1.-smoothstep(.006,.015+iceFootprint*.7,thin))*smoothstep(.5,.62,some)*torn)*crackFade;
      }
      vec3 ice=mix(vec3(.5,.62,.7),vec3(.16,.25,.33),swept);
      ice=mix(ice,vec3(.86,.88,.9),drift);
      diffuseColor.rgb=mix(ice,vec3(.88,.94,1.),crack*.55);`)
      // Bare ice is a dull mirror: at a low angle, where a shore view sees it, it carries the dark far shore and then
      // the sky above it, with a broad streak toward the sun. Drifts stay matt snow, so the two part from any height.
      .replace('#include <opaque_fragment>',`
        vec3 iceView=normalize(vPlace-cameraPosition),iceOff=reflect(iceView,normalize(vec3((iceNoise(icePlace*.35)-.5)*.05,1.,(iceNoise(icePlace*.35+9.)-.5)*.05)));
        vec3 iceSky=mix(vec3(.13,.2,.25)*(.45+.55*smoothstep(.0,.5,uSun.y))*uWaterLight,clearSky(normalize(vec3(iceOff.x,max(iceOff.y,.02),iceOff.z)),uSun,uIceWarmth,vPlace.y),smoothstep(.07,.3,iceOff.y));
        float iceGloss=(1.-drift)*(1.-crack*.6)*(.08+.72*pow(1.-clamp(-iceView.y,0.,1.),4.));
        outgoingLight=mix(outgoingLight,iceSky,iceGloss)+vec3(1.,.85,.65)*uWaterLight*pow(max(0.,dot(iceOff,uSun)),90.)*iceGloss*.8;
        #include <opaque_fragment>`);
  };
  const key=material.customProgramCacheKey.bind(material);material.customProgramCacheKey=()=>key()+':ice-v6';
  const mesh=new T.Mesh(lake.geometry,material);
  mesh.name='lake_ice';mesh.position.copy(lake.position);mesh.position.y+=lift;mesh.receiveShadow=true;mesh.visible=false;
  return mesh;
}
