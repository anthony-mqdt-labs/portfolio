/** Source-sample terrain LOD. Every level retains the full published tile rim;
 * adjacent tiles therefore meet exactly even when their interior detail differs.
 * No displacement, invented peak or change to the collision surface.
 */
import {Color,Group,Mesh,BufferGeometry,Float32BufferAttribute,Uint16BufferAttribute,Uint32BufferAttribute,DynamicDrawUsage,Vector3,Box3,Sphere} from '../vendor/three.module.min.js';
import {buildTerrainGeometry,vertexColor} from './terrain.js';
import {toonMaterial} from './style.js';

export function terrainTileLevels(grid,row0,col0,rows,cols,strides=[1,4,8,16]){
 const n=cols+1,id=(r,c)=>r*n+c,levels=[];
 for(const stride of strides){
  const indices=[];
  const cuts=length=>{const list=[0];for(let p=stride;p<length;p+=stride)list.push(p);if(stride>1&&length-list.at(-1)===1&&list.length>1)list.pop();list.push(length);return list;};
  const rowCuts=cuts(rows),colCuts=cuts(cols);
  for(let ri=0;ri<rowCuts.length-1;ri++)for(let ci=0;ci<colCuts.length-1;ci++){
   const r=rowCuts[ri],c=colCuts[ci],re=rowCuts[ri+1],ce=colCuts[ci+1];
   if(re-r<2||ce-c<2){
    // Narrow remainder cells keep their original triangles.
    for(let y=r;y<re;y++)for(let x=c;x<ce;x++)indices.push(id(y,x),id(y+1,x+1),id(y+1,x),id(y,x),id(y,x+1),id(y+1,x+1));
    continue;
   }
   const ring=[];
   for(let x=c;x<ce;x+=r===0?1:ce-c)ring.push(id(r,x));
   for(let y=r;y<re;y+=ce===cols?1:re-r)ring.push(id(y,ce));
   for(let x=ce;x>c;x-=re===rows?1:ce-c)ring.push(id(re,x));
   for(let y=re;y>r;y-=c===0?1:re-r)ring.push(id(y,c));
   const centre=id(Math.floor((r+re)/2),Math.floor((c+ce)/2));
   for(let k=0;k<ring.length;k++)indices.push(centre,ring[k],ring[(k+1)%ring.length]);
  }
  // Conservative deviation: compare each coarse triangle plane with every
  // source vertex in its bounding rectangle, including outside that triangle.
  // This also bounds fine triangles crossed by a coarse edge, where checking
  // only the interpolated vertices could miss an interior extremum.
  let error=0;
  if(stride>1){
   const h=(r,c)=>grid.values[(row0+r)*grid.resolution+col0+c];
   for(let k=0;k<indices.length;k+=3){
    const a=indices[k],b=indices[k+1],d=indices[k+2],ax=a%n,ay=Math.floor(a/n),bx=b%n,by=Math.floor(b/n),dx=d%n,dy=Math.floor(d/n);
    const det=(by-dy)*(ax-dx)+(dx-bx)*(ay-dy);if(!det)continue;
    for(let y=Math.min(ay,by,dy);y<=Math.max(ay,by,dy);y++)for(let x=Math.min(ax,bx,dx);x<=Math.max(ax,bx,dx);x++){
     const u=((by-dy)*(x-dx)+(dx-bx)*(y-dy))/det,v=((dy-ay)*(x-dx)+(ax-dx)*(y-dy))/det;
     error=Math.max(error,Math.abs(h(y,x)-(u*h(ay,ax)+v*h(by,bx)+(1-u-v)*h(dy,dx))));
    }
   }
  }
  levels.push({index:new Uint16BufferAttribute(indices,1),triangles:indices.length/3,error,stride});
 }
 return levels;
}

