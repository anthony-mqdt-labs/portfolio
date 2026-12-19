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
 * world.tagLast.
 *
 * The player can leave (leave(): the leave key, fast travel, or going off foot). Every cat in the game or on its way
 * minds a little (mood by age, a memory, no asking again for snub_s), and says so if it is there to: the one chasing
 * him stops short, the one he hands "it" to counts, a cat close by says bye, one on its way sits down. Two or more
 * cats left play on around where he was (session.out, session.home). One left alone, the game ends, and it is not
 * tired: as social and mischievous as it is (play.seek), it goes to the nearest free cat and asks; a keen one says
 * yes and they play on, else it gives up. Otherwise it sits down.
 *
 * The story comes first (claims.js). A scene holds the game: its clock and contacts stop, everyone waits, and whoever is
 * it counts again after. Someone leading him somewhere calls him out of it ('called'): he leaves, but nobody minds.
 *
 * A trip that passes time (folk.js skipAhead) plays the game out at once instead (playOut): every cat in it played
 * till it tired, remembers who with, and minds his going only half as much, since the game ended long ago. It ends
 * with no banner, and the next time a cat meets him it talks about the game (mind.playedOn). */
import {stepGround} from '../activities/moves.js';
import {DOWN} from '../activities/balance.js';
import {feel} from './mind.js';
import {record,createMemory} from './memory.js';
import {outranked} from './claims.js';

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
  // Who can tag and be tagged, and where the game is: without the player once he has left it.
  const players=t=>t.out?t.cats:['player',...t.cats];
  const centre=world=>world.tag?.out?world.tag.home:posOf(world,'player');
  // On its way to a game, or in one; a lone cat looking for a friend is neither, yet.
  const chasing=c=>c.step?.kind==='chase'&&!c.step.seek||c.plan.some(s=>s.kind==='chase'&&!s.seek);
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

  // Ends where a cat just stops rather than tiring; 'the player travelled' (time passed) also has no banner.
  const STOPS=new Set(['the player left','called away','nobody left to play','the player travelled']);
  function end(world,why){
    const t=world.tag;if(!t)return;
    if(why!=='the player travelled')announce(world,'end',{why,tags:t.tags,it:t.it});
    t.ended=world.time;world.tagLast=t;world.tag=null;
    for(const cat of world.cats)if(chasing(cat)){
      if(STOPS.has(why)){cat.plan=[];cat.step=null;emit(world,cat,why==='called away'?'let_go':'plan_cancelled',{why});}
      else tucker(world,cat,'game over');
    }
  }
  const sulk=(world,c)=>begin(world,c,[{kind:'do',clip:'sit',seconds:cfg(world).sulk_s,activity:'rest'}],'rest','sulk');

  /** Left alone in a game he has left: not tired. It may go and ask the nearest free cat to play (play.seek), else
   * it sits down. */
  function lone(world,cat){
    const p=cfg(world),s=p.seek,here=[cat.body.state.x,cat.body.state.y];
    const chance=clamp(s.chance*(cat.traits.social??1)*(.5+(cat.mind.temperament?.mischief??.5)));
    const friend=cat.random()<chance?world.cats.filter(o=>o!==cat&&free(world,o)&&dist(here,[o.body.state.x,o.body.state.y])<=s.range_m)
      .sort((a,b)=>dist(here,[a.body.state.x,a.body.state.y])-dist(here,[b.body.state.x,b.body.state.y]))[0]:null;
    if(!friend){sulk(world,cat);return null;}
    begin(world,cat,[{kind:'go',to:friend.id,pace:'run',within:2.2},{kind:'chase',activity:'chase',seek:friend.id}],'chase','seek');
    emit(world,cat,'tag_seek',{friend:friend.id});
    return friend.id;
  }
  /** The seeker has reached its friend and asks; the friend answers by how keen it is. */
  function ask(world,cat,step){
    const o=catById(world,step.seek);step.seek=null;
    speak(world,cat,'seek');
    if(world.tag||!o||o.random()>=keen(world,o)){
      if(o&&!world.tag)speak(world,o,'seek_no');
      emit(world,cat,'tag_seek_no',{friend:o?.id});cat.plan=[];return true;
    }
    const t=start(world,cat);t.out=true;t.home=[cat.body.state.x,cat.body.state.y];
    begin(world,o,[{kind:'chase',activity:'chase'}],'chase','asked');join(world,o);
    return false;
  }

  /** A trip that passed time: the game ended long ago. Every cat in it played till it tired (or the time ran out),
   * and has rested since; each remembers the game, and if he was in it, minds a little and will speak of it.
   * Cats on their way never got there. Quiet: no banner. */
  function playOut(world,seconds){
    const p=cfg(world),t=world.tag;
    for(const c of world.cats)if(!t?.cats.includes(c.id)&&chasing(c)){c.plan=[];c.step=null;emit(world,c,'plan_cancelled',{why:'the player travelled'});}
    if(!t)return null;
    const withHim=!t.out,who=withHim?['player',...t.cats]:t.cats;
    for(const id of t.cats){
      const c=catById(world,id),minutes=Math.min(seconds/60,Math.max(0,(c.needs.energy-p.quit_energy)/p.energy_per_min));
      const memory=c.mind.memory??=createMemory();
      record(memory,{t:world.time,kind:'played_tag',subject:withHim?'player':t.it,weight:.5,with:who.filter(x=>x!==id),it:t.it,minutes:Math.round(minutes)});
      if(withHim){
        feel(c,(p.left_mood[c.age]??p.left_mood.adult)*.5);
        record(memory,{t:world.time,kind:'left_game',subject:'player',weight:.2,how:'travel'});
        // It tells him about the game before it asks him to play again: snub_s from when he is back.
        c.mind.playedOn=true;c.mind.ranOff=false;c.tagSnubUntil=world.time+seconds+p.snub_s;
      }
      // It played the game to its end: nothing was cut short, so no plan_cancelled (which stings, mind.felt).
      c.tuckered=null;c.plan=[];c.step=null;c.activity=null;
    }
    const out={cats:[...t.cats],withHim};
    end(world,'the player travelled');
    return out;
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
    // Without the player, one cat cannot play alone.
    if(t.out&&t.cats.length===1){const last=catById(world,t.cats[0]);end(world,'nobody left to play');lone(world,last);return;}
    if(t.it===cat.id){
      // Too tired to chase: the nearest other player is it.
      const here=[cat.body.state.x,cat.body.state.y],next=players(t).map(id=>({id,d:dist(here,posOf(world,id)??here)})).sort((a,b)=>a.d-b.d)[0];
      if(next&&t.cats.length){t.it=next.id;t.count={id:next.id,until:world.time+cfg(world).count_s};announce(world,'it',{it:next.id,why:'quit'});}
    }
    if(!t.cats.length)end(world,'everyone is tuckered out');
  }

  /** On foot, dry, not in a game, not busy, not resting off a game: a cat that could be asked to play. */
  function free(world,cat){
    const p=cfg(world),s=cat.body.state;
    if(cat.controller!=='auto'||cat.body.mode!=='walk'||cat.hiding||world.tag?.cats.includes(cat.id)||chasing(cat)||cat.step?.seek||s.mode==='swim'||world.waterAt?.(s.x,s.y))return false;
    if(cat.tuckered&&world.time<cat.tuckered.until)return false;
    return !(p.busy.includes(cat.activity)||cat.activity?.startsWith('use:')||cat.plan.some(x=>['use','fly','gondola'].includes(x.kind)));
  }
  /** Who may join: near, up and about, not busy, rested, keen; and how keen. */
  function joinChance(world,cat){
    const p=cfg(world),s=cat.body.state,step=cat.step;
    if(!free(world,cat)||world.influences?.[cat.id])return 0;  // one with the story on its mind has better things to do
    const at=centre(world);if(!at||dist([s.x,s.y],at)>p.join_m)return 0;
    const moving=step?.kind==='go'||step?.kind==='do'&&p.lively_clips.includes(step.clip);
    if(!moving)return 0;
    return keen(world,cat);
  }
  /** How keen a free cat is to play: high energy and low fun; kittens most, elders hardly. */
  function keen(world,cat){
    const p=cfg(world);if(!free(world,cat))return 0;
    const e=cat.needs.energy,f=cat.needs.fun;if(e<=p.join_energy||f>=p.join_fun)return 0;
    const want=Math.sqrt((e-p.join_energy)/(1-p.join_energy)*((p.join_fun-f)/p.join_fun));
    return clamp((p.age[cat.age]?.join??.2)*(.6+.4*(cat.traits.fun??1))*want);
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
    // Off foot (flying, riding): he has left the game, and any cat on its way to one.
    if(!world.player&&(world.tag&&!world.tag.out||world.cats.some(c=>!world.tag?.cats.includes(c.id)&&chasing(c))))leave(world,'gone');
    const above=outranked(world,'tag');
    if(above==='lead'&&(world.tag&&!world.tag.out||world.cats.some(c=>!world.tag?.cats.includes(c.id)&&chasing(c))))leave(world,'called');
    const t=world.tag;if(!t)return;
    const p=cfg(world);
    track(world);
    // A move already begun is acted out; then everything waits for the scene.
    if(above==='scene'&&!t.out&&!t.move){t.until+=dt;t.nextJoin+=dt;t.count={id:t.it,until:world.time+p.count_s};return;}
    if(t.move){t.move.t+=dt;if(t.move.t>=t.move.seconds)finishMove(world);return;}
    if(world.time>=t.until){for(const id of [...t.cats]){const c=catById(world,id);if(c&&world.tag)tucker(world,c,'game over');}end(world,'time');return;}
    const counting=t.count&&t.count.id===t.it&&world.time<t.count.until;
    if(!counting){
      const it=posOf(world,t.it),reach=t.it==='player'?p.player_tag_m:p.tag_m;
      const fallen=id=>id!=='player'&&DOWN.has(catById(world,id)?.body.state.balance?.phase);
      const near=players(t).filter(id=>id!==t.it&&!(t.noTagBack?.id===id&&world.time<t.noTagBack.until)&&!fallen(id)&&posOf(world,id))
        .map(id=>({id,d:dist(it,posOf(world,id))})).filter(x=>x.d<reach&&Math.abs(zOf(world,x.id)-zOf(world,t.it))<1.5).sort((a,b)=>a.d-b.d)[0];
      if(near&&!fallen(t.it)){startMove(world,t.it,near.id);return;}
    }
    if(world.time>=t.nextJoin){
      t.nextJoin=world.time+p.join_check_s;
      if(t.cats.length<p.max_cats)for(const cat of world.cats){
        if(cat.random()<joinChance(world,cat)){
          announce(world,'joining',{cat:cat.id});
          begin(world,cat,[{kind:'go',to:t.out?t.home:'player',pace:'sprint',within:p.arena_m*.5},{kind:'chase',activity:'chase',joining:true}],'chase','joined');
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
    if(step.seek)return ask(world,cat,step);
    if(!world.player&&!world.tag?.out){cat.plan=[];emit(world,cat,'plan_cancelled',{why:'the player left'});return true;}
    const above=outranked(world,'tag');
    if(above&&!world.tag){cat.plan=[];emit(world,cat,'plan_cancelled',{why:'he is busy'});return true;}
    if(!world.tag)start(world,cat);
    const t=world.tag;
    if(above==='scene'&&!t.out&&!t.move){run(world,cat,step,s.heading??0,0,dt);cat.body.face='player';if(!t.cats.includes(cat.id))join(world,cat);return false;}
    if(!t.cats.includes(cat.id))join(world,cat);
    for(const [k,v] of Object.entries(p.gains))cat.needs[k]=clamp(cat.needs[k]+v*dt/60);
    cat.needs.energy=clamp(cat.needs.energy-p.energy_per_min*dt/60);
    const inMove=t.move&&(t.move.tagger===cat.id||t.move.tagged===cat.id);
    if(inMove){cat.body.state={...s,speed:0,vx:0,vy:0};cat.body.face=t.move.tagger===cat.id?t.move.tagged:t.move.tagger;return false;}
    if(cat.needs.energy<p.quit_energy){tucker(world,cat,'tired');return false;}
    const here=[s.x,s.y],a=athletics(world,cat);
    if(t.it===cat.id){
      const targets=players(t).filter(id=>id!==cat.id&&!(t.noTagBack?.id===id&&world.time<t.noTagBack.until)&&posOf(world,id));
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
    const q=perceived(world,cat,t.it),d=dist(here,q),home=centre(world);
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

  /** He leaves the game, or a cat on its way to one: how is 'quit' (the leave key), 'travel' (fast travel), 'gone'
   * (off foot) or 'called' (the story has somewhere to take him: told as a quit, and nobody minds). Returns what happened, for the presentation: {how, situation: 'chased' | 'it' | 'near' | 'far' |
   * 'coming' | 'travel', cat (the cat it happened with), it (who he handed it to), playing (cats still playing),
   * seek (the friend a last cat left alone goes to ask, else null)};
   * null when he was in no game and nobody was on the way. */
  function leave(world,how){
    const p=cfg(world),t=world.tag&&!world.tag.out?world.tag:null;
    const coming=world.cats.filter(c=>!t?.cats.includes(c.id)&&!world.tag?.cats.includes(c.id)&&chasing(c));
    if(!t&&!coming.length)return null;
    const me=posOf(world,'player'),far=id=>me?dist(me,posOf(world,id)):Infinity,nearest=ids=>ids.slice().sort((a,b)=>far(a)-far(b))[0]??null;
    const called=how==='called',quit=how==='quit'||called;
    // Everyone it touches minds, a kitten most, an elder least, and remembers; gone without a word, he ran off.
    for(const c of [...(t?.cats??[]).map(id=>catById(world,id)),...coming]){
      if(!called){
        feel(c,p.left_mood[c.age]??p.left_mood.adult);
        if(c.mind.memory)record(c.mind.memory,{t:world.time,kind:'left_game',subject:'player',weight:.4,how});
        if(!quit)c.mind.ranOff=true;
        c.tagSnubUntil=world.time+p.snub_s;
      }
      emit(world,c,'tag_left',{how});
    }
    for(const c of coming){c.plan=[];c.step=null;}
    if(!t){
      const c=catById(world,nearest(coming.map(c=>c.id)));sulk(world,c);if(quit)speak(world,c,'waved_off');
      for(const o of coming)if(o!==c)emit(world,o,'plan_cancelled',{why:'the player left'});
      return {how,situation:quit?'coming':'travel',cat:c.id,it:null,playing:0};
    }
    // A move with him in it is called off: he cannot be in one once out.
    if(t.move&&(t.move.tagger==='player'||t.move.tagged==='player'))t.move=null;
    t.out=true;t.home=me??posOf(world,t.cats[0]);
    let situation=quit?null:'travel',cat=null,it=null,seek=null;
    if(t.it==='player'){
      it=cat=nearest(t.cats);t.it=it;t.count={id:it,until:world.time+p.count_s};t.noTagBack=null;
      announce(world,'it',{it,why:'left'});situation??='it';if(quit)speak(world,catById(world,it),'tagged');
    }else if(quit&&far(t.it)<p.flee_m){situation='chased';cat=t.it;speak(world,catById(world,cat),'time_out');}
    else{cat=nearest(t.cats);if(!situation){situation=far(cat)<=p.leave_near_m?'near':'far';if(situation==='near')speak(world,catById(world,cat),'bye');}}
    announce(world,'left',{how,situation,cat,it});
    if(t.cats.length<2){
      // Nobody to play with: the last one looks for a friend, or sits down.
      const last=t.cats.map(id=>catById(world,id));end(world,called?'called away':'the player left');for(const c of last)seek=lone(world,c);
    }
    return {how,situation,cat,it,playing:world.tag?world.tag.cats.length:0,seek};
  }

  /** The clip a cat in a tag move shows, or null (the client acts the move out over it). */
  function moveClip(world,cat){
    const m=world.tag?.move;if(!m||(m.tagger!==cat.id&&m.tagged!==cat.id))return null;
    // A still base pose: the move itself is acted out on top (tag-moves.js), and a baked clip would fight it.
    return 'idle';
  }
  return {stepTag,chase,start,tucker,leave,playOut,moveClip,joinChance,keen,pickMove,startMove};
}
