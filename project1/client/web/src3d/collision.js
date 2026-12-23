/** Collision shapes for the placed world, read from the actual shared geometry:
 * trees as a round trunk and a soft crown, everything else as its own triangles
 * (shared/activities/colliders.js). Reading, not changing, any asset.
 */
import * as T from '../vendor/three.module.min.js';
import {createBranchIndex} from '../../../shared/activities/branches.js';
import {fitForestCrown} from '../../../shared/geometry/tree-design/forest-sprays.js';
import {CROWN_SPREAD} from './redwood-rendering.js';
import {instanceMatrix} from './world.js';
import {createCollisionIndex} from '../../../shared/activities/collision.js';
import {radialProfile,trunkShape,crownShape,meshAsset,meshShape} from '../../../shared/activities/colliders.js';
import {stairRecord} from '../../../shared/activities/stairs.js';
import {grindEdges} from '../../../shared/activities/freeride.js';

// Scene axes (y up, z south) to the core's (x east, y north, z up).
const SCENE_TO_CORE=new T.Matrix4().set(1,0,0,0, 0,0,-1,0, 0,1,0,0, 0,0,0,1);
const foliage=p=>/foliage/.test(p.materialName);

const IDENTITY=new T.Matrix4();

/** Asset-local vertex positions, each primitive's own node transform applied. */
function positions(primitives){
  const out=[],v=new T.Vector3();
  for(const p of primitives){
    const a=p.geometry.attributes.position,plain=p.local.equals(IDENTITY);
    for(let i=0;i<a.count;i++){if(plain)out.push(a.getX(i),a.getY(i),a.getZ(i));else{v.fromBufferAttribute(a,i).applyMatrix4(p.local);out.push(v.x,v.y,v.z);}}
  }
  return out;
}

/** Asset-local triangles, 9 numbers each. */
function triangles(primitives){
  const out=[],v=new T.Vector3();
  for(const p of primitives){
    const a=p.geometry.attributes.position,index=p.geometry.index,n=index?index.count:a.count,plain=p.local.equals(IDENTITY);
    for(let k=0;k<n;k++){const i=index?index.getX(k):k;if(plain)out.push(a.getX(i),a.getY(i),a.getZ(i));else{v.fromBufferAttribute(a,i).applyMatrix4(p.local);out.push(v.x,v.y,v.z);}}
  }
  return out;
}

/** What one asset contributes, measured once and shared by its instances. */
function readAsset(key,asset,freeride,pitch_deg=0){
  const prims=asset.primitives;
  if(key.startsWith('redwood/')){
    // The trunk is the widest bark per 2 m band below the crown (the climb taper);
    // the crown is the 90th-percentile foliage reach per 1 m, so stray sprays do not inflate it.
    const leaves=positions(prims.filter(foliage));let base=Infinity,top= -Infinity;
    for(let i=1;i<leaves.length;i+=3){base=Math.min(base,leaves[i]);top=Math.max(top,leaves[i]);}
    return {trunk:radialProfile(positions(prims.filter(p=>!foliage(p))),{band_m:2,to_h:base}),top_h:base,climb_top_h:top,
      crown:radialProfile(leaves,{band_m:1,percentile:.9})};
  }
  // The tree village (its trees' decks, galleries and stairs, and the skybridges), the trails' footbridges and the
  // moraine boulders (moraine.js) are walked on, not only around.
  const tree=key.startsWith('arboreal/village_tree'),solid=tree?prims.filter(p=>!foliage(p)):prims,walkable=key.startsWith('arboreal/')||key.startsWith('footbridge/')||key==='waterside/river_rock.glb'||key==='waterside/split_rock.glb'||key.startsWith('waterside/drift_log')||key.startsWith('deadfall/');
  const tris=triangles(solid);
  // A leaning tree (world.js instanceMatrix): its shape is tipped here and then placed upright, which floors to stand on need.
  if(pitch_deg){const c=Math.cos(pitch_deg*Math.PI/180),n=Math.sin(pitch_deg*Math.PI/180);for(let k=0;k<tris.length;k+=3){const x=tris[k],y=tris[k+1];tris[k]=x*c-y*n;tris[k+1]=x*n+y*c;}}
  return {crown:tree?radialProfile(positions(prims.filter(foliage)),{band_m:1,percentile:.9}):null,walkable,
    // The fallen trees are modelled finely (39,000 faces): smaller cells, so a step on one reads fewer of them.
    mesh:meshAsset(tris,key.startsWith('deadfall/')?1:2,{floors:walkable}),edges:freeride?grindEdges(tris,freeride):null,boxes:solid.map(p=>({box:p.geometry.boundingBox,matrix:p.local}))};
}

/** `freeride` (freeride.json), when given, also collects every structure's grindable top edges
 * in world coordinates as `grindLines` (generators fly, so not theirs). */
