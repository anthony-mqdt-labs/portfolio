/** The settings and accessibility views of the player's menu: each setting (settings.js) as a row, and on the first the saved game.
 *
 * Rows are gone through one at a time: up and down between them, left and right along one, where a slider takes the step
 * instead. The controls are the browser's own, so a mouse, the Tab key and a screen reader have them too.
 */
import {el,enterRow,menuKeys,rowsOf,walkRows} from './controls-view.js';
import {GROUPS} from './settings.js';

/** `nav()`: the menu's own bar (player-ui.js). `groups`: the settings shown; `whole`: with full screen, the reset and the saved game. `savedGame()`: the saved-game buttons, or null. `device()`: 'keys' or 'pad', what he is using. */
export function createSettingsView({nav,settings,groups=GROUPS,whole=true,savedGame,device}){
  const element=el('div',{className:'controls-sheet settings-sheet',hidden:true}),head=el('div',{className:'controls-head'}),body=el('div',{className:'settings-body'}),foot=el('p',{className:'controls-foot'});
  element.append(head,body,foot);
  const shows=new Map(),full=globalThis.document.fullscreenEnabled;

  function control({id,kind,label,min,max,step,options}){
    const set=v=>settings.set(id,v),name=`setting-${id}`;
    if(kind==='range'){
      const input=el('input',{type:'range',id:name,min,max,step}),value=el('span',{className:'setting-value',ariaHidden:'true'});
      input.addEventListener('input',()=>set(Number(input.value)));
      shows.set(id,v=>{input.value=v;value.textContent=`${v}%`;input.setAttribute('aria-valuetext',`${v}%`);});
      return [input,value];
    }
    if(kind==='switch')return [flip(name,label,()=>set(!settings.get(id)),show=>shows.set(id,show))];
    const buttons=options.map(([value,text])=>[value,el('button',{type:'button',textContent:text,onclick:()=>set(value)})]);
    shows.set(id,v=>{for(const [value,b] of buttons)b.setAttribute('aria-pressed',String(value===v));});
    return [el('div',{className:'device-switch',role:'group',ariaLabel:label},...buttons.map(([,b])=>b))];
  }
  function flip(id,label,onclick,shown){
    const b=el('button',{type:'button',id,className:'setting-switch',ariaLabel:label,onclick});b.setAttribute('role','switch');
    shown(v=>{b.setAttribute('aria-checked',String(v));b.textContent=v?'On':'Off';});return b;
  }
  const row=(label,about,...controls)=>el('div',{className:'setting'},el('div',{className:'setting-words'},
    controls[0].type==='range'?el('label',{htmlFor:controls[0].id,textContent:label}):el('span',{textContent:label}),about?el('small',{textContent:about}):null),el('div',{className:'setting-control'},...controls));
  const group=(title,...rows)=>el('section',{className:'setting-group'},el('h2',{textContent:title}),el('div',{},...rows));

  for(const {title,settings:list} of groups)body.append(group(title,...list.map(s=>row(s.label,s.about,...control(s)))));
  if(whole){
    if(full){
      // Full screen is the browser's to keep, not a setting: it joins the last group, Screen.
      let show;body.lastElementChild.lastElementChild.append(row('Full screen','',flip('setting-fullscreen','Full screen',()=>(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>{}),f=>{show=f;})));
      const now=()=>show(!!document.fullscreenElement);now();document.addEventListener('fullscreenchange',now);
    }
    body.append(group('All settings',el('div',{className:'setting'},el('div',{className:'setting-words'},el('span',{textContent:'Back to how they were at first, Accessibility too'})),
    el('div',{className:'setting-control'},el('button',{type:'button',className:'action',textContent:'Reset settings',onclick:()=>settings.reset()})))));
  }
  const saved=savedGame?el('div'):null;if(saved)body.append(group('Saved game',saved));
  settings.drive(Object.fromEntries([...shows]));

  const rows=()=>rowsOf(element.querySelectorAll('.menu-bar,.setting,.actions'));
  const refresh=()=>menuKeys(foot,device()==='pad',[['Change',['←','→'],['◀','▶']]]);
  return {element,refresh,
    /** Shown: the bar on top, the first setting focused. */
    render(){head.replaceChildren(nav());saved?.replaceChildren(savedGame());refresh();enterRow(rows()[1]);},
    move(dx,dy){
      const now=document.activeElement;if(!element.contains(now)){enterRow(rows()[1]);return;}
      if(now.type!=='range'||Math.abs(dy)>=Math.abs(dx)){walkRows(rows(),dx,dy);return;}
      now.value=Math.max(+now.min,Math.min(+now.max,+now.value+Math.sign(dx)*now.step));now.dispatchEvent(new Event('input'));
    },
    press(){const now=document.activeElement;if(now.type!=='range'&&element.contains(now))now.click();}};
}
