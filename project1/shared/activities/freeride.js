/** Freeride: Cat Ronin on a mountain unicycle, on foot under a speed wing, or both.
 * Engine-neutral. World axes X east, Y north, Z up; SI units; integrate at a fixed 1/120 s.
 * Rules and numbers are freeride.json; its `model` line is the summary.
 *
 * State `mount` is 'unicycle' or 'foot' and `wing` says whether the speed wing is out.
 * On foot the client walks (moves.js) and only hands the body here while it is airborne
 * with the wing out or after stepping off the unicycle in the air; `onFoot` asks for it back.
 *
 * The client supplies `world`:
 *   height(x, y)          riding surface (ride.js createRideHeight)
 *   traction(x, y)        createTraction(): mu, rolling, sink, the surface name and its balance surface
 *   grind.near(p, r)      createGrindIndex(): rail segments {a, b, kind, id} near p
 *   hitTest               the collision index (optional): solids, and `floor` for decks
 *   balance               balance.json, for the tumble
 */
import {createBalance,stepBalance,senseGround} from './balance.js';
import {mixParakiteHandles} from './coupled-flight.js';
import {pilotWeightShift,stepParakitePrototype,wingPrototype} from './parakite-dynamics.js';
import {rotationalFlightSnapshot,rotateFlightVector} from './rotational-flight.js';

const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);};
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const len=a=>Math.hypot(a[0],a[1],a[2]),scale=(a,k)=>[a[0]*k,a[1]*k,a[2]*k];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];

/** Integer hash to [0, 1): the pocket layout is a pure function of the cell and seed, so every
 * client and every run finds the same mud in the same place. */
export function cellHash(i,j,seed){
  let h=Math.imul(i|0,374761393)+Math.imul(j|0,668265263)+Math.imul(seed|0,1442695041)|0;
  h=Math.imul(h^h>>>13,1274126177);h^=h>>>16;return (h>>>0)/4294967296;
}

/** How deep (0-1) a point sits in one kind of pocket: jittered round patches, one chance per
 * `cell_m` cell, a `share` of the cells holding one, soft over `edge` of the radius. */
export function pocketWeight(x,y,share,cell,edge,seed){
  const ci=Math.floor(x/cell),cj=Math.floor(y/cell);let w=0;
  for(let j=cj-1;j<=cj+1;j++)for(let i=ci-1;i<=ci+1;i++){
    if(cellHash(i,j,seed)>=share)continue;
    const cx=(i+.2+.6*cellHash(i,j,seed+1))*cell,cy=(j+.2+.6*cellHash(i,j,seed+2))*cell,r=cell*(.35+.4*cellHash(i,j,seed+3));
    w=Math.max(w,1-smooth(r*(1-edge),r,Math.hypot(x-cx,y-cy)));
  }
  return w;
}

/** Traction under a point. `classify(x, y)` names what the client draws there (a key of
 * `config.terrain`: snow, stone, trail, grass, litter, bare, waterside, deck); the core adds
 * its pockets and blends their mu, rolling and sink in over the pocket's soft edge. */
export function createTraction(config,classify){
  const p=config.pockets;
  return (x,y,override=null)=>{
    const key=override??classify(x,y),t=config.terrain[key]??config.terrain.bare;
    let name=t.base,{mu,rolling,sink}=config.surfaces[t.base],depth=0;
    t.pockets.forEach(([pocket,share],k)=>{
      const w=pocketWeight(x,y,share,p.cell_m,p.edge,p.seed+k*101+key.length*7919);if(w<=0)return;
      const q=config.surfaces[pocket];mu+=(q.mu-mu)*w;rolling+=(q.rolling-rolling)*w;sink+=(q.sink-sink)*w;
      if(w>.5){name=pocket;depth=w;}
    });
    return {terrain:key,name,label:config.surfaces[name].label,mu,rolling,sink,pocket:depth,balance:t.balance};
  };
}

/** Grindable edges of one asset, in its own frame (glTF, +Y up): a creased or open edge that
 * runs within `edge_max_slope` of level and has every face it borders falling away below it.
 * That is a roof ridge or eave, a deck or wall top, a railing's top; never a floor's inner seam
 * or an underside. Flat [ax, ay, az, bx, by, bz, ...]. */
