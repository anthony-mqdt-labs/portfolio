import * as T from '../vendor/three.module.min.js';
import {boughSprays,boughUV,needleTone,sprayContours} from '../../../shared/geometry/tree-design/redwood-sprays.js';
import {treeMaterial} from './tree-material.js';

const MAX_CARDS=12,PREWARM_RADIUS=11,DRAW_RADIUS=7,FADE_MS=220;
const EMPTY={visibleBoughs:0,preparedBoughs:0,triangles:0};

// Each LOD 1 spray card has three strips (six contiguous triangles). Its
// existing fitted vertices/UVs define exactly the surface under the texture.
export function prepareClimbNeedles(geometry,recipe){
  const {index,attributes}=geometry,cards=[];
  const ids=new Float32Array(attributes.position.count);
  for(let at=0;at<index.count;){
    if(attributes.leafKind.getX(index.getX(at))!==2){at+=3;continue;}
    const faces=Array.from(index.array.subarray(at,at+18));
    const vertices=[...new Set(faces)];
    if(vertices.length!==8||faces.length!==18||vertices.some(id=>ids[id]||attributes.leafKind.getX(id)!==2)){
      throw Error('Expected a six-triangle forest spray carrier');
    }
    const points=vertices.map(id=>new T.Vector3().fromBufferAttribute(attributes.position,id));
    const uv=vertices.map(id=>new T.Vector2().fromBufferAttribute(attributes.uv,id));
    const tileX=Math.floor(uv.reduce((sum,p)=>sum+p.x,0)/2);
    const tileY=Math.floor(uv.reduce((sum,p)=>sum+p.y,0)/2);
    const variant=tileX+4*tileY-8;
    if(variant<0||variant>=8)throw Error('Expected a forest bough atlas tile');
    const card={id:cards.length+1,variant,points,
      uv:uv.map(p=>p.multiplyScalar(4).sub(new T.Vector2(tileX,tileY))),
      normals:vertices.map(id=>new T.Vector3().fromBufferAttribute(attributes.normal,id)),
      ao:attributes.canopyAO.getX(vertices[0]),faces:faces.map(id=>vertices.indexOf(id)),
      bound:new T.Box3().setFromPoints(points).getBoundingSphere(new T.Sphere())};
    cards.push(card);
    for(const id of vertices)ids[id]=card.id;
    at+=18;
  }
  geometry.setAttribute('needleCard',new T.BufferAttribute(ids,1));
  const pixels=new Uint8Array(cards.length+1);
  const mask=new T.DataTexture(pixels,pixels.length,1,T.RedFormat);
  mask.needsUpdate=true;
  const shared={mask:{value:mask},maskSize:{value:pixels.length},enabled:{value:0},origin:{value:new T.Vector3()}};
  return {cards,pixels,mask,recipe,palette:geometry.userData.treePalette,
    carrier:{...shared,detail:false},detail:{...shared,detail:true},
    dispose(){mask.dispose();}};
}

function surface(card,u,v){
  const sample=new T.Vector2(u,v),weights=new T.Vector3();
  for(let i=0;i<card.faces.length;i+=3){
    const [a,b,c]=card.faces.slice(i,i+3);
    const [p,q,r]=[card.uv[a],card.uv[b],card.uv[c]];
    const det=(q.y-r.y)*(p.x-r.x)+(r.x-q.x)*(p.y-r.y);
    const x=((q.y-r.y)*(sample.x-r.x)+(r.x-q.x)*(sample.y-r.y))/det;
    const y=((r.y-p.y)*(sample.x-r.x)+(p.x-r.x)*(sample.y-r.y))/det;
    weights.set(x,y,1-x-y);
    if(Math.min(weights.x,weights.y,weights.z)<-.002)continue;
    const blend=points=>points[a].clone().multiplyScalar(weights.x).addScaledVector(points[b],weights.y).addScaledVector(points[c],weights.z);
    return {position:blend(card.points),normal:blend(card.normals).normalize()};
  }
  return null;
}

