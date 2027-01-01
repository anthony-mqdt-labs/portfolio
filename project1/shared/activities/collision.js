/** Engine-neutral collision in world metres (x east, y north, z up).
 * Solid shapes stop and slide: untyped {min, max} boxes, trunks and meshes
 * (colliders.js). Crowns are soft: they never block, they report how deep a
 * sphere is in them (docs/design/COLLISION.md).
 */
import {trunkRadiusAt} from './climb.js';
import {cellKey} from './colliders.js';

const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const along=(a,d,s)=>[a[0]+d[0]*s,a[1]+d[1]*s,a[2]+d[2]*s];
const apply=(m,[x,y,z])=>[0,1,2].map(r=>m[r]*x+m[4+r]*y+m[8+r]*z+m[12+r]);
const turn=(m,[x,y,z])=>[0,1,2].map(r=>m[r]*x+m[4+r]*y+m[8+r]*z);

/** Closest point on triangle abc to p (Ericson, Real-Time Collision Detection 5.1.5), left in `near`. Written out on plain
 * numbers: cats walking in the village ask this thousands of times a frame, and arrays here were megabytes of garbage. */
const near=new Float64Array(3);
function put(x,y,z){near[0]=x;near[1]=y;near[2]=z;}
function closestOnTriangle(px,py,pz,ax,ay,az,bx,by,bz,cx,cy,cz){
  const abx=bx-ax,aby=by-ay,abz=bz-az,acx=cx-ax,acy=cy-ay,acz=cz-az,apx=px-ax,apy=py-ay,apz=pz-az;
  const d1=abx*apx+aby*apy+abz*apz,d2=acx*apx+acy*apy+acz*apz;
  if(d1<=0&&d2<=0)return put(ax,ay,az);
  const bpx=px-bx,bpy=py-by,bpz=pz-bz,d3=abx*bpx+aby*bpy+abz*bpz,d4=acx*bpx+acy*bpy+acz*bpz;
  if(d3>=0&&d4<=d3)return put(bx,by,bz);
  const vc=d1*d4-d3*d2;
  if(vc<=0&&d1>=0&&d3<=0){const t=d1/(d1-d3);return put(ax+abx*t,ay+aby*t,az+abz*t);}
  const cpx=px-cx,cpy=py-cy,cpz=pz-cz,d5=abx*cpx+aby*cpy+abz*cpz,d6=acx*cpx+acy*cpy+acz*cpz;
  if(d6>=0&&d5<=d6)return put(cx,cy,cz);
  const vb=d5*d2-d1*d6;
  if(vb<=0&&d2>=0&&d6<=0){const t=d2/(d2-d6);return put(ax+acx*t,ay+acy*t,az+acz*t);}
  const va=d3*d6-d5*d4;
  if(va<=0&&d4-d3>=0&&d5-d6>=0){const t=(d4-d3)/((d4-d3)+(d5-d6));return put(bx+(cx-bx)*t,by+(cy-by)*t,bz+(cz-bz)*t);}
  const denom=1/(va+vb+vc),v=vb*denom,w=vc*denom;
  put(ax+abx*v+acx*w,ay+aby*v+acy*w,az+abz*v+acz*w);
}