export function grindEdges(triangles,config){
  const G=config.grind,key=(o)=>`${Math.round(triangles[o]*100)},${Math.round(triangles[o+1]*100)},${Math.round(triangles[o+2]*100)}`;
  const edges=new Map();
  for(let t=0;t*9<triangles.length;t++)for(let e=0;e<3;e++){
    const a=t*9+e*3,b=t*9+(e+1)%3*3,c=t*9+(e+2)%3*3,ka=key(a),kb=key(b),k=ka<kb?ka+'|'+kb:kb+'|'+ka;
    let edge=edges.get(k);if(!edge){edge={a,b,opposite:[]};edges.set(k,edge);}edge.opposite.push(c);
  }
  const out=[],at=o=>[triangles[o],triangles[o+1],triangles[o+2]];
  for(const {a,b,opposite} of edges.values()){
    const A=at(a),B=at(b),e=sub(B,A),l=len(e);
    if(l<G.edge_min_m||Math.abs(e[1])/Math.hypot(e[0],e[2])>G.edge_max_slope||opposite.length>2)continue;
    const away=opposite.map(o=>{const w=sub(at(o),A),d=sub(w,scale(e,dot(w,e)/(l*l))),n=len(d);return n>1e-6?scale(d,1/n):null;}).filter(Boolean);
    if(!away.length||away.some(d=>d[1]>.2))continue;
    if(away.length===2&&dot(away[0],away[1])<-.94)continue;    // a flat seam, not an edge
    out.push(...A,...B);
  }
  return out;
}

/** Rails to grind: static polylines (structure edges, gondola cables) binned by `cell_m`, and
 * branches read live from the collision index's branchesNear. `lines` is [{kind, id, points}]. */
export function createGrindIndex(lines,config,branchesNear=null){
  const G=config.grind,cell=G.cell_m,cells=new Map();
  const put=(i,j,seg)=>{const k=i+','+j;let list=cells.get(k);if(!list)cells.set(k,list=[]);list.push(seg);};
  let count=0;
  for(const line of lines)for(let k=0;k+1<line.points.length;k++){
    const a=line.points[k],b=line.points[k+1];if(len(sub(b,a))<1e-3)continue;
    const seg={a,b,kind:line.kind,id:`${line.id}:${k}`};count++;
    // Every cell the segment's box touches, padded by the catch reach.
    for(let j=Math.floor((Math.min(a[1],b[1])-G.catch_m)/cell);j<=Math.floor((Math.max(a[1],b[1])+G.catch_m)/cell);j++)
      for(let i=Math.floor((Math.min(a[0],b[0])-G.catch_m)/cell);i<=Math.floor((Math.max(a[0],b[0])+G.catch_m)/cell);i++)put(i,j,seg);
  }
  function near(p,r){
    const out=new Set();
    for(let j=Math.floor((p[1]-r)/cell);j<=Math.floor((p[1]+r)/cell);j++)for(let i=Math.floor((p[0]-r)/cell);i<=Math.floor((p[0]+r)/cell);i++)
      for(const seg of cells.get(i+','+j)??[])out.add(seg);
    const list=[...out];
    // A branch is ridden on its top: the path's centreline lifted by its radius.
    for(const b of branchesNear?.(p,r+1)??[])for(let k=1;k<b.path.length;k++){
      const q=b.path[k-1],w=b.path[k];if(Math.min(q[3],w[3])<G.min_branch_radius_m)continue;
      list.push({a:[q[0],q[1],q[2]+q[3]],b:[w[0],w[1],w[2]+w[3]],kind:'branch',id:`${b.id}:${k}`});
    }
    return list;
  }
  return {near,count};
}

/** Closest point on segment ab to p: {t, point, gap}. */
export function closestOnSegment(a,b,p){
  const d=sub(b,a),t=clamp(dot(sub(p,a),d)/(dot(d,d)||1),0,1),point=[a[0]+d[0]*t,a[1]+d[1]*t,a[2]+d[2]*t];
  return {t,point,gap:len(sub(p,point))};
}

export function startFreeride(config,{x,y,z,heading=0,vx=0,vy=0,vz=0,mount='unicycle',wing=false,grounded=true}){
  if(config.version!==1)throw new Error(`Unsupported freeride rules version: ${config.version}`);
  return {mode:'unicycle',mount,wing,x,y,z,vx,vy,vz,heading,lean:0,pitch:0,bank:0,grounded,airtime:0,poise:1,dig:0,slip:0,
    surface:null,terrain:null,mu:0,grind:null,grindCool:0,grindDistance:0,tumble:null,flail:false,onFoot:false,wheel:0,
    distance:0,topSpeed:0,startZ:z,event:null,impact:0};
}

/** The floor under a point for a body at height z: the terrain, or a walkable deck no more than
 * half a metre above it (collision.js hit.floor), as walking reads one. */
