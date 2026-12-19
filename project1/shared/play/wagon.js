/** Ronin's wagon (docs/superpowers/specs/2026-12-16-wagon-design.md): pulled behind him on foot, ridden down slopes by
 * the ride rules (shared/activities/ride.js, mode 'wagon'), tipping on too sharp a turn at speed. Engine-neutral, x east,
 * y north, z up, metres, radians from east. Rules are wagon.json.
 *
 * Wagon state, plain JSON: {x, y, z, heading} where it stands; it is the courier's to keep.
 */
const G=9.81;

/** The wagon as hollis hands it over: tow_m behind `player`. */
export function placeWagon(rules,player,height){
  const h=player.heading??0,x=player.x-Math.cos(h)*rules.tow.tow_m,y=player.y-Math.sin(h)*rules.tow.tow_m;
  return {x,y,z:height(x,y)??player.z,heading:h};
}

/** Pulled: the axle follows a hitch at his hips like a trailer (the tongue turns to point at him, the axle keeps tow_m
 * behind). `onFoot` false (flying, swimming, climbing): it stays put. On foot within pick_m of it: he has it again;
 * more than fetch_m off: it comes along (he travelled). `hitTest`: the world's solids, if it should go round them. Returns {wagon, towing}. */
export function towWagon(rules,w,player,onFoot,towing,height,hitTest=null){
  const {tow_m,pick_m,fetch_m,radius_m}=rules.tow,d=Math.hypot(player.x-w.x,player.y-w.y);
  if(!onFoot)return {wagon:w,towing:false};
  if(d>fetch_m)return {wagon:placeWagon(rules,player,height),towing:true};
  if(!towing&&d>pick_m)return {wagon:w,towing:false};
  const h=Math.atan2(player.y-w.y,player.x-w.x);let x=player.x-Math.cos(h)*tow_m,y=player.y-Math.sin(h)*tow_m;
  // Round a trunk or a wall, not through it (collision.js pushOut); one it cannot be pushed clear of is let by.
  const out=hitTest?.pushOut?.([[x,y,(height(x,y)??w.z)+radius_m+.1]],radius_m,{horizontal:true});
  if(out?.offset){x+=out.offset[0];y+=out.offset[1];}
  return {wagon:{x,y,z:height(x,y)??w.z,heading:h},towing:true};
}

/** May he get in and ride? On foot and slow, the wagon at hand, and the ground falling away ahead of him. */
export function canRide(rules,w,player,height){
  const r=rules.ride,h=player.heading??0;
  if(!w||(player.speed??0)>r.still_mps||Math.hypot(player.x-w.x,player.y-w.y)>r.reach_m)return false;
  const here=height(player.x,player.y),ahead=height(player.x+Math.cos(h)*r.look_m,player.y+Math.sin(h)*r.look_m);
  return Number.isFinite(here)&&Number.isFinite(ahead)&&(here-ahead)/r.look_m>=r.min_grade;
}

/** Thrown out on a turn: the sideways pull of turning at this speed (speed x turn rate) is over tip_g. */
export function tipped(rules,before,after,dt){
  if(!(dt>0))return false;
  const speed=Math.hypot(after.vx??0,after.vy??0),turn=Math.atan2(Math.sin(after.heading-before.heading),Math.cos(after.heading-before.heading))/dt;
  return speed*Math.abs(turn)>rules.ride.tip_g*G;
}

/** Run into water deep enough to swamp it: the load goes out into the shallows. `water`: waterAt there, or null. */
export const splashed=(rules,water)=>!!water&&water.depth>=rules.ride.splash_m;

/** Stopped long enough to get out by itself: `still` is seconds under stop_mps so far; returns the new count. */
export function stillFor(rules,state,still,dt){return Math.hypot(state.vx??0,state.vy??0)<rules.ride.stop_mps?still+dt:0;}
