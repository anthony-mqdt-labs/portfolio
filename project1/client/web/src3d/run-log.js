/** The runtime log, kept in the browser: the web client has no server to write to (the user, 2026-12-16), so structured
 * events go to IndexedDB on this machine, a week of them, and the save panel exports them as JSONL.
 *
 * Every event carries the repo's required fields (ts, level, component, event, session_id, pid; pid is 0 in a page)
 * plus whatever the caller adds. Callers pass an object, or the JSON string they already build for the console. The
 * page's start and its end (pagehide, with wall time and heap) are logged; an uncaught error or rejection is logged
 * with the CONTEXT lines before it. Secret-looking fields are logged as present ('set'), never by value. Every event
 * still goes to the console as well.
 */
const CONTEXT=20,SECRET=/key|token|secret|password|auth/i;

/** In-memory store, for tests and when IndexedDB is unavailable. */
export function memoryStore(){
  const rows=[];
  return {async add(e){rows.push(e);},async all(){return [...rows].sort((a,b)=>a.ts<b.ts?-1:a.ts>b.ts?1:0);},
    async deleteBefore(ts){for(let i=rows.length-1;i>=0;i--)if(rows[i].ts<ts)rows.splice(i,1);}};
}

/** IndexedDB store: one object store of events, indexed by ts. */
export function indexedStore(name='tumbler-logs',idb=globalThis.indexedDB){
  if(!idb)return memoryStore();
  const open=new Promise((resolve,reject)=>{const r=idb.open(name,1);
    r.onupgradeneeded=()=>{const s=r.result.createObjectStore('events',{autoIncrement:true});s.createIndex('ts','ts');};
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  const tx=async(mode,fn)=>{const db=await open;return new Promise((resolve,reject)=>{const t=db.transaction('events',mode),out=fn(t.objectStore('events'));
    t.oncomplete=()=>resolve(out?.result??out);t.onerror=()=>reject(t.error);});};
  return {add:e=>tx('readwrite',s=>{s.add(e);}),all:()=>tx('readonly',s=>s.index('ts').getAll()),
    deleteBefore:ts=>tx('readwrite',s=>{const c=s.index('ts').openCursor(IDBKeyRange.upperBound(ts,true));c.onsuccess=()=>{const k=c.result;if(k){k.delete();k.continue();}};})};
}

export function createRunLog({store=indexedStore(),console:out=globalThis.console,now=()=>Date.now(),keepDays=7,component='client'}={}){
  const session=`web-${now().toString(36)}-${Math.floor(Math.random()*1e6).toString(36)}`,recent=[],pending=[];
  const scrub=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,SECRET.test(k)&&v!==undefined&&v!==null?'set':v]));
  function write(level,input){
    let o=input;if(typeof input==='string'){try{o=JSON.parse(input);}catch{o={message:input};}}
    const e=scrub({...o,ts:new Date(now()).toISOString(),level:o.level??level,component:o.component??component,event:o.event??'message',session_id:session,pid:0});
    if(level==='error'||level==='critical')e.context_window=recent.slice(-CONTEXT);
    recent.push({ts:e.ts,level:e.level,component:e.component,event:e.event});if(recent.length>CONTEXT)recent.shift();
    out?.[level==='critical'?'error':level]?.(JSON.stringify(e));
    pending.push(store.add(e).catch(()=>{}));
  }
  const log={debug:x=>write('debug',x),info:x=>write('info',x),warn:x=>write('warn',x),error:x=>write('error',x),critical:x=>write('critical',x),
    session_id:session,
    /** Every write so far is stored. */
    async flush(){await Promise.all(pending.splice(0));},
    /** All kept events as JSONL, oldest first. */
    async exportText(){await this.flush();return (await store.all()).map(e=>JSON.stringify(e)).join('\n')+'\n';}};
  pending.push(store.deleteBefore(new Date(now()-keepDays*864e5).toISOString()).catch(()=>{}));
  const g=globalThis;
  write('info',{component,event:'process_start',url:g.location?`${g.location.origin}${g.location.pathname}`:null,user_agent:g.navigator?.userAgent??null});
  return log;
}

/** Hook a log to the page: uncaught errors, rejections, and the page's end. */
export function watchPage(log,{start=performance.now()}={}){
  addEventListener('error',e=>log.error({component:'page',event:'uncaught_error',error_type:e.error?.name??'Error',message:String(e.message).slice(0,300),file:e.filename,line:e.lineno}));
  addEventListener('unhandledrejection',e=>log.error({component:'page',event:'unhandled_rejection',error_type:e.reason?.name??'Error',message:String(e.reason?.message??e.reason).slice(0,300)}));
  addEventListener('pagehide',()=>log.info({component:'page',event:'process_exit',wall_s:Math.round((performance.now()-start)/1000),heap_mb:performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576):null}));
}
