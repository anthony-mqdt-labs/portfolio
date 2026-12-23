/** Fur for every cat in third person, switchable while running. Works on any mesh whose material is called fur*: the
 * body's own material and vertex colours stay the authority, so a cat keeps its markings and light.
 *   ''    as shipped: four shells on the Cat Ronin, bare toon on the village cats
 *   fins  locks at the outline: a combed nap on all fur (a tile in the body's rest space, sheen along the hair, a soft
 *         lit rim), plus locks that stand only where the body turns away from the eye, where fur is seen as fur. Shorter
 *         on the Cat Ronin. Arms, legs, paws, feet and tails keep the nap but grow no locks: they are drawn
 *         TUMBLER_FRAYED, and world-style.js (SCREEN_FUR) grows hair past their outline in the finished frame.
 * Rest space is the cat standing in its bind pose, in metres, y up, z the way it faces. */
import * as T from '../vendor/three.module.min.js';
import {style} from './style.js';
import {paintFringe,paintUndercoat,undercoatFragment} from './paw-undercoat.js';

export const CAT_FUR=['','fins'];
const LOCKS={density:7000,length:.030,width:.0100,lift:.75};
const isLimb=mesh=>/^(forearm|elbow|paw|thigh|knee|shin|ankle|foot|(cat_)?tail)/.test(mesh.parent?.name??'');
const RONIN_LENGTH=.6;  // his locks, and those of cats made like him (dressFolk), against the other village cats'
const isFur=mesh=>/^fur/.test(mesh.material?.name??'')&&!/eyelid|lower_lid|ear_(pocket|hair|fringe)/.test(mesh.parent?.name??'');  // not on lids, an ear's lining, or hairs already modelled

/** Which way the hair lies at a rest-space point: away from the nose on the head, down and a little back elsewhere. */
export function groomAt(p,n,nose,headY,out=new T.Vector3()){
  const head=T.MathUtils.smoothstep(p.y,headY-.06,headY+.06);
  out.copy(p).sub(nose).normalize().multiplyScalar(head).add(new T.Vector3(0,-1,-.35).multiplyScalar(1-head));
  out.addScaledVector(n,-out.dot(n));
  return out.lengthSq()>1e-6?out.normalize():out.set(1,0,0).addScaledVector(n,-n.x).normalize();
}