export function buildTerrainLod(grid,{tileCells=32,pixelError=2,nearM=320,horizonM=0,batchTiles=1,normalRegion=null}={}){
 if(batchTiles>1)return buildBatchedTerrainLod(grid,{tileCells,pixelError,nearM,horizonM,batchTiles,normalRegion});
 const source=buildTerrainGeometry(grid,{normalRegion}).geometry,group=new Group(),tiles=[];
 group.name='terrain';
 const material=toonMaterial({name:'block_granite_terrain',vertexColors:true},{terrain:true,horizonM});
 for(let row=0;row<grid.resolution-1;row+=tileCells)for(let col=0;col<grid.resolution-1;col+=tileCells){
  const rows=Math.min(tileCells,grid.resolution-1-row),cols=Math.min(tileCells,grid.resolution-1-col),geometry=new BufferGeometry();
  for(const name of ['position','normal','color']){
   const attr=source.attributes[name],values=new Float32Array((rows+1)*(cols+1)*3);let k=0;
   for(let r=0;r<=rows;r++)for(let c=0;c<=cols;c++){const i=((row+r)*grid.resolution+col+c)*3;values.set(attr.array.subarray(i,i+3),k);k+=3;}
   geometry.setAttribute(name,new Float32BufferAttribute(values,3));
  }
  const levels=terrainTileLevels(grid,row,col,rows,cols);geometry.setIndex(new Uint16BufferAttribute(new Uint16Array(levels[0].index.array),1).setUsage(DynamicDrawUsage));geometry.computeBoundingBox();geometry.computeBoundingSphere();
  const mesh=new Mesh(geometry,material);mesh.name=`terrain_${col}_${row}`;mesh.receiveShadow=true;mesh.matrixAutoUpdate=false;
  mesh.userData={source:'heightmap.f32',row,col,levels:levels.map(l=>({stride:l.stride,triangles:l.triangles,error:l.error}))};group.add(mesh);tiles.push({mesh,levels,level:0});
 }
 source.dispose();const stats={tiles:tiles.length,lodCounts:[0,0,0,0],triangles:0,sourceTriangles:(grid.resolution-1)**2*2,maxProjectedError:0};
 const last=new Vector3(Infinity,Infinity,Infinity);let lastProjection='',lastHeight=0;
 function update(camera,height=900){
  const projection=Array.from(camera.projectionMatrix.elements).join(',');
  if(last.distanceToSquared(camera.position)<1&&lastProjection===projection&&lastHeight===height)return;
  last.copy(camera.position);lastProjection=projection;lastHeight=height;
  const focal=height*Math.abs(camera.projectionMatrix.elements[5])*.5;
  stats.lodCounts.fill(0);stats.triangles=stats.maxProjectedError=0;
  for(const tile of tiles){
   const {mesh,levels}=tile,distance=Math.max(.1,mesh.geometry.boundingBox.distanceToPoint(camera.position));let level=0;
   if(distance>nearM)for(let k=1;k<levels.length;k++){
    const pixels=levels[k].error*focal/(camera.isOrthographicCamera?1:distance);
    if(pixels<=pixelError*(k<=tile.level?1.15:.85))level=k;
   }
   if(level!==tile.level){mesh.geometry.index.array.set(levels[level].index.array);mesh.geometry.index.needsUpdate=true;mesh.geometry.setDrawRange(0,levels[level].index.count);tile.level=level;}
   stats.lodCounts[level]++;stats.triangles+=levels[level].triangles;
   stats.maxProjectedError=Math.max(stats.maxProjectedError,levels[level].error*focal/(camera.isOrthographicCamera?1:distance));
  }
 }
 return {group,stats,tiles,update,dispose(){for(const t of tiles)t.mesh.geometry.dispose();material.dispose();group.clear();}};
}


/** Shared vertex attributes and a retained index buffer per spatial batch.
 * Tile-level error/stitched rims stay independent; only submission is grouped.
 */
