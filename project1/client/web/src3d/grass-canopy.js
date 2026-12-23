/** Dense, shader-displaced grass canopy. Crossed cards contain individually
 * cut-out blades. Cached world tiles follow the ground in the camera's view;
 * roots, colour and wind phase never depend on the viewer or player.
 */
import {BufferGeometry,Float32BufferAttribute,InstancedBufferAttribute,InstancedMesh,Group,Matrix4,Quaternion,Vector3,Color,DoubleSide,Frustum,Sphere,DynamicDrawUsage} from '../vendor/three.module.min.js';
import {toonMaterial} from './style.js';
import {deterministicTurn,meadowViewFocus,tooSteep} from './groundcover.js';
import {coverAmount} from './heights.js';
import {GRASS_DARK,GRASS_LIGHT} from './turf-texture.js';

const TILE=24,PITCH=.8,AHEAD_MS=1.5;
const random=(x,y)=>deterministicTurn(x,y)/(Math.PI*2);

/** Two curved crossed surfaces, with blade detail evaluated in the fragment
 * shader. UVs stay with the plant as its vertices bend in shared air.
 */
export function grassCardGeometry({distant=false}={}){
  const p=[],n=[],uv=[],color=[],indices=[];
  const dark=GRASS_DARK,light=GRASS_LIGHT;
  for(const angle of [0,Math.PI/2]){
    const dx=Math.cos(angle),dz=Math.sin(angle);
    const rows=(distant?[0,1]:[0,.5,1]).map(t=>{
      const y=t*.82,curve=.20*t*t;
      const centre=new Vector3(-dz*curve,y,dx*curve),side=new Vector3(dx,0,dz).multiplyScalar(.66);
      return {a:centre.clone().sub(side),b:centre.clone().add(side),normal:new Vector3(dz*.82,.5+.4*t,-dx*.82).normalize(),t};
    });
    const add=(row,edge)=>{p.push(...row[edge].toArray());n.push(...row.normal.toArray());uv.push(edge==='a'?0:1,row.t);const c=dark.clone().lerp(light,row.t);color.push(c.r,c.g,c.b)};
    const first=p.length/3;
    for(const row of rows){add(row,'a');add(row,'b');}
    for(let i=0;i<rows.length-1;i++){
      const a=first+i*2,b=a+2;
      indices.push(a,a+1,b,a+1,b+1,b);
    }
  }
  const geometry=new BufferGeometry(),count=p.length/3;
  geometry.setIndex(indices);
  geometry.setAttribute('position',new Float32BufferAttribute(p,3));geometry.setAttribute('normal',new Float32BufferAttribute(n,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));geometry.setAttribute('color',new Float32BufferAttribute(color,3));
  geometry.setAttribute('bladeRoot',new Float32BufferAttribute(new Float32Array(count*3),3));
  geometry.setAttribute('flex',new Float32BufferAttribute(new Float32Array(count).fill(1.25),1));
  for(const name of ['petal','plant'])geometry.setAttribute(name,new Float32BufferAttribute(new Float32Array(count),1));
  geometry.computeBoundingSphere();return geometry;
}

/** Close silhouettes are individual curved ribbons. No triangle spans a clump,
 * so a grazing view cannot reveal the broad carrier used by distant cards.
 */