export function buildWorldCollision(placement,assets,treePlan=null,branchData=null,stairData=null,freeride=null){
  const read=new Map(),shapes=[],branchTrees=[],graphs=new Map(),stairs=[],grindLines=[];
  const graphFor=(asset)=>{
    if(graphs.has(asset))return graphs.get(asset);
    const source=branchData?.profiles?.[treePlan?.targets?.[asset]];if(!source)return null;
    const leaves=positions(assets[asset].primitives.filter(foliage)),min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<leaves.length;i+=3)for(let a=0;a<3;a++){min[a]=Math.min(min[a],leaves[i+a]);max[a]=Math.max(max[a],leaves[i+a]);}
    for(const a of [0,2]){min[a]*=CROWN_SPREAD;max[a]*=CROWN_SPREAD;}
    const flat=Float32Array.from(source.branches.flatMap(b=>b.path.flatMap(p=>p.slice(0,3)))),normals=new Float32Array(flat.length);for(let i=1;i<normals.length;i+=3)normals[i]=1;
    const fitted=fitForestCrown(flat,normals,{min,max},[0,0],source.fitBounds).positions,sy=(max[1]-min[1])/(source.fitBounds.max[1]-source.fitBounds.min[1]);let offset=0;
    const graph=source.branches.map(b=>({...b,path:b.path.map(p=>{const q=[...fitted.slice(offset,offset+3),p[3]*sy];offset+=3;return q;})}));const points=graph.flatMap(b=>b.path);graph.stemProfile=source.stemProfile;graph.envelope={reach:Math.max(...points.map(p=>Math.hypot(p[0],p[2])+p[3])),low:Math.min(...points.map(p=>p[1]-p[3])),high:Math.max(...points.map(p=>p[1]+p[3]))};graphs.set(asset,graph);return graph;
  };
  placement.instances.forEach((i,index)=>{
    if(['river','lake','hardstanding'].includes(i.kind))return;
    const shape=i.asset+(i.pitch_deg?'@'+i.pitch_deg:'');
    if(!read.has(shape))read.set(shape,readAsset(i.asset,assets[i.asset],freeride,i.pitch_deg));
    const entry=read.get(shape),id=part=>`${i.id??index}:${part}`,[x,y,z]=i.position_m,scale=i.scale??[1,1,1],s=Math.max(...scale);
    if(entry.trunk){
      const graph=graphFor(i.asset);
      const trunk=trunkShape({id:id('trunk'),x,y,base_z:z,scale:s,profile:entry.trunk,top_h:entry.top_h,climb_top_h:entry.climb_top_h,asset:i.asset,climb_profile:graph?.stemProfile});
      if(graph){const reach=graph.envelope.reach*s;branchTrees.push({id:id('tree'),graph,trunkBox:trunk,matrix:SCENE_TO_CORE.clone().multiply(instanceMatrix(i.position_m,i.yaw_deg,i.scale)).elements,min:[x-reach,y-reach,z+graph.envelope.low*s],max:[x+reach,y+reach,z+graph.envelope.high*s]});}
      shapes.push(trunk,
        crownShape({id:id('crown'),x,y,base_z:z,scale:s,profile:entry.crown}));
      return;
    }
    if(entry.crown?.length)shapes.push(crownShape({id:id('crown'),x,y,base_z:z,scale:s,profile:entry.crown}));
    const kind=i.kind==='blimp'?'generator':i.kind==='boulder'||i.kind==='log'?i.kind:'structure';
    if(scale.every(v=>v===scale[0])){
      const matrix=SCENE_TO_CORE.clone().multiply(instanceMatrix(i.position_m,i.yaw_deg,i.scale)).elements;
      shapes.push(meshShape({id:id('mesh'),asset:entry.mesh,kind,matrix,walkable:entry.walkable}));if(i.leaning)shapes.at(-1).leaning=true;
      if(entry.edges?.length&&kind!=='generator'){const m=matrix,at=(e,k)=>[0,1,2].map(a=>m[a]*e[k]+m[4+a]*e[k+1]+m[8+a]*e[k+2]+m[12+a]);
        for(let k=0;k<entry.edges.length;k+=6)grindLines.push({kind:'edge',id:id('edge'+k/6),points:[at(entry.edges,k),at(entry.edges,k+3)]});}
      const stair=stairData?.assets?.[i.asset.split('/').pop()];
      if(stair&&scale[0]===1)stairs.push(stairRecord({id:id('stair'),data:stair,matrix}));
      return;
    }
    // A stretched instance would turn a sphere into an ellipsoid: keep a box per part.
    entry.boxes.forEach(({box,matrix},k)=>{
      const b=box.clone().applyMatrix4(instanceMatrix(i.position_m,i.yaw_deg,i.scale,matrix));
      shapes.push({id:id(k),min:[b.min.x,-b.max.z,b.min.y],max:[b.max.x,-b.min.z,b.max.y],kind});
    });
  });
  // Trunks for decoration (rope lights wrap the village trunks): each with its species' bark profile [[height, radius], ...] and `scale`.
  const trunks=shapes.filter(s=>s.type==='trunk').map(s=>s.trunk);
  return Object.assign(createCollisionIndex(shapes),{branchesNear:createBranchIndex(branchTrees),stairs,grindLines,trunks});
}
