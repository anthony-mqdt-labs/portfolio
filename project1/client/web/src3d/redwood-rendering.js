/** Adopted studio plan with fixed core silhouettes and bounded visible work.
 * Indexed sources are shared per species/stage/tile. The fitted spatial
 * representation casts stable shadows independent of beauty allocation. */
import * as T from '../vendor/three.module.min.js';
import {mergePrimitives} from './glb.js';
import {instanceMatrix} from './world.js';
import {style} from './style.js';
import {treeLightingKey} from './tree-surface.js';
import {treeMaterial} from './tree-material.js';
import {bakeBoughCards} from './tree-cards.js';
import {bakeCards} from './tree-impostors.js';
import {bakeOctahedralImpostor} from './octahedral-impostor.js';
import {bakeTreeSlices} from './tree-slices.js';
import {paletteOverride} from '../../../shared/geometry/tree-design/forest-palette.js';
import {fitCrown} from '../../../shared/geometry/tree-design/fit-crown.js';
import {fitForestCrown} from '../../../shared/geometry/tree-design/forest-sprays.js';
import {prepareClimbNeedles,createClimbNeedleView} from './climb-needles.js';
import {remodelNearTree,WILD,VILLAGE} from './near-tree.js';
import {retainWood} from '../../../shared/geometry/tree-design/card-clusters.js';
import {TREE_BUDGETS,PROMOTED_TREE_BUDGETS,TREE_IMPOSTOR_PX,allocateTreeLods,treeTransitionDraws,treeBudgetsForQuality,treeTransitionBudgets} from './tree-budget.js';

const triangles=g=>(g.index?.count??g.attributes.position.count)/3;
const lightKey=()=>style.sun.value.toArray().map(v=>v.toFixed(4)).join(',')+','+treeLightingKey();
const crownPrimitive=p=>/foliage|branch_bark/.test(p.materialName);
export const retainedVillagePrimitive=p=>!crownPrimitive(p);
function boundsOf(primitives){const box=new T.Box3();for(const p of primitives)box.union(p.geometry.boundingBox.clone().applyMatrix4(p.local));return box;}

// Seen from above the stand left the ground showing between crowns. The core's
// crown reach (collision reads it, as a soft 90th-percentile hull) stays as
// authored; only the drawn feral foliage spreads sideways about the bole.
// The village giants' source crown is a narrow 24 m cone on a 93 m tree, which
// read as bare spires over the dwellings. Their crown starts above the top
// dwelling (54 m), so it spreads wider sideways without enclosing a room.
export const CROWN_SPREAD=1.28,VILLAGE_CROWN_SPREAD=1.8;
// Village crowns are reshaped like an old giant's, after fitting:
// - taper: the upper crown widens toward the base width (x(1+taper) at the
//   top), saturating so no limb passes the footprint's reach;
// - droop: nothing within the dwelling radius moves, then the drop grows with
//   the square of reach and is strongest on the lowest limbs. Top dwelling
//   roofs end about 11 m from the axis at 53 m.
export const VILLAGE_DROOP={clearM:12,dropM:16,taper:1.6};
function shapeVillageCrown({positions:p,normals:n},bounds,{clearM,dropM,taper}=VILLAGE_DROOP){
  const R=Math.max(...[0,2].flatMap(a=>[-bounds.min[a],bounds.max[a]])),y0=bounds.min[1],height=bounds.max[1]-y0;
  const map=(x,y,z)=>{
    const h=Math.min(1,Math.max(0,(y-y0)/height)),m=1+taper*h,r=Math.hypot(x,z),g=m/(1+(m-1)*Math.min(1,r/R)),r1=r*g;
    const u=Math.max(0,r1-clearM)/(R-clearM),low=.35+.65*(1-h);
    return [x*g,y-dropM*u*u*low,z*g];
  };
  const e=.01,d=(x,y,z,dx,dy,dz)=>{const a=map(x+dx,y+dy,z+dz),b=map(x-dx,y-dy,z-dz);return [(a[0]-b[0])/(2*e),(a[1]-b[1])/(2*e),(a[2]-b[2])/(2*e)];};
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  for(let i=0;i<p.length;i+=3){
    const [x,y,z]=[p[i],p[i+1],p[i+2]];
    // Normals by the cofactor of the map's Jacobian (inverse transpose up to scale).
    const cx=d(x,y,z,e,0,0),cy=d(x,y,z,0,e,0),cz=d(x,y,z,0,0,e),A=cross(cy,cz),B=cross(cz,cx),C=cross(cx,cy);
    const v=[0,1,2].map(a=>n[i]*A[a]+n[i+1]*B[a]+n[i+2]*C[a]),l=Math.hypot(...v)||1;
    for(let a=0;a<3;a++)n[i+a]=v[a]/l;
    const q=map(x,y,z);p[i]=q[0];p[i+1]=q[1];p[i+2]=q[2];
  }
  return {positions:p,normals:n};
}
const TALLEST_TREE_M=70;
const spreadBounds=(box,spread)=>{const min=box.min.toArray(),max=box.max.toArray();for(const a of [0,2]){min[a]*=spread;max[a]*=spread;}return {min,max};};
/** Browser capture policy. The shared plan still owns source geometry/recipes;
 * GPU representation, texture resolution and budgets belong to this client. */
export function browserTreeStages(stages,kind){
  const fir=kind==='fir';
  // Fill out the simplified sprays from the side. From above the existing
  // mesh already has enough cover, but the horizontal atlas slabs need gaps.
  const mid=kind==='pine'?stages[1]:{...stages[1],recipe:{...stages[1].recipe,spraySideCutoff:fir?.28:.29}};
  const spatial={...stages[2],representation:'slices',cards:{
    layers:12,resolution:fir?256:128,alphaCutoff:fir?.1:.22,
    sideAlphaCutoff:(kind==='giant'||kind==='redwood')?.16:undefined,
    sideAlphaRange:fir?[.025,.24]:undefined,
    topAlphaCutoff:fir?.32:kind==='pine'?.36:.4,woodTriangles:700,
  }};
  return [stages[0],mid,spatial,{...spatial,lod:3}];
}
const HALF_SLICE_WOOD={giant:317,redwood:291,pine:347,fir:310,village:300};
// An upper-hemisphere atlas can extrapolate a few degrees around the
// horizon. Keep spatial coverage when the eye sees appreciable underside.
const MIN_IMPOSTOR_ELEVATION_Y=-.17;
// Fir sprays average to little alpha in the far picture. This fills it to the cover of the sliced stage before it
// (measured in the scene over 1,000-1,600 far firs a view; a wider range thins them, a narrower one fattens them).
const FAR_FIR_ALPHA=[.04,.35];
export function climbTreeStages(stages,kind){
  const [,mid,spatial,far]=browserTreeStages(stages,kind);
  const cards={...spatial.cards,layers:6,woodTriangles:HALF_SLICE_WOOD[kind]};
  return [{...mid,lod:0},{...spatial,lod:1,cards},{...far,lod:2,cards},{...mid,lod:3,representation:'octahedral',alphaRange:kind==='fir'?FAR_FIR_ALPHA:undefined}];
}

