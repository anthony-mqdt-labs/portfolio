/** One water query for every body shape in the world map, in metres
 * (x east, y north, z up). `floorHeight(x, y)` is the ground or bed height,
 * or a non-finite value where there is none.
 *
 * `waterAt(x, y)` returns null on dry ground, else
 * `{surface_z, bed_z, depth, flow: [vx, vy], speed_mps, body}`:
 * `flow` is a unit direction (zero for a lake), `speed_mps` the declared
 * current, `body` the id of the body or outer reach.
 *
 * Shapes, in the order they win:
 *  1. outer reaches (`mountains.enclosure.river_reaches`): falling polyline;
 *  2. per body, in map order:
 *     lake with `outline_xy_m`: inside the shoreline ring;
 *     river with `polyline_xyz_m`: falling polyline with `half_widths_m`;
 *     oval lake and level river: footprint plus `bank_m` envelope.
 *  3. past a falling river's half width, if nothing above claims the point: as
 *     far as its sheet is drawn (RIVER_BANK_M), until the first ground that
 *     stands over the surface. The channel runs wider than the map declares.
 * In every shape the floor must also lie below the surface (+5 cm), so the
 * terrain decides the exact shoreline inside the declared footprint.
 */
const RIVER_MPS=.6;  // a river's current until the map declares `current_mps`
export const RIVER_BANK_M=24;  // a river stays wet this far past its declared half width, to its first bank; its sheet is drawn as far (terrain.js)
const AWASH_M=.05;   // floor this far above the surface still counts as wet

/** The nearest segment of a falling centreline that covers the point within
 * its interpolated half width, or lies up to `past` metres beyond it: the surface there, the downhill
 * direction, the nearest point of the line and the half width. Runs whose water lies under `floor` are skipped. */
function nearestOnLine(line,halfWidths,halfWidth,x,y,past=0,floor=-Infinity){
  let nearest=null;
  for(const c of lineChunks(line,halfWidths,halfWidth)){
    if(x<c.x0-past||x>c.x1+past||y<c.y0-past||y>c.y1+past||floor>=c.top)continue;
    for(let i=c.from;i<c.to;i++){
      const a=line[i-1],b=line[i],dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
      if(!length)continue;
      const t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(length*length)));
      const distance=Math.hypot(x-a[0]-dx*t,y-a[1]-dy*t);
      const half=halfWidths?halfWidths[i-1]+(halfWidths[i]-halfWidths[i-1])*t:halfWidth;
      if(distance>half+past||distance>=(nearest?.distance??Infinity))continue;
      const sign=b[2]>a[2]?-1:1;  // the polyline may be listed uphill
      nearest={distance,half,at:[a[0]+dx*t,a[1]+dy*t],surface:a[2]+(b[2]-a[2])*t,flow:[dx/length*sign,dy/length*sign]};
    }
  }
  return nearest;
}

/** Runs of CHUNK segments with the box their half widths can reach, built once per line. Walking cats ask for
 * water at every height sample; skipping runs whose box misses the point returns exactly what the full scan
 * does, since no segment of such a run can cover it. A half width that is not a number covers everything. */
const CHUNK=8,chunkCache=new WeakMap();
function lineChunks(line,halfWidths,halfWidth){
  const cached=chunkCache.get(line);if(cached&&cached.halfWidths===halfWidths&&cached.halfWidth===halfWidth)return cached.chunks;
  const chunks=[];
  for(let from=1;from<line.length;from+=CHUNK){
    const to=Math.min(line.length,from+CHUNK);let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity,reach=0,top=-Infinity;
    for(let i=from-1;i<to;i++){const [px,py]=line[i];x0=Math.min(x0,px);x1=Math.max(x1,px);y0=Math.min(y0,py);y1=Math.max(y1,py);top=Math.max(top,line[i][2]+AWASH_M);
      reach=Math.max(reach,halfWidths?halfWidths[i]:halfWidth);}
    if(!Number.isFinite(reach))reach=Infinity;
    chunks.push({from,to,x0:x0-reach,x1:x1+reach,y0:y0-reach,y1:y1+reach,top});
  }
  chunkCache.set(line,{halfWidths,halfWidth,chunks});return chunks;
}

const ringBoxes=new WeakMap();
/** Even-odd ring test; the ring's last point is not repeated. */
export function insideRing(ring,x,y){
  let box=ringBoxes.get(ring);
  if(!box){box=[Infinity,-Infinity,Infinity,-Infinity];for(const [px,py] of ring){box[0]=Math.min(box[0],px);box[1]=Math.max(box[1],px);box[2]=Math.min(box[2],py);box[3]=Math.max(box[3],py);}ringBoxes.set(ring,box);}
  if(x<box[0]||x>box[1]||y<box[2]||y>box[3])return false;
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j],xi=a[0],yi=a[1],xj=b[0],yj=b[1];  // not destructured: asked thousands of times a frame, that made megabytes of iterators
    if((yi>y)!==(yj>y)&&x<xi+(xj-xi)*(y-yi)/(yj-yi))inside=!inside;
  }
  return inside;
}