function floorAt(world,x,y,z){
  const t=world.height(x,y),d=world.hitTest?.floor?.(x,y,z+.5,Number.isFinite(t)?t:-Infinity)??null;
  return d!==null&&d>t?{z:d,deck:true}:{z:t,deck:false};
}

/** The speed wing's acceleration (m/s^2, world) for the body's velocity: lift across it at
 * the bank, drag along it. Trim flight carries the weight at trim_mps on the glide ratio;
 * the brakes flare (more lift and drag), pushing on is the speed bar. */
export function wingAccel(s,input,config){
  const w=config.wing,g=config.gravity_mps2,v=[s.vx,s.vy,s.vz],V=len(v);
  if(V<.5)return [0,0,0];
  const d=scale(v,1/V),flare=clamp(input.brake||0,0,1),bar=clamp(input.push||0,0,1);
  const lift=g*(V/w.trim_mps)**2*(1+flare*w.flare_lift-bar*w.bar_lift),drag=lift/w.glide*(1+flare*w.flare_drag);
  let up=sub([0,0,1],scale(d,d[2]));const n=len(up);up=n>1e-6?scale(up,1/n):[1,0,0];
  const right=cross(d,up),c=Math.cos(s.bank),k=Math.sin(s.bank);
  return [0,1,2].map(i=>(up[i]*c+right[i]*k)*lift-d[i]*drag);
}

/** input: steer -1..1 (positive right), push 0..1 (pedal; in the air the speed bar), brake 0..1
 * (brake, back-pedal; in the air the flare), dig 0..1 (press down), tuck 0..1, jump (an edge),
 * stick [x, y] (world direction asked for, for the tumble). */
const speedWings=new WeakMap();
/** The speed wing on the rotational (Speedflying) solver: the parakite's settings with this
 * wing's own size and trim. Its sink comes from the glide ratio so trim glide stays 3.2; the
 * shared masses, lines and stall come from flight.json's coupled rules.
 * ponytail: one pilot mass (rider plus unicycle) on foot and riding, and the rider's freeride
 * drag area for the pilot body; split them if foot flight needs its own feel. */
export function speedWingModel(config,flight){
  if(speedWings.get(config.wing)?.flight!==flight){
    const w=config.wing,{label,span_m,chord_m,arc_m,canopy_height_m,trim_mps}=w;
    speedWings.set(config.wing,{flight,model:wingPrototype({...flight.modes.parakite,label,span_m,chord_m,arc_m,canopy_height_m,trim_mps,sink_mps:trim_mps/w.glide},
      {...flight.coupled,pilot_mass_kg:config.unicycle.mass_kg,pilot_drag_area_m2:config.unicycle.cda_m2})});
  }
  return speedWings.get(config.wing).model;
}

const dropWing=s=>{delete s.wingRotation;delete s.wingHandles;delete s.wingShift;delete s.wingLift;return s;};

/** Steps freeride. With the wing out and `world.flight` (flight.json) given, the speed wing flies
 * on the rotational solver: its pull on the rider is the wing's acceleration (the whole solver
 * acceleration in free air, the line pull on the ground), freeride moves the body as ever, and
 * the solver's rider is then pinned to where freeride put him. Without `world.flight`, or with
 * wing.solver 'simple', the wing is wingAccel's point-mass formula. */
