/** The festival's evening as a place of its own (S6; shared/play/festival.json `arena`).
 *
 * Walking in shows a Christmas card. Behind it the world is made lean: the sky, clouds, mountains and everything further than
 * FAR_M are photographed once from the middle of the festival into a box of six pictures (the backdrop), and from then on the
 * camera draws nothing further than FAR_M and marches no clouds; the backdrop stands in for all of it. A box is a cube map from
 * its middle, and from anywhere else it shows what is on its walls BOX_M away, near enough right for mountains kilometres off.
 * An invisible wall (solids in the world's collision) keeps every walker inside. Then the card lifts, the camera shows the
 * evening, and he has himself back, just inside the first gate.
 *
 * Leaving is by a gate (asked first) or the map; the evening stays open until its ending (ending.json). The card comes down again, the world comes back,
 * and he is outside the first gate. The decisions (the story, the light, where he stands) are main.js's; this module draws. */
import * as T from '../vendor/three.module.min.js';
import {playNow} from './play-clock.js';
import {gamePad} from './pad.js';
import {createCarols,createFestivalAir,createFestivalFoley,createClinks,planParty,PARTY} from './festival-sound.js';

const FAR_M=1300,BAKE_PX=1024,BOX_M=4000,EYE_M=6;
// BoxGeometry's faces in its order (+x, -x, +y, -y, +z, -z): where each looks and which way is up, so a picture lands on its face
// as the face's uv runs (mirrored, since it is seen from inside).
const FACES=[[1,0,0,0,1,0],[-1,0,0,0,1,0],[0,1,0,0,0,-1],[0,-1,0,0,0,1],[0,0,1,0,1,0],[0,0,-1,0,1,0]];

const CSS=`
.xmas-card{position:fixed;inset:0;z-index:40;display:grid;place-items:center;opacity:0;pointer-events:none;
  background:radial-gradient(ellipse at 50% 40%,#22365a 0%,#121d33 60%,#0a1120 100%)}
.xmas-card.shown{pointer-events:auto}
.xmas-card canvas{position:absolute;inset:0;width:100%;height:100%}
.xmas-paper{position:relative;width:min(560px,82vw);padding:44px 40px 34px;text-align:center;color:#2b2a24;
  background:#f6efdf;border-radius:6px;box-shadow:0 18px 60px #000a,inset 0 0 0 10px #f6efdf,inset 0 0 0 12px #a3262a,inset 0 0 0 17px #f6efdf,inset 0 0 0 19px #1f5135;
  font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.xmas-paper h1{margin:6px 0 6px;font-size:clamp(30px,4.6vw,46px);font-weight:600;font-style:italic;color:#8f1d22;letter-spacing:.01em}
.xmas-paper .sub{margin:0 0 20px;font-size:19px;color:#2f4a36}
.xmas-paper .status{margin:0;font:600 12px/1.4 "Avenir Next","Gill Sans",system-ui,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#7b6f55}
.xmas-paper .status::after{content:'';display:inline-block;width:1.2em;text-align:left;animation:xmas-dots 1.4s steps(4) infinite}
.xmas-paper .status.done::after{content:none}
.xmas-paper svg{display:block;margin:0 auto}
.xmas-holly{position:absolute;width:86px;height:58px}
.xmas-holly.tl{left:14px;top:12px}.xmas-holly.br{right:14px;bottom:12px;transform:rotate(180deg)}
@keyframes xmas-dots{0%{content:''}25%{content:'.'}50%{content:'..'}75%{content:'...'}}
.festival-exit{position:absolute;left:50%;bottom:118px;transform:translateX(-50%);z-index:6;pointer-events:none;
  font:600 15px/1.35 "Avenir Next","Gill Sans",system-ui,sans-serif;color:#26291f;background:#f4f1e4;border:1.5px solid #26291f;border-radius:12px;
  padding:9px 16px;box-shadow:0 5px 18px #0005;text-align:center;max-width:min(480px,86vw)}
.festival-exit kbd{display:inline-block;min-width:1.5em;padding:1px 6px;margin-right:8px;border:1.5px solid #26291f;border-radius:5px;background:#fff;font:700 14px/1.3 system-ui,sans-serif}
.festival-exit small{display:block;font-weight:500;color:#555443;margin-top:2px}
/* The opening shots are a picture: no controls card, labels or panels over them. */
body.festival-intro .key-card,body.festival-intro .folk-label,body.festival-intro .panel{visibility:hidden}`;
const HOLLY=`<svg class="xmas-holly CLS" viewBox="0 0 86 58" aria-hidden="true"><g fill="#1f5135">
<path d="M6 30c6-2 9-8 9-14 5 3 11 3 15 0 0 6 3 11 9 13-5 3-7 8-6 14-5-3-11-3-16 1 0-6-4-11-11-14z"/>
<path d="M36 24c7-4 13-4 20-1-1-6 2-12 8-15 1 6 6 10 12 11-4 5-4 11-1 16-6-1-12 1-16 6-1-6-6-10-13-11 0-3-4-5-10-6z" opacity=".9"/></g>
<g fill="#b3242a"><circle cx="38" cy="33" r="5"/><circle cx="46" cy="37" r="4.6"/><circle cx="41" cy="42" r="4.4"/></g></svg>`;
const STAR=`<svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true"><path fill="#d6a637" stroke="#9b7720" stroke-width="1.2" d="M22 3l5.3 12.2 13.2 1.2-10 8.8 3 13L22 31.4 10.5 38.2l3-13-10-8.8 13.2-1.2z"/></svg>`;