/** Roots scattered evenly by area over one mesh: pure geometry, four corners a card. `bare(p)` keeps hair off eyes and nose. */
export function scatterLocks(geometry,rest,{density,length=.03,spread=.7,bare=()=>false,nose,headY,seed=7}){
  const at=geometry.attributes.position,normal=geometry.attributes.normal,index=geometry.index,color=geometry.attributes.color,uv=geometry.attributes.uv,tris=(index?index.count:at.count)/3;
  const v=i=>index?index.getX(i):i,P=[0,1,2].map(()=>new T.Vector3()),N=new T.Vector3(),edge=new T.Vector3(),cum=new Float64Array(tris);
  const toRest=new T.Matrix3().getNormalMatrix(rest),fromRest=new T.Matrix4().copy(rest).invert();
  let area=0,state=seed>>>0;const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  for(let t=0;t<tris;t++){for(let k=0;k<3;k++)P[k].fromBufferAttribute(at,v(t*3+k)).applyMatrix4(rest);area+=N.subVectors(P[1],P[0]).cross(edge.subVectors(P[2],P[0])).length()/2;cum[t]=area;}
  const data={position:[],normal:[],aGroom:[],aLock:[],color:[],uv:[],skinIndex:[],skinWeight:[]},tri=[],p=new T.Vector3(),n=new T.Vector3(),g=new T.Vector3();
  const skin=geometry.attributes.skinIndex,weight=geometry.attributes.skinWeight;let count=0;
  for(let i=0,total=Math.round(area*density);i<total;i++){
    const want=random()*area;let lo=0,hi=tris-1;while(lo<hi){const m=(lo+hi)>>1;if(cum[m]<want)lo=m+1;else hi=m;}
    let a=random(),b=random();if(a+b>1){a=1-a;b=1-b;}const w=[1-a-b,a,b],ids=[0,1,2].map(k=>v(lo*3+k)),grow=random(),variant=Math.floor(random()*8);
    p.set(0,0,0);n.set(0,0,0);const c=[0,0,0],m=[0,0];  // m: the root's place in the coat picture, for a cat whose markings are painted there
    ids.forEach((id,k)=>{p.addScaledVector(P[k].fromBufferAttribute(at,id),w[k]);n.addScaledVector(N.fromBufferAttribute(normal,id),w[k]);if(color){c[0]+=color.getX(id)*w[k];c[1]+=color.getY(id)*w[k];c[2]+=color.getZ(id)*w[k];}if(uv){m[0]+=uv.getX(id)*w[k];m[1]+=uv.getY(id)*w[k];}});
    n.normalize();const rp=p.clone().applyMatrix4(rest),rn=n.clone().applyMatrix3(toRest).normalize();if(bare(rp,rn))continue;
    groomAt(rp,rn,nose,headY,g);g.applyAxisAngle(rn,(random()-.5)*spread);if(bare(rp.addScaledVector(g,length),rn))continue;g.transformDirection(fromRest);
    const near=ids[w.indexOf(Math.max(...w))];
    for(const [x,t]of [[-1,0],[1,0],[1,1],[-1,1]]){
      data.position.push(p.x,p.y,p.z);data.normal.push(n.x,n.y,n.z);data.aGroom.push(g.x,g.y,g.z);data.aLock.push(x,t,variant,.6+.8*grow);if(color)data.color.push(...c);if(uv)data.uv.push(...m);
      if(skin){data.skinIndex.push(skin.getX(near),skin.getY(near),skin.getZ(near),skin.getW(near));data.skinWeight.push(weight.getX(near),weight.getY(near),weight.getZ(near),weight.getW(near));}}
    const o=count*4;tri.push(o,o+1,o+2,o,o+2,o+3);count++;
  }
  const out=new T.BufferGeometry();
  for(const [name,size]of [['position',3],['normal',3],['aGroom',3],['aLock',4],...(color?[['color',3]]:[]),...(uv?[['uv',2]]:[])])out.setAttribute(name,new T.Float32BufferAttribute(data[name],size));
  if(skin){out.setAttribute('skinIndex',new T.Uint16BufferAttribute(data.skinIndex,4));out.setAttribute('skinWeight',new T.Float32BufferAttribute(data.skinWeight,4));}
  out.setIndex(tri);out.userData.locks=count;return out;
}

let undercoat,fringe;
function textures(){
  if(!undercoat){const u=paintUndercoat(),f=paintFringe(),make=(t,w,h,wrap)=>{const x=new T.DataTexture(t,w,h,T.RGFormat);x.wrapS=x.wrapT=wrap;x.minFilter=T.LinearMipmapLinearFilter;x.magFilter=T.LinearFilter;x.generateMipmaps=true;x.anisotropy=4;x.needsUpdate=true;return x;};
    undercoat=make(u.texels,u.size,u.size,T.RepeatWrapping);fringe=make(f.texels,f.width,f.height,T.ClampToEdgeWrapping);}
  return {undercoat,fringe};
}

/** A copy of the body's material with the nap, or (`lock`) the material of its standing locks. Everything lands just before
 * the pixel is written, so it works the same on the Ronin's physical material and the village's toon one. */