export function stepFreeride(state,input,dt,config,world){
  if(!state.wing||!world.flight||config.wing.solver==='simple'){
    const s=stepFreerideBody(state,input,dt,config,world,null);
    return state.wingRotation&&!s.wing?dropWing(s):s;
  }
  const model=speedWingModel(config,world.flight),{rules}=model,g=config.gravity_mps2,m=rules.pilot_mass_kg;
  const hang=st=>[st.x,st.y,st.z+rules.harness_height_m];
  const v=[state.vx,state.vy,state.vz],flat=Math.hypot(v[0],v[1]);
  const before=state.wingRotation??model.initial(hang(state),{heading:flat<.5||v[0]*Math.cos(state.heading)+v[1]*Math.sin(state.heading)<0?state.heading:Math.atan2(v[1],v[0]),velocity:v,alignToVelocity:true});
  const steer=clamp(input.steer||0,-1,1);
  const handles=mixParakiteHandles(state.wingHandles??[.45,.45],model.turnRules,clamp((input.brake||0)-(input.push||0),-1,1),steer,0,0,dt);
  const wingShift=pilotWeightShift(state.wingShift??0,steer,model.turnRules,dt);
  const flown=stepParakitePrototype(before,model,dt,{controls:{handles:[handles[1],handles[0]],steer:wingShift}});
  const {pilot,lines}=rotationalFlightSnapshot(flown,model.rig);
  const ground=lines.reduce((sum,line)=>sum.map((value,i)=>value+line.forceOnPilot[i]/m),[0,0,0]);
  const air=[0,1,2].map(i=>(pilot.velocity[i]-before.pilot.velocity[i])/dt+(i===2?g:0));
  const left=rotateFlightVector(before.wing.orientation,[0,1,0]);
  const s=stepFreerideBody({...state,bank:Math.asin(clamp(left[2],-1,1))},input,dt,config,world,{ground,air});
  // Pin the solver's rider to freeride's body and book the change as contact work, as flight's
  // updateRotationalContact does. In free air the wing moves with him (the gap is only the two
  // integrators' difference); held by the ground, a rail or a tumble, only he is held and the
  // lines take up the rest.
  const free=!s.grounded&&!s.grind&&!s.tumble,shift=free?sub(hang(s),pilot.position):[0,0,0];
  const energy=rotationalFlightSnapshot(flown,model.rig).energyJ;
  const pinned={...flown,pilot:{...flown.pilot,position:hang(s),velocity:[s.vx,s.vy,s.vz]},
    wing:{...flown.wing,position:flown.wing.position.map((value,i)=>value+shift[i])}};
  const after=rotationalFlightSnapshot(pinned,model.rig).energyJ;
  pinned.ledger={...flown.ledger,energyJ:after,contactWorkJ:(flown.ledger.contactWorkJ??0)+after-energy};
  const up=rotateFlightVector(pinned.wing.orientation,[0,1,0]);
  Object.assign(s,{wingRotation:pinned,wingHandles:handles,wingShift,wingLift:ground[2],bank:Math.asin(clamp(up[2],-1,1))});
  if(free)s.lean=s.bank;
  return s;
}

