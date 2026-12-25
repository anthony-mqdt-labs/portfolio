/** The festival's ending on screen (docs/plans/festival-ending/DESIGN.md). What is said and asked, and in what order, is
 * shared/story/ending.json played by ending.js; this puts everyone on their marks round the fire and draws each beat:
 * the string lights going out, Juno's kite, the seeds going up, Kuri at the edge of the dark, the sword in the snow.
 *
 * Until he rings the bell it only keeps Kuri at the gate and lets Hollis ask for it. Then he has the player until the end
 * or Esc, and `onOver()` is called behind black. Places are [out, left, up] metres from the fire (ending.json). */
import * as T from '../vendor/three.module.min.js';
import {createEnding} from '../../../shared/story/ending.js';
import {perform} from '../../../shared/npc/visemes.js';
import {tell} from '../../../shared/npc/buddy.js';
import {command,setController,stageOnFoot} from '../../../shared/npc/folk.js';
import {holdOf} from '../../../shared/story/courier.js';

/** Where the camera stands and looks for each beat, [out, left, up], and where it has drifted to `s` seconds on. A line
 * from a guest cuts to that guest's face unless the beat says `stay`. */
const SHOTS={
  bell:{from:[8.6,-7.4,3.4],to:[0,0,1.3],end:[7.6,-6.4,2.7],s:7,fov:52},
  dark:{from:[9.2,-7.8,3],to:[-1,1,3.2],end:[8.2,-6.9,2.6],s:10,fov:58,stay:true},
  kite:{from:[8.6,-8.6,1.3],to:[-2.4,7,8.6],end:[8.9,-8.9,1.35],s:9,fov:60},
  lit:{from:[8.6,-8.6,1.3],to:[-2.4,7,8.6],end:[7.8,-7.8,1.4],s:8,fov:58},
  seeds:{from:[10,-6.6,1.1],to:[-1.5,4,7.2],end:[11.5,-7.6,2.6],s:12,fov:66,stay:true},
  gate:{from:[2.2,-3.2,1.45],to:[15,1.2,.85],end:[3,-2.9,1.35],s:9,fov:22,stay:true,subject:[15,1.2],lit:1.1},
  warm:{from:[1.35,-.75,1.2],to:[3.9,.05,.98],end:[1.45,-.35,1.12],s:12,fov:58,stay:true,subject:[3.6,0]},
  hilt:{from:[1.55,-2.2,.75],to:[2.8,-1.2,.1],end:[1.6,-2.1,.68],s:4,fov:44,stay:true,subject:[3.6,0]},
  sword:{from:[1.25,-.55,.95],to:[3.7,-.02,.68],end:[1.4,-.2,.9],s:12,fov:56,stay:true,subject:[3.6,0]},
  here:{from:[8.6,.1,1.35],to:[0,0,2.5],end:[13.8,.3,2.6],s:14,fov:60,stay:true},
};
const LIGHTS_OUT_S=5.2,KITE_UP_S=7,CLOSE={r:1.9,deg:20,fov:38},SEEDS=1100;
const smooth=(a,b,x)=>T.MathUtils.smootherstep(x,a,b);

