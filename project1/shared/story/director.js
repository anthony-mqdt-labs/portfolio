/** The story director: who brings the player to the giver (docs/design/S2-MEET-THE-NEIGHBOURS-PLAN.md §3, A15, A11).
 * Pure and deterministic: the same story and the same signals give the same words out.
 *
 * One beat needs carrying, meeting hollis; the rest of the story is the player's to walk. Its carriers, in
 * priority order, each tried at most once a session:
 *   juno    her lesson ends on his meadow (the lesson itself flies the player over the lake)
 *   pip     a player on foot who turned the lesson down, or let it be for a while, is led there by pip
 *           along intro.lead at a sprint (a cat's run is half a player's walk), running ahead and
 *           waiting; it swims the river where the path does. First it wants a game of tag, his first: once a
 *           session, and when that is over, or never came to anything, it leads on
 *   hollis  a player who passes within earshot is called over
 *           At the shore it offers to go round the lake together, a cut (intro.lead.round); it talks on the way
 * After that, soft guidance (A9): a player carrying parcels who has a quiet minute on foot (nothing taken or
 * delivered) within hollis's earshot is told where the nearest neighbour he still owes is, and walked part of the
 * way. Each neighbour once a session, a fresh quiet minute each time; one who does not follow is let go, and a player
 * away from hollis is never sought out. No marker, no log.
 * A carrier that misses (pip loses the player) leaves the beat for the next. Once anyone has sent the
 * player, or he has agreed, the beat is done: state.js `sent_by` and `agreed_t` are the record, so a save
 * needs nothing more. What was tried is not saved: after a reload pip may try again.
 *
 * stepDirector(d, story, s, dt, intro) -> {d, out}. `s`, from the client each step:
 *   {t: seconds since load, onFoot, player: [x, y],
 *    lesson: 'idle' | 'active' | 'declined' | 'landed',
 *    went: he took pip's offer to go round the lake together, just now,
 *    tag: a game of tag with him is on (left out where there is no tag),
 *    cats: {[id]: {xy: [x, y], free, idle, playing}}}  playing: in a game of tag, or running to one;    free: on foot and its own, not in a game, a scene or a talk;
 *                                             idle: nothing to do (a walk refused, failed or done)
 * `out`, in order: {event: 'player_sent', by} for state.js; {cat, command} for folk.js `command`
 * ({leg} rides along on pip's go_to); {cat, place: [x, y]} to set it down there; {cat, say: intent} for a line from that cat's bible.
 */

/** call_m: hollis's earshot. pip: how long a lesson can sit untaken before pip comes (after_s), how far
 * pip will come for the player (reach_m), close enough to set off (fetch_m), a corner reached (corner_m),
 * the lag it waits for (wait_m), lost (lost_m for lost_s), stuck (idle for stuck_s), and arrived (arrive_m from hollis). */
const CALL_M=30,PIP={stuck_s:3,hail_s:10,after_s:75,reach_m:150,fetch_m:6,corner_m:3,wait_m:15,near_m:9,lost_m:70,lost_s:40,arrive_m:25,refresh_s:2};
/** Round the lake together: pip is set down ahead_m in front of him, and the giver waits host_s for them. */
const ROUND={ahead_m:5,host_s:120};
/** The first game: how long pip has to reach him and start it (wait_s), and the breath it takes after it (rest_s). */
const TAG={ask_s:2,wait_s:45,rest_s:5};
/** A9: quiet_s on foot with no progress, within call_m of hollis; he walks lead_m toward the neighbour, and lets
 * the player go if he is lost_m behind for lost_s; then turns to him for face_s. */
const GUIDE={quiet_s:60,call_m:30,lead_m:80,lost_m:40,lost_s:15,face_s:6};
const gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

export const createDirector=()=>({tried:[],lead:null,guided:[],quiet:0,progress:null,guide:null,tag:null});

/** The beat is done: someone sent the player, or he agreed to carry. */
export const metGiver=story=>story.sent_by.length>0||story.agreed_t!==null;

