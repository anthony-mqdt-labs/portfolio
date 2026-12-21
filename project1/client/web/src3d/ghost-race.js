/** The Ghost Run, shown: the ghost on its unicycle, its sword, the clock, the crowd at the line and the E prompt.
 * The rules, and what the ghost decides, are shared/play/ghost-race.js; this feeds them the rider and shows what came of it.
 */
import * as T from '../vendor/three.module.min.js';
import {createRaceLine,startRace,stepRace,validRun} from '../../../shared/play/ghost-race.js';
import {command,setController,stageOnFoot} from '../../../shared/npc/folk.js';
import {createCharacter} from './character.js';
import {createFreerideRig} from './freeride-rig.js';
import {parseGLB} from './glb.js';
import {buildRaceCourse,clearOf} from './race-course.js';

export const FILES=['shared/play/ghost-race.json','shared/play/ghost-run.json'];
const DETAIL_M=.07,SEEN_M=220,PAW_M=.2;  // along the forearm, where the paw closes
const SAVE_KEY='tumbler.ghost-run',LOAD_M=140,PALE=new T.Color('#a9d8ff'),ANGRY=new T.Color('#ff9a8a');
export const clock=t=>`${Math.floor(t/60)}:${(Math.floor(t*10)/10%60).toFixed(1).padStart(4,'0')}`;
const pick=list=>list[Math.floor(Math.random()*list.length)];

/** The course is part of the world from the start (its rails are in the grind index); the ghost's body loads when he first comes near. */
export async function loadRace(fetchData,worldmap,height,ground,trunks){
  const [config,valley]=await Promise.all(FILES.map(f=>fetchData(f)));
  const line=createRaceLine(worldmap.tracks.find(t=>t.id===config.track));
  return {config,valley,line,height,clear:clearOf(trunks),course:buildRaceCourse(line,config,height,ground,trunks)};
}

