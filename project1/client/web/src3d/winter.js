/** The winter world (S2 Lane D1): one flag that turns the world snowy, and everything the client
 * draws differently because of it. The flag is the story's; this file only shows it.
 *
 *  - ground: style.winter folds a blanket into the terrain's core-snow mask (style.js), so every
 *    mask that already steps aside for snow (sward, forest litter, turf) does so for this too;
 *  - roofs, rocks, masts, decks: a snow cap by upward normal on scenery toon materials only
 *    (markSnowCaps), never on cats, wings or anything that moves;
 *  - grass and corn lilies lie under the snow, so they are not drawn;
 *  - the falls and the stream above them stand frozen (frozen-falls.js), and open ground is snow
 *    underfoot, trails trodden (main.js balanceSurface);
 *  - sky and light: each time of day keeps its sun direction and takes a colder palette, with the
 *    snow's own pale bounce in place of the meadow's green.
 *
 * Until the story state lands (S2 A5/A8), the flag lives in its own browser key; `?winter=1|0`
 * overrides it for a page load without saving. A8 replaces `loadWinter`/`saveWinter`, nothing else.
 */
const KEY='tumbler.winter';

/** Per time of day, the winter palette over the summer preset (main.js lightPresets). Calibration knobs:
 * snow is bright, so exposure drops a little; the ambient sits under summer's
 * because the snow bounce already lifts the shadows, and a high ambient flattens the drifts. */
export const WINTER_LIGHT={
  golden:{color:'#ffd6b0',fill:'#b4c8e2',fog:'#dde2e8',ambient:1.45,exposure:1.0,warmth:.7},
  day:{color:'#fff4e6',fill:'#c0d6ee',fog:'#d6e0e8',ambient:1.4,exposure:.95,warmth:.1},
  // The sun just over the western rim (~5 degrees): the sky darkens by its height (atmosphere-sky.js), the snow goes
  // blue in the shade and the last light is a rose edge. Summer's dusk sun stands at 14 degrees in the east.
  dusk:{direction:[-.74,.09,-.67],color:'#ffc4ae',fill:'#8d9dc2',fog:'#8e93b4',intensity:.75,ambient:1.05,exposure:1.05,warmth:.8},
  // The journey's other hours: less warm than summer's, and darker, because snow gives back most of what falls on it.
  amber:{color:'#ffc896',fill:'#a8badb',fog:'#e2cdbd',ambient:1.2,exposure:1.02,warmth:.85},
  bluehour:{fill:'#647fc0',fog:'#66759c',ambient:.85,exposure:1.35},
  twilight:{fill:'#3c4e8a',fog:'#313c60',ambient:.62,exposure:1.65},
  fog:{fill:'#a9bfdc',ambient:1.05,exposure:.95,warmth:.55},
};
/** The hemisphere's ground colour: meadow green in summer, snow's bounce in winter. */
export const GROUND_BOUNCE={summer:'#7a8452',winter:'#c6ced6'};

/** A light preset as winter shows it; summer returns it unchanged. Unknown names keep the preset. */
export function winterLight(preset,name,on){return on?{...preset,...WINTER_LIGHT[name]}:preset;}

/** `?winter=1|0` wins for this page load; otherwise the saved flag; otherwise summer. */
export function loadWinter(search='',storage=globalThis.localStorage){
  const asked=new URLSearchParams(search).get('winter');
  if(asked==='1'||asked==='0')return {on:asked==='1',source:'url'};
  try{return {on:storage?.getItem(KEY)==='1',source:'saved'};}catch{return {on:false,source:'default'};}
}
export function saveWinter(on,storage=globalThis.localStorage){try{storage?.setItem(KEY,on?'1':'0');}catch{}}

/** Give every material under `roots` a snow cap (style.js reads userData.snowCap, a uniform 0-1). */
export function markSnowCaps(roots){
  let count=0;
  for(const root of roots)root?.traverse?.(o=>{
    for(const m of [o.material].flat())if(m&&!m.transparent&&m.userData){(m.userData.snowCap??={value:0}).value=1;count++;}
  });
  return count;
}

/** The live switch. `hidden`: objects that lie under snow or ice; `onChange(on, source)`: everything else that
 * follows the flag (the ice, the light), told the source so it can leave the first light preset to the page. */
export function createWinter({style,hidden=[],onChange,initial=false,log=console}){
  const state={on:false};
  function set(on,{save=true,source='play'}={}){
    on=!!on;const changed=on!==state.on;state.on=on;
    style.winter.value=on?1:0;
    for(const o of hidden)if(o)o.visible=!on;
    if(save)saveWinter(on);
    onChange?.(on,source);
    // The browser client keeps no JSONL file (client/web/README.md); one structured line per change.
    if(changed)log.info?.(JSON.stringify({ts:new Date().toISOString(),level:'info',component:'winter',event:'winter_set',session_id:'web',pid:0,on,source}));
    return on;
  }
  set(initial,{save:false,source:'load'});
  return {get on(){return state.on;},set,toggle:()=>set(!state.on)};
}