/** Juno's kite: a paper wing with bulbs along its edges and lanterns on its tail, dark until `lit` (0..1) says otherwise. */
export function buildKite(){
  const group=new T.Group();group.name='festival_kite';
  const lit={value:0},dark=new T.Color('#1b1420'),paper=[],W=1.9,TOP=1.3,LOW=-2.3;
  const panel=(points,colour)=>{const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points.flat(),3));
    const m=new T.MeshBasicMaterial({color:dark.clone(),side:T.DoubleSide});paper.push([m,new T.Color(colour)]);group.add(new T.Mesh(g,m));};
  const N=[0,TOP,0],E=[W,0,-.25],S=[0,LOW,0],O=[-W,0,-.25],C=[0,0,.12];
  panel([N,E,C],'#d9661f');panel([E,S,C],'#e0a94a');panel([S,O,C],'#d9661f');panel([O,N,C],'#e0a94a');
  const glow=[],along=(a,b,n)=>{for(let i=0;i<n;i++){const k=i/n;glow.push(a.map((v,j)=>v+(b[j]-v)*k));}};
  along(N,E,6);along(E,S,8);along(S,O,8);along(O,N,6);const tail=[];for(let i=1;i<=9;i++)tail.push(i);
  const position=new Float32Array((glow.length+tail.length)*3);glow.forEach((p,i)=>position.set(p,i*3));
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.BufferAttribute(position,3));
  const scale={value:800},bulbs=new T.Points(geometry,new T.ShaderMaterial({uniforms:{uLit:lit,uScale:scale},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:'uniform float uScale;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp(.62*uScale/max(1.,-mv.z),3.,46.);}',
    fragmentShader:'uniform float uLit;void main(){float r=length(gl_PointCoord-.5)*2.,a=pow(max(0.,1.-r),1.7)*uLit;if(a<.003)discard;gl_FragColor=vec4(mix(vec3(1.,.42,.1),vec3(1.,.86,.6),pow(max(0.,1.-r),6.)),a);}'}));
  bulbs.frustumCulled=false;group.add(bulbs);
  const ribbon=new T.BufferGeometry();ribbon.setAttribute('position',new T.BufferAttribute(new Float32Array((tail.length+1)*3),3));
  const line=new T.Line(ribbon,new T.LineBasicMaterial({color:'#6b4a33'}));line.frustumCulled=false;group.add(line);
  const screw=new T.Mesh(new T.PlaneGeometry(.9,.12),new T.MeshBasicMaterial({color:'#e8b04a',side:T.DoubleSide}));screw.position.set(0,.1,.3);screw.visible=false;group.add(screw);
  return {group,lit,screw,
    update(t,pixels){
      scale.value=pixels;for(const [m,c] of paper)m.color.copy(dark).lerp(c,lit.value);screw.rotation.z=t*14;
      tail.forEach((n,i)=>{const p=[Math.sin(t*1.7-n*.55)*.1*n,LOW-n*.46,Math.cos(t*1.3-n*.5)*.06*n];position.set(p,(glow.length+i)*3);ribbon.attributes.position.setXYZ(n,...p);});
      ribbon.attributes.position.setXYZ(0,0,LOW,0);ribbon.attributes.position.needsUpdate=true;geometry.attributes.position.needsUpdate=true;
    },
    dispose(){group.traverse(o=>{o.geometry?.dispose();o.material?.dispose?.();});}};
}

/** Ume's seeds, alight: up in the fire's air, then out over the lake (`drift`, a scene direction). `age`: seconds since the throw. */
export function buildSeeds(fire,drift){
  const seed=new Float32Array(SEEDS*3).map(()=>Math.random()),g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(new Float32Array(SEEDS*3),3));g.setAttribute('aSeed',new T.BufferAttribute(seed,3));
  const uniforms={uAge:{value:0},uScale:{value:800},uFire:{value:new T.Vector3(...fire)},uDrift:{value:drift}};
  const points=new T.Points(g,new T.ShaderMaterial({name:'festival_seeds',uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`uniform float uAge,uScale;uniform vec3 uFire,uDrift;attribute vec3 aSeed;varying float vA;varying float vTint;
      void main(){float t=uAge-aSeed.x*aSeed.x*7.;float on=smoothstep(0.,.5,t);t=max(0.,t);
        float a=aSeed.y*6.2832,r=.25+(.12+aSeed.z*.5)*t*.62;
        vec3 p=uFire+vec3(cos(a+t*.16)*r,1.2+(2.6+aSeed.z*16.)*(1.-exp(-t*.21))+t*.11,sin(a+t*.16)*r);
        p+=uDrift*(t*t*.02/(1.+t*.05))*(.4+aSeed.y);p.x+=sin(t*.8+a*3.)*.35;p.y+=sin(t*.6+a*5.)*.25;
        vec4 mv=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp((.16+.12*aSeed.z)*uScale/max(1.,-mv.z),2.,22.);
        vA=on*(.72+.28*sin(t*(1.+aSeed.y)+a*7.))*(1.-smoothstep(70.,110.,t));vTint=aSeed.y;}`,
    fragmentShader:`varying float vA,vTint;void main(){float r=length(gl_PointCoord-.5)*2.,a=pow(max(0.,1.-r),1.8)*vA;if(a<.003)discard;
      vec3 c=mix(vec3(1.,.4,.09),vec3(1.,.7,.3),vTint);gl_FragColor=vec4(mix(c,vec3(1.,.9,.7),pow(max(0.,1.-r),7.)),a);}`}));
  points.frustumCulled=false;points.visible=false;points.renderOrder=5;points.name='festival_seeds';
  return {points,uniforms,dispose(){g.dispose();points.material.dispose();}};
}

