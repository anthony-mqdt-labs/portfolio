/** What a cat says. `createVoice().line(cat, intent, context)` resolves to {text, tone}, or to
 * null when the cat has nothing to say. Engine-neutral, no model needed.
 *
 * The shipped provider is `authored`: lines from the character bibles (bibles/<id>.json). Others
 * may be put in front of it; one that is slow, throws, answers badly or has spent its budget
 * falls through to the next, and authored is always last.
 *
 * `context` is plain JSON and every part is optional:
 *   name      what the player is called. Without it, lines that say {name} are not offered.
 *   facts     what is true right now: names from `fact` in bible.schema.json.
 *   affinity  the cat's warmth toward the player, -1..1, as mind.js keeps it. 0 if absent.
 *   said      texts this cat has already said, oldest first, so it does not repeat itself.
 * Nothing is remembered here: the caller passes in what the cat remembers.
 */
export const TONES=Object.freeze(['plain','warm','clipped']);

/** The bible line for this moment, or null. A line plays only if every fact it lists is in
 * context.facts and affinity reaches its min_affinity. Of those: not yet said (else said longest
 * ago), then most facts, then highest min_affinity, then file order. Same input, same line. */
export function authoredLine(bible,intent,context={}){
  const facts=context.facts??[],affinity=context.affinity??0,said=context.said??[];
  const name=typeof context.name==='string'&&context.name.trim()&&!/[{}]/.test(context.name)?context.name:null;
  const [best]=bible.lines.filter(l=>l.intent===intent&&(l.facts??[]).every(f=>facts.includes(f))
      &&(l.min_affinity===undefined||affinity>=l.min_affinity)&&(name!==null||!l.text.includes('{name}')))
    .map(l=>{const text=l.text.replaceAll('{name}',()=>name);return {l,text,last:said.lastIndexOf(text)};})
    .sort((a,b)=>a.last-b.last||(b.l.facts?.length??0)-(a.l.facts?.length??0)||(b.l.min_affinity??-1)-(a.l.min_affinity??-1));
  return best?{text:best.text,tone:best.l.tone??'plain',...(best.l.act&&{act:best.l.act})}:null;
}

const usable=a=>typeof a?.text==='string'&&a.text.trim()!==''&&!/[{}]/.test(a.text)&&TONES.includes(a.tone);

/** `providers`: [{name, line(cat, intent, context) → {text, tone} or a promise of it}], tried in
 * order before authored. `timeoutMs` is for each provider; `budget` is the calls they may make
 * between them in this voice's lifetime; `cacheSize` answers are kept, by exact question.
 * `onEvent` gets {event: 'voice_fallback', provider, cat, intent, reason} with reason `timeout`,
 * `error` (and `error`), `invalid` or `budget`. */
export function createVoice({bibles,providers=[],timeoutMs=1500,budget=100,cacheSize=64,onEvent=null}){
  for(const b of bibles)if(b.version!==1)throw new Error(`Unsupported bible version: ${b.version} (${b.id})`);
  const byId=new Map(bibles.map(b=>[b.id,b])),cache=new Map();let left=budget;
  async function ask(provider,cat,intent,context){
    let timer;
    const late=new Promise(resolve=>{timer=setTimeout(resolve,timeoutMs,{reason:'timeout'});});
    const answer=(async()=>{const a=await provider.line(cat,intent,context);return usable(a)?{line:{text:a.text,tone:a.tone}}:{reason:'invalid'};})()
      .catch(e=>({reason:'error',error:String(e?.message??e).slice(0,200)}));
    try{return await Promise.race([answer,late]);}finally{clearTimeout(timer);}
  }
  return {async line(cat,intent,context={}){
    // Picked before anyone is waited for, so a late fallback still fits the moment it was asked in.
    const bible=byId.get(cat),authored=bible?authoredLine(bible,intent,context):null;
    if(!providers.length)return authored;
    const question=JSON.stringify([cat,intent,context]);
    if(cache.has(question))return {...cache.get(question)};
    for(const provider of providers){
      const {line,...why}=left>0?(left--,await ask(provider,cat,intent,context)):{reason:'budget'};
      if(line){
        cache.set(question,line);if(cache.size>cacheSize)cache.delete(cache.keys().next().value);
        return {...line};
      }
      onEvent?.({event:'voice_fallback',provider:provider.name,cat,intent,...why});
    }
    return authored;
  }};
}
