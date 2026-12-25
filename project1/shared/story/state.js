/** The courier story: events in, state out. Pure, plain JSON, deterministic, for the save.
 *
 * This is the one home for what happened to the parcels, the request, the festival news and
 * winter (docs/design/S2-MEET-THE-NEIGHBOURS-PLAN.md §4a). Where a parcel lies is items.js's.
 *
 * `reduceStory(state, event, intro)` takes one event stamped with `t`, seconds of play. That clock
 * runs on across saves (save.js `time_s`), unlike the folk world's, which starts at 0 on each load.
 * From items.js, for the parcels of intro.json: item_taken, item_dropped, item_wet, item_rolled,
 * item_picked_up, item_given. The story's own:
 *   {event: 'player_sent', by}    an intro pointed the player at the giver; by is the cat who did
 *   {event: 'request_agreed'}     the player said they will carry the parcels
 *   {event: 'news_told'}          the festival news is out, and with it winter
 *   {event: 'festival_began'}     he walked in to the festival for the first time (festival.js)
 *   {event: 'festival_over'}      he sat by the fire to the end (ending.json); leaving early is not this
 *   {event: 'ghost_run', won}     he finished the Ghost Run
 *   {event: 'course_flown'}       he flew a guided course to its end
 * An event that changes nothing (a repeat, one out of place, any other event) returns the same object,
 * so a caller can log it. Nothing here times out or fails.
 *
 * State: {sent_by: [cat ids], agreed_t, parcels: {[item]: {from, to, at, late_t, given_t, marks}},
 *   last, news_t, festival_t, festival_over_t, feats: {ghost_run, ghost_beaten, course}}. A time is null until it happens. `at` is 'giver', 'carried',
 *   'dropped' or 'delivered'; late_t is when a delivery starts to count as very late; marks are what
 *   the parcel went through, for good; last is the parcel something last happened to.
 */
const AT=['giver','carried','dropped','delivered'],MARKS=['dropped','wet','rolled'];
/** What he has done elsewhere in the valley that the cats talk about. */
export const FEATS=Object.freeze({ghost_run:false,ghost_beaten:false,course:false});

export function createStory(intro){
  if(intro.version!==1)throw new Error(`Unsupported intro version: ${intro.version}`);
  return {sent_by:[],agreed_t:null,
    parcels:Object.fromEntries(intro.parcels.map(p=>[p.item,{from:intro.giver.cat,to:p.to,at:'giver',late_t:null,given_t:null,marks:{dropped:false,wet:false,rolled:false}}])),
    last:null,news_t:null,festival_t:null,festival_over_t:null,feats:{...FEATS}};
}

export function reduceStory(state,event,intro){
  const {event:kind,t}=event;
  if(!(Number.isFinite(t)&&t>=0))throw new Error(`${kind} needs a time in seconds, not ${t}`);
  switch(kind){
    case 'player_sent':return state.sent_by.includes(event.by)?state:{...state,sent_by:[...state.sent_by,event.by]};
    case 'request_agreed':return state.agreed_t===null?{...state,agreed_t:t}:state;
    case 'news_told':return state.news_t===null&&newsReady(state,intro)?{...state,news_t:t}:state;
    case 'festival_began':return state.news_t!==null&&state.festival_t===null&&state.festival_over_t===null?{...state,festival_t:t}:state;
    case 'ghost_run':return did(state,event.won?['ghost_run','ghost_beaten']:['ghost_run']);
    case 'course_flown':return did(state,['course']);
    case 'festival_over':return state.news_t!==null&&state.festival_over_t===null?{...state,festival_over_t:t}:state;
  }
  const p=Object.hasOwn(state.parcels,event.item??'')?state.parcels[event.item]:null;if(!p)return state;
  const change=(patch,more={})=>({...state,...more,last:event.item,parcels:{...state.parcels,[event.item]:{...p,...patch}}});
  const mark=name=>({marks:{...p.marks,[name]:true}}),out=p.at==='carried'||p.at==='dropped';
  switch(kind){
    // Taking one is agreeing, whatever was said.
    case 'item_taken':return p.at==='giver'?change({at:'carried',late_t:t+intro.very_late_s},{agreed_t:state.agreed_t??t}):state;
    case 'item_dropped':return p.at==='carried'?change({at:'dropped',...mark('dropped')}):state;
    case 'item_wet':return out&&!p.marks.wet?change(mark('wet')):state;
    case 'item_rolled':return out&&!p.marks.rolled?change(mark('rolled')):state;
    case 'item_picked_up':return p.at==='dropped'?change({at:'carried'}):state;
    case 'item_given':
      // items.js has already let go of it, so ignoring this would lose the parcel.
      if(event.to!==p.to)throw new Error(`${event.item} is for ${p.to}, not ${event.to}`);
      return out?change({at:'delivered',given_t:t}):state;
  }
  return state;
}