/** Retain every spray and the rooted bole; spend remaining faces on complete
 * branch components so simplification cannot leave open tubes or half cards. */
export function halveTreeMesh(geometry,boleIndices){
  const indices=geometry.index.array,leaf=geometry.attributes.leafKind,wood=[],sprays=[];
  for(let i=boleIndices;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    (leaf.getX(a)>0||leaf.getX(b)>0||leaf.getX(c)>0?sprays:wood).push(a,b,c);
  }
  const budget=Math.floor(indices.length/6)-(boleIndices+sprays.length)/3;
  const remaining=budget>0?retainWood(geometry.attributes.position.array,wood,budget).indices:[];
  geometry.setIndex([...indices.subarray(0,boleIndices),...remaining,...sprays]);
  return geometry;
}
export function fittedTreeGeometry(source,crown,stage,village=false,taper=.78,retainedBoleIndexCount=Infinity,override=undefined) {
  const box=boundsOf(source.primitives.filter(p=>/foliage/.test(p.materialName)));
  // Crown primitives share one vertex buffer as authored, but each owns its own once
  // meshopt-packed. Fit every distinct buffer once, end to end (the fit is per vertex
  // against the bounds of all of them), and index each primitive into its own.
  const crownGeometries=[...new Map(crown.primitives.map(p=>[p.geometry.attributes.position.array,p.geometry])).values()];
  const crownBase=new Map();let crownCount=0;
  for(const g of crownGeometries){crownBase.set(g.attributes.position.array,crownCount);crownCount+=g.attributes.position.count;}
  const joined=name=>{const out=new Float32Array(crownCount*3);for(const g of crownGeometries)out.set(g.attributes[name].array,crownBase.get(g.attributes.position.array)*3);return out;};
  const fit=stage.recipe.architecture==='feral'?fitForestCrown:fitCrown;
  const feral=stage.recipe.architecture==='feral',bounds=spreadBounds(box,village?VILLAGE_CROWN_SPREAD:CROWN_SPREAD);
  let fitted=fit(joined('position'),joined('normal'),...(feral?[bounds,[0,0],crown.extras?.fitBounds]:[stage.recipe,{min:box.min.toArray(),max:box.max.toArray()},taper]));
  if(village&&feral)fitted=shapeVillageCrown(fitted,bounds);
  const solids=village?(stage.includeBole?source.primitives.filter(p=>p.materialName==='redwood_bark'):[]):source.primitives.filter(p=>!/foliage/.test(p.materialName));
  const solidVertices=solids.reduce((n,p)=>n+p.geometry.attributes.position.count,0),count=solidVertices+crownCount;
  const position=new Float32Array(count*3),normal=new Float32Array(count*3),color=new Float32Array(count*3),uv=new Float32Array(count*2),leaf=new Uint8Array(count),ao=new Uint8Array(count).fill(255),indices=[];
  const vector=new T.Vector3(),normalMatrix=new T.Matrix3();let offset=0;
  for(const primitive of solids){
    const g=primitive.geometry,p=g.attributes.position,n=g.attributes.normal,tint=g.attributes.color;
    normalMatrix.getNormalMatrix(primitive.local);
    const factor=primitive.baseColorFactor;
    for(let i=0;i<p.count;i++){
      vector.fromBufferAttribute(p,i).applyMatrix4(primitive.local).toArray(position,(offset+i)*3);
      vector.fromBufferAttribute(n,i).applyNormalMatrix(normalMatrix).toArray(normal,(offset+i)*3);
      if(g.attributes.uv){uv[(offset+i)*2]=g.attributes.uv.getX(i);uv[(offset+i)*2+1]=g.attributes.uv.getY(i);}
      for(let a=0;a<3;a++)color[(offset+i)*3+a]=factor[a]*(tint?tint.getComponent(i,a):1);
    }
    for(let i=0;i<Math.min(g.index?.count??p.count,retainedBoleIndexCount);i++)indices.push(offset+(g.index?g.index.getX(i):i));offset+=p.count;
  }
  position.set(fitted.positions,offset*3);normal.set(fitted.normals,offset*3);
  for(const g of crownGeometries){const at=offset+crownBase.get(g.attributes.position.array),{uv:uvs,color:tint}=g.attributes;
    for(let i=0;i<g.attributes.position.count;i++){uv[(at+i)*2]=uvs.getX(i);uv[(at+i)*2+1]=uvs.getY(i);ao[at+i]=Math.round(tint.getW(i)*255);}
  }
  for(const p of crown.primitives){const g=p.geometry,tint=g.attributes.color,at=offset+crownBase.get(g.attributes.position.array),foliage=/foliage/.test(p.materialName),tone=p.materialName.match(/foliage_(dark|mid|new)/)?.[1];
    // The core's original material values are the palette authority for each
    // species, including the separately authored occupied village trees.
    const palette=(tone&&override?.[tone])||source.primitives.find(s=>tone?s.materialName.endsWith('foliage_'+tone):/^(redwood|conifer)_bark$/.test(s.materialName))?.baseColorFactor;
    if(!palette)throw new Error('Missing original redwood palette: '+p.materialName);
    for(let i=0;i<g.index.count;i++){const id=g.index.getX(i);indices.push(at+id);if(foliage)leaf[at+id]=p.materialName.includes('spray')?2:1;
      for(let a=0;a<3;a++)color[(at+id)*3+a]=palette[a]*tint.getComponent(id,a);}}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(position,3));g.setAttribute('normal',new T.BufferAttribute(normal,3));
  g.setAttribute('color',new T.BufferAttribute(color,3));g.setAttribute('uv',new T.BufferAttribute(uv,2));g.setAttribute('leafKind',new T.BufferAttribute(leaf,1));g.setAttribute('canopyAO',new T.BufferAttribute(ao,1,true));g.setIndex(indices);
  g.userData.treePalette=['dark','mid','new'].map(tone=>override?.[tone]??source.primitives.find(p=>p.materialName.endsWith('foliage_'+tone)).baseColorFactor.slice(0,3));
  g.computeBoundingBox();g.computeBoundingSphere();return g;
}
/** Fit three cross sections and a tip to the rooted wood already in LOD 2.
 * The lowest section includes the flare and keeps the original support height. */
