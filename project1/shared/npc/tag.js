/** Tag, the game the player and any cats nearby share. Rules only; client/web/src3d/tag-moves.js and
 * tag-presentation.js show it. X east, Y north, Z up, SI.
 *
 * A session (world.tag) has one "it" (a cat id or 'player') and its cats. It runs for play.seconds unless every cat
 * tires first. Up-and-about cats near the game (not napping or sitting, not busy with a task, a flight or a chat)
 * join when their energy is high and their fun low; kittens most of all, elders hardly ever. Playing drains energy,
 * sprinting most; a cat below quit_energy is tuckered out and stops where it stands: it sits panting, then flops
 * for a nap. It does not walk off.
 *
 * A tag is a contact within tag_m (player_tag_m when the player is it) and a short move both bodies act out
 * (tap, pounce, bump, tumble, or a kitten's leap onto the head and bite) before "it" passes over. The new "it"
 * counts for count_s; there are no tag-backs for swap_s.
 *
 * Every cat runs on its own athletics (play.athletics by age, folk[].athletics overrides): top speed,
 * acceleration, braking, cornering grip (it cannot turn sharply at speed, so it brakes or swings wide), sprint
 * stamina (winded, it runs at `tired` of its top until it recovers), and a reaction time: it steers by where it saw
 * the other reaction_s ago, led by how they were moving then, so a sharp sidestep fools it. A fleeing cat commits
 * to a side for jink_s and now and then glances back.
 *
 * Announcements for the presentation go to session.feed ({seq, t, kind, ...}); an ended session stays readable as
 * world.tagLast. */
import {stepGround} from '../activities/moves.js';
import {DOWN} from '../activities/balance.js';

const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export const MOVES=['tap','pounce','bump','tumble','head_bite'];

/** A cat's running body: its age's athletics with its own overrides on top. */
export function athletics(world,cat){
  if(cat.athleticsCache)return cat.athleticsCache;
  const all=world.config.play.athletics;
  return cat.athleticsCache={...(all[cat.age]??all.adult),...(cat.athleticsOverride??{})};
}
/** The walk contract a cat runs on: the player's rules with its own speed and traction. */
function walkOf(world,cat){
  if(cat.walkCache)return cat.walkCache;
  const a=athletics(world,cat);
  return cat.walkCache={...world.walk,run_mps:a.top_mps,walk_mps:Math.min(world.walk.walk_mps,a.top_mps*.45),accel_mps2:a.accel_mps2,decel_mps2:a.decel_mps2};
}

const catById=(world,id)=>world.cats.find(c=>c.id===id);
function posOf(world,id){
  if(id==='player')return world.player?[world.player.x,world.player.y]:null;
  const c=catById(world,id);return c?[c.body.state.x,c.body.state.y]:null;
}
function zOf(world,id){
  if(id==='player')return world.player?.z??world.height(world.player.x,world.player.y);
  return catById(world,id)?.body.state.z;
}
const heightOf=(world,id)=>id==='player'?world.config.play.player_height_m:catById(world,id)?.height_m??1.4;
const ageOf=(world,id)=>id==='player'?'player':catById(world,id)?.age??'adult';
const pick=(list,random)=>list?.length?list[Math.floor(random()*list.length)%list.length]:null;

/** Where `cat` believes `id` is: seen reaction_s ago, led by the velocity it saw then (times its own lead). */
export function perceived(world,cat,id){
  const a=athletics(world,cat),trail=world.tagTrail?.get(id);
  if(!trail?.length)return posOf(world,id);
  const when=world.time-a.reaction_s;
  let i=trail.length-1;while(i>0&&trail[i][0]>when)i--;
  const [t1,x1,y1]=trail[i],[t0,x0,y0]=trail[Math.max(0,i-4)],span=t1-t0;
  const vx=span>0?(x1-x0)/span:0,vy=span>0?(y1-y0)/span:0,lead=a.reaction_s*a.lead;
  return [x1+vx*lead,y1+vy*lead];
}
function track(world){
  const trail=world.tagTrail??=new Map(),t=world.time;
  const push=(id,p)=>{if(!p)return;let a=trail.get(id);if(!a)trail.set(id,a=[]);a.push([t,p[0],p[1]]);while(a.length>2&&t-a[0][0]>2)a.shift();};
  push('player',posOf(world,'player'));
  for(const id of world.tag.cats)push(id,posOf(world,id));
}

