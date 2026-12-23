/** Cats notice what the player does, remember it, and one of them may say something.
 *
 * The one path for the cats' social life (docs/design/S2-MEET-THE-NEIGHBOURS-PLAN.md §4a): an
 * event is sensed, goes into each witness's memory, memory and the moment become facts, the facts
 * pick a line (voice.js), and the line goes out through `say`. Scenes use contextFor() for what a
 * cat knows and tell() to speak, so a cat has one memory and one mouth.
 *
 * Deterministic. Engine-neutral, X east, Y north, Z up. Rules are witness.json.
 */
import {command} from './folk.js';
import {createMemory,record,noteSaid} from './memory.js';
import {authoredLine} from './voice.js';

const CLOSE_M=4,PLACE_M=15,WATER_M=8,LOW_M=25,STEEP=.25;

/** `facts(catId)` returns what only the story and the sky know: parcels, winter, morning. */
export function createWitness({world,rules,bibles,facts=()=>[]}){
  if(rules.version!==1)throw new Error(`Unsupported witness version: ${rules.version}`);
  const bible=new Map(bibles.map(b=>[b.id,b])),spoken={};
  for(const cat of world.cats)cat.mind.memory??=createMemory();
  const near=(p,x,y,m)=>!!p&&Math.hypot(p[0]-x,p[1]-y)<=m;
  const byWater=(x,y)=>[[0,0],[1,0],[-1,0],[0,1],[0,-1]].some(([a,b])=>world.waterAt(x+a*WATER_M,y+b*WATER_M));
  const slope=(x,y)=>Math.hypot(world.ground(x+1,y)-world.ground(x-1,y),world.ground(x,y+1)-world.ground(x,y-1))/2;

  /** What voice.js needs to pick this cat's line now. `at` is where the player is ({x, y, z?}, z
   * only in the air); `more` is what only the caller knows, such as a scene's beat. */
  function contextFor(cat,{at=world.player,flying=false,more=[]}={}){
    const m=cat.mind,s=cat.body.state,out=new Set([...facts(cat.id),...more]),when=(fact,yes)=>{if(yes)out.add(fact);};
    const since=world.time-(m.memory.first.talked??world.time);
    out.add(since>rules.visit_gap_s?'returning':'first_meeting');
    when('tumbled_again',m.memory.first.tumble!==undefined);
    // B7: what it only heard about from another cat (gossip.js).
    const heard=kind=>m.memory.events.some(e=>e.kind===kind&&e.subject==='player'&&e.from);
    when('heard_tumble',heard('tumble'));when('heard_whacked',heard('whack'));
    when('aloft',cat.body.mode==='flight');
    // On her own time on the ground. A lesson or scene drives the cat and says which she is.
    when('grounded',cat.body.mode==='walk'&&cat.controller==='auto');
    when('fishing',cat.step?.clip==='fish');
    if(at){
      when('close_by',!flying&&near([s.x,s.y],at.x,at.y,CLOSE_M));
      when('in_garden',near(cat.places.garden,at.x,at.y,PLACE_M));
      when('over_home',flying&&near(cat.places.home,at.x,at.y,PLACE_M));
      when('near_water',byWater(at.x,at.y));
      when('on_slope',!flying&&slope(at.x,at.y)>STEEP);
      when('low_flight',flying&&at.z-world.ground(at.x,at.y)<LOW_M);
    }
    return {name:rules.player_name,affinity:m.known.player?.affinity??0,facts:[...out],said:m.memory.said};
  }

  /** Say this and remember having said it. False if the cat could not. A remark is not a meeting: only the
   * courier, which knows who is talking to the player, marks `first.talked`. */
  function tell(cat,text,{tone,act}={}){
    if(!command(world,cat,{verb:'say',text,tone,act}).ok)return false;
    cat.mind.lastBark=world.time;  // Shared with folk.js barks, so neither talks over the other.
    noteSaid(cat.mind.memory,text);
    return true;
  }

  function senses(cat,e,rule){
    const s=cat.body.state,z=e.z??world.ground(e.x,e.y),d=Math.hypot(s.x-e.x,s.y-e.y,s.z-z);
    const clear=()=>!world.hitTest?.([s.x,s.y,s.z+1.2],[e.x,e.y,z+1.2],.05);
    return d<=rule.hear_m||d<=rule.see_m&&cat.step?.clip!=='nap'&&clear()?d:null;
  }

  /** The player did something: {kind, x, y, z?, facts?}, kind from witness.json, z only for
   * fly_over, facts what only the client can tell (hard_tumble, whacked_post). Everyone who sensed it looks and
   * remembers; the nearest with something to say says it. Returns {saw: ids, nearest first, spoke, text}. */
  function witness(event){
    const rule=Object.hasOwn(rules.events,event.kind)?rules.events[event.kind]:null;
    if(!rule)throw new Error(`No witness rule for ${event.kind}`);
    const saw=world.cats.map(cat=>({cat,d:senses(cat,event,rule)})).filter(w=>w.d!==null).sort((a,b)=>a.d-b.d||(a.cat.id<b.cat.id?-1:1)).map(w=>w.cat);
    let spoke=null,text=null;
    if(rule.intent&&world.time-(spoken[event.kind]??-Infinity)>=rule.again_s)for(const cat of saw){
      if(!bible.has(cat.id)||cat.controller!=='auto'||world.time-cat.mind.lastBark<world.config.mind.bark_gap_s)continue;
      const line=authoredLine(bible.get(cat.id),rule.intent,contextFor(cat,{at:event,flying:event.kind==='fly_over',more:event.facts}));
      if(line&&tell(cat,line.text,line)){spoke=cat.id;text=line.text;spoken[event.kind]=world.time;break;}
    }
    for(const cat of saw){
      record(cat.mind.memory,{t:world.time,kind:event.kind,subject:'player',weight:rule.weight});
      if(!cat.mind.attend?.told)cat.mind.attend={id:'player',until:world.time+rules.look_s};
    }
    return {saw:saw.map(c=>c.id),spoke,text};
  }
  return {contextFor,tell,witness};
}