function farBole(position,faces,sides){
 const bounds=new T.Box3(),point=new T.Vector3();
 for(const id of faces)bounds.expandByPoint(point.fromBufferAttribute(position,id));
 const {min,max}=bounds,positions=[],indices=[];
 for(const fraction of [0,.07,.52]){
  const y=T.MathUtils.lerp(min.y,max.y,fraction),section=new T.Box2();
  for(let i=0;i<faces.length;i+=3){
   for(let edge=0;edge<3;edge++){
    const a=faces[i+edge],b=faces[i+(edge+1)%3],ay=position.getY(a),by=position.getY(b);
    if(y<Math.min(ay,by)||y>Math.max(ay,by))continue;
    const t=ay===by?0:(y-ay)/(by-ay);
    section.expandByPoint(new T.Vector2(T.MathUtils.lerp(position.getX(a),position.getX(b),t),T.MathUtils.lerp(position.getZ(a),position.getZ(b),t)));
   }
  }
  const centre=section.getCenter(new T.Vector2()),radius=section.getSize(new T.Vector2()).multiplyScalar(.5);
  for(let i=0;i<sides;i++){
   const a=i*2*Math.PI/sides;
   positions.push(centre.x+radius.x*Math.cos(a),y,centre.y+radius.y*Math.sin(a));
  }
 }
 const tip=faces.find(id=>position.getY(id)===max.y);
 point.fromBufferAttribute(position,tip).toArray(positions,positions.length);
 for(let i=0;i<sides;i++){
  const next=(i+1)%sides;
  for(const ring of [0,sides]){
   const a=ring+i,b=ring+next;
   indices.push(a,a+sides,b,b,a+sides,b+sides);
  }
  indices.push(2*sides+i,3*sides,2*sides+next);
 }
 for(let i=1;i<sides-1;i++)indices.push(0,i,i+1);
 const bole=new T.BufferGeometry();
 bole.setAttribute('position',new T.Float32BufferAttribute(positions,3));bole.setIndex(indices);bole.computeVertexNormals();
 return bole;
}

/** The far draw keeps every indexed slice face in its original order. Its wood
 * is a continuous low-poly bole, with the full fitted wood kept for shadows. */
export function farStageGeometry(geometry,{bole=true,sides=8}={}){
 const {position,sliceTile,color}=geometry.attributes,index=geometry.index,cards=[],wood=[];
 const vertex=i=>index?index.getX(i):i;
 for(let i=0;i<(index?.count??position.count);i+=3){
  const a=vertex(i),b=vertex(i+1),c=vertex(i+2);
  (sliceTile.getX(a)>=0?cards:wood).push(a,b,c);
 }
 const vertices=[...new Set(cards)],remap=new Map(vertices.map((id,i)=>[id,i]));
 const stem=bole&&wood.length?farBole(position,wood,sides):null;
 const far=new T.BufferGeometry();
 for(const [name,attribute]of Object.entries(geometry.attributes)){
  const values=[];
  for(const id of vertices)for(let i=0;i<attribute.itemSize;i++)values.push(attribute.getComponent(id,i));
  if(stem){
   const stemAttribute=stem.getAttribute(name);
   for(let id=0;id<stem.attributes.position.count;id++)for(let i=0;i<attribute.itemSize;i++){
    values.push(stemAttribute?stemAttribute.getComponent(id,i):name==='color'?color.getComponent(wood[0],i):name==='uv'?0:-1);
   }
  }
  far.setAttribute(name,new T.Float32BufferAttribute(values,attribute.itemSize));
 }
 far.setIndex([...cards.map(id=>remap.get(id)),...(stem?Array.from(stem.index.array,id=>id+vertices.length):[])]);
 far.computeBoundingBox();far.computeBoundingSphere();stem?.dispose();
 return far;
}

/** Discard decoded generator prototypes after fitting. Render geometry owns
 * independent buffers; shared atlas textures stay alive on its materials. */
