/** B3: a cat's manners toward the player. Decisions only, from folk.json mind.etiquette; folk.js acts on them
 * (reflexes, walkTo, seeOff). Wordless on purpose: a hop, a wave, a look. X east, Y north, SI.
 *
 * A busy cat finishes a beat before it greets him. Talking, it steps back when he crowds it. It comes over only to
 * a player who dawdles, so one hurrying past is never trailed. Run straight at it and it hops back with a start, or,
 * bold enough, only flinches; never during a game of tag, where being run at is the point. Walking, it gives him
 * room. Walked away from mid-talk, it watches him go (folk.js seeOff). */

const cfg=world=>world.config.mind.etiquette;
const away=(cat,p)=>{const s=cat.body.state,dx=s.x-p.x,dy=s.y-p.y,d=Math.hypot(dx,dy);return d>1e-3?[dx/d,dy/d,d]:[1,0,0];};

/** Run at? null, or {hop: whether it hops back (else it flinches), away: [ux, uy] from him}. */
export function rushed(world,cat){
  const e=cfg(world),p=world.player,m=cat.mind;
  if(!p||cat.controller!=='auto'||cat.body.mode!=='walk'||world.time-(m.startled??-Infinity)<e.startle_again_s)return null;
  if(world.tag?.cats?.includes(cat.id)||cat.step?.kind==='chase')return null;
  if(!((p.speed??0)>e.rush_mps)||Math.abs((p.z??cat.body.state.z)-cat.body.state.z)>2)return null;  // overhead is A10's, not a rush
  const [ux,uy,d]=away(cat,p);
  if(d>e.rush_m||d<1e-3||Math.cos(p.heading??0)*ux+Math.sin(p.heading??0)*uy<e.rush_cos)return null;
  return {hop:m.temperament.boldness<e.unflappable,away:[ux,uy]};
}

/** About to greet him mid-activity: the activity in hand is cut to one more beat. True while that beat runs. */
export function finishing(world,cat){
  const s=cat.step;if(s?.kind!=='do'||s.reflex||!s.activity)return false;
  if(!s.beat){s.beat=true;s.seconds=Math.min(s.seconds,(s.t??0)+cfg(world).beat_s);}
  return (s.t??0)<s.seconds;
}

/** Turned to him to talk and he is too close: the point to step back to, else null. */
export function room(world,cat){
  const e=cfg(world),p=world.player,f=cat.mind.facing;
  if(!p||f?.id!=='player'||world.time>=f.until)return null;
  const [ux,uy,d]=away(cat,p);if(d>=e.personal_m)return null;
  return [p.x+ux*e.talk_m,p.y+uy*e.talk_m];
}

/** Slow enough to be come up to. */
export const dawdling=world=>(world.player?.speed??0)<cfg(world).dawdle_mps;

/** Warm enough to wave him off. */
export const waves=(world,cat)=>cat.mind.temperament.warmth>=cfg(world).wave_warmth;

/** Walking past him (standing or strolling): the push [x, y] that takes it round him and keeps it to the right of
 * its way, the same lean walkTo gives other cats. */
export function aside(world,cat,step,angle){
  const e=cfg(world),p=world.player;
  if(!p||step.to==='player'||!dawdling(world))return [0,0];
  const [ux,uy,d]=away(cat,p),push=(e.aside_m-d)/e.aside_m*2;
  return d>1e-3&&push>0?[(ux+Math.sin(angle)*.6)*push,(uy-Math.cos(angle)*.6)*push]:[0,0];
}
