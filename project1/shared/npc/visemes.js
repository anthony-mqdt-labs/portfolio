/** A spoken line as a performance: which mouth shape when, which words are leaned on, and how each sentence is felt.
 * Worked out from the words alone, so the same line is always the same performance; a recorded voice can replace the
 * times later and nothing downstream changes. Engine-neutral: a client decides what a shape or a mood looks like.
 *
 *   perform(text, {tone, act}) → {seconds, keys, words, phrases}
 *     keys     [{t, open, wide, round, tongue}] the mouth, 0..1 each, in time order; mouthAt(line, t) reads between them
 *     words    [{t, end, text, stress}] stress 0, or .5..1 for a word that is leaned on
 *     phrases  [{t, end, text, mood, asks}] one per sentence
 *
 * English spelling is read by rule (longest match first), which is right often enough for lips: M, B and P always shut
 * them, EE and I spread them, OO and W round them. */
export const MOODS=Object.freeze(['plain','warm','happy','wonder','worry','wry','shy','hush','brisk','ask','proud','sad']);

/** Seconds: a full line runs near 14 characters a second, inside the time the courier holds it up (courier.js READ_CPS). */
const PAUSE={',':.16,';':.2,':':.2,'.':.34,'!':.34,'?':.36,'…':.42},WORD_GAP=.025,LEAD=.12;
//        open wide round tongue seconds
const V={
  AA:[.95,.1,0,0,.115],AH:[.62,.1,0,0,.085],AE:[.75,.45,0,0,.1],EH:[.5,.45,0,0,.085],IH:[.34,.55,0,0,.07],EE:[.26,1,0,0,.105],
  OH:[.62,0,.7,0,.115],AW:[.8,0,.45,0,.115],OO:[.3,0,1,0,.11],ER:[.34,0,.4,.2,.095],UH:[.42,.05,.1,0,.06],
  M:[0,0,0,0,.075],F:[.07,.25,0,0,.065],TH:[.2,.15,0,1,.06],L:[.26,.2,0,.9,.055],T:[.15,.3,0,.6,.045],S:[.09,.5,0,0,.06],
  SH:[.16,0,.55,0,.075],K:[.24,.15,0,0,.045],R:[.22,0,.45,.2,.05],W:[.12,0,1,0,.065],H:[.3,.1,0,0,.035],
};
const RULES=[
  ['ough',['OH']],['augh',['AW']],['eigh',['EH','EE']],['tion',['SH','UH','T']],['igh',['AA','EE']],['tch',['SH']],['dge',['SH']],['oar',['AW','R']],['our',['AW','R']],['air',['EH','R']],['ear',['EE','R']],['eer',['EE','R']],['are',['EH','R']],['ore',['AW','R']],
  ['sh',['SH']],['ch',['SH']],['th',['TH']],['ph',['F']],['wh',['W']],['wr',['R']],['kn',['T']],['mb',['M']],['ck',['K']],['ng',['K']],['qu',['K','W']],['gh',[]],
  ['ee',['EE']],['ea',['EE']],['ie',['EE']],['ey',['EE']],['ei',['EE']],['oo',['OO']],['ou',['AA','W']],['ow',['OH','W']],['ew',['OO']],['ue',['OO']],['ui',['OO']],['oa',['OH']],['oi',['AW','EE']],['oy',['AW','EE']],['ai',['EH','EE']],['ay',['EH','EE']],['au',['AW']],['aw',['AW']],
  ['ar',['AA','R']],['er',['ER']],['ir',['ER']],['ur',['ER']],['or',['AW','R']],
  ['mm',['M']],['bb',['M']],['pp',['M']],['ll',['L']],['tt',['T']],['dd',['T']],['ss',['S']],['ff',['F']],['nn',['T']],['rr',['R']],['gg',['K']],['zz',['S']],
  ['a',['AE']],['e',['EH']],['i',['IH']],['o',['AW']],['u',['AH']],['y',['EE']],['m',['M']],['b',['M']],['p',['M']],['f',['F']],['v',['F']],['l',['L']],['t',['T']],['d',['T']],['n',['T']],['s',['S']],['z',['S']],['x',['K','S']],['c',['K']],['k',['K']],['g',['K']],['q',['K']],['j',['SH']],['r',['R']],['w',['W']],['h',['H']],
];
/** Common words whose spelling lies. */
const WORDS={the:'TH UH',a:'UH',i:'AA EE',"i'm":'AA EE M',"i've":'AA EE F',"i'll":'AA EE L',"i'd":'AA EE T',you:'OO',your:'AW R',"you've":'OO F',"you'll":'OO L',"you're":'AW R',to:'T OO',two:'T OO',too:'T OO',do:'T OO',who:'H OO',of:'AH F',one:'W AH T',once:'W AH T S',come:'K AH M',some:'S AH M',
  have:'H AE F',give:'K IH F',are:'AA R',they:'TH EH EE',"they'll":'TH EH EE L',"they're":'TH EH R',was:'W AH S',what:'W AH T',said:'S EH T',love:'L AH F',lovely:'L AH F L EE',were:'W ER',there:'TH EH R',where:'W EH R',here:'H EE R',my:'M AA EE',by:'M AA EE',me:'M EE',he:'H EE',she:'SH EE',we:'W EE',be:'M EE',
  no:'T OH',go:'K OH',so:'S OH',going:'K OH IH K',old:'OH L T',cold:'K OH L T',hold:'H OH L T',told:'T OH L T',thyme:'T AA EE M',ume:'OO M EH',ronin:'R OH T IH T',hollis:'H AW L IH S',juno:'SH OO T OH',tobu:'T OH M OO',now:'T AA W',down:'T AA W T',how:'H AA W',out:'AA W T',ground:'K R AA W T T',mountain:'M AA W T IH T',
  dear:'T EE R',people:'M EE M L',shouldn:'SH OO T',would:'W OO T',could:'K OO T',should:'SH OO T',good:'K OO T',huh:'H AH',hm:'M M M',mm:'M M M',ah:'AA AA',oh:'OH OH',know:'T OH',nothing:'T AH TH IH K',water:'W AW T ER',through:'TH R OO',river:'R IH F ER',festival:'F EH S T IH F AH L',christmas:'K R IH S M AH S',parcel:'M AA R S L',parcels:'M AA R S L S'};