export function releaseCrownSources(assets,plan){
  const paths=new Set([...plan.stages,...Object.values(plan.profiles??{}).flatMap(p=>p.stages)].map(s=>s.asset)),buffers=new Set();
  for(const path of paths){if(plan.targets[path])continue;const asset=assets[path];if(!asset)continue;
    for(const p of asset.primitives){for(const a of Object.values(p.geometry.attributes))buffers.add(a.array.buffer);if(p.geometry.index)buffers.add(p.geometry.index.array.buffer);p.geometry.dispose();}
    delete assets[path];
  }
  return [...buffers].reduce((sum,b)=>sum+b.byteLength,0);
}
function batchGeometry(base,count){
  const g=new T.BufferGeometry();g.setIndex(base.index);for(const [name,a]of Object.entries(base.attributes))g.setAttribute(name,a);
  g.boundingBox=base.boundingBox;g.boundingSphere=base.boundingSphere;
  if(base.userData.treePalette)g.userData.treePalette=base.userData.treePalette;
  g.setAttribute('forestInterval',new T.InstancedBufferAttribute(new Float32Array(count*2),2).setUsage(T.DynamicDrawUsage));return g;
}
export function buildAdoptedRedwoods(placement,assets,renderer,plan,options={}) {
  const group=new T.Group();group.name='studio_redwoods';
  const distantShadowGroup=new T.Group(),distantShadowBounds=new T.Box3();
  const types=new Map(),batches=[],pools=[],beautyMeshes=[],records=[],kits=[],bases=[],materials=[],shapeCache=new Map(),shadowCrowns=new Map();
  const climbOnly=!!options.climbOnly,farthest=3,firstFrozenStage=climbOnly?2:3,firstPooled=climbOnly?1:2;
  const climbNeedles=climbOnly?createClimbNeedleView(group,renderer):null;
  const climbItems=new Map();
  const defaultBudgets=climbOnly?PROMOTED_TREE_BUDGETS:TREE_BUDGETS;
  const distantTileCells=options.distantTileCells??12,detachEmpty=options.detachEmpty??false;
  const setCount=(mesh,count)=>{
    mesh.count=count;mesh.visible=count>0;
    if(detachEmpty&&mesh.visible&&!mesh.parent)group.add(mesh);
    if(detachEmpty&&!mesh.visible&&mesh.parent)group.remove(mesh);
  };
  // The transform belongs to the published tree. If it occupies the same
  // slot, the buffer already contains the right matrix, even across freezes.
  const beautyUploads=new WeakMap();
  function writeTree(mesh,index,item,lo,hi){
    let upload=beautyUploads.get(mesh);
    if(!upload){
      upload={ids:new Int32Array(mesh.instanceMatrix.count),matrixFirst:Infinity,matrixLast:-1,fadeFirst:Infinity,fadeLast:-1};
      beautyUploads.set(mesh,upload);
    }
    const id=item.id+1;
    if(upload.ids[index]!==id){
      mesh.setMatrixAt(index,item.matrix);
      upload.ids[index]=id;
      upload.matrixFirst=Math.min(upload.matrixFirst,index);
      upload.matrixLast=index;
    }
    const intervals=mesh.geometry.attributes.forestInterval;
    lo=Math.fround(lo);hi=Math.fround(hi);
    if(intervals.getX(index)!==lo||intervals.getY(index)!==hi){
      intervals.setXY(index,lo,hi);
      upload.fadeFirst=Math.min(upload.fadeFirst,index);
      upload.fadeLast=index;
    }
  }
  function uploadSpan(attribute,first,last){
    if(last<first)return;
    let start=first*attribute.itemSize,end=(last+1)*attribute.itemSize;
    // Preserve edits from selections that have not been consumed by a render.
    for(const pending of attribute.updateRanges){
      start=Math.min(start,pending.start);
      end=Math.max(end,pending.start+pending.count);
    }
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(start,end-start);
    attribute.needsUpdate=true;
  }
  function finishBeauty(mesh,count){
    setCount(mesh,count);
    const upload=beautyUploads.get(mesh);
    if(!upload)return;
    uploadSpan(mesh.instanceMatrix,upload.matrixFirst,upload.matrixLast);
    uploadSpan(mesh.geometry.attributes.forestInterval,upload.fadeFirst,upload.fadeLast);
    upload.matrixFirst=upload.fadeFirst=Infinity;
    upload.matrixLast=upload.fadeLast=-1;
  }
  if(!Number.isInteger(distantTileCells)||distantTileCells<1)throw Error('Distant tree batches require a positive number of selection tiles');
  const stats={trees:0,near:0,mid:0,far:0,tiles:0,shadowProxies:0,shadowRevision:0,lodCounts:Array(farthest+1).fill(0),
    trianglesByLod:Array(farthest+1).fill(0),budgets:[...(options.budgets??defaultBudgets)],costsByAsset:{},capturesByAsset:{},textureBytes:0,culled:0,selectionMs:0,presentation:(plan.design?.name??'studio r'+plan.source.studioRevision)+' / bounded priority detail'};
  const instanceIndex=new Map();
  placement.instances.forEach((tree,index)=>{if(plan.targets[tree.asset]){if(!types.has(tree.asset))types.set(tree.asset,[]);types.get(tree.asset).push(tree);instanceIndex.set(tree,index);stats.trees++;}});
  for(const [path,entries]of types){
    const source=assets[path],village=plan.targets[path]==='village',profile=plan.profiles?.[village?'giant':plan.targets[path]],stages=(options.presentationStages??(climbOnly?climbTreeStages:browserTreeStages))(profile?.stages??plan.stages,plan.targets[path]),shapeKey=village?'village':path;
    let prepared=shapeCache.get(shapeKey);
    if(!prepared){
      const stageCache=new Map();
      let reducedGeometry,boleIndices=0;
      prepared=stages.map(stage=>{
        const halfMesh=climbOnly&&stage.lod===0&&stage.representation==='mesh';
        const key=JSON.stringify([stage.asset,stage.representation,stage.recipe,stage.cards,halfMesh]);
        if(stageCache.has(key))return stageCache.get(key);
        const crown=assets[stage.asset],sprayMap=crown.primitives.find(p=>p.texture)?.texture??null;
        const borrowed=stage.representation==='octahedral';
        const g=borrowed?reducedGeometry:fittedTreeGeometry(source,crown,stage,village,plan.silhouette.taper,plan.silhouette.retainedBoleIndexCount,paletteOverride(plan.targets[path]));
        if(!g)throw new Error('The octahedral LOD requires the reduced LOD 1 geometry');
        if(halfMesh){
          const solids=source.primitives.filter(p=>village?(stage.includeBole&&p.materialName==='redwood_bark'):!/foliage/.test(p.materialName));
          const bole=solids.reduce((n,p)=>n+Math.min(p.geometry.index?.count??p.geometry.attributes.position.count,plan.silhouette.retainedBoleIndexCount),0);
          reducedGeometry=halveTreeMesh(g,bole);boleIndices=bole;
        }
        if(stage.representation==='mesh'){
          const needles=halfMesh?prepareClimbNeedles(g,stage.recipe):null;
          const material=treeMaterial(stage.recipe,{sprayMap,palette:g.userData.treePalette,needleSwap:needles?.carrier});
          // `nearCost: 'source'` counts it as the source tree, so a fair pair puts the same trees at each level.
          // `nearModel: 'trimmed'` is near-tree.js's remodel; far pictures and the climber's needles still come from the source tree.
          // Village crowns have their own rules (VILLAGE) and their own switch (`nearVillage`).
          const near=halfMesh&&options.nearModel==='trimmed'&&(!village||options.nearVillage)?remodelNearTree(g,boleIndices,{profile:stage.recipe.leafProfile,may:village?VILLAGE:WILD}):g;if(near!==g)bases.push(near);
          bases.push(g);materials.push(material);const entry={geometry:near,material,triangles:triangles(options.nearCost==='source'?g:near),needles,sprayMap};stageCache.set(key,entry);return entry;
        }
        const bake=()=>{
          const octSurface=stage.representation==='octahedral'&&options.relitOctahedral!==false;
          const sourceMaterial=treeMaterial(stage.recipe,{sprayMap,palette:g.userData.treePalette,shadowShader:null,capture:true,octSurface});
          let kept=false;
          try{
            if(stage.representation==='octahedral')return bakeOctahedralImpostor(renderer,g,sourceMaterial,octSurface?stage.recipe:null,stage.alphaRange);
            if(stage.representation==='slices'){
              // A relight keeps drawing with this capture material, so the kit owns it from here.
              const sliced=bakeTreeSlices(renderer,g,sourceMaterial,stage.cards),release=sliced.dispose;kept=true;
              sliced.dispose=()=>{release();sourceMaterial.dispose();sourceMaterial.studioMaskMaterial?.dispose();};return sliced;
            }
            if(stage.representation==='lattice')return bakeBoughCards(renderer,g,sourceMaterial,'lattice',stage.cards);
            return bakeCards(renderer,g,sourceMaterial,'multiview',stage.cards);
          }finally{if(!kept){sourceMaterial.dispose();sourceMaterial.studioMaskMaterial?.dispose();}if(!borrowed)g.dispose();}
        };
        const kit=bake();kit.bake=bake;
        const own=kit.dispose;kit.dispose=()=>{kit.target.dispose();kit.geometry.dispose();kit.material.dispose();kit.material.studioMaskMaterial?.dispose();own?.();};
        kits.push(kit);bases.push(kit.geometry);materials.push(kit.material);
        const entry={...kit,triangles:triangles(kit.geometry)};stageCache.set(key,entry);return entry;
      });
      // Keep the same canopy at the 24 px handoff. The occupied village
      // already draws its bole separately at every distance.
      const slimRank=climbOnly?2:3;
      const spatial=prepared[slimRank-1];
      if(prepared[slimRank]===spatial&&spatial.geometry.hasAttribute('sliceTile')){
        const slim=farStageGeometry(spatial.geometry,{bole:!village,sides:climbOnly?4:8});
        bases.push(slim);prepared[slimRank]={...spatial,geometry:slim,triangles:triangles(slim)};
      }
      shapeCache.set(shapeKey,prepared);
    }
    stats.costsByAsset[path]=prepared.map(p=>p.triangles);
    stats.capturesByAsset[path]=prepared.map(p=>p.detail??null);
    const spatial=prepared.find(p=>p.createShadowMaterial);
    // Keep the former caster available for isolated historical beauty controls.
    const shadow=spatial??mergePrimitives(village?source.primitives.filter(crownPrimitive):source.primitives,'opaque');
    const depth=spatial?.createShadowMaterial();
    if(spatial)shadowCrowns.set(path,spatial.crownBounds);
    else {bases.push(shadow.geometry);shadow.material.dispose();}
    if(depth)materials.push(depth);
    const shadowMaterial=new T.MeshBasicMaterial({side:T.DoubleSide,colorWrite:false,depthWrite:false});materials.push(shadowMaterial);
    const sourceBox=boundsOf(source.primitives),visualBox=sourceBox.clone(),tiles=new Map();
    for(const p of prepared)visualBox.union(p.geometry.boundingBox);
    for(const tree of entries){const [x,y]=tree.position_m,key=`${Math.floor(x/128)},${Math.floor(y/128)}`;if(!tiles.has(key))tiles.set(key,[]);tiles.get(key).push(tree);}
    const distant=new Map(),distantKey=tile=>tile.split(',').map(v=>Math.floor(Number(v)/distantTileCells)).join(',');
    for(const [tile,items]of tiles){const key=distantKey(tile);if(!distant.has(key)){const pool={capacity:0,bounds:new T.Sphere(),meshes:[],batches:[],frozen:false,maxHeight:0};distant.set(key,pool);pools.push(pool);}distant.get(key).capacity+=items.length;}
    const make=(base,material,name,count,bounds)=>{const mesh=new T.InstancedMesh(batchGeometry(base,count),material,count);mesh.count=0;mesh.visible=false;mesh.matrixAutoUpdate=false;mesh.matrixWorldAutoUpdate=false;mesh.name=`studio_${name}_${path}`;mesh.boundingSphere=bounds.clone();mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);if(!detachEmpty)group.add(mesh);return mesh;};
    for(const [key,pool]of distant)for(let lod=firstPooled;lod<=farthest;lod++){
      const p=prepared[lod],mesh=make(p.geometry,p.material,`lod${lod}_distant_${key}`,pool.capacity,pool.bounds);mesh.userData.pool=pool;pool.meshes[lod]=mesh;beautyMeshes.push(mesh);
    }
    for(const [tile,entries]of tiles){
      const batch={items:[],meshes:[],proxy:null};const sphere=new T.Sphere();
      for(const tree of entries){
        const matrix=instanceMatrix(tree.position_m,tree.yaw_deg,tree.scale,null,tree.tags?.includes('world_space'));
        const box=sourceBox.clone().applyMatrix4(matrix),visibleBox=visualBox.clone().applyMatrix4(matrix),bound=visibleBox.getBoundingSphere(new T.Sphere());sphere.union(bound);
        const item={id:records.length,trunkId:climbOnly?`${tree.id??instanceIndex.get(tree)}:trunk`:null,matrix,box,bound,visibleBox,height:box.max.y-box.min.y,costs:prepared.map(p=>p.triangles),previous:-1,batch};
        batch.items.push(item);records.push(item);
        if(climbOnly)climbItems.set(item.trunkId,{item,detail:prepared[0].needles});
      }
      sphere.radius*=1.15;
      const pool=distant.get(distantKey(tile));pool.bounds.union(sphere);batch.bounds=sphere.clone();
      for(const item of batch.items)pool.maxHeight=Math.max(pool.maxHeight,item.height);
      batch.pool=pool;pool.batches.push(batch);
      batch.meshes=prepared.map((p,lod)=>{if(lod>=firstPooled)return pool.meshes[lod];const mesh=make(p.geometry,p.material,`lod${lod}_${tile}`,entries.length,sphere);mesh.userData.pool=pool;beautyMeshes.push(mesh);return mesh;});
      batch.proxy=make(shadow.geometry,shadowMaterial,`canopy_shadow_${tile}`,entries.length,sphere);batch.proxy.castShadow=true;
      if(depth)batch.proxy.customDepthMaterial=depth;
      batch.proxy.onBeforeRender=()=>batch.proxy.geometry.setDrawRange(0,0);
      batch.proxy.onAfterRender=batch.proxy.onBeforeShadow=()=>batch.proxy.geometry.setDrawRange(0,Infinity);
      const distantProxy=new T.InstancedMesh(batchGeometry(shadow.geometry,entries.length),shadowMaterial,entries.length);
      distantProxy.name='distant_'+batch.proxy.name;distantProxy.castShadow=true;
      distantProxy.customDepthMaterial=depth;distantProxy.boundingSphere=sphere.clone();
      for(const [index,item] of batch.items.entries()){
        distantProxy.setMatrixAt(index,item.matrix);distantShadowBounds.union(item.visibleBox);
      }
      distantShadowGroup.add(distantProxy);
      batches.push(batch);
    }
    for(const pool of distant.values())for(let lod=firstPooled;lod<=farthest;lod++)pool.meshes[lod].boundingSphere.copy(pool.bounds);
  }
  stats.meanTreeHeightM=records.reduce((sum,item)=>sum+item.height,0)/Math.max(1,records.length);
  stats.tiles=batches.length;stats.drawBatches=beautyMeshes.length;stats.textureBytes=kits.reduce((sum,kit)=>sum+(kit.textureBytes??0),0);stats.relitBytes=kits.reduce((sum,kit)=>sum+(kit.normalUniform?0:kit.textureBytes??0),0);stats.heldBytes=kits.reduce((sum,kit)=>sum+(kit.heldBytes??0),0);let requestedBudgets=[...stats.budgets];let lastKey='',bakedLight=lightKey(),fading=false,lastLive=new Set(),lastVisible=new Set();
  const size=new T.Vector2();
  const noRefill=new Set();
  let ridgeChanged=false,selection=null;
  const frustum=new T.Frustum(),matrix=new T.Matrix4(),lastPosition=new T.Vector3(Infinity,Infinity,Infinity),lastAnchor=lastPosition.clone(),lastDirection=new T.Vector3(),direction=new T.Vector3();
  function updateShadowCasters(lightFrustum){
    // Reject whole tiles before visiting trees in the grown valley. The
    // visual bounds enclose the fitted slices, even in a frozen beauty pool.
    let proxies=0,triangles=0;
    for(const batch of batches){
      const proxy=batch.proxy;
      if(!lightFrustum.intersectsSphere(proxy.boundingSphere)){
        if(proxy.count)setCount(proxy,0);
        continue;
      }
      let count=0;
      for(const item of batch.items)if(lightFrustum.intersectsBox(item.visibleBox))proxy.setMatrixAt(count++,item.matrix);
      setCount(proxy,count);
      if(count)proxy.instanceMatrix.needsUpdate=true;
      proxies+=count;
      triangles+=count*(proxy.geometry.index?.count??proxy.geometry.attributes.position.count)/3;
    }
    stats.shadowProxies=proxies;stats.shadowTriangles=triangles;
  }
  // Ridge culling (ridge-cull.js): a slice of the tiles is tested each update, and when a sweep ends the frozen far
  // pools whose tiles changed are refilled without the hidden ones. A jump restarts the sweep with everything shown.
  let ridge=options.ridge;const sweepFrom=new T.Vector3(Infinity,0,0),sweepDirection=new T.Vector3(),changedPools=new Set();
  const ridgeBounds=new T.Sphere(),resetPools=new Set();
  let cursor=0,lastWalking=false,lastAggressive=false;stats.ridgeHidden=0;
  function cullRidges(eye){
    ridgeChanged=false;
    resetPools.clear();
    if(changedPools.size===0&&!ridge)return noRefill;
    if(!ridge){const done=new Set(changedPools);changedPools.clear();return done;}
    const walking=ridge.walking?.()===true,aggressive=ridge.aggressive(),eyeMove=sweepFrom.distanceToSquared(eye);
    const turned=walking&&direction.dot(sweepDirection)<.97;
    if(walking!==lastWalking||aggressive!==lastAggressive||turned||eyeMove>(walking?16*16:200*200)){
      for(const b of batches)if(b.hidden){b.hidden=false;resetPools.add(b.pool);changedPools.add(b.pool);ridgeChanged=true;}
      cursor=0;sweepFrom.copy(eye);sweepDirection.copy(direction);lastWalking=walking;lastAggressive=aggressive;
    }else if(walking&&cursor===0&&eyeMove<9&&changedPools.size===0)return noRefill;
    const end=Math.min(batches.length,cursor+(options.ridgeSlice??(walking?512:2500)));
    for(;cursor<end;cursor++){
      const b=batches[cursor],c=b.bounds.center,radius=b.bounds.radius;
      // Offscreen batches do not need expensive walking rays. Keep a margin
      // for camera motion during the sweep, and clear stale results in the
      // skipped area so turning into it begins with the trees shown.
      let inView=true;
      if(walking){
        ridgeBounds.center.copy(c);
        ridgeBounds.radius=radius+16+.18*eye.distanceTo(c);
        inView=frustum.intersectsSphere(ridgeBounds);
      }
      const hidden=inView&&(walking&&ridge.hiddenWalking?
        ridge.hiddenWalking(eye,c,radius):ridge.hidden(eye,c.x,c.y+radius,c.z,aggressive));
      if(hidden!==!!b.hidden){b.hidden=hidden;changedPools.add(b.pool);ridgeChanged=true;}
    }
    if(cursor<batches.length)return noRefill;
    if(changedPools.size===0){cursor=0;sweepFrom.copy(eye);return noRefill;}
    cursor=0;sweepFrom.copy(eye);stats.ridgeHidden=batches.reduce((n,b)=>n+(b.hidden?b.items.length:0),0);
    const done=new Set(changedPools);changedPools.clear();return done;
  }
  // The pan down after fast travel (main.js panTreeScale): trees count at panScale of their size on screen, so most
  // take their flat picture, except those within PAN_KEEP_M of where the camera is headed.
  const PAN_KEEP_M=150;let panScale=1;
  // The frozen split is redrawn once the eye has moved a share of its distance to the nearest frozen pool (or 64 m,
  // whichever is more): within half the split's 12% hysteresis no tree can cross it. A flat 64 m redrew all 80k frozen
  // trees every frame of the map's descent, which moves hundreds of metres a frame (2026-12-13).
  // In the pan down after travel trees count at panScale of their size, so the frozen split may lag as much more.
  const FROZEN_REFRESH_SHARE=.06;
  const frozenEye=new T.Vector3(Infinity,0,0);let frozenFov=0,frozenHeight=0,frozenNearM=0;
  function fillFrozen(pool,pixelsPerMetre){
    let spatialCount=0,farCount=0;
    for(const b of pool.batches)if(!b.hidden)for(const item of b.items){
      // Freeze at the existing spatial distance. Resolve the small-card split
      // only when the pool changes visibility or the eye moves materially.
      if(climbOnly){
        const distance=Math.max(1,frozenEye.distanceTo(item.bound.center));
        const threshold=TREE_IMPOSTOR_PX*(item.frozenLod===farthest?1.12:item.frozenLod===firstFrozenStage?.88:1);
        const below=frozenEye.y-item.bound.center.y<MIN_IMPOSTOR_ELEVATION_Y*distance;
        item.frozenLod=below||item.height*pixelsPerMetre>=threshold*distance?firstFrozenStage:farthest;
        if(item.frozenLod===firstFrozenStage){writeTree(pool.meshes[firstFrozenStage],spatialCount++,item,0,1);continue;}
      }
      writeTree(pool.meshes[farthest],farCount++,item,0,1);
    }
    if(climbOnly)finishBeauty(pool.meshes[firstFrozenStage],spatialCount);
    finishBeauty(pool.meshes[farthest],farCount);
  }
  function selectTrees(camera,anchor,climbingTrunkId,refill){
    // Once a pool has only unbudgeted distance stages, keep it out of the
    // ordinary frustum and allocation loop. Refresh its 3/4 split infrequently.
    const projection=2*Math.tan(camera.fov*Math.PI/360),freezeScale=size.y/(projection*20);
    const refreshFrozen=climbOnly&&(frozenEye.distanceTo(camera.position)>Math.max(64,FROZEN_REFRESH_SHARE*frozenNearM)/panScale||Math.abs(frozenFov-camera.fov)>.75||frozenHeight!==size.y);
    if(refreshFrozen){frozenEye.copy(camera.position);frozenFov=camera.fov;frozenHeight=size.y;}
    const frozenPixels=climbOnly?size.y/(2*Math.tan(frozenFov*Math.PI/360)):0;
    const frozenCounts=Array(farthest+1).fill(0),frozenCosts=Array(farthest+1).fill(0);
    let frozenTrees=0,nearestFrozen=Infinity;
    for(const pool of pools){
      const clear=Math.min(camera.position.distanceTo(pool.bounds.center),anchor.distanceTo(pool.bounds.center))-pool.bounds.radius;
      const freezeM=(climbOnly?pool.maxHeight:TALLEST_TREE_M)*freezeScale,freeze=clear>(pool.frozen?freezeM:freezeM+80);
      if(freeze&&!pool.frozen){
        pool.frozen=true;for(let lod=firstPooled;lod<farthest;lod++)setCount(pool.meshes[lod],0);
        for(const b of pool.batches){for(let lod=0;lod<firstPooled;lod++)setCount(b.meshes[lod],0);for(const item of b.items){item.previous=-1;item.from=-1;}}
        fillFrozen(pool,frozenPixels);
      }else if(!freeze&&pool.frozen){
        pool.frozen=false;
        // A pool can re-enter outside the frustum. Clear the retained far
        // draw even when no member is selected on this frame.
        for(let lod=firstFrozenStage;lod<=farthest;lod++)setCount(pool.meshes[lod],0);
      }else if(pool.frozen&&(refill.has(pool)||resetPools.has(pool)||refreshFrozen))fillFrozen(pool,frozenPixels);
      if(pool.frozen)nearestFrozen=Math.min(nearestFrozen,Math.max(0,camera.position.distanceTo(pool.bounds.center)-pool.bounds.radius));
      if(pool.frozen)for(let lod=firstFrozenStage;lod<=farthest;lod++){
        const count=pool.meshes[lod].count;
        frozenTrees+=count;frozenCounts[lod]+=count;frozenCosts[lod]+=count*(pool.batches[0]?.items[0]?.costs[lod]??0);
      }
    }
    frozenNearM=Number.isFinite(nearestFrozen)?nearestFrozen:0;
    const visible=[],selected=new Set();
    for(const b of batches){if(b.pool.frozen||b.hidden||!frustum.intersectsSphere(b.bounds))continue;
      for(const item of b.items)if(frustum.intersectsBox(item.visibleBox)){
        item.climbing=climbOnly&&climbingTrunkId!==null&&item.trunkId===climbingTrunkId;
        item.clearance=Math.min(item.box.distanceToPoint(camera.position),item.box.distanceToPoint(anchor));
        const distance=Math.max(1,camera.position.distanceTo(item.bound.center));
        item.belowImpostor=climbOnly&&camera.position.y-item.bound.center.y<MIN_IMPOSTOR_ELEVATION_Y*distance;
        item.pixels=item.height*size.y/(projection*distance)*(panScale<1&&anchor.distanceTo(item.bound.center)>PAN_KEEP_M?panScale:1);item.priority=item.pixels+800/(1+item.clearance);visible.push(item);selected.add(item);
      }}
    // Only a tree drawn on the previous selection can carry a live fade.
    for(const item of lastVisible)if(!selected.has(item)){item.previous=-1;item.from=-1;}
    lastVisible=selected;
    stats.selectionTime=performance.now();
    return {visible,frozenCounts,frozenCosts,frozenTrees,allocation:allocateTreeLods(visible,requestedBudgets,{promoted:climbOnly})};
  }
  function update(camera,anchor=camera.position,climbingTrunkId=null){
    if(climbNeedles)stats.needleDetail=climbNeedles.update(camera,anchor,climbItems.get(climbingTrunkId));
    camera.getWorldDirection(direction);renderer.getSize(size);
    const key=[camera.fov,camera.aspect,size.y,climbingTrunkId,ridge?.aggressive(),ridge?.walking?.()].join(',');
    const moved=key!==lastKey||lastPosition.distanceToSquared(camera.position)>=.25||
      lastAnchor.distanceToSquared(anchor)>=.25||direction.dot(lastDirection)<=.9999;
    const start=performance.now();
    if(moved||cursor!==0){
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    }
    const refill=moved||cursor!==0?cullRidges(camera.position):noRefill;
    const refresh=moved||refill.size>0||(cursor!==0&&ridgeChanged);
    if(refresh){
      lastKey=key;lastPosition.copy(camera.position);lastAnchor.copy(anchor);lastDirection.copy(direction);
      selection=selectTrees(camera,anchor,climbingTrunkId,refill);
    }else if(!fading)return;
    const {visible,frozenCounts,frozenCosts,frozenTrees,allocation}=selection;
    const now=performance.now();
    stats.budgets=treeTransitionBudgets(visible,requestedBudgets,now);
    const transitions=treeTransitionDraws(allocation,stats.budgets,now,{promoted:climbOnly});
    stats.trianglesByLod=transitions.used.map((used,lod)=>used+frozenCosts[lod]);stats.lodCounts=frozenCounts.slice();stats.frozenTrees=frozenTrees;
    stats.transitioning=transitions.transitioning;fading=stats.transitioning>0||transitions.pending;
    for(const {lod}of allocation.result)stats.lodCounts[lod]++;
    // Only meshes with a draw can need a new upload. Retire the previously
    // active ones that no longer have work; frozen pools remain independent.
    const counts=new Map();
    for(const {tree:item,lod,lo,hi}of transitions.draws){
      const mesh=item.batch.meshes[lod],index=counts.get(mesh)??0;counts.set(mesh,index+1);
      writeTree(mesh,index,item,lo,hi);
    }
    for(const mesh of lastLive)if(!counts.has(mesh)&&!mesh.userData.pool.frozen)setCount(mesh,0);
    for(const [mesh,count] of counts)finishBeauty(mesh,count);
    lastLive=new Set(counts.keys());
    stats.near=stats.lodCounts[0];stats.mid=stats.lodCounts.slice(1,firstFrozenStage).reduce((sum,count)=>sum+count,0);stats.far=stats.lodCounts.slice(firstFrozenStage).reduce((sum,count)=>sum+count,0);stats.culled=records.length-visible.length-frozenTrees;stats.selectionMs=performance.now()-start;
  }
  // Swap a finished atlas into a kit: the old one is freed, the material and shadow capture read the new one.
  const adopt=(kit,target)=>{
    kit.target.dispose();kit.target=target;kit.material.map=target.texture;kit.material.needsUpdate=true;
    if(kit.shadowCapture)kit.shadowCapture.map.value=target.texture;
  };
  let ahead=null;
  const dropAhead=()=>{if(!ahead)return;ahead.steps?.return();for(const target of ahead.ready.values())target.dispose();ahead=null;};
  const rebake=kit=>{
    if(kit.relight){const steps=kit.relight();let step;do step=steps.next();while(!step.done);adopt(kit,step.value);return;}
    const next=kit.bake();kit.target.dispose();kit.target=next.target;
    kit.material.map=next.target.texture;kit.material.needsUpdate=true;
    if(kit.depthUniform)kit.depthUniform.value=next.target.depthTexture;
    if(kit.normalUniform)kit.normalUniform.value=next.target.textures[1];
    if(kit.shadowCapture)kit.shadowCapture.map.value=next.target.texture;
    next.geometry.dispose();next.material.dispose();next.material.studioMaskMaterial?.dispose();
  };
  function makeReviewTree(asset,lod,{climbPreview=false}={}){
    const key=plan.targets[asset]==='village'?'village':asset;
    const stage=shapeCache.get(key)?.[lod];
    if(!stage)return null;
    // Share the prepared geometry inputs and material with the game. The
    // separate instance interval keeps review draws outside forest allocation.
    const geometry=batchGeometry(stage.geometry,1);
    const detail=climbPreview&&stage.needles?prepareClimbNeedles(geometry,stage.needles.recipe):null;
    const material=detail?treeMaterial(detail.recipe,{sprayMap:stage.sprayMap,palette:detail.palette,needleSwap:detail.carrier}):stage.material;
    const mesh=new T.InstancedMesh(geometry,material,1);
    geometry.attributes.forestInterval.setXY(0,0,1);
    return {mesh,detail,needles:stage.needles??null,triangles:triangles(stage.geometry),parts:geometry.userData.parts??stage.geometry.userData.parts??null,height:shapeCache.get(key)[0].geometry.boundingBox.max.y};
  }
  // Each drawn tree's world box as it is drawn (adopted design, not the source model): what decorations fit to.
  const treeBoxes=()=>records.map(r=>r.visibleBox);
  return {group,stats,distantShadowGroup,distantShadowBounds,update,updateShadowCasters,shadowCrowns,makeReviewTree,treeBoxes,
    // For review: off shows every tile again on the next update.
    setRidgeCulling(on){ridge=on?options.ridge:null;if(!on)for(const b of batches)if(b.hidden){b.hidden=false;changedPools.add(b.pool);}cursor=0;sweepFrom.set(Infinity,0,0);lastKey='';},
    setPanScale(scale){if(scale!==panScale){panScale=scale;lastKey='';}},
    setQuality(quality){requestedBudgets=options.budgets??treeBudgetsForQuality(quality,defaultBudgets);stats.quality=quality;lastKey='';},invalidateShadows(){stats.shadowRevision++;lastKey='';},
    rebuildImpostors(direction){
      const key=lightKey();if(direction&&key===bakedLight)return;
      // Without a direction the atlases are lost (graphics reset): so is anything baked ahead.
      if(!direction||ahead?.key!==key)dropAhead();
      for(const kit of kits)if(!direction||!kit.normalUniform){const ready=ahead?.ready.get(kit);if(ready){ahead.ready.delete(kit);adopt(kit,ready);}else rebake(kit);}
      dropAhead();bakedLight=key;stats.shadowRevision++;lastKey='';},
    // The next light's atlases, baked ahead a step (one slab of tiles) a call: underLight(fn) runs fn under that light
    // and restores the scene's. True once they are all ready; rebuildImpostors then swaps them in instead of baking.
    bakeAhead(underLight){
      return underLight(()=>{
        const key=lightKey();if(key===bakedLight)return true;
        if(ahead?.key!==key){dropAhead();ahead={key,ready:new Map(),kit:null,steps:null};}
        const kit=ahead.kit??kits.find(k=>k.relight&&!k.normalUniform&&!ahead.ready.has(k));
        if(!kit)return true;
        if(ahead.kit!==kit){ahead.kit=kit;ahead.steps=kit.relight();}
        const step=ahead.steps.next();
        if(step.done){ahead.ready.set(kit,step.value);ahead.kit=ahead.steps=null;}
        return false;
      });
    },
    dispose(){dropAhead();climbNeedles?.dispose();for(const prepared of shapeCache.values())prepared[0].needles?.dispose();for(const mesh of distantShadowGroup.children)mesh.geometry.dispose();distantShadowGroup.clear();for(const mesh of [...beautyMeshes,...batches.map(b=>b.proxy)])mesh.geometry.dispose();for(const g of bases)g.dispose();for(const m of materials)m.dispose();for(const kit of kits)kit.dispose();group.clear();}};
}