export function grassBladeGeometry({simplified=false}={}){
  const p=[],n=[],roots=[],colors=[],flex=[],uv=[],indices=[];
  const dark=GRASS_DARK,light=GRASS_LIGHT;
  for(let i=0;i<24;i++){
    const angle=deterministicTurn(i,83),dx=Math.cos(angle),dz=Math.sin(angle);
    const radius=Math.sqrt(random(i,19))*.61,turn=deterministicTurn(i,29),root=new Vector3(Math.cos(turn)*radius,0,Math.sin(turn)*radius);
    const height=.42+random(i,41)*.43,width=.009+random(i,53)*.011,curve=.12+random(i,67)*.15;
    // At walking distance, the triangular blade retains its root, tip and
    // color ramp. A wider base recovers most of the curved ribbon's area.
    const rows=(simplified?[0,1]:[0,.55,1]).map(t=>{const centre=root.clone().add(new Vector3(-dz*curve*t*t,height*t,dx*curve*t*t)),side=new Vector3(dx,0,dz).multiplyScalar(width*(simplified?1.2:1)*(1-t*t));return {a:centre.clone().sub(side),b:centre.clone().add(side),t,normal:new Vector3(dz*height,2*curve*t,-dx*height).normalize()};});
    const add=(row,edge)=>{p.push(...row[edge].toArray());n.push(...row.normal.toArray());roots.push(...root.toArray());const c=dark.clone().lerp(light,row.t);colors.push(c.r,c.g,c.b);flex.push(1.1+random(i,79)*.3);uv.push(edge==='a'?0:1,row.t);};
    const first=p.length/3;
    add(rows[0],'a');add(rows[0],'b');add(rows[1],'a');
    indices.push(first,first+1,first+2);
    if(!simplified){
      add(rows[1],'b');add(rows[2],'a');
      indices.push(first+1,first+3,first+2,first+2,first+3,first+4);
    }
  }
  const g=new BufferGeometry(),count=p.length/3;
  g.setIndex(indices);
  for(const [name,data,size]of [['position',p,3],['normal',n,3],['bladeRoot',roots,3],['color',colors,3],['flex',flex,1],['uv',uv,2]])g.setAttribute(name,new Float32BufferAttribute(data,size));
  for(const name of ['petal','plant'])g.setAttribute(name,new Float32BufferAttribute(new Float32Array(count),1));
  g.computeBoundingSphere();return g;
}