const did=(state,feats)=>feats.every(f=>state.feats[f])?state:{...state,feats:{...state.feats,...Object.fromEntries(feats.map(f=>[f,true]))}};
const newsReady=(state,intro)=>Object.values(state.parcels).some(p=>p.to===intro.festival.news_from&&p.at==='delivered');

/** The one winter switch: the world is in winter from the news on, for good. */
export const isWinter=state=>state.news_t!==null;

/** What the story knows to be true for this cat at `now` (seconds of play): names from the `fact` list
 * in bible.schema.json, for voice.js and for witness.js `facts`. "The parcel being talked about" is the
 * cat's own; for the cat who gave them out, the one something last happened to. */
export function storyFacts(state,catId,now){
  const all=Object.values(state.parcels),own=all.find(p=>p.to===catId),gave=all.some(p=>p.from===catId);
  const talk=own??(gave?state.parcels[state.last]:undefined),arrived=p=>p.at==='delivered',done=all.every(arrived);
  return Object.entries({
    juno_sent:state.sent_by.includes('juno'),
    pip_led:gave&&state.sent_by.includes('pip'),
    not_agreed:state.agreed_t===null,
    has_parcel:own?.at==='carried',
    no_parcel:!all.some(p=>p.at==='carried'),
    parcels_left:state.agreed_t!==null&&!done,
    parcel_delivered:!!talk&&arrived(talk),
    tobu_delivered:all.some(p=>p.to==='tobu'&&arrived(p)),
    all_delivered:done,
    very_late:!!talk&&talk.late_t!==null&&(talk.given_t??now)>=talk.late_t,
    parcel_dropped:!!talk&&talk.marks.dropped&&talk.at!=='dropped',  // and picked up again
    parcel_wet:!!talk&&talk.marks.wet,
    parcel_rolled:!!talk&&talk.marks.rolled,
    news_untold:state.news_t===null,
    news_told:state.news_t!==null,
    festival_over:state.festival_over_t!==null,
    ran_ghost:state.feats.ghost_run,
    beat_ghost:state.feats.ghost_beaten,
    flew_course:state.feats.course,
    winter:isWinter(state),
  }).filter(([,yes])=>yes).map(([fact])=>fact);
}

/** What is wrong with a story state read from outside, in a few words, or null. A save can be damaged or
 * edited, and the reducer trusts its state. */
export function storyFault(state,intro){
  const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v),fresh=createStory(intro);
  const keys=(v,like)=>object(v)&&Object.keys(v).sort().join()===Object.keys(like).sort().join();
  const time=v=>v===null||Number.isFinite(v)&&v>=0;
  if(!keys(state,fresh))return 'the story has missing or unknown parts';
  if(!Array.isArray(state.sent_by)||!state.sent_by.every(s=>typeof s==='string'))return 'who sent the player is unreadable';
  if(![state.agreed_t,state.news_t,state.festival_t,state.festival_over_t].every(time))return 'a time is not a time';
  if(!keys(state.feats,FEATS)||!Object.values(state.feats).every(v=>typeof v==='boolean'))return 'what he has done is unreadable';
  if(!keys(state.parcels,fresh.parcels))return 'the parcels are not the ones in this game';
  for(const [item,like] of Object.entries(fresh.parcels)){
    const p=state.parcels[item];
    if(!keys(p,like)||p.from!==like.from||p.to!==like.to||!AT.includes(p.at)||!time(p.late_t)||!time(p.given_t)
      ||!keys(p.marks,like.marks)||!MARKS.every(m=>typeof p.marks[m]==='boolean'))return `${item} is unreadable`;
    if((p.at==='giver')!==(p.late_t===null)||(p.at==='delivered')!==(p.given_t!==null))return `${item} is in two places`;
    if(p.at!=='giver'&&state.agreed_t===null)return `${item} was taken before anyone agreed`;
  }
  if(state.last!==null&&!Object.hasOwn(fresh.parcels,state.last))return 'the last parcel is unknown';
  if(state.news_t!==null&&!newsReady(state,intro)||(state.festival_t!==null||state.festival_over_t!==null)&&state.news_t===null)return 'the festival came out of order';
  return null;
}