function buildBatchedTerrainLod(grid,{tileCells,pixelError,nearM,horizonM,batchTiles,normalRegion}){
 const source=buildTerrainGeometry(grid,{normalRegion}).geometry,group=new Group(),tiles=[],batches=new Map();group.name='terrain';
 const material=toonMaterial({name:'continuous_granite_terrain',vertexColors:true},{terrain:true,horizonM});
 for(let row=0;row<grid.resolution-1;row+=tileCells)for(let col=0;col<grid.resolution-1;col+=tileCells){
  const rows=Math.min(tileCells,grid.resolution-1-row),cols=Math.min(tileCells,grid.resolution-1-col),levels=terrainTileLevels(grid,row,col,rows,cols),bounds=new Box3();
  let low=Infinity,high=-Infinity;
  for(let r=0;r<=rows;r++)for(let c=0;c<=cols;c++){const h=grid.values[(row+r)*grid.resolution+col+c];low=Math.min(low,h);high=Math.max(high,h);}
  bounds.min.set(grid.offsetX+col*grid.quad,low,-grid.offsetY-(row+rows)*grid.quad);bounds.max.set(grid.offsetX+(col+cols)*grid.quad,high,-grid.offsetY-row*grid.quad);
  for(const level of levels)level.globalIndex=Uint32Array.from(level.index.array,i=>(row+Math.floor(i/(cols+1)))*grid.resolution+col+i%(cols+1));
  const key=`${Math.floor(col/(tileCells*batchTiles))},${Math.floor(row/(tileCells*batchTiles))}`;
  if(!batches.has(key))batches.set(key,{tiles:[],bounds:new Box3(),dirty:true});
  const batch=batches.get(key),tile={bounds,levels,level:0,batch};batch.tiles.push(tile);batch.bounds.union(bounds);tiles.push(tile);
 }
 // All batches share these position/normal/color buffers. The temporary full
 // source index is not needed: every selected tile supplies its own indices.
 source.setIndex(null);
 for(const [key,batch]of batches){
  const geometry=new BufferGeometry();for(const name of ['position','normal','color'])geometry.setAttribute(name,source.attributes[name]);
  const capacity=batch.tiles.reduce((n,t)=>n+t.levels[0].index.count,0);
  geometry.setIndex(new Uint32BufferAttribute(new Uint32Array(capacity),1).setUsage(DynamicDrawUsage));geometry.boundingBox=batch.bounds;geometry.boundingSphere=batch.bounds.getBoundingSphere(new Sphere());
  const mesh=new Mesh(geometry,material);mesh.name=`terrain_batch_${key}`;mesh.receiveShadow=true;mesh.matrixAutoUpdate=false;group.add(mesh);batch.mesh=mesh;
  for(const tile of batch.tiles)tile.mesh=mesh;
 }
 function write(batch){let count=0;for(const tile of batch.tiles){const indices=tile.levels[tile.level].globalIndex;batch.mesh.geometry.index.array.set(indices,count);count+=indices.length;}
  batch.mesh.geometry.index.clearUpdateRanges();batch.mesh.geometry.index.addUpdateRange(0,count);batch.mesh.geometry.index.needsUpdate=true;batch.mesh.geometry.setDrawRange(0,count);batch.dirty=false;
 }
 for(const batch of batches.values())write(batch);
 const stats={tiles:tiles.length,batches:batches.size,lodCounts:[0,0,0,0],triangles:0,sourceTriangles:(grid.resolution-1)**2*2,maxProjectedError:0};
 const last=new Vector3(Infinity,Infinity,Infinity);let lastProjection='',lastHeight=0;
 function update(camera,height=900){
  const projection=Array.from(camera.projectionMatrix.elements).join(',');if(last.distanceToSquared(camera.position)<1&&lastProjection===projection&&lastHeight===height)return;
  last.copy(camera.position);lastProjection=projection;lastHeight=height;const focal=height*Math.abs(camera.projectionMatrix.elements[5])*.5;
  stats.lodCounts.fill(0);stats.triangles=stats.maxProjectedError=0;
  for(const tile of tiles){const distance=Math.max(.1,tile.bounds.distanceToPoint(camera.position));let level=0;
   if(distance>nearM)for(let k=1;k<tile.levels.length;k++)if(tile.levels[k].error*focal/(camera.isOrthographicCamera?1:distance)<=pixelError*(k<=tile.level?1.15:.85))level=k;
   if(level!==tile.level){tile.level=level;tile.batch.dirty=true;}
   stats.lodCounts[level]++;stats.triangles+=tile.levels[level].triangles;stats.maxProjectedError=Math.max(stats.maxProjectedError,tile.levels[level].error*focal/(camera.isOrthographicCamera?1:distance));
  }
  for(const batch of batches.values())if(batch.dirty)write(batch);
 }
 return {group,stats,tiles,update,dispose(){for(const batch of batches.values())batch.mesh.geometry.dispose();material.dispose();source.dispose();group.clear();}};
}


/** The whole world's ground, built tile by tile as the camera needs it.
 *
 * One vertex buffer over 3009^2 samples would hold 326 MB, so each tile keeps only the
 * resolution its projected error asks for and rebuilds when that changes, a few per frame,
 * nearest first. Coarse tiles hide their cracks with a skirt. Normals always read the full
 * grid at the tile's own stride, so shading doesn't jump at a tile edge. Heights are the
 * published samples: no displacement, and collision never reads this.
 */
