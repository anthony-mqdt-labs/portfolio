/** Ronin's wagon (docs/superpowers/specs/2026-12-16-wagon-design.md): pulled behind him on foot, ridden down slopes by
 * the ride rules (shared/activities/ride.js, mode 'wagon'): he runs it up, hops in, and too hard a turn for too long tips it. Engine-neutral, x east,
 * y north, z up, metres, radians from east. Rules are wagon.json.
 *
 * Wagon state, plain JSON: {x, y, z, heading} where it stands; it is the courier's to keep.
 */
const G=9.81,clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

/** The wagon as hollis hands it over: tow_m behind `player`. */
export function placeWagon(rules,player,height){
  const h=player.heading??0,x=player.x-Math.cos(h)*rules.tow.tow_m,y=player.y-Math.sin(h)*rules.tow.tow_m;
  return {x,y,z:height(x,y)??player.z,heading:h};
}

/** Pulled: the axle follows a hitch at his hips like a trailer (the tongue turns to point at him, the axle keeps tow_m
 * behind). `onFoot` false (flying, swimming, climbing): it stays put. On foot within pick_m of it: he has it again;
 * more than fetch_m off: it comes along (he travelled). `hitTest`: the world's solids, if it should go round them. Returns {wagon, towing},
 * and `left`, where it stood, when it came along: what had spilled there comes too (spilledBy). */
export function towWagon(rules,w,player,onFoot,towing,height,hitTest=null){
  const {tow_m,pick_m,fetch_m,radius_m}=rules.tow,d=Math.hypot(player.x-w.x,player.y-w.y);
  if(!onFoot)return {wagon:w,towing:false};
  if(d>fetch_m)return {wagon:placeWagon(rules,player,height),towing:true,left:w};
  if(!towing&&d>pick_m)return {wagon:w,towing:false};
  const h=Math.atan2(player.y-w.y,player.x-w.x);let x=player.x-Math.cos(h)*tow_m,y=player.y-Math.sin(h)*tow_m;
  // Round a trunk or a wall, not through it (collision.js pushOut); one it cannot be pushed clear of is let by.
  const out=hitTest?.pushOut?.([[x,y,(height(x,y)??w.z)+radius_m+.1]],radius_m,{horizontal:true});
  if(out?.offset){x+=out.offset[0];y+=out.offset[1];}
  return {wagon:{x,y,z:height(x,y)??w.z,heading:h},towing:true};
}

/** What lies about the wagon where it stood (`ground`: items.js onGround), by id: a spill he slid too far from to walk back for. */
export const spilledBy=(rules,w,ground)=>ground.filter(i=>Math.hypot(i.x-w.x,i.y-w.y)<=rules.tow.gather_m).map(i=>i.id);

/** What riding would come to from here, facing the way he does: 'roll' (the hill carries it), 'shove' (it rolls a few metres
 * for a push) or null. It is worked out from the same slope and surface drag the ride itself has, so a ride offered as
 * 'roll' goes. `world`: {surfaceAt(x, y), hitTest, waterAt}, each optional; a surface it does not know drags the most. */
export function rideOffer(rules,w,player,height,world={}){
  const r=rules.ride,h=player.heading??0,ux=Math.cos(h),uy=Math.sin(h),surfaces=rules.mode.surfaces;
  if(!w||(player.speed??0)>r.still_mps||Math.hypot(player.x-w.x,player.y-w.y)>r.reach_m)return null;
  const worst=Math.max(...Object.values(surfaces).map(s=>s.rolling)),net=[];  // net: how much steeper each metre falls than it drags
  let z=height(player.x,player.y),drop=0;if(!Number.isFinite(z))return null;
  for(let d=1;d<=r.look_m;d++){
    const x=player.x+ux*d,y=player.y+uy*d,next=height(x,y);
    if(!Number.isFinite(next)||splashed(rules,world.waterAt?.(x,y)))break;
    if(d<=r.clear_m&&world.hitTest?.([x-ux,y-uy,z+rules.mode.body_height_m],[x,y,next+rules.mode.body_height_m],rules.mode.body_radius_m))break;
    net.push(z-next-(surfaces[world.surfaceAt?.(x,y)]?.rolling??worst));if(d<=r.lead_m)drop+=z-next;z=next;
  }
  if(net.length<r.lead_m)return null;
  const sum=net.slice(0,r.lead_m).reduce((a,b)=>a+b,0);
  // Speed squared over 2 g, gained and spent a metre at a time, to where it would stop.
  const coast=(e,from)=>{for(let d=from;d<net.length;d++)if((e+=net[d])<=r.stop_mps**2/(2*G))return d;return net.length;};
  if(sum/r.lead_m>=r.margin&&coast(sum,r.lead_m)>=r.look_m)return 'roll';
  return drop/r.lead_m>=-r.shove_rise&&coast(r.push_mps**2/(2*G),0)>=r.shove_m?'shove':null;
}

/** May he get in and ride? Only where the hill itself carries it. */
export const canRide=(rules,w,player,height,world)=>rideOffer(rules,w,player,height,world)==='roll';

