/** B8: hide-and-seek, a cat's game with the player (folk.json mind.hide). Rules only; deterministic but for each cat's
 * own random. X east, Y north, SI.
 *
 * A playful cat (mischief or more) that is its own, on foot and near a player who has stood still a few seconds may
 * start a game: it says so, runs to a spot behind a tree that hides it from his eye, and waits there, peeking now and
 * then. He finds it by coming close, or by seeing it in the open nearby: it says so, remembers the game (gossip.js can
 * pass it on) and likes him a little more. If he walks off or takes too long it comes out with no word: a player who
 * does not want to play is never pressed. One game at a time, none during tag, and a cat asks at most once a again_s.
 *
 * world.hide = {cat, spot: [x, y], phase: 'running' | 'hiding', since, nextPeek} while a game is on, else null.
 * world.trunks: [{x, y, r}] for the trees that hide a cat (built in folk.js createFolkWorld).
 */
import {record} from './memory.js';
import {outranked} from './claims.js';

const EYE_M=1.2;

/** Trunks of trees that can hide a cat, from placement.json, sized by kind and scale. */
export function trunksOf(placement,config){
  const k=config.mind.hide?.trunk_m??{};
  return placement.instances.filter(i=>k[i.kind]).map(i=>({x:i.position_m[0],y:i.position_m[1],r:k[i.kind]*(i.scale?.[0]??1)}));
}

/** Where `cat` could hide from `player` ({x, y, z}): behind the trunk nearest the cat, within spot_m, that blocks his
 * eye (world.hitTest) and is at least min_m from him; null if none. */
export function hidingSpot(world,cat,player){
  const h=world.config.mind.hide,s=cat.body.state;if(!world.hitTest||!player)return null;
  const z=p=>(world.height(p[0],p[1])??s.z)+EYE_M,eye=[player.x,player.y,(player.z??z([player.x,player.y]))+EYE_M];
  const near=world.trunks.filter(t=>Math.abs(t.x-s.x)<h.spot_m&&Math.abs(t.y-s.y)<h.spot_m).map(t=>({t,d:Math.hypot(t.x-s.x,t.y-s.y)})).filter(o=>o.d<h.spot_m).sort((a,b)=>a.d-b.d);
  for(const {t} of near){
    const dx=t.x-player.x,dy=t.y-player.y,d=Math.hypot(dx,dy)||1,spot=[t.x+dx/d*(t.r+.6),t.y+dy/d*(t.r+.6)];
    if(Math.hypot(spot[0]-player.x,spot[1]-player.y)<h.min_m)continue;
    if(world.hitTest(eye,[spot[0],spot[1],z(spot)],.05))return spot;
  }
  return null;
}

export function createHideRules({emit,say,begin,remember}){
  const line=(world,cat,kind)=>{const l=world.config.mind.hide.lines[kind];say(world,cat,l[Math.floor(cat.random()*l.length)]);};
  const free=(world,cat)=>cat.controller==='auto'&&cat.body.mode==='walk'&&!world.tag&&!(cat.tuckered&&world.time<cat.tuckered.until)
    &&!['chase','fly','gondola','use'].includes(cat.step?.kind)&&!(cat.step?.face&&!cat.step.reflex)&&cat.activity!=='fly';
  const end=(world,why)=>{const c=world.cats.find(c=>c.id===world.hide.cat);if(c){c.plan=[];c.step=null;c.activity=null;c.hiding=false;}emit(world,c,'hide_over',{why});world.hide=null;};
  const seen=(world,cat)=>{const p=world.player,s=cat.body.state;return !world.hitTest?.([p.x,p.y,(p.z??s.z)+EYE_M],[s.x,s.y,s.z+.6],.05);};

  function start(world,cat){
    const h=world.config.mind.hide,spot=hidingSpot(world,cat,world.player);if(!spot)return false;
    cat.hideAsked=world.time;line(world,cat,'start');
    begin(world,cat,[{kind:'go',to:spot,pace:'run',within:1.2},{kind:'do',clip:'sit',seconds:h.give_up_s,effects:{},activity:'hide'}],'hide','hide');
    cat.hiding=true;world.hide={cat:cat.id,spot,phase:'running',since:world.time,nextPeek:Infinity};
    emit(world,cat,'hide_start',{spot:spot.map(Math.round)});return true;
  }

  /** Every step, after tag. */
  function stepHide(world,dt){
    const h=world.config.mind.hide,p=world.player;if(!h)return;
    world.playerStill=p&&(p.speed??0)<.3?(world.playerStill??0)+dt:0;
    if(world.hide){
      const g=world.hide,cat=world.cats.find(c=>c.id===g.cat);
      // He is off his feet a moment (a jump, a tumble), or in a scene: the game waits.
      const above=outranked(world,'hide');
      if(cat&&(!p||above==='scene')){if(p){g.since+=dt;g.nextPeek+=dt;}return;}
      const why=!cat?'gone':above?above:cat.controller!=='auto'?'taken':Math.hypot(cat.body.state.x-p.x,cat.body.state.y-p.y)>h.away_m?'he left':world.time-g.since>h.give_up_s?'gave up':null;
      if(why)return end(world,why);
      const d=Math.hypot(cat.body.state.x-p.x,cat.body.state.y-p.y);
      if(g.phase==='running'&&cat.step?.activity==='hide'){g.phase='hiding';g.nextPeek=world.time+h.peek_s[0]+cat.random()*(h.peek_s[1]-h.peek_s[0]);}
      if(g.phase==='hiding'&&(d<=h.found_m||d<=h.see_m&&seen(world,cat))){
        cat.plan=[];cat.step=null;cat.activity=null;cat.hiding=false;line(world,cat,'found');
        remember(cat,'player','player',world.time,{meeting:true,affinity:world.config.mind.bond.tag});
        if(cat.mind.memory)record(cat.mind.memory,{t:world.time,kind:'played_hide',subject:'player',weight:.4});
        emit(world,cat,'hide_found',{after_s:Math.round(world.time-g.since)});world.hide=null;return;
      }
      if(g.phase==='hiding'&&world.time>=g.nextPeek){
        // A peek: a look round the trunk at him.
        cat.mind.attend={id:'player',until:world.time+1.5,told:true};emit(world,cat,'hide_peek',{});
        g.nextPeek=world.time+h.peek_s[0]+cat.random()*(h.peek_s[1]-h.peek_s[0]);
      }
      return;
    }
    if(!p||outranked(world,'hide')||world.playerStill<h.still_s)return;
    if(world.cats.some(c=>c.activity==='chase'))return;  // someone is running over to play tag, or has just arrived (between two steps)
    for(const cat of world.cats){
      if(cat.mind.temperament.mischief<h.mischief||!free(world,cat)||world.time-(cat.hideAsked??-Infinity)<h.again_s)continue;
      if(Math.hypot(cat.body.state.x-p.x,cat.body.state.y-p.y)>h.invite_m)continue;
      if(start(world,cat))return;
      cat.hideAsked=world.time;  // nowhere to hide here: not again for a while
    }
  }
  return {stepHide};
}
