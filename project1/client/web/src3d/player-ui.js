/** The player's interface: a trail map of the valley for fast travel and taking to the air, and a
 * key card for whatever he is doing. Every control it names works for a player in that state, on
 * the keyboard and on a controller; development controls never appear here.
 *
 * The map is drawn from the world itself, once, on first opening: the ground's relief and 100 m
 * contours, the forest from the published trees, rock where it is too steep to hold them, the snow
 * the core lays, the river and the lake, the named places. The guided courses
 * lie 8 to 14 km out, off the sheet, so each stands at its edge on the side it lies, with the distance.
 */
import * as T from '../vendor/three.module.min.js';
import { HOUR_LABELS as TIME_LABELS } from './journey-hours.js';

const CARDS_KEY='tumbler.controls-seen.v1';
const TRAVEL_PLACES=['tumble-hill','tree-village','lake-shore'];
// A paraglider seen from the front: the canopy's arc, its lines, the pilot hanging below.
const PARAGLIDER='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 10C5 4 19 4 21.5 10C16 7.6 8 7.6 2.5 10Z" fill="currentColor"/><path d="M4.2 9.6 12 17.2M19.8 9.6 12 17.2M12 8.2v9" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><circle cx="12" cy="19" r="1.7" fill="currentColor"/></svg>';

// Each control: what it does, its keyboard keys, its controller buttons. Keys and buttons render
// as map-legend symbols; an empty list means that input has no binding for it.
const CONTROLS={
  walk:{title:'On foot',rows:[
    ['Walk, runs by default',['WASD'],['L stick, push fully to run']],['Look',['Drag','Arrows'],['R stick']],
    ['Jump',['Space'],['A']],['Tuck and roll, held',['Shift'],['LB']],['Dive in water, press to toggle; under, swim where you look and Space rises',['Shift'],['LB']],['Dodge at low speed, slide at a run',['Ctrl'],['R3']],
    ['Dodge at a run',['Shift + Ctrl'],['LB + R3']],['Bound out of a slide',['Space'],['A']],
    ['Draw the katana',['F'],['Y']],['Slash',['Q','Click'],['B']],['Charge, held',['R'],['RT']],
    ['Wall run: jump along a wall at speed',['Space'],['A']],['Wall jump, on a wall',['Space'],['A']],
    ['Climb by moving into a trunk',['WASD'],['L stick']],['Launch from a giant redwood crown',['1','2','3'],['D-pad','X']],['Talk, take, give or pick up, beside a neighbour or a parcel',['E'],['X']],['Leave a game of tag',['N'],['D-pad down']],['Use a toy a neighbour gave you, one after another',['U'],['D-pad left']],['Ride the wagon down a slope, facing downhill',['E'],['X']],['First person',['V'],['L3']],['Build or service equipment nearby',['I'],['RB']],['Board the gondola, on a station deck',['G'],['RB']],['Map',['Esc','M'],['Menu']]]},
  stair:{title:'On a tree village stair',rows:[
    ['Climb or go down the stair',['WASD'],['L stick']],['Step off at a gallery, at a gap in the rail',['WASD'],['L stick']],
    ['Hop along the stair',['Space'],['A']],['Vault the handrail, or jump off where it is open: push out and jump',['Space'],['A']],['Slide down the handrail, held',['Shift'],['LB']],
    ['First person',['V'],['L3']],['Look',['Drag','Arrows'],['R stick']],['Map',['Esc','M'],['Menu']]]},
  harness:{title:'Paramotor, on the ground',rows:[
    ['Start the take-off run',['Space'],['A']],['Steer',['A','D'],['L stick']],['Motor up, down',['R','F'],['RB','LB']],
    ['Unhook and walk',['E'],['X']],['View',['V'],['Y']],['Look',['Drag','Arrows'],['R stick']],['Map',['Esc','M'],['Menu']]]},
  paraglider:{title:'Paraglider',rows:[
    ['Steer',['A','D'],['L stick']],['Speed bar, brakes',['W','S'],['L stick']],['Brake handles, left and right',['J','K'],['LT','RT']],
    ['Wingovers',['Shift','A','D'],['B','L stick']],['View',['V'],['Y']],
    ['Look',['Drag','Arrows'],['R stick']],['Let go: dive, high over deep water; unhook, after landing',['E'],['X']],['Map',['Esc','M'],['Menu']]]},
  paramotor:{title:'Paramotor',rows:[
    ['Steer',['A','D'],['L stick']],['Speed bar, brakes',['W','S'],['L stick']],['Brake handles, left and right',['J','K'],['LT','RT']],
    ['Motor up, down',['R','F'],['RB','LB']],['Wingovers',['Shift','A','D'],['B','L stick']],['View',['V'],['Y']],
    ['Look',['Drag','Arrows'],['R stick']],['Let go: dive, high over deep water; unhook, after landing',['E'],['X']],['Map',['Esc','M'],['Menu']]]},
  parakite:{title:'Speedflying',rows:[
    ['Steer',['A','D'],['L stick']],['Dive, flare',['W','S'],['L stick']],['Handles, left and right',['J','K'],['LT','RT']],
    ['Wingovers',['Shift','A','D'],['B','L stick']],['View',['V'],['Y']],['Look',['Drag','Arrows'],['R stick']],
    ['Let go: dive, high over deep water; unhook, after landing',['E'],['X']],['Map',['Esc','M'],['Menu']]]},
  gondola:{title:'Gondola',rows:[['Fast travel to the far station',['T'],['RB']],['View',['V'],['Y']],['Look',['Drag','Arrows'],['R stick']],['Map',['Esc','M'],['Menu']]]},
};
const MENU_CONTROLS={
  map:[['Choose a place',['Arrows','WASD','Click'],['D-pad','L stick']],['Travel or fly from the chosen circle',['Enter'],['A']],
    ['Fly the speed wing from Tumble Hill',['H'],['X']],['All controls',['Tab'],['RB']],['Back to the valley',['Esc'],['B','Menu']]],
  controls:[['Back to the map',['Tab'],['LB']],['Back to the valley',['Esc'],['B','Menu']]],
};

