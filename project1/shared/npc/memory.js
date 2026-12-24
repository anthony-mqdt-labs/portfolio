/** What a cat remembers happening. Pure, plain JSON, small enough to save, no randomness.
 *
 * mind.js `known` is who a cat knows and how well; this is what happened. An entry is
 * {t, kind, subject, weight, detail?, from?}: when (world seconds), what, to whom, how much it
 * mattered (0..1), and which cat told it, if it is second-hand. Memories fade by half every
 * HALF_LIFE_S, and the weakest is dropped when there are too many. `first` keeps when each kind
 * of thing first happened, for good. Story facts (parcels, the festival) are not kept here: they
 * must never fade.
 */
export const MEMORY_CAP=60,SAID_CAP=40,HALF_LIFE_S=1800;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),num=Number.isFinite;
const strength=(e,now)=>e.weight*2**(-(now-e.t)/HALF_LIFE_S);

export const createMemory=()=>({events:[],first:{},said:[]});

export function record(memory,{t,kind,subject,weight=.5,...more}){
  const entry={t,kind,subject,weight,...more};
  memory.events.push(entry);memory.first[kind]??=t;
  if(memory.events.length>MEMORY_CAP)memory.events.splice(memory.events.reduce((w,e,i,all)=>strength(e,t)<strength(all[w],t)?i:w,0),1);
  return entry;
}

/** Memories of a kind and/or about someone, strongest now first. */
export function recall(memory,{kind,subject}={},now){
  return memory.events.filter(e=>(kind===undefined||e.kind===kind)&&(subject===undefined||e.subject===subject))
    .sort((a,b)=>strength(b,now)-strength(a,now)||b.t-a.t);
}

/** Remember having said this, newest last: voice.js `context.said`. */
export function noteSaid(memory,text){memory.said=[...memory.said.filter(s=>s!==text),text].slice(-SAID_CAP);}

/** Everyone with a mind to save: the cats, and Kuri once the client has put him there (buddy.js). */
const minds=world=>world.buddy?[...world.cats,world.buddy]:world.cats;

/** The cats' part of a save: what they need, who they know, what they remember. */
export function saveMinds(world){
  return {time:world.time,cats:Object.fromEntries(minds(world).map(c=>[c.id,structuredClone({needs:c.needs,known:c.mind.known,memory:c.mind.memory})]))};
}

/** Put saved minds back. The folk clock starts again on every load, so times are shifted to keep
 * each memory as old as it was. A save can be edited or damaged: anything malformed is skipped. */
export function loadMinds(world,saved){
  if(!num(saved?.time))return;
  const shift=world.time-saved.time,list=v=>Array.isArray(v)?v:[],entries=v=>Object.entries(v&&typeof v==='object'?v:{});
  for(const cat of minds(world)){
    const s=saved.cats?.[cat.id];if(!s)continue;
    for(const k of Object.keys(cat.needs))if(num(s.needs?.[k]))cat.needs[k]=clamp(s.needs[k],0,1);
    cat.mind.known=Object.fromEntries(entries(s.known).filter(([,k])=>k&&['first_seen_s','last_seen_s','meetings','affinity'].every(f=>num(k[f])))
      .map(([id,k])=>[id,{kind:String(k.kind),first_seen_s:k.first_seen_s+shift,last_seen_s:k.last_seen_s+shift,meetings:k.meetings,affinity:clamp(k.affinity,-1,1)}]));
    cat.mind.memory={
      events:list(s.memory?.events).filter(e=>num(e?.t)&&num(e.weight)&&typeof e.kind==='string'&&typeof e.subject==='string').slice(-MEMORY_CAP).map(e=>({...e,t:e.t+shift,...(num(e.heard_t)?{heard_t:e.heard_t+shift}:{})})),
      first:Object.fromEntries(entries(s.memory?.first).filter(([,t])=>num(t)).map(([k,t])=>[k,t+shift])),
      said:list(s.memory?.said).filter(t=>typeof t==='string').slice(-SAID_CAP)};
  }
}
