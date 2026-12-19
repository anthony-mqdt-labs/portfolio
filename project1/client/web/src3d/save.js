/** The player's saved game in this browser: kept as they play, written to a file, read from one.
 * What a save holds, its version and its checks are shared/story/save.js.
 *
 * A save this game cannot read is never thrown away: it moves to its own key, the player is told
 * why in plain words and can write it to a file, and play starts fresh beside it.
 */
import {readSave,SAVE_VERSION} from '../../../shared/story/save.js';

export const KEY='tumbler.save',KEPT='tumbler.save.kept';
const WINTER='tumbler.winter';  // winter.js remembers the season apart; a different game brings its own

export function createSaves({intro,storage=globalThis.localStorage,log=console}){
  const note=(level,event,data={})=>log[level]?.(JSON.stringify({ts:new Date().toISOString(),level,component:'save',event,session_id:'web',pid:0,...data}));
  const get=key=>{try{return storage.getItem(key);}catch{return null;}};
  const set=(key,text)=>{try{storage.setItem(key,text);return true;}catch(e){note('warn','save_failed',{error:e.name});return false;}};
  const text=get(KEY),read=readSave(text,intro);let notice=null,stopped=false,kept=KEPT;
  if(read.ok){if(read.migrated)note('info','save_migrated',{from:read.version,to:SAVE_VERSION});note('info','save_loaded',{version:read.version});}
  else if(read.reason!=='empty'){
    // If it cannot be set aside (storage full or blocked), leave it where it is and save nothing over it.
    for(let n=2;get(kept)!==null&&get(kept)!==text;n++)kept=`${KEPT}.${n}`;  // never over an earlier one
    stopped=!set(kept,text);notice=`${read.message}${stopped?' It is still in this browser, so this visit will not be saved.':' It is kept in this browser, and you can write it to a file from the controls page.'}`;
    note('error','save_refused',{reason:read.reason,version:read.version,detail:read.detail,kept:!stopped});
  }
  return {loaded:read.ok?read.save:null,notice,version:SAVE_VERSION,get kept(){return get(kept);},
    /** Keep this text. False if the browser refused. */
    write(next){return !stopped&&set(KEY,next);},
    /** Check a file's text and make it the save to load next. Null, or why it was refused. */
    replace(next){
      const r=readSave(next,intro);if(!r.ok){note('warn','import_refused',{reason:r.reason,version:r.version,detail:r.detail});return r.message;}
      if(!set(KEY,next))return 'This browser would not store the save, so nothing has changed.';
      try{storage.removeItem(WINTER);}catch{}
      stopped=true;note('info','save_imported',{version:r.version});return null;
    },
    /** Forget the game in this browser; the page must reload. */
    clear(){try{storage.removeItem(KEY);storage.removeItem(WINTER);stopped=true;note('info','save_cleared');return true;}catch{return false;}}};
}

/** The saved-game part of the controls page. `current()` is the text of the game as it stands. */
/** `logs()`: the runtime log as JSONL (run-log.js), for the export button; absent, no button. */
export function savePanel({saves,current,logs=null,reload=()=>location.reload()}){
  const el=(tag,props={},...kids)=>{const n=Object.assign(document.createElement(tag),props);n.append(...kids);return n;};
  const status=el('p',{className:'legend-caption',role:'status',textContent:saves.notice??`Saved game · save version ${saves.version} · kept in this browser as you play`});
  const download=(text,name)=>{const url=URL.createObjectURL(new Blob([text],{type:'application/json'})),a=el('a',{href:url,download:name});a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  const file=el('input',{type:'file',accept:'.json,application/json',hidden:true});
  file.addEventListener('change',async()=>{const f=file.files[0];file.value='';if(!f)return;const why=saves.replace(await f.text());if(why)status.textContent=why;else reload();});
  let sure=0;const button=(textContent,onclick)=>el('button',{type:'button',className:'action',textContent,onclick});
  const fresh=button('Start over',()=>{
    if(Date.now()>sure){sure=Date.now()+6000;fresh.textContent='Press again to erase this game';setTimeout(()=>{fresh.textContent='Start over';},6000);return;}
    if(saves.clear())reload();else status.textContent='This browser would not let go of the save. Nothing has changed.';});
  return el('div',{className:'saved-game'},status,el('div',{className:'actions'},
    button('Write to a file',()=>download(current(),'tumbler-save.json')),button('Open a file',()=>file.click()),
    ...(saves.kept?[button('Write the unreadable save to a file',()=>download(saves.kept,'tumbler-save-kept.json'))]:[]),fresh,
    ...(logs?[button('Export logs',async()=>download(await logs(),`tumbler-logs-${new Date().toISOString().slice(0,10)}.jsonl`))]:[])),file);
}