/** A ride begins: `state` as startRide (ride.js) made it, with him behind the wagon, about to run it up. */
export const startWagon=state=>({...state,wagon:{t:0,turn:0,tip:0,side:0,still:0}});

/** One fixed step of a wagon ride. `ride(state, input, dt)` is the ride rules' own step (stepRide, bound to its ground).
 * He runs it up, hops in, steers; too hard a turn for too long tips it (`crashed: 'tipped'`), deep water swamps it
 * ('water'); `wagon.done` once it has stood long enough for him to get out. */
export function stepWagon(rules,state,input,dt,ride,waterAt=null){
  if(state.crashed||!(dt>0))return state;
  const r=rules.ride,k=rules.steer,was=state.wagon,t=was.t+dt,pushing=t<r.push_s;
  const want=clamp(input.steer||0,-1,1),rate=Math.abs(want)>Math.abs(was.turn)&&want*was.turn>=0?k.turn_ps:k.back_ps;
  const turn=was.turn+clamp(want-was.turn,-rate*dt,rate*dt),hx=Math.cos(state.heading),hy=Math.sin(state.heading);
  let from=state,u=state.vx*hx+state.vy*hy;
  if(pushing){const push=Math.max(0,r.push_mps*t/r.push_s-u);from={...state,vx:state.vx+hx*push,vy:state.vy+hy*push};u+=push;}
  // Turned uphill and rolling back: his feet go down.
  const s=ride(from,{...input,push:0,hop:false,steer:turn,brake:u<-.05?1:pushing?0:input.brake},dt);
  // Which way the wheels lift: outward, so a right turn (positive) tips it to its left (-1).
  const speed=Math.hypot(s.vx,s.vy),over=s.grounded&&!s.crashed?sidePull(state,s,dt)-k.tip_g:-1;
  const tip=clamp(over>0?was.tip+over*10*k.tip_ps*speed/k.tip_ref_mps*dt:was.tip-k.right_ps*dt,0,1);
  const still=pushing?0:stillFor(rules,s,was.still,dt);
  s.wagon={t,turn,tip,side:over>0?-Math.sign(turn):was.side,still,done:still>=r.stop_s};
  if(!s.crashed)s.crashed=tip>=1?'tipped':splashed(rules,waterAt?.(s.x,s.y))?'water':null;
  return s;
}

/** How a ridden wagon sits (radians and metres; roll positive to its right): tipped up on two wheels, rocking a little with
 * the ground it covers, its load rattling. */
export function wagonPose(rules,s){
  const k=rules.rattle,b=2*Math.PI*(s.distance??0)/k.bump_m,by=s.grounded===false?0:Math.min(1.5,Math.hypot(s.vx??0,s.vy??0)/k.ref_mps)*(k[s.surface]??k.ground);
  const w=s.wagon??{tip:0,side:0};
  return {seated:!(w.t<rules.ride.push_s),roll:w.side*w.tip*rules.steer.tip_deg*Math.PI/180+by*Math.sin(b*.37),
    rattle:{up:by*Math.abs(Math.sin(b)),across:by*.6*Math.sin(b*.71),turn:by*2*Math.sin(b*.53)}};
}

/** Where he is on the wagon: running behind it, hopping in, or sat in it leaning out of the turn. forward, right and up are
 * metres from the middle of the wagon on the ground; `running`: draw him running at the ride's speed. */
export function riderPose(rules,s){
  const r=rules.ride,t=s.wagon?.t??Infinity,p=wagonPose(rules,s),[sit,up]=r.seat_m;
  const k=clamp((t-r.push_s)/r.hop_s,0,1),forward=-r.behind_m+(sit+r.behind_m)*k;
  return {running:t<r.push_s,forward,right:k*up*Math.sin(p.roll),
    up:forward*Math.tan(s.pitch??0)+k*up*Math.cos(p.roll)+Math.sin(Math.PI*k)*.55+k*p.rattle.up,roll:k*(p.roll+(s.lean??0)*.8)};
}

/** The sideways pull of the turn between two states dt apart, in g. */
function sidePull(before,after,dt){
  const turn=Math.atan2(Math.sin(after.heading-before.heading),Math.cos(after.heading-before.heading))/dt;
  return Math.hypot(after.vx??0,after.vy??0)*Math.abs(turn)/G;
}

/** Is this turn hard enough to lift the wheels? */
export const tipped=(rules,before,after,dt)=>dt>0&&sidePull(before,after,dt)>rules.steer.tip_g;

/** Run into water deep enough to swamp it: the load goes out into the shallows. `water`: waterAt there, or null. */
export const splashed=(rules,water)=>!!water&&water.depth>=rules.ride.splash_m;

/** Stopped long enough to get out by itself: `still` is seconds under stop_mps so far; returns the new count. */
export function stillFor(rules,state,still,dt){return Math.hypot(state.vx??0,state.vy??0)<rules.ride.stop_mps?still+dt:0;}
