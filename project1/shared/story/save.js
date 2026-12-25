/** The save: one versioned JSON text holding the story and what other modules hand over. Pure: the
 * client owns browser storage, files and every screen.
 *
 *   {format: 'tumbler-save', version, time_s, story, items, cats, player}
 *
 * time_s is seconds of play, the clock state.js events carry: start the next session's from it. `story`
 * is state.js's and checked here. `items` (items.js state) and `cats` (memory.js saveMinds, which carries
 * its own time because the folk clock starts at 0 on each load) are their owners' plain JSON, kept as
 * they are and checked by whoever reads them; null when there is nothing to save.
 *
 * `player` is where he last stood on dry ground, {x, y, heading}; older saves lack it. It is a hint: the
 * client checks the ground still holds him.
 *
 * readSave never throws and never changes or drops what it was given. Refused, it says why in plain
 * words; the caller shows `message`, keeps the text, logs `detail`, and starts fresh beside it.
 */
import {storyFault,FEATS} from './state.js';

export const FORMAT='tumbler-save',SAVE_VERSION=3;

/** `[n]` turns a version n save into version n+1. Change the save's shape, raise SAVE_VERSION and add
 * its step here, with a test. */
export const MIGRATIONS=Object.freeze({
  // S6: the festival's evening, and what he did elsewhere.
  1:s=>({...s,story:{...s.story,festival_t:null,feats:{...FEATS}}}),
  // The festival got its ending (ending.json): one left before that is still on.
  2:s=>({...s,story:{...s.story,festival_over_t:null}}),
});

const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const partFault=s=>!(Number.isFinite(s.time_s)&&s.time_s>=0)?'time_s is not a time':['items','cats'].filter(k=>s[k]!==null&&!object(s[k])).map(k=>`${k} is not an object`)[0]??null;

export function writeSave({time_s,story,items=null,cats=null,player=null},intro){
  const fault=partFault({time_s,items,cats})??storyFault(story,intro);
  if(fault)throw new Error(`Not saved: ${fault}`);
  // JSON turns NaN and Infinity into null, which would come back as a different save.
  return JSON.stringify({format:FORMAT,version:SAVE_VERSION,time_s,story,items,cats,...(player?{player}:{})},
    (key,v)=>{if(typeof v==='number'&&!Number.isFinite(v))throw new Error(`Not saved: ${key} is ${v}`);return v;});
}

/** Where a save's text says he stood, or null if it does not or makes no sense. */
export function savedPlace(text){
  try{const {x,y,heading}=JSON.parse(text).player;return [x,y,heading].every(Number.isFinite)?{x,y,heading}:null;}catch{return null;}
}

const refuse=(reason,message,version=null,detail=null)=>({ok:false,reason,message,version,detail});

/** {ok: true, save, version, migrated} where version is the one the text was written in, or
 * {ok: false, reason, message, version, detail} with reason 'empty', 'corrupt', 'not_a_save', 'too_new'
 * or 'too_old'. `current` and `migrations` are for tests. */
export function readSave(text,intro,{current=SAVE_VERSION,migrations=MIGRATIONS}={}){
  if(text===null||text===undefined||text==='')return refuse('empty','There is no saved game here yet.');
  let save;
  try{save=JSON.parse(text);}
  catch(e){return refuse('corrupt','This save is damaged and cannot be read. It may have been cut short or changed. Nothing in it has been altered.',null,e.message);}
  if(!object(save)||save.format!==FORMAT)return refuse('not_a_save','This is not a save from this game.');
  const version=save.version,damaged=detail=>refuse('corrupt','This save is damaged: parts of it are missing or make no sense. Nothing in it has been altered.',version,detail);
  if(!Number.isInteger(version)||version<1)return refuse('corrupt','This save is damaged: it does not say which version it is. Nothing in it has been altered.',null,`version ${JSON.stringify(version)}`);
  if(version>current)return refuse('too_new',`This save comes from a newer version of the game (save version ${version}; this game reads up to ${current}). Update the game, then open it again. Nothing in it has been altered.`,version);
  for(let v=version;v<current;v++){
    if(!Object.hasOwn(migrations,v))return refuse('too_old',`This save comes from an older version of the game (save version ${version}; this game uses ${current}) and can no longer be brought up to date. Nothing in it has been altered.`,version,`no step from ${v}`);
    try{save={...migrations[v](save),format:FORMAT,version:v+1};}
    catch(e){return damaged(`step from ${v}: ${e.message}`);}
  }
  const fault=partFault(save)??storyFault(save.story,intro);
  return fault?damaged(fault):{ok:true,save,version,migrated:version<current};
}