/** The nearest surface point of a mesh within `radius` of `point`: world distance and outward normal. */
function meshNearest(shape,point,radius){
  const {asset,inverse,matrix,scale}=shape.mesh,p=apply(inverse,point),r=radius/scale,cell=asset.cell_m,tri=asset.triangles,[px,py,pz]=p;
  let best=Infinity,qx=0,qy=0,qz=0,face=0;
  // One flat loop over lists of triangles: a helper sharing `best` with its caller made a new number object at every write.
  const search=(list,n)=>{
    let b=best,x=qx,y=qy,z=qz,f=face;
    for(let i=0;i<n;i++){
      // Its box farther off than the best so far (or than the search reaches): not read further. Dense models hold thousands of faces a cell.
      const t=list?list[i]:i,o=t*9,far=b<r?b:r,x0=tri[o],y0=tri[o+1],z0=tri[o+2],x1=tri[o+3],y1=tri[o+4],z1=tri[o+5],x2=tri[o+6],y2=tri[o+7],z2=tri[o+8],e=far+1e-9;
      if(x0>px+e&&x1>px+e&&x2>px+e||x0<px-e&&x1<px-e&&x2<px-e||y0>py+e&&y1>py+e&&y2>py+e||y0<py-e&&y1<py-e&&y2<py-e||z0>pz+e&&z1>pz+e&&z2>pz+e||z0<pz-e&&z1<pz-e&&z2<pz-e)continue;
      closestOnTriangle(px,py,pz,x0,y0,z0,x1,y1,z1,x2,y2,z2);const d=Math.hypot(px-near[0],py-near[1],pz-near[2]);
      if(d<b){b=d;x=near[0];y=near[1];z=near[2];f=o;}
    }
    if(b<best){best=b;qx=x;qy=y;qz=z;face=f;}
  };
  // An unbounded search (surfaceGap) reads every triangle; a bounded one only the cells it reaches.
  if(!Number.isFinite(r))search(null,Math.ceil(tri.length/9));
  else{
    const a0=Math.floor((px-r)/cell),b0=Math.floor((py-r)/cell),c0=Math.floor((pz-r)/cell),a1=Math.floor((px+r)/cell),b1=Math.floor((py+r)/cell),c1=Math.floor((pz+r)/cell);
    for(let a=a0;a<=a1;a++)for(let b=b0;b<=b1;b++)for(let c=c0;c<=c1;c++){const list=asset.cells.get(cellKey(a,b,c));if(list)search(list,list.length);}
  }
  if(best>r)return null;
  let n=best>1e-9?[(px-qx)/best,(py-qy)/best,(pz-qz)/best]:(()=>{const at=k=>[tri[face+k],tri[face+k+1],tri[face+k+2]],ab=sub(at(3),at(0)),ac=sub(at(6),at(0));
    const x=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]],l=Math.hypot(...x);return x.map(v=>v/l);})();
  n=turn(matrix,n).map(v=>v/scale);
  return {distance:best*scale,normal:n};
}

/** The highest floor face of a walkable mesh under (x, y) between world heights `bottom` and `top`, or null. */
function meshFloor(shape,x,y,top,bottom){
  const {asset,inverse,matrix}=shape.mesh,p=apply(inverse,[x,y,0]),cell=asset.cell_m,tri=asset.triangles;
  let best=null;
  for(const t of asset.floors.get(cellKey(Math.floor(p[0]/cell),0,Math.floor(p[2]/cell)))??[]){
    const o=t*9,x0=tri[o],z0=tri[o+2],x1=tri[o+3],z1=tri[o+5],x2=tri[o+6],z2=tri[o+8];
    const d=(z1-z2)*(x0-x2)+(x2-x1)*(z0-z2);if(Math.abs(d)<1e-12)continue;
    const a=((z1-z2)*(p[0]-x2)+(x2-x1)*(p[2]-z2))/d,b=((z2-z0)*(p[0]-x2)+(x0-x2)*(p[2]-z2))/d,c=1-a-b;
    if(a<-1e-9||b<-1e-9||c<-1e-9)continue;
    // Local +Y is world up (meshShape checks), so world z is a straight map of local height.
    const z=matrix[6]*(a*tri[o+1]+b*tri[o+4]+c*tri[o+7])+matrix[14];
    if(z<=top&&z>=bottom&&(best===null||z>best))best=z;
  }
  return best;
}

const inTrunk=(t,z,radius)=>z>=t.base_z-radius&&z<=t.top_z+radius;

/** Distance from `point` to a solid's surface: horizontal to the bark at that height
 * for a trunk, to the nearest face for a box (negative inside), to the nearest
 * triangle for a mesh.
 */
export function surfaceGap(shape,point){
  if(shape.type==='trunk'){const t=shape.trunk,z=Math.min(t.top_z,Math.max(t.base_z,point[2]));return Math.hypot(point[0]-t.x,point[1]-t.y)-trunkRadiusAt(t,z);}
  if(shape.type==='mesh')return meshNearest(shape,point,Infinity)?.distance??Infinity;
  const q=point.map((v,a)=>Math.min(shape.max[a],Math.max(shape.min[a],v))),d=Math.hypot(...sub(point,q));
  return d>0?d:-Math.min(...point.map((v,a)=>Math.min(v-shape.min[a],shape.max[a]-v)));
}