function stepFreerideBody(state,input,dt,config,world,rotational){
  const s={...state};s.event=null;s.impact=0;
  s.dig+=((clamp(input.dig||0,0,1))-s.dig)*Math.min(1,dt/config.dig.rise_s);
  s.grindCool=Math.max(0,s.grindCool-dt);
  if(s.wing&&!rotational)s.bank+=(clamp(input.steer||0,-1,1)*config.wing.max_bank_rad-s.bank)*Math.min(1,dt*config.wing.bank_per_s);else if(!s.wing)s.bank*=Math.exp(-dt*4);
  if(s.tumble)return stepTumble(s,input,dt,config,world);
  if(s.grind)return stepGrind(s,input,dt,config,world);
  const g=config.gravity_mps2,u=config.unicycle,uni=s.mount==='unicycle';
  const steer=clamp(input.steer||0,-1,1),push=clamp(input.push||0,0,1),brake=clamp(input.brake||0,0,1),tuck=clamp(input.tuck||0,0,1);
  const before=[s.x,s.y,s.z],aero=rotational?(s.grounded&&uni?rotational.ground:rotational.air):s.wing?wingAccel(s,input,config):[0,0,0];
  const cda=u.cda_m2*(1-tuck*(1-u.tuck_cda_fraction));
  if(s.grounded&&uni){
    const floor=floorAt(world,s.x,s.y,s.z),h=(x,y)=>floorAt(world,x,y,s.z).z;
    const t=world.traction(s.x,s.y,floor.deck?'deck':null);s.surface=t.name;s.terrain=t.terrain;
    const gx=(h(s.x+1,s.y)-h(s.x-1,s.y))/2,gy=(h(s.x,s.y+1)-h(s.x,s.y-1))/2,incline=1+gx*gx+gy*gy,cos=1/Math.sqrt(incline);
    // Gravity along the incline, projected to the horizontal, and the wing's pull in the plane.
    s.vx+=(-g*gx/incline+aero[0])*dt;s.vy+=(-g*gy/incline+aero[1])*dt;
    // A unicycle twists on the spot; at speed the lean limits the turn. The heading turns; the
    // velocity only follows as far as the tyre grips (below).
    const hx0=Math.cos(s.heading),hy0=Math.sin(s.heading),along=s.vx*hx0+s.vy*hy0;
    const rate=Math.min(u.pivot_rps,g*Math.tan(u.max_lean_deg*Math.PI/180)/Math.max(Math.abs(along),.1));
    s.heading-=steer*rate*dt;
    const hx=Math.cos(s.heading),hy=Math.sin(s.heading);
    // The wing unloads the tyre: less normal force, less grip. Enough of it and the rider flies.
    const normal=Math.max(0,g*cos-aero[2]*cos);
    s.mu=t.mu*(1+config.dig.grip_gain*s.dig);const capacity=s.mu*normal;
    let V=Math.hypot(s.vx,s.vy);const fwd=s.vx*hx+s.vy*hy;
    // Pedals drive up to their cadence limit; brake slows, and from a stand it pedals backward.
    let drive=0;
    if(push>0&&fwd<u.pedal_limit_mps)drive+=u.power_w*push/(u.mass_kg*Math.max(Math.abs(fwd),1.5));
    if(brake>0)drive+=fwd>.6?-brake*u.brake_g*g:fwd>-u.reverse_mps?-brake*2.5:0;
    // The traction circle: what the rider asks of the tyre (drive or brake along the wheel, and
    // the centripetal pull that swings the velocity onto the wheel's line), scaled back to what
    // mu times the load can give. What is left over is a slide.
    const back=fwd<0,line=Math.atan2(back?-hy:hy,back?-hx:hx),off=Math.atan2(Math.sin(line-Math.atan2(s.vy,s.vx)),Math.cos(line-Math.atan2(s.vy,s.vx)));
    const swing=V>.3?off*u.grip_per_s:0,lat=V*Math.abs(swing),need=Math.hypot(drive,lat),k=need>capacity?capacity/need:1;
    s.slip=need>1e-6?1-k:0;
    if(V>.3){const turn=clamp(swing*k*dt,-Math.abs(off),Math.abs(off)),c=Math.cos(turn),n=Math.sin(turn);[s.vx,s.vy]=[s.vx*c-s.vy*n,s.vx*n+s.vy*c];}
    else{s.vx=hx*fwd;s.vy=hy*fwd;}
    s.vx+=hx*drive*k*dt;s.vy+=hy*drive*k*dt;
    // Rolling resistance, harder when dug into soft ground, and air drag; never past a stop.
    V=Math.hypot(s.vx,s.vy);
    const resist=t.rolling*(1+config.dig.rolling_gain*s.dig*t.sink)*normal*dt+.5*config.air_density_kgpm3*cda*V*V/u.mass_kg*dt,keep=V>0?Math.max(0,V-resist)/V:0;
    s.vx*=keep;s.vy*=keep;
    const omega=V>.3?swing*k:0;
    // Lean is positive into a right turn, as ride.js and the wing's bank have it.
    s.lean+=(clamp(Math.atan(-V*omega/g),-1.2,1.2)-s.lean)*Math.min(1,dt*8);
    s.pitch=Math.atan(gx*hx+gy*hy);s.wheel+=(s.vx*hx+s.vy*hy)/u.wheel_radius_m*dt;
    if(s.slip<.05)s.poise=Math.min(1,s.poise+config.poise.regen_per_s*dt);
    else s.poise-=s.slip*config.poise.slip_drain_per_s*dt;
    if(s.poise<=0)return startTumble(s,config,'slide');
    if(input.jump||s.wing&&aero[2]>g*cos*config.wing.liftoff_fraction){
      // A hop loaded by pressing down springs higher.
      if(input.jump){s.vz=Math.max(s.vz,0)+u.hop_mps*(1+config.dig.hop_gain*s.dig);s.event='hop';}
      else{s.vz=Math.max(s.vz,.5);s.event='liftoff';}   // the wing unweights him off the snow
      s.grounded=false;s.airtime=0;
    }
  }else{
    // The rotational wing's acceleration already carries the rider's air drag.
    const V=Math.hypot(s.vx,s.vy,s.vz),drag=V>0&&!rotational?.5*config.air_density_kgpm3*cda*V/u.mass_kg:0;
    s.vx+=(aero[0]-drag*s.vx)*dt;s.vy+=(aero[1]-drag*s.vy)*dt;s.vz+=(aero[2]-g-drag*s.vz)*dt;
    // Under the wing he faces where he flies; without it he can spin the unicycle.
    if(s.wing&&Math.hypot(s.vx,s.vy)>1)s.heading=Math.atan2(s.vy,s.vx);
    else s.heading-=steer*u.air_spin_rps*dt;
    s.lean=s.wing?s.bank:s.lean*Math.exp(-dt*3);
    s.slip=0;s.mu=0;
  }
  s.x=clamp(s.x+s.vx*dt,-config.world_limit_m,config.world_limit_m);s.y=clamp(s.y+s.vy*dt,-config.world_limit_m,config.world_limit_m);
  const floor=floorAt(world,s.x,s.y,s.z).z;
  if(s.grounded){
    // As ride.js: leave the ground at a lip, otherwise follow it at the slope's own vertical speed.
    const tau=config.liftoff_lookahead_s,free=s.z+s.vz*dt-.5*g*dt*dt;
    if(floor<free&&floorAt(world,s.x+s.vx*tau,s.y+s.vy*tau,s.z).z<free+s.vz*tau-.5*g*tau*tau-config.absorb_m){s.grounded=false;s.airtime=0;s.z=free;s.vz-=g*dt;}
    else{const v=Math.hypot(s.vx,s.vy),behind=v>.1?floorAt(world,s.x-s.vx/v,s.y-s.vy/v,s.z).z:floor;s.vz=Math.min((floor-behind)*v,s.vz+2*g*dt);s.z=floor;}
  }else{
    s.z+=s.vz*dt;s.airtime+=dt;
    if(uni&&!s.grindCool){const caught=catchGrind(s,before,config,world);if(caught)return caught;}
    if(s.z<=floor){
      const h=(x,y)=>floorAt(world,x,y,s.z+1).z;
      const gx=(h(s.x+1,s.y)-h(s.x-1,s.y))/2,gy=(h(s.x,s.y+1)-h(s.x,s.y-1))/2,n=Math.hypot(gx,gy,1);
      const into=-(s.vz-gx*s.vx-gy*s.vy)/n,limit=(uni?u.crash_landing_mps:config.wing.foot_crash_mps)+config.dig.landing_absorb_mps*s.dig;
      s.impact=into;
      s.vx-=into*gx/n;s.vy-=into*gy/n;s.vz=gx*s.vx+gy*s.vy;s.z=floor;s.grounded=true;
      if(!uni){s.onFoot=true;s.event=into>limit||s.flail?'tumble_foot':'land';return s;}
      if(into>limit||s.flail)return startTumble(s,config,'landing');
      s.poise-=Math.max(0,into-config.poise.landing_soft_mps)*config.poise.landing_drain_per_mps;s.event='land';
      if(s.poise<=0)return startTumble(s,config,'landing');
    }else if(s.poise<=0)s.flail=true;
  }
  const r=uni?u.body_radius_m:.3,hit=world.hitTest?.([before[0],before[1],before[2]+u.body_height_m],[s.x,s.y,s.z+u.body_height_m],r);
  if(hit){
    const v=Math.hypot(s.vx,s.vy);s.x=before[0];s.y=before[1];s.z=before[2];
    if(v<config.poise.hit_mps){s.vx=s.vy=0;}
    else{s.vx*=-.25;s.vy*=-.25;s.vz=Math.min(s.vz,0);
      if(uni)return startTumble(s,config,hit.kind??'hit');s.event='tumble_foot';s.onFoot=s.grounded;s.flail=true;}
  }
  s.distance+=Math.hypot(s.x-before[0],s.y-before[1]);s.topSpeed=Math.max(s.topSpeed,Math.hypot(s.vx,s.vy,s.vz));
  return s;
}

