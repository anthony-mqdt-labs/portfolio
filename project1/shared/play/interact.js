/** What the interact key would do now: one offer, or null. Engine-neutral, x east, y north,
 * z up, radians from east, deterministic, plain data in and out.
 *
 *   offer(player, cats, items) -> {verb, kind, id, item, distance_m} | null
 *     verb  'give' | 'take' | 'pick_up' | 'talk'
 *     kind  'cat' | 'item': what `id` names
 *     item  the item given, taken or picked up; null for talk
 *   player = {x, y, z, heading, carrying: [item ids], busy}
 *   cats   = [{id, x, y, z, busy, gives: [item ids], accepts: [item ids]}]   (catCandidate)
 *   items  = [{id, x, y, z}]                                                 (items.js onGround)
 *
 * Who gives and accepts what is the story's to say, not this file's.
 *
 * The key: interact shares E (and the pad's face button) with the harness. While offer() is not
 * null the prompt is up and the press belongs to it; the client sends a press to the harness only
 * when offer() is null. It must ask once per press, and act on that answer until the key is let
 * go, so one press never both takes a parcel and opens a wing.
 */
import {DOWN} from '../activities/balance.js';

/** Highest first. Handing over comes before small talk, and a parcel at your feet does too. */
export const VERBS=Object.freeze(['give','take','pick_up','talk']);
/** cat_m, item_m: reach. arc_deg: how much of the view ahead counts as facing it, both sides
 * together. touch_m: so close that facing does not matter. rise_m: no reaching between floors. */
export const RULES=Object.freeze({cat_m:2.6,item_m:1.6,arc_deg:130,touch_m:.6,rise_m:1.5});

export function offer(player,cats,items=[],rules=RULES){
  if(player.busy)return null;
  const found=[],add=(verb,kind,thing,item,reach)=>{
    const dx=thing.x-player.x,dy=thing.y-player.y,d=Math.hypot(dx,dy),turn=Math.atan2(dy,dx)-player.heading;
    const off=Math.abs(Math.atan2(Math.sin(turn),Math.cos(turn)));
    if(d<=reach&&Math.abs(thing.z-player.z)<=rules.rise_m&&(d<=rules.touch_m||off<=rules.arc_deg*Math.PI/360))
      found.push({verb,kind,id:thing.id,item,distance_m:d});
  };
  for(const cat of cats){
    if(cat.busy)continue;
    const give=cat.accepts.find(id=>player.carrying.includes(id)),take=cat.gives.find(id=>!player.carrying.includes(id));
    add(give?'give':take?'take':'talk','cat',cat,give??take??null,rules.cat_m);
  }
  for(const item of items)add('pick_up','item',item,item.id,rules.item_m);
  return found.sort((a,b)=>VERBS.indexOf(a.verb)-VERBS.indexOf(b.verb)||a.distance_m-b.distance_m||(a.id<b.id?-1:1))[0]??null;
}

/** Is this body in no position to deal with anyone: aloft, falling, afloat, up a tree, or down on the
 * slope? `mode` is folk.js body.mode ('walk' for a player on foot), `s` the movement state. */
export function bodyBusy(mode,s){
  return mode!=='walk'||s.grounded===false||DOWN.has(s.balance?.phase)||['bounce','tumble'].includes(s.jumpPhase)
    ||(s.mode==='swim'?s.swimPhase!=='wade':!['ground','stair',undefined].includes(s.mode));
}

/** A folk.js cat as a candidate. Busy: its body is, something else drives it (a lesson, a scene), or it
 * is in the middle of something with someone else. Greeting the player, or a wave to a passer-by, is not.
 * `waiting`: the scene driving this cat has it waiting for the player, so being driven is no bar. */
export function catCandidate(cat,{gives=[],accepts=[],waiting=false}={}){
  const {x,y,z}=cat.body.state,s=cat.step;
  const engaged=!!s&&!s.reflex&&(['use','chase','fly','gondola'].includes(s.kind)||s.to==='player'||!!s.face&&s.face!=='player');
  return {id:cat.id,x,y,z,busy:bodyBusy(cat.body.mode,cat.body.state)||!waiting&&(cat.controller!=='auto'||engaged),gives,accepts};
}
