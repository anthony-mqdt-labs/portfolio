/** Presentation of the cat folk; their lives run in shared/npc/folk.js.
 * Each cat is its own parsed GLB (skinned meshes cannot share a node tree), a
 * mixer that cross-fades the clip the core names, a blink layer, and while it
 * flies a pooled flight rig. window.tumbler.folk is the agent's door: observe,
 * command and hand-over by cat id, plus the shared event stream.
 */
import {createGaze,boneNamed} from './gaze.js';
import * as T from '../vendor/three.module.min.js';
import {parseGLB,applyImageBytes,buildAssetMeshes} from './glb.js';
import {dressFolk} from './character-surface.js';
import {createFlightRig} from './flight-rig.js';
import {flightFrame,pilotFrame} from '../../../shared/activities/flight.js';
import {tag as tagRules,createFolkWorld,createFolk,stepFolk,observe,command,setController,setDecider,suggest,addThing,setThing,playerSay,FEATURES,VERBS} from '../../../shared/npc/folk.js';
import {features} from '../../../shared/npc/mind.js';
import {DOWN} from '../../../shared/activities/balance.js';
import {createTumbleBody} from './tumble-body.js';
import {act,place,createBoneLayer,pawsUp,crouch} from './tag-moves.js';
import {createFace} from './face.js';
import {createActor} from './acting.js';
import {perform} from '../../../shared/npc/visemes.js';
import {spreadLabels} from './label-spread.js';

const SRGB=Uint8Array.from({length:256},(_,v)=>{const c=v/255;return Math.round(255*(c<=.0031308?c*12.92:1.055*c**(1/2.4)-.055));});
// Under RIG_DETAIL_PX tall on screen (the user's start, 2026-12-14) a flier's wing keeps its last shape and only moves:
// its cloth, lines and harness are not worked out again. RIG_SPAN_M is about a paraglider's span.
const RIG_DETAIL_PX=60,RIG_SPAN_M=11;
const FADE_S=.3,LABEL_M=45,MAX_RIGS=3,DRAW_M=700,PIECE_PX=2,LOCKS_PX=110,WHISKER_PX=60,HEAD_YAW=1.1,HEAD_PITCH=.45,HEAD_TURN=7,EYE_PX=256;
// A cat this near (m) plays its lines with its face; to LABEL_M with its body. HEAR_M: one this near a speaker, and turned to it, listens.
const FACE_M=28,HEAR_M=4.5;
/** How big each cat plays (1: as written). The quiet ones are quiet. */
const ENERGY={tobu:.6,hollis:.85,juno:.85,ume:1.05,pip:1.4,nubs:1.3,bree:1.25,dot:1.25,ash:.6,rowan:.8,sable:.8};

const GUIDE_LIVERY={upper_coral:'#d89b2d',lower_coral:'#f3be53',upper_teal:'#373e89',lower_teal:'#616ac3'};

function basis(frame,out){
  return out.makeBasis(new T.Vector3(frame.left[0],frame.left[2],-frame.left[1]),new T.Vector3(frame.up[0],frame.up[2],-frame.up[1]),
    new T.Vector3(frame.forward[0],frame.forward[2],-frame.forward[1])).setPosition(frame.origin[0],frame.origin[2],-frame.origin[1]);
}