/** The card: `show({title, sub, status})` and `hide()`, each a promise that settles when the fade is done; `status(text, done)`. */
function createCard(root){
  if(!document.getElementById('xmas-card-style')){const s=document.createElement('style');s.id='xmas-card-style';s.textContent=CSS;document.head.appendChild(s);}
  const el=document.createElement('div');el.className='xmas-card';el.setAttribute('role','dialog');el.setAttribute('aria-live','polite');el.hidden=true;
  const snow=document.createElement('canvas'),paper=document.createElement('div');paper.className='xmas-paper';
  paper.innerHTML=`${HOLLY.replace('CLS','tl')}${HOLLY.replace('CLS','br')}${STAR}<h1></h1><p class="sub"></p><p class="status"></p>`;
  el.append(snow,paper);root.appendChild(el);
  const [title,sub,line]=['h1','.sub','.status'].map(q=>paper.querySelector(q));
  // Snow: a few hundred flakes, drawn only while the card is up.
  const g=snow.getContext('2d'),flakes=Array.from({length:220},()=>({x:Math.random(),y:Math.random(),r:.6+Math.random()*2.4,v:.02+Math.random()*.05,s:Math.random()*6}));
  let raf=0,last=0;
  const fall=t=>{const dt=Math.min(.05,(t-(last||t))/1000);last=t;const w=snow.width=snow.clientWidth,h=snow.height=snow.clientHeight;g.clearRect(0,0,w,h);g.fillStyle='#fff';
    for(const f of flakes){f.y+=f.v*dt*(1+f.r*.3);f.s+=dt;if(f.y>1.02){f.y=-.02;f.x=Math.random();}g.globalAlpha=.35+f.r*.2;g.beginPath();g.arc((f.x+Math.sin(f.s)*.006)*w,f.y*h,f.r,0,7);g.fill();}
    raf=requestAnimationFrame(fall);};
  let fade=null;
  return {
    show({title:t,sub:s,status:st}){title.textContent=t;sub.textContent=s;line.textContent=st;line.classList.remove('done');el.hidden=false;el.classList.add('shown');
      if(!raf){last=0;raf=requestAnimationFrame(fall);}
      fade?.cancel();fade=el.animate([{opacity:getComputedStyle(el).opacity},{opacity:1}],{duration:650,easing:'ease-in',fill:'forwards'});
      paper.animate([{transform:'scale(.96) translateY(8px)'},{transform:'none'}],{duration:800,easing:'cubic-bezier(.2,.8,.2,1)'});
      return fade.finished.catch(()=>{});},
    status(text,done=false){line.textContent=text;line.classList.toggle('done',done);},
    hide(){fade?.cancel();fade=el.animate([{opacity:1},{opacity:0}],{duration:900,easing:'ease-out',fill:'forwards'});
      return fade.finished.then(()=>{el.hidden=true;el.classList.remove('shown');cancelAnimationFrame(raf);raf=0;},()=>{});},
    get up(){return !el.hidden;},
  };
}