/** A see-through double of the player on a see-through unicycle, with a blade that is only there when it wants to be. */
function createGhost({asset,unicycle,wing,characterConfig,freeride,height}){
  // One material for all of it: pale while it is a memory, denser and warmer once it has plans.
  const material=new T.MeshLambertMaterial({color:PALE,emissive:'#3d7fc4',emissiveIntensity:.55,transparent:true,opacity:.4});
  const steel=new T.MeshBasicMaterial({color:'#eafcff',transparent:true,opacity:.95});
  const cat=createCharacter(asset,{...characterConfig,katana:undefined}),rig=createFreerideRig(unicycle,wing,freeride);
  const group=new T.Group();group.name='ghost_rider';group.add(cat.object,rig.group);
  // No fur shells: five see-through coats would only fog it. The eyes are lit, so where it looks can be read.
  const shells=[];cat.object.traverse(n=>{if(/\.fur\d$/.test(n.name))shells.push(n);});for(const n of shells)n.removeFromParent();
  // Nor the small stitching, which a see-through body never shows: each piece is a draw call of its own.
  const small=[];cat.object.traverse(n=>{if(!n.isMesh||n.isSkinnedMesh||/^iris/.test(n.name))return;n.geometry.computeBoundingSphere();if(n.geometry.boundingSphere.radius<DETAIL_M||/^(eyepatch|catchlight|pupil)/.test(n.name))small.push(n);});for(const n of small)n.removeFromParent();cat.object.visible=true;
  for(const root of [cat.object,rig.group])root.traverse(n=>{if(n.isMesh){n.material=/^iris/.test(n.name)?steel:material;n.castShadow=false;n.receiveShadow=false;n.renderOrder=3;}});
  const blade=new T.Mesh(new T.BoxGeometry(.035,1.15,.07).translate(0,.62,0),steel);blade.visible=false;
  let hand=null;cat.model.traverse(n=>{if(n.isBone&&n.name==='forearm.R')hand=n;});hand.add(blade);blade.position.y=PAW_M;
  let draw=0,arms=0,solid=0,fallen=null,fade=0,heading=null;
  return {group,
    update(dt,race,line,config,player){
      const g=race.ghost,at=line.at(g.s,g.o),a=g.act,scale=characterConfig.scale,hunting=g.mode==='hunt',down=g.mode==='down';
      const z=height(at.x,at.y)+g.h,face=at.heading+Math.atan2(g.w,Math.max(3,g.v)),ease=(v,to,rate)=>v+(to-v)*(1-Math.exp(-dt*rate));
      heading=heading===null?face:heading+Math.atan2(Math.sin(face-heading),Math.cos(face-heading))*(1-Math.exp(-dt*10));
      fade=ease(fade,race.phase==='done'?0:1,race.phase==='done'?2:4);solid=ease(solid,hunting||down?1:0,5);
      material.opacity=fade*(.4+.45*solid);material.color.lerpColors(PALE,ANGRY,hunting?solid*.45:0);group.visible=fade>.02&&(!player||Math.hypot(player.x-at.x,player.y-at.y)<SEEN_M);
      // It is drawn for the sword trick as soon as it is picked, so there is time to see it coming.
      draw=ease(draw,hunting&&g.trick==='spokes'?1:0,9);blade.visible=draw>.05;blade.scale.set(1,draw/scale,1);steel.opacity=fade*.95;
      const ahead=line.at(g.s+2),slope=Math.atan2(height(ahead.x,ahead.y)-(z-g.h),2);
      const shown=rig.update(dt,{x:at.x,y:at.y,z,heading,pitch:down?0:slope,lean:-g.w*.09,wheel:g.s/freeride.unicycle.wheel_radius_m,wheelRate:g.v/freeride.unicycle.wheel_radius_m,
        vx:Math.cos(heading)*g.v,vy:Math.sin(heading)*g.v,vz:0,scale,unicycle:true,wing:false,down,height});
      if(down){
        fallen??={t:0,spin:0};fallen.t+=dt;fallen.spin+=dt*Math.min(9,g.v*2);
        const left=g.left,phase=fallen.t<.3?'trip':left<.7?'recover':'tumble';
        cat.object.position.set(at.x,z,-at.y);cat.object.quaternion.setFromAxisAngle(T.Object3D.DEFAULT_UP,heading+Math.PI/2);
        cat.update(dt,'balance',g.v,{balance:{phase,t:fallen.t,spin:fallen.spin,progress:phase==='trip'?fallen.t/.3:1-left/.7,vx:0,vy:0},groundZ:z,groundHeight:height});
        return at;
      }
      fallen=null;
      rig.body.getWorldPosition(cat.object.position);rig.body.getWorldQuaternion(cat.object.quaternion);
      // Arms: cocked on the side it means to hit, then through.
      const want=a?.phase==='windup'?1:a?.phase==='strike'?1:hunting&&g.trick==='spokes'?.55:0;arms=ease(arms,want,a?.phase==='strike'?40:12);
      const side=a?.side??g.side,hit=a?.phase==='strike'||a?.phase==='recover'&&a.t<.25,sword=g.trick==='spokes';
      const aim=sword?hit?[side*.75,-.55,.6]:a?[-.45,.75,-.45]:[-.5,.1,.5]:hit?[side,.1,.25]:[side*.35,.25,-.8],arm=sword||side<0?'R':'L';
      if(arms>.02)cat.pose({[`upper_arm.${arm}`]:{aim,w:arms},[`forearm.${arm}`]:{aim,w:arms}});
      // Its eyes are its own from the moment he is near, whatever the recording says.
      cat.lookAt(player&&Math.hypot(player.x-at.x,player.y-at.y)<config.ghost.near_m*1.6?{x:player.x,y:player.y,z:player.z+1}:null);
      cat.update(dt,'flight',0,{mode:'paraglider',grounded:false,flightAnchor:shown.seat,pedals:shown.pedals});
      return at;
    },
    reset(){fade=0;heading=null;fallen=null;},
    dispose(){group.removeFromParent();rig.dispose();material.dispose();steel.dispose();}};
}