const el=(tag,props={},...children)=>{const n=Object.assign(document.createElement(tag),props);n.append(...children.filter(c=>c!=null));return n;};
const glyph=(label,kind)=>el('span',{className:`glyph glyph-${kind} glyph-${label.length>2?'word':'key'}`,textContent:label});
const paraModes=new Set(['paraglider','parakite','paramotor']);
// What a giant redwood's crown perch offers, in the order of its number keys.
const PERCH_MODES=[['parakite','Speed wing'],['paraglider','Paraglider'],['paramotor','Paramotor']];
function controlRow([action,keys,pad]){
  const keyCell=keys.length?keys.map(k=>glyph(k,'key')):[el('span',{className:'glyph-none',textContent:'not on the keyboard'})];
  return el('div',{className:'control-row'},el('span',{className:'control-action',textContent:action}),el('span',{className:'control-keys'},...keyCell),el('span',{className:'control-pad'},...pad.map(b=>glyph(b,'pad'))));
}
function legend(rows,{caption}={}){
  return el('div',{className:'legend'},caption?el('p',{className:'legend-caption',textContent:caption}):null,
    el('div',{className:'control-head'},el('span',{textContent:''}),el('span',{textContent:'Keyboard'}),el('span',{textContent:'Controller'})),...rows.map(controlRow));
}