/** The backdrop: six pictures on the inside of a box BOX_M from `centre`, drawn behind everything (depth on the far plane). */
function createBackdrop(){
  const targets=FACES.map(()=>{const t=new T.WebGLRenderTarget(BAKE_PX,BAKE_PX,{type:T.HalfFloatType,depthBuffer:false});t.texture.colorSpace=T.LinearSRGBColorSpace;return t;});
  const geometry=new T.BoxGeometry(2*BOX_M,2*BOX_M,2*BOX_M);
  const materials=targets.map(t=>new T.ShaderMaterial({side:T.BackSide,depthWrite:false,depthTest:true,toneMapped:false,uniforms:{uPicture:{value:t.texture}},
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;gl_Position.z*=.999999;}',
    // BoxGeometry's back faces see each picture mirrored left to right.
    fragmentShader:'uniform sampler2D uPicture;varying vec2 vUv;void main(){gl_FragColor=vec4(texture2D(uPicture,vec2(1.-vUv.x,vUv.y)).rgb,1.);}'}));
  const mesh=new T.Mesh(geometry,materials);mesh.name='festival_backdrop';mesh.renderOrder=-1e4;mesh.frustumCulled=false;mesh.visible=false;
  return {mesh,targets,dispose(){targets.forEach(t=>t.dispose());materials.forEach(m=>m.dispose());geometry.dispose();}};
}

/** Catmull-Rom from b to c, for the opening shots. */
export const spline=(a,b,c,d,t,out)=>{const t2=t*t,t3=t2*t;return out.set(0,0,0).addScaledVector(a,-.5*t3+t2-.5*t).addScaledVector(b,1.5*t3-2.5*t2+1).addScaledVector(c,-1.5*t3+2*t2+.5*t).addScaledVector(d,.5*t3-.5*t2);};

/** {rules, spot (scene point of the festival, Vector3), renderer, scene, camera, cloudPass, ground(x,y), hitTest,
 * navigation, soundscape, hide: [objects drawn only far off: sky, horizon], root (DOM), cats() → the guests' {id, x, y, z},
 * flourish(id, kind, delay_s, dur_s): a guest hops, cheers or sways (folk.js); face(id, at, seconds): a standing guest turns to
 * another (an id) or to him ('player')}. */
