/** Presentation of the shared Ronin puppet; movement stays in shared/activities/. */
import {createWallPose} from './wall-pose.js';
import {createGaze,boneNamed} from './gaze.js';
import {createBoneLayer} from './tag-moves.js';
import {createFace} from './face.js';
import {createActor} from './acting.js';
import {diverTurns,pathPitch} from './diver.js';
import * as T from '../vendor/three.module.min.js';
import { buildAssetMeshes } from './glb.js';
import { installCharacterSurfaces } from './character-surface.js';
import { trunkRadiusAt } from '../../../shared/activities/climb.js';
import { gaitFor } from '../../../shared/activities/walk.js';
import { chooseCut,actionExpression } from '../../../shared/activities/combat.js';
import { createKatanaFx } from './katana-fx.js';
import { createTumbleBody, createGauge } from './tumble-body.js';
// fall_tumble (author_moves.py) keys the hips' pitch at frames 2, 10, 18: 20°, 360°, 720°, tucked between.
const TUMBLE_FRAMES=20,tumbleFrame=spin=>{const a=20+(((spin*180/Math.PI-20)%360)+360)%360;return a<=360?2+(a-20)/340*8:10+(a-360)/360*8;};
const PAW_RADIUS=.05,FOOT_REACH_M=.2,PLANTED_M=.03,BODY_RISE_S=.07,BODY_DROP_S=.006,FLIP_PIVOT_M=.85,PRONE_PIVOT_M=.55,FLIP_START=.42,FLIP_END=.85,ROLL_PIVOT_M=.42,ROLL_START=.12,ROLL_END=.78,STRETCH=.1,SQUASH=.16;

