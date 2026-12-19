/** Carried items: in the hands, loose, or on the ground. Engine-neutral, x east, y north, z up,
 * metres, deterministic. Every rule takes a state and returns a new one with the events it caused.
 *
 * State, plain JSON for the save: `{[id]: item}` holding only what is in the player's world.
 *   {at: 'carried'}
 *   {at: 'loose', xyz_m, v_mps, t_s, travelled_m, stopped}   dropped and not yet at rest
 *   {at: 'ground', xyz_m}                                     can be picked up
 * This is the one home for where a thing is. Who it is for, whether it arrived and what it went
 * through are the story's, reduced from the events.
 *
 * Events, plain objects without a clock (the caller stamps one); `at` is [x, y, z]:
 *   {event: 'item_taken', item, from}                a cat handed it to the player
 *   {event: 'item_given', item, to}                  the player handed it over; it leaves this state
 *   {event: 'item_dropped', item, at, cause}         it came loose; cause is 'tumble', or 'spill' from the wagon
 *   {event: 'item_wet', item, at}                    it went into water; at most once a drop
 *   {event: 'item_rolled', item, distance_m}         it tumbled along with the player, loose.rolled_m or more
 *   {event: 'item_rested', item, at, moved_m, why}   it lies still and can be picked up. why is null where it
 *                                                    landed, else 'water', 'off_map' or 'unreachable'
 *   {event: 'item_picked_up', item, at}              the player picked it up off the ground
 *   {event: 'item_thrown', item, at}                 he threw it (a toy); it falls and rests like a dropped one
 * In one drop they come in this order: dropped, wet, rolled, rested.
 *
 * No item is ever unreachable. A dropped thing only comes to rest once the player is up on ground that
 * holds them, and the place is found by walking from their feet towards where it landed. If the walk gets
 * there, it lies where it landed; if not (water, a cliff, a wall, the map's edge), at the nearest point
 * the walk reached. So it is always somewhere the player can stand, joined on foot to where they stood.
 *
 * `world = {walk, height, waterAt, hitTest}`: player.json's walk, and the queries of walk.js (height null
 * on water and off the map; hitTest may carry `floor` for decks).
 */
import {safeWalkGround} from '../activities/walk.js';
import {senseGround} from '../activities/balance.js';
import {bodyBusy} from './interact.js';

const STEP=1/60;
const FLOOR_M=.15;  // this close above the ground it is on it

export const createItems=()=>({});
const ids=(state,at)=>Object.keys(state).filter(id=>state[id].at===at).sort();
/** Ids in the player's hands, for interact.js `player.carrying`. */
export const carried=state=>ids(state,'carried');
/** What lies on the ground, as interact.js item candidates. */
export const onGround=state=>ids(state,'ground').map(id=>{const [x,y,z]=state[id].xyz_m;return {id,x,y,z};});

const row=(table,id)=>{const r=table.items[id];if(!r)throw new Error(`Unknown item: ${id}`);return r;};
const same=state=>({state,events:[]});

/** A cat hands the player an item. Nothing happens if it is already in the world. */
export function takeItem(table,state,id,from){
  row(table,id);if(state[id])return same(state);
  return {state:{...state,[id]:{at:'carried'}},events:[{event:'item_taken',item:id,from}]};
}

/** The player hands an item over. Nothing happens unless it is in their hands. */
export function giveItem(state,id,to){
  if(state[id]?.at!=='carried')return same(state);
  const {[id]:_,...rest}=state;
  return {state:rest,events:[{event:'item_given',item:id,to}]};
}

/** The player picks an item up. Nothing happens unless it lies on the ground. */
export function pickUpItem(state,id){
  if(state[id]?.at!=='ground')return same(state);
  return {state:{...state,[id]:{at:'carried'}},events:[{event:'item_picked_up',item:id,at:state[id].xyz_m}]};
}

/** A crash spills everything he carries (the wagon's load): each comes loose from `at` ([x, y, z]) with `v` ([vx, vy])
 * fanned fan_deg apart and up_mps upward, and settles by the rest rules. Events: one item_dropped each, cause 'spill'. */
export function spillItems(table,state,at,v,{fan_deg=40,up_mps=2.2}={}){
  const held=carried(state);if(!held.length)return same(state);
  const next={...state},events=[];
  held.forEach((id,i)=>{
    const a=(i-(held.length-1)/2)*fan_deg*Math.PI/180,[vx,vy]=v;
    next[id]={at:'loose',xyz_m:[...at],v_mps:[vx*Math.cos(a)-vy*Math.sin(a),vx*Math.sin(a)+vy*Math.cos(a),up_mps],t_s:0,travelled_m:0,stopped:false};
    events.push({event:'item_dropped',item:id,at:[...at],cause:'spill'});
  });
  return {state:next,events};
}