export function buildStreamingTerrain(grid,{tileCells=128,strides=[1,2,4,8,16],pixelError=1.5,nearM=260,skirtM=24,buildsPerFrame=3}={}){
 const group=new Group();group.name='terrain';
 const material=toonMaterial({name:'continuous_granite_terrain',vertexColors:true},{terrain:true});
 const R=grid.resolution,quad=grid.quad,values=grid.values,tiles=[],indexCache=new Map(),scratch=new Color();
 const at=(r,c)=>values[Math.max(0,Math.min(R-1,r))*R+Math.max(0,Math.min(R-1,c))];
 function indexFor(nr,nc){
  const key=nr*100000+nc;let cached=indexCache.get(key);if(cached)return cached;
  const list=[],row=nc+1,grid_=(r,c)=>r*row+c;
  for(let r=0;r<nr;r++)for(let c=0;c<nc;c++){const a=grid_(r,c),b=a+1,d=grid_(r+1,c),e=d+1;list.push(a,e,d,a,b,e);}
  // Skirt: a ring below the rim, wound to face outward.
  const ring=[];for(let c=0;c<nc;c++)ring.push(grid_(0,c));for(let r=0;r<nr;r++)ring.push(grid_(r,nc));for(let c=nc;c>0;c--)ring.push(grid_(nr,c));for(let r=nr;r>0;r--)ring.push(grid_(r,0));
  const first=(nr+1)*(nc+1),count=ring.length;
  for(let k=0;k<count;k++){const a=ring[k],b=ring[(k+1)%count],a2=first+k,b2=first+(k+1)%count;list.push(a,b,a2,b,b2,a2);}
  cached={index:new Uint16BufferAttribute(list,1),ring,triangles:list.length/3};indexCache.set(key,cached);return cached;
 }
 for(let row=0;row<R-1;row+=tileCells)for(let col=0;col<R-1;col+=tileCells){
  const rows=Math.min(tileCells,R-1-row),cols=Math.min(tileCells,R-1-col);let low=Infinity,high=-Infinity;
  for(let r=0;r<=rows;r++)for(let c=0;c<=cols;c++){const h=at(row+r,col+c);if(h<low)low=h;if(h>high)high=h;}
  const bounds=new Box3(new Vector3(grid.offsetX+col*quad,low-skirtM,-grid.offsetY-(row+rows)*quad),new Vector3(grid.offsetX+(col+cols)*quad,high,-grid.offsetY-row*quad));
  // Largest difference between the samples and each stride's bilinear surface.
  const levels=strides.map(stride=>{let error=0;if(stride>1)for(let r=0;r<=rows;r++)for(let c=0;c<=cols;c++){
    const r0=Math.floor(r/stride)*stride,c0=Math.floor(c/stride)*stride,r1=Math.min(rows,r0+stride),c1=Math.min(cols,c0+stride),u=c1>c0?(c-c0)/(c1-c0):0,v=r1>r0?(r-r0)/(r1-r0):0;
    const fit=(at(row+r0,col+c0)*(1-u)+at(row+r0,col+c1)*u)*(1-v)+(at(row+r1,col+c0)*(1-u)+at(row+r1,col+c1)*u)*v;error=Math.max(error,Math.abs(fit-at(row+r,col+c)));}
   return {stride,error,geometry:null,triangles:0};});
  const mesh=new Mesh(new BufferGeometry(),material);mesh.name=`terrain_${col}_${row}`;mesh.receiveShadow=true;mesh.matrixAutoUpdate=false;mesh.visible=false;group.add(mesh);
  tiles.push({row,col,rows,cols,bounds,levels,level:-1,want:levels.length-1,mesh,hidden:false});
 }
 function build(tile,level){
  const entry=tile.levels[level];if(entry.geometry)return entry.geometry;
  const s=entry.stride,nr=Math.ceil(tile.rows/s),nc=Math.ceil(tile.cols/s),{index,ring,triangles}=indexFor(nr,nc),rimCount=ring.length,count=(nr+1)*(nc+1)+rimCount;
  const positions=new Float32Array(count*3),normals=new Float32Array(count*3),colors=new Float32Array(count*3);let k=0;
  for(let r=0;r<=nr;r++){const gr=tile.row+Math.min(tile.rows,r*s),wy=grid.offsetY+gr*quad;for(let c=0;c<=nc;c++){
   const gc=tile.col+Math.min(tile.cols,c*s),wx=grid.offsetX+gc*quad,h=at(gr,gc);
   const dzdx=(at(gr,gc+s)-at(gr,gc-s))/(2*s*quad),dzdy=(at(gr+s,gc)-at(gr-s,gc))/(2*s*quad),len=Math.hypot(dzdx,dzdy,1);
   positions[k]=wx;positions[k+1]=h;positions[k+2]=-wy;normals[k]=-dzdx/len;normals[k+1]=1/len;normals[k+2]=dzdy/len;vertexColor(colors,k,h,wx,wy,scratch);k+=3;}}
  for(const v of ring){const i=v*3;positions[k]=positions[i];positions[k+1]=positions[i+1]-skirtM;positions[k+2]=positions[i+2];
   normals[k]=normals[i];normals[k+1]=normals[i+1];normals[k+2]=normals[i+2];colors[k]=colors[i];colors[k+1]=colors[i+1];colors[k+2]=colors[i+2];k+=3;}
  const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new Float32BufferAttribute(normals,3));geometry.setAttribute('color',new Float32BufferAttribute(colors,3));geometry.setIndex(index);
  geometry.boundingBox=tile.bounds;geometry.boundingSphere=tile.bounds.getBoundingSphere(new Sphere());entry.geometry=geometry;entry.triangles=triangles;stats.builds++;return geometry;
 }
 function show(tile,level){
  const previous=tile.level;tile.level=level;tile.mesh.geometry=tile.levels[level].geometry;tile.mesh.visible=!tile.hidden;
  // Only the two finest levels are worth giving back; coarse ones are small and come back often.
  if(previous>=0&&previous<level&&previous<2&&tile.levels[previous].geometry){tile.levels[previous].geometry.dispose();tile.levels[previous].geometry=null;}
 }
 const stats={tiles:tiles.length,lodCounts:strides.map(()=>0),triangles:0,sourceTriangles:(R-1)**2*2,maxProjectedError:0,builds:0,pending:0};
 for(const tile of tiles){build(tile,strides.length-1);show(tile,strides.length-1);}
 const queue=[];
 function update(camera,height=900,{flush=false}={}){
  const focal=height*Math.abs(camera.projectionMatrix.elements[5])*.5,orthographic=camera.isOrthographicCamera;queue.length=0;
  for(const tile of tiles){
   const distance=Math.max(.1,tile.bounds.distanceToPoint(camera.position));tile.distance=distance;let want=0;
   if(distance>nearM)for(let k=1;k<tile.levels.length;k++){const pixels=tile.levels[k].error*focal/(orthographic?1:distance);if(pixels<=pixelError*(k<=tile.level?1.15:.85))want=k;else break;}
   if(tile.pinned)want=0;
   tile.want=want;
   if(want===tile.level)continue;
   if(tile.levels[want].geometry)show(tile,want);else queue.push(tile);
  }
  queue.sort((a,b)=>a.distance-b.distance);
  const budget=flush?queue.length:buildsPerFrame;
  for(let k=0;k<budget&&k<queue.length;k++){const tile=queue[k];build(tile,tile.want);show(tile,tile.want);}
  stats.pending=Math.max(0,queue.length-budget);stats.lodCounts.fill(0);stats.triangles=0;stats.maxProjectedError=0;
  for(const tile of tiles){if(tile.hidden)continue;const entry=tile.levels[tile.level];stats.lodCounts[tile.level]++;stats.triangles+=entry.triangles;stats.maxProjectedError=Math.max(stats.maxProjectedError,entry.error*focal/(orthographic?1:tile.distance||1));}
 }
 /** The shading a tile's vertex would have here, for meshes that must match the ground at a rim. */
 const attributeAt=terrainAttributeAt(grid,at,scratch);
 return {group,material,stats,tiles,update,attributeAt,dispose(){for(const t of tiles)for(const l of t.levels)l.geometry?.dispose();material.dispose();group.clear();}};
}

