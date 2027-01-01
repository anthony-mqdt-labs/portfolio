/** Three spatial mesh LODs of the core's river rocks, gravel and drift logs.
 * Distant stones keep volume; transforms and moss stay source-derived.
 */
import * as T from '../vendor/three.module.min.js';
import {mergePrimitives} from './glb.js';
import {clusteredTreeGeometry,treeLodWeights,intervalMaterial} from './forest.js';
import {instanceMatrix} from './world.js';
import {TREE_WOOD_GLSL} from './tree-lighting.js';
export const isRock=record=>/\/(river_rock|split_rock|gravel|drift_log(_rooted)?|fallen_redwood|fallen_limb|hold)\.glb$/.test(record.asset);
/** The fallen trees' trunk shape (shared/geometry/deadfall/build_fallen_tree.py): length, root radius and taper, so the
 * standing redwoods' bark (tree-lighting.js) can be laid along each trunk's own axis. */
const DEADFALL={'deadfall/fallen_redwood.glb':[22,1.3,.5],'deadfall/fallen_limb.glb':[5.5,.24,.5]};
/** Pixel detail for a fallen tree. The trunk wears the standing trees' furrowed red bark, its furrows in relief: the
 * model lies along +x, so the bark sees its position turned upright about the trunk's centre line. The root plate's
 * earth gets crumb, damp patches and fibres. Moss grows over whatever faces the sky, thick on the old trunk and thin
 * on the fresh earth. Pale parts (heartwood, fungi) keep their own colour. Instances turn about the vertical only, so
 * the model's up is the world's. */