/** The hub (where the pedals meet the wheel's centre) catches a rail it drops onto from above or
 * meets level, unless rising faster than max_rise_mps. */
function catchGrind(s,before,config,world){
  const G=config.grind,R=config.unicycle.wheel_radius_m,hub=[s.x,s.y,s.z+R],step=Math.hypot(s.x-before[0],s.y-before[1],s.z-before[2]);
  if(s.vz>G.max_rise_mps||!world.grind)return null;
  let best=null;
  for(const seg of world.grind.near(hub,G.catch_m+step)){
    const c=closestOnSegment(seg.a,seg.b,hub);
    if(c.gap>G.catch_m||hub[2]<c.point[2]-.12)continue;
    if(!best||c.gap<best.c.gap)best={seg,c};
  }
  if(!best)return null;
  const {seg,c}=best,d=sub(seg.b,seg.a),L=len(d),T=scale(d,1/L),v=dot([s.vx,s.vy,s.vz],T);
  // Arriving across the rail tips the body toward where it was going.
  const across=cross(T,[0,0,1]),drift=dot([s.vx,s.vy,0],across);
  s.grind={a:seg.a,b:seg.b,kind:seg.kind,id:seg.id,t:c.t,v,phi:clamp(drift*.04,-.3,.3),phiV:0};
  s.grounded=false;s.airtime=0;s.event='grind_start';s.grindDistance=0;s.flail=false;
  return placeOnGrind(s,config);
}

