/** The player's settings: what there is to choose, what is chosen, and who is told. Kept in this browser under their own
 * key, apart from the saved game, so starting over keeps them. Only choices the player made are stored: anything else is
 * its first value, which for contrast is what their system asks for. Reduced motion is off until they turn it on.
 */
const KEY='tumbler.settings',asks=query=>globalThis.matchMedia?.(query).matches??false;
const percent=(id,label,min,max,about)=>({id,label,kind:'range',min,max,step:10,first:()=>100,about});
const toggle=(id,label,first,about)=>({id,label,kind:'switch',first:()=>first,about});
const choice=(id,label,options,first,about)=>({id,label,kind:'choice',options,first,about});

export const GROUPS=[
  {title:'Sound',settings:[
    percent('volume','Volume',0,100),percent('music','Music',0,100),percent('windWater','Wind and water',0,100)]},
  {title:'Camera',settings:[
    percent('lookSpeed','Look speed',50,200),toggle('invertLook','Invert up and down',false),
    choice('motion','Motion',[['full','Full'],['subtle','Subtle']],()=>'full','How much the view shakes, widens and flashes.')]},
  {title:'Controls',settings:[
    toggle('vibration','Controller vibration',true),
    choice('hold','Tuck and crouch',[['hold','Hold'],['once','Press once']],()=>'hold','Press once to go down, and again to get up.')]},
  {title:'Screen',settings:[
    toggle('frameRate','Frame rate',false,'A windsock in the corner, with frames a second. It hangs when the game slows.')]},
];
/** The accessibility view's own. */
export const ACCESS=[
  {title:'Motion',settings:[
    toggle('reducedMotion','Reduced motion',false,'Stills the shaking, widening, flashes and pulsing, whatever Motion is set to.')]},
  {title:'Hearing',settings:[
    toggle('captions','Captions for sounds',false,'A line for a call or a cry you might not hear. Spoken words are always written.'),
    toggle('bothEars','Same sound in both ears',false,'For listening with one ear, or one earphone.')]},
  {title:'Reading',settings:[
    choice('textSize','Text size',[['100','100%'],['125','125%'],['150','150%']],()=>'100'),
    choice('contrast','Contrast',[['standard','Standard'],['high','High']],()=>asks('(prefers-contrast:more)')?'high':'standard')]},
];
/** The motion that holds: 'full', 'subtle' or 'reduced'. Ask again when `motion` or `reducedMotion` changes. */
export const motionOf=settings=>settings.get('reducedMotion')?'reduced':settings.get('motion');
/** Is motion reduced? What moves on its own account asks this; the page's style asks `:root[data-motion]`, which main.js keeps. */
export const still=()=>globalThis.document?.documentElement?.dataset?.motion==='reduced';

export const SETTINGS=new Map([...GROUPS,...ACCESS].flatMap(g=>g.settings).map(s=>[s.id,s]));

/** Is this a value the setting can have? What is stored may be old, or edited by hand. */
const allowed=(s,v)=>s.kind==='range'?Number.isFinite(v)&&v>=s.min&&v<=s.max:s.kind==='switch'?typeof v==='boolean':s.options.some(([value])=>value===v);

export function createSettings({storage=globalThis.localStorage,log=null}={}){
  let chosen={};const told=[];
  try{const kept=JSON.parse(storage.getItem(KEY));for(const [id,s] of SETTINGS)if(kept&&Object.hasOwn(kept,id)&&allowed(s,kept[id]))chosen[id]=kept[id];}
  catch(error){log?.warn({component:'settings',event:'settings_unread',message:error.message});}
  const get=id=>chosen[id]??SETTINGS.get(id).first();
  const keep=()=>{try{storage.setItem(KEY,JSON.stringify(chosen));}catch(error){log?.warn({component:'settings',event:'settings_not_kept',message:error.message});}};
  const tell=id=>{for(const drives of told)drives[id]?.(get(id));};
  return {get,
    set(id,value){
      if(!allowed(SETTINGS.get(id),value)||value===get(id))return;
      chosen[id]=value;keep();tell(id);log?.info({component:'settings',event:'setting_changed',setting:id,value});
    },
    /** Every setting back to its first value. */
    reset(){const was=Object.keys(chosen);chosen={};keep();was.forEach(tell);log?.info({component:'settings',event:'settings_reset'});},
    /** `{id: value => …}`: each is called now, and again whenever its setting changes. */
    drive(drives){told.push(drives);for(const id of Object.keys(drives))drives[id](get(id));}};
}
