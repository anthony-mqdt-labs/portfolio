/** The controls view of the player's menu, and the note at the start of play on how to open that menu.
 *
 * One group of controls shows at a time, for the keyboard or for a controller, and it opens on the group for what he is
 * doing. Every row is a control the game reads for a player (navigation.js, flight-input.js, gondola.js, main.js); a
 * change there changes the row here. Development controls never appear.
 */
// Each row: what it does, its keys, its controller buttons, and other words for the controller where the stick does more.
export const GROUPS=[
  {id:'move',title:'Move',rows:[
    ['Run',['WASD'],['L stick'],'Walk; push the stick fully to run'],['Look around',['Drag','Arrows'],['R stick']],['Jump',['Space'],['A']],
    ['See through his eyes, and back',['V'],['L3']],['Speed wing out, or away',['P'],['D-pad right']],['Pause: map, controls, settings',['Esc','M'],['Menu']]]},
  {id:'acrobatics',title:'Acrobatics',rows:[
    ['Tuck: hold',['Shift'],['LB']],['Roll: press while moving',['Shift'],['LB']],['Roll out of a landing: jump forward and keep it held',['Shift'],['LB']],
    ['Slide, at a run',['Left Ctrl'],['R3']],['Dodge: when still, or out of a tuck or roll',['Left Ctrl'],['R3']],['Bound out of a slide',['Space'],['A']],
    ['Run along a wall: jump along it at speed',['Space'],['A']],['Kick off a wall in the air',['Space'],['A']]]},
  {id:'climbing',title:'Climbing',rows:[
    ['Climb a tree or a rock face: move into it',['WASD'],['L stick']],['Jump off, or leap across a rock face',['Space'],['A']],
    ['Let go of a rock face or a rope',['Shift'],['LB']],['Step onto a branch, and back to the trunk',['E'],['X']],
    ['Stairs: push out and jump to vault the handrail',['Space'],['A']],['Stairs: hold to slide down the handrail',['Shift'],['LB']],
    ['Take off from a giant redwood’s crown',['1','2','3'],['D-pad','X']]]},
  {id:'sword',title:'Sword',rows:[
    ['Draw or put away',['F'],['Y']],['Slash',['Q','Click'],['B']],['Heavy cut: hold, then let go',['R'],['RT']]]},
  {id:'water',title:'Water',rows:[
    ['Swim',['WASD'],['L stick']],['Dive: press once; again to float up',['Shift'],['LB']],['Under water, steer by looking',['Drag','Arrows'],['R stick']],['Under water, rise',['Space'],['A']]]},
  {id:'neighbours',title:'Neighbours and toys',rows:[
    ['Talk, give, take or pick up',['E'],['X']],['Go on in a conversation',['E'],['X']],['Leave a conversation',['Esc'],['B']],['Leave the festival, at a gate',['E'],['X']],
    ['Use a toy; again for the next one',['U'],['D-pad up']],['Leave a game of tag',['N'],['D-pad down']],['Build or service equipment nearby',['I'],['RB']]]},
  {id:'rides',title:'Rides',rows:[
    ['Unicycle; skates on ice; short skis on snow',['B'],['D-pad left']],['Steer',['A','D'],['L stick']],['Go, brake',['W','S'],['RT','LT']],
    ['Hop, on the unicycle or skis',['Space'],['A']],['Crouch for speed',['Left Shift'],['B']],
    ['Get in the wagon, facing down a slope',['E'],['X']],['Gondola: board from a station deck',['G'],['RB']],['Gondola: skip to the far station',['T'],['RB']]]},
  {id:'flying',title:'Flying',rows:[
    ['Steer',['A','D'],['L stick']],['Dive or speed up; brake or flare',['W','S'],['L stick']],['Left and right brake handles',['J','K'],['LT','RT']],
    ['Paramotor: more power, less',['R','F'],['RB','LB']],['Take off from the ground',['Space'],['A']],['Let go: dive, high over deep water; unhook, after landing',['E'],['X']],
    ['See the wind',['G'],['D-pad up']],['Pilot’s view, and back',['V'],['Y']]]},
];