export function createWater(worldmap,floorHeight){
  const bodies=worldmap.water?.bodies??[],reaches=worldmap.mountains?.enclosure?.river_reaches??[];
  const waterAt=(x,y)=>{
    const z=floorHeight(x,y);if(!Number.isFinite(z))return null;
    const water=(surface,flow,speed_mps,body)=>({surface_z:surface,bed_z:z,depth:Math.max(0,surface-z),flow,speed_mps,body});
    const wet=surface=>z<surface+AWASH_M;
    for(const reach of reaches){
      const line=reach.polyline_xyz_m;
      // The block's own body wins inside its boundary; beyond the junction
      // the reach wins over the old body's round endpoint envelope.
      if((x-line[0][0])*(line.at(-1)[0]-line[0][0])<0)continue;
      const hit=nearestOnLine(line,reach.half_widths_m,reach.half_width_m,x,y);
      if(hit)return wet(hit.surface)?water(hit.surface,hit.flow,reach.current_mps??RIVER_MPS,reach.id):null;
    }
    for(const b of bodies){
      if(b.kind==='lake'&&b.outline_xy_m){
        if(wet(b.surface_z_m)&&insideRing(b.outline_xy_m,x,y))return water(b.surface_z_m,[0,0],0,b.id);
        continue;
      }
      if(b.kind==='river'&&b.polyline_xyz_m){
        const hit=nearestOnLine(b.polyline_xyz_m,b.half_widths_m,Math.max(b.width_start_m??0,b.width_end_m??0)/2,x,y);
        if(hit&&wet(hit.surface))return water(hit.surface,hit.flow,b.current_mps??RIVER_MPS,b.id);
        continue;
      }
      if(!wet(b.surface_z_m))continue;
      if(b.kind==='lake'&&Math.hypot((x-b.centre_xy_m[0])/(b.size_m[0]/2+b.bank_m),(y-b.centre_xy_m[1])/(b.size_m[1]/2+b.bank_m))<=1)return water(b.surface_z_m,[0,0],0,b.id);
      if(b.kind==='river')for(let i=1;i<b.polyline.length;i++){
        const a=b.polyline[i-1],c=b.polyline[i],dx=c[0]-a[0],dy=c[1]-a[1];
        const t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1)));
        if(Math.hypot(x-a[0]-dx*t,y-a[1]-dy*t)<=Math.max(b.width_start_m,b.width_end_m)/2+b.bank_m)return water(b.surface_z_m,[dx/Math.hypot(dx,dy),dy/Math.hypot(dx,dy)],b.current_mps??RIVER_MPS,b.id);
      }
    }
    return shelf(x,y,z,wet,water);
  };
  // Shape 3: the strip between a river's declared edge and its bank.
  const rivers=[...reaches.map(r=>({id:r.id,line:r.polyline_xyz_m,halves:r.half_widths_m,half:r.half_width_m,mps:r.current_mps})),
    ...bodies.filter(b=>b.kind==='river'&&b.polyline_xyz_m).map(b=>({id:b.id,line:b.polyline_xyz_m,halves:b.half_widths_m,half:Math.max(b.width_start_m??0,b.width_end_m??0)/2,mps:b.current_mps}))];
  // A river's own end is not a bank; where two lines meet (block and reach) it is not an end.
  const tips=rivers.flatMap(r=>[r.line[0],r.line.at(-1)]).filter((p,i,all)=>!all.some((q,k)=>k!==i&&Math.hypot(p[0]-q[0],p[1]-q[1])<1));
  const shelf=(x,y,z,wet,water)=>{
    let best=null;for(const r of rivers){const hit=nearestOnLine(r.line,r.halves,r.half,x,y,RIVER_BANK_M,z);if(hit&&!(hit.distance>=best?.distance))best={...hit,r};}
    if(!best||best.distance<=best.half||!wet(best.surface))return null;
    const [cx,cy]=best.at;if(tips.some(p=>p[0]===cx&&p[1]===cy))return null;
    const ux=(x-cx)/best.distance,uy=(y-cy)/best.distance;
    for(let d=best.half;d<best.distance;d+=2){const z=floorHeight(cx+ux*d,cy+uy*d);if(!(z<best.surface))return null;}
    return water(best.surface,best.flow,best.r.mps??RIVER_MPS,best.r.id);
  };
  return {waterAt};
}

const SURFACE_BAND_M=.35;  // within this of the surface is "surface"

/** Which medium height `z` is in for a `waterAt` result (or null): 'air',
 * 'surface' (within 0.35 m of the surface) or 'under', with `submersion`
 * going 0 to 1 linearly across that band (0 in air, 1 under). */
export function mediumAt(water,z){
  if(!water)return {medium:'air',submersion:0};
  const submersion=Math.max(0,Math.min(1,(water.surface_z+SURFACE_BAND_M-z)/(2*SURFACE_BAND_M)));
  return {medium:submersion===0?'air':submersion===1?'under':'surface',submersion};
}