export function createCharacter(asset, config) {
  const object = new T.Group();
  object.name = 'player_cat_ronin';
  const model = buildAssetMeshes(asset);
  const textures=new Set(),skeletons=new Set(),geometries=new Set();
  // His face (face.js), cut before the fur shells are made over it; and the actor that plays it (acting.js), on his own clock.
  const visage=createFace(model),actor=createActor({energy:.9,seed:3});if(visage)visage.skin.userData.face=visage;
  model.traverse(node=>{if(node.isMesh){geometries.add(node.geometry);if(node.material.map)textures.add(node.material.map);if(node.isSkinnedMesh)skeletons.add(node.skeleton);}});
  model.scale.setScalar(config.scale);
  model.position.y = -config.sole_y_m * config.scale;
  object.add(model);
  // Small procedural layers over the authored clips, used by the insect visits (insect-visits.js):
  // a shooing wave of the right arm, and a nod of the head toward something on his nose.
  const gestureBones={arm:model.getObjectByName('upper_arm.R'),fore:model.getObjectByName('forearm.R'),head:model.getObjectByName('head')};
  const gesture={shoo:0,wave:0,nod:0,armE:[-2.85,0,-.35],foreE:[0,0,0],flickE:[.45,0,0]},gestureQ=new T.Quaternion(),gestureE=new T.Euler();
  const NOSE_LOCAL=new T.Vector3(0,.2,.3),TOP_LOCAL=new T.Vector3(0,.59,.02);  // head-bone space, metres
  // A clip need not key these bones, in which case last frame's offset would still be on them and compound:
  // each bone's pre-gesture rotation is kept and put back before the mixer runs.
  // His head and eye on someone he is talking to (lookAt): the head turns as far as it can, the eye the rest.
  const gaze=createGaze({head:boneNamed(model,'head'),eyes:['eye.L','eye.R'].map(n=>boneNamed(model,n)).filter(Boolean),headYaw:1,headPitch:.4});
  let lookTarget=null;
  // Extra bone turns for one frame at a time (a tag move acted out: tag-moves.js), laid on last and undone first.
  const extraLayer=createBoneLayer(model,object);let extraTurns=null;
  const playLayer=createBoneLayer(model,object);
  // Diving and swimming under water (diver.js), about his own body, however it is pitched. `prone` 0..1: how far he is in it.
  const diveLayer=createBoneLayer(model,model);let prone=0,stroke=0,carrying=null,divePhase='swim';
  const gestureBase=new Map();
  function restoreGesture(){for(const [bone,q] of gestureBase)bone.quaternion.copy(q);gestureBase.clear();}
  function applyGesture(){
    const {arm,fore,head}=gestureBones;
    for(const bone of [arm,fore,head])if(bone&&(gesture.shoo>.001||gesture.nod>.001))gestureBase.set(bone,bone.quaternion.clone());
    if(gesture.shoo>.001&&arm&&fore){
      // A quick raise and one clear brush beside the head; the bee leaves on that brush.
      const w=gesture.shoo,flick=Math.sin(Math.max(0,gesture.wave-.42)*10)*w;
      const [ax,ay,az]=gesture.armE,[bx,by,bz]=gesture.foreE,[fx,fy,fz]=gesture.flickE;
      arm.quaternion.premultiply(gestureQ.setFromEuler(gestureE.set(ax*w,ay*w,az*w)));
      fore.quaternion.premultiply(gestureQ.setFromEuler(gestureE.set(bx*w+fx*flick,by*w+fy*flick,bz*w+fz*flick)));
    }
    if(gesture.nod>.001&&head)head.quaternion.premultiply(gestureQ.setFromEuler(gestureE.set(.42*gesture.nod,0,0)));
  }
  const flightBone=config.flight_attachment&&model.getObjectByName(config.flight_attachment.bone);
  if(config.flight_attachment&&!flightBone)throw new Error(`Ronin is missing attachment bone ${config.flight_attachment.bone}`);
  const attachmentPoint=new T.Vector3(),attachmentTarget=new T.Vector3();
  object.visible = false;
  // The original site's buffalo-check shirt is a shader. Recreate the check
  // with a tiny local texture using the existing WebGL toon material.
  const pixels = new Uint8Array([149, 42, 39, 255, 83, 27, 28, 255, 83, 27, 28, 255, 43, 19, 22, 255]);
  const plaid = new T.DataTexture(pixels, 2, 2);
  plaid.colorSpace = T.SRGBColorSpace;
  plaid.wrapS = plaid.wrapT = T.RepeatWrapping;
  plaid.repeat.set(7, 5);
  plaid.magFilter = T.NearestFilter;
  plaid.needsUpdate = true;
  model.traverse(node => {
    if (!node.isMesh) return;
    // World sun shadows are cached across 80 m moves. His own moving
    // shadow (actor-shadow.js) avoids leaving a frozen Ronin silhouette behind.
    node.castShadow = false;
    node.receiveShadow = true;
    if (node.material.name === 'flannel' && !node.material.map) { node.material.color.set('#ffffff'); node.material.map = plaid; }
  });
  const surfaces=installCharacterSurfaces(model,config.face);
  const mixer = new T.AnimationMixer(model);
  const actions = Object.fromEntries(asset.animations.map(clip => [clip.name, mixer.clipAction(clip)]));
  // New optional actions fall back on older studio models.
  config={...config,jump_clips:{...config.jump_clips,...(config.jump_clips?.wall&&!actions[config.jump_clips.wall]?{wall:config.jump_clips.push??config.jump_clips.leap??config.jump_clips.hop}:{})},slide_clip:actions[config.slide_clip]?config.slide_clip:null};
  for (const name of Object.values(config.clips)) if (!actions[name]) throw new Error(`Ronin is missing clip ${name}`);
  for (const name of Object.values(config.jump_clips??{})) if (!actions[name]) throw new Error(`Ronin is missing jump clip ${name}`);
  const feet=[],paws={},bodyMeshes=[];model.traverse(node=>{if(node.isMesh&&!node.isSkinnedMesh&&node.geometry.boundingBox||node.isSkinnedMesh&&!/^cat_tail|\.fur\d/.test(node.name))bodyMeshes.push(node);});model.traverse(node=>{if(node.isMesh&&/^foot\./.test(node.parent?.name??''))feet.push(node);if(node.isMesh&&/^paw\./.test(node.parent?.name??''))paws[node.parent.name]=node;});
  const footBox=new T.Box3(),meshBox=new T.Box3();let lastJump=0,bodyLift=0,bodyWorld=null,footContacts=[];
  // S0 spike (throwaway, docs/design/S0-TUMBLE-SPIKE.md): 's1' scrubs the clips as S1 built
  // them, 's0' lays a spring body over them while he is down. ?tumble=s0, or api.spike.mode.
  // ponytail: radius is balance.json's body_radius_m, copied; pass it in if the spike survives.
  const tumbleBody=createTumbleBody(model,{radius:.45}),gauge=createGauge(model);
  // Tuck and tumble's physical body is on by default (2026-11-07); ?tumble=s1 shows the scrubbed clips.
  const spike={mode:new URLSearchParams(globalThis.location?.search??'').get('tumble')==='s1'?'s1':'s0',trace:null,body:tumbleBody};
  // Legs for foot planting: hip (thigh), knee (shin), ankle (heel) and the foot meshes.
  const legs=['L','R'].map(side=>({thigh:model.getObjectByName('thigh.'+side),shin:model.getObjectByName('shin.'+side),heel:model.getObjectByName('heel.'+side),
    meshes:feet.filter(mesh=>mesh.parent.name==='foot.'+side)})).filter(leg=>leg.thigh&&leg.shin&&leg.heel&&leg.meshes.length);
  // Leg rotations as the clip left them, put back before the mixer runs so IK
  // never accumulates on a channel the playing clip does not animate.
  const legPose=[];
  const v=()=>new T.Vector3(),q=()=>new T.Quaternion();let acting=false;
  /** Turn a bone by a world-space rotation. */
  function turnWorld(bone,rotation){
    const parent=bone.parent.getWorldQuaternion(q()).invert(),world=bone.getWorldQuaternion(q());
    bone.quaternion.copy(parent.multiply(rotation).multiply(world));bone.updateWorldMatrix(false,true);
  }
  /** Raise this leg's ankle `rise` metres (world up) with two-bone IK: bend the
   * knee in the plane it already bends in, swing the thigh onto the target and
   * keep the foot's world orientation, so the paw stays as level as the clip had it. */
  function raiseFoot(leg,rise){const ankle=leg.heel.getWorldPosition(v());reachFoot(leg,ankle.setY(ankle.y+rise));}
  /** Put this leg's ankle on a world-space target (or as near as the leg reaches): the same
   * two-bone solve, for a paw on a pedal as for a paw on a higher floor. `crouch`: from a standing clip, whose
   * near-straight legs lean a hair backward at the knee, bend it forward all the same. */
  function reachFoot(leg,target,crouch=false){
    for(const bone of [leg.thigh,leg.shin,leg.heel])legPose.push([bone,bone.quaternion.clone()]);
    const hip=leg.thigh.getWorldPosition(v()),knee=leg.shin.getWorldPosition(v()),ankle=leg.heel.getWorldPosition(v());
    const shinBefore=leg.shin.getWorldQuaternion(q());target=target.clone();
    const upper=knee.clone().sub(hip),lower=ankle.clone().sub(knee),a=upper.length(),b=lower.length();
    const reach=Math.max(Math.abs(a-b)+1e-3,Math.min(a+b-1e-4,target.distanceTo(hip)));
    let axis=v().crossVectors(upper,lower),bent0=upper.angleTo(lower);
    if(crouch){const forward=v().set(0,0,1).transformDirection(model.matrixWorld).cross(upper).normalize();if(axis.dot(forward)<0)bent0=-bent0;axis=forward;}
    const bend=Math.acos(Math.max(-1,Math.min(1,(reach*reach-a*a-b*b)/(2*a*b))))-bent0;
    // A straight leg bends its knee forward (+Z in the model is his front).
    if(axis.lengthSq()<1e-10)axis.crossVectors(v().set(0,0,1).transformDirection(model.matrixWorld),upper);
    turnWorld(leg.shin,q().setFromAxisAngle(axis.normalize(),bend));
    const bent=leg.heel.getWorldPosition(v()).sub(hip).normalize();
    turnWorld(leg.thigh,q().setFromUnitVectors(bent,target.sub(hip).normalize()));
    // Undo the shin's turn at the ankle (relative, so decomposition error cancels).
    leg.heel.quaternion.premultiply(leg.shin.getWorldQuaternion(q()).invert().multiply(shinBefore));leg.heel.updateWorldMatrix(false,true);
  }
  const wallPose=createWallPose(model,{turnWorld,reachFoot,legs,keep:bone=>legPose.push([bone,bone.quaternion.clone()])});
  let current = null, clipName = null,lean=0,barkFit=0,swimShot=null,swimShotLeft=0,pitch=0,idleTime=0,pivotClip=null,pivotLeft=0,tailAction=null,tailName=null,tailCategory=null,tailTime=0,tailIndex=0,lastPose=null,landedTime=0,blinkTime=3.7,elapsed=0,eyePoseAction=null,eyePoseTime=0;
  for(const names of Object.values(config.tail_clips??{}))for(const name of names)if(!actions[name])throw new Error(`Ronin is missing tail clip ${name}`);
  for(const name of [config.landing?.heavy,config.landing?.roll,config.pivot?.left,config.pivot?.right,...(config.idle_sequence??[]).flatMap(step=>[step.clip,step.eye_pose?.clip]),...Object.values(config.climb_clips??{}),...Object.values(config.fall_clips??{}),...Object.values(config.swim_clips??{}),config.slide_clip])
    if(name&&!actions[name])throw new Error(`Ronin is missing clip ${name}`);
  // Idle extras: after `after_s` seconds standing, play the clip once, or keep
  // it (`hold`) until he moves. The latest step that is due wins.
  /** The climbing clip for this moment on the trunk; null when the contract names none. */
  function climbClip(climb={}){
    const clips=config.climb_clips;if(!clips)return null;
    if(['mount','grip','perch'].includes(climb.climbPhase))return clips[climb.climbPhase];
    return Math.abs(climb.vz??0)>=Math.abs(climb.around??0)?(climb.vz>0?clips.up:clips.down):(climb.around>0?clips.around_right:clips.around_left);
  }
  /** The swimming clip for this phase; wading walks. Null when the contract names none. */
  function swimClip(swim={}){
    if(!config.swim_clips)return null;
    return swim.swimPhase==='wade'?config.clips.stroll??config.clips.walk:config.swim_clips[swim.swimPhase]??config.swim_clips.tread;
  }
  function idleExtra(){
    const step=(config.idle_sequence??[]).findLast(step=>idleTime>=step.after_s);
    return step&&(step.hold||idleTime<step.after_s+actions[step.clip].getClip().duration)?step.clip:null;
  }
  // Katana layer: holstered/drawn loops and the draw/sheathe transitions. It is
  // the only layer that moves the katana bones, and while the blade is out it
  // outweighs the body clip on the arm it authors. Cues ride in the clip.
  // Drawn, a run swaps in the two-handed trailing stance. A fresh attack
  // chooses a cut from the live pose. Both own every bone they author
  // (attack_weight): a two-handed grip cannot share an arm with the body's swing.
  // The run stance and attacks are newer than some models (the original Cat
  // Ronin): a model without those clips keeps the four it has and cannot strike.
  const katana=config.katana&&{...config.katana,run:actions[config.katana.run]?config.katana.run:null,attacks:(config.katana.attacks??[]).filter(name=>actions[name])};
  let katanaState=null,katanaAction=null,cueIndex=0,hitStop=0,shake=0,pendingAttack=false,chargeHeld=false,pendingCharge=false,chargeActive=false,bridge=null,lastSpeed=0,bladeSide=0,bladeVelocity=0;
  if(katana)for(const state of ['holstered','draw','drawn','sheathe'])if(!actions[katana[state]])throw new Error(`Ronin is missing katana clip ${katana[state]}`);
  const fx=katana?createKatanaFx(object,model,config.scale):null;
  const grounded=pose=>['idle','stroll','walk','run'].includes(pose);
  const canAttack=pose=>grounded(pose)||pose==='jump';
  const expressionNodes=['lid.L','lid_lower.L','ear.L','ear.R','eye.L'].map(n=>model.getObjectByName(n));
  const expressionBase=new Map(),face={lid:0,lower:0,ear:0,eye:0};let expression='relaxed';
  const bridgeBones=[];model.traverse(n=>{if(n.isBone)bridgeBones.push(n);});
  // The bridge starts from each bone's animated pose, under this frame's overlays (leg reach, gesture,
  // expression), which are restored and reapplied every frame. Capturing them instead bakes them in:
  // each new swing then added the attack face's ear tilt again, until the ears folded under the beanie.
  function basePose(b){return legPose.find(([bone])=>bone===b)?.[1]??gestureBase.get(b)??expressionBase.get(b)??b.quaternion;}
  function captureBridge(){bridge={time:0,poses:bridgeBones.map(b=>({b,q:basePose(b).clone(),p:b.position.clone()}))};}
  // Airborne sword cuts only own the upper body. The ballistic jump retains
  // its legs and root; no authored jump may overwrite the physical arc.
  if(katana){
    for(const name of [...katana.attacks,katana.charge].filter(Boolean)){
      if(!actions[name])continue;
      const source=actions[name].getClip(),upper=source.clone();upper.name=name+'_air';
      upper.tracks=upper.tracks.filter(t=>!/^(root|hips|thigh\.|shin\.|heel\.)/.test(t.name));
      actions[upper.name]=mixer.clipAction(upper);
    }
  }
  function startAttack(charged=false){
    if(!katana||!canAttack(lastPose))return;
    wake();
    let name=katana.charge;
    if(!charged){
      object.updateWorldMatrix(true,true);
      const tip=model.getObjectByName('blade.4');
      const local=tip?model.worldToLocal(tip.getWorldPosition(v())):v();
      const cut=chooseCut({side:local.x,lateralSpeed:bladeVelocity});
      name=katana.attacks[cut==='backhand'?1:0]??katana.attacks[0];
    }
    if(!name||!actions[name])return;
    if((lastPose==='jump'||(!charged&&lastSpeed>.5))&&actions[name+'_air'])name+='_air';
    captureBridge();
    // Retiring all prior attack weights prevents rapid input accumulating layers.
    if(katanaState==='attack')katanaAction.stop();
    playKatana('attack',0,name);chargeActive=charged;
    if(!charged&&bridge)katanaAction.time=.08;
  }
  function playKatana(state,fade,clip=katana[state]){
    const next=actions[clip].reset().setEffectiveWeight(state==='holstered'?1:state==='attack'||state==='run'?katana.attack_weight??katana.arm_weight:katana.arm_weight);
    if(['draw','sheathe','attack'].includes(state)){next.setLoop(T.LoopOnce,1);next.clampWhenFinished=true;}
    if(fade)next.fadeIn(fade);next.play();
    if(katanaAction&&katanaAction!==next)fade?katanaAction.fadeOut(fade):katanaAction.stop();
    katanaAction=next;katanaState=state;cueIndex=0;
    if(state!=='attack')chargeActive=false;
    if(['holstered','sheathe'].includes(state)){pendingAttack=false;pendingCharge=false;}
  }
  /** A clip cue: the effects and the hit-stop/shake it calls for, then the client's sound. */
  function cue(name){
    const landed=katanaState==='attack'&&name===(chargeActive?'impact':'swish')&&api.onStrike?.(chargeActive);
    if(landed){hitStop=.056;shake=.105;}
    if(name==='impact'&&!grounded(lastPose))name='swish_heavy';
    fx?.cue(name);
    if(name==='impact'){hitStop=.11;shake=.2;}
    else if(name==='swish_heavy')shake=Math.max(shake,.05);
    // The shared hum also marks the cleave; only the draw's final extension
    // gets the remaining ring in this client's mix. Visual events stay intact.
    api.onCue?.(name==='hum'&&katanaState==='draw'?'extend_complete':name);
  }
  if(katana)playKatana('holstered',0);
  /** Presentation size only: movement, jumps and collision stay the shared full size. */
  function setScale(value) {
    config.scale = value;
    model.scale.setScalar(value);
    model.position.y = -config.sole_y_m * value;
  }
  function update(dt, pose, speed = 0, context = {}) {
    tumbleBody.restore();
    lastSpeed=speed;
    // context.dive {phase:'air'|'plunge', vx, vy, vz, speed, height_m}: falling head first over deep water, or still carried by the fall under it.
    const swimming=pose==='swim'?context.swim:null,dive=context.dive??(swimming?.plunge?{...swimming,phase:'plunge'}:null),under=!dive&&['dive','hover'].includes(swimming?.swimPhase),jump=dive?null:context.jump;
    const dodging=context.slide?.dodging;
    const sliding=(context.slide?.sliding||dodging)&&config.slide_clip;
    // A big drop lands in a deep crouch over the (longer) shared landing phase.
    const heavy=jump?.jumpPhase==='landing'&&config.landing&&jump.landingSpeed>config.landing.heavy_mps;
    // Bounce and tumble after a high fall play their own clips when the contract names them.
    const fall=['bounce','tumble'].includes(jump?.jumpPhase)&&config.fall_clips?.[jump.jumpPhase];
    // Landing variants: a heavy landing at speed rolls forward out of it; an
    // ordinary one on the move runs straight out in the gait for his speed.
    const roll=heavy&&config.landing.roll&&speed>config.landing.roll_min_mps;
    const runOut=jump?.jumpPhase==='landing'&&!heavy&&speed>(config.walk.stroll_mps??1.6);
    const authoredJump=!jump||runOut?null:(fall||(heavy?(roll?config.landing.roll:config.landing.heavy):config.jump_clips?.[jump.jumpStyle]??config.jump_clips?.hop));
    idleTime=pose==='idle'&&!context.grounded&&!context.bodyClip?idleTime+dt:0;
    // A sharp turn from near standstill steps round: context.facing is the signed
    // angle (rad, positive left) from where the model faces to where it travels.
    pivotLeft-=dt;
    if(config.pivot&&pivotLeft<=0&&speed<1.5&&['idle','stroll','walk'].includes(pose)&&Math.abs(context.facing??0)>config.pivot.min_rad){
      pivotClip=context.facing>0?config.pivot.left:config.pivot.right;pivotLeft=actions[pivotClip].getClip().duration;actions[pivotClip].reset();
    }
    const pivoting=pivotLeft>0&&!jump;
    // Into and out of the water: a one-off wade-in or scramble-out before the next loop.
    const swims=config.swim_clips;swimShotLeft-=dt;
    if(dive||prone>.5)swimShotLeft=0;  // he went in head first: no wading in
    else if(swims&&(pose==='swim')!==(lastPose==='swim')&&lastPose!==null){swimShot=pose==='swim'?swims.enter:swims.exit;swimShotLeft=actions[swimShot].getClip().duration;actions[swimShot].reset();}
    const shot=swimShotLeft>0?swimShot:null;
    // context.bodyClip / context.tailClip audition a named clip on that layer (studio).
    // Down on the slope (shared/activities/balance.js): authored clips scrubbed by the
    // core's own phase progress and spin, never played on a clock. The tumble clip
    // turns the hips about a tuck, so the spin rate is the slope's, not the clip's.
    const bal=context.balance,down=pose==='balance'&&bal;
    const balanceClip=!down?null:bal.phase==='trip'?config.fall_clips?.bounce:['tumble','roll','tuck'].includes(bal.phase)?config.fall_clips?.tumble
      :bal.phase==='slide'?(config.idle_sequence??[]).find(step=>step.hold)?.clip:config.landing?.heavy;
    const name = context.bodyClip??(dive?config.swim_clips?.dive:null)??balanceClip??(sliding?config.slide_clip:null)??shot??authoredJump??(pivoting?pivotClip:null)??(pose==='idle'?idleExtra():null)??(pose==='climb'?climbClip(context.climb):null)??(pose==='swim'?swimClip(context.swim):null)??config.clips[runOut?gaitFor(speed,config.walk,config.clips):['jump','climb','swim'].includes(pose)?'idle':pose];
    const action = actions[name];
    if (!action) throw new Error(`Unknown Ronin pose ${pose}`);
    if (action !== current) {
      const sittingTransition = current && [name, clipName].some(
        clip => config.idle_sequence?.some(step => step.hold && step.clip === clip),
      );
      const startingGait = lastPose === 'idle' && !context.mode && !context.bodyClip
        && ['stroll', 'walk', 'run'].includes(pose) && name === config.clips[pose];
      let fade = .18;
      if (context.bodyTime !== undefined) fade = 0;
      else if (sittingTransition) fade = .5;
      else if (pivoting || authoredJump) fade = .08;
      else if (startingGait) {
        // The mixer advances by dt before this pose is drawn. Aim for half
        // weight on the first slow frame while keeping a blend on fast frames.
        fade = Math.min(.1, Math.max(.06, 2 * dt));
      }
      action.reset().play();
      if(fade)action.fadeIn(fade);
      if(pivoting||shot)action.setLoop(T.LoopOnce,1).clampWhenFinished=true;
      // Gait clips share a phase convention (left paw down at the same point),
      // so a walk/run change picks up mid-stride instead of restarting it.
      const gait=clip=>clip.userData.ground_speed_mps;
      if(current&&gait(current.getClip())&&gait(action.getClip()))action.time=current.time/current.getClip().duration*action.getClip().duration;
      if(fade)current?.fadeOut(fade);
      else current?.stop();
      current = action; clipName = name;
    }
    if(context.bodyTime !== undefined){
      action.setLoop(T.LoopOnce,1);
      action.clampWhenFinished=true;
      action.paused=true;
      action.time=T.MathUtils.clamp(context.bodyTime,0,action.getClip().duration);
    }else if(authoredJump&&!context.bodyClip){
      if(lastJump!==jump.jumpCount&&!heavy&&!fall){action.reset().setLoop(T.LoopOnce,1).play();lastJump=jump.jumpCount;api.onCue?.(`grunt${jump.jumpTier??1}`);}
      const phase=jump.jumpProgress??0;
      const progress=heavy||fall?phase:jump.jumpPhase==='takeoff'?phase/6:jump.jumpPhase==='landing'?5/6+phase/6:1/6+phase*2/3;
      action.paused=true;action.time=action.getClip().duration*progress;action.clampWhenFinished=true;
    }else if(balanceClip&&!context.bodyClip){
      const d=action.getClip().duration;action.paused=true;action.clampWhenFinished=true;
      // S0 holds the tuck upright (frame 10, hips at 360°) and turns the whole body itself.
      // Bent down in a held tuck (`tuck`) is that same frame, on his feet.
      action.time=bal.phase==='tuck'?d*10/TUMBLE_FRAMES:['tumble','roll'].includes(bal.phase)?d*(spike.mode==='s0'?10:tumbleFrame(bal.spin))/TUMBLE_FRAMES:bal.phase==='slide'?d:d*Math.min(1,bal.progress??0);
    }else if(sliding){
      const u=dodging?1-context.slide.dodgeLeft/config.walk.parkour.dodge_s:
        Math.min(1,(context.slide.slideTime??0)/(config.walk.slide?.duration_s??1));
      action.paused=true;action.time=action.getClip().duration*(u<.12?u/.12*.18:u>.82?.75+(u-.82)/.18*.25:.18+(u-.12)/.70*.57);
    }else action.paused=false;
    // A gait clip names the speed at which its planted paws stay put.
    const ground=action.getClip().userData.ground_speed_mps;
    action.timeScale = ground ? Math.max(.25, speed / (ground * config.scale)) : pose === 'walk' ? Math.max(.25, speed / config.walk.walk_mps)
      : pose === 'run' ? Math.max(.25, speed / config.walk.run_mps) : 1;
    // Lean into turns like a runner: atan(lateral acceleration / g), eased.
    // A branch's knock shoves him the way it pushed (knockSide +1 is his left), up
    // to 0.25 rad, and he rights himself as the knock fades.
    const knocked=Math.min(.25,(context.knock??0)*.15)*(context.knockSide??0);
    const leanGoal=['stroll','walk','run'].includes(pose)||context.pedalYaw?Math.max(-.3,Math.min(.3,Math.atan(speed*(context.turnRate??0)/9.81)+knocked)):0;
    // A stumble wobbles; a tumble flails a little sideways as it goes over.
    const wobble=bal?.phase==='stumble'?Math.sin(elapsed*9)*.22:down&&bal.phase==='tumble'?Math.sin(bal.spin*.5)*.45:0;
    const bank=dive||under?Math.max(-.7,Math.min(.7,(context.turnRate??0)*.22)):0;
    lean+=(leanGoal+bank+wobble-lean)*(1-Math.exp(-dt*8));model.rotation.z=-lean;
    // Starts and stops: pitch into acceleration (forward), back against braking.
    // Running with the blade drawn, he leans his whole body into it.
    const pitchGoal=['idle','stroll','walk','run'].includes(pose)?Math.max(-.18,Math.min(.22,.7*Math.atan((context.accel??0)/9.81)))+(bal?.phase==='stumble'?.18:0)+(pose==='run'&&katanaState==='run'?.14:0)
      // A dive points his (prone) body along its path: nose down going down.
      :down?(bal.phase==='trip'?1.1*Math.min(1,bal.progress??0)**2:bal.phase==='slide'?-.35:bal.phase==='recover'?.5*(1-(bal.progress??0)):0)
      :dive?pathPitch(dive):under?Math.max(-1.35,pathPitch(swimming)):0;
    // The moving triple somersaults forward from just before the apex until
    // early in the drop. It is a presentation of the core's `flip` jump style;
    // a contract without that clip keeps the authored tuck untouched.
    const t=Math.min(1,Math.max(0,((jump?.jumpProgress??0)-FLIP_START)/(FLIP_END-FLIP_START)));
    const somersault=config.jump_clips?.flip&&jump?.jumpStyle==='flip'&&jump.jumpPhase==='airborne'?2*Math.PI*t*t*(3-2*t):0;
    // Shared contact velocity still drives impact rotation; both share the pivot.
    const flip=(jump?.fallPitch??0)+somersault;
    model.rotation.z+=jump?.fallRoll??0;
    // The roll turns him once forward about a low pivot over the landing phase.
    const r=Math.min(1,Math.max(0,((jump?.jumpProgress??0)-ROLL_START)/(ROLL_END-ROLL_START))),rollTurn=roll?2*Math.PI*r*r*(3-2*r):0;
    pitch+=(pitchGoal-pitch)*(1-Math.exp(-dt*10));model.rotation.x=pitch+flip+rollTurn;
    // Squash and stretch, volume kept: long while he moves fast vertically (the
    // launch, the drop), round through the hang at the peak, squat at touchdown
    // and springing back up over the landing.
    const stretch=jump?.jumpPhase==='airborne'?STRETCH*Math.min(1,((jump.vz??0)/(jump.jumpVz||1))**2)
      :jump?.jumpPhase==='landing'?-SQUASH*(1-(jump.jumpProgress??1))**2:0;
    model.scale.set(config.scale/Math.sqrt(1+stretch),config.scale*(1+stretch),config.scale/Math.sqrt(1+stretch));
    if(lastPose==='flight'&&pose==='idle')landedTime=3;
    lastPose=pose;landedTime=Math.max(0,landedTime-dt);
    let category=pose==='flight'?(context.mode??'paraglider'):pose;
    if(pose==='flight'&&Math.abs(context.bank??0)>.18)category=context.bank<0?'turn_left':'turn_right';
    if(landedTime>0)category='landed';
    if(context.grounded||context.mode==='landed')category='landed';
    const choices=context.tailClip?[context.tailClip]:config.tail_clips?.[category];
    if(context.tailClip)category='studio:'+context.tailClip;
    tailTime-=dt;
    if(choices&&(category!==tailCategory||tailTime<=0)){
      if(category!==tailCategory)tailIndex=0;else tailIndex=(tailIndex+1)%choices.length;
      const next=actions[choices[tailIndex]];
      if(next!==tailAction){next.reset().fadeIn(.4).play();tailAction?.fadeOut(.4);tailAction=next;}
      tailCategory=category;tailName=choices[tailIndex];tailTime=next.getClip().duration*(category==='idle'?1:2);
    }
    elapsed+=dt;blinkTime-=dt;
    // A held eye pose is shared character data (the authored blink's closed
    // sample), independent of the seated body loop. Ease shut, then hold; on
    // waking let the rest of that clip reopen the lids before normal blinking.
    const eyePose=config.idle_sequence?.find(step=>step.clip===clipName)?.eye_pose;
    if(eyePose){
      const action=actions[eyePose.clip];
      if(eyePoseAction!==action){eyePoseAction?.stop();eyePoseAction=action;eyePoseTime=0;action.reset().setLoop(T.LoopOnce,1).play();action.clampWhenFinished=true;action.paused=true;}
      eyePoseTime=Math.min(eyePose.time_s,eyePoseTime+dt*eyePose.time_s/.35);action.time=eyePoseTime;
    }else if(eyePoseAction){
      if(context.bodyTime!==undefined)eyePoseAction.stop();
      else eyePoseAction.paused=false;
      eyePoseAction=null;blinkTime=3.7;
    }
    if(!eyePose&&blinkTime<=0&&config.blink_clip){const blink=actions[config.blink_clip];blink.reset().setLoop(T.LoopOnce,1).play();blink.clampWhenFinished=true;blinkTime=3.2+1.7*(.5+.5*Math.sin(elapsed*1.37));}
    if(katana&&(pose==='flight'||pose==='climb'||pose==='swim'||fall)&&katanaState!=='holstered')playKatana('holstered',.1);
    // An attack ends if he leaves the ground (a ledge, the water, a trunk).
    if(katana&&katanaState==='attack'&&!canAttack(pose))playKatana('drawn',.1);
    if(katanaState==='attack'&&(pose==='jump'||(!chargeActive&&speed>.5))&&!katanaAction.getClip().name.endsWith('_air')){
      const name=katanaAction.getClip().name+'_air';if(actions[name]){const time=katanaAction.time,charged=chargeActive;captureBridge();katanaAction.stop();playKatana('attack',0,name);katanaAction.time=time;chargeActive=charged;cueIndex=(katanaAction.getClip().userData?.events??[]).filter(e=>e.time<=time).length;}
    }
    if(katana?.run&&['drawn','run'].includes(katanaState)){const stance=pose==='run'?'run':'drawn';if(stance!==katanaState)playKatana(stance,.2);}
    for(const [bone,rotation] of legPose.reverse())bone.quaternion.copy(rotation);legPose.length=0;
    // Hit-stop: on a landed blow the animation all but freezes for a beat; physics does not.
    // Undone in reverse of how they were laid on: extra, expression, then gaze, then gesture.
    diveLayer.restore();extraLayer.restore();playLayer.restore();visage?.restore();
    for(const [bone,rotation] of expressionBase)bone.quaternion.copy(rotation);expressionBase.clear();
    gaze.restore();restoreGesture();
    if(chargeActive&&chargeHeld&&katanaState==='attack'&&katanaAction.time>=.45){katanaAction.time=.45;katanaAction.paused=true;}
    else if(katanaAction)katanaAction.paused=false;
    mixer.update(hitStop>0?dt*.06:dt);hitStop-=dt;shake*=Math.exp(-dt*9);
    if(bridge){
      bridge.time+=dt;const u=Math.min(1,bridge.time/.13),w=1-u*u*(3-2*u);
      for(const {b,q,p} of bridge.poses){b.quaternion.slerp(q,w);b.position.lerp(p,w);}
      if(u>=1)bridge=null;
    }
    applyGesture();
    if(lookTarget||Math.abs(gaze.yaw)+Math.abs(gaze.pitch)>.002){object.updateMatrixWorld(true);gaze.apply(lookTarget,2*Math.atan2(object.quaternion.y,object.quaternion.w)-Math.PI/2,dt);}
    const intent=actionExpression({attack:katanaState==='attack',charge:chargeActive,slide:!!sliding,climb:pose==='climb',jump:pose==='jump',fall:!!fall,landing:jump?.jumpPhase==='landing'&&heavy});
    expression=intent.name;
    for(const k of ['lid','lower','ear','eye'])face[k]+=(intent[k]-face[k])*(1-Math.exp(-dt*12));
    expressionNodes.forEach((bone,i)=>{if(!bone)return;expressionBase.set(bone,bone.quaternion.clone());const angle=eyePose&&i<2?0:i===0?face.lid:i===1?face.lower:i===4?face.eye:face.ear;bone.quaternion.multiply(q().setFromAxisAngle(v().set(1,0,0),angle));});
    const play=actor.idle&&!acting?null:actor.update(elapsed,dt);acting=false;
    if(visage){visage.set(carrying?{...play?.face,open:.34+.12*carrying.struggle,wide:.5}:play?.face);if(play)visage.turn(play);}
    prone+=((dive||under?1:0)-prone)*(1-Math.exp(-dt*(dive?9:5)));
    if(prone>.01){
      const way=dive??swimming??{},v=dive?.speed??Math.hypot(way.vx??0,way.vy??0,way.vz??0);if(dive||under)divePhase=dive?dive.phase:swimming.swimPhase==='hover'?'hover':'swim';
      stroke+=dt*(divePhase==='hover'?3.2:4.5+Math.min(6,v)*1.5);model.updateWorldMatrix(true,true);
      diveLayer.apply(diverTurns({phase:divePhase,speed:v,t:elapsed,w:prone,turn:context.turnRate??0,stroke,struggle:carrying?.struggle??0}));
    }
    if(play&&pose==='idle'&&!extraTurns){object.updateMatrixWorld(true);playLayer.apply(play.bones);}
    if(extraTurns){extraLayer.apply(extraTurns);extraTurns=null;}
    if(katana){
      const events=katanaAction.getClip().userData?.events??[];
      while(cueIndex<events.length&&events[cueIndex].time<=katanaAction.time)cue(events[cueIndex++].name);
      const finished=katanaAction.time>=katanaAction.getClip().duration-1e-4;
      if(finished&&katanaState==='draw'){playKatana('drawn',.1);if(pendingAttack){pendingAttack=false;startAttack(pendingCharge);pendingCharge=false;}}
      else if(finished&&katanaState==='sheathe')playKatana('holstered',.1);
      else if(finished&&katanaState==='attack'){
        playKatana(pose==='run'&&katana.run?'run':'drawn',.15);
      }
    }
    // Keep the animated soles above the actual terrain, including slope under
    // either foot. This adjusts the rendered puppet only; physics owns its arc.
    model.position.y=-config.sole_y_m*config.scale;
    model.position.x=0;
    // On a trunk, move him toward or away from the bark (along his facing) so the
    // planted paws touch it whatever its radius: clips are authored on a 1.5 m trunk.
    const trunk=pose==='climb'?context.climb?.trunk:null;
    model.position.z=trunk?barkFit:0;
    if(trunk){
      model.updateWorldMatrix(true,true);const gaps=[];
      const centre=new T.Vector3(trunk.x,0,-trunk.y),me=object.getWorldPosition(new T.Vector3()),toward=centre.clone().sub(me).setY(0).normalize();
      for(const contact of api.contacts)if(contact.target==='bark'&&paws[contact.bone]){
        // Along his facing: how far the paw is from where it would touch the bark at its sideways offset.
        const v=paws[contact.bone].getWorldPosition(new T.Vector3()).sub(centre).setY(0),along=-v.dot(toward);
        const side=Math.hypot(v.x+toward.x*along,v.z+toward.z*along),reach=trunkRadiusAt(trunk,me.y)+PAW_RADIUS;
        if(side<reach)gaps.push(along-Math.sqrt(reach*reach-side*side));
      }
      if(gaps.length)barkFit=Math.max(-.6,Math.min(.6,barkFit+gaps.reduce((a,b)=>a+b)/gaps.length*(1-Math.exp(-dt*15))));
      model.position.z=barkFit;
    }else barkFit=0;
    // Head down he turns about his hips: state.z stays his feet's height when level, and his middle does not swing.
    if(prone>.01){const k=prone*PRONE_PIVOT_M*config.scale;model.position.y+=k*(1-Math.cos(pitch));model.position.z-=k*Math.sin(pitch);}
    // Turn the somersault about his middle rather than his soles.
    if(flip){model.position.y+=FLIP_PIVOT_M*config.scale*(1-Math.cos(flip));model.position.z-=FLIP_PIVOT_M*config.scale*Math.sin(flip);}
    if(rollTurn){model.position.y+=ROLL_PIVOT_M*config.scale*(1-Math.cos(rollTurn));model.position.z-=ROLL_PIVOT_M*config.scale*Math.sin(rollTurn);}
    // Flight attaches his animated hips, not his soles. The target is in world
    // space so banking about the harness and changing size keep the same pickup.
    if(pose==='flight'&&flightBone&&context.flightAnchor){
      model.updateWorldMatrix(true,true);
      object.worldToLocal(flightBone.getWorldPosition(attachmentPoint));
      object.worldToLocal(attachmentTarget.copy(context.flightAnchor));
      model.position.add(attachmentTarget.sub(attachmentPoint));
    }
    // Riding (navigation.js freeride) and skating (skates.js): each ankle follows its pedal, {L, R} in world space;
    // `pedalYaw` turns the toes out. The feet are placed then, so the ground does not place them again.
    if(context.pedals){model.updateWorldMatrix(true,true);for(const leg of legs){const side=leg.thigh.name.endsWith('.L')?'L':'R';reachFoot(leg,context.pedals[side],pose==='idle');if(context.pedalYaw)turnWorld(leg.heel,q().setFromAxisAngle(v().set(0,1,0),context.pedalYaw[side]));}}
    footContacts=[];
    if(pose!=='flight'&&context.groundZ!==undefined&&!context.pedals){
      // Each foot: how far it must rise. A planted paw stands on its own floor;
      // a paw the clip has in the air only has to stay out of the ground.
      const base=object.position.y,needs=[],planted=[];let clear=0;
      for(const leg of legs){
        footBox.makeEmpty();for(const mesh of leg.meshes){
          mesh.updateWorldMatrix(true,false);
          footBox.union(meshBox.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld));
        }
        const centre=footBox.getCenter(new T.Vector3()),floor=context.groundHeight?.(centre.x,-centre.z)??context.groundZ;
        const down=footBox.min.y-base<PLANTED_M;planted.push(down);
        if(down&&!jump&&['stroll','walk','run'].includes(pose))footContacts.push(leg.thigh.name);
        needs.push(down?floor+Math.max(0,footBox.min.y-base)-footBox.min.y:floor-footBox.min.y);clear=Math.max(clear,floor-footBox.min.y);
      }
      const high=Math.max(clear,...needs);
      // Standing and walking: the body follows the lower planted paw and the
      // other leg bends to its higher floor (at most FOOT_REACH_M), so on a slope
      // the downhill paw no longer floats; a paw in the air is only ever lifted.
      // The body's height eases in the world, where a planted paw's floor holds
      // still: a raised tread is stepped onto leg first instead of popping. In
      // the air he keeps his height over his own centre. It rises slowly (the bent leg covers the
      // lag) and drops fast (a lag there would hang a paw in the air).
      if(legs.length===2&&!jump&&['idle','stroll','walk','run'].includes(pose)&&name===config.clips[pose]){
        const support=needs.filter((need,i)=>planted[i]);
        if(!support.length||bodyWorld===null)bodyWorld=base+(support.length?Math.min(...support):bodyLift);
        else{const target=base+Math.min(...support);bodyWorld+=(target-bodyWorld)*(1-Math.exp(-dt/(target>bodyWorld?BODY_RISE_S:BODY_DROP_S)));}
        bodyLift=Math.max(bodyWorld-base,high-FOOT_REACH_M);bodyWorld=base+bodyLift;
        model.position.y+=bodyLift;
        legs.forEach((leg,i)=>{if(needs[i]-bodyLift>1e-3)raiseFoot(leg,needs[i]-bodyLift);});
      }else{
        // Rolling, any part of him may lead into the ground, not only the soles:
        // his cloth too (sleeves, hakama), measured as the bones pose it. The
        // tail may sweep the ground as he turns over.
        if(rollTurn||flip||jump?.fallRoll){
          model.updateWorldMatrix(true,true);
          for(const mesh of bodyMeshes){
          if(mesh.isSkinnedMesh)mesh.computeBoundingBox();
          meshBox.copy(mesh.isSkinnedMesh?mesh.boundingBox:mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
          const centre=meshBox.getCenter(new T.Vector3());clear=Math.max(clear,(context.groundHeight?.(centre.x,-centre.z)??context.groundZ)-meshBox.min.y);
          }
        }
        bodyLift=clear;bodyWorld=null;model.position.y+=clear;
      }
    }
    // On a rock face, leaping over it or hanging from a lip: paws on the rock (wall-pose.js).
    wallPose.update(dt,context.wall??null,{height:context.rockHeight,holds:context.holds});
    // S0 spike: blends in over S1's pose (clearance included), so its first frames start from it.
    if(spike.mode==='s0'&&pose!=='flight'&&context.groundHeight&&tumbleBody.update(dt,down?bal:null,{object,ground:context.groundHeight}))bodyWorld=null;
    if(spike.trace&&context.groundHeight)spike.trace.push({t:elapsed,phase:bal?.phase??pose,mode:spike.mode,...gauge(object,context.groundHeight,dt)});
    if(katana){const tip=model.getObjectByName('blade.4');if(tip){const next=model.worldToLocal(tip.getWorldPosition(v())).x;bladeVelocity=dt>0?(next-bladeSide)/dt:0;bladeSide=next;}}
    if(fx){object.updateMatrix();fx.update(dt,katanaState==='attack',katanaState!=='holstered');}
  }
  /** Draw when holstered, sheathe when drawn; ignored mid-transition or mid-attack. */
  // Anything he is told to do wakes him: the idle sequence (and its doze) starts over.
  function wake(){idleTime=0;}
  function toggleKatana(){
    wake();
    if(katanaState==='holstered')playKatana('draw',.08);
    else if(katanaState==='drawn'||katanaState==='run')playKatana('sheathe',.08);
    return katanaState;
  }
  function interruptAttack(){
    pendingAttack=false;pendingCharge=false;
    if(katanaState==='attack')playKatana('drawn',.09);
  }
  /** Each press starts a pose-adaptive cut immediately; never queues a combo. */
  function attack(){
    if(!katana?.attacks.length||!canAttack(lastPose)||chargeActive)return katanaState;
    if(katanaState==='holstered'){pendingCharge=false;pendingAttack=true;return toggleKatana();}
    if(['drawn','run','attack'].includes(katanaState))startAttack();
    return katanaState;
  }
  /** Separate held charge control. Hold the wind-up, release into the cleave. */
  function setCharge(held){
    const edge=held&&!chargeHeld;chargeHeld=held;
    if(edge&&canAttack(lastPose)&&katana?.charge){
      if(katanaState==='holstered'){pendingCharge=true;pendingAttack=true;toggleKatana();}
      else if(katanaState==='draw'){pendingCharge=true;pendingAttack=true;}
      else if(['drawn','run'].includes(katanaState))startAttack(true);
    }
    return katanaState;
  }
  /** Where an insect lands: the crown of his head and the tip of his nose, in world space (out: {top, nose}). */
  function anchors(out){
    model.updateWorldMatrix(true,true);const head=gestureBones.head;if(!head)return out;
    head.localToWorld(out.top.copy(TOP_LOCAL));head.localToWorld(out.nose.copy(NOSE_LOCAL));return out;
  }
  const MOUTH_LOCAL=new T.Vector3(0,.118,.252),across=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),Math.PI/2);
  const api = { object, model, update, wallPose, face:visage,
    /** Where a thing held in his mouth is, in the scene: its middle and its turn, lying across his jaw. */
    mouth(at,turn){const head=gestureBones.head;head.updateWorldMatrix(true,false);head.localToWorld(at.copy(MOUTH_LOCAL));if(turn)head.getWorldQuaternion(turn).multiply(across);return at;},
    /** Something in his mouth, {struggle 0..1}, or null: his jaw holds it and his head goes with its struggles. */
    carry(held){carrying=held;},
    /** Someone is saying `line` (shared/npc/visemes.js) to him, `ago` s into it: he listens, awake. hear(null): they are done. */
    hear(line,ago=0){if(line){wake();actor.hear(line,elapsed-ago);acting=true;}else actor.hush();},
    /** A cat noise of his own: his mouth goes with it. */
    meow(seconds,delay=0){actor.meow(elapsed+delay,seconds);acting=true;}, /** Look at a core-frame point {x, y, z} (head, then eye), or null to look ahead. */ lookAt(target){lookTarget=target?{x:target.x,y:target.y,z:target.z}:null;}, /** Extra bone turns for the next update only ({bone: [x, y, z]}, tag-moves.js). */ pose(turns){extraTurns=turns;}, setScale, spike, wake, toggleKatana, attack, interruptAttack, setCharge, onCue:null, onStrike:null, mixer, actions, gesture, anchors,
    /** Animated planted feet measured before IK, for contact-driven presentation. */
    get footContacts(){return footContacts;},
    /** True while the idle sequence holds a seated pose (he has stood still long enough to sit). */
    get sitting(){return !!config.idle_sequence?.some(step=>step.hold&&step.clip===clipName);},
    get sleepPose(){
      const eye=config.idle_sequence?.find(step=>step.hold&&step.clip===clipName)?.eye_pose;
      return eyePoseAction&&eye&&eyePoseTime>=eye.time_s ? {clip:eyePoseAction.getClip(),time:eyePoseTime} : null;
    },
    get idleClip(){return config.clips.idle;},
    /** True while a sword cut or charge plays. */
    get attacking(){return katanaState==='attack';},
    get charging(){return chargeActive;},
    get expression(){return expression;},
    /** The sun on his blade, seen from `eye` (scene), once the camera is placed (katana-fx.js). */
    glint(eye,dt,flashes){fx?.glint(eye,dt,flashes);},get flare(){return fx?.flare??0;},
    /** Camera shake amplitude (m) a landed blow asks for; decays by itself. */
    get shake(){return shake;},
    /** Paws the playing body clip has planted now: [{bone, target}] (from glTF extras.contacts). */
    get contacts(){const clip=current?.getClip(),t=current?.time??0;return (clip?.userData.contacts??[]).filter(c=>t>=c.start-1e-6&&t<=c.end+1e-6);}, get clip() { return clipName; },get bodyAction(){return current;},get tailAction(){return tailAction;},get katanaAction(){return katanaAction;},get tailClip(){return tailName;},get katana(){return katanaState;}, dispose() { mixer.stopAllAction(); mixer.uncacheRoot(model); surfaces.dispose();for(const s of skeletons)s.dispose();for(const t of textures)t.dispose();for(const g of geometries)g.dispose();plaid.dispose();fx?.dispose(); } };
  return api;
}