const FLYING=new Set(['paraglider','parakite','paramotor']),RIDING=new Set(['gondola','unicycle','skiblades','ski','wagon']);
const CLIMBING=new Set(['climb','branch','tree-jump','wall','swing','stair']),FALLING=new Set(['trip','tumble','slide','recover','roll','tuck']);
/** The group for what he is doing. `mode` and `state` are navigation's; `neighbour`: someone or something of theirs is at hand;
 * `armed`: the katana is out. */
export function groupFor(mode,state,{neighbour=false,armed=false}={}){
  if(FLYING.has(mode)||state?.launchReady)return 'flying';
  if(RIDING.has(mode)||state?.skates)return 'rides';
  if(state?.mode==='swim')return 'water';
  if(CLIMBING.has(state?.mode))return 'climbing';
  if(neighbour)return 'neighbours';
  if(armed)return 'sword';
  if(state?.sliding||state?.dodging||FALLING.has(state?.balance?.phase))return 'acrobatics';
  return 'move';
}

/** The nearest of `points` ([x, y]) from `from` in the direction [dx, dy], weighting distance by how far off the line it
 * lies: its index, or -1. */
export function nearestTowards(points,[x,y],[dx,dy]){
  const length=Math.hypot(dx,dy);let best=-1,score=Infinity;
  points.forEach(([px,py],i)=>{
    const vx=px-x,vy=py-y,distance=Math.hypot(vx,vy),cos=(vx*dx+vy*dy)/(distance*length);
    if(!(cos>=.35))return;  // behind, too far to the side, or the point itself
    const s=distance*(2-cos);if(s<score){score=s;best=i;}});
  return best;
}

const HINT_DELAY_S=.8,HINT_S=7;
/** When the note on opening the menu shows: once, a moment after play is his, for HINT_S seconds he can see it.
 * `step(dt, {playing, busy, menu})`: play has begun and the opening is over; a conversation or a scene has the screen (it
 * waits); the menu is open (he knows, so it is done). Returns whether to show it. */
export function createMenuHint(){
  let t=0,done=false;
  return {step(dt,{playing,busy,menu}){
    if(menu)done=true;
    if(done||!playing||busy)return false;
    t+=dt;if(t>=HINT_DELAY_S+HINT_S)done=true;
    return !done&&t>=HINT_DELAY_S;
  }};
}

export const el=(tag,props={},...children)=>{const n=Object.assign(document.createElement(tag),props);n.append(...children.filter(c=>c!=null));return n;};
export const glyph=(label,kind)=>el('span',{className:`glyph glyph-${kind} glyph-${label.length>2?'word':'key'}`,textContent:label});
const glyphs=(labels,kind)=>el('span',{className:'control-keys'},...labels.map(l=>glyph(l,kind)));

/** Every button and field in `parts` that can take the focus now, a row for each part. */
export const rowsOf=parts=>[...parts].map(r=>[...r.querySelectorAll('button,input')].filter(b=>b.type!=='file'&&!b.disabled&&b.offsetParent)).filter(r=>r.length);
/** Come to a row: to the one chosen in it, or its first. */
export const enterRow=row=>(row.find(b=>b.getAttribute('aria-pressed')==='true'||b.getAttribute('aria-current'))??row[0]).focus();
/** From the focused one, up and down between rows, left and right along one. False if there was nowhere to go. */
export function walkRows(rows,dx,dy){
  const now=document.activeElement,at=rows.findIndex(r=>r.includes(now)),row=rows[at];
  if(Math.abs(dy)>=Math.abs(dx)){const to=rows[at+Math.sign(dy)];if(to)enterRow(to);return !!to;}
  const to=row?.[row.indexOf(now)+Math.sign(dx)];to?.focus();return !!to;
}