function placeOnGrind(s,config){
  const gr=s.grind,d=sub(gr.b,gr.a),T=scale(d,1/len(d)),R=config.unicycle.wheel_radius_m,dir=gr.v<0?-1:1;
  s.x=gr.a[0]+d[0]*gr.t;s.y=gr.a[1]+d[1]*gr.t;s.z=gr.a[2]+d[2]*gr.t-R;
  s.vx=T[0]*gr.v;s.vy=T[1]*gr.v;s.vz=T[2]*gr.v;
  if(Math.hypot(T[0],T[1])>.1)s.heading=Math.atan2(T[1]*dir,T[0]*dir);
  s.pitch=Math.asin(clamp(T[2]*dir,-1,1));s.lean=gr.phi;
  return s;
}

function leaveGrind(s,config,event){
  s.grind=null;s.grindCool=config.grind.cooldown_s;s.grounded=false;s.airtime=0;s.event=event;return s;
}

/** Riding a rail: gravity along it, a little friction, and a lean phi that tips like an
 * inverted pendulum (less at speed), is thrown outward where the rail turns, answers the steer
 * and is pulled back to centre. Generous by design: it flavours a line, it is not the game. */
function stepGrind(s,input,dt,config,world){
  const G=config.grind,g=config.gravity_mps2,gr={...s.grind};s.grind=gr;
  const d=sub(gr.b,gr.a),L=len(d),T=scale(d,1/L);
  gr.v+=-g*T[2]*dt;
  const f=G.friction*g*dt;gr.v=Math.abs(gr.v)<=f&&Math.abs(gr.v)<G.stick_mps?0:gr.v-Math.sign(gr.v)*f;
  const stab=1/(1+Math.abs(gr.v)/G.stable_mps);
  gr.phiV+=((g/G.lean_height_m)*Math.sin(gr.phi)*G.tip_gain*stab+clamp(input.steer||0,-1,1)*G.steer_rps2-G.assist_per_s2*gr.phi-G.damping_per_s*gr.phiV)*dt;
  gr.phi+=gr.phiV*dt;
  if(input.jump){
    placeOnGrind(s,config);s.vz+=G.hop_mps*(1+config.dig.hop_gain*s.dig);
    const across=cross(T,[0,0,1]);s.vx+=across[0]*gr.phi*1.5;s.vy+=across[1]*gr.phi*1.5;
    return leaveGrind(s,config,'grind_hop');
  }
  if(Math.abs(gr.phi)>G.fall_rad){
    // Off the side he leans to: a lost grind costs poise, not the run.
    placeOnGrind(s,config);const across=cross(T,[0,0,1]),side=Math.sign(gr.phi)*1.4;
    s.vx+=across[0]*side;s.vy+=across[1]*side;s.poise-=config.poise.lost_grind;if(s.poise<=0)s.flail=true;
    return leaveGrind(s,config,'grind_lost');
  }
  let t=gr.t+gr.v*dt/L;s.grindDistance+=Math.abs(gr.v)*dt;
  if(t<0||t>1){
    // Run on to a rail continuing from this end, else fly off it.
    const end=t>1?gr.b:gr.a,dir=gr.v>=0?T:scale(T,-1);let next=null;
    for(const seg of world.grind?.near(end,G.join_m)??[]){
      if(seg.id===gr.id)continue;
      for(const [from,to] of [[seg.a,seg.b],[seg.b,seg.a]]){
        if(len(sub(from,end))>G.join_m)continue;
        const e=sub(to,from),n=len(e),c=dot(e,dir)/n;
        if(c>.6&&(!next||c>next.c))next={seg,from,to,c,n};
      }
    }
    if(!next){t=clamp(t,0,1);gr.t=t;placeOnGrind(s,config);return leaveGrind(s,config,'grind_end');}
    // Where the rail turns, the lean is thrown outward by the turn and the speed.
    const e=scale(sub(next.to,next.from),1/next.n),turn=Math.atan2(dir[0]*e[1]-dir[1]*e[0],dir[0]*e[0]+dir[1]*e[1]);
    gr.phiV+=G.curve_gain*Math.abs(gr.v)*turn;
    const speed=Math.abs(gr.v)*Math.max(0,next.c);
    Object.assign(gr,{a:next.from,b:next.to,id:next.seg.id,kind:next.seg.kind,t:0,v:speed});
    return placeOnGrind(s,config);
  }
  gr.t=t;placeOnGrind(s,config);s.distance+=Math.abs(gr.v)*dt;s.topSpeed=Math.max(s.topSpeed,Math.abs(gr.v));
  return s;
}