/** `busy()`: something else has the player (a scene, the map, a lesson). `sound` is the soundscape, `notice(text)` the banner, `onFinish({won})` a run ridden to the end. */
export function createGhostRace({race:{config,valley,line,height,clear,course},fetchData,assets,characterConfig,freeride,scene,navigation,folk,sound,notice,busy=()=>false,onFinish=null,log=console}){
  const note=(event,data={},level='info')=>log[level]?.(JSON.stringify({ts:new Date().toISOString(),level,component:'ghost_race',event,session_id:'web',pid:0,...data}));
  const on=(s,o=0)=>{const p=line.at(s,o);return {...p,z:height(p.x,p.y)};},pad=on(config.start_m,-.8),end=on(config.finish_m),near=(p,x,y,r)=>!!p&&Math.hypot(p.x-x,p.y-y)<r;
  let best=null;
  try{const kept=JSON.parse(localStorage.getItem(SAVE_KEY));if(kept&&Number.isFinite(kept.time)&&validRun(kept.run,config))best=kept;else if(kept)note('run_discarded',{reason:'invalid'},'warn');}
  catch(e){note('run_discarded',{reason:e.message},'warn');}
  let race=null,ghost=null,loading=null,rec=null,surprise=0,restart=0,crowd=[],cheer=0,leave=0,clockShown='';
  const el=(tag,cls)=>Object.assign(document.createElement(tag),{className:cls,hidden:true});
  const prompt=el('button','interact-prompt race-prompt');prompt.type='button';prompt.addEventListener('click',()=>{press();prompt.blur();});
  const hud=el('div','race-hud'),time=document.createElement('strong'),gap=document.createElement('span');hud.append(time,gap);document.body.append(prompt,hud);

  /** The body is the player's own asset parsed again (two skeletons cannot share one), and only once he is near the start. */
  function load(){
    loading??=fetchData(`shared/geometry/${characterConfig.asset}`,false).then(bytes=>{
      ghost=createGhost({asset:parseGLB(bytes),unicycle:assets[freeride.unicycle.asset],wing:assets[freeride.wing.asset],characterConfig:{...characterConfig},freeride,height});
      ghost.group.visible=false;scene.add(ghost.group);note('ghost_loaded');
    }).catch(e=>{note('ghost_failed',{message:e.message},'error');loading=null;});
    return loading;
  }
  const atPad=()=>!race&&['walk','unicycle'].includes(navigation.mode)&&!navigation.state?.mode&&near(navigation.state,pad.x,pad.y,config.pad_m)&&!busy();
  const over=()=>race&&(race.phase==='finished'||race.phase==='done');
  const asking=()=>over()||restart>0;

  function start(){
    if(!ghost){load();return;}
    rec=best?.run??valley;race=startRace(config,line,rec,(Math.random()*2**31)|0||1);surprise=restart=leave=0;
    navigation.placeOnUnicycle(pad.x,pad.y,pad.heading);navigation.pinned=true;ghost.reset();gatherCrowd();
    notice(best?`Your best run · ${clock(best.time)}`:'A ghost has already set a time');
    note('race_started',{against:best?'own':'valley'});
  }
  function stop(){navigation.pinned=false;race=null;if(ghost)ghost.group.visible=false;leave=12;}
  /** E, X or the prompt. True if it was used. During a race the first press asks, the second starts over. */
  function press(){
    if(busy())return false;
    if(atPad()){start();return true;}
    if(!race||race.phase==='countdown')return !!race;
    if(asking()){start();return true;}
    restart=3;return true;
  }

  /** The cats who are free come and stand along the run-in. He is a kilometre away, so nobody sees them arrive. */
  function gatherCrowd(){
    if(crowd.length||near(navigation.state,end.x,end.y,120))return;
    const c=config.crowd,free=c.cats.map(id=>folk.api.cats.find(k=>k.id===id)).filter(k=>k&&k.controller==='auto'&&k.body.mode==='walk'&&!k.hiding&&!near(navigation.state,k.body.state.x,k.body.state.y,60)&&!folk.api.world.tag?.cats?.includes(k.id));
    free.forEach((cat,i)=>{
      const s=c.from_m+(c.to_m-c.from_m)*i/Math.max(1,free.length-1),side=i%2?1:-1;
      const spot=[0,.6,1.2].map(d=>line.at(s,side*(c.off_m[0]+(c.off_m[1]-c.off_m[0])*(i*.618%1)+d))).find(p=>clear(p.x,p.y,.5));if(!spot)return;
      setController(folk.api.world,cat,'agent');
      stageOnFoot(folk.api.world,cat,{x:spot.x,y:spot.y,z:height(spot.x,spot.y),heading:spot.heading-side*Math.PI/2});crowd.push(cat);
    });
    note('crowd_gathered',{cats:crowd.length});
  }
  function sendCrowdHome(){for(const cat of crowd)if(cat.controller==='agent'){command(folk.api.world,cat,{verb:'stop'});setController(folk.api.world,cat,'auto');}crowd=[];}
  /** Something happened in front of them: one says what they all think, the rest wave or gasp. */
  function react(kind){
    const p=navigation.state,c=config.crowd,hear=crowd.filter(k=>near(p,k.body.state.x,k.body.state.y,c.hear_m));if(!hear.length)return;
    const gasp=['crash','spokes','shove'].includes(kind),world=folk.api.world;
    const speaker=pick(hear);command(world,speaker,{verb:'say',text:pick(c.lines[kind])});cheer=c.every_s;
    hear.forEach((cat,i)=>{
      if(!gasp)command(world,cat,{verb:'do',activity:'wave'});
      command(world,cat,{verb:'look_at',at:'player',seconds:4});
      if(i<4)sound.meow(cat.body.state,{offset:0,length:gasp?.3:.5,rate:(gasp?1.5:1.1)+i*.13,bend:gasp?[1.2,.8]:[1,1.35],gain:.5,delay:i*.09});
    });
  }

  const says={
    count:e=>{notice(String(e.n));sound.cue('lock');},
    go:()=>{navigation.pinned=false;notice('Go!');sound.toy('bell',pad);},
    ghost_wakes:()=>{sound.cue('latch');},
    windup:e=>{sound.cue(e.kind==='spokes'?'hum':'grunt1');},
    strike:e=>{sound.cue(e.kind==='spokes'?'swish_heavy':'swish');},
    hit:e=>{
      navigation.strike(e);sound.cue('eject');react(e.kind);
      if(!surprise){surprise=1;notice("That isn't supposed to happen");}
      else if(surprise===1&&e.kind==='spokes'){surprise=2;notice('The replay has a sword');}
    },
    crash:()=>{react('crash');sound.meow(navigation.state,{length:.5,rate:1.25,bend:[1.2,.8],gain:.6});},
    ghost_down:()=>{react('ghost_down');sound.meow(on(race.ghost.s,race.ghost.o),{length:.7,rate:.75,bend:[1.3,.7],vibrato:{hz:9,depth:.2},gain:.8});},
    rescue:e=>{const p=on(e.s);navigation.placeOnUnicycle(p.x,p.y,p.heading);},
    ghost_finish:e=>{if(e.first)react('lost');},
    abandoned:()=>notice('The ghost rides on without you'),
    finish:e=>{
      onFinish?.({won:e.won});sound.toy('bell',end);const beaten=!best||e.time<best.time;
      notice(e.won?`You beat your ghost · ${clock(e.time)}`:`The ghost won. It was only a replay. · ${clock(e.time)}`);react(e.won?'won':'lost');
      if(beaten){best={time:e.time,run:race.record};try{localStorage.setItem(SAVE_KEY,JSON.stringify(best));note('run_saved',{time_s:+e.time.toFixed(2)});}catch(err){note('run_save_failed',{message:err.message},'error');}}
    },
  };

  return {press,get active(){return !!race;},get near(){return !!race||atPad();},get state(){return race;},get best(){return best;},
    update(dt){
      if(!(dt>0))return;
      const p=navigation.state;restart=Math.max(0,restart-dt);
      if(!ghost&&!loading&&near(p,pad.x,pad.y,LOAD_M))load();
      if(race){
        const riding=navigation.mode==='unicycle',floor=p?height(p.x,p.y):0;
        const events=p?stepRace(race,{x:p.x,y:p.y,height:p.z-floor,vx:p.vx??0,vy:p.vy??0,grounded:p.grounded!==false,down:!!p.tumble,riding},dt,config,line,rec):[];
        for(const e of events){if(!['count','strike','windup'].includes(e.type))note(e.type,{s:Math.round(race.player.s),t:+race.t.toFixed(1),kind:e.kind,why:e.why,time:e.time});says[e.type]?.(e);}
        ghost.update(dt,race,line,config,p);
        // Coming down the run-in there is always something to shout.
        if((cheer-=dt)<=0&&race.phase==='racing'&&race.player.s>config.crowd.from_m-40)react('coming');
        if(race.phase==='done'&&!near(p,end.x,end.y,25)||race.phase==='done'&&!ghost.group.visible&&navigation.mode!=='unicycle')stop();
      }else if(crowd.length&&((leave-=dt)<=0||!near(p,end.x,end.y,90)))sendCrowdHome();
      const ask=atPad()?ghost?best?'Race your ghost':'Race the ghost':null:race&&asking()?over()?'Race again':'Start over?':null;
      prompt.hidden=!ask||busy();if(ask&&prompt.dataset.text!==ask){prompt.dataset.text=ask;prompt.textContent=`${ask} · E / X`;}
      hud.hidden=!race||race.phase!=='racing'||busy();
      if(!hud.hidden){
        const t=clock(race.t);if(t!==clockShown){clockShown=t;time.textContent=t;
          const d=Math.round(race.ghost.s-race.player.s);gap.textContent=Math.abs(d)<3?'Ghost beside you':`Ghost ${Math.abs(d)} m ${d>0?'ahead':'behind'}`;}
      }
    },
    dispose(){sendCrowdHome();prompt.remove();hud.remove();ghost?.dispose();course.group.removeFromParent();}};
}