export function buildClimbNeedleCard(card,{palette,recipe}){
  const position=[],normal=[],color=[],indices=[];
  for(const spray of boughSprays(card.variant)){
    const {leaves,stem}=sprayContours(spray.variant,recipe.leafProfile);
    const stemOutline=[[stem(0)-.004,0],[stem(0)+.004,0],[stem(.97)+.003,.97],[stem(.97)-.003,.97]];
    for(const [index,leaf] of [...leaves,stemOutline].entries()){
      const isNeedle=index<leaves.length;
      const samples=leaf.map(uv=>surface(card,...boughUV(spray,uv)));
      if(samples.some(hit=>!hit))continue;
      const base=position.length/3;
      const fold=isNeedle?samples[0].position.distanceTo(samples[2].position)*.035:0;
      const tone=isNeedle?needleTone(spray.variant,index,leaves.length):2;
      for(const [corner,{position:p,normal:n}] of samples.entries()){
        if(corner===0||corner===2)p.addScaledVector(n,fold);
        position.push(...p);normal.push(...n);
        color.push(...palette[tone-1]);
      }
      indices.push(base,base+1,base+2,base,base+2,base+3);
    }
  }
  const geometry=new T.BufferGeometry();
  for(const [name,data] of Object.entries({position,normal,color}))geometry.setAttribute(name,new T.Float32BufferAttribute(data,3));
  const count=position.length/3;
  for(const [name,value] of Object.entries({leafKind:1,canopyAO:card.ao,needleCard:card.id})){
    geometry.setAttribute(name,new T.Float32BufferAttribute(new Float32Array(count).fill(value),1));
  }
  const interval=new Float32Array(count*2);
  for(let i=1;i<interval.length;i+=2)interval[i]=1;
  geometry.setAttribute('forestInterval',new T.Float32BufferAttribute(interval,2));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(count*2),2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

export function createClimbNeedleView(parent,renderer=null){
  const group=new T.Group();
  group.name='Climbing needle detail';
  group.matrixAutoUpdate=false;
  parent.add(group);
  const warmScene=renderer?.isWebGLRenderer?new T.Scene():null;
  let warmTarget;
  const cache=new Map(),frustum=new T.Frustum(),viewProjection=new T.Matrix4(),sphere=new T.Sphere();
  let active,material;
  function clear(){
    if(!active)return;
    active.detail.carrier.enabled.value=0;
    active.detail.pixels.fill(0);
    active.detail.mask.needsUpdate=true;
    for(const {mesh} of cache.values())mesh.geometry.dispose();
    cache.clear();
    group.clear();
    material.dispose();
    material.studioMaskMaterial?.dispose();
    active=null;
  }
  function warmGpu(camera,meshes){
    if(!warmScene||!meshes.length)return;
    warmTarget??=new T.WebGLRenderTarget(4,4);
    for(const mesh of meshes){
      const upload=new T.Mesh(mesh.geometry,mesh.material);
      upload.frustumCulled=false;
      warmScene.add(upload);
    }
    const target=renderer.getRenderTarget();
    try{
      renderer.setRenderTarget(warmTarget);
      renderer.render(warmScene,camera);
    }finally{
      renderer.setRenderTarget(target);
      warmScene.clear();
    }
  }
  function update(camera,anchor,next){
    if(next!==active){
      clear();
      if(!next?.detail)return EMPTY;
      active=next;
      group.matrix.copy(next.item.matrix);
      group.matrixWorldNeedsUpdate=true;
      next.detail.carrier.origin.value.setFromMatrixPosition(group.matrix);
      next.detail.carrier.enabled.value=1;
      material=treeMaterial(next.detail.recipe,{needleSwap:next.detail.detail});
    }
    if(!active)return EMPTY;
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const {detail,item}=active,ranked=[];
    for(const card of detail.cards){
      sphere.copy(card.bound).applyMatrix4(item.matrix);
      const distanceSquared=Math.min(camera.position.distanceToSquared(sphere.center),anchor.distanceToSquared(sphere.center));
      if(distanceSquared>(PREWARM_RADIUS+sphere.radius)**2)continue;
      const distance=Math.sqrt(distanceSquared)-sphere.radius;
      const visible=distance<DRAW_RADIUS&&frustum.intersectsSphere(sphere);
      ranked.push({card,distance,visible});
    }
    ranked.sort((a,b)=>a.distance-b.distance);
    const visible=ranked.filter(r=>r.visible).slice(0,MAX_CARDS);
    const warm=ranked.filter(r=>!r.visible).slice(0,MAX_CARDS);
    const keep=new Set([...visible,...warm].map(r=>r.card.id));
    const now=performance.now();
    let changed=false,triangles=0,drawn=0;
    const newMeshes=[];
    for(const [id,entry] of cache){
      if(keep.has(id))continue;
      entry.mesh.geometry.dispose();
      group.remove(entry.mesh);
      cache.delete(id);
      if(detail.pixels[id]){detail.pixels[id]=0;changed=true;}
    }
    // Only a small number of new cards are built per update. Warm cached cards
    // can reveal immediately as the camera turns, while the carrier still fades.
    const baseReady=item.previous===0&&(item.from??-1)<0;
    for(const {card,visible:inView} of [...visible,...warm]){
      const show=inView&&baseReady;
      let entry=cache.get(card.id);
      if(!entry){
        if(newMeshes.length>=2)continue;
        const geometry=buildClimbNeedleCard(card,detail),mesh=new T.Mesh(geometry,material);
        mesh.visible=false;
        group.add(mesh);
        entry={mesh,shownAt:null};
        cache.set(card.id,entry);
        newMeshes.push(mesh);
      }
      if(show&&entry.shownAt===null)entry.shownAt=now;
      if(!show)entry.shownAt=null;
      const alpha=show?Math.min(255,Math.round(255*(now-entry.shownAt)/FADE_MS)):0;
      if(detail.pixels[card.id]!==alpha){detail.pixels[card.id]=alpha;changed=true;}
      entry.mesh.visible=alpha>0;
      if(entry.mesh.visible){drawn++;triangles+=entry.mesh.geometry.index.count/3;}
    }
    if(changed)detail.mask.needsUpdate=true;
    warmGpu(camera,newMeshes);
    return {visibleBoughs:drawn,preparedBoughs:cache.size,triangles};
  }
  return {update,dispose(){clear();warmTarget?.dispose();}};
}