const VOWEL=/^(AA|AH|AE|EH|IH|EE|OH|AW|OO|ER|UH)$/;

/** The mouth shapes of one word, by name. */
export function shapesOf(word){
  const w=word.toLowerCase().replace(/’/g,"'").replace(/[^a-z']/g,'');
  if(Object.hasOwn(WORDS,w))return WORDS[w].split(' ');
  let s=w.replace(/'/g,''),out=[];
  // A last e is not said, but makes the vowel before it say its name: late, line, bone, tune.
  const magic=/([aiou])([bcdfgklmnprstvz])(e|es|ed)$/.exec(s),long={a:['EH','EE'],i:['AA','EE'],o:['OH'],u:['OO']};
  let tail=[];
  if(magic&&s.length>2){tail=[...long[magic[1]],...shapesOf(magic[2]),...(magic[3]==='es'?['S']:magic[3]==='ed'?['T']:[])];s=s.slice(0,magic.index);}
  else if(s.length>3&&/[^aeiou]e$/.test(s))s=s.slice(0,-1);
  for(let i=0;i<s.length;){
    const [spelt,shapes]=RULES.find(([r])=>s.startsWith(r,i))??[s[i],[]];
    out.push(...shapes);i+=spelt.length;
  }
  return out.concat(tail);
}

const SMALL=new Set("a an and are as at be been but by can did do does for from had has have he her him his i i'd i'll i'm i've if in is it it's its me my no not of on or our she so that that's the their them then there they they'll they're this to too up us was we well were what when where will with would you you'll you're you've your it'll isn't don't won't".split(' '));
/** Words worth leaning on wherever they fall. */
const STRONG=/^(never|always|everyone|everybody|nobody|nothing|thank|sorry|good|great|bells|lovely|bigger|remembered|remember|kept|still|huh|oh|ah|easy|honest|three|all|every|best)$/;

/** How a sentence is felt, from its words, when the script does not say. */
export function moodOf(text,tone='plain'){
  const s=text.toLowerCase(),has=re=>re.test(s);
  if(has(/didn't hear this|don't tell|out loud|make it a whole thing|now, about|shouldn't/))return 'hush';
  if(has(/^\W*\.\.\.|^…|sorry/))return has(/thank|nice|good/)?'warm':'shy';
  if(has(/thank you|\bdear\b.*(good|thyme|here)|here you|there you are|saved you/))return 'warm';
  if(has(/^(huh|oh|well now)|look at that|remembered|kept it/))return 'wonder';
  if(has(/!/))return has(/mind|easy|careful|don't/)?'worry':'happy';
  if(has(/\?/))return 'ask';
  if(has(/tumble|bruise|cough|fell\b|squashed|careful|all right|late\b|lost\b|won't do it/))return 'worry';
  if(has(/honest|mostly|never mind|rounding error|passenger|fare|dent|obstruction|load-bearing|never wrong|doesn't know yet/))return 'wry';
  if(has(/\b(good|lovely|best|festival|lights|skating|worth keeping|nice|warm)\b/))return tone==='clipped'?'brisk':'happy';
  if(has(/used to|when i was|years|always (have|has|did)|still true/))return 'proud';
  return {warm:'warm',clipped:'brisk'}[tone]??'plain';
}

/** `act`: a mood for each sentence, as the script gives it (bible.schema.json); the last one goes on. */
export function perform(text,{tone='plain',act=null}={}){
  const said=text.replace(/\.{2,}/g,'…'),keys=[{t:0,open:0,wide:0,round:0,tongue:0}],words=[],phrases=[];
  const key=(t,[open,wide,round,tongue])=>keys.push({t,open,wide,round,tongue});
  let t=LEAD,phrase=null;
  const close=()=>{if(phrase){phrase.end=t;phrases.push(phrase);phrase=null;}};
  for(const [,word,mark] of said.matchAll(/([A-Za-z][A-Za-z'’-]*)|([.,;:!?…])/g)){
    if(mark){
      key(t+.05,[0,0,0,0]);
      if(phrase)phrase.text+=mark;else phrase={t,end:t,text:mark,words:0};
      const last=words.at(-1);t+=PAUSE[mark];key(t-.03,[0,0,0,0]);
      // A sentence that only trails off (or a leading …) belongs to what follows it.
      if('.!?'.includes(mark)||mark==='…'&&phrase.words){if(last)last.closes=true;close();}
      continue;
    }
    phrase??={t,end:t,text:'',words:0};phrase.text+=(phrase.text&&!phrase.text.endsWith('…')?' ':'')+word;phrase.words++;
    const start=t,bare=word.toLowerCase().replace(/’/g,"'"),stress=STRONG.test(bare)?1:SMALL.has(bare)?0:Math.min(1,.45+bare.length*.05);
    for(const part of word.split('-'))for(const shape of shapesOf(part)){
      const [open,wide,round,tongue,s]=V[shape],lean=VOWEL.test(shape)?1+.22*stress:1,d=s*lean;
      key(t+d*.5,[Math.min(1,open*(VOWEL.test(shape)?.82+.3*stress:1)),wide,round,tongue]);t+=d;
    }
    words.push({t:start,end:t,text:word,stress,closes:false});t+=WORD_GAP;
  }
  close();
  const seconds=t;key(t+.08,[0,0,0,0]);
  phrases.forEach((p,i)=>{p.asks=p.text.includes('?');p.mood=act?.length?act[Math.min(i,act.length-1)]:moodOf(p.text,tone);delete p.words;});
  // The word a sentence turns on is its last strong one, as English has it; the others are leaned on less.
  for(const p of phrases){
    const own=words.filter(w=>w.t>=p.t-1e-6&&w.t<p.end),main=own.filter(w=>w.stress>0).at(-1);
    for(const w of own)if(w!==main&&w.stress<1)w.stress*=.7;
    if(main)main.stress=1;
  }
  for(const w of words)delete w.closes;
  return {seconds,keys,words,phrases};
}

const SHUT=Object.freeze({open:0,wide:0,round:0,tongue:0});
/** The mouth `t` seconds into a line: eased from shape to shape. Shut before it and after it. */
export function mouthAt(line,t,out={}){
  const k=line.keys;if(!(t>0)||t>=k.at(-1).t)return Object.assign(out,SHUT);
  let lo=0,hi=k.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(k[m].t<=t)lo=m;else hi=m;}
  const a=k[lo],b=k[hi],u=(t-a.t)/Math.max(1e-6,b.t-a.t),e=u*u*(3-2*u);
  for(const c of ['open','wide','round','tongue'])out[c]=a[c]+(b[c]-a[c])*e;
  return out;
}
/** The sentence being said (or just said) at `t`, or null before the first. */
export const phraseAt=(line,t)=>line.phrases.findLast(p=>p.t<=t)??null;
