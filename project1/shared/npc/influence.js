/** Influences: what the wider game wishes of a cat, put to its own mind. Engine-neutral, X east, Y north, metres.
 *
 * A wish, never an order. {at: [x, y], within_m, pull, not?, because: {[need]: text, default}} says where it would suit
 * for the cat to be. folk.js `score` adds `lean` to each thing the cat could do, beside its needs, traits and the
 * hour: pull for what it would do there, less half of it for what takes it elsewhere. The story's pull is strong enough
 * that the cat nearly always stays; its needs, habits and hour still pick what it does there, and a decider model is
 * shown the leaned options and may choose otherwise. Told while it is out, a cat thinks again at the next moment it
 * can be interrupted, once.
 *
 * `not`, optional: activities that would spoil it (nobody sleeps through the festival), put last.
 *
 * It has its own reason for wanting it: the one of `because` for the need it feels most, kept in cat.mind.because,
 * logged with the decision, and part of mind.js `describe`. Reasons are thoughts: no cat says one aloud.
 *
 * world.influences is {[cat id]: influence}. It is derived from the story each time (storyInfluences), never saved.
 */
const NEEDS=['energy','social','fun','purpose','thrill'];
const gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

/** Set a cat's influence, or clear it with null. Setting an equal one changes nothing. */
export function setInfluence(world,id,wish){
  const all=world.influences??={},was=all[id];
  if(!wish){if(was){delete all[id];const c=world.cats.find(c=>c.id===id);if(c)c.mind.because=null;}return;}
  if(was&&was.at[0]===wish.at[0]&&was.at[1]===wish.at[1]&&was.pull===wish.pull)return;
  all[id]={...wish,heeded:false};
}

/** Does the way there on foot cross water this cat cannot swim? Sampled every 8 m. */
export function cutOff(world,cat,to){
  if(cat.skills.includes('swim'))return false;
  const {x,y}=cat.body.state,d=gap([x,y],to),n=Math.ceil(d/8);
  for(let k=1;k<n;k++)if(world.waterAt?.(x+(to[0]-x)*k/n,y+(to[1]-y)*k/n))return true;
  return false;
}

/** What to add to the score of something done at `p` ([x, y]; null: nowhere in particular, or far off). `flies`: it is
 * a flight, which lands near home: the way back for a pilot who cannot walk it. */
export function lean(world,cat,p,flies=false){
  const w=world.influences?.[cat.id];if(!w)return 0;
  if(flies)return cutOff(world,cat,w.at)?w.pull*1.5:-w.pull/2;
  return p&&gap(p,w.at)<=w.within_m?w.pull:-w.pull/2;
}

/** Why it wants to, in its own words: the reason for the need it feels most, of those it has one for. */
export function reason(world,cat){
  const b=world.influences?.[cat.id]?.because;if(!b)return null;
  const felt=NEEDS.filter(k=>b[k]).sort((a,c)=>cat.needs[a]-cat.needs[c])[0];
  return felt&&cat.needs[felt]<.6?b[felt]:b.default??null;
}

/** Is it out of its way, with a wish it has not thought about yet? `to`: where its plan takes it, or null. */
export function unheeded(world,cat,to){
  const w=world.influences?.[cat.id];if(!w||w.heeded)return false;
  w.heeded=true;
  return gap(to??[cat.body.state.x,cat.body.state.y],w.at)>w.within_m;
}

/** The courier story's wishes: the giver near his door while he has parcels to hand out (whoever leads the player
 * there finds him in), then each neighbour at their own spot while their parcel is on its way. */
export function storyInfluences(story,intro){
  const {within_m,pull,because}=intro.influences,out={},wish=(id,at)=>{out[id]={at,within_m,pull,because:because[id]};};
  if(Object.values(story.parcels).some(p=>p.at==='giver'))wish(intro.giver.cat,intro.giver.spot_xy_m);
  for(const p of intro.parcels)if(['carried','dropped'].includes(story.parcels[p.item].at))wish(p.to,p.spot_xy_m);
  return out;
}