/** The player throws an item he holds (a toy, A7): it leaves `at` ([x, y, z]) at `v_mps` and falls like a dropped one. */
export function throwItem(state,id,at,v_mps){
  if(state[id]?.at!=='carried')return same(state);
  return {state:{...state,[id]:{at:'loose',xyz_m:at,v_mps,t_s:0,travelled_m:0,stopped:false}},events:[{event:'item_thrown',item:id,at}]};
}

/** Advance by dt. `mode` is 'walk' on foot, anything else aloft; `body` the player's movement state. A tumble
 * (balance phase, or the bounce of a hard landing) shakes everything loose; a roll on purpose does not. */
export function stepItems(table,state,mode,body,dt,world){
  if(!(dt>0)||!Number.isFinite(dt))return same(state);
  const next={...state},events=[],held=carried(state);
  if(held.length&&mode==='walk'&&(body.balance?.phase==='tumble'||['bounce','tumble'].includes(body.jumpPhase)))held.forEach((id,i)=>{
    const a=(i-(held.length-1)/2)*table.loose.fan_deg*Math.PI/180,vx=body.vx??0,vy=body.vy??0,at=[body.x,body.y,body.z+table.loose.carry_m];
    next[id]={at:'loose',xyz_m:at,v_mps:[vx*Math.cos(a)-vy*Math.sin(a),vx*Math.sin(a)+vy*Math.cos(a),0],t_s:0,travelled_m:0,stopped:false};
    events.push({event:'item_dropped',item:id,at,cause:'tumble'});
  });
  let feet;  // where the player stands, looked up once and only if something waits for it
  let settled=false;  // one a step: the search is the dear part
  for(const id of ids(next,'loose')){
    let item=next[id];
    if(!item.stopped){
      item=next[id]=fall(table,id,item,dt,world);
      if(!item.stopped)continue;
      if(inWater(item,world))events.push({event:'item_wet',item:id,at:item.xyz_m});
      if(item.travelled_m>=table.loose.rolled_m)events.push({event:'item_rolled',item:id,distance_m:item.travelled_m});
    }
    if(settled)continue;
    if(feet===undefined)feet=bodyBusy(mode,body)?null:standing(table,world,body.x,body.y,body.z);
    if(!feet)continue;
    const landed=item.xyz_m,found=walkTowards(table,world,feet,landed);
    next[id]={at:'ground',xyz_m:found.at};settled=true;
    events.push({event:'item_rested',item:id,at:found.at,
      moved_m:found.there?0:Math.hypot(...found.at.map((v,k)=>v-landed[k])),
      why:found.there?null:inWater(item,world)?'water':Number.isFinite(floorAt(world,...landed))?'unreachable':'off_map'});
  }
  return events.length||ids(state,'loose').length?{state:next,events}:same(state);
}

/** For a loaded save: a thing lying where nobody could stand any more (the map changed since) comes loose, and
 * stepItems settles it by the same rule. Returns the state. */
export function recheckItems(table,state,world){
  const next={...state};
  for(const id of Object.keys(state)){
    row(table,id);
    if(state[id].at!=='ground')continue;
    const p=state[id].xyz_m;
    if(!standing(table,world,...p))next[id]={at:'loose',xyz_m:p,v_mps:[0,0,0],t_s:0,travelled_m:0,stopped:true};
  }
  return next;
}

/** The floor under a point: the highest deck no more than `rise` above z, or the terrain; null on water or off the map. */
function floorAt(world,x,y,z,rise=world.walk.max_step_m){
  const t=world.height(x,y),land=Number.isFinite(t),d=world.hitTest?.floor?.(x,y,z+rise,land?t:-Infinity)??null;
  return d!==null&&!(land&&d<=t)?d:land?t:null;
}
function inWater(item,world){
  const [x,y,z]=item.xyz_m;return floorAt(world,x,y,z)===null&&!!world.waterAt?.(x,y);
}

/** One loose item, moved by dt: it falls, then slides with the slope against friction. A solid or a wall of
 * ground stops it dead; so do water and the map's edge, where it waits to be put somewhere better. */