/** A unit horizontal direction for a knock, fixed by the crown and where he met it. */
export function knockDirection(shape,point){
  let h=2166136261;
  for(const ch of `${shape.id}|${point.map(v=>Math.round(v/.5)).join(',')}`){h^=ch.charCodeAt(0);h=Math.imul(h,16777619);}
  const angle=(h>>>0)/4294967296*2*Math.PI;
  return [Math.cos(angle),Math.sin(angle)];
}

/** Penetration of a sphere into one solid: {depth, normal} or null. */
function penetration(shape,point,radius){
  if(shape.type==='trunk'){
    const t=shape.trunk;if(!inTrunk(t,point[2],radius))return null;
    const gap=surfaceGap(shape,point);if(gap>=radius)return null;
    const dx=point[0]-t.x,dy=point[1]-t.y,h=Math.hypot(dx,dy);
    return {depth:radius-gap,normal:h>1e-9?[dx/h,dy/h,0]:[1,0,0]};
  }
  if(shape.type==='mesh'){const m=meshNearest(shape,point,radius);return m&&m.distance<radius?{depth:radius-m.distance,normal:m.normal}:null;}
  const q=point.map((v,a)=>Math.min(shape.max[a],Math.max(shape.min[a],v))),d=Math.hypot(...sub(point,q));
  if(d>0)return d<radius?{depth:radius-d,normal:sub(point,q).map(v=>v/d)}:null;
  const faces=point.flatMap((v,a)=>[[v-shape.min[a],a,-1],[shape.max[a]-v,a,1]]).sort((x,y)=>x[0]-y[0]),[inside,axis,sign]=faces[0];
  return {depth:radius+inside,normal:[0,1,2].map(a=>a===axis?sign:0)};
}

/** Entry fraction of a sphere swept from `from` to `to` into an untyped box (slab test), or null. */
function sweptBox(box,from,to,radius){
  let entry=0,exit=1;
  for(let axis=0;axis<3;axis++){
    const delta=to[axis]-from[axis],lo=box.min[axis]-radius,hi=box.max[axis]+radius;
    if(Math.abs(delta)<1e-10){if(from[axis]<lo||from[axis]>hi)return null;}
    else {const a=(lo-from[axis])/delta,b=(hi-from[axis])/delta;entry=Math.max(entry,Math.min(a,b));exit=Math.min(exit,Math.max(a,b));}
  }
  return entry<=exit&&exit>=0?entry:null;
}