function deadfallBark(material,[length,radius,taper]){
 const original=material.onBeforeCompile;
 material.onBeforeCompile=shader=>{
  original.call(material,shader);
  shader.uniforms.uTreeBarkKind={value:3};
  shader.vertexShader='varying vec3 vDeadfall,vDeadfallUp;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvDeadfall=position;vDeadfallUp=normal;');
  shader.fragmentShader='varying vec3 vDeadfall,vDeadfallUp;\n'+TREE_WOOD_GLSL+'\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   float deadRelief=0.;
   {
    vec3 p=vDeadfall;float t=clamp(p.x/${length.toFixed(2)},0.,1.),centre=.92*${radius.toFixed(3)}*(1.-${taper.toFixed(2)}*t);
    float near=1.-smoothstep(.02,.12,max(length(dFdx(p)),length(dFdy(p))));
    float pale=smoothstep(.2,.27,dot(diffuseColor.rgb,vec3(.2126,.7152,.0722))),trunk=${length>10?'smoothstep(.25,1.9,p.x+(barkNoise(p.yz*3.)-.5)*.9)':'1.'}*(1.-pale);
    float relief;vec3 wood=treeWoodAlbedo(diffuseColor.rgb,vec3(p.y-centre,p.x,p.z),relief);
    // Seen from arm's length, not from under a 60 m bole: plates of bark parted by deep wandering cracks, finer ones
    // across each plate, weathered grey where the light reaches.
    vec2 bark=vec2(atan(p.z,p.y-centre)*${radius.toFixed(2)},p.x);
    float wander=barkNoise(bark*vec2(1.1,.45))*2.2,far=1.-near*.6;
    float deep=smoothstep(.02,.34,abs(barkNoise(vec2(bark.x*5.+wander,bark.y*.55))-.5)*2.),fine=smoothstep(.0,.3,abs(barkNoise(vec2(bark.x*15.+wander*2.,bark.y*1.6+7.))-.5)*2.);
    wood=mix(wood,vec3(dot(wood,vec3(.3,.5,.2)))*vec3(1.12,1.02,.92),.3+.35*barkNoise(bark*vec2(.9,.5)+9.))*mix(.8,1.,barkNoise(bark*vec2(30.,3.)));
    wood*=mix(.3,1.,mix(deep,.72,far*.45))*mix(.62,1.,mix(fine,.7,far));relief=deep*.055+fine*.014*near;
    // Earth: three noise planes blended by facing would cost nine reads; the plate stands on edge, so y and z serve.
    float clod=barkNoise(p.yz*2.1+p.x),crumb=barkNoise(p.yz*11.+p.x*7.),grit=barkNoise(p.zy*37.+p.x*19.);
    float around=atan(p.z,p.y-2.),fibre=barkNoise(vec2(around*46.,length(p.yz-vec2(2.,0.))*1.7));
    vec3 earth=diffuseColor.rgb*mix(.5,1.15,smoothstep(.25,.75,clod))*mix(.72,1.18,mix(.5,crumb,near))*mix(.86,1.14,mix(.5,grit,near))*mix(.8,1.12,fibre);
    diffuseColor.rgb=mix(mix(earth,diffuseColor.rgb,pale),wood,trunk);
    deadRelief=mix((clod*.05+crumb*.022+grit*.006*near)*(1.-pale),relief,trunk);
    // Moss: cushions with a broken, soft edge, over whatever faces up.
    float up=normalize(vDeadfallUp).y,cushion=barkNoise(bark*1.1+3.)*.5+barkNoise(bark*3.7)*.3+barkNoise(bark*13.)*.2;
    float moss=smoothstep(.0,.16,cushion-.4+(up-.75)*.55-.22*(1.-trunk))*smoothstep(.15,.5,up)*(1.-pale);
    float tuft=mix(.5,barkNoise(bark*47.),near);
    diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.028,.052,.012),vec3(.115,.165,.035),tuft*.6+cushion*.4),moss*.94);
    deadRelief=mix(deadRelief,deadRelief*.3+cushion*.06+tuft*.012,moss);
   }`).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   normal=treeReliefNormal(normal,-vViewPosition,deadRelief*1.4);`);
 };
 const key=material.customProgramCacheKey?.bind(material);
 material.customProgramCacheKey=()=>(key?.()??'')+'|deadfall'+length;
}
export function buildRockLod(records,assets){
 const group=new T.Group();group.name='granite_rocks';const byAsset=new Map(),batches=[],resources=new Set();
 const stats={rocks:records.length,lodCounts:[0,0,0],triangles:0,sourceTriangles:0,levels:{}};
 for(const r of records){if(!byAsset.has(r.asset))byAsset.set(r.asset,[]);byAsset.get(r.asset).push(r);}
 for(const [path,instances]of byAsset){
  const asset=assets[path],source=mergePrimitives(asset.primitives,'opaque');
  const medium=clusteredTreeGeometry(source.geometry,Math.max(80,source.triangles*.4),{minCell:.018});
  const coarse=clusteredTreeGeometry(source.geometry,Math.max(40,source.triangles*.13),{minCell:.045});
  const shapes=[source.geometry,medium.triangles?medium.geometry:source.geometry,coarse.triangles?coarse.geometry:source.geometry];
  resources.add(source.material);resources.add(medium.geometry);resources.add(coarse.geometry);shapes.forEach(g=>resources.add(g));
  intervalMaterial(source.material);if(DEADFALL[path])deadfallBark(source.material,DEADFALL[path]);const costs=shapes.map(g=>(g.index?.count??g.attributes.position.count)/3);stats.levels[path]=costs;stats.sourceTriangles+=source.triangles*instances.length;
  const tiles=new Map();for(const r of instances){const [x,y]=r.position_m,key=`${Math.floor(x/128)},${Math.floor(y/128)}`;if(!tiles.has(key))tiles.set(key,[]);tiles.get(key).push(r);}
  for(const [key,items]of tiles){
   const matrices=items.map(r=>instanceMatrix(r.position_m,r.yaw_deg,r.scale,asset.primitives[0].local,false,r.pitch_deg));
   const tints=items.some(r=>r.tint)?items.map(r=>new T.Color(...(r.tint??[1,1,1]))):null;
   // Moraine stones drop out past 260 m per metre of size, where they are a pixel or two; the core's own rocks keep every distance.
   const far=items.map(r=>r.moraine?260*Math.max(...r.scale)*1.9:Infinity);
   const bounds=matrices.map(m=>source.geometry.boundingBox.clone().applyMatrix4(m));
   const meshes=shapes.map((shape,lod)=>{
    const g=shape.clone();g.setAttribute('forestInterval',new T.InstancedBufferAttribute(new Float32Array(items.length*2),2));resources.add(g);
    const mesh=new T.InstancedMesh(g,source.material,items.length);if(tints)mesh.setColorAt(0,tints[0]);mesh.count=0;mesh.name=`rock_lod${lod}_${path}_${key}`;mesh.receiveShadow=true;
    mesh.boundingBox=new T.Box3();bounds.forEach(b=>mesh.boundingBox.union(b));mesh.boundingSphere=mesh.boundingBox.getBoundingSphere(new T.Sphere());group.add(mesh);return mesh;
   });batches.push({meshes,matrices,bounds,costs,tints,far,whole:meshes[0].boundingBox,farthest:Math.max(...far),reach:DEADFALL[path]?2.2:Infinity});  // a fallen tree is long but finely made: full detail within about 50 m, not 600
  }
 }
 const last=new T.Vector3(Infinity,Infinity,Infinity);
 function update(camera){
  if(camera.position.distanceToSquared(last)<.25)return;last.copy(camera.position);stats.lodCounts.fill(0);stats.triangles=0;
  for(const {meshes,matrices,bounds,costs,tints,far,reach,whole,farthest}of batches){
   const counts=[0,0,0];
   if(whole.distanceToPoint(camera.position)>farthest){for(const mesh of meshes){mesh.count=0;mesh.visible=false;}continue;}  // every stone in the tile is past its own cull
   for(let i=0;i<matrices.length;i++){
    const distance=bounds[i].distanceToPoint(camera.position);if(distance>far[i])continue;
    const size=bounds[i].getSize(new T.Vector3()).length(),scale=Math.min(reach,Math.max(.5,size));
    const weights=treeLodWeights(distance,{near:24*scale,nearEnd:36*scale,mid:65*scale,midFade:25*scale});let low=0;
    for(let lod=0;lod<3;lod++){const high=low+weights[lod];if(weights[lod]>.0001){const mesh=meshes[lod],index=counts[lod]++;mesh.setMatrixAt(index,matrices[i]);if(tints)mesh.setColorAt(index,tints[i]);mesh.geometry.attributes.forestInterval.setXY(index,low,high);}low=high;}
   }
   for(let lod=0;lod<3;lod++){const mesh=meshes[lod];mesh.count=counts[lod];mesh.visible=mesh.count>0;if(!mesh.visible)continue;mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.geometry.attributes.forestInterval.needsUpdate=true;stats.lodCounts[lod]+=counts[lod];stats.triangles+=counts[lod]*costs[lod];}
  }
 }
 return {group,stats,update,dispose(){for(const b of batches)for(const m of b.meshes)m.dispose();for(const r of resources)r.dispose();group.clear();}};
}