function fall(table,id,item,dt,world){
  const c=table.loose,r=row(table,id).radius_m,s={...item};
  let [x,y,z]=s.xyz_m,[vx,vy,vz]=s.v_mps;
  const floor=(px,py)=>floorAt(world,px,py,z,.1);
  for(let left=dt;left>1e-9&&!s.stopped;left-=STEP){
    const h=Math.min(left,STEP);s.t_s+=h;
    const nx=x+vx*h,ny=y+vy*h,up=r+.05,ahead=floor(nx,ny);
    if(world.hitTest?.([x,y,z+up],[nx,ny,z+up],r)||ahead!==null&&ahead>z+world.walk.max_step_m)vx=vy=0;
    else{s.travelled_m+=Math.hypot(nx-x,ny-y);x=nx;y=ny;}
    const ground=floor(x,y),water=ground===null?world.waterAt?.(x,y):null;
    if(ground===null&&!water){s.stopped=true;break;}
    const base=ground??water.surface_z;
    if(z-base>FLOOR_M||vz<0&&z+vz*h>base){
      vz-=c.gravity_mps2*h;z=Math.max(base,z+vz*h);
      if(z>base)continue;
    }
    z=base;vz=0;
    if(water){s.stopped=true;break;}
    const {grade,downhill}=senseGround(floor,x,y,.4),cos=1/Math.hypot(1,grade);
    vx+=downhill[0]*c.gravity_mps2*grade*cos*h;vy+=downhill[1]*c.gravity_mps2*grade*cos*h;
    const v=Math.hypot(vx,vy),f=Math.min(v,c.friction*c.gravity_mps2*cos*h);
    if(v>0){vx-=vx/v*f;vy-=vy/v*f;}
    if(Math.hypot(vx,vy)<c.rest_mps)s.stopped=true;
  }
  if(s.t_s>=c.max_s)s.stopped=true;
  if(s.stopped)vx=vy=vz=0;
  return {...s,xyz_m:[x,y,z],v_mps:[vx,vy,vz]};
}

/** [x, y, z] if the player could stand there, coming from height `from`, on ground that also holds an item; else null. */
function standing(table,world,x,y,from){
  const z=walkable(world,x,y,from);
  return z!==null&&Math.abs(z-from)<=world.walk.max_step_m&&holds(table,world,x,y,z)?[x,y,z]:null;
}
const walkable=(world,x,y,from)=>safeWalkGround(x,y,world.walk,(px,py)=>floorAt(world,px,py,from),world.hitTest);
const holds=(table,world,x,y,z)=>senseGround((px,py)=>floorAt(world,px,py,z),x,y).grade<=table.rest.max_grade;

/** The height at (x, y) if the player can walk straight there from `a`, by walk.js's step and sweep rules, or null. */
function stride(world,a,x,y){
  const w=world.walk,z=walkable(world,x,y,a[2]);
  if(z===null||Math.abs(z-a[2])>Math.max(w.max_step_m,Math.hypot(x-a[0],y-a[1])*w.max_grade))return null;
  // Over a deck the knee is left out, as in walk.js: tread edges are steps.
  const deck=[a,[x,y,z]].some(p=>p[2]!==world.height(p[0],p[1]));
  for(const h of deck?[.9,1.5]:[w.radius_m,.9,1.5])if(world.hitTest?.([a[0],a[1],a[2]+h],[x,y,z+h],w.radius_m))return null;
  return z;
}

/** Walk from `start` towards `goal`, always on from the closest place reached so far (ties: the first found).
 * Returns {at, there}: the goal itself, or the closest place that holds an item. `start` always does. */
function walkTowards(table,world,start,goal){
  const {cell_m:cell,max_cells,patience_cells}=table.rest,gap=(x,y)=>Math.hypot(x-goal[0],y-goal[1]);
  const open=[{i:0,j:0,p:start,d:gap(start[0],start[1])}],seen=new Set(['0,0']);
  let best=open[0],stale=0;
  // ponytail: a linear scan for the closest open cell; a heap if max_cells grows past a few thousand.
  for(let n=0;open.length&&n<max_cells&&stale<patience_cells;n++){
    let k=0;for(let m=1;m<open.length;m++)if(open[m].d<open[k].d)k=m;
    const [c]=open.splice(k,1);
    if(c.d<=cell*1.5){
      const z=stride(world,c.p,goal[0],goal[1]);
      if(z!==null&&Math.abs(z-goal[2])<=world.walk.max_step_m&&holds(table,world,goal[0],goal[1],z))return {at:[goal[0],goal[1],z],there:true};
    }
    if(c.d<best.d&&holds(table,world,...c.p)){best=c;stale=0;}else stale++;
    for(const [di,dj] of [[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[-1,-1],[1,-1]]){
      const i=c.i+di,j=c.j+dj,key=`${i},${j}`;if(seen.has(key))continue;
      const x=start[0]+i*cell,y=start[1]+j*cell,z=stride(world,c.p,x,y);
      if(z===null)continue;  // not from here; another neighbour may still get there
      seen.add(key);open.push({i,j,p:[x,y,z],d:gap(x,y)});
    }
  }
  return {at:best.p,there:false};
}