export function createTagRules({emit,say,begin,remember,groundOf}){
  const cfg=world=>world.config.play;
  function announce(world,kind,data={}){
    const t=world.tag;if(!t)return;
    t.feed.push({seq:++t.seq,t:world.time,kind,...data});if(t.feed.length>48)t.feed.shift();
  }
  const line=(world,cat,kind)=>{const l=cfg(world).lines[kind];return pick(Array.isArray(l)?l:l?.[cat.age]??l?.adult,cat.random);};
  const speak=(world,cat,kind)=>{const text=line(world,cat,kind);if(text)say(world,cat,text);};

  function start(world,cat){
    const p=cfg(world),[lo,hi]=p.seconds;
    world.tag={id:(world.tagCount=(world.tagCount??0)+1),it:cat.id,cats:[cat.id],started:world.time,until:world.time+lo+(hi-lo)*cat.random(),
      tags:0,count:{id:cat.id,until:world.time+p.count_s},noTagBack:null,move:null,lastMove:null,recent:[],feed:[],seq:0,
      nextJoin:world.time+p.join_check_s,seed:Math.floor(cat.random()*2**31)};
    world.tagTrail=new Map();
    announce(world,'start',{by:cat.id,it:cat.id});emit(world,cat,'tag_start',{});
    return world.tag;
  }
  function random(world){const t=world.tag;t.seed=(t.seed*1103515245+12345)%2147483648;return t.seed/2147483648;}

  function end(world,why){
    const t=world.tag;if(!t)return;
    // Fast travel ends it with no banner: he is somewhere else by then.
    if(why!=='the player travelled')announce(world,'end',{why,tags:t.tags,it:t.it});
    t.ended=world.time;world.tagLast=t;world.tag=null;
    for(const cat of world.cats)if(cat.step?.kind==='chase'||cat.plan.some(s=>s.kind==='chase')){
      // The player gone, a cat just stops; at the end of play it is as tired as the rest.
      if(why==='the player left'||why==='the player travelled'){cat.plan=[];cat.step=null;emit(world,cat,'plan_cancelled',{why});}
      else tucker(world,cat,'game over');
    }
  }

  /** He fast-travelled to another place and the clock moved on (the user's rule, 2026-12-14): the game stops quietly,
   *  and the cats in it or on their way to it go back to their own day. They never got to play, so none is tired. */
  function leave(world){
    end(world,'the player travelled');
    for(const cat of world.cats)if(cat.activity==='chase'&&(cat.step||cat.plan.length)){
      cat.plan=[];cat.step=null;emit(world,cat,'plan_cancelled',{why:'the player travelled'});
    }
  }

  /** Done playing: it says so, sits panting, then flops down for a nap, where it stands. */
  function tucker(world,cat,why){
    const p=cfg(world),[lo,hi]=p.rest_s,rest=lo+(hi-lo)*cat.random();
    cat.tuckered={since:world.time,until:world.time+p.pant_s+rest};
    begin(world,cat,[
      {kind:'do',clip:'sit',seconds:p.pant_s,activity:'rest',tuckered:true,effects:{energy:.04}},
      {kind:'do',clip:'nap',seconds:rest,activity:'rest',tuckered:true,effects:{energy:.35,fun:.05}}],'rest','tuckered');
    speak(world,cat,'quit');
    emit(world,cat,'tag_quit',{why});
    const t=world.tag;if(!t)return;
    announce(world,'quit',{cat:cat.id,why});
    t.cats=t.cats.filter(id=>id!==cat.id);
    if(t.it===cat.id){
      // Too tired to chase: the nearest other player is it.
      const here=[cat.body.state.x,cat.body.state.y],next=['player',...t.cats].map(id=>({id,d:dist(here,posOf(world,id)??here)})).sort((a,b)=>a.d-b.d)[0];
      if(next&&t.cats.length){t.it=next.id;t.count={id:next.id,until:world.time+cfg(world).count_s};announce(world,'it',{it:next.id,why:'quit'});}
    }
    if(!t.cats.length)end(world,'everyone is tuckered out');
  }

  /** Who may join: near, up and about, not busy, rested, keen; and how keen. */
  function joinChance(world,cat){
    const p=cfg(world),t=world.tag,s=cat.body.state,step=cat.step;
    if(cat.controller!=='auto'||cat.body.mode!=='walk'||t.cats.includes(cat.id)||s.mode==='swim'||world.waterAt?.(s.x,s.y))return 0;
    if(cat.tuckered&&world.time<cat.tuckered.until)return 0;
    if(dist([s.x,s.y],posOf(world,'player'))>p.join_m)return 0;
    if(p.busy.includes(cat.activity)||cat.activity?.startsWith('use:')||cat.plan.some(x=>['use','fly','gondola'].includes(x.kind)))return 0;
    const moving=step?.kind==='go'||step?.kind==='do'&&p.lively_clips.includes(step.clip);
    if(!moving)return 0;
    const e=cat.needs.energy,f=cat.needs.fun;if(e<=p.join_energy||f>=p.join_fun)return 0;
    const keen=Math.sqrt((e-p.join_energy)/(1-p.join_energy)*((p.join_fun-f)/p.join_fun));
    return clamp((p.age[cat.age]?.join??.2)*(.6+.4*(cat.traits.fun??1))*keen);
  }
  function join(world,cat){
    const t=world.tag;if(t.cats.includes(cat.id))return;
    t.cats.push(cat.id);announce(world,'join',{cat:cat.id});emit(world,cat,'tag_join',{});speak(world,cat,'join');
  }

  function pickMove(world,tagger,tagged){
    const p=cfg(world),age=ageOf(world,tagger),them=ageOf(world,tagged);
    const w={tap:1,pounce:1,bump:.7,tumble:1.3,head_bite:0};
    if(age==='kitten'&&heightOf(world,tagged)>heightOf(world,tagger)+.15)w.head_bite=3;
    if(age==='elder'||them==='elder'){w.pounce=0;w.tumble=0;w.bump=1.4;}
    // He tags with a touch or a hip bump: leaps and rolls are the cats' game.
    if(age==='player'){w.pounce=0;w.tumble=0;w.head_bite=0;w.bump=.8;}
    for(const k of world.tag.recent.slice(-2))w[k]*=.12;
    // A tumble rolls 2.4 m on: there must be ground there.
    const a=posOf(world,tagger),b=posOf(world,tagged),d=dist(a,b)||1,u=[(b[0]-a[0])/d,(b[1]-a[1])/d];
    const end=[b[0]+u[0]*p.moves.tumble.travel_m,b[1]+u[1]*p.moves.tumble.travel_m];
    if(!Number.isFinite(world.height(...end))||world.waterAt?.(...end))w.tumble=0;
    const total=Object.values(w).reduce((a,b)=>a+b,0);let r=random(world)*total;
    for(const [k,v] of Object.entries(w)){r-=v;if(r<=0&&v>0)return k;}
    return 'tap';
  }
  /** A tag, acted out: `kind` one of MOVES, else picked in rotation. */
  function startMove(world,tagger,tagged,kind=pickMove(world,tagger,tagged)){
    const p=cfg(world),t=world.tag,m=p.moves[kind];
    const a=posOf(world,tagger),b=posOf(world,tagged),d=dist(a,b);
    const u=d>.05?[(b[0]-a[0])/d,(b[1]-a[1])/d]:[1,0],at=(o,k,s=0)=>[o[0]+u[0]*k-u[1]*s,o[1]+u[1]*k+u[0]*s];
    // Where each ends up (client/web/src3d/tag-moves.js acts out the way there, and ends exactly here):
    // along u (tagger to tagged), and across it to the tagger's left.
    const travel=m.travel_m??0;
    const land={tap:{[tagger]:at(b,-.62),[tagged]:at(b,.12)},
      pounce:{[tagger]:at(b,.02),[tagged]:at(b,.55)},
      bump:{[tagger]:at(b,-.3,.38),[tagged]:at(b,.2,-.5)},
      tumble:{[tagger]:at(b,travel-.62),[tagged]:at(b,travel+.18)},
      head_bite:{[tagger]:at(b,-.15,1.05),[tagged]:b}}[kind];
    const toward=Math.atan2(u[1],u[0]),back=toward+Math.PI;
    const yaw={tap:[toward,back],pounce:[toward,back],bump:[toward-.35,back+.5],tumble:[toward,back],
      head_bite:[Math.atan2(b[1]-land[tagger][1],b[0]-land[tagger][0]),back]}[kind];
    const headingOf=id=>id==='player'?world.player.heading??toward:catById(world,id).body.state.heading;
    t.move={kind,tagger,tagged,t:0,seconds:m.seconds,from:{[tagger]:a,[tagged]:b},dir:u,land,
      yaw:{[tagger]:yaw[0],[tagged]:yaw[1]},yaw0:{[tagger]:headingOf(tagger),[tagged]:headingOf(tagged)},
      z:{[tagger]:zOf(world,tagger),[tagged]:zOf(world,tagged)}};
    announce(world,'tag',{tagger,tagged,move:kind,violent:!!m.violent,dir:u});
    const who=catById(world,tagger)??catById(world,tagged);
    emit(world,who,'tag',{it:tagged,by:tagger,move:kind});
    const c=catById(world,tagger);if(c)speak(world,c,kind==='head_bite'?'head_bite':'tagging');
    const v=catById(world,tagged);if(v)speak(world,v,'tagged');
    for(const x of [c,v])if(x&&(tagger==='player'||tagged==='player'))remember(world,x,'player');
  }
  function finishMove(world){
    const t=world.tag,m=t.move;
    for(const id of [m.tagger,m.tagged]){
      const c=catById(world,id);if(!c)continue;
      const [x,y]=m.land[id],z=world.height(x,y);
      if(Number.isFinite(z))c.body.state={...c.body.state,x,y,z,speed:0,vx:0,vy:0,heading:m.yaw[id]};
    }
    t.it=m.tagged;t.tags++;t.recent.push(m.kind);if(t.recent.length>4)t.recent.shift();
    t.count={id:m.tagged,until:world.time+cfg(world).count_s};t.noTagBack={id:m.tagger,until:world.time+cfg(world).swap_s};
    t.lastMove={...m,ended:world.time};t.move=null;
    announce(world,'it',{it:t.it,by:m.tagger});
  }

  /** Once a tick, before the cats move: moves, contacts, time, and who joins. */
  function stepTag(world,dt){
    const t=world.tag;if(!t)return;
    const p=cfg(world);
    if(!world.player){end(world,'the player left');return;}
    track(world);
    if(t.move){t.move.t+=dt;if(t.move.t>=t.move.seconds)finishMove(world);return;}
    if(world.time>=t.until){for(const id of [...t.cats]){const c=catById(world,id);if(c&&world.tag)tucker(world,c,'game over');}end(world,'time');return;}
    const counting=t.count&&t.count.id===t.it&&world.time<t.count.until;
    if(!counting){
      const it=posOf(world,t.it),reach=t.it==='player'?p.player_tag_m:p.tag_m;
      const fallen=id=>id!=='player'&&DOWN.has(catById(world,id)?.body.state.balance?.phase);
      const near=['player',...t.cats].filter(id=>id!==t.it&&!(t.noTagBack?.id===id&&world.time<t.noTagBack.until)&&!fallen(id)&&posOf(world,id))
        .map(id=>({id,d:dist(it,posOf(world,id))})).filter(x=>x.d<reach&&Math.abs(zOf(world,x.id)-zOf(world,t.it))<1.5).sort((a,b)=>a.d-b.d)[0];
      if(near&&!fallen(t.it)){startMove(world,t.it,near.id);return;}
    }
    if(world.time>=t.nextJoin){
      t.nextJoin=world.time+p.join_check_s;
      if(t.cats.length<p.max_cats)for(const cat of world.cats){
        if(cat.random()<joinChance(world,cat)){
          announce(world,'joining',{cat:cat.id});
          begin(world,cat,[{kind:'go',to:'player',pace:'sprint',within:p.arena_m*.5},{kind:'chase',activity:'chase',joining:true}],'chase','joined');
          break;
        }
      }
    }
  }

  /** Run toward `angle` wanting `want` m/s, within the cat's athletics: stamina, cornering, braking. */
  function run(world,cat,step,angle,want,dt){
    const a=athletics(world,cat),s=cat.body.state,v=Math.hypot(s.vx??0,s.vy??0),cruise=a.top_mps*a.tired;
    step.stamina??=a.stamina_s;
    const sprinting=!step.winded&&want>cruise+.05&&v>cruise*.9;
    step.stamina=sprinting?step.stamina-dt:Math.min(a.stamina_s,step.stamina+dt*a.stamina_s/a.recover_s);
    if(step.stamina<=0&&!step.winded){step.winded=true;emit(world,cat,'winded',{});}
    if(step.winded&&step.stamina>=a.stamina_s*.6)step.winded=false;
    let target=Math.min(want,step.winded?cruise:a.top_mps);
    step.dir??=s.heading??angle;
    const err=wrap(angle-step.dir),rate=v<1?a.pivot_rad_s:Math.min(a.pivot_rad_s,a.grip_mps2/v);
    step.dir=wrap(step.dir+clamp(err,-rate*dt,rate*dt));
    // Asked to turn more than it can carry its speed through, it brakes first.
    if(Math.abs(err)>1.1&&v>2.5)target=Math.min(target,v*.25);
    const mag=target>.05?clamp(target/a.top_mps):0;
    cat.body.state=stepGround(s,{x:Math.cos(step.dir)*mag,y:Math.sin(step.dir)*mag,run:true},dt,walkOf(world,cat),groundOf(world));
    if(mag>0)cat.needs.energy=clamp(cat.needs.energy-cfg(world).sprint_energy_per_min*(sprinting?1:.4)*dt/60);
  }

  /** The chase step: the cat's part in the session. Returns true when its part is over. */
  function chase(world,cat,step,dt){
    const p=cfg(world),s=cat.body.state;
    if(!world.player){cat.plan=[];emit(world,cat,'plan_cancelled',{why:'the player left'});return true;}
    if(!world.tag)start(world,cat);
    const t=world.tag;
    if(!t.cats.includes(cat.id))join(world,cat);
    for(const [k,v] of Object.entries(p.gains))cat.needs[k]=clamp(cat.needs[k]+v*dt/60);
    cat.needs.energy=clamp(cat.needs.energy-p.energy_per_min*dt/60);
    const inMove=t.move&&(t.move.tagger===cat.id||t.move.tagged===cat.id);
    if(inMove){cat.body.state={...s,speed:0,vx:0,vy:0};cat.body.face=t.move.tagger===cat.id?t.move.tagged:t.move.tagger;return false;}
    if(cat.needs.energy<p.quit_energy){tucker(world,cat,'tired');return false;}
    const here=[s.x,s.y],a=athletics(world,cat);
    if(t.it===cat.id){
      const targets=['player',...t.cats].filter(id=>id!==cat.id&&!(t.noTagBack?.id===id&&world.time<t.noTagBack.until)&&posOf(world,id));
      if(world.time<(t.count?.until??0)&&t.count.id===cat.id){
        // Counting: it stands and watches them scatter.
        const near=targets.map(id=>({id,d:dist(here,posOf(world,id))})).sort((x,y)=>x.d-y.d)[0];
        run(world,cat,step,s.heading??0,0,dt);if(near)cat.body.face=near.id;return false;
      }
      // Sticks with a quarry a while; the player counts a little nearer, so the game stays with them.
      if(!step.quarry||!targets.includes(step.quarry)||world.time>=step.quarryUntil){
        step.quarry=targets.map(id=>({id,d:dist(here,posOf(world,id))*(id==='player'?.8:1)})).sort((x,y)=>x.d-y.d)[0]?.id;
        step.quarryUntil=world.time+2.5;
      }
      if(!step.quarry){run(world,cat,step,s.heading??0,0,dt);return false;}
      const q=perceived(world,cat,step.quarry);
      run(world,cat,step,Math.atan2(q[1]-s.y,q[0]-s.x),a.top_mps,dt);
      return false;
    }
    const q=perceived(world,cat,t.it),d=dist(here,q),home=posOf(world,'player');
    if(d<p.flee_m){
      let angle=Math.atan2(s.y-q[1],s.x-q[0]);
      if(d<p.jink_m){
        if(!step.jink||world.time>=step.jink.until){
          const side=step.jink&&cat.random()<.6?-step.jink.side:cat.random()<.5?-1:1,[lo,hi]=p.jink_s;
          step.jink={side,until:world.time+lo+(hi-lo)*cat.random()};
        }
        angle+=step.jink.side*p.jink_rad;
      }else step.jink=null;
      // Away from the player's game, it curves back toward them.
      if(t.it!=='player'&&dist(here,home)>p.arena_m){const back=Math.atan2(home[1]-s.y,home[0]-s.x);angle+=wrap(back-angle)*.5;}
      if(!step.glance&&d>p.jink_m&&cat.random()<p.glance_per_s*dt){step.glance=world.time+p.glance_s;cat.mind.attend={id:t.it,until:world.time+p.glance_s*2,told:true};emit(world,cat,'glance',{});}
      if(step.glance&&world.time>=step.glance)step.glance=null;
      const want=step.glance?a.top_mps*.35:d<p.flee_m*.5?a.top_mps:a.top_mps*a.tired;
      run(world,cat,step,angle,want,dt);
      return false;
    }
    // Clear: back toward the game if it has strayed, else wait, watching whoever is it, and call out now and then.
    if(dist(here,home)>p.arena_m)run(world,cat,step,Math.atan2(home[1]-s.y,home[0]-s.x),a.top_mps*a.tired*.6,dt);
    else run(world,cat,step,s.heading??0,0,dt);
    cat.body.face=t.it;
    if(world.time>=(step.nextTaunt??0)){if(step.nextTaunt)speak(world,cat,'taunt');step.nextTaunt=world.time+7+6*cat.random();}
    return false;
  }

  /** The clip a cat in a tag move shows, or null (the client acts the move out over it). */
  function moveClip(world,cat){
    const m=world.tag?.move;if(!m||(m.tagger!==cat.id&&m.tagged!==cat.id))return null;
    // A still base pose: the move itself is acted out on top (tag-moves.js), and a baked clip would fight it.
    return 'idle';
  }
  return {stepTag,chase,start,leave,tucker,moveClip,joinChance,pickMove,startMove};
}