/** Block terrain: the streaming terrain's tiles, error metric, hysteresis, near zone and skirts,
 * with the stride chosen per `blockCells` block instead of per tile (the Nanite/Prima cluster-cut
 * idea on WebGL). A tile's blocks are concatenated into one indexed mesh, so draws stay one per tile.
 * Each block's worst bilinear deviation, not its tile's, decides its stride, so smooth ground beside a
 * ridge coarsens while the ridge keeps its detail; every block still meets the same projected bound.
 * A block beside a coarser neighbour, in its own tile or the next, moves its edge vertices onto that
 * neighbour's straight edge (stitching), so blocks meet without a crack; an exposed skirt shades as a
 * pale rock wall. Tile rims keep their skirts for the frames before a neighbouring tile is rebuilt. ponytail: a changed tile re-concatenates all of its blocks (≤ ~19k vertices);
 * cache assembled tiles per level-vector if rebuild CPU ever shows in a profile. */
export function buildBlockTerrain(grid,{tileCells=128,blockCells=32,strides=[1,2,4,8,16,32],pixelError=1.5,nearM=260,skirtM=24,buildsPerFrame=3,catchUpBuilds=12}={}){
 const group=new Group();group.name='terrain';
 const material=toonMaterial({name:'continuous_granite_terrain',vertexColors:true},{terrain:true});
 const R=grid.resolution,quad=grid.quad,values=grid.values,tiles=[],indexCache=new Map(),scratch=new Color();
 const at=(r,c)=>values[Math.max(0,Math.min(R-1,r))*R+Math.max(0,Math.min(R-1,c))];
 function indexFor(nr,nc){
  const key=nr*100000+nc;let cached=indexCache.get(key);if(cached)return cached;
  const list=[],row=nc+1,grid_=(r,c)=>r*row+c;
  for(let r=0;r<nr;r++)for(let c=0;c<nc;c++){const a=grid_(r,c),b=a+1,d=grid_(r+1,c),e=d+1;list.push(a,e,d,a,b,e);}
  const ring=[];for(let c=0;c<nc;c++)ring.push(grid_(0,c));for(let r=0;r<nr;r++)ring.push(grid_(r,nc));for(let c=nc;c>0;c--)ring.push(grid_(nr,c));for(let r=nr;r>0;r--)ring.push(grid_(r,0));
  // Ring segments by side: 0 first row, 1 last column, 2 last row, 3 first column.
  const first=(nr+1)*(nc+1),count=ring.length,ends=[0,nc,nc+nr,2*nc+nr,count],sides=[];
  for(let side=0;side<4;side++){const skirt=[];for(let k=ends[side];k<ends[side+1];k++){const a=ring[k],b=ring[(k+1)%count],a2=first+k,b2=first+(k+1)%count;skirt.push(a,b,a2,b,b2,a2);}sides.push(Uint16Array.from(skirt));}
  cached={index:Uint16Array.from(list),ring,sides,triangles:list.length/3};indexCache.set(key,cached);return cached;
 }
 const deviation=(row,col,rows,cols,stride)=>{let error=0;if(stride>1)for(let r=0;r<=rows;r++)for(let c=0;c<=cols;c++){
  const r0=Math.floor(r/stride)*stride,c0=Math.floor(c/stride)*stride,r1=Math.min(rows,r0+stride),c1=Math.min(cols,c0+stride),u=c1>c0?(c-c0)/(c1-c0):0,v=r1>r0?(r-r0)/(r1-r0):0;
  const fit=(at(row+r0,col+c0)*(1-u)+at(row+r0,col+c1)*u)*(1-v)+(at(row+r1,col+c0)*(1-u)+at(row+r1,col+c1)*u)*v;error=Math.max(error,Math.abs(fit-at(row+r,col+c)));}return error;};
 for(let row=0;row<R-1;row+=tileCells)for(let col=0;col<R-1;col+=tileCells){
  const rows=Math.min(tileCells,R-1-row),cols=Math.min(tileCells,R-1-col),blocks=[];let tileLow=Infinity,tileHigh=-Infinity;
  for(let br=0;br<rows;br+=blockCells)for(let bc=0;bc<cols;bc+=blockCells){
   const r0=row+br,c0=col+bc,nr=Math.min(blockCells,rows-br),nc=Math.min(blockCells,cols-bc);let low=Infinity,high=-Infinity;
   for(let r=0;r<=nr;r++)for(let c=0;c<=nc;c++){const h=at(r0+r,c0+c);if(h<low)low=h;if(h>high)high=h;}
   tileLow=Math.min(tileLow,low);tileHigh=Math.max(tileHigh,high);
   const bounds=new Box3(new Vector3(grid.offsetX+c0*quad,low-skirtM,-grid.offsetY-(r0+nr)*quad),new Vector3(grid.offsetX+(c0+nc)*quad,high,-grid.offsetY-r0*quad));
   blocks.push({bi:br/blockCells,bj:bc/blockCells,row:r0,col:c0,rows:nr,cols:nc,bounds,errors:strides.map(s=>deviation(r0,c0,nr,nc,s)),chunks:strides.map(()=>null),level:strides.length-1,want:strides.length-1,distance:0});
  }
  const bounds=new Box3(new Vector3(grid.offsetX+col*quad,tileLow-skirtM,-grid.offsetY-(row+rows)*quad),new Vector3(grid.offsetX+(col+cols)*quad,tileHigh,-grid.offsetY-row*quad));
  const mesh=new Mesh(new BufferGeometry(),material);mesh.name=`terrain_${col}_${row}`;mesh.receiveShadow=true;mesh.matrixAutoUpdate=false;mesh.visible=false;group.add(mesh);
  const errors=strides.map((_,k)=>Math.max(...blocks.map(b=>b.errors[k])));
  const tile={row,col,rows,cols,bounds,blocks,errors,mesh,hidden:false,distance:0,dirty:true};
  for(const b of blocks)b.tile=tile;tiles.push(tile);
 }
 // Neighbours on the world's block grid (sides: 0 previous row, 1 next column, 2 next row, 3 previous column).
 const across=Math.ceil((R-1)/blockCells),byCell=new Map();
 for(const t of tiles)for(const b of t.blocks)byCell.set(Math.floor(b.row/blockCells)*across+Math.floor(b.col/blockCells),b);
 for(const t of tiles)for(const b of t.blocks){const i=Math.floor(b.row/blockCells),j=Math.floor(b.col/blockCells);
  b.neighbours=[[i-1,j],[i,j+1],[i+1,j],[i,j-1]].map(([r,c])=>r>=0&&c>=0&&c<across?byCell.get(r*across+c)??null:null);b.seen=b.neighbours.map(()=>-1);}
 // One block at one stride: grid vertices, then the skirt ring. Same samples, normals and colours as
 // the streaming terrain, so a block at a tile's stride reproduces that tile's vertices.
 function chunk(block,level){
  let entry=block.chunks[level];if(entry)return entry;
  const s=strides[level],nr=Math.ceil(block.rows/s),nc=Math.ceil(block.cols/s),{index,ring,sides}=indexFor(nr,nc),count=(nr+1)*(nc+1)+ring.length;
  const positions=new Float32Array(count*3),normals=new Float32Array(count*3),colors=new Float32Array(count*3);let k=0;
  for(let r=0;r<=nr;r++){const gr=block.row+Math.min(block.rows,r*s),wy=grid.offsetY+gr*quad;for(let c=0;c<=nc;c++){
   const gc=block.col+Math.min(block.cols,c*s),wx=grid.offsetX+gc*quad,h=at(gr,gc);
   const dzdx=(at(gr,gc+s)-at(gr,gc-s))/(2*s*quad),dzdy=(at(gr+s,gc)-at(gr-s,gc))/(2*s*quad),len=Math.hypot(dzdx,dzdy,1);
   positions[k]=wx;positions[k+1]=h;positions[k+2]=-wy;normals[k]=-dzdx/len;normals[k+1]=1/len;normals[k+2]=dzdy/len;vertexColor(colors,k,h,wx,wy,scratch);k+=3;}}
  for(const v of ring){const i=v*3;positions[k]=positions[i];positions[k+1]=positions[i+1]-skirtM;positions[k+2]=positions[i+2];
   normals[k]=normals[i];normals[k+1]=normals[i+1];normals[k+2]=normals[i+2];colors[k]=colors[i];colors[k+1]=colors[i+1];colors[k+2]=colors[i+2];k+=3;}
  entry={positions,normals,colors,index,sides,count,triangles:index.length/3};block.chunks[level]=entry;stats.chunkBuilds++;return entry;
 }
 // The level a neighbour's edge has once this tile is rebuilt: a block in the same tile is rebuilt with
 // it (its want); one in another tile keeps what it draws now (its level) until that tile is rebuilt.
 const shown=(b,n)=>n.tile===b.tile?n.want:n.level;
 // The line an edge follows: the coarser of the two sides. A tile is rebuilt only when this changes.
 const edgeKey=(b,n)=>n===null?-1:Math.max(b.want,shown(b,n));
 // Against a coarser neighbour, edge heights between its samples lie on its straight edge. Strides are
 // powers of two and blocks start at multiples of the largest, so both edges share those samples.
 function stitch(b,positions,v){
  const s=strides[b.want],nr=Math.ceil(b.rows/s),nc=Math.ceil(b.cols/s),row=nc+1;
  b.neighbours.forEach((n,side)=>{
   if(n===null||strides[shown(b,n)]<=s)return;
   const k=strides[shown(b,n)]/s,count=side%2?nr:nc,at=side===0?j=>j:side===1?j=>j*row+nc:side===2?j=>nr*row+j:j=>j*row,y=j=>(v+at(j))*3+1;
   for(let j=0;j<=count;j++){if(j%k===0)continue;const j0=j-j%k,j1=Math.min(count,j0+k),t=(j-j0)/(j1-j0);positions[y(j)]=positions[y(j0)]*(1-t)+positions[y(j1)]*t;}
  });
 }
 function assemble(tile){
  let vertices=0,indices=0;
  // Skirts only at the tile rim; every finer side is stitched below.
  const skirted=b=>b.neighbours.map(n=>n===null||n.tile!==b.tile);
  for(const b of tile.blocks){const e=chunk(b,b.want);vertices+=e.count;indices+=e.index.length;skirted(b).forEach((on,side)=>{if(on)indices+=e.sides[side].length;});}
  const positions=new Float32Array(vertices*3),normals=new Float32Array(vertices*3),colors=new Float32Array(vertices*3),index=vertices>65535?new Uint32Array(indices):new Uint16Array(indices);
  let v=0,i=0,triangles=0;
  for(const b of tile.blocks){
   const previous=b.level,e=chunk(b,b.want);positions.set(e.positions,v*3);normals.set(e.normals,v*3);colors.set(e.colors,v*3);
   for(let k=0;k<e.index.length;k++)index[i+k]=e.index[k]+v;i+=e.index.length;triangles+=e.triangles;
   skirted(b).forEach((on,side)=>{if(!on)return;const list=e.sides[side];for(let k=0;k<list.length;k++)index[i+k]=list[k]+v;i+=list.length;triangles+=list.length/3;});
   stitch(b,positions,v);b.seen=b.neighbours.map(n=>edgeKey(b,n));
   v+=e.count;
   // Only the two finest levels are worth giving back; coarse ones are small and come back often.
   if(previous<b.want&&previous<2)b.chunks[previous]=null;
  }
  for(const b of tile.blocks)b.level=b.want;
  const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new Float32BufferAttribute(normals,3));geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setIndex(vertices>65535?new Uint32BufferAttribute(index,1):new Uint16BufferAttribute(index,1));
  geometry.boundingBox=tile.bounds;geometry.boundingSphere=tile.bounds.getBoundingSphere(new Sphere());
  const old=tile.mesh.geometry;tile.mesh.geometry=geometry;old.dispose();tile.mesh.visible=!tile.hidden;tile.triangles=triangles;tile.dirty=false;stats.builds++;
 }
 const stats={tiles:tiles.length,blocks:tiles.reduce((n,t)=>n+t.blocks.length,0),blockCells,lodCounts:strides.map(()=>0),triangles:0,sourceTriangles:(R-1)**2*2,maxProjectedError:0,builds:0,chunkBuilds:0,pending:0};
 for(const tile of tiles)assemble(tile);
 const queue=[],lastEye=new Vector3(),chosenAt=new Vector3(Infinity,0,0);let catchingUp=false,chosenFor='';
 function update(camera,height=900,{flush=false}={}){
  // After a jump (arrival, view change, respawn) most tiles change at once: rebuild faster until caught up,
  // so the view settles in seconds rather than at the travelling rate.
  if(camera.position.distanceTo(lastEye)>100)catchingUp=true;lastEye.copy(camera.position);
  const focal=height*Math.abs(camera.projectionMatrix.elements[5])*.5,orthographic=camera.isOrthographicCamera;
  // Levels follow distances of tens of metres and more: settled, and within half a metre of where they were last chosen, they stand.
  const view=`${focal},${orthographic}`;
  if(!flush&&!stats.pending&&view===chosenFor&&camera.position.distanceToSquared(chosenAt)<.25&&!tiles.some(t=>t.dirty&&!t.hidden||!!t.hidden!==t.wasHidden||!!t.pinned!==t.wasPinned))return;
  chosenAt.copy(camera.position);chosenFor=view;for(const t of tiles){t.wasHidden=!!t.hidden;t.wasPinned=!!t.pinned;}
  queue.length=0;
  for(const tile of tiles){
   tile.distance=Math.max(.1,tile.bounds.distanceToPoint(camera.position));if(tile.hidden)continue;
   for(const b of tile.blocks){
    const distance=Math.max(.1,b.bounds.distanceToPoint(camera.position));b.distance=distance;let want=0;
    // A protected block chooses as its whole tile does (tile error, tile distance).
    const errors=b.tileRule?tile.errors:b.errors,from=b.tileRule?tile.distance:distance;
    if(from>nearM&&!tile.pinned)for(let k=1;k<strides.length;k++){const pixels=errors[k]*focal/(orthographic?1:from);if(pixels<=pixelError*(k<=b.level?1.15:.85))want=k;else break;}
    b.want=want;
   }
  }
  // A protected block is never stitched: its neighbours are at most as coarse.
  for(const tile of tiles)if(!tile.hidden)for(const b of tile.blocks)if(b.tileRule)for(const n of b.neighbours)if(n&&n.want>b.want)n.want=b.want;
  // Rebuild a tile when a block changes level, or when an edge would follow a different line: a
  // neighbour's wish alone doesn't count until its own tile is rebuilt and draws it.
  const stale=tile=>!tile.hidden&&(tile.dirty||tile.blocks.some(b=>b.want!==b.level||b.neighbours.some((n,k)=>edgeKey(b,n)!==b.seen[k])));
  for(const tile of tiles)if(stale(tile))queue.push(tile);
  queue.sort((a,b)=>a.distance-b.distance);
  const budget=flush?queue.length:catchingUp?catchUpBuilds:buildsPerFrame;
  for(let k=0;k<budget&&k<queue.length;k++)assemble(queue[k]);
  stats.pending=Math.max(0,queue.length-budget);if(!stats.pending)catchingUp=false;stats.catchingUp=catchingUp;
  // A flush settles completely: a tile rebuilt before its neighbour follows it on a second pass.
  if(flush)for(let pass=0;pass<4;pass++){const again=tiles.filter(stale);if(!again.length)break;for(const tile of again)assemble(tile);}stats.lodCounts.fill(0);stats.triangles=0;stats.maxProjectedError=0;
  for(const tile of tiles){if(tile.hidden)continue;stats.triangles+=tile.triangles;
   for(const b of tile.blocks){stats.lodCounts[b.level]++;stats.maxProjectedError=Math.max(stats.maxProjectedError,b.errors[b.level]*focal/(orthographic?1:b.distance||1));}}
 }
 const attributeAt=terrainAttributeAt(grid,at,scratch);
 /** Blocks under surface-draped meshes (trails) keep the tile rule, so the ground there sits exactly
  * where the streaming terrain put it: a coarser block lets a draped ribbon stand proud as a pale line.
  * `positions` are scene xyz triples. */
 const tilesPerRow=Math.ceil((R-1)/tileCells);
 function protect(positions){
  let marked=0;
  for(let i=0;i<positions.length;i+=3){
   const c=Math.floor((positions[i]-grid.offsetX)/quad),r=Math.floor((-positions[i+2]-grid.offsetY)/quad);
   if(r<0||c<0||r>=R-1||c>=R-1)continue;
   const tile=tiles[Math.floor(r/tileCells)*tilesPerRow+Math.floor(c/tileCells)],span=Math.ceil(tile.cols/blockCells);
   const b=tile.blocks[Math.floor((r-tile.row)/blockCells)*span+Math.floor((c-tile.col)/blockCells)];
   if(!b.tileRule){b.tileRule=true;tile.dirty=true;marked++;}
  }
  stats.protectedBlocks=(stats.protectedBlocks??0)+marked;return marked;
 }
 return {group,material,stats,tiles,update,attributeAt,protect,dispose(){for(const t of tiles)t.mesh.geometry.dispose();material.dispose();group.clear();}};
}