/** The line under a view that says how to use it, `more` being the view's own. */
export function menuKeys(foot,pad,more=[]){
  foot.replaceChildren(...[['Choose',['Arrows'],['D-pad']],...more,['Press',['Enter'],['A']],['Other pages',['[',']'],['LB','RB']],['Back to the valley',['Esc'],['B']]]
    .map(([words,keys,buttons])=>el('span',{},glyphs(pad?buttons:keys,pad?'pad':'key'),words)));
}

/** `nav()`: the menu's own bar (player-ui.js). `device()`: 'keys' or 'pad', what
 * he is using now. */
export function createControlsView({nav,device}){
  const element=el('div',{className:'controls-sheet',hidden:true});
  const head=el('div',{className:'controls-head'}),switcher=el('div',{className:'device-switch',role:'group',ariaLabel:'Show controls for'});
  const tabs=el('div',{className:'controls-tabs',role:'tablist',ariaLabel:'What you are doing',ariaOrientation:'vertical'});
  const title=el('h2',{className:'controls-title'}),content=el('div');
  const panel=el('div',{className:'controls-panel',role:'tabpanel',id:'controls-panel'},el('div',{className:'controls-title-row'},title,switcher),content),foot=el('p',{className:'controls-foot'});
  let group='move',choice=null;  // choice: the device picked here, until the menu is next opened
  const tab=new Map(GROUPS.map(({id,title})=>{
    const b=el('button',{type:'button',className:'controls-tab',id:`controls-tab-${id}`,textContent:title,onclick:()=>select(id)});
    b.setAttribute('role','tab');b.setAttribute('aria-controls','controls-panel');return [id,b];}));
  tabs.append(...tab.values());
  const choose=new Map([['keys','Keyboard'],['pad','Controller']].map(([id,textContent])=>[id,el('button',{type:'button',textContent,onclick:()=>{choice=id;refresh();}})]));
  switcher.append(...choose.values());
  element.append(head,el('div',{className:'controls-body'},tabs,el('section',{className:'controls-page'},panel,foot)));

  /** The part that depends on what he is using. */
  function refresh(){
    const pad=(choice??device())==='pad',kind=pad?'pad':'key',shown=GROUPS.find(g=>g.id===group);
    choose.get('keys').setAttribute('aria-pressed',String(!pad));choose.get('pad').setAttribute('aria-pressed',String(pad));
    content.replaceChildren(el('ul',{className:'controls-rows'},...shown.rows.map(([action,keys,buttons,padAction])=>
      el('li',{},el('span',{textContent:pad?padAction??action:action}),glyphs(pad?buttons:keys,kind)))));
    menuKeys(foot,pad);
  }
  function select(id){
    group=id;title.textContent=GROUPS.find(g=>g.id===id).title;
    for(const [k,b] of tab){b.setAttribute('aria-selected',String(k===id));b.tabIndex=k===id?0:-1;}
    panel.setAttribute('aria-labelledby',`controls-tab-${id}`);
    refresh();
  }
  /** Move the focus to the nearest button that way. Coming in from outside, the list of groups is one stop: the open group. */
  function move(dx,dy){
    const now=element.contains(document.activeElement)?document.activeElement:tab.get(group),inTabs=tabs.contains(now),inBar=head.contains(now);
    const buttons=[...element.querySelectorAll('button:not(:disabled)')].filter(b=>b!==now&&b.offsetParent&&(!tabs.contains(b)||inTabs||b===tab.get(group))
      &&(!head.contains(b)||inBar||Math.abs(dy)>Math.abs(dx)));  // the bar is above: sideways never climbs to it
    const centre=b=>{const r=b.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];};
    const to=buttons[nearestTowards(buttons.map(centre),centre(now),[dx,dy])];if(!to)return;
    to.focus();if(tabs.contains(to))to.click();
  }
  return {element,move,select,
    /** The menu has been opened: start on this group, for what he is using. */
    begin(id){choice=null;select(id);},
    /** Shown: the bar on top, the open group focused. */
    render(){head.replaceChildren(nav());refresh();tab.get(group).focus({preventScroll:true});},
    press(){const b=document.activeElement;if(b!==document.body&&element.contains(b))b.click();},
    /** What he is using may have changed. */
    refresh};
}
