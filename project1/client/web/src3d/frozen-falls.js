/** The falls in the winter world: the same curtain and cascade (falls.js), frozen. Columns of blue-white ice on the
 * sheet's own geometry, the stream above it under ice, and a cone of frozen spray where it landed. The moving water,
 * its foam and its mist are hidden, not changed, so summer is untouched. Lit like the scenery, no clock. */
import * as T from '../vendor/three.module.min.js';
import {toonMaterial} from './style.js';

const NOISE=`float fzHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float fzNoise(vec2 x){vec2 i=floor(x),f=fract(x),u=f*f*(3.-2.*f);return mix(mix(fzHash(i),fzHash(i+vec2(1,0)),u.x),mix(fzHash(i+vec2(0,1)),fzHash(i+1.),u.x),u.y);}
`;

/** `aFall`: x across the fall (-1..1), y metres down it (or up the stream). `stretch`: noise cells per metre along it. */
function iceMaterial(name,across,stretch){
  const material=toonMaterial({color:'#ffffff',side:T.DoubleSide}),compile=material.onBeforeCompile;material.name=name;
  material.onBeforeCompile=shader=>{
    compile(shader);
    shader.vertexShader='attribute vec2 aFall;varying vec2 vFall;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvFall=aFall;');
    shader.fragmentShader='varying vec2 vFall;\n'+NOISE+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 fz=vec2(vFall.x*${across.toFixed(1)},vFall.y*${stretch.toFixed(3)});
      float columns=fzNoise(fz)*.6+fzNoise(fz*vec2(2.7,1.9)+5.)*.4,fine=fzNoise(fz*vec2(7.,5.)-3.);
      // Ragged sides: icicles of different lengths, not a cut edge.
      if(abs(vFall.x)>.72+.3*columns)discard;
      vec3 fzIce=mix(vec3(.36,.55,.68),vec3(.8,.89,.95),smoothstep(.25,.7,columns));
      diffuseColor.rgb=mix(fzIce,vec3(.92,.95,.98),smoothstep(.55,.85,fine)*.5);`);
  };
  const key=material.customProgramCacheKey.bind(material);material.customProgramCacheKey=()=>key()+':'+name;
  return material;
}

/** The cone of frozen spray at the foot: a low lumpy mound on the ice. */
function sprayCone(path){
  const [x,y,z]=path.plunge,radius=6+4*path.width,g=new T.ConeGeometry(radius,radius*.5,28,8,true),p=g.attributes.position;
  for(let i=0;i<p.count;i++){const a=Math.atan2(p.getZ(i),p.getX(i)),r=Math.hypot(p.getX(i),p.getZ(i)),k=1+.12*Math.sin(a*3+1)+.07*Math.sin(a*7+r);p.setX(i,p.getX(i)*k);p.setZ(i,p.getZ(i)*k);p.setY(i,p.getY(i)-r*(1-r/radius)*.18);}
  g.computeVertexNormals();
  const mesh=new T.Mesh(g,toonMaterial({color:'#d3e2ec'}));mesh.name='falls_frozen_cone';mesh.position.set(x,z+radius*.25-.3,-y);mesh.receiveShadow=true;return mesh;
}

export function buildFrozenFalls(falls){
  const water=[...falls.group.children],of=name=>water.find(m=>m.name===name);
  const sheet=new T.Mesh(of('falls_sheet').geometry,iceMaterial('falls_frozen_sheet',9,.05)),stream=new T.Mesh(of('falls_cascade').geometry,iceMaterial('falls_frozen_stream',3,.16));
  sheet.name='falls_frozen_sheet';stream.name='falls_frozen_stream';sheet.receiveShadow=stream.receiveShadow=true;
  const ice=[sheet,stream,sprayCone(falls.path)];for(const m of ice){m.visible=false;falls.group.add(m);}
  return {meshes:ice,set(on){for(const m of ice)m.visible=on;for(const m of water)m.visible=!on;}};
}