/** The shading a terrain vertex would have at (x, y), for meshes that must match the ground at a rim. */
function terrainAttributeAt(grid,at,scratch){
 const quad=grid.quad;
 return function attributeAt(name,x,y){
  const gx=(x-grid.offsetX)/quad,gy=(y-grid.offsetY)/quad,c=Math.floor(gx),r=Math.floor(gy),u=gx-c,v=gy-r;
  const value=(rr,cc)=>{const h=at(rr,cc);
   if(name==='position')return [grid.offsetX+cc*quad,h,-(grid.offsetY+rr*quad)];
   if(name==='normal'){const a=(at(rr,cc+1)-at(rr,cc-1))/(2*quad),b=(at(rr+1,cc)-at(rr-1,cc))/(2*quad),l=Math.hypot(a,b,1);return [-a/l,1/l,b/l];}
   const out=new Float32Array(3);vertexColor(out,0,h,grid.offsetX+cc*quad,grid.offsetY+rr*quad,scratch);return out;};
  const z=value(r,c),b=value(r,c+1),d=value(r+1,c+1),e=value(r+1,c);
  return [0,1,2].map(k=>u>=v?z[k]+(b[k]-z[k])*u+(d[k]-b[k])*v:z[k]+(e[k]-z[k])*v+(d[k]-e[k])*u);
 };
}