/** `dress(mesh)`: called once for each mesh that will be drawn. */
export function buildGrassCanopy(cover,ground,{samples=0,batchTiles=1,dress=()=>{}}={}){
  const group=new Group();group.name='meadow';
  // Keep subpixel blades partially covered instead of making the card opaque.
  // Hashed coverage is the sorting-free fallback when MSAA is unavailable.
  const coverage={vertexColors:true,side:DoubleSide,alphaToCoverage:samples>1,alphaHash:samples<=1};
  const prototype=grassCardGeometry(),distant=grassCardGeometry({distant:true}),material=toonMaterial({name:'flowing_grass_canopy',...coverage},{meadow:true,canopy:true,meadowRange:[65,210]});
  // Beyond the resolved clumps, nine times fewer roots carry the same ground
  // footprint. Width grows with spacing; height, air and terrain stay real.
  // They take over from 110 m. Bringing them in to 60 m (round 19 trade, 2026-12-17) saved 8-10%
  // GPU time on foot but looked bad in play; reversed 2026-12-21 at the user's word.
  const farMaterial=toonMaterial({name:'distant_grass_canopy',...coverage},{meadow:true,canopy:true,canopyStart:[110,200],meadowRange:[320,620]});
  const blades=grassBladeGeometry(),outerBlades=grassBladeGeometry({simplified:true}),bladeMaterial=toonMaterial({name:'near_grass_blades',vertexColors:true,side:DoubleSide,alphaToCoverage:samples>1,alphaHash:samples<=1},{meadow:true,grassBlades:true,meadowRange:[27,46]});
  // Extra blades around the camera, not the player, and only in tiles its frustum meets
  // (update culls every layer by camera distance and view). Roots on a 0.6 m grid fall
  // between the 0.8 m grid's, clumps keep full size: about 2.8x the blades within ~20 m.
  const denseMaterial=toonMaterial({name:'dense_grass_blades',vertexColors:true,side:DoubleSide,alphaToCoverage:samples>1,alphaHash:samples<=1},{meadow:true,grassBlades:true,meadowRange:[14,22]});
  const layers=[{name:'canopy',tile:TILE,pitch:PITCH,start:0,end:218,material,geometry:prototype},{name:'distant',tile:48,pitch:2.4,start:102,end:628,material:farMaterial,geometry:distant},{name:'blades',tile:TILE,pitch:PITCH,start:0,end:54,material:bladeMaterial,geometry:outerBlades},{name:'dense',tile:12,pitch:.6,width:1,start:0,end:24,material:denseMaterial,geometry:blades}];
  for(const layer of layers){layer.tiles=new Map();layer.bounds=new Map();layer.batches=new Map();}
  const matrix=new Matrix4(),position=new Vector3(),scale=new Vector3(),rotation=new Quaternion(),tilt=new Quaternion(),up=new Vector3(0,1,0),normal=new Vector3(),projection=new Matrix4(),frustum=new Frustum(),marginSphere=new Sphere();
  const stats={patches:cover.covered.reduce((sum,n)=>sum+n,0),tiles:0,clumps:0,nearClumps:0,triangles:0,visibleTiles:0,visibleTriangles:0,farClumps:0};
  // A root grows where the shared amount beats its own hash, so blades thin over the same
  // ramp the terrain's sward fades over (heights.js coverAmount); callers asking "is this
  // grass?" get the even split.
  const contains=(x,y,root=.5)=>coverAmount(cover,x,y)>root;
  let frame=0;
  const release=mesh=>{mesh.dispose();mesh.geometry.dispose();};
  // A tile is planted row by row, so an unseen one can be built a little each frame (plantAhead).
  function plantRow(job){
    const {tile,pitch,width=pitch/PITCH}=job.layer,row=job.row++,columns=tile/pitch;
    for(let col=0;col<columns;col++){
      const gx=job.tx*columns+col,gy=job.ty*columns+row;
      const x=(gx+.5)*pitch+(random(gx,gy)-.5)*pitch*.75,y=(gy+.5)*pitch+(random(gx+71,gy-39)-.5)*pitch*.75;
      if(!contains(x,y,random(gx-53,gy+29))||ground.underStone?.(x,y))continue;
      const h=ground.height(x,y);if(h===null)continue;
      const east=ground.height(x+1,y)??h,west=ground.height(x-1,y)??h,north=ground.height(x,y+1)??h,south=ground.height(x,y-1)??h;
      if(tooSteep(h,east,west,north,south,random(gx+5,gy+83)))continue;
      normal.set((west-east)*.5,1,(north-south)*.5).normalize();
      position.set(x,h,-y);rotation.setFromAxisAngle(up,deterministicTurn(gx,gy));rotation.premultiply(tilt.setFromUnitVectors(up,normal));
      const growth=.78+random(gx+17,gy-11)*.44;scale.set(growth*width,growth,growth*width);
      matrix.compose(position,rotation,scale).toArray(job.matrices,job.count*16);
      job.traits[job.count*3]=1;job.traits[job.count*3+1]=.87+random(gx-31,gy+57)*.26;job.traits[job.count*3+2]=deterministicTurn(gx+91,gy-13);
      job.count++;
    }
    return job.row>=columns;
  }
  const planting=(tx,ty,layer)=>{const most=(layer.tile/layer.pitch)**2;return {tx,ty,layer,row:0,count:0,matrices:new Float32Array(most*16),traits:new Float32Array(most*3)};};
  function tileAt(tx,ty,layer,job=planting(tx,ty,layer)){
    while(job.row<layer.tile/layer.pitch)plantRow(job);
    const {count}=job;if(!count)return null;
    // In batches a tile is only a store its batch copies from: it needs the blades' bounds, not a copy of them.
    let geometry;
    if(batchTiles>1){
      if(!layer.geometry.boundingBox)layer.geometry.computeBoundingBox();
      geometry=new BufferGeometry();geometry.boundingBox=layer.geometry.boundingBox;geometry.boundingSphere=layer.geometry.boundingSphere;
    }else{geometry=layer.geometry.clone();geometry.setAttribute('flowerTint',new InstancedBufferAttribute(new Float32Array(count*3).fill(1),3));}
    geometry.setAttribute('meadowTraits',new InstancedBufferAttribute(job.traits.slice(0,count*3),3));
    const mesh=new InstancedMesh(geometry,layer.material,0);mesh.name=`grass_${layer.name}_${tx}_${ty}`;
    mesh.instanceMatrix=new InstancedBufferAttribute(job.matrices.slice(0,count*16),16);mesh.count=count;
    mesh.instanceMatrix.needsUpdate=true;mesh.receiveShadow=true;mesh.computeBoundingSphere();mesh.boundingSphere.radius+=3;
    // A flat tile's sphere reaches tens of metres above its grass; the box also has to be in view.
    mesh.computeBoundingBox();mesh.boundingBox.expandByScalar(3);
    return mesh;
  }
  // Grass in range but out of view, nearest first, AHEAD_MS a frame: turning round finds it standing, where it used
  // to build every tile in view in one frame of up to 0.8 s. A tile that comes into view unbuilt is built at once.
  let ahead=null;const missing=[];
  function plantAhead(){
    if(!ahead&&!missing.length)return;
    const start=performance.now();
    do{
      if(!ahead){let near=-1;for(let i=0;i<missing.length;i++)if(near<0||missing[i].distance<missing[near].distance)near=i;
        if(near<0)return;const [next]=missing.splice(near,1);ahead={...next,job:planting(next.x,next.y,next.layer)};}
      const {layer,key,x,y,job}=ahead;
      if(layer.tiles.has(key)){ahead=null;continue;}
      if(plantRow(job)){layer.tiles.set(key,{mesh:tileAt(x,y,layer,job),last:frame});adopt(layer.tiles.get(key).mesh);ahead=null;}
    }while(performance.now()-start<AHEAD_MS);
  }
  const adopt=mesh=>{if(mesh&&batchTiles===1){mesh.visible=false;dress(mesh);group.add(mesh);}};
  // A bilinear heightfield cannot exceed its surrounding published samples.
  // Include every grid vertex under the tile, not only its corners: a ridge in
  // the middle must survive culling. Extra bounds cover leaning blades/wind.
  function boundsAt(tx,ty,layer){
    const key=`${tx},${ty}`;if(layer.bounds.has(key))return layer.bounds.get(key);
    const {tile}=layer,x=tx*tile,y=ty*tile;
    if(x+tile<cover.offsetX||y+tile<cover.offsetY||x>=cover.offsetX+cover.quad*cover.resolution||y>=cover.offsetY+cover.quad*cover.resolution)return null;
    const minCol=Math.max(0,Math.floor((x-cover.offsetX)/cover.quad)),maxCol=Math.min(cover.resolution-1,Math.floor((x+tile-cover.offsetX)/cover.quad));
    const minRow=Math.max(0,Math.floor((y-cover.offsetY)/cover.quad)),maxRow=Math.min(cover.resolution-1,Math.floor((y+tile-cover.offsetY)/cover.quad));
    let occupied=false;for(let row=minRow;row<=maxRow&&!occupied;row++)for(let col=minCol;col<=maxCol;col++)if(cover.covered[row*cover.resolution+col]){occupied=true;break;}
    if(!occupied){layer.bounds.set(key,null);return null;}
    const grid=ground.block,pitch=grid?.quad??cover.quad,ox=grid?.offsetX??cover.offsetX,oy=grid?.offsetY??cover.offsetY;
    let low=Infinity,high=-Infinity;
    for(let row=Math.floor((y-oy)/pitch);row<=Math.ceil((y+tile-oy)/pitch);row++)for(let col=Math.floor((x-ox)/pitch);col<=Math.ceil((x+tile-ox)/pitch);col++){
      const h=ground.height(ox+col*pitch,oy+row*pitch);if(h!==null){low=Math.min(low,h);high=Math.max(high,h);}
    }
    const sphere=Number.isFinite(low)?new Sphere(new Vector3(x+tile/2,(low+high)/2,-y-tile/2),Math.hypot(tile/2+8,tile/2+8,(high-low)/2+8)):null;
    layer.bounds.set(key,sphere);return sphere;
  }
  // Selection still runs against each tile's original sphere. Repack only
  // when its visible membership changes; transforms/coverage remain identical.
  function submit(layer,visible){
    const wanted=new Map();
    for(const [key,tile] of visible){
      const id=key.split(',').map(x=>Math.floor(Number(x)/batchTiles)).join(',');
      if(!wanted.has(id))wanted.set(id,[]);
      wanted.get(id).push(tile);
    }
    for(const [id,batch] of layer.batches)if(!wanted.has(id)){
      group.remove(batch.mesh);release(batch.mesh);layer.batches.delete(id);
    }
    for(const [id,tiles] of wanted){
      let batch=layer.batches.get(id);
      if(batch?.tiles.length===tiles.length&&tiles.every((tile,i)=>tile===batch.tiles[i]))continue;
      const count=tiles.reduce((sum,tile)=>sum+tile.count,0);
      if(!batch||batch.capacity<count){
        if(batch){group.remove(batch.mesh);release(batch.mesh);}
        const capacity=2**Math.ceil(Math.log2(count)),geometry=layer.geometry.clone();
        geometry.setAttribute('flowerTint',new InstancedBufferAttribute(new Float32Array(capacity*3).fill(1),3));
        geometry.setAttribute('meadowTraits',new InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(DynamicDrawUsage));
        const mesh=new InstancedMesh(geometry,layer.material,capacity);
        mesh.name=`grass_batch_${layer.name}_${id}`;mesh.receiveShadow=true;mesh.matrixAutoUpdate=false;
        mesh.boundingSphere=new Sphere();
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        dress(mesh);group.add(mesh);batch={mesh,capacity,tiles:[]};layer.batches.set(id,batch);
      }
      const {mesh}=batch,traits=mesh.geometry.attributes.meadowTraits;
      let offset=0;mesh.boundingSphere.makeEmpty();
      for(const tile of tiles){
        mesh.instanceMatrix.array.set(tile.instanceMatrix.array,offset*16);
        traits.array.set(tile.geometry.attributes.meadowTraits.array,offset*3);
        mesh.boundingSphere.union(tile.boundingSphere);offset+=tile.count;
      }
      for(const attr of [mesh.instanceMatrix,traits]){
        attr.clearUpdateRanges();attr.addUpdateRange(0,count*attr.itemSize);attr.needsUpdate=true;
      }
      batch.tiles=tiles;mesh.count=count;
    }
  }
  function update(camera,focus=meadowViewFocus(camera,ground)){
    frame++;missing.length=0;
    const hasView=!!camera.projectionMatrix;
    if(hasView){camera.updateMatrixWorld();frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),camera.coordinateSystem);}
    const origin=hasView?camera.position:focus;
    stats.tiles=stats.clumps=stats.nearClumps=stats.farClumps=stats.triangles=stats.visibleTiles=stats.visibleTriangles=0;
    for(const layer of layers){
      const {tile,end,start}=layer,tx=Math.floor(origin.x/tile),ty=Math.floor(-origin.z/tile),extent=Math.ceil(end/tile)+1;
      for(const entry of layer.tiles.values())if(entry.mesh)entry.mesh.visible=false;
      for(let j=-extent;j<=extent;j++)for(let i=-extent;i<=extent;i++){
        if(Math.hypot(i*tile,j*tile)>end+tile*1.5)continue;
        const x=tx+i,y=ty+j,key=`${x},${y}`,bounds=boundsAt(x,y,layer);if(!bounds)continue;
        const distance=bounds.center.distanceTo(camera.position);
        if(hasView&&(distance>end+bounds.radius||distance+bounds.radius<start))continue;
        // Kept while in range, seen or not.
        let entry=layer.tiles.get(key);if(entry)entry.last=frame;
        marginSphere.copy(bounds);marginSphere.radius+=8;
        if(hasView&&!frustum.intersectsSphere(marginSphere)){if(!entry)missing.push({layer,key,x,y,distance});continue;}
        if(!entry){entry={mesh:tileAt(x,y,layer),last:frame};layer.tiles.set(key,entry);adopt(entry.mesh);}
        if(entry.mesh){const sphere=entry.mesh.boundingSphere,d=sphere.center.distanceTo(camera.position);entry.mesh.visible=(!hasView||frustum.intersectsSphere(sphere)&&frustum.intersectsBox(entry.mesh.boundingBox))&&d<end+sphere.radius&&d+sphere.radius>start;}
      }
      const visible=[];
      for(const [key,entry]of layer.tiles){
        // Hidden tiles do no draw/vertex work. A teleport releases buffers immediately.
        const mesh=entry.mesh;
        if(frame-entry.last>90||(mesh&&mesh.boundingSphere.center.distanceTo(origin)>end+tile*3)){
          if(mesh){group.remove(mesh);release(mesh);}layer.tiles.delete(key);continue;
        }
        if(!mesh)continue;
        const triangles=mesh.count*layer.geometry.index.count/3;
        stats.tiles++;stats.triangles+=triangles;
        if(layer.name==='blades'||layer.name==='dense')stats.nearClumps+=mesh.count;else stats.clumps+=mesh.count;
        if(layer.name==='distant')stats.farClumps+=mesh.count;
        if(mesh.visible){stats.visibleTiles++;stats.visibleTriangles+=triangles;if(batchTiles>1)visible.push([key,mesh]);}
      }
      if(batchTiles>1)submit(layer,visible);
    }
    plantAhead();
  }
  function dispose(){for(const layer of layers){for(const {mesh}of layer.tiles.values())if(mesh)release(mesh);for(const {mesh}of layer.batches.values())release(mesh);layer.batches.clear();layer.tiles.clear();layer.bounds.clear();}group.clear();prototype.dispose();distant.dispose();blades.dispose();outerBlades.dispose();material.dispose();farMaterial.dispose();bladeMaterial.dispose();denseMaterial.dispose();}
  return {group,update,dispose,stats,contains,layers};
}