export function createCollisionIndex(shapes,cellM=64){
  const cells=new Map();
  const insert=shape=>{for(let y=Math.floor(shape.min[1]/cellM);y<=Math.floor(shape.max[1]/cellM);y++)for(let x=Math.floor(shape.min[0]/cellM);x<=Math.floor(shape.max[0]/cellM);x++){
    const key=`${x},${y}`;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(shape);
  }};
  shapes.forEach(insert);
  // Candidates, switched-off ones included: every reader below skips those. Most queries touch one cell and read its list as it is.
  const none=[],gather=(from,to,radius)=>{
    const x0=Math.floor((Math.min(from[0],to[0])-radius)/cellM),x1=Math.floor((Math.max(from[0],to[0])+radius)/cellM),y0=Math.floor((Math.min(from[1],to[1])-radius)/cellM),y1=Math.floor((Math.max(from[1],to[1])+radius)/cellM);
    if(x0===x1&&y0===y1)return cells.get(`${x0},${y0}`)??none;
    const candidates=new Set();
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)for(const b of cells.get(`${x},${y}`)??none)candidates.add(b);
    return candidates;
  };
  const reaches=({min,max,off},from,to,radius)=>{
    if(off)return false;
    for(let a=0;a<3;a++)if(Math.max(from[a],to[a])+radius<min[a]||Math.min(from[a],to[a])-radius>max[a])return false;
    return true;
  };
  /** The first solid a sphere moving from `from` to `to` touches; crowns never count.
   * Typed shapes are sampled in steps no longer than half the radius.
   */
  // `keep(shape)`, optional: only shapes it passes can stop the sweep (a camera that minds walls but not trunks).
  const hit=(from,to,radius=.4,keep=null)=>{
    const d=sub(to,from),n=Math.max(1,Math.ceil(Math.hypot(...d)/(radius/2)));
    let best=null,first=Infinity;
    for(const shape of gather(from,to,radius)){
      if(shape.soft||!reaches(shape,from,to,radius)||keep&&!keep(shape))continue;
      let t=null;
      if(!shape.type)t=sweptBox(shape,from,to,radius);
      else for(let i=0;i<=n&&i/n<first;i++)if(penetration(shape,along(from,d,i/n),radius)){t=i/n;break;}
      if(t!==null&&t<first){first=t;best=shape;}
    }
    return best;
  };
  /** Solids whose surface is within `radius` of `point` (an untyped box: its extent grown by `radius`). */
  // (A solid that comes and goes, like the winter festival, is added once and switched by its `off` flag.)
  hit.add=insert;
  hit.near=(point,radius)=>[...gather(point,point,radius)].filter(shape=>!shape.soft&&reaches(shape,point,point,radius)&&(
    shape.type==='trunk'?inTrunk(shape.trunk,point[2],radius)&&surfaceGap(shape,point)<=radius:
    shape.type==='mesh'?meshNearest(shape,point,radius)!==null:true));
  /** The highest walkable floor (a deck, a gallery, a bridge: a walkable mesh's faces no steeper than
   * 45 degrees) a vertical line at (x, y) meets between heights `bottom` and `top`, or null. */
  hit.floor=(x,y,top,bottom=-Infinity)=>{
    let best=null;
    for(const shape of gather([x,y,0],[x,y,0],0)){
      if(!shape.walkable||shape.off||x<shape.min[0]||x>shape.max[0]||y<shape.min[1]||y>shape.max[1]||top<shape.min[2]||bottom>shape.max[2])continue;
      const z=meshFloor(shape,x,y,top,best??bottom);
      if(z!==null&&(best===null||z>best))best=z;
    }
    return best;
  };
  /** Crowns a sphere overlaps, with depth = crown radius + `radius` − horizontal distance. */
  hit.soft=(point,radius)=>{
    const out=[];
    for(const shape of gather(point,point,radius)){
      if(!shape.soft||shape.off||point[2]<shape.min[2]-radius||point[2]>shape.max[2]+radius)continue;
      const c=shape.crown,depth=trunkRadiusAt(c,point[2])+radius-Math.hypot(point[0]-c.x,point[1]-c.y);
      if(depth>0)out.push({shape,depth});
    }
    return out;
  };
  /** Push a body (spheres at `points`, moving together) out of the trunks and meshes it
   * is inside, along their contact normals (only across the ground with `horizontal`).
   * Returns {offset, normals} once clear; null when it is inside nothing typed, which
   * leaves an untyped box to its caller's older handling; {stuck: true} if three
   * pushes do not clear it.
   */
  hit.pushOut=(points,radius,{horizontal=false}={})=>{
    const offset=[0,0,0],normals=[];
    for(let pass=0;pass<3;pass++){
      let worst=null;
      for(const p of points){const c=hit.contact([p[0]+offset[0],p[1]+offset[1],p[2]+offset[2]],radius);if(c&&(!worst||c.depth>worst.depth))worst=c;}
      if(!worst)return pass?{offset,normals}:null;
      if(!worst.shape.type)return pass?{stuck:true}:null;
      let n=worst.normal,push=worst.depth;
      if(horizontal){const l=Math.hypot(n[0],n[1]);if(l<.3)return pass?{stuck:true}:null;n=[n[0]/l,n[1]/l,0];push=worst.depth/l;}
      for(let i=0;i<3;i++)offset[i]+=n[i]*(push+1e-4);
      normals.push(n);
    }
    return {stuck:true};
  };
  /** The deepest solid penetration of a sphere at `point`, with the outward normal. */
  hit.contact=(point,radius)=>{
    let best=null;
    for(const shape of gather(point,point,radius)){
      if(shape.soft||!reaches(shape,point,point,radius))continue;
      const p=penetration(shape,point,radius);
      if(p&&(!best||p.depth>best.depth))best={shape,...p};
    }
    return best;
  };
  return hit;
}
