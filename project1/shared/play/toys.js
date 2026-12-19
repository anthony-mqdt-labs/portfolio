/** A7: the toys the cats give the player, used with the interact key. Engine-neutral, x east, y north, z up,
 * deterministic, plain data. The toy's row is reactions.json `toys`; who answers is the cats' own temperament.
 *
 *   useToy(table, world, toy, player, last) -> {toy, sound, anim, at, show, answers: [{cat, how, commands}]} | null
 *     toy     the row name ('bell', 'seeds', 'propeller')
 *     player  {x, y, z, heading}
 *     last    {[`${cat}:${toy}`]: time} a cat last answered this toy, kept by the caller; updated here
 *     at      [x, y]: where it happens: by him, where the seeds fall, or where the propeller comes down
 *     show    the presentation: particles, swarm, throw (with lands_xy_m), for the client to draw
 *     answers commands for folk.js `command`, one cat each, nearest first
 *
 * A cat answers if it is its own (auto, on foot, not tuckered, not in a game, a flight, a ride or a chat) and within
 * the answer's within_m of `at`, and at least as curious or mischievous as it asks; one answer a cat, the first in
 * the row it fits; the same toy again within again_s gets no answer from it.
 */
const G=9.8;

export function useToy(table,world,toy,player,last){
  const row=table.toys?.[toy]?.reactions.use;if(!row)return null;
  const {again_s}=table.actions.use,now=world.time,h=player.heading??0;
  let at=[player.x,player.y],show={};
  if(row.scatter_m)at=[player.x+Math.cos(h)*row.scatter_m,player.y+Math.sin(h)*row.scatter_m];
  if(row.throw){
    // The flight, then the slide items.js gives a loose thing (friction 0.5) once it is down.
    const {forward_mps:f,up_mps:u}=row.throw,t=(u+Math.sqrt(u*u+2*G))/G,reach=f*t+f*f/(2*.5*G);
    at=[player.x+Math.cos(h)*reach,player.y+Math.sin(h)*reach];show.throw={...row.throw,heading:h,lands_xy_m:at};
  }
  if(row.particles)show.particles={...row.particles,at};
  if(row.swarm)show.swarm={...row.swarm,at};
  const free=c=>c.controller==='auto'&&c.body.mode==='walk'&&!(c.tuckered&&now<c.tuckered.until)&&!world.tag?.cats?.includes(c.id)
    &&!['chase','fly','gondola','use'].includes(c.step?.kind)&&!(c.step?.face&&c.step.face!=='player'&&!c.step.reflex);
  const answers=[];
  for(const c of world.cats.map(c=>({c,d:Math.hypot(c.body.state.x-at[0],c.body.state.y-at[1])})).sort((a,b)=>a.d-b.d||(a.c.id<b.c.id?-1:1))){
    const cat=c.c,t=cat.mind.temperament,key=`${cat.id}:${toy}`;
    if(!free(cat)||now-(last[key]??-Infinity)<again_s)continue;
    const a=row.folk.find(a=>c.d<=a.within_m&&t.curiosity>=(a.curiosity??0)&&t.mischief>=(a.mischief??0));if(!a)continue;
    last[key]=now;answers.push({cat:cat.id,how:a.how,commands:commandsFor(a.how,cat,at,player)});
  }
  return {toy,sound:row.sound,anim:row.anim,at,show,answers};
}

/** What each answer is, as folk.js commands. */
function commandsFor(how,cat,at,player){
  const s=cat.body.state,toward=(p,gap)=>{const dx=p[0]-s.x,dy=p[1]-s.y,d=Math.hypot(dx,dy)||1;return [p[0]-dx/d*gap,p[1]-dy/d*gap];};
  switch(how){
    case 'look':return [{verb:'wait',seconds:3},{verb:'face',at:'player',seconds:3}];
    case 'come':return [{verb:'go_to',place:'player',pace:'walk'}];
    case 'pounce':{const [x,y]=toward(at,1.2);return [{verb:'go_to',x,y,pace:'sprint'}];}
    case 'sniff':{const [x,y]=toward(at,.8);return [{verb:'go_to',x,y,pace:'walk'}];}
    case 'chase':return [{verb:'go_to',x:at[0],y:at[1],pace:'sprint'}];
  }
  return [];
}

/** The throw, as items.js takes it: from the hands, along `heading`, at the toy's speeds. */
export function throwFor(table,toy,player){
  const t=table.toys[toy].reactions.use.throw,h=player.heading??0;
  return {at:[player.x,player.y,player.z+1],v_mps:[Math.cos(h)*t.forward_mps,Math.sin(h)*t.forward_mps,t.up_mps]};
}