export function stepDirector(d,story,s,dt,intro){
  const out=[],giver=intro.giver.cat,by=intro.lead.by,tried=id=>d.tried.includes(id);
  const done=id=>({...d,tried:[...d.tried,id],lead:null});
  if(metGiver(story)){
    if(d.lead){out.push({cat:by,command:{verb:'stop'}});d={...d,lead:null};}
    return guide(d,story,s,dt,intro,out);
  }
  // juno: her landing is the meeting.
  if(s.lesson==='landed'&&!tried('juno')){
    if(d.lead)out.push({cat:by,command:{verb:'stop'}});
    out.push({event:'player_sent',by:'juno'});
    return {d:done('juno'),out};
  }
  if(d.lead)return lead(d,s,dt,intro,out);
  const pip=s.cats[by],host=s.cats[giver];
  if(!s.onFoot)return {d,out};
  if(d.tag&&!d.tag.done){
    const played=d.tag.played||!!s.tag,since=s.tag?0:d.tag.since+dt;
    // Refused (he was still busy with juno, or another cat was playing): it asks again until it is on its way.
    if(!played&&!pip?.playing&&Math.floor(since/TAG.ask_s)>Math.floor(d.tag.since/TAG.ask_s))out.push({cat:by,command:{verb:'do',activity:'chase'}});
    return {d:{...d,tag:{played,since,done:!s.tag&&since>=(played?TAG.rest_s:TAG.wait_s)}},out};
  }
  if(!d.tag&&s.tag!==undefined&&!tried(by)&&s.lesson==='declined'&&pip?.free&&gap(pip.xy,s.player)<PIP.reach_m&&gap(s.player,host.xy)>CALL_M*2){
    // A game someone else has already begun with him will do.
    if(!s.tag)out.push({cat:by,command:{verb:'do',activity:'chase'}});
    return {d:{...d,tag:{played:!!s.tag,since:0,done:false}},out};
  }
  if(!tried(by)&&s.lesson!=='active'&&(s.lesson==='declined'||s.t>=PIP.after_s)&&pip?.free&&gap(pip.xy,s.player)<PIP.reach_m&&gap(s.player,host.xy)>CALL_M*2){
    out.push({cat:by,command:{verb:'go_to',x:s.player[0],y:s.player[1],pace:'sprint'}});
    return {d:{...d,lead:{leg:0,since:0,lost:0,waiting:false}},out};
  }
  if(!tried(giver)&&host?.free&&gap(s.player,host.xy)<CALL_M){
    // He stops what he is doing and turns to the player; a wave would end with his own day walking him off.
    out.push({cat:giver,command:{verb:'wait',seconds:30}},{cat:giver,command:{verb:'face',at:'player',seconds:30}},{cat:giver,say:'greet'},{event:'player_sent',by:giver});
    return {d:done(giver),out};
  }
  return {d,out};
}

/** Pip is waiting at the shore for his answer. */
export const offersRound=d=>d.lead?.offer!==undefined;

