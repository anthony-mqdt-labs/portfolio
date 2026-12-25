/** The courier story as it is played: who can be talked to, what E does, what gets said, and the
 * parcels, story and save behind it. Engine-neutral and deterministic; the client draws it and
 * passes key presses in. The rules are elsewhere (interact.js, items.js, state.js, witness.js);
 * this joins them, and is the one place that turns an item event into story.
 *
 * A thing changes hands on the press and the lines follow, so walking off mid-sentence costs
 * words and never a parcel. A line is picked when it is spoken, from what is true by then.
 *
 * Hollis's ask, his handing over, each delivery and news a delivery left untold are scenes (`talking.scene`): the client films them,
 * and each leaves a summary (`takeScene()`) however it ends. A cat with something for the player comes to meet them.
 */
import {command,setController,seeOff} from '../npc/folk.js';
import {remember} from '../npc/mind.js';
import {record,saveMinds,loadMinds} from '../npc/memory.js';
import {authoredLine} from '../npc/voice.js';
import {perform} from '../npc/visemes.js';
import {createWitness} from '../npc/witness.js';
import {claim} from '../npc/claims.js';
import {setInfluence,storyInfluences} from '../npc/influence.js';
import {offer,catCandidate,bodyBusy} from '../play/interact.js';
import {createItems,carried,onGround,takeItem,giveItem,pickUpItem,throwItem,spillItems,stepItems,recheckItems} from '../play/items.js';
import {placeWagon,towWagon,canRide,spilledBy} from '../play/wagon.js';
import {pushClear,wagonDiscs} from '../play/contact.js';
import {useToy,throwFor} from '../play/toys.js';
import {createStory,reduceStory,storyFacts,isWinter} from './state.js';
import {createFestival} from './festival.js';
import {writeSave} from './save.js';
import {createDirector,stepDirector,offersRound} from './director.js';

/** leave_m: past this the cat stops talking. blimp_m: this near a mast is at the blimps. thanks: what a
 * delivery adds to a cat's affinity (-1..1). A line stays up read_s plus a second for every read_cps characters. */
/** late_s: a press this soon after an offer slipped away still does it, if the cat is within late_m. No ride is offered
 * ride_gap_s after any other offer, nor within owed_m of someone whose parcel he has. */
const ROUND_M=15,PRESS={late_s:.5,late_m:5,ride_gap_s:1.5,owed_m:8};
/** The one cat noise of a scene, before the words of its line: seconds. */
export const MEOW_S=.75;
const HOME_S=180,LEAVE_M=9,NOTICE_S=.2,BLIMP_M=40,THANKS=.4,READ_S=1.6,READ_CPS=15;
/** How long a line stays up: to be read, and to be said. */
export const holdOf=(text,extra=0)=>Math.max(READ_S+text.length/READ_CPS,perform(text).seconds+extra+.5);
/** A cat with something for the player sets off once they are between near_m and far_m, stops at the folk's
 * arrive_m from them, and comes again only after they have been away_m off. */
const MEET={near_m:8,far_m:25,away_m:30,hold_s:30,give_up_s:40};

/** `wagon`: wagon.json, for Ronin's wagon (hollis lends it with the parcels; docs/superpowers/specs/2026-12-16-wagon-design.md);
 * without it the parcels ride on his back, as before. `reactions`: reactions.json, for the toys (A7). `masts`: [[x, y]] of the blimp masts. `sky()`: facts only the client's sky knows (morning, snowing).
 * `festival`: festival.json, for the evening (festival.js); without it there is none. `saved`: readSave's `save`, or null. `onEvent`: every item and story event, stamped with play time. */