function puppet(asset,model){
  const object=new T.Group();object.name=`folk_${model.id}`;
  // A cat too far off to be drawn needs none of its several hundred bones placed; they are placed afresh the frame it is drawn again.
  object.updateMatrixWorld=function(force){if(this.visible)T.Group.prototype.updateMatrixWorld.call(this,force);};
  const root=buildAssetMeshes(asset);object.add(root);
  if(model.cinematic?.look==='ronin')dressFolk(root);  // before the face: it shares the lips' material
  const face=createFace(root);if(face)face.skin.userData.face=face;  // in the bind pose, before a clip has moved it
  root.traverse(node=>{if(node.isMesh){node.castShadow=false;node.receiveShadow=true;}});
  // Every piece of the model with its size, for drawing a far cat cheaply (see `detail`): a cat is some 80 meshes, a third of them
  // stitching, buttons and eyelashes no wider than a pixel at ten metres.
  root.updateMatrixWorld(true);
  const pieces=[];root.traverse(node=>{if(node.isMesh&&!/\.inside$/.test(node.name))pieces.push({mesh:node,size:new T.Box3().setFromObject(node).getSize(new T.Vector3()).length(),whisker:/whisker/.test(`${node.name} ${node.parent?.name} ${node.material.name}`)});});
  const height=new T.Box3().setFromObject(root).getSize(new T.Vector3()).y;
  let shown=-1;
  const mixer=new T.AnimationMixer(root);
  const actions=Object.fromEntries(asset.animations.map(clip=>[clip.name,mixer.clipAction(clip)]));
  for(const name of model.clips)if(!actions[name])throw new Error(`${model.id} is missing clip ${name}`);
  actions.blink.play();
  let current=null,name=null;
  const gaze=createGaze({head:boneNamed(root,'head')??root.getObjectByName('head'),eyes:['eye.L','eye.R'].map(n=>boneNamed(root,n)).filter(Boolean),headYaw:HEAD_YAW,headPitch:HEAD_PITCH,rate:HEAD_TURN});
  const arms=model.id==='juno'?[[],[]]:null;
  if(arms)root.traverse(bone=>{
    if(!bone.isBone)return;
    const match=/^(upper_arm|forearm)\.([LR])$/.exec(bone.name);
    if(match)arms[match[2]==='L'?0:1].push({bone,base:new T.Quaternion(),range:match[1]==='upper_arm'?.32:.38});
  });
  let posed=false;
  return {object,root,mixer,actions,body:null,face,actor:createActor({energy:ENERGY[model.id]??1,seed:model.id.length+model.id.charCodeAt(0)}),said:null,
    /** Draw only what shows at `px` screen pixels a metre: pieces under PIECE_PX across, whiskers on a cat under WHISKER_PX
     * tall, and the fur's standing locks (cat-fur.js, children named cat_fur) on a cat under LOCKS_PX tall are skipped. */
    detail(px){
      const step=Math.round(Math.log2(Math.max(px,1e-3))*4);if(step===shown)return;shown=step;  // quarter-octave steps: no work while the distance holds
      const tall=height*px;
      for(const {mesh,size,whisker} of pieces){mesh.visible=whisker?tall>=WHISKER_PX:size*px>=PIECE_PX;
        for(const c of mesh.children)if(c.name==='cat_fur')c.visible=tall>=LOCKS_PX;}
    },
    /** The fur was put on again: its new locks follow the current distance. */
    refresh(){shown=-1;},
    /** Clips may not key the head, so a turn from last frame must not carry into this one. */
    restoreHead(){gaze.restore();},
    restoreArms(){
      if(!posed)return;
      for(const side of arms)for(const {bone,base} of side)bone.quaternion.copy(base);
      posed=false;
    },
    poseHandles(left,right){
      if(!arms)return;
      for(const [i,pull] of [left,right].entries())for(const {bone,base,range} of arms[i]){
        base.copy(bone.quaternion);
        bone.rotateX((pull-.45)*range);
      }
      posed=true;
    },
    /** Turn the head, and the eyes for what the head cannot, on top of the clip toward a world point ({x, y, z},
     * Z up), or ease back to the clip (gaze.js). */
    look(target,facing,dt){gaze.apply(target,facing,dt);},
    play(next,speed){
      if(next!==name){
        const action=actions[next]??actions.idle;action.reset().play();
        if(current)current.crossFadeTo(action,FADE_S,false);
        current=action;name=next;
        actions.blink.setEffectiveWeight(next==='nap'?0:1);
      }
      // Planted paws: play a gait at the speed its stride covers the ground.
      const ground=asset.animations.find(c=>c.name===next)?.userData.ground_speed_mps;
      current.timeScale=ground&&speed>.05?Math.max(.5,Math.min(2.2,speed/ground)):1;
    },
    dispose(){root.traverse(n=>{if(n.isMesh){n.geometry.dispose();n.material.dispose();}});}};
}