/** Pip fetches the player (leg 0), then walks the path a corner at a time, waiting for him when he lags. */
function lead(d,s,dt,intro,out){
  const by=intro.lead.by,path=intro.lead.path_xy_m,pip=s.cats[by],host=s.cats[intro.giver.cat];
  const give_up=()=>{out.push({cat:by,command:{verb:'stop'}});return {d:{...d,tried:[...d.tried,by],lead:null},out};};
  // The lesson started after all: pip steps aside, and may come again if it is turned down.
  if(s.lesson==='active'||!pip?.free&&d.lead.leg===0)return {d:{...d,lead:null},out:[...out,{cat:by,command:{verb:'stop'}}]};
  if(!s.onFoot)return {d,out};
  if(gap(s.player,host.xy)<PIP.arrive_m){out.push({cat:by,command:{verb:'stop'}},{event:'player_sent',by});return {d:{...d,tried:[...d.tried,by],lead:null},out};}
  const apart=gap(pip.xy,s.player);
  let l={...d.lead,since:d.lead.since+dt,lost:apart>PIP.lost_m?d.lead.lost+dt:0,stuck:pip.idle?(d.lead.stuck??0)+dt:0};
  const go=leg=>({cat:by,leg,command:{verb:'go_to',x:path[leg][0],y:path[leg][1],pace:'sprint',...(intro.lead.swim_legs.includes(leg)?{wet:true}:{})}});
  const call=text=>{if(text)out.push({cat:by,command:{verb:'say',text}});},round=intro.lead.round;
  if(l.offer!==undefined){
    const set=leg=>{l={...l,leg,offer:undefined,waiting:false,stuck:0};out.push(go(leg));call(intro.lead.says[leg]);};
    if(s.went){
      // Pip a few steps on along the last leg; the giver gets up and looks out for them.
      const a=path[round.to_leg-1],b=path[round.to_leg],k=ROUND.ahead_m/gap(a,b),giver=intro.giver.cat;
      out.push({cat:by,place:[a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k]},{cat:giver,command:{verb:'wait',seconds:ROUND.host_s}},{cat:giver,command:{verb:'face',at:'player',seconds:ROUND.host_s}});
      set(round.to_leg);
    }
    else if(l.lost>PIP.lost_s||l.stuck>PIP.stuck_s)return give_up();
    else if((l.offer+=apart<PIP.wait_m?dt:0)>=round.pause_s)set(l.leg+1);
    return {d:{...d,lead:l},out};
  }
  // At most one call in hail_s, however often it stops for him.
  const hail=()=>{if(l.hailed!==undefined&&s.t-l.hailed<PIP.hail_s)return;l.hailed=s.t;call(intro.lead.wait[(l.waits=(l.waits??-1)+1)%intro.lead.wait.length]);};
  // Still fetching him, and he is where pip cannot go (out in the lake, up a tree): it calls, and goes on trying.
  if(l.leg===0&&l.stuck>PIP.stuck_s){l.stuck=0;hail();}
  // Lost him, or standing about with nowhere to go: the beat is the next carrier's.
  if(l.lost>PIP.lost_s||l.stuck>PIP.stuck_s)return give_up();
  if(l.leg===0){
    if(apart<PIP.fetch_m){
      // Set off for the corner after the nearest one, so pip never doubles back past him.
      let near=0;path.forEach((p,k)=>{if(gap(p,s.player)<gap(path[near],s.player))near=k;});
      l={...l,leg:Math.min(near+1,path.length-1),since:0};out.push(go(l.leg));call(intro.lead.says[l.leg]);
    }else if(l.since>=PIP.refresh_s){l.since=0;out.push({cat:by,command:{verb:'go_to',x:s.player[0],y:s.player[1],pace:'sprint'}});}
    return {d:{...d,lead:l},out};
  }
  // Ahead and he is lagging: wait, facing him. Caught up, well inside where it stopped: on again.
  const ahead=gap(pip.xy,path[l.leg])<gap(s.player,path[l.leg]);
  if(ahead&&apart>(l.waiting?PIP.near_m:PIP.wait_m)){
    if(!l.waiting){l.waiting=true;hail();out.push({cat:by,command:{verb:'wait',seconds:600}},{cat:by,command:{verb:'face',at:'player',seconds:600}});}
    return {d:{...d,lead:l},out};
  }
  if(l.waiting){l.waiting=false;out.push(go(l.leg));}
  else if(gap(pip.xy,path[l.leg])<PIP.corner_m&&l.leg<path.length-1){
    if(l.leg===round.corner){
      l.offer=0;out.push({cat:by,command:{verb:'wait',seconds:600}},{cat:by,command:{verb:'face',at:'player',seconds:600}});call(round.say);
    }else{l.leg++;out.push(go(l.leg));call(intro.lead.says[l.leg]);}
  }
  return {d:{...d,lead:l},out};
}

/** A9: point a lost player on, at most once a neighbour; see the header. */
function guide(d,story,s,dt,intro,out){
  const giver=intro.giver.cat,host=s.cats[giver],parcels=Object.values(story.parcels);
  const progress=parcels.map(p=>p.at).join();
  d={...d,guided:d.guided??[],quiet:progress===d.progress?d.quiet??0:0,progress};
  const face=()=>out.push({cat:giver,command:{verb:'wait',seconds:GUIDE.face_s}},{cat:giver,command:{verb:'face',at:'player',seconds:GUIDE.face_s}});
  if(d.guide){
    // Walking him on: done when hollis is there; let go when the player hangs back too long.
    const lost=host&&gap(host.xy,s.player)>GUIDE.lost_m?d.guide.lost+dt:0;
    if(!host||host.idle||lost>GUIDE.lost_s){face();return {d:{...d,guide:null,quiet:0},out};}
    return {d:{...d,guide:{...d.guide,lost}},out};
  }
  if(!s.onFoot)return {d,out};
  d.quiet+=dt;
  const owed=parcels.filter(p=>(p.at==='carried'||p.at==='dropped')&&!d.guided.includes(p.to));
  if(d.quiet<GUIDE.quiet_s||!owed.length||!host?.free||gap(s.player,host.xy)>GUIDE.call_m)return {d,out};
  const spot=p=>intro.parcels.find(q=>q.item===Object.keys(story.parcels).find(k=>story.parcels[k]===p)).spot_xy_m;
  const next=owed.map(p=>({to:p.to,at:spot(p)})).sort((a,b)=>gap(a.at,s.player)-gap(b.at,s.player))[0];
  const far=gap(host.xy,next.at),k=Math.min(GUIDE.lead_m,Math.max(0,far-10))/Math.max(far,1e-9);
  out.push({cat:giver,say:'guide',beat:`guide_${next.to}`},
    {cat:giver,command:{verb:'go_to',x:host.xy[0]+(next.at[0]-host.xy[0])*k,y:host.xy[1]+(next.at[1]-host.xy[1])*k,pace:'walk'}});
  return {d:{...d,guided:[...d.guided,next.to],quiet:0,guide:{to:next.to,lost:0}},out};
}