export function createPlayerUI({festivalExit=null,places:allPlaces,arriveAt,startParakite,navigation,ground,snowAt,trees,worldmap,courses,timeOfDay,nextTimeOfDay,showLight,canvas,camera,fog,clouds,learnParakite,flightStatsDock,savedGame}){
  // The map offers three places to fast-travel to, the speed-wing launch on Tumble Hill and
  // the guided courses (spots). The rest of the valley is
  // still drawn, and the dev menu still reaches every place.
  const places=TRAVEL_PLACES.map(id=>allPlaces.find(p=>p.id===id)).filter(Boolean);
  // A flight spot sits on the map like a place, with a paraglider in its circle. The Tumble Hill one stands 480 m
  // west of the hill's own circle (whose name runs east of it).
  const [hx,hy]=places.find(p=>p.id==='tumble-hill')?.arrive_xy_m??places[0].arrive_xy_m;
  const flights=[
    {id:'fly-tumble-hill',label:'Fly the speed wing from Tumble Hill',name:'',kind:'flight',arrive_xy_m:[hx-480,hy],about:'Speedfly from the long open slope of Tumble Hill.',verb:'Fly',run:()=>{close();startParakite('tumble-hill');}},
  ];
  const courseAbout=c=>`${Math.floor(c.flown.seconds/60)}:${String(Math.round(c.flown.seconds%60)).padStart(2,'0')} on the speed wing, close to the ground. Boltzman flies ahead to show the way; his rings mark the moves.`;
  const courseSpots=courses.map(c=>({id:`course-${c.id}`,label:c.label,name:c.label,kind:'flight',course:true,about:courseAbout(c),verb:'Fly',launch:c.launch.xy_m,
    // The light is left as the map shows it: the hour he arrives at.
    run(){close(false);if(startParakite(this.id))arrived(this);syncLight();}}));
  for(const s of [...places,...flights])if(s.id==='tumble-hill'||s.id==='fly-tumble-hill')s.callout='above';
  const root=el('div',{className:'player-ui'});
  const card=el('aside',{className:'key-card',ariaLabel:'Controls'});
  const toast=el('div',{className:'arrival',ariaLive:'polite'});
  const menu=el('section',{className:'trail-map',hidden:true,ariaLabel:'Trail map'});
  const statRows=new Map(['Airspeed','Groundspeed','Above ground','Vertical speed','Load','Wing pressure'].map(label=>{
    const value=el('dd');
    const className=['Airspeed','Above ground','Wing pressure'].includes(label)?'compact-reading':'';
    return [label,{value,row:el('div',{className},el('dt',{textContent:label}),value)}];
  }));
  const flightStats=el('aside',{className:'player-flight-stats',hidden:true,ariaLabel:'Para-flight stats'},
    el('h3',{textContent:'Para-flight'}),el('dl',{},...[...statRows.values()].map(({row})=>row)));
  const perchRows=PERCH_MODES.map(([mode,label],i)=>el('li',{},el('button',{type:'button',className:'perch-option',onclick:()=>navigation.launchFromTree(mode)},glyph(String(i+1),'key'),el('span',{textContent:label}))));
  const perch=el('aside',{className:'perch-launch',hidden:true,ariaLabel:'Launch from the crown'},el('h3',{textContent:'Crown perch · take to the air'}),el('ol',{},...perchRows),
    el('p',{className:'perch-pad'},glyph('D-pad','pad'),' choose ',glyph('X','pad'),' launch ',glyph('B','pad'),' close'));
  // Over deep water with the fall clear: let go of the wing and dive (navigation.canLetGo, the rule E itself keeps).
  const letGoKeys=el('span',{},glyph('E','key'));
  const letGo=el('aside',{className:'perch-launch let-go',hidden:true,ariaLabel:'Let go of the wing'},
    el('button',{type:'button',className:'perch-option',onclick:e=>{e.currentTarget.blur();if(navigation.canLetGo)navigation.changeHarness();}},letGoKeys,el('span',{textContent:'Let go and dive'})));
  root.append(card,flightStats,perch,letGo,toast,menu);document.body.append(root);

  // ---- the map, drawn once from the world
  // The sheet keeps framing the whole valley (every named place), as it did when all of them could be travelled to.
  const pts=[...allPlaces.map(p=>p.arrive_xy_m),...flights.map(p=>p.arrive_xy_m)];
  const pad=1400,x0=Math.min(...pts.map(p=>p[0]))-pad,x1=Math.max(...pts.map(p=>p[0]))+pad,y0=Math.min(...pts.map(p=>p[1]))-pad,y1=Math.max(...pts.map(p=>p[1]))+pad;
  // A course's mark: where the line from the middle of the sheet to its launch leaves the sheet, less a margin.
  {const cx=(x0+x1)/2,cy=(y0+y1)/2,edge=900;for(const s of courseSpots){const dx=s.launch[0]-cx,dy=s.launch[1]-cy,k=Math.min(1,((x1-x0)/2-edge)/Math.abs(dx),((y1-y0)/2-edge)/Math.abs(dy));
    const mx=cx+dx*k,my=cy+dy*k;s.arrive_xy_m=[mx,mx<x0+3600?Math.min(my,y1-2300):my];  /* clear of the title */ s.flip=dx*k>0;s.km=Math.round(Math.hypot(dx,dy)/1000);s.point=['N','NE','E','SE','S','SW','W','NW'][Math.round(Math.atan2(dx,dy)/(Math.PI/4)+8)%8];if(s.flip)s.callout='above';}}
  const spots=[...places,...flights,...courseSpots];
  const W=1200,H=Math.round(W*(y1-y0)/(x1-x0)),scale=(x1-x0)/W;
  const toPx=([x,y])=>[(x-x0)/scale,(y1-y)/scale],toWorld=(px,py)=>[x0+px*scale,y1-py*scale];
  let drawn=null;
  function draw(){
    const c=el('canvas',{width:W,height:H,className:'map-canvas'}),g=c.getContext('2d'),img=g.createImageData(W,H),d=img.data;
    const h=new Float32Array(W*H);for(let j=0;j<H;j++)for(let i=0;i<W;i++){const [x,y]=toWorld(i+.5,j+.5);h[j*W+i]=ground.height(x,y)??0;}
    const wood=new Float32Array(W*H);for(const [x,y] of trees){const [i,j]=toPx([x,y]).map(Math.floor);if(i>=0&&j>=0&&i<W&&j<H)wood[j*W+i]+=1;}
    const soft=new Float32Array(W*H);for(let j=1;j<H-1;j++)for(let i=1;i<W-1;i++){let s=0;for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++)s+=wood[(j+b)*W+i+a];soft[j*W+i]=s;}
    const paper=[233,236,221],woodland=[191,211,160],rock=[214,208,192],snow=[248,249,246],contour=[154,107,60];
    for(let j=1;j<H-1;j++)for(let i=1;i<W-1;i++){
      const k=j*W+i,dx=(h[k+1]-h[k-1])/(2*scale),dy=(h[k-W]-h[k+W])/(2*scale),slope=Math.hypot(dx,dy);
      let c3=paper;if(soft[k]>0)c3=woodland;if(slope>.75&&soft[k]===0)c3=rock;
      const [x,y]=toWorld(i+.5,j+.5);if(snowAt(x,y)>.03)c3=snow;
      // Relief from the north-west, kept faint: the map's job is reading, not drama.
      const light=Math.max(.72,Math.min(1.08,1+(-dx*.55+dy*.55)/Math.hypot(1,slope)*.32));
      let col=c3.map(v=>v*light);
      const band=Math.floor(h[k]/100),index=Math.floor(h[k]/500);
      if(band!==Math.floor(h[k+1]/100)||band!==Math.floor(h[k+W]/100)){const strong=index!==Math.floor(h[k+1]/500)||index!==Math.floor(h[k+W]/500);col=col.map((v,n)=>v+(contour[n]-v)*(strong?.75:.4));}
      d[k*4]=col[0];d[k*4+1]=col[1];d[k*4+2]=col[2];d[k*4+3]=255;
    }
    g.putImageData(img,0,0);
    const line=(path,w,colour,dash=[])=>{g.beginPath();path.forEach((p,n)=>{const [px,py]=toPx(p);n?g.lineTo(px,py):g.moveTo(px,py);});g.lineWidth=w;g.strokeStyle=colour;g.setLineDash(dash);g.lineJoin=g.lineCap='round';g.stroke();g.setLineDash([]);};
    // Water: the block's river, its reaches past the block, the lake.
    const river=worldmap.water.bodies.find(b=>b.id==='river'),lake=worldmap.water.bodies.find(b=>b.id==='lake');
    for(const r of worldmap.mountains?.enclosure?.river_reaches??[])line(r.polyline_xyz_m,4,'#3e7fa8');
    if(river)line(river.polyline,4,'#3e7fa8');
    if(lake){g.beginPath();if(lake.outline_xy_m?.length>2){lake.outline_xy_m.forEach((p,i)=>{const [px,py]=toPx(p);i?g.lineTo(px,py):g.moveTo(px,py);});g.closePath();}else{const [lx,ly]=toPx(lake.centre_xy_m);g.ellipse(lx,ly,lake.size_m[0]/2/scale,lake.size_m[1]/2/scale,0,0,Math.PI*2);}g.fillStyle='#9cc4dd';g.fill();g.strokeStyle='#3e7fa8';g.lineWidth=1.5;g.stroke();}
    drawn=c;return c;
  }

  const MAP_FADE_MS=250,TRAVEL_CLOUD_MS=120;  // fast travel: clouds return under the menu's fade, only softened

  // ---- markers and the layout of the sheet
  const sheet=el('div',{className:'sheet'}),frame=el('div',{className:'map-frame'}),markers=el('div',{className:'markers'});
  const cartouche=el('div',{className:'cartouche'},el('h2',{textContent:'Tumbler valley'}),el('p',{className:'cartouche-time'}));
  const scaleBar=el('div',{className:'scale-bar'},el('span',{className:'scale-rule'}),el('span',{textContent:'2 km'}));
  const north=el('div',{className:'north',ariaHidden:'true'},el('span',{textContent:'N'}));
  const side=el('div',{className:'map-side'});
  sheet.style.setProperty('--map-aspect',W/H);
  frame.append(markers,cartouche,scaleBar,north);sheet.append(frame,side);
  const controlsSheet=el('div',{className:'controls-sheet',hidden:true});
  menu.append(sheet,controlsSheet);
  const here=el('div',{className:'you-are-here',ariaHidden:'true'},el('span',{className:'here-ring'}),el('span',{className:'here-label',textContent:'You are here'}));
  const placeMarkers=spots.map(p=>{
    const dot=el('span',{className:'place-dot'});if(p.kind==='flight')dot.innerHTML=PARAGLIDER;
    const b=el('button',{className:`place place-${p.kind}${p.flip?' place-flip':''}`,type:'button',ariaLabel:p.label},dot,...((p.name??p.label)?[el('span',{className:'place-name',textContent:p.name??p.label},...(p.course?[el('small',{textContent:`${p.km} km ${p.point}`})]:[]))]:[]));
    b.addEventListener('click',()=>{if(selected===p)go();else select(p);});
    return [p,b];
  });
  // The call to action: a red box on the chosen circle, its triangle pointing at it. Clicking it, or the circle again, goes.
  const goBox=el('button',{type:'button',className:'go',onclick:()=>go()});
  markers.append(...placeMarkers.map(([,b])=>b),here,goBox);
  // On the paper a mark sits at its map pixel; over the scene it sits where the camera sees that ground.
  const v=new T.Vector3();
  function layout(){
    const r=frame.getBoundingClientRect(),k=r.width/W,c=canvas.getBoundingClientRect();
    const put=(node,xy,z)=>{
      if(!sceneShown()){const [px,py]=toPx(xy);node.style.left=`${px*k}px`;node.style.top=`${py*k}px`;return;}
      v.set(xy[0],z??ground.height(xy[0],xy[1])??0,-xy[1]).project(camera);
      node.style.left=`${c.left+(v.x+1)/2*c.width-r.left}px`;node.style.top=`${c.top+(1-v.y)/2*c.height-r.top}px`;
    };
    // A course's mark is a point on the sheet, not a place: level with the valley, or high ground there would push it off the edge.
    const level=p=>p.course?groundRef:undefined;
    for(const [p,b] of placeMarkers)put(b,p.arrive_xy_m,level(p));
    put(goBox,selected.arrive_xy_m,level(selected));
    // Left of the circle (the names run to its right); above it where the left is crowded or off the sheet; below at the top.
    let side=selected.callout??'left';
    if(side==='left'&&parseFloat(goBox.style.left)<120)side='above';
    if(side==='above'&&parseFloat(goBox.style.top)<64)side='below';
    goBox.dataset.side=side;
    const s=navigation.state;if(s&&navigation.mode!=='orbit'){here.hidden=false;put(here,[s.x,s.y],s.z);}else here.hidden=true;
    scaleBar.querySelector('.scale-rule').style.width=`${2000/scale*k}px`;
  }

  // ---- state
  let open=false,sheetName='map',panning=false,travelled=false,arriving=null,closedAt=-Infinity,fadeTimer=0,baseFog=null,selected=places.find(p=>p.id==='tree-village')??places[0];
  const sceneShown=()=>open&&sheetName==='map';
  // The scene view shows the valley at the time a journey arrives at; anywhere else, the time it is.
  let shownLight=null;
  function syncLight(){const want=sceneShown()?nextTimeOfDay(selected.course):timeOfDay();if(want!==shownLight){shownLight=want;showLight(want);}}

  // ---- the scene view: the game camera straight overhead, north up, framing the same ground the
  // paper shows. Height comes from the frame's metres-per-pixel at the places' mean ground height.
  const groundRef=places.reduce((a,p)=>a+(ground.height(...p.arrive_xy_m)??0),0)/places.length;
  const DOWN=new T.Quaternion().setFromEuler(new T.Euler(-Math.PI/2,0,0));  // looking down, screen top is north
  /** Called every frame after navigation moves the camera: holds the overhead view while it is shown,
   * and lifts the fog with the camera's height until the pan down has landed. */
  function hold(){
    if(sceneShown()){
      const r=frame.getBoundingClientRect(),c=canvas.getBoundingClientRect(),s=r.width/(x1-x0);
      camera.fov=62;camera.updateProjectionMatrix();
      const f=c.height/2/Math.tan(camera.fov*Math.PI/360),ox=r.left+r.width/2-(c.left+c.width/2),oy=r.top+r.height/2-(c.top+c.height/2);
      camera.position.set((x0+x1)/2-ox/s,groundRef+f/s,-((y0+y1)/2+oy/s));camera.quaternion.copy(DOWN);camera.updateMatrixWorld();
      clouds.clearRect.value.set((r.left-c.left)/c.width,(c.bottom-r.bottom)/c.height,(r.right-c.left)/c.width,(c.bottom-r.top)/c.height);
      layout();
    }
    // The place's title shows once the camera has come to rest there.
    if(panning&&!navigation.shotActive){panning=false;if(arriving){arrived(arriving);arriving=null;}}
    // Clear over the map while it shows; the clouds close back in with the pan down, or quickly without one
    // and quicker still after fast travel.
    const shot=panning&&!travelled&&navigation.shot;
    clouds.clear.value=sceneShown()?1:shot?1-Math.min(1,shot.t/shot.seconds):Math.max(0,1-(performance.now()-closedAt)/(travelled?TRAVEL_CLOUD_MS:MAP_FADE_MS));
    if(sceneShown()||panning){
      baseFog??={near:fog.near,far:fog.far};
      const k=Math.max(1,(camera.position.y-(ground.height(camera.position.x,-camera.position.z)??0))/500);
      fog.near=baseFog.near*k;fog.far=baseFog.far*k;
    }else if(baseFog){fog.near=baseFog.near;fog.far=baseFog.far;baseFog=null;}
  }
  // From the overhead view down to him: one straight, eased glide into the live chase view.
  function panDown(from){
    if(navigation.mode!=='walk')return;
    navigation.glideFrom(from,DOWN,4);panning=navigation.shotActive;
  }
  function leave(){const from=sceneShown()?camera.position.clone():null;close();if(from)panDown(from);}
  function select(p){selected=p;for(const [q,b] of placeMarkers)b.setAttribute('aria-current',String(q===p));goBox.textContent=p.verb??'Travel';cartouche.querySelector('.cartouche-time').textContent=TIME_LABELS[nextTimeOfDay(p.course)]??'';renderSide();if(open){syncLight();layout();}}
  const go=()=>selected.run?selected.run():travel();
  function nearestTo(){const s=navigation.state;if(!s)return selected;return places.reduce((a,p)=>Math.hypot(p.arrive_xy_m[0]-s.x,p.arrive_xy_m[1]-s.y)<Math.hypot(a.arrive_xy_m[0]-s.x,a.arrive_xy_m[1]-s.y)?p:a);}
  function renderSide(){
    const actions=[];
    // At the festival's evening the way out is here too (festival-arena.js): it ends the evening and leaves him outside the gate.
    const exit=festivalExit?.();
    if(exit)actions.push(el('button',{type:'button',className:'action',onclick:()=>{close();exit.go();}},exit.label),el('p',{className:'side-about',textContent:exit.about}));
    if(learnParakite&&navigation.mode==='walk')actions.push(el('button',{type:'button',className:'action',onclick:()=>{
      close();if(!learnParakite())notice('Look for Juno on open ground.');
    }},'Learn speedflying with Juno'));
    side.replaceChildren(el('h3',{className:`side-name side-${selected.kind}`,textContent:selected.label}),el('p',{className:'side-about',textContent:selected.about}),
      ...(actions.length?[el('div',{className:'actions'},...actions)]:[]),legend(MENU_CONTROLS.map,{caption:'This map'}));
  }
  function notice(text){toast.replaceChildren(el('span',{className:'notice',textContent:text}));toast.classList.remove('shown');void toast.offsetWidth;toast.classList.add('shown');
  }
  function renderControls(){
    controlsSheet.replaceChildren(el('h2',{className:'controls-title',textContent:'Controls'}),
      el('div',{className:'controls-grid'},...['walk','stair','parakite'].map(m=>el('div',{className:'controls-group'},el('h3',{textContent:CONTROLS[m].title}),legend(CONTROLS[m].rows)))),
      legend(MENU_CONTROLS.controls,{caption:'This page'}),...(savedGame?[savedGame()]:[]));
  }
  function show(name){sheetName=name;sheet.hidden=name!=='map';controlsSheet.hidden=name!=='controls';menu.classList.toggle('scene',sceneShown());syncLight();if(name==='controls')renderControls();else{renderSide();hold();layout();}}
  function openMenu(){
    if(open||navigation.suspended)return;open=true;arriving=null;travelled=false;navigation.suspend(true);shownLight=timeOfDay();
    if(!drawn)frame.prepend(draw());
    menu.hidden=false;document.body.dataset.menu='open';
    clearTimeout(fadeTimer);menu.classList.remove('leaving');select(nearestTo());show('map');requestAnimationFrame(()=>{hold();layout();});
  }
  // The menu fades out rather than vanishing, still laid over the scene, while the camera starts down.
  function close(restoreLight=true){if(!open)return;open=false;closedAt=performance.now();menu.classList.add('leaving');
    // Timed from the next frame: arriving somewhere blocks the thread longer than the fade itself.
    clearTimeout(fadeTimer);requestAnimationFrame(()=>{closedAt=performance.now();if(!open)fadeTimer=setTimeout(()=>{if(!open){menu.hidden=true;menu.classList.remove('scene','leaving');}},MAP_FADE_MS);});delete document.body.dataset.menu;navigation.suspend(false);canvas.focus();if(restoreLight)syncLight();}
  function travel(){const p=selected,from=sceneShown()?camera.position.clone():null;travelled=true;close(false);arriveAt(p,{pan:!!from});shownLight=timeOfDay();if(from)panDown(from);if(panning)arriving=p;else arrived(p);}
  function arrived(p){toast.replaceChildren(el('strong',{textContent:p.label}),el('span',{textContent:TIME_LABELS[timeOfDay()]??''}));toast.classList.remove('shown');void toast.offsetWidth;toast.classList.add('shown');}
  function move(dx,dy){
    // The nearest place in the direction pressed, weighting distance by how far off the line it lies.
    const [sx,sy]=selected.arrive_xy_m;let best=null,score=Infinity;
    for(const p of spots){if(p===selected)continue;const vx=p.arrive_xy_m[0]-sx,vy=p.arrive_xy_m[1]-sy,dist=Math.hypot(vx,vy),cos=(vx*dx+vy*dy)/dist;
      if(cos<.35)continue;const s=dist*(2-cos);if(s<score){score=s;best=p;}}
    if(best)select(best);
  }
  window.addEventListener('resize',()=>{if(open){hold();layout();}});

  // ---- the key card while playing
  // The card shows in full the first time an activity starts (once a browser), then folds to where the map and all controls are,
  // so it is there when needed and out of the view the rest of the time.
  // Folded, it keeps the view switch (the card's own View / First person row) and the map; controller
  // buttons show only while a controller is connected.
  let cardKey='',cardPad=false,foldTimer=0;
  // Only the first time: it covers a third of the screen, and he changes how he moves just as the wagon spills.
  const met=new Set((()=>{try{return JSON.parse(localStorage.getItem(CARDS_KEY))??[];}catch{return [];}})());
  const meetCard=k=>{if(met.has(k))return false;met.add(k);try{localStorage.setItem(CARDS_KEY,JSON.stringify([...met]));}catch{}return true;};
  const padConnected=()=>[...(navigator.getGamepads?.()??[])].some(p=>p?.connected);
  const foldedPair=(label,keys,buttons,pad)=>[el('span',{textContent:label}),el('span',{className:'control-keys'},...keys.map(k=>glyph(k,'key'))),pad?el('span',{className:'control-pad'},...buttons.map(b=>glyph(b,'pad'))):null];
  const folded=(k,pad)=>{const view=CONTROLS[k].rows.find(([action])=>action==='View'||action==='First person');
    return el('div',{className:'card-folded'},...(view?foldedPair('View',view[1],view[2],pad):[]),...foldedPair('Map and all controls',['Esc','M'],['Menu'],pad));};
  const fold=k=>{card.classList.add('folded');card.replaceChildren(el('h3',{textContent:CONTROLS[k].title}),folded(k,cardPad));};
  function cardState(){if(navigation.mode==='gondola')return 'gondola';if(navigation.mode==='walk'&&navigation.state?.mode==='stair')return 'stair';if(navigation.mode==='paramotor'&&navigation.state?.grounded&&!navigation.state?.launching)return 'harness';return CONTROLS[navigation.mode]?navigation.mode:null;}
  function renderCard(){const k=cardState(),pad=padConnected();
    // A controller connecting or leaving redraws the folded card in place.
    if(k===cardKey){if(pad!==cardPad){cardPad=pad;if(k&&card.classList.contains('folded'))fold(k);}return;}
    cardKey=k;cardPad=pad;card.hidden=!k;clearTimeout(foldTimer);if(!k)return;
    if(!meetCard(k)){fold(k);return;}
    card.classList.remove('folded');card.replaceChildren(el('h3',{textContent:CONTROLS[k].title}),legend(CONTROLS[k].rows));
    foldTimer=setTimeout(()=>{if(cardKey===k)fold(k);},12000);}

  // ---- the crown perch prompt
  // Shown on arriving at a launch perch, faded after a few seconds. The number keys launch at any
  // time on the perch; on a controller the D-pad picks a mode (the one X launches, through the
  // navigation's own tree launch) and wakes the prompt, and B puts it away.
  let perched=false,perchFade=0;
  const perchedNow=()=>navigation.mode==='walk'&&navigation.state?.mode==='climb'&&!!navigation.state.launchReady;
  function wakePerch(){perch.hidden=false;perch.classList.remove('faded');clearTimeout(perchFade);perchFade=setTimeout(()=>perch.classList.add('faded'),5000);}
  function sleepPerch(){perch.hidden=true;clearTimeout(perchFade);}
  function renderPerch(pad,edge){
    const now=active()&&!open&&perchedNow();
    if(now!==perched){perched=now;now?wakePerch():sleepPerch();}
    if(!now)return;
    const chosen=Math.max(0,PERCH_MODES.findIndex(([m])=>m===navigation.preferredFlightMode));
    perch.classList.toggle('pad',!!pad);
    perchRows.forEach((row,i)=>row.classList.toggle('chosen',!!pad&&i===chosen));
    if(!pad)return;
    const step=edge(12)?-1:edge(13)?1:0;
    if(step){navigation.preferredFlightMode=PERCH_MODES[(chosen+step+PERCH_MODES.length)%PERCH_MODES.length][0];wakePerch();}
    if(edge(1))sleepPerch();
  }

  // Put away the moment it is no longer safe; shown again only after half a second of it, so a shoreline does not make it blink.
  let safeSince=null,letGoPad=false;
  function renderLetGo(now){
    if(!(active()&&!open&&navigation.canLetGo)){safeSince=null;letGo.hidden=true;return;}
    safeSince??=now;letGo.hidden=now-safeSince<500;
    const pad=padConnected();if(pad!==letGoPad){letGoPad=pad;letGoKeys.replaceChildren(pad?glyph('X','pad'):glyph('E','key'));}
  }

  let nextStats=0,shownTouchdown=null;
  function renderFlightStats(now){
    const host=flightStatsDock?.()??root;
    if(flightStats.parentElement!==host){host.append(flightStats);nextStats=0;}
    const flight=navigation.state;
    if(!paraModes.has(navigation.mode)||!flight?.grounded)shownTouchdown=null;
    if(active()&&!open&&paraModes.has(navigation.mode)&&flight?.grounded&&!flight.launching&&flight.landingQuality&&
      flight.landingVelocity&&shownTouchdown!==flight.landingVelocity){
      shownTouchdown=flight.landingVelocity;
      const quality=flight.landingQuality[0].toUpperCase()+flight.landingQuality.slice(1);
      notice(`${flight.collapsed?'Collapsed wing · ':''}${quality} touchdown · ${(flight.landingNormalSpeed??flight.landingSpeed??0).toFixed(1)} m/s into ground · ${(flight.landingSpeed??0).toFixed(1)} m/s down`);
    }
    const show=active()&&!open&&navigation.view==='chase'&&paraModes.has(navigation.mode)&&flight&&!flight.grounded;
    if(!show){flightStats.hidden=true;nextStats=0;return;}
    if(now<nextStats)return;
    nextStats=now+125;
    const agl=flight.z-navigation.sampleFloor(flight.x,flight.y);
    const vario=flight.vario??0;
    const pressure=flight.rotation?.pressure;
    const readings=[`${Math.round(flight.speed*3.6)} km/h`,`${Math.round(flight.groundSpeed*3.6)} km/h`,
      `${Math.max(0,Math.round(agl))} m`,`${vario>0?'+':''}${vario.toFixed(1)} m/s`,`${flight.load.toFixed(1)} g`,
      pressure?`${Math.round(pressure[1]*100)}% L · ${Math.round(pressure[0]*100)}% R`:null];
    [...statRows.values()].forEach(({row,value},i)=>{
      row.hidden=readings[i]===null;
      if(!row.hidden&&value.textContent!==readings[i])value.textContent=readings[i];
    });
    flightStats.hidden=false;
  }

  // ---- input
  const active=()=>document.body.dataset.uiMode==='player';
  window.addEventListener('keydown',e=>{
    if(!active()||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)||e.metaKey||e.ctrlKey)return;
    if(!open&&/^Digit[123]$/.test(e.code)&&!e.repeat&&perchedNow()){e.preventDefault();navigation.launchFromTree(PERCH_MODES[e.code.at(-1)-1][0]);return;}
    if(!open){if((e.key==='Escape'||e.code==='KeyM')&&!e.repeat){e.preventDefault();openMenu();}return;}
    e.preventDefault();e.stopImmediatePropagation();
    if(e.key==='Escape'){leave();return;}
    if(e.code==='Tab'){show(sheetName==='map'?'controls':'map');return;}
    if(sheetName!=='map')return;
    const dir={ArrowUp:[0,1],KeyW:[0,1],ArrowDown:[0,-1],KeyS:[0,-1],ArrowLeft:[-1,0],KeyA:[-1,0],ArrowRight:[1,0],KeyD:[1,0]}[e.code];
    if(dir)move(...dir);else if(e.key==='Enter')go();else if(e.code==='KeyH'){close();startParakite('tumble-hill');}
  },true);
  const held=new Set();let stickReady=true;
  function poll(now){
    renderCard();
    renderFlightStats(now);renderLetGo(now);
    if(active()){
      const pad=[...(navigator.getGamepads?.()??[])].find(p=>p?.connected);
      const edge=i=>{const now=!!pad?.buttons[i]?.pressed,was=held.has(i);now?held.add(i):held.delete(i);return now&&!was;};
      const menuButton=edge(9);
      if(!open){if(menuButton)openMenu();else renderPerch(pad,edge);}
      else{
        if(menuButton||edge(1))leave();
        else if(sheetName==='map'){
          const ax=pad?.axes[0]??0,ay=pad?.axes[1]??0,stick=Math.hypot(ax,ay)>.6;
          if(stick&&stickReady){move(ax,-ay);stickReady=false;}else if(!stick)stickReady=true;
          if(edge(12))move(0,1);if(edge(13))move(0,-1);if(edge(14))move(-1,0);if(edge(15))move(1,0);
          if(edge(0))go();else if(edge(2)){close();startParakite('tumble-hill');}else if(edge(5))show('controls');
        }else if(edge(4))show('map');
      }
    }
    if(!active()||open)renderPerch(null,()=>false);
    requestAnimationFrame(poll);
  }
  requestAnimationFrame(poll);
  // Roughly where hold() puts the map's eye (the frame's size is unknown while hidden): for warming its shaders at load.
  const mapPose=camera=>{camera.fov=62;camera.updateProjectionMatrix();camera.position.set((x0+x1)/2,groundRef+(y1-y0)/2/Math.tan(31*Math.PI/180),-(y0+y1)/2);camera.quaternion.copy(DOWN);camera.updateMatrixWorld();};
  // The paper map is drawn once (about 250 ms): at load, rather than on the first open.
  const prepare=()=>{if(!drawn)frame.prepend(draw());};
  return {open:openMenu,close,arrived,hold,notice,mapPose,prepare,get isOpen(){return open;},select:id=>select(spots.find(p=>p.id===id)??allPlaces.find(p=>p.id===id)??selected)};
}