export async function createFolkLayer({fetchData,worldmap,placement,flightConfig,walkConfig,height,ground,hitTest,gondola=null,balance=null,assets,scene,camera,canvas,decodeImage}){
  const config=await fetchData('shared/npc/folk.json');
  const models=await fetchData(config.models);
  const bytes=await Promise.all(models.models.map(m=>fetchData(`shared/geometry/${m.cinematic?.asset??m.asset}`,false)));
  const parsed=await Promise.all(bytes.map(b=>applyImageBytes(parseGLB(b),decodeImage)));
  const events=[],hear={on:null};  // hear.on: one listener, set by api.listen (main.js)
  const world=createFolkWorld({config,worldmap,placement,flight:flightConfig,walk:walkConfig,height,ground,hitTest,gondola,balance,
    onEvent:e=>{events.push(e);if(events.length>256)events.shift();hear.on?.(e);}});
  const cats=createFolk(world,models,{seed:Math.floor(Math.random()*1e9),aloft:true});
  const byModel=Object.fromEntries(models.models.map(m=>[m.id,m]));
  const group=new T.Group();group.name='cat_folk';scene.add(group);
  const puppets=new Map(cats.map((cat,i)=>{const p=puppet(parsed[i],byModel[cat.id]);group.add(p.object);return [cat.id,p];}));
  // Name and speech labels: plain DOM, only for cats near the camera.
  // Name and speech labels: plain DOM pills, only for cats near the camera; the cat playing tag gets the loud one.
  if(!document.getElementById('folk-label-style')){
    const style=document.createElement('style');style.id='folk-label-style';
    style.textContent=`
.folk-label{position:absolute;left:0;top:0;pointer-events:none;z-index:5;text-align:center;will-change:transform;
  font:600 calc(13px*var(--text,1))/1.25 system-ui,sans-serif;color:#fff;background:rgba(10,14,22,.66);padding:3px 9px;border-radius:11px;
  box-shadow:0 1px 4px #0006;max-width:calc(280px*var(--text,1));white-space:nowrap}
.folk-label .said{display:block;font-weight:500;font-style:italic;white-space:normal;margin-top:2px;color:#f3f0e6}
.folk-label.game{font:800 calc(18px*var(--text,1))/1.2 system-ui,sans-serif;color:#10131a;padding:5px 13px;border:2px solid #fff;border-radius:14px;
  box-shadow:0 0 0 3px var(--tag-glow),0 0 18px var(--tag-glow),0 3px 10px #000a;animation:folk-tag-pulse 1.1s ease-in-out infinite}
.folk-label.game .said{color:#10131a}
.folk-label.game::after{content:'';position:absolute;left:50%;bottom:-9px;margin-left:-7px;border:7px solid transparent;border-bottom:0;border-top-color:#fff}
.folk-label.game.pinned::after{display:none}
.folk-label.game.tired{animation:none;font-size:calc(16px*var(--text,1));border-color:#efeaff}
/* Someone talking to the player: the words are the point, so they are large, upright and on paper. */
.folk-label.talk{font:700 calc(13px*var(--text,1))/1.3 "Avenir Next","Gill Sans",system-ui,sans-serif;color:#26291f;background:#f4f1e4;border:1.5px solid #26291f;
  border-radius:14px;padding:9px 15px 11px;max-width:min(calc(380px*var(--text,1)),80vw);width:max-content;text-align:left;box-shadow:0 5px 18px #0005;animation:none;z-index:8}
.folk-label.talk .arrow:empty{display:none}
.folk-label.talk .said{font:500 calc(18px*var(--text,1))/1.35 "Avenir Next","Gill Sans",system-ui,sans-serif;color:#26291f;margin-top:1px}
.folk-label.talk::after{content:'';position:absolute;left:50%;bottom:-9px;margin-left:-8px;border:8px solid transparent;border-bottom:0;border-top-color:#f4f1e4}
.folk-label.talk.pinned::after{display:none}
:root[data-motion="reduced"] .folk-label.game{animation:none}
@keyframes folk-tag-pulse{0%,100%{filter:brightness(1)}50%{filter:brightness(1.18)}}
.folk-label .arrow{font-size:18px;margin-right:6px;vertical-align:-2px}`;
    document.head.appendChild(style);
  }
  const labels=new Map(cats.map(cat=>{
    const el=document.createElement('div');el.className='folk-label';el.hidden=true;
    const arrow=document.createElement('span'),name=document.createElement('span'),said=document.createElement('span');
    arrow.className='arrow';said.className='said';el.append(arrow,name,said);
    canvas.parentElement.appendChild(el);
    // sx, sy: its place on screen in pixels (null while hidden); top: the eased world point it hangs from.
    return [cat.id,{el,arrow,name,said,sx:null,sy:null,top:null,size:null,look:'',lift:0,away:false}];
  }));
  const rigs=[],flying=new Map(),flightMatrix=new T.Matrix4(),pilotMatrix=new T.Matrix4(),pilotTransform=new T.Matrix4(),v=new T.Vector3(),up=new T.Vector3(0,1,0);

  let guideRig=null;
  const viewFrustum=new T.Frustum(),viewProjection=new T.Matrix4(),flightBounds=new T.Sphere(new T.Vector3(),12),catBounds=new T.Sphere(new T.Vector3(),2.5);

  function rigFor(cat){
    if(flying.has(cat.id))return flying.get(cat.id);
    let rig;
    if(cat.id==='juno'){
      if(!guideRig){guideRig=createFlightRig(assets,flightConfig,{parakiteLivery:GUIDE_LIVERY});group.add(guideRig.group);}
      rig=guideRig;
    }else{
      rig=rigs.find(r=>!r.owner);
      if(!rig&&rigs.length<MAX_RIGS){rig=createFlightRig(assets,flightConfig);rigs.push(rig);group.add(rig.group);}
    }
    if(!rig)return null;  // ponytail: more than MAX_RIGS fliers draw harness-only; raise the cap if the roster grows
    rig.owner=cat.id;rig.group.visible=true;flying.set(cat.id,rig);return rig;
  }
  function releaseRig(cat){const rig=flying.get(cat.id);if(!rig)return;rig.owner=null;rig.shapedMode=null;rig.group.visible=false;flying.delete(cat.id);}

  /** `player` is the player's state on foot ({x, y, speed}) or null; the cats play with it. */
  // Sizes for acting out tag moves (tag-moves.js); the player's from player.json scale.
  const moveInfo={player:{height_m:1.12,hip_m:.45},  // Ronin measured: hips 0.45 m, head bone 0.95 m (review-tag-moves.cjs)
    ...Object.fromEntries(cats.map(c=>[c.id,{height_m:c.height_m??1.4,hip_m:byModel[c.id]?.hip_m??.55}]))};
  const nearestRunner=session=>{const p=world.player;if(!p)return null;let best=null,d=Infinity;
    for(const id of session.cats){const c=cats.find(k=>k.id===id),e=Math.hypot(c.body.state.x-p.x,c.body.state.y-p.y);if(e<d){d=e;best=id;}}return best;};
  // Party flourishes (festival-arena.js): per cat, {kind: 'hop'|'sway'|'cheer', at, dur} on this layer's own clock.
  const flourishes=new Map();let clock=0;
  /** One flourish's lift (m) and bone turns at k (0..1 through it), t seconds in. A hop crouches first, then springs;
   * a cheer is a hop with both paws up; a sway rocks the body side to side with the head leaning against it. */
  function flourish(f,k,t,B,seated){
    const bell=Math.sin(Math.PI*Math.min(1,Math.max(0,k)));
    if(f.kind==='sway'){const env=Math.min(1,k*5,(1-k)*5),w=Math.sin(t*Math.PI*2/1.15)*env;B.spine=[.04*env,0,.22*w];B.head=[-.06*env,0,-.17*w];return 0;}
    const pre=.28,c=k<pre&&!seated?Math.sin(Math.PI*k/pre):0,u=k<pre?0:(k-pre)/(1-pre),h=seated?0:f.kind==='cheer'?.34:.26;  // seated: no spring, paws only
    crouch(B,.7*c);if(f.kind==='cheer')pawsUp(B,Math.min(1,bell*1.6));
    B.spine=[.18*c-.12*Math.sin(Math.PI*u),0,0];B.head=[-.2*Math.sin(Math.PI*u),0,0];
    return h*4*u*(1-u)-.06*c;
  }
  const lineOf=said=>said.line??=perform(said.text,said);
  /** Who is speaking to whom, this frame: each new line goes to its speaker's actor and to those listening. */
  function cast(){
    for(const cat of cats){
      const p=puppets.get(cat.id);if(p.said===cat.said)continue;p.said=cat.said;
      if(!cat.said){p.actor.hush();for(const q of puppets.values())if(q.hears===cat.id){q.actor.hush();q.hears=null;}continue;}
      const s=cat.body.state,start=(cat.said.at??world.time)+(cat.said.lead??0),line=lineOf(cat.said);p.actor.speak(line,start);p.hears=null;
      for(const other of cats){
        const o=other.body.state,q=puppets.get(other.id),d=Math.hypot(o.x-s.x,o.y-s.y);
        if(other===cat||other.said||other.body.mode!=='walk'||d>HEAR_M||other.step?.clip==='nap'||Math.cos(other.body.facing-Math.atan2(s.y-o.y,s.x-o.x))<.3)continue;
        q.actor.hear(line,start);q.hears=cat.id;
      }
    }
  }
  function update(dt,player=null,escort=false,bubble=null){  // bubble: Kuri's words on screen, which the labels keep clear of
    clock+=dt;
    if(!(dt>0))return;
    world.player=player&&{x:player.x,y:player.y,z:player.z,heading:player.heading,speed:player.speed??0};
    stepFolk(world,dt,[camera.position.x,-camera.position.z]);
    // A dev puppet (client/web/tools/camera-hunt.cjs) may then move cats where it wants them, before they are drawn.
    api.drive?.(world,dt);
    cast();
    camera.updateMatrixWorld();
    viewFrustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const pixelsPerMetre=canvas.clientHeight/(2*Math.tan(camera.fov*Math.PI/360));
    const shown=[];  // this frame's labels
    for(const cat of cats){
      const p=puppets.get(cat.id),s=cat.body.state,model=byModel[cat.id];
      let visibleFlight=true;
      if(cat.body.mode==='flight'){
        if(escort&&cat.id!=='juno'){
          flightBounds.center.set(s.x,s.z+3,-s.y);
          visibleFlight=viewFrustum.intersectsSphere(flightBounds);
        }
        const rig=visibleFlight?rigFor(cat):flying.get(cat.id);
        if(rig)rig.group.visible=visibleFlight;
        const coupled=s.coupled&&!s.grounded&&!s.collapsed;
        basis(flightFrame(s,flightConfig),flightMatrix);basis(pilotFrame(s,flightConfig),pilotMatrix);
        p.object.position.setFromMatrixPosition(pilotMatrix);p.object.quaternion.setFromRotationMatrix(pilotMatrix);
        // Seated, the hips ride where the harness attaches.
        p.object.position.addScaledVector(v.copy(up).applyQuaternion(p.object.quaternion),model.flight_attachment.position_m[1]-model.hip_m);
        if(rig&&visibleFlight){
          rig.group.position.setFromMatrixPosition(flightMatrix);
          rig.group.quaternion.setFromRotationMatrix(flightMatrix);
          pilotTransform.copy(flightMatrix).invert().multiply(pilotMatrix);
          const px=RIG_SPAN_M*canvas.clientHeight/(2*Math.tan(camera.fov*Math.PI/360)*Math.max(1,camera.position.distanceTo(rig.group.position)));
          if(px>=RIG_DETAIL_PX||rig.shapedMode!==s.mode||s.launching||s.collapsed||s.grounded){
            rig.update(dt,{...s,harnessed:true},{pilotScale:1,pilotAttachment:[0,model.hip_m+.05,0],pilotTransform:coupled?pilotTransform:undefined});
            rig.shapedMode=s.mode;
          }
        }
      }else{
        releaseRig(cat);
        p.object.position.set(s.x,s.z,-s.y);
        const goal=new T.Quaternion().setFromAxisAngle(up,cat.body.facing+Math.PI/2);
        // Tumbling or rolling down a slope (balance.js), it turns over about its middle.
        // S0 spike (tumble-body.js): with api.tumbleMode 's0' the spring body turns it instead.
        const b=s.balance,over=api.tumbleMode!=='s0'&&b&&['tumble','roll'].includes(b.phase)?b.spin:0;
        if(over){p.object.quaternion.copy(goal).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),over));p.object.position.y+=model.hip_m*(1-Math.cos(over));}
        else p.object.quaternion.slerp(goal,1-Math.exp(-dt*8));
      }
      // Skinned meshes are never frustum-culled (glb.js); a far cat is a speck, and one behind the camera unseen, so skip its draw and its
      // mixer. The sphere is generous: the camera here is last frame's.
      const far=camera.position.distanceTo(p.object.position);catBounds.center.copy(p.object.position);catBounds.center.y+=.6;
      p.object.visible=visibleFlight&&far<DRAW_M&&(api.fullDetail||viewFrustum.intersectsSphere(catBounds));
      if(p.object.visible){
        p.detail(api.fullDetail?1e6:pixelsPerMetre/Math.max(far,.1));
        p.face?.restore();p.layer?.restore();p.restoreHead();p.restoreArms();p.body?.restore();p.play(cat.body.clip,cat.body.clipSpeed);p.mixer.update(dt);
        if(escort&&cat.id==='juno'&&cat.body.mode==='flight'&&!s.grounded)p.poseHandles(s.handleLeft,s.handleRight);
        if(api.tumbleMode==='s0'&&cat.body.mode!=='flight'){
          // ponytail: radius scales balance.json's body_radius_m (0.45) by hip height; Ronin's hips are ~0.5 m.
          p.body??=createTumbleBody(p.root,{radius:.45*model.hip_m/.5});
          const b=s.balance,ph=balance?.config.phases,down=b&&DOWN.has(b.phase);
          p.body.update(dt,down?{...b,progress:b.phase==='trip'?b.t/ph.trip_s:b.phase==='recover'?b.t/ph.recover_s:0}:null,{object:p.object,ground:height});
        }
        const drawnFacing=2*Math.atan2(p.object.quaternion.y,p.object.quaternion.w)-Math.PI/2;
        p.look(cat.body.mode==='walk'&&!DOWN.has(s.balance?.phase)&&camera.position.distanceTo(p.object.position)<LABEL_M?cat.body.look:null,drawnFacing,dt);
        // A tag move acted out (tag-moves.js) over its clip; a cat tuckered out pants where it sits.
        // What it is saying, or being told, played over the clip and the gaze; the head's turn is kept, so it goes on looking at them.
        const play=far<LABEL_M&&!DOWN.has(s.balance?.phase)?p.actor.update(world.time,dt):null;
        if(p.face){const near=play&&far<FACE_M;p.face.set(near?play.face:null);if(near)p.face.turn(play);}
        const pose=act(world.tag?.move,cat.id,moveInfo,height);
        if(pose){place(p.object,pose,model.hip_m);(p.layer??=createBoneLayer(p.root,p.object)).apply(pose.bones);}
        else if(flourishes.has(cat.id)&&cat.body.mode==='walk'){
          const B={},list=flourishes.get(cat.id).filter(f=>clock<f.at+f.dur);let lift=0;
          for(const f of list)if(clock>=f.at)lift+=flourish(f,(clock-f.at)/f.dur,clock-f.at,B,cat.body.clip==='sit');
          if(list.length)flourishes.set(cat.id,list);else flourishes.delete(cat.id);
          p.object.position.y+=lift;if(Object.keys(B).length)(p.layer??=createBoneLayer(p.root,p.object)).apply(B);
        }
        else if(play&&cat.body.mode==='walk')(p.layer??=createBoneLayer(p.root,p.object)).apply(play.bones);
        else if(cat.tuckered&&cat.activity==='rest'&&cat.step?.clip==='sit'){const b=world.time*24;(p.layer??=createBoneLayer(p.root,p.object)).apply({spine:[.09*Math.sin(b),0,0],head:[.07*Math.sin(b+.6),0,0]});}
      }
      const label=labels.get(cat.id),el=label.el,distance=camera.position.distanceTo(p.object.position);
      // The cat playing tag (or on its way to) is always labelled, held at the screen's edge with an arrow when it is
      // out of view, and says who is it: the other player must never be lost.
      // In a game: who is it, who is running, who is on the way; and a cat that has just tuckered out.
      // A game he has left (tag.js leave) is the cats' own: no loud labels for it.
      const session=world.tag?.out?null:world.tag,inGame=session?.cats.includes(cat.id);
      const itNow=session?.it;  // flips when the move has played out (the rules' it)
      const tag=inGame?(itNow===cat.id?'it':'running'):cat.activity==='chase'&&cat.step?.to==='player'?'coming':
        cat.tuckered&&world.time<cat.tuckered.until&&cat.activity==='rest'?'tired':null;
      // Only the one to watch is held at the screen's edge: the cat that is it, or the nearest one when he is.
      const talking=api.speaker===cat.id&&!!cat.said;
      const watch=talking||tag==='it'||tag==='coming'&&!session||tag==='running'&&itNow==='player'&&nearestRunner(session)===cat.id;
      // While one of them speaks to him the others' labels wait: in a crowd they would lie over its words.
      // Hiding (hide.js): no label to give it away through the tree, unless it is saying something.
      if(visibleFlight&&!(cat.hiding&&!cat.said)&&(talking||tag||!api.speaker)&&(tag||distance<LABEL_M||cat.said&&distance<LABEL_M*2)){
        // The anchor over the head is eased in the world (a running cat's stride and bob smoothed away), then projected
        // exactly, so a turning camera never leaves the label behind its cat.
        const top=label.top??=p.object.position.clone();
        if(label.sx===null||top.distanceTo(p.object.position)>4)top.copy(p.object.position);else{const kx=1-Math.exp(-dt*20),ky=1-Math.exp(-dt*6),o=p.object.position;top.set(top.x+(o.x-top.x)*kx,top.y+(o.y-top.y)*ky,top.z+(o.z-top.z)*kx);}
        v.copy(top).setY(top.y+(cat.height_m??1.4)+.3).project(camera);
        let pinned=false;
        if(watch){
          // Behind the camera the projection mirrors: flip it, then pin to the edge.
          if(v.z>1){v.x=-v.x;v.y=-v.y;}
          pinned=v.z>1||Math.abs(v.x)>.9||Math.abs(v.y)>.86;const k=pinned?Math.max(Math.abs(v.x)/.9,Math.abs(v.y)/.86,1):1;
          v.x/=k;v.y/=k;el.hidden=false;
        }else el.hidden=v.z>1;
        const hot=tag==='it'||tag==='coming',colour=hot?'#ffb35c':tag==='tired'?'#c9c2e8':'#9fe6ff';
        el.classList.toggle('talk',talking);el.classList.toggle('game',!!tag&&!talking);el.classList.toggle('pinned',pinned);el.classList.toggle('tired',tag==='tired');
        el.style.background=tag&&!talking?colour:'';el.style.setProperty('--tag-glow',hot?'#ff8a1f99':tag==='tired'?'#8a7fd066':'#3fc7ff99');
        label.arrow.textContent=pinned?(Math.abs(v.x)/.9>Math.abs(v.y)/.86?(v.x>0?'▶':'◀'):(v.y>0?'▲':'▼')):'';
        const metres=Math.round(Math.hypot(s.x-(world.player?.x??s.x),s.y-(world.player?.y??s.y)));
        const doing=tag==='it'?(world.time<(session.count?.until??0)?'it! counting…':'it! run'):tag==='coming'?(session?'coming to join':'coming to play tag'):
          tag==='tired'?(cat.step?.clip==='sit'?'tuckered out · puff… puff…':'tuckered out · zzz'):itNow==='player'?'tag them':'running';
        const name=talking?cat.name:tag?`${cat.name} · ${doing}${tag==='tired'?'':` · ${metres} m`}`:`${cat.name}${cat.activity&&!cat.said&&world.config.activities[cat.activity]?` · ${cat.activity}`:''}`;
        if(label.name.textContent!==name){label.name.textContent=name;label.size=null;}
        const said=cat.said?talking?cat.said.text:`“${cat.said.text}”`:'';if(label.said.textContent!==said){label.said.textContent=said;label.size=null;}
        label.said.hidden=!said;
        const w=canvas.parentElement.clientWidth,h=canvas.parentElement.clientHeight;
        label.sx=(v.x*.5+.5)*w;label.sy=(-v.y*.5+.5)*h;
        // Pinned to the edge, the whole pill stays on screen.
        if(pinned){const hw=el.offsetWidth/2+8,hh=el.offsetHeight/2+8;label.sx=Math.max(hw,Math.min(w-hw,label.sx));label.sy=Math.max(hh,Math.min(h-hh,label.sy));}
        const look=el.className;if(look!==label.look){label.look=look;label.size=null;}
        if(!el.hidden)shown.push({label,distance,pinned,rank:talking||tag?0:said?1:2});
      }else{el.hidden=true;label.sx=null;label.lift=0;label.away=false;}
    }
    // In a crowd: what is said moves up clear of the others, and a bare name with no room waits (label-spread.js).
    shown.sort((a,b)=>a.distance-b.distance);
    // Measured only when the words or the look changed: reading a size makes the browser lay the page out.
    const lifts=spreadLabels([...shown.map(({label:l,pinned,rank})=>{const [w,h]=l.size??=[l.el.offsetWidth,l.el.offsetHeight];return {x:l.sx,y:l.sy+(pinned?h/2:0),w,h,rank,away:l.away||l.lift>0};}),...(bubble?[bubble]:[])]);
    shown.forEach(({label:l,pinned},i)=>{
      l.away=lifts[i]===null;l.el.style.visibility=l.away?'hidden':'';
      l.lift=lifts[i]??0;  // at once: eased, it would lie over the other's words on the way
      l.el.style.transform=`translate3d(${Math.round(l.sx)}px,${Math.round(l.sy-l.lift)}px,0) translate(-50%,${pinned?'-50%':'-100%'})`;
    });
  }

  /** What a cat sees right now, as a PNG data URL, for a vision model. `renderer` is the page's
   * (window.tumbler.renderer). Null if the frame cannot be read back. */
  function see(id,renderer,{size=EYE_PX,fov=70}={}){
    const cat=find(id),p=puppets.get(id),eye=observe(world,cat).eye,target=new T.WebGLRenderTarget(size,size);
    const view=new T.PerspectiveCamera(fov,1,.1,6000),h=eye.heading_deg*Math.PI/180;
    view.position.set(eye.position[0],eye.position[2],-eye.position[1]);view.lookAt(eye.position[0]+Math.cos(h)*10,eye.position[2],-eye.position[1]-Math.sin(h)*10);
    const was=renderer.getRenderTarget(),shown=p.object.visible;p.object.visible=false;
    try{
      renderer.setRenderTarget(target);renderer.render(scene,view);
      const px=new Uint8Array(size*size*4);renderer.readRenderTargetPixels(target,0,0,size,size,px);
      if(!px.some((v,i)=>i%4!==3&&v))return null;
      const out=document.createElement('canvas');out.width=out.height=size;const c=out.getContext('2d'),image=c.createImageData(size,size);
      // A render target holds linear light; the page's colour conversion only happens on screen.
      for(let i=0;i<px.length;i+=4)for(let k=0;k<3;k++)px[i+k]=SRGB[px[i+k]];
      for(let y=0;y<size;y++)image.data.set(px.subarray((size-1-y)*size*4,(size-y)*size*4),y*size*4);
      c.putImageData(image,0,0);return out.toDataURL('image/png');
    }finally{renderer.setRenderTarget(was);p.object.visible=shown;target.dispose();}
  }

  const find=id=>{const cat=cats.find(c=>c.id===id);if(!cat)throw new Error(`No cat ${id}; try ${cats.map(c=>c.id).join(', ')}`);return cat;};
  const api={world,cats,events,verbs:VERBS,
    /** Fur was changed (cat-fur.js): re-choose what far cats draw. */
    refreshDetail(){for(const p of puppets.values())p.refresh();},
    /** A party flourish for cat `id`: 'hop', 'cheer' (a hop, paws up) or 'sway', `delay` s from now, lasting `dur` s. */
    flourish(id,kind,delay=0,dur=kind==='sway'?3:kind==='cheer'?.7:.5){const list=flourishes.get(id)??[];list.push({kind,at:clock+delay,dur});flourishes.set(id,list);},
    /** For timing only: every cat drawn whole, as before far cats were drawn cheaply. */
    fullDetail:false,listen(f){hear.on=f;},get moveInfo(){return moveInfo;},tag:tagRules,tumbleMode:new URLSearchParams(globalThis.location?.search??'').get('tumble')==='s0'?'s0':'s1',
    list:()=>cats.map(c=>({id:c.id,name:c.name,doing:c.activity,mode:c.body.mode,controller:c.controller})),
    observe:id=>observe(world,find(id)),command:(id,cmd)=>command(world,find(id),cmd),
    setController:(id,controller)=>setController(world,find(id),controller),suggest:id=>suggest(world,find(id)),
    /** For a classifier: FEATURES names the vector; setDecider(id or null for all, fn) lets it choose. */
    featureNames:FEATURES,features:id=>features(world,find(id)),setDecider:(id,fn)=>setDecider(world,id===null?null:find(id),fn),
    /** Interactive items, the game's side: place one, change its state, listen with world.onThingChanged. */
    addThing:thing=>addThing(world,thing),setThing:(id,patch)=>setThing(world,id,patch,'player'),
    say:text=>playerSay(world,text),see,drive:null,
    /** The cat in conversation with the player (neighbours.js), whose words get the speech bubble. */
    speaker:null,
    /** A cat noise is heard from `actor` (its movement state) for `seconds`, `delay` s from now: its mouth goes with it. */
    meow(actor,seconds,delay=0){const c=cats.find(c=>c.body.state===actor)??cats.find(c=>Math.hypot(c.body.state.x-actor.x,c.body.state.y-actor.y)<.3);if(c)puppets.get(c.id).actor.meow(world.time+delay,seconds);return !!c;},
    actor:id=>puppets.get(id)?.actor,face:id=>puppets.get(id)?.face,
    /** Move the camera to look at a cat (debug and screenshots). */
    focus(id){const p=puppets.get(id).object.position;camera.position.set(p.x+4,p.y+2.2,p.z+4);camera.lookAt(p.x,p.y+.8,p.z);return p.toArray();}};
  return {group,update,api,dispose(){for(const p of puppets.values())p.dispose();for(const r of rigs)r.dispose();guideRig?.dispose();for(const l of labels.values())l.el.remove();scene.remove(group);}};
}