/** Flowers in the snow round `at` ([x, y]), from the seeds Kuri kept back: five petals and a heart on a stem. `clear(x, y)`: is there room. */
export function buildDoorFlowers({at,ground,clear=()=>true,count=54}){
  const petal=new T.CircleGeometry(.05,6);petal.scale(.62,1,1);petal.translate(0,.05,0);
  const parts=[],push=(g,colour,height)=>{const c=new T.Color(colour),n=g.attributes.position.count,a=new Float32Array(n*3);for(let i=0;i<n;i++)c.toArray(a,i*3);g.setAttribute('color',new T.BufferAttribute(a,3));g.translate(0,height,0);parts.push(g.index?g.toNonIndexed():g);};
  for(let i=0;i<5;i++){const g=petal.clone();g.rotateX(-1.05);g.rotateY(i*Math.PI*.4);push(g,'#ffffff',.26);}
  push(new T.SphereGeometry(.022,6,4),'#ffcf4a',.275);push(new T.CylinderGeometry(.007,.009,.27,4),'#5d8a45',.13);
  const joined=new T.BufferGeometry();for(const name of ['position','color'])joined.setAttribute(name,new T.Float32BufferAttribute(parts.flatMap(g=>[...g.attributes[name].array]),3));
  const mesh=new T.InstancedMesh(joined,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}),count),m=new T.Matrix4(),q=new T.Quaternion(),s=new T.Vector3(),p=new T.Vector3(),tint=new T.Color();
  let n=0;for(let i=0;i<count*6&&n<count;i++){
    const a=i*2.39996,r=.9+Math.sqrt(i/(count*2))*3.6,x=at[0]+Math.cos(a)*r,y=at[1]+Math.sin(a)*r,z=ground(x,y);if(!Number.isFinite(z)||!clear(x,y))continue;
    const k=1+.5*Math.sin(i*12.9);m.compose(p.set(x,z,-y),q.setFromEuler(new T.Euler(.14*Math.sin(i*3.1),i*1.7,.14*Math.cos(i*4.7))),s.setScalar(k));
    mesh.setMatrixAt(n,m);mesh.setColorAt(n++,tint.set(['#f2a33a','#e8637a','#b98ae0','#f6d667','#ffffff'][i%5]));
  }
  mesh.count=n;mesh.name='door_flowers';mesh.frustumCulled=false;mesh.visible=false;return mesh;
}

/** {script, rules (festival.json), scene, camera, canvas, navigation, character, folk (its api), buddy (its layer), festival, arena,
 * soundscape, ground(x, y), log, nightfall(): make it night, behind black, firelight(from, gain): warm light from that way, onOver(clear)}: called once it is black; `clear()` puts everything back, behind a cover. */