function furMaterial(base,part,lock=false,frayed=false){
  const m=base.clone(),{undercoat,fringe}=textures();
  m.name=base.name;m.defines={...base.defines,TUMBLER_FUR:'',...frayed?{TUMBLER_FRAYED:''}:{}};m.userData=base.userData;if(lock)m.side=T.DoubleSide;
  m.onBeforeCompile=(shader,renderer)=>{
    base.onBeforeCompile(shader,renderer);
    Object.assign(shader.uniforms,{uUndercoat:{value:undercoat},uFringe:{value:fringe},uFurRest:{value:part.rest},uFurNose:{value:part.nose},uFurHead:{value:part.headY},uFurSun:style.sun});
    shader.vertexShader=`uniform mat4 uFurRest;varying vec3 vNapAt,vNapNormal,vNapBend,vFurView,vFurNormal;varying vec4 vFurLock;${lock?'attribute vec3 aGroom;attribute vec4 aLock;':''}\n`+shader.vertexShader
      .replace('#include <begin_vertex>',`#include <begin_vertex>
      vec3 furRest=(uFurRest*vec4(position,1.)).xyz;vNapAt=furRest*5.2;vNapNormal=normalize(mat3(uFurRest)*normal);vNapBend=vec3(0.);vFurLock=vec4(0.);
      ${lock?`{float facing=abs(normalize(transformedNormal).z),stand=1.-smoothstep(.30,.62,facing);
        float unit=1./length(uFurRest[0].xyz),len=${(LOCKS.length*part.length).toFixed(4)}*aLock.w*unit*stand;
        vec3 dir=normalize(aGroom+normal*(${LOCKS.lift.toFixed(2)}+.5*stand)),side=normalize(cross(dir,normal));
        transformed+=dir*len*aLock.y-normal*.0015*unit+side*aLock.x*${LOCKS.width.toFixed(4)}*unit*(.8+.3*aLock.w)*step(.02,stand);
        vFurLock=vec4((aLock.z+aLock.x*.46+.5)/8.,aLock.y,aLock.z,stand);}`:''}`)
      .replace('#include <project_vertex>',`#include <project_vertex>
      vFurView=-mvPosition.xyz;vFurNormal=normalize(normalMatrix*normal);
      #ifdef USE_SKINNING
        vFurNormal=normalize(transformedNormal);
      #endif`);
    shader.fragmentShader=`uniform sampler2D uFringe;uniform mat4 uFurRest;uniform vec3 uFurNose,uFurSun;uniform float uFurHead;varying vec3 vFurView,vFurNormal;varying vec4 vFurLock;\n${undercoatFragment}\n`+shader.fragmentShader
      .replace('#include <opaque_fragment>',`{
      float tip=0.,k=1.;
      ${lock?`vec2 hair=texture2D(uFringe,vec2(vFurLock.x,vFurLock.y)).rg;if(hair.r<.38||vFurLock.w<.02)discard;tip=vFurLock.y;k=(.80+.42*tip)*(1.+(hair.g-.5)*.34);`
        :`vec2 nap=coatDetail(0.);float near=1.-smoothstep(.35,1.4,length(fwidth(vNapAt))*190.*.5);k=1.+(nap.x+nap.y)*mix(.5,1.7,near);`}
      diffuseColor.rgb*=k;outgoingLight*=k;
      // Hair is a bundle of cylinders: it shines in a band across its length, and glows where light passes through the ends.
      vec3 view=normalize(vFurView),n=normalize(vFurNormal),sun=normalize((viewMatrix*vec4(uFurSun,0.)).xyz);
      vec3 restAt=vNapAt/5.2,groom=mix(vec3(0.,-1.,-.35),normalize(restAt-uFurNose),smoothstep(uFurHead-.06,uFurHead+.06,restAt.y));
      groom-=vNapNormal*dot(groom,vNapNormal);vec3 along=normalize(dFdx(vFurView)*dot(dFdx(restAt),groom)+dFdy(vFurView)*dot(dFdy(restAt),groom)+1e-6);
      float th=dot(along,normalize(sun+view)),band=pow(max(0.,1.-th*th),30.)*smoothstep(-.1,.5,dot(n,sun));
      float lit=clamp(dot(outgoingLight,vec3(.333))/max(dot(diffuseColor.rgb,vec3(.333)),.01),0.,2.);
      float rim=pow(1.-clamp(dot(n,view),0.,1.),2.6);
      outgoingLight+=(diffuseColor.rgb*.5+.06)*band*lit*.26*k+diffuseColor.rgb*rim*lit*(.34+.5*smoothstep(0.,.8,-dot(view,sun)))*(.6+.6*tip);
      }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey=()=>`${base.customProgramCacheKey?.call(base)??''}|fur:${lock}:${part.length}:${frayed}`;
  return m;
}

export function createCatFur(cats,{ronin}={}){
  const parts=[],own=[];let kind='',made=[];
  for(const cat of cats){
    cat.updateMatrixWorld(true);const inverse=new T.Matrix4().copy(cat.matrixWorld).invert(),box=new T.Box3(),nodes=[],bare=[];
    cat.traverse(n=>{if(n.isMesh&&!/\.(fur\d|glint|inside)$/.test(n.name))nodes.push(n);else if(/\.fur\d$/.test(n.name))own.push(n);});
    const restOf=n=>new T.Matrix4().multiplyMatrices(inverse,n.matrixWorld),bounds=n=>{n.geometry.computeBoundingBox();return n.geometry.boundingBox.clone().applyMatrix4(restOf(n));};
    for(const n of nodes){const name=`${n.parent?.name} ${n.material.name}`;if(isFur(n))box.union(bounds(n));
      if(/iris|eye|nose|mouth|patch|lid|pupil|tongue/.test(name)&&!isFur(n)){const b=bounds(n),c=b.getCenter(new T.Vector3()),s=b.getSize(new T.Vector3());if(s.length()<.5)bare.push([c,s.multiplyScalar(.62).addScalar(.008),/nose/.test(name)]);}}
    if(box.isEmpty())continue;
    const headY=box.min.y+(box.max.y-box.min.y)*.62,noseAt=bare.find(b=>b[2])?.[0]??new T.Vector3(0,headY+.12,box.max.z);
    // Clothes, as a grid of occupied 2 cm cells: hair under a sleeve stays under it.
    const CELL=.02,worn=new Set(),key=(x,y,z)=>`${Math.floor(x/CELL)},${Math.floor(y/CELL)},${Math.floor(z/CELL)}`,a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
    for(const n of nodes)if(!isFur(n)&&!/iris|eye|nose|mouth|lid|pupil|tongue|whisker|ear/.test(`${n.parent?.name} ${n.material.name}`)){
      const m=restOf(n),at=n.geometry.attributes.position,ix=n.geometry.index,count=ix?ix.count:at.count;
      for(let t=0;t<count;t+=3){[a,b,c].forEach((v,k)=>v.fromBufferAttribute(at,ix?ix.getX(t+k):t+k).applyMatrix4(m));
        const steps=Math.min(24,Math.ceil(Math.max(a.distanceTo(b),b.distanceTo(c),c.distanceTo(a))/CELL*1.5));
        for(let i=0;i<=steps;i++)for(let j=0;j<=steps-i;j++){const u=i/Math.max(1,steps),v=j/Math.max(1,steps),w=1-u-v;worn.add(key(a.x*w+b.x*u+c.x*v,a.y*w+b.y*u+c.y*v,a.z*w+b.z*u+c.z*v));}}}
    const covered=(p,n)=>[.006,.022,.04,.06].some(d=>worn.has(key(p.x+n.x*d,p.y+n.y*d,p.z+n.z*d)));
    const skip=(p,n)=>covered(p,n)||bare.some(([c,s])=>((p.x-c.x)/s.x)**2+((p.y-c.y)/s.y)**2+((p.z-c.z)/s.z)**2<1);
    for(const mesh of nodes)if(isFur(mesh))parts.push({mesh,base:mesh.material,rest:restOf(mesh),nose:noseAt,headY,bare:skip,locks:null,length:cat===ronin||mesh.userData.fineFur?RONIN_LENGTH:1,limb:isLimb(mesh)});
  }
  function child(part,geometry,material){const {mesh}=part,m=mesh.isSkinnedMesh?new T.SkinnedMesh(geometry,material):new T.Mesh(geometry,material);
    m.name='cat_fur';m.castShadow=false;m.receiveShadow=mesh.receiveShadow;m.frustumCulled=mesh.frustumCulled;if(m.isSkinnedMesh)m.bind(mesh.skeleton,mesh.bindMatrix);mesh.add(m);made.push(m);
    mesh.userData.face?.adopt(mesh,geometry);}  // hair on a face goes where the face goes (face.js)
  return {
    kinds:CAT_FUR,get kind(){return kind;},get parts(){return parts.length;},
    /** Extra triangles the fur draws over the bare bodies (all cats). */
    get triangles(){return made.reduce((s,m)=>s+(m.geometry.index?m.geometry.index.count:m.geometry.attributes.position.count)/3,0);},
    set(next){
      if(!CAT_FUR.includes(next))throw new Error(`No cat fur ${next}; try ${CAT_FUR.join(', ')}`);
      for(const m of made){m.removeFromParent();m.material.dispose();}made=[];
      for(const p of parts){if(p.mesh.material!==p.base)p.mesh.material.dispose();p.mesh.material=p.base;}
      for(const shell of own)shell.visible=next==='';
      kind=next;if(!kind)return;
      for(const part of parts){
        part.mesh.material=furMaterial(part.base,part,false,part.limb);if(part.limb)continue;
        const g=part.locks??=scatterLocks(part.mesh.geometry,part.rest,{density:LOCKS.density,length:LOCKS.length*part.length,bare:part.bare,nose:part.nose,headY:part.headY});
        if(g.userData.locks)child(part,g,furMaterial(part.base,part,true));
      }
    },
  };
}