export function createFestivalArena({rules,renderer,scene,camera,cloudPass,ground,hitTest,navigation,soundscape,hide=[],root=document.body,cats=()=>[],flourish=null,face=null,log=console}){
  const A=rules.arena,[sx,sy]=rules.spot_xy_m,card=createCard(root),backdrop=createBackdrop();scene.add(backdrop.mesh);
  let lean=false,inside=false,busy=false,intro=null,carols=null,air=null,foley=null,clink=null,nextSong=0,songs=0,nextParty=0,calm=1,hush=false,rearm=false;
  soundscape?.addVoice?.((context,out,tunes=out)=>{carols=createCarols(context,tunes);air=createFestivalAir(context,out,{gain:.55});foley=createFestivalFoley(context,out,{gain:1.2});clink=createClinks(context,out);});
  // The wall: a ring of tall boxes, off until he is inside (collision.js switches solids by `off`). `clear`: it stops bodies,
  // not the camera's sight (navigation.js), so the view never bumps into air.
  const wall=[],count=Math.ceil(2*Math.PI*A.radius_m/A.wall_cell_m),half=A.wall_cell_m*.6;
  for(let i=0;i<count;i++){const a=i/count*Math.PI*2,x=sx+Math.cos(a)*A.radius_m,y=sy+Math.sin(a)*A.radius_m,z=ground(x,y);
    const shape={id:`festival_wall_${i}`,kind:'arena_wall',min:[x-half,y-half,z-20],max:[x+half,y+half,z+A.wall_height_m],off:true,clear:true};wall.push(shape);hitTest?.add(shape);}
  const gates=rules.decor.gates.map(({offset_m:[dx,dy]})=>{const l=Math.hypot(dx,dy);return {x:sx+dx,y:sy+dy,ox:dx/l,oy:dy/l};});
  const prompt=document.createElement('div');prompt.className='festival-exit';prompt.hidden=true;
  prompt.innerHTML='<kbd>E</kbd><kbd>X</kbd>Leave the festival<small>The fire will still be burning when you come back.</small>';root.appendChild(prompt);

  /** Photograph everything past FAR_M−radius from the middle into the backdrop, with the light as it is now. Clouds and sun rays
   * are in the picture; the haze over the far ground (cloudPass.air) is left to the live frame, which puts it on the backdrop. */
  function bake(){
    const size=renderer.getSize(new T.Vector2()),ratio=renderer.getPixelRatio(),saved={p:camera.position.clone(),q:camera.quaternion.clone(),fov:camera.fov,aspect:camera.aspect,near:camera.near,far:camera.far};
    const march=cloudPass.march,airWas=cloudPass.air.amount.value,eye=new T.Vector3(sx,ground(sx,sy)+EYE_M,-sy);
    try{
      renderer.setPixelRatio(1);renderer.setSize(BAKE_PX,BAKE_PX,false);cloudPass.march='full';cloudPass.air.amount.value=0;
      camera.fov=90;camera.aspect=1;camera.near=Math.max(1,FAR_M-A.radius_m-100);camera.updateProjectionMatrix();
      FACES.forEach(([lx,ly,lz,ux,uy,uz],i)=>{camera.position.copy(eye);camera.up.set(ux,uy,uz);camera.lookAt(eye.x+lx,eye.y+ly,eye.z+lz);camera.updateMatrixWorld();
        cloudPass.render({strength:0,target:backdrop.targets[i]});});
    }finally{
      camera.up.set(0,1,0);camera.position.copy(saved.p);camera.quaternion.copy(saved.q);Object.assign(camera,{fov:saved.fov,aspect:saved.aspect,near:saved.near,far:saved.far});camera.updateProjectionMatrix();
      cloudPass.march=march;cloudPass.air.amount.value=airWas;renderer.setPixelRatio(ratio);renderer.setSize(size.x,size.y,false);
    }
    backdrop.mesh.position.copy(eye);backdrop.mesh.updateMatrixWorld();
  }
  let far=camera.far;
  function setLean(on){
    if(on===lean)return;lean=on;backdrop.mesh.visible=on;cloudPass.volumes.visible=!on;for(const o of hide)if(o)o.visible=!on;
    if(on)far=camera.far;else{camera.far=far;camera.updateProjectionMatrix();}
    for(const s of wall)s.off=!on;
  }
  // The opening shots, then the camera ends just behind him.
  function startIntro(stand){
    const shots=A.intro.shots.map(({from:[x,y,h],to:[lx,ly,lh]})=>({p:new T.Vector3(sx+x,ground(sx+x,sy+y)+h,-(sy+y)),l:new T.Vector3(sx+lx,ground(sx+lx,sy+ly)+lh,-(sy+ly))}));
    const back=new T.Vector3(stand.x+stand.ox*4.6,ground(stand.x+stand.ox*4.6,stand.y+stand.oy*4.6)+2.1,-(stand.y+stand.oy*4.6));
    shots.push({p:back,l:new T.Vector3(sx,ground(sx,sy)+1.6,-sy)});
    const times=[0];for(const s of A.intro.seconds)times.push(times.at(-1)+s);
    navigation.suspend(true);document.body.classList.add('festival-intro');intro={shots,times,t:0,look:new T.Vector3()};padDown=true;
  }
  function stepIntro(dt){
    const {shots,times}=intro,end=times.at(-1);intro.t=Math.min(end,intro.t+dt);
    // Eased overall, so it leaves and arrives at rest; Catmull-Rom between the shots.
    const u=intro.t/end,e=u*u*(3-2*u),at=e*end;let i=0;while(i<times.length-2&&at>times[i+1])i++;
    const k=(at-times[i])/(times[i+1]-times[i]),P=j=>shots[Math.max(0,Math.min(shots.length-1,j))];
    spline(P(i-1).p,P(i).p,P(i+1).p,P(i+2).p,k,camera.position);spline(P(i-1).l,P(i).l,P(i+1).l,P(i+2).l,k,intro.look);
    camera.lookAt(intro.look);camera.updateMatrixWorld();
    if(intro.t>=end)endIntro();
  }
  function endIntro(){if(!intro)return;intro=null;document.body.classList.remove('festival-intro');navigation.suspend(false);music('evening');}
  const skip=e=>{if(intro&&['Space','Enter','Escape','KeyE'].includes(e.code)){e.preventDefault();e.stopPropagation();endIntro();}};
  addEventListener('keydown',skip,true);
  /** A or B on a controller, on the press. */
  let padDown=true;
  function skipByPad(){const pad=gamePad(),now=!!(pad?.buttons[0]?.pressed||pad?.buttons[1]?.pressed);if(now&&!padDown)endIntro();padDown=now;}
  function music(phase){
    if(!carols)return;
    if(phase==='card')carols.play('jingle',{gain:.55,loop:true});
    else if(phase==='goodnight')carols.play('wish',{gain:.5,loop:false,sleigh:true});
    else if(phase==='evening'){carols.stop(3);air?.set(true);foley?.set(true);nextSong=playNow()+9000;nextParty=playNow()+15000;}
    else{carols.stop(1.5);air?.set(false);foley?.set(false);nextSong=0;nextParty=0;}
  }
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  // A party moment among guests standing together near him: one guest, and those within 7 m of it (closest first).
  function party(s){
    const near=cats().filter(c=>c&&Math.hypot(c.x-s.x,c.y-s.y)<45);if(!near.length)return false;
    // Someone standing or sitting starts it, when anyone is: a party is easier to see in cats that stay put.
    const still=near.filter(c=>(c.speed??0)<.2),from=still.length?still:near,seed=from[Math.floor(Math.random()*from.length)],group=near.map(c=>[c,Math.hypot(c.x-seed.x,c.y-seed.y)]).filter(([,d])=>d<7).sort((a,b)=>a[1]-b[1]).map(([c])=>c);
    const kinds=PARTY.filter(k=>group.length>1||k==='solo'||k==='cheer').filter(k=>!(carols?.playing&&(k==='carol'||k==='solo')));
    const kind=kinds[Math.floor(Math.random()*kinds.length)],plan=planParty(kind,group.length),long=plan.at(-1).delay_s+1.5;let heard=0;
    // They turn in to one another (the nearest other one), or a cat alone turns to him.
    for(const c of group)face?.(c.id,group.length>1?group.filter(o=>o!==c).sort((a,b)=>Math.hypot(a.x-c.x,a.y-c.y)-Math.hypot(b.x-c.x,b.y-c.y))[0].id:'player',long);
    for(const step of plan){const who=group[step.who];
      if(step.move){flourish?.(who.id,step.move,step.delay_s,step.dur_s);continue;}
      if(step.clink){clink?.(who,step.delay_s);heard++;}else if(soundscape.meow(who,{...step.voice,delay:step.delay_s}))heard++;}
    log.info?.(JSON.stringify({component:'festival_arena',event:'festival_party',kind,singers:group.length,heard,away_m:+Math.hypot(seed.x-s.x,seed.y-s.y).toFixed(1)}));
    return true;
  }
  const gateNear=s=>gates.findIndex(g=>Math.hypot(s.x-g.x,s.y-g.y)<A.gate_m);

  const api={
    rules:A,get inside(){return inside;},get busy(){return busy;},get lean(){return lean;},
    /** For timing only: the full world while inside. */
    set lean(on){setLean(!!on);},wall,
    get music(){return carols?.playing??null;},get intro(){return !!intro;},card,
    /** Where he stands on coming in (just inside the first gate, facing the fire) and going out (beyond it, facing away). */
    get stand(){const g=gates[0];return {x:g.x-g.ox*A.in_m,y:g.y-g.oy*A.in_m,heading:Math.atan2(-g.oy,-g.ox),ox:g.ox,oy:g.oy};},
    get exit(){const g=gates[0];return {x:g.x+g.ox*A.out_m,y:g.y+g.oy*A.out_m,heading:Math.atan2(g.oy,g.ox)};},
    /** Should the card come down? He is on foot, near, and the festival is on (main.js knows the story). */
    /** Having left, he comes back by walking in through the gate again, or from far off as at first. */
    shouldEnter(open,s){if(rearm&&s&&!inside&&!busy){const d=Math.hypot(s.x-sx,s.y-sy);if(d>A.radius_m||d<Math.hypot(gates[0].x-sx,gates[0].y-sy))rearm=false;}return open&&!rearm&&!inside&&!busy&&!!s&&navigation.mode==='walk'&&!navigation.suspended&&Math.hypot(s.x-sx,s.y-sy)<A.enter_m;},
    /** The card, then `arrive()` behind it (story, light, placing him), the bake, and the opening shots. */
    async enter(arrive){
      busy=true;music('card');
      await card.show({title:'The Winter Festival',sub:'An evening by the lake',status:'Lighting the lanterns'});
      try{
        await arrive(api.stand);
        await wait(400);  // a few frames in the new light and place, so the guests are down and the trees have chosen their detail
        card.status('Gathering the neighbours');await wait(50);
        bake();setLean(true);inside=true;
        await wait(1200);card.status('Merry Christmas',true);await wait(900);
      }catch(error){console.error('festival arena',error);}
      startIntro(api.stand);busy=false;await card.hide();
    },
    /** Quiet for the ending: no carols, crowd or party but what `play(song, gain)` asks for. */
    set hush(on){if(on===hush)return;hush=on;if(on){carols?.stop(2);air?.set(false);foley?.set(false);nextSong=nextParty=0;}},get hush(){return hush;},
    /** A new light on the evening, behind a cover: `change()` sets it, and the backdrop is photographed again in it. */
    async relight(change){if(!inside)return;setLean(false);change();await wait(700);bake();setLean(true);},
    play(song,gain=.2){carols?.play(song,{gain,loop:false,sleigh:false});},
    /** The card again, `depart()` behind it (the light, placing him outside), the world back. He comes again by the gate
     * (shouldEnter). `covered`: the caller has its own cover up (the ending), so no card. */
    async leave(depart,{covered=false}={}){
      if(!inside||busy)return;busy=true;prompt.hidden=true;endIntro();
      if(covered){try{setLean(false);inside=false;await depart(api.exit);await wait(1800);}catch(error){console.error('festival arena',error);}music('off');busy=false;return;}
      music('goodnight');rearm=true;
      await card.show({title:'Back to the valley',sub:'The fire is still burning',status:'Following the lanterns out'});
      try{setLean(false);inside=false;await depart(api.exit);await wait(1800);}catch(error){console.error('festival arena',error);}
      card.status('Come back when you like',true);await wait(700);music('off');busy=false;await card.hide();
    },
    /** Each frame, before the frame is drawn: the opening shots, the far plane, and the prompt at a gate. Returns the gate he is at, or -1. */
    update(dt,s){
      carols?.update();air?.update();foley?.update();
      // Calm: the opening shots, or him standing or strolling. Running and flying hush the foley.
      calm+=((intro?1:s&&navigation.mode==='walk'?Math.max(0,Math.min(1,(4-(s.speed??0))/2.5)):0)-calm)*Math.min(1,dt*1.5);foley?.calm(calm);
      if(inside&&!busy&&!intro&&s&&nextParty&&playNow()>nextParty){party(s);nextParty=playNow()+22000+Math.random()*33000;}
      if(intro)skipByPad();
      if(intro)stepIntro(dt);
      // Others put these back each frame (underwater.js shows the sky), so lean is held here, just before the frame.
      if(lean){if(camera.far!==FAR_M){camera.far=FAR_M;camera.updateProjectionMatrix();}for(const o of hide)if(o)o.visible=false;cloudPass.volumes.visible=false;}
      // Quiet carols between the voices, now and then.
      if(inside&&!busy&&carols&&nextSong&&playNow()>nextSong&&!carols.playing){carols.play(songs++%2?'deck':'wish',{gain:.16,loop:false,sleigh:false});nextSong=playNow()+45000+Math.random()*25000;}
      const at=inside&&!busy&&!intro&&s&&navigation.mode==='walk'&&!navigation.suspended?gateNear(s):-1;
      prompt.hidden=at<0;return at;
    },
    dispose(){removeEventListener('keydown',skip,true);for(const s of wall)s.off=true;backdrop.dispose();scene.remove(backdrop.mesh);prompt.remove();},
  };
  return api;
}