export function createCourier({world,rules,bibles,intro,table,reactions=null,wagon:wagonRules=null,festival:festivalRules=null,masts=[],sky=()=>[],saved=null,onEvent=null}){
  const bible=new Map(bibles.map(b=>[b.id,b])),lastTalk={},giver=intro.giver.cat;
  let time=saved?.time_s??0,story=saved?.story??createStory(intro),items=createItems(),talk=null,notice=0,director=createDirector(),ended=null;
  const came={},answered={};let toyReady=0,toyLast='';
  // The wagon: his once he has agreed to carry the parcels (so a save needs nothing more); where it stands, and
  // whether he has it with him. What he carries rides in it, so it is only to hand when the wagon is.
  let cart=null,dry=null,towing=false,offered=null;  // dry: where the wagon last rolled on dry ground; offered: {o, t}, the last offer that was not a ride
  const hasWagon=()=>!!wagonRules&&story.agreed_t!==null;
  const inHand=mode=>!hasWagon()||towing||mode==='wagon'?carried(items):[];
  let stood=saved?.player??null;  // where he last stood on dry ground, for the save
  // A7: the toys, and who gives each once his parcel has arrived.
  const toys=Object.entries(table.items).filter(([,r])=>r.kind==='toy').map(([id,r])=>({id,...r}));
  const cast=world.cats.filter(c=>bible.has(c.id)),evening=festivalRules&&createFestival({world,rules:festivalRules});
  const ears=createWitness({world,rules,bibles,facts:id=>[...storyFacts(story,id,time),...sky()]});
  wish();
  if(saved){loadMinds(world,saved.cats);restore(saved.items);}

  /** The story says which parcels are out; a save's items only say where. One that is missing or
   * makes no sense is back in the player's hands, so a damaged save never loses a parcel. */
  function restore(from){
    const finite=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
    for(const [id,p] of Object.entries(story.parcels)){
      if(p.at!=='carried'&&p.at!=='dropped')continue;
      const i=from?.[id],lies=p.at==='dropped'&&['ground','loose'].includes(i?.at)&&finite(i.xyz_m);
      items[id]=!lies?{at:'carried'}:i.at==='ground'?{at:'ground',xyz_m:i.xyz_m}:{at:'loose',xyz_m:i.xyz_m,v_mps:[0,0,0],t_s:0,travelled_m:0,stopped:true};
      if(!lies&&p.at==='dropped')happened([{event:'item_picked_up',item:id,at:null}]);
    }
    // A toy is his once its giver's parcel arrived (the story says); the save only says where it is.
    for(const t of toys){
      if(!Object.values(story.parcels).some(p=>p.to===t.from&&p.at==='delivered'))continue;
      const i=from?.[t.id];items[t.id]=['ground','loose'].includes(i?.at)&&finite(i.xyz_m)?(i.at==='ground'?{at:'ground',xyz_m:i.xyz_m}:{at:'loose',xyz_m:i.xyz_m,v_mps:[0,0,0],t_s:0,travelled_m:0,stopped:true}):{at:'carried'};
    }
    items=recheckItems(table,items,world);
  }
  function happened(events){for(const e of events){const stamped={...e,t:time},was=story;story=reduceStory(story,stamped,intro);if(story!==was)wish();onEvent?.(stamped);}}
  /** Where the story would like its cats now, put to their own minds (influence.js). */
  function wish(){const now={...storyInfluences(story,intro),...evening?.wishes()};for(const c of world.cats)setInfluence(world,c.id,now[c.id]??null);}
  function apply(result){items=result.state;happened(result.events);return result.events.length>0;}

  const context=(cat,more=[])=>{
    const s=cat.body.state,blimps=masts.some(([x,y])=>Math.hypot(x-s.x,y-s.y)<BLIMP_M);
    return ears.contextFor(cat,{more:blimps?[...more,'at_blimps']:more});
  };
  /** This cat's line for an intent, or null. A scene beat only counts if the cat has words for that beat. */
  function lineFor(cat,{intent,beat=null,fresh=false}){
    const b=bible.get(cat.id);
    if(beat&&!b.lines.some(l=>l.intent===intent&&l.facts?.includes(beat)))return null;
    const c=context(cat,beat?[beat]:[]),line=authoredLine(b,intent,c);
    return line&&fresh&&c.said.includes(line.text)?null:line;
  }

  /** What this cat would say if talked to now: a list of lines to try, each said if there are words for it. */
  function smallTalk(cat,mode){
    // His parcel is out with the player, but in the wagon he left somewhere.
    const own=Object.entries(story.parcels).find(([,p])=>p.to===cat.id);
    if(own?.[1].at==='carried'&&!inHand(mode).includes(own[0]))return [{intent:'parcel_where'}];
    const m=cat.mind.memory,facts=storyFacts(story,cat.id,time),has=f=>facts.includes(f),now=world.time;
    const here=now-(lastTalk[cat.id]??-Infinity)<=rules.visit_gap_s;
    const hello=here?[]:[lineFor(cat,{intent:m.first.talked===undefined?'greet':'second_visit'})?{intent:m.first.talked===undefined?'greet':'second_visit'}:{intent:'greet'}];
    if(cat.id===giver&&has('not_agreed')&&m.first.asked===undefined)return [...hello,{intent:'give',peak:true,done:()=>record(m,{t:world.time,kind:'asked',subject:'player',weight:.5})}];
    // Interrupted before the news: it comes first next time.
    if(cat.id===intro.festival.news_from&&has('parcel_delivered')&&has('news_untold'))return [...hello,...news];
    // At the festival's evening: what he did, and the evening itself, before anything they would say elsewhere.
    const here_now=!!evening?.has(story,cat),said={intent:'at_festival',fresh:true};
    if(here_now&&lineFor(cat,said))return [said];
    if(hello.length&&lineFor(cat,hello[0]))return hello;
    const topics=[...(cat.id===giver&&(has('parcel_dropped')||has('parcel_wet'))?['parcel_tumbled']:[]),...(cat.id===giver&&has('very_late')?['parcel_late']:[]),
      ...(has('news_told')&&!has('festival_over')&&!here_now?['festival']:[]),...(has('winter')?['winter']:[])];
    const topic=topics.map(intent=>({intent,fresh:true})).find(t=>lineFor(cat,t));
    return [topic??{intent:'farewell'}];
  }
  const news=[{intent:'receive',beat:'festival_news',peak:true,done:()=>happened([{event:'news_told'}])},{intent:'receive',beat:'news_told'}];
  function thanks(cat){
    const facts=storyFacts(story,cat.id,time),has=f=>facts.includes(f);
    const state=['parcel_dropped','parcel_wet','parcel_rolled'].some(has)?[{intent:'parcel_tumbled'}]:has('very_late')?[{intent:'parcel_late'}]:[];
    return [{intent:'receive'},...state,{intent:'receive',beat:'opening_parcel',peak:true},...(cat.id===intro.festival.news_from&&has('news_untold')?news:[]),{intent:'receive',beat:'scene_closing',peak:true}];
  }

  /** `scene`: 'ask', 'take', 'give' or 'news' (the news an interrupted delivery still owes) for the conversations the client films, else null. */
  function begin(cat,script,scene=null,more={}){talk={cat,script:[...script],text:null,tone:null,until:0,scene,said:[],peak:false,peaked:false,...more};next();}
  /** Say a line to the player himself, up for `hold` seconds. This is what counts as having met, unlike a remark (witness.js). */
  function speak(cat,line,hold=holdOf(line.text)){
    if(!ears.tell(cat,line.text,line))return false;
    cat.said.until=world.time+hold;lastTalk[cat.id]=world.time;cat.mind.memory.first.talked??=world.time;
    return true;
  }
  function next(){
    for(let beat;beat=talk.script.shift();){
      const line=lineFor(talk.cat,beat);if(!line)continue;
      // One cat noise a scene, on the first of its most felt lines that has words; the words come after it.
      const peak=!!beat.peak&&!!talk.scene&&!talk.peaked,cat=talk.cat,hold=holdOf(line.text,peak?MEOW_S:0);
      // Stand and face him for as long as it takes to read.
      command(world,cat,{verb:'wait',seconds:hold+1,talking:true});command(world,cat,{verb:'face',at:'player',seconds:hold+1});
      if(!speak(cat,line,hold))continue;
      if(peak)cat.said.lead=MEOW_S;
      Object.assign(talk,{beat:beat.beat??null,text:line.text,tone:line.tone,until:world.time+hold,peak,peaked:talk.peaked||peak});talk.said.push(line);beat.done?.();
      return;
    }
    hush();
  }
  function hush(){
    if(talk?.cat.said?.text===talk?.text)talk.cat.said=null;
    if(talk?.scene)ended={cat:talk.cat.id,kind:talk.scene,title:summary(talk),quote:(talk.said.filter(l=>l.tone==='warm').at(-1)??talk.said.at(-1))?.text??null};
    talk=null;
  }
  /** What came of a scene, in a line, for the screen between it and play (A14). */
  function summary({cat,scene,taken}){
    const left=Object.values(story.parcels).filter(p=>p.at!=='delivered').length;
    return {ask:`${cat.name} has parcels for you to carry`,take:`Took ${taken} parcels from ${cat.name}`,
      give:`Delivered ${cat.name}'s parcel · ${left?`${left} left`:'all delivered'}${toys.some(t=>t.from===cat.id&&items[t.id])?` · ${cat.name} gave you ${toys.find(t=>t.from===cat.id).gift} (U)`:''}`,news:`${cat.name} told you the news`}[scene];
  }

  /** Someone with something for the player (a parcel they carry for it; the giver with parcels to hand out) comes over, once an approach.
   * On the way it is the courier's (agent), so its own curiosity does not take it over; it is its own again on arrival, in a
   * conversation, or if it cannot get there. */
  function meet(mode,body){
    const mine=carried(items);
    const has=cat=>cat.id===giver?Object.values(story.parcels).some(p=>p.from===giver&&p.at==='giver'):Object.entries(story.parcels).some(([item,p])=>p.to===cat.id&&mine.includes(item));
    for(const cat of cast){
      const s=cat.body.state,d=Math.hypot(s.x-body.x,s.y-body.y),c=came[cat.id];
      if(c?.coming){
        const there=!cat.step&&!cat.plan.length;
        if(talk?.cat===cat){}
        else if(there){command(world,cat,{verb:'wait',seconds:MEET.hold_s});command(world,cat,{verb:'face',at:'player',seconds:MEET.hold_s});}
        else if(d>MEET.away_m||world.time-c.t>MEET.give_up_s)command(world,cat,{verb:'stop'});
        else continue;
        setController(world,cat,'auto');c.coming=false;
      }
      if(d>MEET.away_m){delete came[cat.id];continue;}
      if(c||talk||mode!=='walk'||d<MEET.near_m||d>MEET.far_m||cat.controller!=='auto'||cat.body.mode!=='walk'||!has(cat))continue;
      if(!command(world,cat,{verb:'go_to',place:'player',pace:'run'}).ok)continue;
      came[cat.id]={coming:true,t:world.time};setController(world,cat,'agent');
    }
  }

  /** The director's words out (director.js): story events, cats sent about, and a line called out. A cat the
   * director walks somewhere is the agent's until it is told to stop, so its own brain does not wander it off. */
  function direct(dt,mode,body,lesson){
    const free=c=>!!c&&c.body.mode==='walk'&&talk?.cat!==c&&(c.controller==='auto'||c.controller==='agent'&&c.id===led);
    const cats=Object.fromEntries([intro.giver.cat,intro.lead.by].map(id=>world.cats.find(c=>c.id===id)).filter(Boolean)
      .map(c=>[c.id,{xy:[c.body.state.x,c.body.state.y],free:free(c),idle:!c.step&&!c.plan?.length,playing:c.activity==='chase'}]));
    const took=went;went=false;
    const s={t:world.time,onFoot:mode==='walk'&&!!body,player:body?[body.x,body.y]:[0,0],lesson,cats,tag:!!world.tag&&!world.tag.out,went:took};
    const r=stepDirector(director,story,s,dt,intro);director=r.d;
    for(const o of r.out){
      if(o.event){happened([{event:o.event,by:o.by}]);continue;}
      const cat=world.cats.find(c=>c.id===o.cat);if(!cat)continue;
      // Round the lake with him (find's 'round'): set down at the far corner, a few steps ahead.
      if(o.place){const [x,y]=o.place,z=world.height(x,y);if(Number.isFinite(z))cat.body={...cat.body,mode:'walk',state:{...cat.body.state,mode:'ground',x,y,z,speed:0,vx:0,vy:0}};continue;}
      if(o.say){const line=lineFor(cat,{intent:o.say,beat:o.beat??null});if(line)speak(cat,line);continue;}
      if(o.command.verb==='stop'&&cat.id===led){command(world,cat,o.command);setController(world,cat,'auto');led=null;continue;}
      if(o.cat===intro.lead.by&&o.command.verb==='go_to'&&!led){led=cat.id;setController(world,cat,'agent');}
      command(world,cat,o.command);
    }
  }
  let led=null,went=false;
  /** Pip's offer at the shore, while he is by him: go round the lake together (director.js, intro.lead.round). */
  const round=(mode,body)=>{
    if(!offersRound(director)||mode!=='walk'||bodyBusy(mode,body))return null;
    const s=world.cats.find(c=>c.id===intro.lead.by).body.state,d=Math.hypot(s.x-body.x,s.y-body.y);
    return d<ROUND_M?{verb:'round',kind:'cat',id:intro.lead.by,item:null,distance_m:d}:null;
  };
  /** Where that sets him down: the corner the last leg starts from, facing along it, for that line is known to be clear. */
  const roundTo=()=>{const p=intro.lead.path_xy_m,k=intro.lead.round.to_leg,[b,c]=[p[k-1],p[k]];return {x:b[0],y:b[1],heading:Math.atan2(c[1]-b[1],c[0]-b[0])};};

  /** At the festival everyone is always chatting with someone: such a guest turns to him when he walks up. */
  const mingling=c=>!!evening?.has(story,c)&&c.controller==='auto'&&c.step?.clip==='chat';
  function find(mode,body){
    if(talk||!body)return null;
    const far=round(mode,body);if(far)return far;
    const ready=story.agreed_t!==null||cast.find(c=>c.id===giver)?.mind.memory.first.asked!==undefined;
    const out=id=>Object.entries(story.parcels).filter(([,p])=>id===p.from&&p.at==='giver'&&ready).map(([item])=>item);
    const mine=id=>Object.entries(story.parcels).filter(([,p])=>id===p.to).map(([item])=>item);
    const found=offer({x:body.x,y:body.y,z:body.z,heading:body.heading??0,carrying:inHand(mode),busy:bodyBusy(mode,body)},
      cast.map(c=>catCandidate(c,{gives:out(c.id),accepts:mine(c.id),waiting:!!came[c.id]?.coming||mingling(c)})),onGround(items));
    if(found)offered={o:found,t:time};
    const owed=()=>cast.some(c=>Math.hypot(c.body.state.x-body.x,c.body.state.y-body.y)<PRESS.owed_m&&mine(c.id).some(i=>inHand(mode).includes(i)));
    // Nothing else to do here, the wagon at hand and the ground falling away ahead: E rides it.
    if(!found&&hasWagon()&&cart&&!(offered&&time-offered.t<PRESS.ride_gap_s)&&!owed()&&mode==='walk'&&!bodyBusy(mode,body)&&canRide(wagonRules,cart,body,world.height,world))return {verb:'ride',kind:'wagon',id:'wagon',item:null,distance_m:0};
    if(found?.verb!=='talk')return found;
    const cat=world.cats.find(c=>c.id===found.id);
    return smallTalk(cat,mode).some(b=>lineFor(cat,b))?found:null;
  }
  const label=o=>{
    const name=o.kind==='cat'?world.cats.find(c=>c.id===o.id).name:null;
    return {give:`Give ${name} the parcel`,take:'Take the parcels',pick_up:`Pick up ${table.items[o.item]?.label}`,talk:`Talk to ${name}`,ride:'Ride the wagon',round:`Go round the lake with ${name}`}[o.verb];
  };

  return {
    /** What E would do now: interact.js's offer and the words for it, or null. */
    prompt(mode,body){const o=find(mode,body);return o&&{...o,text:label(o)};},
    /** A wagon crash (navigation, ride mode 'wagon'): everything in it is thrown out with its speed `v` ([vx, vy]) from
     * `at` ([x, y, z]), to settle where he can reach it. The wagon is left where it crashed. */
    spill(at,v){if(!hasWagon())return false;towing=false;cart=dry??cart;return apply(spillItems(table,items,at,v,wagonRules.spill));},
    /** The wagon, for the client to draw: {x, y, z, heading, towing}, or null before hollis lends it. */
    get wagon(){return hasWagon()&&cart?{...cart,towing}:null;},
    /** The toy U would use now, or null: the toys in his hands take turns, one a press. */
    toy(mode,body){
      if(!reactions||!body||bodyBusy(mode,body)||talk)return null;
      const held=inHand(mode).filter(id=>table.items[id].kind==='toy');
      // The next after the last one used, by name, so a thrown one leaving his hands does not skip another.
      return held.length?toys.find(t=>t.id===(held.find(id=>id>toyLast)??held[0])):null;
    },
    /** U went down: use the toy in his hands (shared/play/toys.js). The cats who answer are sent off; the propeller is thrown and
     * falls like a dropped thing, to be picked up again. Emits {event: 'toy_used', ...} for the client to draw. False if nothing happened. */
    use(mode,body){
      const t=this.toy(mode,body);if(!t||time<toyReady)return false;
      const p={x:body.x,y:body.y,z:body.z,heading:body.heading??0},r=useToy(reactions,world,t.toy,p,answered);if(!r)return false;
      toyReady=time+reactions.actions.use.rearm_s;toyLast=t.id;
      for(const a of r.answers){const cat=world.cats.find(c=>c.id===a.cat);for(const c of a.commands)command(world,cat,c);}
      if(r.show.throw){const f=throwFor(reactions,t.toy,p);apply(throwItem(items,t.id,f.at,f.v_mps));}
      onEvent?.({event:'toy_used',item:t.id,t:time,...r});
      return true;
    },
    /** The interact key went down. True if the press was used: to act, or to move a conversation on. */
    press(mode,body){
      if(talk){next();return true;}
      let o=find(mode,body);
      // It stepped out of reach as the key went down: he still meant it.
      if(!o&&body&&!bodyBusy(mode,body)&&offered&&time-offered.t<=PRESS.late_s&&offered.o.kind==='cat'){
        const c=world.cats.find(c=>c.id===offered.o.id),s=c.body.state;if(!catCandidate(c,{waiting:mingling(c)}).busy&&Math.hypot(s.x-body.x,s.y-body.y)<PRESS.late_m)o=offered.o;
      }
      if(!o)return false;
      offered=null;
      if(o.verb==='round'){went=true;onEvent?.({event:'went_round',t:time,to:roundTo()});return true;}
      if(o.verb==='pick_up')return apply(pickUpItem(items,o.item));
      if(o.verb==='ride'){onEvent?.({event:'wagon_ride',t:time,at:[cart.x,cart.y,cart.z],heading:body.heading??0});return true;}
      const cat=world.cats.find(c=>c.id===o.id);
      if(o.verb==='talk'){const script=smallTalk(cat,mode);begin(cat,script,script.some(b=>b.intent==='give')?'ask':script.includes(news[0])?'news':null);}
      else if(o.verb==='give'){
        apply(giveItem(items,o.item,cat.id));remember(cat,'player','player',world.time,{affinity:THANKS});
        for(const t of toys)if(t.from===cat.id)apply(takeItem(table,items,t.id,cat.id));  // A7: and a toy back
        begin(cat,thanks(cat),'give');
      }
      else{
        let taken=0;
        for(const [item,p] of Object.entries(story.parcels))if(p.from===cat.id&&p.at==='giver'&&apply(takeItem(table,items,item,cat.id)))taken++;
        begin(cat,[{intent:'give',peak:true},{intent:'farewell'}],'take',{taken});
      }
      return true;
    },
    /** Advance by dt, after the folk world has. `mode` is 'walk' on foot, anything else aloft. `lesson`: juno's
     * lesson, 'idle', 'active', 'declined' or 'landed' (director.js). `hold`: 'scene' or 'lead' while the client has the player for
     * one of its own (juno's invitation, her lesson), for who gives way to whom (npc/claims.js). */
    step(dt,mode,body,{lesson='idle',hold=null}={}){
      time+=dt;direct(dt,mode,body,lesson);
      claim(world,'scene',!!talk||hold==='scene');claim(world,'lead',!!director.lead||!!director.guide||hold==='lead');
      if(!body)return;
      if(mode==='walk'&&!bodyBusy(mode,body)&&Number.isFinite(world.height(body.x,body.y)))stood={x:body.x,y:body.y,heading:body.heading??0};
      const e=evening?.step(story,dt,body,wish);
      if(e?.began){happened([{event:'festival_began'}]);if(e.caller)ears.tell(e.caller.cat,e.caller.text);}
      meet(mode,body);
      // The wagon follows him on foot, rides under him, and waits where he left it when he is off his feet.
      if(hasWagon()&&body){
        if(!cart){cart=placeWagon(wagonRules,body,world.height);towing=true;}
        if(mode==='wagon'){cart={x:body.x,y:body.y,z:body.z,heading:body.heading??cart.heading};towing=true;if(Number.isFinite(world.height(cart.x,cart.y))&&!world.waterAt?.(cart.x,cart.y))dry=cart;}
        else{const t=towWagon(wagonRules,cart,body,mode==='walk'&&!bodyBusy(mode,body),towing,world.height,world.hitTest);({wagon:cart,towing}=t);
          if(t.left)for(const id of spilledBy(wagonRules,t.left,onGround(items)))apply(pickUpItem(items,id));}
      }
      // Nobody walks through it: a cat on foot goes round.
      if(cart)for(const c of world.cats){
        const s=c.body.state;if(c.body.mode!=='walk'||Math.hypot(s.x-cart.x,s.y-cart.y)>2)continue;
        const at=pushClear(s,.3,wagonDiscs(cart)),z=at&&world.height(...at);if(Number.isFinite(z))c.body.state={...s,x:at[0],y:at[1],z};
      }
      // What rides in the wagon does not fall out when he tumbles on foot: only a wagon crash spills it (spill()).
      apply(stepItems(table,items,mode,hasWagon()?{...body,balance:null,jumpPhase:body?.jumpPhase==='tumble'||body?.jumpPhase==='bounce'?'grounded':body?.jumpPhase}:body,dt,world));
      // Someone he could deal with turns to him, which also keeps a shy cat from backing off (folk.js reflexes).
      if(!talk&&(notice-=dt)<=0){notice=NOTICE_S;const o=find(mode,body);if(o?.kind==='cat')command(world,world.cats.find(c=>c.id===o.id),{verb:'face',at:'player',seconds:1});}
      if(!talk)return;
      const s=talk.cat.body.state;talk.cat.mind.lastBark=world.time;  // its own barks wait until it is done
      if(mode!=='walk'||Math.hypot(s.x-body.x,s.y-body.y)>LEAVE_M||talk.cat.controller!=='auto'){
        // Walked off on foot mid-line: it watches him go (etiquette.js). Flying off is not leaving in a huff.
        const cat=talk.cat;hush();if(mode==='walk')seeOff(world,cat);
      }
      else if(world.time>=talk.until)next();
    },
    /** End the conversation now (Esc, Leave). What was handed over stays handed over. */
    leave(){if(talk)hush();},
    /** What came of the last scene, {cat, kind, title, quote}, once; else null. */
    takeScene(){const e=ended;ended=null;return e;},
    /** He did something elsewhere that the story keeps: {event: 'ghost_run', won} or {event: 'course_flown'} (state.js). */
    did(event){
      const was=story;happened([event]);
      // The walk home from the festival is quiet: no cat starts a game of tag for a while.
      if(event.event==='festival_over'&&story!==was)for(const c of world.cats)c.tagSnubUntil=Math.max(c.tagSnubUntil??0,world.time+HOME_S);
      return story!==was;
    },
    /** The player did something the cats may notice (witness.js). */
    witness:e=>ears.witness(e),
    save:()=>writeSave({time_s:time,story,items,cats:saveMinds(world),player:stood},intro),
    get story(){return story;},get winter(){return isWinter(story);},get time_s(){return time;},
    get carried(){return carried(items);},get ground(){return onGround(items);},get items(){return items;},
    /** A scene is being set (the client, behind a cut): `cat` and `player` are the marks ({x, y, z, heading}) and `side`
     * the one it is filmed from. The wagon waits behind the player, clear of the camera. */
    mark(cat,player,side){
      if(!talk)return;
      talk.cat.body.state={...talk.cat.body.state,x:cat.x,y:cat.y,z:cat.z,heading:cat.heading,speed:0,vx:0,vy:0};talk.cat.body.facing=cat.heading;
      if(cart){const a=player.heading-side*2.2,d=wagonRules.tow.tow_m,x=player.x+Math.cos(a)*d,y=player.y+Math.sin(a)*d;cart={x,y,z:world.height(x,y)??player.z,heading:a+Math.PI};}
    },
    /** {cat, text, tone, scene, peak, beat, line} while someone is speaking to the player, else null. peak: this line is the scene's one cat noise. beat: its place in the scene;
     * line: how many have been said, this one included. */
    get talking(){return talk&&{cat:talk.cat.id,text:talk.text,tone:talk.tone,scene:talk.scene,peak:talk.peak,beat:talk.beat??null,line:talk.said.length};},
  };
}