/** Down: the body is moved by shared/activities/balance.js (trip, tumble, slide, recover, roll). */
export function startTumble(s,config,reason){
  s.tumble={balance:{...createBalance(),phase:'trip',budget:0,vx:s.vx,vy:s.vy},recover:0,reason,remount:s.mount==='unicycle',spin:0};
  s.grind=null;s.grounded=true;s.vz=0;s.flail=false;s.event='tumble';s.slip=0;return s;
}

/** Someone has gone for the rider (shared/play/ghost-race.js): `push` [vx, vy] shoves him, and `poise` is what it costs
 * his balance, which puts him down when there is none left; a blade in the spokes stops the wheel dead. */
export function strikeRider(state,{kind,push=[0,0],poise=0},config){
  if(state.tumble||state.mount!=='unicycle')return state;
  const s={...state,vx:state.vx+push[0],vy:state.vy+push[1],poise:state.poise-poise};
  if(kind==='spokes')return s.grounded?startTumble(s,config,'spokes'):{...s,flail:true};
  return s.poise<=0?s.grounded?startTumble(s,config,'shoved'):{...s,flail:true}:{...s,event:'shoved'};
}

/** While down, the player can shorten it: steer with the tumble (stick along the motion), dig in
 * to bite and slow it, then jump once the recovery has built to pop back up rolling. Pushing
 * against the fall or jumping too soon spends the recovery. Otherwise he stands up when the
 * balance does, back on the unicycle unless B put it away. */
function stepTumble(s,input,dt,config,world){
  const T=config.tumble,tb={...s.tumble};s.tumble=tb;
  const floor=(x,y)=>floorAt(world,x,y,s.z).z;
  const sense=senseGround(floor,s.x,s.y),surface=world.traction(s.x,s.y);
  let bal=tb.balance;const v=Math.hypot(bal.vx,bal.vy),[ix,iy]=input.stick??[0,0],im=Math.hypot(ix,iy);
  if(im>.3){
    if(v>.5){const al=(ix*bal.vx+iy*bal.vy)/(im*v);tb.recover+=(al>0?al*T.align_per_s:al*T.against_per_s)*dt;}
    else tb.recover+=T.align_per_s*.5*dt;
  }
  if(input.dig)tb.recover+=T.dig_per_s*dt;
  tb.recover=clamp(tb.recover,0,1);
  bal=stepBalance(bal,{surface:surface.balance,grade:sense.grade,downhill:sense.downhill},{vx:bal.vx,vy:bal.vy},{tuck:!!input.tuck,x:ix,y:iy},dt,world.balance);
  if(input.dig){const k=Math.exp(-T.dig_drag_per_s*dt);bal={...bal,vx:bal.vx*k,vy:bal.vy*k};}
  tb.balance=bal;tb.spin=bal.spin;
  const before=[s.x,s.y,s.z];
  s.x+=bal.vx*dt;s.y+=bal.vy*dt;s.z=floor(s.x,s.y);
  if(world.hitTest?.([before[0],before[1],before[2]+.5],[s.x,s.y,s.z+.5],.3)){s.x=before[0];s.y=before[1];s.z=before[2];tb.balance={...bal,vx:0,vy:0};}
  s.vx=tb.balance.vx;s.vy=tb.balance.vy;s.vz=0;s.surface=surface.name;s.terrain=surface.terrain;
  s.distance+=Math.hypot(s.x-before[0],s.y-before[1]);
  const speed=Math.hypot(s.vx,s.vy);
  if(input.jump&&bal.phase!=='steady'){
    if(tb.recover>=T.pop_ready){
      // Popped: back up, on whatever he was riding, carrying most of the tumble's speed.
      s.tumble=null;s.mount=tb.remount?'unicycle':'foot';s.vx*=T.pop_speed_keep;s.vy*=T.pop_speed_keep;s.vz=T.pop_hop_mps;
      if(speed>.3)s.heading=Math.atan2(s.vy,s.vx);
      s.grounded=false;s.airtime=0;s.poise=T.pop_poise;s.event='pop';s.lean=0;return s;
    }
    tb.recover=Math.max(0,tb.recover-T.pop_cost);s.event='pop_miss';
  }
  if(bal.phase==='steady'){
    s.tumble=null;s.vx=s.vy=0;s.poise=T.remount_poise;s.lean=0;s.event='stood';
    if(tb.remount)s.mount='unicycle';else{s.mount='foot';s.onFoot=true;}
  }
  return s;
}