export function createFestivalEnding({script,rules,scene,camera,canvas,navigation,character,folk,buddy,festival,arena,soundscape,ground,nightfall=async()=>{},firelight=()=>{},onOver,log=console}){
  const [sx,sy]=rules.spot_xy_m,[gx,gy]=rules.decor.gates[0].offset_m,gl=Math.hypot(gx,gy),ox=gx/gl,oy=gy/gl,M=script.marks,world=folk.world;
  const xy=(out,left)=>[sx+out*ox-left*oy,sy+out*oy+left*ox],polar=(deg,r)=>[r*Math.cos(deg*Math.PI/180),r*Math.sin(deg*Math.PI/180)];
  const at=([out,left,up=0],to=new T.Vector3())=>{const [x,y]=xy(out,left);return to.set(x,ground(x,y)+up,-y);},toward=(x,y,tx=sx,ty=sy)=>Math.atan2(ty-y,tx-x);
  const note=(event,data={})=>log.info?.({component:'festival_ending',event,...data});
  const box=Object.assign(document.createElement('div'),{className:'talk-scene',hidden:true});
  box.innerHTML='<div class="bar"></div><div class="bar low"></div><div class="line"><strong></strong><p aria-live="polite"></p><small>E / X to go on · Esc to skip to the morning</small></div><div class="cut"></div>';
  const [words,name,text,cut]=['.line','strong','p','.cut'].map(q=>box.querySelector(q));
  const ask=Object.assign(document.createElement('button'),{type:'button',className:'interact-prompt',hidden:true});document.body.append(box,ask);
  let evening=0,called=-1e9,told=0,play=null,shot=null,beatAt=0,clock=0,pad=false,last=null,post=null,held=null,pose='stand',look=null,gesture=0,closing=false;
  let kite=null,seeds=null,string=null,sword=null,litAt=null,thrown=null,dimAt=null;

  const say=(id,line)=>{const cat=world.cats.find(c=>c.id===id);if(!cat)return;command(world,cat,{verb:'say',text:line.text});if(play)command(world,cat,{verb:'face',at:'player',seconds:12});if(cat.said)cat.said.act=line.act;};
  const cast=()=>Object.entries(M.cats).map(([id,[deg,r]])=>({cat:world.cats.find(c=>c.id===id),at:xy(...polar(deg,r))})).filter(p=>p.cat);
  const headOf=id=>{if(id==='kuri'){const s=buddy.buddy.state;return s&&[s.x,s.y,s.z+1.2];}const c=world.cats.find(c=>c.id===id),s=c?.body.state;return s&&[s.x,s.y,s.z+(c.height_m??1.4)*.84];};
  const kuri=(spot,{face,clip,look,cut=false}={})=>{const [x,y]=xy(...spot);post={x,y,heading:face==='road'?Math.atan2(oy,ox):toward(x,y),clip,look,cut};};

  async function begin(){
    play=createEnding(script,{holdOf});ask.hidden=words.hidden=true;box.hidden=false;navigation.suspend(true);soundscape?.setDialogueActive(true);arena.hush=true;
    const me=navigation.state;soundscape?.toy?.('bell',{x:me.x,y:me.y,z:me.z});character.wake?.();gesture=1.4;note('ending_began');
    await cut.animate([{opacity:0},{opacity:1}],{duration:900,easing:'ease-in',fill:'forwards'}).finished.catch(()=>{});
    held=[];post=null;
    for(const {cat,at:[x,y]} of cast()){held.push([cat,cat.controller]);setController(world,cat,'agent');stageOnFoot(world,cat,{x,y,z:ground(x,y),heading:toward(x,y)});command(world,cat,{verb:'wait',seconds:900});}
    const [x,y]=xy(...M.ronin);navigation.placeOnFoot(x,y,toward(x,y));navigation.suspend(true);kuri(script.gate.post_m,{face:'road',cut:true});gesture=0;
    try{await nightfall();}catch(error){note('ending_nightfall_failed',{message:String(error?.message??error)});}
    play.begin();cut.getAnimations().forEach(a=>a.cancel());cut.animate([{opacity:1},{opacity:0}],{duration:1100,easing:'ease-out'});
  }
  function flash(){cut.classList.remove('go');void cut.offsetWidth;cut.classList.add('go');}
  function film(next){shot={...next,t:0,on:next.subject&&at(next.subject)};}
  /** Close on whoever speaks, over Ronin's shoulder: they talk to him. */
  function close(id){
    const s=(id==='kuri'?buddy.buddy.state:world.cats.find(c=>c.id===id)?.body.state);if(!s)return;
    const me=navigation.state,a=Math.atan2(me.y-s.y,me.x-s.x)+CLOSE.deg*Math.PI/180,x=s.x+Math.cos(a)*CLOSE.r,y=s.y+Math.sin(a)*CLOSE.r,h=headOf(id);
    film({point:new T.Vector3(x,Math.max(ground(x,y)+.5,h[2]-.02),-y),aim:new T.Vector3(h[0],h[2]-.12,-h[1]),fov:CLOSE.fov});
  }
  const cues={
    bell(){},
    dark(){dimAt=clock;soundscape?.toy?.('scatter',{x:sx,y:sy,z:ground(sx,sy)});},
    kite(){
      kite=buildKite();scene.add(kite.group);const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(6),3));
      string=new T.Line(g,new T.LineBasicMaterial({color:'#8d7c68'}));string.frustumCulled=false;scene.add(string);kite.from=clock;
    },
    lit(){litAt=clock;gesture=1.6;kite.screw.visible=true;const [x,y]=xy(...M.ronin);soundscape?.toy?.('whirr',{x,y,z:ground(x,y)});},
    seeds(){
      thrown=clock;gesture=1.6;const [x,y]=xy(0,0),drift=new T.Vector3(...rules.decor.rink.centre_m.slice(0,1),0,-rules.decor.rink.centre_m[1]).normalize();
      seeds=buildSeeds([x,ground(x,y),-y],drift);scene.add(seeds.points);seeds.points.visible=true;soundscape?.toy?.('scatter',{x,y,z:ground(x,y)});arena.play('wish',.22);
    },
    gate(){kuri(M.kuri_dark,{face:'road',cut:true});setTurn(1.5,()=>kuri(M.kuri_dark,{look:seedPoint()}));look='kuri';},
    warm(){kuri(M.kuri_edge,{cut:true});setTurn(.15,()=>kuri(M.kuri,{clip:null}));setTurn(4.6,()=>{const s=buddy.buddy.said;kuri(M.kuri,{clip:s?null:'warm_paws'});});look='kuri';},
    sword(){layDown();film(SHOTS.hilt);setTurn(3.2,()=>{pose='sit';film(SHOTS.sword);});setTurn(4.3,()=>kuri(M.kuri,{clip:'sit',look:swordPoint()}));look='sword';},
    here(){look='kuri';kuri(M.kuri,{clip:'sit'});setTurn(7,()=>{look='fire';kuri(M.kuri,{clip:'sit',look:seedPoint()});});},
  };
  const point=(m,up)=>{const [x,y]=xy(...m);return {x,y,z:ground(x,y)+up};},seedPoint=()=>point([0,3],7),swordPoint=()=>point(M.sword,.1);
  let turns=[];function setTurn(s,run){turns.push({at:beatAt+s,run});}
  /** The sword he carries, out of its place and into the snow: the drawn one, blade out, lying flat. Its light goes out. */
  function layDown(){
    const worn=character.object.getObjectByName('katana.sheathed'),drawn=character.object.getObjectByName('katana');if(!worn||!drawn)return;
    character.object.updateMatrixWorld(true);sword=new T.Group();const copy=drawn.clone(true),glow=[];copy.position.set(0,0,0);copy.quaternion.identity();character.object.getWorldScale(copy.scale);
    // Sheathed, its four sections are folded into the grip: slid out here to where the clip `katana_drawn` has them.
    [.085,.16,.15,.14].forEach((y,i)=>copy.getObjectByName(`blade.${i+1}`).position.set(0,y,0));
    copy.traverse(o=>{o.visible=true;if(o.isMesh&&o.material.name==='glow'){o.material=o.material.clone();glow.push([o.material,o.material.color.clone(),o.material.emissive?.clone()]);}});
    copy.updateMatrixWorld(true);const middle=name=>new T.Box3().setFromObject(copy.getObjectByName(name)).getCenter(new T.Vector3()),butt=middle('katana_pommel'),along=middle('blade.4').sub(butt).normalize();
    const turned=new T.Group();turned.add(copy);turned.quaternion.setFromUnitVectors(along,new T.Vector3(1,0,0));
    // Rolled about its length until it lies flat.
    const lie=turned.quaternion.clone(),roll=new T.Quaternion();let flat=Infinity,best=0;
    for(let i=0;i<24;i++){turned.quaternion.copy(roll.setFromAxisAngle(new T.Vector3(1,0,0),i*Math.PI/12)).multiply(lie);turned.updateMatrixWorld(true);const h=new T.Box3().setFromObject(copy.getObjectByName('blade.2'),true).getSize(new T.Vector3()).y;if(h<flat-1e-4){flat=h;best=i;}}
    turned.quaternion.copy(roll.setFromAxisAngle(new T.Vector3(1,0,0),best*Math.PI/12)).multiply(lie);turned.updateMatrixWorld(true);
    const b=new T.Box3().setFromObject(turned),centre=b.getCenter(new T.Vector3());turned.position.set(-centre.x,-b.min.y-.01,-centre.z);
    sword.add(turned);sword.position.copy(at(M.sword));sword.rotation.y=1.25;scene.add(sword);worn.visible=false;sword.worn=worn;sword.glow=glow;sword.from=clock;
  }
  function ends(){
    if(closing)return;closing=true;note('ending_over',{seconds:Math.round(clock)});
    const veil=cut.animate([{opacity:0},{opacity:1}],{duration:1500,easing:'ease-in',fill:'forwards'});ask.hidden=words.hidden=true;
    const done=async()=>{try{await onOver(clear);}finally{clear();veil.cancel();}};veil.finished.then(done,done);
  }
  function clear(){
    if(!play)return;
    for(const [cat,was] of held??[]){command(world,cat,{verb:'stop'});setController(world,cat,was);}
    if(sword){sword.worn.visible=true;scene.remove(sword);for(const [m] of sword.glow)m.dispose();}
    if(kite){scene.remove(kite.group,string);kite.dispose();string.geometry.dispose();}if(seeds){scene.remove(seeds.points);seeds.dispose();}
    festival.dim(1);arena.hush=false;soundscape?.setDialogueActive(false);navigation.faceToward(null);character.hear(null);
    camera.fov=62;camera.updateProjectionMatrix();box.hidden=ask.hidden=true;navigation.suspend(false);canvas.focus({preventScroll:true});
    held=play=kite=seeds=string=sword=shot=post=look=litAt=thrown=dimAt=null;turns=[];pose='stand';closing=false;evening=told=clock=0;called=-1e9;
  }
  /** Is the bell his to ring now? */
  const offering=s=>!play&&arena.inside&&!arena.busy&&!arena.intro&&called>-1e9&&!!s&&navigation.mode==='walk'&&!navigation.suspended&&Math.hypot(s.x-sx,s.y-sy)<script.call.within_m;
  function press(){if(closing)return true;if(play)return play.press();if(offering(navigation.state)){begin();return true;}return false;}
  function key(e){
    if(e.repeat||document.body.dataset.menu)return;const go=['KeyE','KeyX','Enter'].includes(e.code);
    if(play?(go||e.code==='Escape'):go&&e.code==='KeyE'&&offering(navigation.state)){e.preventDefault();e.stopImmediatePropagation();if(e.code==='Escape')play.skip();else press();}
  }
  addEventListener('keydown',key,true);ask.addEventListener('click',()=>{press();ask.blur();});box.querySelector('.line').addEventListener('click',press);

  const fireDir=new T.Vector3();
  /** Lit from the fire: whoever the shot is on, or, in a wide one, the faces across the fire from the camera. */
  function light(t){
    const f=at([0,0]),on=shot.on??(shot.point?shot.aim:null);
    if(on)fireDir.subVectors(f,on);else fireDir.subVectors(camera.position,f);
    fireDir.y=0;fireDir.normalize();fireDir.y=.2;fireDir.normalize();
    firelight(fireDir,(on?shot.lit??1.8:.65)*(1+Math.sin(t*9.1)*.05+Math.sin(t*14.7+1.3)*.04));
  }
  function draw(dt){
    const px=canvas.height/(2*Math.tan(T.MathUtils.degToRad(camera.fov)/2)),t=clock;
    if(dimAt!==null)festival.dim(1-smooth(0,LIGHTS_OUT_S,t-dimAt));
    if(kite){
      const up=smooth(0,KITE_UP_S,t-kite.from),juno=headOf('juno'),k=at(script.kite_m),from=juno?new T.Vector3(juno[0],juno[2]+.4,-juno[1]):k;
      kite.group.position.lerpVectors(from,k,up);kite.group.position.x+=Math.sin(t*.7)*.5*up;kite.group.position.y+=Math.sin(t*1.1)*.3*up;
      // Its face to the fire and the people under it, leaning back on the wind.
      const f=at([4,-4,1]);kite.group.lookAt(f);kite.group.rotateZ(Math.sin(t*.9)*.12);
      kite.lit.value=litAt===null?0:smooth(.5,2.6,t-litAt);kite.update(t,px);
      if(juno){const p=string.geometry.attributes.position;p.setXYZ(0,juno[0],juno[2]-.35,-juno[1]);p.setXYZ(1,...kite.group.position.toArray());p.needsUpdate=true;}
    }
    if(sword){const k=.12+.88*(1-smooth(.9,2.6,t-sword.from));for(const [m,c,e] of sword.glow){m.color.copy(c).multiplyScalar(k);if(e)m.emissive.copy(e).multiplyScalar(k);}}
    if(seeds){seeds.uniforms.uAge.value=t-thrown;seeds.uniforms.uScale.value=px;}
    // Ronin: on his mark, looking at what matters, or sitting.
    const s=navigation.state,seen=look==='kuri'?(h=>h&&{x:h[0],y:h[1],z:h[2]})(headOf('kuri')):look==='sword'?swordPoint():dimAt!==null&&look!=='fire'?(p=>({x:p.x,y:-p.z,z:p.y}))(kite?kite.group.position:at([0,0,3])):{x:sx,y:sy,z:ground(sx,sy)+1};
    if(gesture>0)gesture-=dt;
    if(pose==='sit'||gesture>0){character.lookAt(seen);character.update(dt,'idle',0,{bodyClip:pose==='sit'?'sit':'present',groundZ:s.z,groundHeight:ground});}
    else navigation.faceToward(look==='kuri'&&play.beat!=='gate'?{x:sx,y:sy,z:seen?.z??s.z+1}:seen??{x:sx,y:sy,z:s.z+1},dt);
    if(pose!=='sit'&&gesture<=0&&look)character.lookAt(seen);
    if(shot){
      shot.t+=dt;if(shot.point){camera.position.copy(shot.point);camera.lookAt(shot.aim);}
      else{const k=smooth(0,1,Math.min(1,shot.t/shot.s)),p=shot.from.map((v,i)=>v+(shot.end[i]-v)*k);at(p,camera.position);camera.lookAt(at(shot.to));}
      if(camera.fov!==shot.fov){camera.fov=shot.fov;camera.updateProjectionMatrix();}camera.updateMatrixWorld();light(t);
    }
  }
  return {
    /** He has the player: no other camera or control runs. */
    get cinematic(){return !!play;},get beat(){return play?.beat??null;},get asking(){return play?.asking??null;},
    /** The bell is offered: E is its, not a neighbour's. */
    get offering(){return offering(navigation.state);},
    /** Where Kuri keeps to (buddy.js `post`), or null. */
    get post(){return post;},press,
    skip(){play?.skip();},
    /** Each frame, after the arena and the folk. */
    update(dt){
      const s=navigation.state,now=!!(navigator.getGamepads?.()??[]).find(Boolean)?.buttons[2]?.pressed,tap=now&&!pad;pad=now;
      if(!arena.inside){if(!play){post=null;evening=told=0;called=-1e9;ask.hidden=true;}if(!play)return;}
      if(play){
        clock+=dt;beatAt+=dt;if(tap&&!closing)press();
        for(const o of play.step(dt)){
          if(o.cue){beatAt=0;turns=[];words.hidden=ask.hidden=true;const next=SHOTS[o.cue];film(next);if(['gate','warm','here'].includes(o.cue))flash();cues[o.cue]();note('ending_beat',{beat:o.cue});}
          if(o.line!==undefined){
            words.hidden=!o.line;last=o.line;
            if(o.line){const {who,text:said}=o.line;name.textContent=who==='kuri'?'Kuri':world.cats.find(c=>c.id===who)?.name??who;text.textContent=said;character.hear(perform(said,o.line));
              if(who==='kuri'){tell(buddy.buddy,o.line);if(post&&post.clip!=='sit')kuri([...localOf(post)],{clip:null,look:post.look});}else{say(who,o.line);if(!SHOTS[play.beat]?.stay)close(who);}}
          }
          if(o.ask){words.hidden=true;ask.textContent=`${o.ask} · E / X`;ask.hidden=false;if(!SHOTS[play.beat]?.stay)film({...SHOTS[play.beat],from:SHOTS[play.beat].end});note('ending_asks',{ask:o.ask});}
          if(o.over)ends();
        }
        for(const t of turns)if(!t.done&&beatAt>=t.at){t.done=true;t.run();}
        draw(dt);
        return;
      }
      if(arena.busy)return;
      post??=(()=>{kuri(script.gate.post_m,{face:'road',cut:true});return post;})();
      if(arena.intro||!s)return;
      evening+=dt;
      // Kuri, as he goes by.
      const [kx,ky]=xy(...script.gate.post_m),b=buddy.buddy;
      if(told<2&&Math.hypot(s.x-kx,s.y-ky)<8&&!b.said&&evening>1.2){tell(b,{text:told?script.gate.later:script.gate.text,act:script.gate.act});told++;}
      const c=script.call,hollis=headOf(c.who);
      if(evening>c.after_s&&evening-called>c.again_s&&hollis&&Math.hypot(hollis[0]-s.x,hollis[1]-s.y)<c.hear_m){called=evening;say(c.who,c);note('bell_called');}
      const on=offering(s);ask.hidden=!on;if(on){const t=`${c.press} · E / X`;if(ask.textContent!==t)ask.textContent=t;if(tap)press();}
    },
    dispose(){removeEventListener('keydown',key,true);if(play)clear();box.remove();ask.remove();},
  };
  function localOf(p){const dx=p.x-sx,dy=p.y-sy;return [dx*ox+dy*oy,-dx*oy+dy*ox];}
}
