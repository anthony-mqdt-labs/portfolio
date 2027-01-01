/** Keyboard, pointer and Gamepad input; flight, ski and freeride rules live in shared/. */
import {gamePad} from './pad.js';
import * as T from '../vendor/three.module.min.js';
import {stepParakiteFollowFlight} from '../../../shared/activities/parakite-follow.js';
import {launchFlight,launchTreeFlight,stepFlight,sampleAir,sampleHorizontalWind,flightFrame,pilotFrame,startFlightChallenge} from '../../../shared/activities/flight.js';
import {rideStart,startRide,stepRide} from '../../../shared/activities/ride.js';
import {startFreeride,stepFreeride,strikeRider} from '../../../shared/activities/freeride.js';
import {createBalance} from '../../../shared/activities/balance.js';
import {startWagon,stepWagon,riderPose} from '../../../shared/play/wagon.js';
import {pushClear} from '../../../shared/play/contact.js';
import {createHold,flightInput} from './flight-input.js';
import {parakiteLessonLift,startParakiteLesson,stepParakiteLesson} from '../../../shared/activities/parakite-lesson.js';
import {gaitFor,letGoOverWater,unharnessFlight,reharnessWalk,relaunchGround,relaunchRefusal,safeWalkGround,walkSpawn} from '../../../shared/activities/walk.js';
import {stepMoves} from '../../../shared/activities/moves.js';
import {ropeAhead} from '../../../shared/activities/swing.js';
import {stairFloor,stairPoint,stairFrame} from '../../../shared/activities/stairs.js';
import {playTape} from '../../../shared/activities/balance.js';
import {createFixedAirSampler} from './fixed-air.js';
import {createFlightPosture} from './flight-posture.js';
import {createFirstPersonHead,createCockpitCamera} from './first-person-head.js';
import {composeFollowView,createFollowRange,createCameraBoom,createFollowCamera,clearCameraTerrain,clearTerrainBoom,cameraTerrainRadius,createStairOrbit,createSolidBoom,sightClear} from './follow-camera.js';
import {cameraProfile,cameraMovementProfile} from '../../../shared/activities/camera.js';
const JUMP_FRAME_M=2,AIM_S=.5,LEAN_AXIS=new T.Vector3(0,0,1),wallLean=new T.Quaternion();
/** The orbit→walk introduction is one continuous shot, this many seconds long.
 * 3.0 s is a product number the human can veto; see
 * docs/reviews/intro-jitter-cadence-2026-11-05.md for the measurements. */
export const SHOT_S=3;
// The opening shot eases harder late than early. The subject spends most of the
// move below the frame and sweeps in over the last third, so a symmetric
// smootherstep puts its peak screen speed exactly where it is visible. Warping
// the clock front-weights the part nobody can see while keeping zero velocity
// and acceleration at both ends.
/** Clock warp for the opening shot: front-weighted but C2 at both ends. */
/** The ride camera's least height over the ground under it, behind the wagon: a meadow's grass stands about 1 m. */
const WAGON_EYE_M=2.6;
export const introShotEase=u=>{const w=u**.8;return w*w*w*(w*(w*6-15)+10);};
/** The opening tour's progress along its path. Clamped after the polynomial: it rounds to just over 1 near the end, where the path has no point. */
export const tourEase=u=>{u=Math.min(1,u);return Math.min(1,u*u*u*(u*(u*6-15)+10));};
const FLY_SPEED_MPS=450;  // the 24 km world in under a minute

export function createNavigation(camera,canvas,orbit,ground,config,worldmap,rig,hitTest,ride,character,characterConfig,options={}){
  let mode='orbit',state=null,previousFlight=null,accumulator=0,time=0,yaw=0,pitch=0,drag=false,view='chase',hop=false,snap=true,shot=null,preferredFlightMode='paraglider';
  let weather='soaring',timeOfDay='afternoon',siteIndex=0,feedbackTime=0,effects=1,aimY=null,aimV=0,challengeId='';
  let flightLesson=null;
  // Freeride (options.freeride): B brings the unicycle in and out, P the speed wing. The wing can
  // be out on foot too; walking carries it until he falls with it, then the wing flies him.
  const fr=options.freeride??null;let pinned=false,walkWing=false,queuedUnicycle=false,queuedWing=false,freeEvent=null;
  const hipsBone=character.model?.getObjectByName('hips');
  const parakiteOnly=l=>l===config.parakite_practice_launch||!!config.parakite_launches?.includes(l);
  // The air as it is now: the world's own wind record, plus which phase of the
  // day it is being sampled in. One record is handed to the flight step, the
  // scenery sampler and so the generators, so nothing in the scene can be
  // breathing a different wind from the wing. The client names the phase; the
  // core's diurnal table decides what that does to the air.
  let air=worldmap.wind;
  const refreshAir=()=>{air=worldmap.wind.diurnal?{...worldmap.wind,phase:timeOfDay}:worldmap.wind;};
  refreshAir();
  let puppet=null;
  let ropeLook=false,queuedSlide=false,queuedBranch=false,actionArmed=false,harnessArmed=false,actionHeld=false,queuedPrimary=false,queuedHarness=false,message='',parkedWing=null,adrift=null,underwater=false;
  const director=createFollowCamera(),boom=createCameraBoom(),range=createFollowRange();
  let movementYaw=null,lastInput=[0,0],terrainLift=0,manualLeadDelay=0,stairIntent=null;
  const groundLead=new T.Vector3(),leadGoal=new T.Vector3(),leadAim=new T.Vector3();
  // Keyboard movement runs on foot by default; the left stick's own travel ramps the pace to a
  // full run. Held Shift is the tuck on foot and feeds the fast-climb flag. In water, Shift is a
  // toggle for the dive, as it always was. `clear()` retires both.
  let runToggled=false,runStick=0,dive=null;
  const fallback={version:1,profiles:{climb:{distance:6.9,lift:.6,pitch:-.24,follow_rate:8,return_delay_s:.9},branch:{distance:5.8,lift:.25,pitch:-.3,follow_rate:.65,return_delay_s:2.4,follow_hold_s:.9,follow_ramp_s:2.2,max_turn_rad_s:.55},'tree-jump':{distance:6.9,lift:.6,pitch:-.3,follow_rate:0,return_delay_s:2.4},walk:{distance:5.4,lift:0,pitch:-.24,follow_rate:1.1,return_delay_s:1.8},flight:{distance:12,lift:0,pitch:-.34,follow_rate:1.1,return_delay_s:1.8},ride:{distance:6.5,lift:0,pitch:0,follow_rate:1.1,return_delay_s:1.8}},areas:[]};
  // The tree village's decks, galleries and skybridges: anywhere on a structure's floor within reach of a helix.
  const villageDeck=()=>!!state&&!state.mode&&!!state.deck&&!!hitTest?.stairs?.some(r=>Math.hypot(state.x-r.matrix[12],state.y-r.matrix[13])<40);
  // A game of tag on foot (options.tagPartner: the cat playing, or null) has its own two-shot.
  let tagPartner=null,tagWeight=0,tagSide=1,tagQuiet=0,tagSwing=.32,tagHidden=0,tagLift=0,tagCheck=0;
  // The camera's sight blockers on foot away from the village: anything but trees.
  // A fallen log does not pull the eye in either: it rises to see over one (solids, below), and a branch stub beside him on
  // the trunk would put it inside his head.
  // A solid marked `clear` (the festival's invisible wall, festival-arena.js) stops bodies but never the camera's sight.
  const seen=hitTest?(a,b,r,keep=null)=>hitTest(a,b,r,shape=>!shape.clear&&(!keep||keep(shape))):null;
  let sightTest=seen;
  const notLogs=hitTest?(a,b,r)=>seen(a,b,r,shape=>shape.type!=='trunk'&&!shape.trunk&&shape.kind!=='tree'&&shape.kind!=='log'):null;
  const wallsOnly=hitTest?(a,b,r)=>seen(a,b,r,shape=>shape.type!=='trunk'&&!shape.trunk&&shape.kind!=='tree'):null;
  // The tag two-shot's angles off the line to the cat, tried in order when the cat is hidden from the eye.
  // Wider swings would leave the cat outside the frame (about 45 degrees either side of centre).
  const TAG_SWINGS=[.32,-.32,.55,-.55];
  // The crane never looks down steeper than -0.95 rad (54 degrees): past that the shot is the top of his head.
  // [swing round him, lift] in the order tried; the first is the view as it is.
  let crane=0,craneSwing=0;const CRANE_FLOOR=-.95,CRANE_SPOTS=[[0,.3],[0,.55],[0,.8],[.7,0],[-.7,0],[.7,.4],[-.7,.4],[1.4,.2],[-1.4,.2],[Math.PI,.3]];
  const walkActivity=()=>tagWeight>.5?'tag':villageDeck()?'village':(state?.mode??'walk');
  // A dive's camera stands off him and falls with him: none of a walk's trailing.
  const policy=()=>dive?{...walkPolicy(),distance:dive.phase==='air'?6.6:5.8,lift:0,follow_distance_m:0,follow_rate:0,screen_lower_fraction:0}
    :state?.mode==='swim'&&state.under?{...walkPolicy(),distance:4.4,screen_lower_fraction:.1}:walkPolicy();
  const walkPolicy=()=>cameraMovementProfile(cameraProfile(options.cameraPolicy??fallback,mode==='walk'?walkActivity():riding()||mode==='unicycle'?'ride':mode==='gondola'?'gondola':'flight',[state?.x??0,state?.y??0,state?.z??0],options.forestSpacingM??0),mode==='walk'?(state?.speed??0):0,characterConfig.walk);
  const flightPressed=new Set(),flightModes=Object.keys(config.modes);
  const pressed=new Set(),riding=()=>ride.config.modes[mode]!==undefined,chase=new T.Vector3();
  const keys=new Set(),blockedActions=new Set(),look=new T.Euler(0,0,0,'YXZ');
  const height=(x,y)=>options.floorHeight?.(x,y)??ground.height(x,y)??0;
  // Away from the look-around, the orbit target trails the camera at the floor,
  // so the scenery shadow and meadow focus follow the view. Both the walk frame
  // and the arrival preview read it.
  const orbitAtCamera=()=>{orbit.target.copy(camera.position);orbit.target.y=height(camera.position.x,-camera.position.z);};
  // Cosmetic moving queries share immutable thermal bases, not wind vectors.
  // Simulation steps retain the ordinary uncached terrain/evaluator path.
  const airAnchors=(config.thermals??[]).map(t=>t.xy_m);
  const renderAir=fixedEnvironmentSampler({maxTerrainSamples:airAnchors.length,terrainAnchors:airAnchors});
  const forward=new T.Vector3(),side=new T.Vector3();
  const target=new T.Vector3(),framingSubject=new T.Vector3(),framingFoot=new T.Vector3();
  const framingHead=character.model?.getObjectByName('head'),framingFeet=['heel.L','heel.R'].map(name=>character.model?.getObjectByName(name)).filter(Boolean);
  const firstPersonHead=createFirstPersonHead();
  const fitCockpitCamera=createCockpitCamera();
  const flightMatrix=new T.Matrix4(),pilotMatrix=new T.Matrix4(),pilotTransform=new T.Matrix4(),flightLeft=new T.Vector3(),flightUp=new T.Vector3(),flightForward=new T.Vector3();
  const pilotPosture=createFlightPosture(),physicalPilotRotation=new T.Quaternion(),pilotOrigin=new T.Vector3(),pilotUp=new T.Vector3(),unitScale=new T.Vector3(1,1,1);
  const interpolatedAttitude=new T.Quaternion(),nextAttitude=new T.Quaternion();
  const cockpitForward=new T.Quaternion(0,1,0,0),headAttitude=new T.Quaternion();
  let pilotMotion=options.pilotMotion??'steady';
  let treeFraming=0,framedDistance=null,framedLift=0,framedLower=null;
  let leftFirstPerson=false,crashRest=0,presentedDown=null,presentedGrounded=null,landingClipLeft=0,carried=null,tuckHeld=false,padDiveHeld=false,tape=null;
  function frameMatrix(frame,out){
    flightLeft.set(frame.left[0],frame.left[2],-frame.left[1]);
    flightUp.set(frame.up[0],frame.up[2],-frame.up[1]);
    flightForward.set(frame.forward[0],frame.forward[2],-frame.forward[1]);
    return out.makeBasis(flightLeft,flightUp,flightForward).setPosition(frame.origin[0],frame.origin[2],-frame.origin[1]);
  }
  const clear=()=>{treeFraming=0;framedDistance=null;framedLift=0;framedLower=null;director.reset();boom.reset();range.reset();groundLead.set(0,0,0);manualLeadDelay=0;terrainLift=0;movementYaw=null;lastInput=[0,0];runToggled=false;runStick=0;queuedSlide=false;tuckPress.clear();crouchPress.clear();character.setCharge?.(false);queuedBranch=false;for(const code of ['Space','KeyE'])if(keys.has(code))blockedActions.add(code);keys.clear();drag=false;accumulator=0;previousFlight=null;pilotPosture.reset();presentedGrounded=config.modes[mode]?(state?.grounded??null):null;presentedDown=null;crashRest=0;landingClipLeft=0;actionArmed=false;harnessArmed=false;actionHeld=false;queuedPrimary=false;queuedHarness=false;hop=false;};
  // Player mode keeps to the controls a player is shown (no weather, wing or site cycling, no
  // Look-around launch); while a menu is open the world takes no input at all.
  let playerMode=false,suspended=false;const holders=new Set(),tuckPress=createHold(),crouchPress=createHold();let lookSpeed=1,lookUp=1;  // the player's settings
  const onGroundMoves=()=>mode==='walk'&&state&&(!state.mode||state.mode==='ground');
  const canFight=()=>onGroundMoves()&&!state.dodging&&!options.combatStun?.();
  const attack=()=>{if(canFight())character.attack?.();};
  const interact=()=>{if(onGroundMoves())options.interact?.(state);};
  const introKeys=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space']);
  function takeControl(){
    if(suspended)return false;
    if(shot?.intro){
      shot=null;
      snap=true;
      camera.fov=62;
      camera.updateProjectionMatrix();
    }
    return true;
  }
  function key(e,down){
    // A control may receive focus between press and release. Always retire
    // the held key, while leaving form key presses to the form itself.
    if(!down){blockedActions.delete(e.code);keys.delete(e.code);return;}
    if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)||e.code==='Space'&&e.target.tagName==='BUTTON'&&(flightLesson||shot?.intro))return;
    if(held()&&(!introKeys.has(e.code)||!takeControl()))return;
    if(down&&(['Space','KeyE'].includes(e.code))&&(e.repeat||blockedActions.has(e.code)))return;
    if(down&&e.code==='Space')queuedPrimary=true;if(down&&e.code==='KeyE')queuedHarness=true;
    if(down&&!e.repeat&&e.code==='Space')hop=true;if(down&&!e.repeat&&e.code==='KeyV'&&(mode==='walk'||mode==='gondola'||mode==='unicycle'||riding()||config.modes[mode]))toggleView();
    if(down&&!e.repeat&&e.code==='KeyF'&&mode==='walk')character.toggleKatana?.();
    if(down&&!e.repeat&&e.code==='ControlLeft'&&mode==='walk')queuedSlide=true;
    if(down&&!e.repeat&&(e.code==='ShiftLeft'||e.code==='ShiftRight')&&mode==='walk'&&state?.mode==='swim')runToggled=!runToggled;
    if(down&&!e.repeat&&e.code==='KeyQ')attack();
    if(down&&!e.repeat&&e.code==='KeyI')interact();
    if(down&&!e.repeat&&e.code==='KeyB')queuedUnicycle=true;if(down&&!e.repeat&&e.code==='KeyP'&&fr)queuedWing=true;
    if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','ShiftLeft','ShiftRight','KeyR','KeyF','KeyJ','KeyK','KeyE','KeyX','ControlLeft'].includes(e.code)){if(down)keys.add(e.code);else keys.delete(e.code);if(e.target===canvas)e.preventDefault();}}
  const kd=e=>key(e,true),ku=e=>key(e,false);
  window.addEventListener('keydown',kd);window.addEventListener('keyup',ku);window.addEventListener('blur',clear);
  document.addEventListener('visibilitychange',clear);window.addEventListener('gamepaddisconnected',clear);
  // An authored shot yields the moment the player takes the camera, so a drag,
  // a scroll or the stick never fights the interpolation.
  const manual=()=>{shot=null;director.manual();manualLeadDelay=.65;tagQuiet=1.5;};
  // The opening tour runs until it lands or the player takes control.
  const held=()=>suspended||shot?.intro===true;
  // On foot, a click that does not drag the view is an attack.
  let press=null;
  const down=e=>{if(mode==='orbit'||!takeControl())return;if(mode==='fly')canvas.requestPointerLock?.()?.catch?.(()=>{});drag=true;press={x:e.clientX,y:e.clientY,t:e.timeStamp};canvas.focus();canvas.setPointerCapture(e.pointerId);};
  const up=e=>{drag=false;if(press&&mode==='walk'&&e.button===0&&e.timeStamp-press.t<300&&Math.hypot(e.clientX-press.x,e.clientY-press.y)<6)attack();press=null;};
  const move=e=>{if(mode==='orbit'||held()||(!drag&&document.pointerLockElement!==canvas))return;if(e.movementX||e.movementY){manual();if(movementYaw!==null)movementYaw-=e.movementX*.003*lookSpeed;}yaw-=e.movementX*.003*lookSpeed;pitch=Math.max(-1.35,Math.min(1.35,pitch-e.movementY*.003*lookSpeed*lookUp));};
  const cancel=()=>{drag=false;press=null;};
  canvas.addEventListener('pointercancel',cancel);canvas.addEventListener('lostpointercapture',cancel);
  const wheel=e=>{if(mode==='orbit'||e.ctrlKey||!takeControl())return;const unit=e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight||800:1;const dx=e.deltaX*unit*.003*lookSpeed,dy=e.deltaY*unit*.003*lookSpeed*lookUp;if(dx||dy){manual();yaw-=dx;if(movementYaw!==null)movementYaw-=dx;pitch=Math.max(-1.35,Math.min(1.35,pitch-dy));}e.preventDefault();};
  canvas.addEventListener('wheel',wheel,{passive:false});
  canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointerup',up);canvas.addEventListener('pointermove',move);
  const dead=v=>Math.abs(v??0)<.14?0:Math.sign(v)*(Math.abs(v)-.14)/.86;
  // An airborne parakite start opens in first person; every other start, and every landing, in the chase view.
  const startView=m=>m==='parakite'?'first':'chase';
  function toggleView(){manual();movementYaw=null;view=view==='chase'?'first':'chase';if(riding())ride.rig.visible=view==='chase';
    // The chase framing looks down at the pilot; a pilot looks along the flight path.
    if(view==='first'&&config.modes[mode])pitch=-.2;snap=true;}
  function select(next,site='0',arrival=null){
    flightLesson=null;character.wake?.();
    if(config.modes[mode])preferredFlightMode=mode;
    if(next==='walk'&&config.modes[mode]){changeHarness();return;}
    if(mode==='walk'&&config.modes[next]){
      const hooked=reharnessWalk({...state,harnessMode:next,harnessWeather:weather},characterConfig.walk,config,walkHeight,hitTest);
      if(!hooked){message='Find clear, stable ground to put on the harness';return;}
      preferredFlightMode=next;
      clear();mode=next;state=startFlightChallenge(hooked,challengeId,config);message='';parkedWing=null;
      rig.visible=true;ride.rig.visible=false;character.object.visible=true;orbit.enabled=false;
      snap=true;view='chase';yaw=0;pitch=-.34;updateFlightPresentation(0);
      options.onFlightChange?.(mode,'here',weather);return;
    }
    const previous=mode==='orbit'?null:state;
    // Look around → walk is one continuous shot: the camera glides from where it was down to the chase view.
    if(mode==='fly'&&next!=='fly')document.exitPointerLock?.();
    shot=(mode==='orbit'||mode==='fly')&&next==='walk'?{from:camera.position.clone(),q:camera.quaternion.clone(),fov:camera.fov,raw:new T.Vector3(),aim:new T.Quaternion(),t:0}:null;
    clear();message='';parkedWing=null;mode=next;view=startView(next);camera.fov=62;camera.updateProjectionMatrix();orbit.enabled=next==='orbit';rig.visible=config.modes[next]!==undefined;ride.rig.visible=riding()&&view==='chase';
    character.object.visible=characterConfig.modes.includes(next)||riding();snap=true;
    if(fr){fr.rig.body.visible=false;fr.rig.wing.visible=false;if(next!=='walk')walkWing=false;}
    if(next==='orbit'){orbit.setTarget(camera.position.x,camera.position.y,camera.position.z-20);return;}
    const direction=new T.Vector3();camera.getWorldDirection(direction);yaw=Math.atan2(-direction.x,-direction.z);pitch=0;
    if(next==='fly'){state=null;pitch=Math.max(-1.35,Math.min(1.35,Math.asin(direction.y)));updateFly(0);return;}
    if(next==='walk'){
      // From Look around he appears under the camera; over a granite wall or water that is no footing,
      // so he appears on the nearest ground he can stand on. A body already walking keeps its place.
      // An authored `arrival` (the first load's opening frame) names his spot, heading and the chase camera's yaw and pitch.
      const from=arrival&&!previous?arrival:{x:camera.position.x,y:-camera.position.z};
      const spawn=previous?null:walkSpawn(from.x,from.y,characterConfig.walk,walkHeight,hitTest);
      const x=previous?.x??spawn?.[0]??from.x,y=previous?.y??spawn?.[1]??from.y;
      state={x,y,z:spawn?.[2]??height(x,y),heading:previous?.heading??(arrival&&!previous?arrival.heading:yaw+Math.PI/2),speed:0};
      pitch=-.24;if(arrival&&!previous){yaw=arrival.yaw;pitch=arrival.pitch;}
      character.object.rotation.set(0,state.heading+Math.PI/2,0);updateWalk(0,0,0);return;
    }
    if(next==='unicycle'){
      const start=rideStart(fr.config,site,worldmap,ride.snowAt);
      state=startFreeride(fr.config,{x:start.xy_m[0],y:start.xy_m[1],z:fr.world.height(...start.xy_m),heading:start.heading});
      enterFreeride();snap=true;return;
    }
    if(riding()){
      // 'here': put on where he stands (B on snow), heading the way he faced.
      const start=site==='here'&&previous?{mode:next,xy_m:[previous.x,previous.y],heading:previous.heading??0}:rideStart(ride.config,site,worldmap,ride.snowAt);
      state=startRide(ride.config,start,ride.height);if(next==='wagon'){state=startWagon(state);pressed.add(2);}yaw=0;pitch=0;snap=true;hop=false;
      for(const [name,mesh] of Object.entries(ride.meshes))mesh.visible=name===next;return;
    }
    siteIndex=Number(site)||0;
    if(!config.launches[siteIndex]||next!=='parakite'&&parakiteOnly(config.launches[siteIndex]))siteIndex=0;
    leftFirstPerson=false;state=startFlightChallenge(launchFlight(config,next,config.launches[siteIndex],height,weather),challengeId,config);yaw=0;pitch=view==='first'?-.2:-.34;
    options.onFlightChange?.(next,siteIndex,weather);
    updateFlightPresentation(0);
  }
  /** Hold the walk view the entry opens on while `warm` runs. `select('walk')`
   * already builds that state — the same spawn, heading, body rotation, pitch
   * and field of view the entry produces — so the warm sees the real arrival
   * rather than a second copy of the chase camera math. The preview owns no
   * shot of its own. By default everything it moves — camera, field of view,
   * orbit target and mode — is restored exactly, so an authored shot can still
   * start from its bookmark; `{restore:false}` keeps the arrival instead, which
   * is what the journal's entry needs: the camera, state, shadow focus and
   * resources the warm leaves in place are the first live walk frame.
   * Called by the automatic intro while the journal is still up; a ?view= or
   * ?course= link starts where it is told and does not pay for it. */
  async function warmArrival(warm,{restore=true,arrival=null}={}){
    const from={position:camera.position.clone(),quaternion:camera.quaternion.clone(),fov:camera.fov,target:orbit.target.clone(),yaw,pitch,snap,mode,
      rig:rig.visible,ride:ride.rig.visible,body:character.object.visible};
    select('walk','0',arrival);shot=null;
    // The first real walk frame ends by trailing the orbit target with the
    // camera; the scenery shadow and meadow focus read it, so warm that too.
    orbitAtCamera();
    try{return await warm();}
    finally{
      if(restore){
        shot=null;clear();mode=from.mode;state=null;
        camera.position.copy(from.position);camera.quaternion.copy(from.quaternion);camera.fov=from.fov;camera.updateProjectionMatrix();
        orbit.enabled=from.mode==='orbit';orbit.target.copy(from.target);
        rig.visible=from.rig;ride.rig.visible=from.ride;character.object.visible=from.body;
        yaw=from.yaw;pitch=from.pitch;snap=from.snap;
      }
    }
  }
  const walkHeight=(x,y)=>options.walkHeight?.(x,y)??(options.walkHeight?null:ground.height(x,y));
  const launchHeight=(x,y)=>safeWalkGround(x,y,characterConfig.walk,walkHeight,hitTest,{dropOffs:true});
  const characterHeight=(x,y)=>options.characterHeight?.(x,y)??walkHeight(x,y)??height(x,y);
  /** The fall if he let go of the wing now, or null where it would not end in deep water. */
  const letGo=()=>config.modes[mode]?letGoOverWater(state,characterConfig.walk,config,options.walkHeight?.waterAt):null;
  function changeHarness(){
    if(config.modes[mode])preferredFlightMode=mode;
    const foot=config.modes[mode]?unharnessFlight(state,characterConfig.walk,config,walkHeight,hitTest):null;
    const falling=foot?null:letGo();
    const hooked=mode==='walk'?reharnessWalk(state,characterConfig.walk,config,walkHeight,hitTest):null;
    if(falling){
      flightLesson=null;pilotPosture.reset();presentedGrounded=null;presentedDown=null;landingClipLeft=0;
      // The wing flies on without him and sinks out of sight.
      adrift={left:9,x:falling.vx,y:falling.vz,z:-falling.vy};parkedWing={...state,pressure:.5,engine:0,throttle:0,harnessed:false};
      state=falling;mode='walk';accumulator=0;previousFlight=null;actionArmed=false;harnessArmed=false;actionHeld=false;message='';view='chase';
      orbit.enabled=false;rig.visible=true;character.object.visible=true;yaw=state.heading-Math.PI/2;pitch=-.6;
      options.onFlightChange?.(mode,siteIndex,weather);return true;
    }
    if(!foot&&!hooked){message='Find clear, stable ground before changing harness';return false;}
    flightLesson=null;
    pilotPosture.reset();presentedGrounded=null;presentedDown=null;landingClipLeft=0;
    parkedWing=foot?{...state,pressure:0,engine:0,throttle:0,harnessed:false,launching:false}:null;
    state=foot??hooked;mode=foot?'walk':hooked.mode;accumulator=0;previousFlight=null;actionArmed=false;harnessArmed=false;actionHeld=false;message='';snap=true;view='chase';
    orbit.enabled=false;rig.visible=true;character.object.visible=true;
    if(foot){yaw=state.heading-Math.PI/2;pitch=-.24;character.object.rotation.set(0,state.heading+Math.PI/2,0);camera.fov=62;camera.updateProjectionMatrix();updateWalk(0,0,0);}
    else{yaw=0;pitch=-.34;updateFlightPresentation(0);}
    options.onFlightChange?.(mode,foot?siteIndex:'here',weather);return true;
  }
  /** Put a flying pilot back in the air at (x, y, z) facing `heading`, at trim speed and in the view they had. */
  function resumeFlight({x,y,z,heading}){
    if(!config.modes[mode])return false;
    // Going down has already cut to the chase view; give back the one he was flying in.
    if(leftFirstPerson&&(state?.collapsed||state?.impact||state?.grounded))view='first';leftFirstPerson=false;
    clear();message='';parkedWing=null;snap=true;yaw=0;pitch=view==='first'?-.2:-.34;
    state=startFlightChallenge(launchFlight(config,mode,{xy_m:[x,y],heading_deg:heading*180/Math.PI,clearance_m:z-height(x,y)},height,weather),challengeId,config);
    presentedGrounded=false;updateFlightPresentation(0);return true;
  }
  const CRASH_REST_S=1.5;
  function detachAfterCrash(){
    crashRest=-Infinity;  // one attempt per crash
    if(changeHarness())return;
    // Hung up in a tree or on ground he cannot stand on: he climbs down to the nearest footing; the wing stays where it fell.
    const spawn=walkSpawn(state.x,state.y,characterConfig.walk,walkHeight,hitTest);
    if(!spawn)return;
    const heading=state.heading;select('orbit');placeOnFoot(spawn[0],spawn[1],heading);shot=null;
    options.onFlightChange?.('walk','here',weather);
  }
  function launchHere(){
    if(!config.modes[mode]||!state.grounded||state.launching)return false;
    const launched=relaunchGround(state,characterConfig.walk,config,walkHeight,hitTest);
    if(launched){flightLesson=null;state=startFlightChallenge(launched,challengeId,config);previousFlight=null;accumulator=0;message='';return true;}
    message=relaunchRefusal(state,characterConfig.walk,config,walkHeight,hitTest)==='canopy'?'No room for the wing here':'Need clear, stable ground and room ahead to launch';return false;
  }
  /** From a launch-ready crown perch, in `next` or the last flown mode; false anywhere else. */
  function launchFromTree(next=preferredFlightMode){
    if(mode!=='walk'||state?.mode!=='climb'||!state.launchReady||!config.modes[next])return false;
    preferredFlightMode=next;
    const launched=launchTreeFlight(config,preferredFlightMode,state,height,weather);
    clear();mode=preferredFlightMode;state=startFlightChallenge(launched,challengeId,config);message='';parkedWing=null;
    rig.visible=true;ride.rig.visible=false;character.object.visible=true;orbit.enabled=false;snap=true;view=startView(mode);yaw=0;pitch=view==='first'?-.2:-.34;
    options.onFlightChange?.(mode,'here',weather);updateFlightPresentation(0);return true;
  }
  /** Ride something the core moves (a gondola cabin): {x, y, z, heading} of the floor he stands on, every frame. */
  function carry(pose){
    if(mode!=='gondola'){
      flightLesson=null;
      clear();shot=null;message='';parkedWing=null;mode='gondola';orbit.enabled=false;rig.visible=false;ride.rig.visible=false;
      character.object.visible=true;camera.fov=62;camera.updateProjectionMatrix();snap=true;yaw=0;pitch=-.12;
    }
    carried=pose;state={x:pose.x,y:pose.y,z:pose.z,heading:pose.heading,speed:0};
  }
  /** Step off onto the ground at [x, y], on foot. */
  function alight(x,y,heading){state={x,y,heading};carried=null;mode='gondola';select('walk');}
  /** Called on display refreshes between render frames: a controller A tap
   * shorter than one render frame is latched like a keyboard tap. */
  const readPad=gamePad;
  /** The right stick and the arrow keys, as the player likes them. */
  const looking=pad=>[(dead(pad?.axes[2])+Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft')))*lookSpeed,
    (dead(pad?.axes[3])+Number(keys.has('ArrowDown'))-Number(keys.has('ArrowUp')))*lookSpeed*lookUp];
  function openingPad(pad){
    if(shot?.intro&&pad&&(pad.buttons[0]?.pressed||pad.axes.slice(0,4).some(axis=>dead(axis))))takeControl();
    return held()?null:pad;
  }
  function poll(){if(suspended)return;const pad=openingPad(readPad());if(pad?.buttons[0]?.pressed)queuedPrimary=true;if(mode==='walk'&&pad?.buttons[11]?.pressed)queuedSlide=true;}
  function update(dt){
    // While suspended (the map is open) the map owns the camera, kilometres up: the walking camera's sight tests would
    // cast rays from there through every trunk and dwelling, 300 ms a frame with a game of tag near (2026-12-14).
    sightTest=suspended?null:seen;
    if(suspended&&state?.guidedParakite)return;
    if(!(mode==='walk'&&state?.skates))options.skateRig?.wear(false);
    const pad=suspended?null:openingPad(readPad());
    if(mode==='gondola'){
      // Riding: Y changes the view, as it does in flight. RB (fast travel) is gondola.js's.
      const y=!!pad?.buttons[3]?.pressed;if(y&&!flightPressed.has(3))toggleView();y?flightPressed.add(3):flightPressed.delete(3);
      time+=Math.min(dt,.05);updateCarried(dt,pad);return;
    }
    if(mode==='walk'||mode==='unicycle'||mode==='skiblades'){
      const tap=i=>{const now=pad?.buttons[i]?.pressed??false,was=pressed.has(100+i);now?pressed.add(100+i):pressed.delete(100+i);return now&&!was;};
      if(tap(14))queuedUnicycle=true;if(tap(15)&&fr)queuedWing=true;
      if(queuedUnicycle){queuedUnicycle=false;toggleGear();}
      if(queuedWing){queuedWing=false;toggleWing();}
    }else queuedUnicycle=queuedWing=false;
    if(!riding()&&mode!=='unicycle'){
      const edge=i=>{const now=pad?.buttons[i]?.pressed??false,was=flightPressed.has(i);now?flightPressed.add(i):flightPressed.delete(i);return now&&!was;};
      const free=!!fr&&mode==='walk',dev=!playerMode,previous=edge(14)&&dev&&!free,next=edge(15)&&dev&&!free,up=edge(12)&&dev,down=edge(13)&&dev,changeView=edge(3),changeWeather=edge(9)&&dev,stickView=edge(10);
      const primary=(pad?.buttons[0]?.pressed??false)||keys.has('Space')||queuedPrimary;
      const harness=(pad?.buttons[2]?.pressed??false)||keys.has('KeyE')||queuedHarness;
      queuedPrimary=false;queuedHarness=false;
      if(!primary&&!harness){actionArmed=true;harnessArmed=true;}
      let primaryEdge=primary&&actionArmed;
      if(primaryEdge)actionArmed=false;
      actionHeld=primary&&(primaryEdge||actionHeld);
      if(harness&&harnessArmed){harnessArmed=false;primaryEdge=false;
        // E and X belong to a neighbour or a parcel in reach before the harness; one press does one thing.
        if((mode==='walk'||mode==='unicycle')&&options.claimInteract?.()){/* used */}
        else if(mode==='walk'&&state?.mode==='climb'&&state.launchReady)launchFromTree();
        else if(mode==='walk'&&hitTest?.branchesNear&&characterConfig.walk.branches&&['climb','branch'].includes(state?.mode))queuedBranch=true;
        else changeHarness();}
      if(previous||next){const i=flightModes.indexOf(mode);select(flightModes[(Math.max(0,i)+(next?1:-1)+flightModes.length)%flightModes.length],siteIndex);}
      if(up||down){
        const count=mode==='parakite'?config.launches.length:config.launches.filter(l=>!parakiteOnly(l)).length;
        siteIndex=(siteIndex+(up?-1:1)+count)%count;if(config.modes[mode])select(mode,siteIndex);
      }
      if(primaryEdge&&flightLesson){
        if(flightLesson.ready) beginFlightLesson();
        else if(!flightLesson.guided||flightLesson.progress.phase!=='passed')prepareFlightLesson(flightLesson.progress.id,flightLesson.guided);
      }else if(primaryEdge&&config.modes[mode]&&state.launching){/* A held or repeated launch cannot restart inflation. */}
      else if(primaryEdge&&config.modes[mode]&&state.grounded){
        launchHere();
      }else if(primaryEdge&&mode==='orbit'&&!playerMode)select('paraglider',siteIndex);
      else if(primaryEdge&&!playerMode&&pad?.buttons[0]?.pressed&&config.modes[mode]&&!state.grounded)select(mode,siteIndex);
      if(changeView&&config.modes[mode])toggleView();
      if(changeView&&mode==='walk')character.toggleKatana?.();
      // L3 is the controller's V: first person on foot, where Y is already the katana.
      if(stickView&&mode==='walk')toggleView();
      if(mode==='walk'){
        queuedSlide=queuedSlide||edge(11)||keys.has('ControlLeft');
        character.setCharge?.(canFight()&&(!!pad?.buttons[7]?.pressed||keys.has('KeyR')));
      }
      if(edge(1))attack();
      if(edge(5))interact();
      if(changeWeather){const names=Object.keys(config.weather),i=names.indexOf(weather);setWeather(names[(i+1)%names.length]);}
    }
    if(mode==='orbit'){time+=Math.min(dt,.05);orbit.update();return;}
    if(mode==='fly'){time+=Math.min(dt,.05);updateFly(dt);return;}
    const lx=dead(pad?.axes[0]),ly=dead(pad?.axes[1]);
    const [manualX,manualY]=looking(pad);
    if(manualX||manualY){manual();if(movementYaw!==null)movementYaw-=manualX*dt*1.6;}
    yaw-=manualX*dt*1.6;
    pitch=Math.max(-1.35,Math.min(1.35,pitch-manualY*dt*1.4));
    const x=Number(keys.has('KeyD'))-Number(keys.has('KeyA'))+lx;
    const y=Number(keys.has('KeyW'))-Number(keys.has('KeyS'))-ly;
    if(mode!=='walk'&&view==='chase'){const auto=director.step(dt,yaw,pitch,0,true,policy(),drag);yaw=auto.yaw;pitch=auto.pitch;}
    if(riding()){time+=Math.min(dt,.05);updateRide(dt,pad,x,y);return;}
    if(mode==='unicycle'){time+=Math.min(dt,.05);updateFreeride(dt,pad,x,y);orbitAtCamera();return;}
    if(mode==='walk'){
      time+=Math.min(dt,.05);
      // On the ground, in the air and on a stair it is a hold, or a press; on a trunk, a rock face or a rope, Shift lets go.
      const low=keys.has('ShiftLeft')||keys.has('ShiftRight')||(pad?.buttons[4]?.pressed??false),stays=!state?.mode||['ground','stair'].includes(state.mode);
      const pressed=tuckPress.read(low,actionHeld);tuckHeld=stays?pressed:low;if(!stays)tuckPress.clear();
      // LB toggles the dive while swimming, as Shift does on the keyboard.
      const padDive=pad?.buttons[4]?.pressed??false;if(padDive&&!padDiveHeld&&state?.mode==='swim')runToggled=!runToggled;padDiveHeld=padDive;
      // Keyboard movement runs by default; the stick ramps from a walk to a run.
      const keyed=['KeyW','KeyA','KeyS','KeyD'].some(code=>keys.has(code));
      runStick=keyed?1:Math.min(1,Math.hypot(lx,ly));
      const dodging=queuedSlide;updateWalk(dt,x,y);if(dodging)tuckPress.clear();
    }else{
      const input=flightInput(pad,keys);
      const stoppedLesson=flightLesson?.ready||flightLesson?.guided&&flightLesson.progress.phase==='passed';
      if(!stoppedLesson)accumulator+=Math.min(dt,.05);
      while(accumulator>=1/120){
        previousFlight=state;
        const localLift=parakiteLessonLift(flightLesson?.progress,state);
        state=state.followStep===undefined?stepFlight(state,input,1/120,time,config,air,height,hitTest,launchHeight,walkHeight,localLift):
          stepParakiteFollowFlight(state,input,1/120,config,worldmap.wind.direction_deg,height,hitTest,walkHeight);
        if(flightLesson)stepParakiteLesson(flightLesson.progress,previousFlight,state,input,1/120,height);
        time+=1/120;accumulator-=1/120;
      }
      updateFlightPresentation(dt,flightPose(),input.turn);
      feedbackTime+=dt;
      if(options.haptics?.()!==false&&feedbackTime>.12&&pad?.vibrationActuator?.playEffect){
        feedbackTime=0;const strength=state.grounded?0:Math.min(.45,Math.abs(state.turbulence)*.07+Math.max(0,state.load-1)*.15);
        if(strength>.025)Promise.resolve(pad.vibrationActuator.playEffect('dual-rumble',{duration:110,strongMagnitude:strength*.4,weakMagnitude:strength})).catch(()=>{});
      }
      // After a crash he unhooks by himself once he has lain still a moment: a crash leaves neither the
      // attitude nor the room to relaunch. The guided tour and lessons keep their own retry.
      if(state.grounded&&(state.collapsed||state.impact)&&!flightLesson&&!state.guidedParakite){crashRest+=dt;if(crashRest>=CRASH_REST_S)detachAfterCrash();}
      else crashRest=0;
    }
    orbitAtCamera();
  }
  // On a helix the chase boom swings into the bole: the camera orbits the trunk's axis instead,
  // outside the handrail and a little behind him (follow-camera.js createStairOrbit), and turns the
  // walk's yaw to match so the stick reads against what is on screen. Behind is the way he has been
  // going on the flight (down while on the rail; over the rail on a vault, behind is the bole, so
  // the vault keeps the side it had). Galleries and dwellings crowd the flight: the solid boom
  // pulls the eye in toward him when one crosses the sight.
  const stairEye=new T.Vector3(),stairLook=new T.Vector3(),stairOrbit=createStairOrbit(),stairBoom=createSolidBoom(),villageBoom=createSolidBoom(),stairChest=new T.Vector3(),stairCat=new T.Vector3(),stairHim=new T.Vector3(),stairAim=new T.Vector3();let stairOn=false,stairSpot=0,stairSpotEased=null;
  // The stair eye's fallbacks after the orbit's own place: [radians round the trunk from him, on the orbit's side;
  // metres out from his radius; metres above his feet]. Found clear by a sweep round the village helix (camera-hunt).
  const STAIR_SPOTS=[[.4,2.5,2],[1.05,4,2.6],[1.4,6,4],[1.4,6,-1],[0,2,1]];
  function stairCamera(dt){
    const s=state,r=s.stair,ax=r.matrix[12],ay=r.matrix[13],ox=s.x-ax,oy=s.y-ay;
    // Which way round the axis going up the flight turns.
    const a=stairPoint(r,s.u-.5),b=stairPoint(r,s.u+.5),upTurn=Math.sign(Math.atan2(Math.sin(Math.atan2(b[1]-ay,b[0]-ax)-Math.atan2(a[1]-ay,a[0]-ax)),Math.cos(Math.atan2(b[1]-ay,b[0]-ax)-Math.atan2(a[1]-ay,a[0]-ax))))||1;
    const going=s.stairPhase==='rail'?-1:s.stairPhase==='vault'?0:Math.abs(s.stairV)>.3?Math.sign(s.stairV):0;
    const feet=s.z-(s.hopZ??0);
    const from=stairOn?null:{psi:Math.atan2(-camera.position.z-ay,camera.position.x-ax),rho:Math.hypot(camera.position.x-ax,-camera.position.z-ay),z:camera.position.y};
    if(!stairOn){stairOrbit.reset();stairBoom.reset();stairSpot=0;stairSpotEased=null;stairOn=true;}
    const him=Math.atan2(oy,ox),eye=stairOrbit.place({psi:him,rho:Math.hypot(ox,oy),z:feet,dir:going*upTurn},dt,from);
    // Aim a little ahead of him along the way the camera faces, at chest height.
    const ahead=stairOrbit.side*upTurn,f=stairFrame(r,s.u);
    stairLook.set(s.x+f.up[0]*ahead*.8,feet+1.2,-(s.y+f.up[1]*ahead*.8));
    // In a game of tag the aim leans toward the other player (at most 3 m, so he stays well in frame) and the eye
    // stands further out to take both in.
    const partner=view==='chase'?options.tagPartner?.()??null:null;let reach=0;
    if(partner){
      const dx=partner.x-s.x,dy=partner.y-s.y,dz=partner.z+.8-(feet+1.2),d=Math.hypot(dx,dy,dz),k=Math.min(.3*d,3)/Math.max(d,.001);
      stairLook.x+=dx*k;stairLook.y+=dz*k;stairLook.z-=dy*k;reach=Math.min(6,d*.25);
    }
    // The orbit's eye sits behind him along the flight, where a gallery, a dwelling or the turn above can shut the
    // sight (coming down most of all). Then it moves to the first clear one of a few places round the trunk from him,
    // eased in the trunk's own coordinates (angle round, distance out, height) so it never cuts across the bole.
    const rhoHim=Math.hypot(ox,oy),base=Math.atan2(Math.sin(eye.psi-him),Math.cos(eye.psi-him)),turn=Math.sign(base)||1;
    const orbitSpot=[Math.abs(base),eye.rho-rhoHim+reach,eye.z-feet+reach*.3];
    if(sightTest){
      const chest=[s.x,s.y,feet+1.2];
      const place=([round,out,up])=>[ax+Math.cos(him+turn*round)*(rhoHim+out),ay+Math.sin(him+turn*round)*(rhoHim+out),feet+up];
      // In tag a spot that also sees the cat scores 2.5 m more, and the far side of the trunk is offered too: the cat
      // behind the bole is the usual way to lose it on a helix.
      const cat=partner?[partner.x,partner.y,partner.z+.7]:null;
      const clearM=spot=>{const e=place(spot);return Math.min(4.5,sightClear(sightTest,chest,e)*Math.hypot(e[0]-chest[0],e[1]-chest[1],e[2]-chest[2]))+(cat&&!sightTest(e,cat,.15)?2.5:0);};
      const spots=[orbitSpot,...STAIR_SPOTS,...(cat?STAIR_SPOTS.map(([r,o,u])=>[-r,o,u]):[])],good=cat?5:4;
      // Keep the current choice unless it has closed in or another is clearly better, so the eye does not hunt.
      const held=Math.min(stairSpot,spots.length-1),heldM=clearM(spots[held]);
      if(heldM<good){let best=held,bestM=heldM;for(let i=0;i<spots.length&&bestM<good;i++){if(i===held)continue;const m=clearM(spots[i]);if(m>bestM+.8){best=i;bestM=m;}}stairSpot=best;}
      const goal=spots[stairSpot];stairSpotEased??=[...goal];
      for(let i=0;i<3;i++)stairSpotEased[i]+=(goal[i]-stairSpotEased[i])*(1-Math.exp(-dt*3));
      const p=place(stairSpotEased);stairEye.set(p[0],p[2],-p[1]);
    }else stairEye.set(ax+Math.cos(eye.psi)*eye.rho,eye.z,-(ay+Math.sin(eye.psi)*eye.rho));
    stairChest.set(s.x,feet+1.2,-s.y);if(sightTest)stairBoom.place(stairEye,stairChest,sightTest,dt);
    // In tag the aim leans from him toward the cat as far as it must (up to halfway) to hold them both in the frame.
    if(partner){
      const half=.75*camera.fov*Math.PI/360,toCat=stairCat.set(partner.x,partner.z+.7,-partner.y).sub(stairEye),toHim=stairHim.copy(stairChest).sub(stairEye);
      for(let f=Math.min(.3*Math.hypot(partner.x-s.x,partner.y-s.y,partner.z-feet),3)/Math.max(1,Math.hypot(partner.x-s.x,partner.y-s.y,partner.z-feet));f<=.5;f+=.05){
        stairLook.copy(toHim).lerp(toCat,f).add(stairEye);const aim=stairAim.copy(stairLook).sub(stairEye);
        if(aim.angleTo(toCat)<=half&&aim.angleTo(toHim)<=half)break;
      }
    }
    camera.position.copy(stairEye);camera.lookAt(stairLook);
    const d=stairLook.clone().sub(camera.position);yaw=Math.atan2(-d.x,-d.z);pitch=Math.atan2(d.y,Math.hypot(d.x,d.z));
  }
  function follow(dt,distance,heading,lift=0,presentation={}){
    const {direct=false,introProgress=0,rangeEase,rangeStart=false,groundRange=false}=presentation;
    target.copy(character.object.position).add(new T.Vector3(0,(config.modes[mode]?2.7:1.1*characterConfig.scale)+lift,0));
    // On foot the aim follows his height on a critically damped spring (Unity's
    // SmoothDamp) instead of riding it: in a jump he rises in the frame while the
    // world holds still, and touchdown eases in rather than jolting, since the
    // aim's speed and acceleration stay continuous. The bound is soft: the
    // further he gets from the aim (JUMP_FRAME_M is far), the quicker it follows.
    if(dive&&aimY!==null)aimY+=dive.vz*dt;  // the spring takes up only what is left of a fall
    const gap=target.y-(aimY??target.y),w=2*(1+(gap/JUMP_FRAME_M)**2)/(AIM_S-.26*treeFraming),x=w*dt,decay=1/(1+x+.48*x*x+.235*x*x*x);
    if(snap||aimY===null||mode!=='walk'||state?.mode==='climb'){aimY=target.y;aimV=0;}
    else{const pull=(aimV-w*gap)*dt;aimV=(aimV-w*pull)*decay;aimY=target.y+(pull-gap)*decay;}
    // The jump spring must never leave the aim buried in an uphill floor.
    target.y=Math.max(aimY,height(target.x,-target.z)+.9*characterConfig.scale);
    const profile=policy();
    if(groundRange)distance=range.update(camera.position,target,distance,rangeEase,rangeStart,Math.min(distance,4.6*characterConfig.scale),profile.follow_max_distance_m>0?profile.follow_max_distance_m*characterConfig.scale:Infinity);
    const angle=heading-Math.PI/2+yaw;
    // With a wall behind the boom it would pull in to his head. Find the first spot round him that sees him from far
    // enough (follow-camera.js sightClear): rising over him, else swinging round, else both, else the clearest there
    // is. Lift and swing are offsets of their own on top of the director's view (which would undo a change to yaw);
    // they hold while the spot is still clear and the plain view is not, and ease away once it is.
    const solids=mode==='walk'&&sightTest?(villageDeck()||tagPartner?sightTest:wallsOnly):null;
    let craneGoal=0,swingGoal=0;
    if(solids&&!snap&&!drag){
      const core=[target.x,-target.z,target.y];
      const eyeAt=(a,p)=>[core[0]+Math.sin(a)*Math.cos(p)*distance,core[1]-Math.cos(a)*Math.cos(p)*distance,core[2]-Math.sin(p)*distance];
      const clearM=(a,p)=>sightClear(solids,core,eyeAt(a,p))*distance,want=Math.min(2.4,distance*.8);
      const lifted=up=>Math.max(CRANE_FLOOR,pitch-up);
      if(clearM(angle,pitch)<want){
        if((crane>.01||Math.abs(craneSwing)>.01)&&clearM(angle+craneSwing,lifted(crane))>=want){craneGoal=crane;swingGoal=craneSwing;}
        else{
          let best=null;
          for(const [turn,up] of CRANE_SPOTS){
            const m=clearM(angle+turn,lifted(up));
            if(m>=want){best={turn,up,m};break;}
            if(!best||m>best.m+.3)best={turn,up,m};
          }
          craneGoal=best.up;swingGoal=best.turn;
        }
      }
    }
    crane+=(craneGoal-crane)*(1-Math.exp(-dt*(craneGoal>crane?6:2)));
    craneSwing+=(swingGoal-craneSwing)*(1-Math.exp(-dt*(swingGoal?4:1.5)));
    const shown=Math.max(Math.min(pitch,CRANE_FLOOR),pitch-crane),swung=angle+craneSwing;
    chase.set(target.x+Math.sin(swung)*Math.cos(shown)*distance,target.y-Math.sin(shown)*distance,target.z+Math.cos(swung)*Math.cos(shown)*distance);

    if(shot&&mode!=='walk')shot=null;
    boom.place(camera.position,target,chase,dt,snap||direct);
    // In the village the dwellings, galleries and bridges crowd the boom: keep the sight to him clear of them.
    // So do a game of tag's wider two-shot, which would otherwise swing the eye into a trunk or a wall. Elsewhere on
    // foot only buildings, walls and rock count: a forest's trunks would pump the boom, and the spotlight opens them.
    if(mode==='walk'&&sightTest)villageBoom.place(camera.position,target,villageDeck()||tagPartner?sightTest:notLogs,dt);else villageBoom.reset();
    const baseEyeY=camera.position.y;
    clearTerrainBoom(camera.position,target,height,cameraTerrainRadius(camera));
    const requiredLift=camera.position.y-baseEyeY;
    terrainLift=snap?requiredLift:Math.max(requiredLift,terrainLift*Math.exp(-dt*3));
    camera.position.y=baseEyeY+terrainLift;
    const lowerGoal=profile.screen_lower_fraction;
    framedLower=snap||framedLower===null?lowerGoal:framedLower+(lowerGoal-framedLower)*(1-Math.exp(-dt*5));
    const lowerFraction=framedLower;
    framingSubject.copy(character.object.position).addScaledVector(T.Object3D.DEFAULT_UP,1.1*characterConfig.scale);
    if(mode==='walk'&&framingHead&&framingFeet.length){
      character.object.updateWorldMatrix(true,true);framingHead.getWorldPosition(framingSubject);
      for(const foot of framingFeet)framingSubject.addScaledVector(foot.getWorldPosition(framingFoot),1/framingFeet.length);
      framingSubject.multiplyScalar(.5);
    }
    // Aim into actual travel without offsetting the boom pivot. A short
    // filtered horizontal lead gives landings room, even during a side jump.
    manualLeadDelay=Math.max(0,manualLeadDelay-dt);
    const vx=state?.vx??0,vy=state?.vy??0;
    const movingBack=-Math.sin(yaw)*vx+Math.cos(yaw)*vy<-.15*Math.hypot(vx,vy);
    const lead=onGroundMoves()&&profile.screen_lower_fraction>0&&!drag&&!manualLeadDelay&&!movingBack;
    leadGoal.set(lead?vx*.19:0,0,lead?-vy*.19:0).clampLength(0,1.5*characterConfig.scale);
    if(snap)groundLead.set(0,0,0);
    else groundLead.lerp(leadGoal,1-Math.exp(-dt*9));
    leadAim.copy(target).addScaledVector(groundLead,mode==='walk'?1:0);
    composeFollowView(camera,leadAim,lowerFraction,framingSubject,mode==='walk'?treeFraming:0);snap=false;
    if(shot?.path){
      // The first load's flight (opening-shot.js): its own path and aim, then from `settle` on an ease onto the live chase view.
      shot.raw.copy(camera.position);shot.aim.copy(camera.quaternion);shot.t+=dt;
      const k=tourEase(Math.max(0,shot.t-shot.settle)/(shot.seconds-shot.settle));
      shot.path(shot.t,camera.position,shot.look);
      shot.basis.lookAt(camera.position,shot.look,T.Object3D.DEFAULT_UP);
      camera.quaternion.setFromRotationMatrix(shot.basis).slerp(shot.aim,k);
      camera.position.lerp(shot.raw,k);
      camera.fov=shot.fov+(62-shot.fov)*k;camera.updateProjectionMatrix();
      clearCameraTerrain(camera.position,height,cameraTerrainRadius(camera));
      if(shot.t>=shot.seconds)shot=null;
    }else if(shot){
      shot.raw.copy(camera.position);shot.aim.copy(camera.quaternion);shot.t+=dt;
      const u=Math.min(1,shot.t/(shot.seconds??SHOT_S)),k=Math.max(introProgress,introShotEase(u));
      camera.position.lerpVectors(shot.from,shot.raw,k);camera.quaternion.slerpQuaternions(shot.q,shot.aim,k);
      camera.fov=shot.fov+(62-shot.fov)*k;camera.updateProjectionMatrix();
      clearCameraTerrain(camera.position,height,cameraTerrainRadius(camera));
      if(k>=1)shot=null;
    }
  }
  // Velocity is the keys held this frame and nothing else, so releasing them stops dead. The orbit
  // target follows as it does on foot, which is what the scenery shadow and forest focus read.
  function updateFly(dt){
    look.set(pitch,yaw,0);camera.quaternion.setFromEuler(look);
    forward.set(0,0,-1).applyQuaternion(camera.quaternion);side.set(1,0,0).applyQuaternion(camera.quaternion);
    const held=(a,b)=>(keys.has(a)?1:0)-(keys.has(b)?1:0),v=forward.multiplyScalar(held('KeyW','KeyS')).addScaledVector(side,held('KeyD','KeyA'));
    v.y+=held('KeyR','KeyF');
    if(v.lengthSq()>0)camera.position.addScaledVector(v.normalize(),(keys.has('ShiftLeft')||keys.has('ShiftRight')?characterConfig.walk.run_mps:FLY_SPEED_MPS)*dt);
    clearCameraTerrain(camera.position,height,cameraTerrainRadius(camera));
    orbitAtCamera();
  }
  function updateWalk(dt,x,y){
    // Latch the movement basis during a held direction so automatic camera
    // rotation cannot turn a straight run into a spiral. Manual look still steers it.
    if(movementYaw===null||Math.hypot(x-lastInput[0],y-lastInput[1])>.15||(!x&&!y))movementYaw=yaw;
    lastInput=[x,y];
    // On a stair the camera follows him round the bole, so forward is its live yaw, not the one held at the press.
    const basis=view==='first'||state.mode==='stair'?yaw:movementYaw;
    forward.set(-Math.sin(basis),0,-Math.cos(basis));side.set(Math.cos(basis),0,-Math.sin(basis));
    const movement=forward.clone().multiplyScalar(y).addScaledVector(side,x);
    const before=state.speed??0,beforeMode=state.mode,fromX=state.x,fromY=state.y,fromZ=state.z;
    const water=options.walkHeight?.waterAt;
    const busy=character.attacking===true;
    const stunned=onGroundMoves()&&options.combatStun?.();
    const dodgeRequest=queuedSlide&&(tuckHeld||(state.speed??0)<(characterConfig.walk.slide?.min_mps??0));
    const planted=stunned||character.charging&&state.grounded&&!dodgeRequest;
    const input={x:planted?0:movement.x,y:planted?0:-movement.z,run:(state.mode==='swim'?runToggled:tuckHeld)&&!planted,run_amount:planted?0:runStick,jump:!stunned&&actionHeld,tuck:tuckHeld,stick:[x,y],pitch,branch:queuedBranch,slide:!stunned&&queuedSlide};
    // A dev puppet (client/web/tools/puppet.cjs) steers in the world frame instead of the camera's, through the
    // same walking, balance and collision as a player. It returns {x, y, run} (x east, y north) or null to let go.
    const drive=puppet?.(state);
    if(drive){input.x=drive.x;input.y=drive.y;input.stick=drive.stick??[0,Math.hypot(drive.x,drive.y)];input.run=!!drive.run;input.run_amount=drive.run?1:0;input.jump=!!drive.jump;if(drive.pitch!==undefined)input.pitch=drive.pitch;}
    // On a stair, what the stick meant when it was pressed (up or down the flight, out over the rail)
    // holds while it stays put: the camera orbits round him and changes sides under a held push.
    if(state.mode==='stair'&&!drive&&(x||y)){
      if(!stairIntent||Math.hypot(x-stairIntent.x,y-stairIntent.y)>.15){
        const f=stairFrame(state.stair,state.u),m=Math.hypot(input.x,input.y)||1;
        stairIntent={x,y,flight:[(input.x*f.up[0]+input.y*f.up[1])/m,(input.x*f.out[0]+input.y*f.out[1])/m]};
      }
      input.flight=stairIntent.flight;
    }else stairIntent=null;
    // Hunting: under the water and moving with a will, he is drawn a little toward the fish he is going for (hunt.js).
    if(state.mode==='swim'&&state.under&&dt>0&&Math.hypot(state.vx??0,state.vy??0,state.vz??0)>2){
      const pull=options.huntPull?.([state.x,state.y,state.z+.6],[state.vx,state.vy,state.vz]);
      if(pull)state={...state,vx:state.vx+pull[0]*dt*5,vy:state.vy+pull[1]*dt*5,vz:state.vz+pull[2]*dt*5};
    }
    if(tape&&dt>0)tape.frames.push([1,input,Math.round(dt*1e4)/1e4]);
    state=stepMoves(state,input,dt,characterConfig.walk,
      {height:walkHeight,hitTest,waterAt:water,floorHeight:options.walkHeight?.floorHeight??options.floorHeight??height,balance:options.balance,holds:options.holds,tops:options.tops,ropes:options.ropes,iceAt:options.walkHeight?.iceAt,skate:options.skate});
    // The cats and his parked wagon are solid to him (shared/play/contact.js), where the ground beside them holds him.
    if(options.solids&&state.grounded!==false&&(!state.mode||state.mode==='ground')){
      const at=pushClear(state,.3,options.solids(state)),z=at&&safeWalkGround(at[0],at[1],characterConfig.walk,walkHeight,hitTest);
      if(Number.isFinite(z)&&Math.abs(z-state.z)<=characterConfig.walk.max_step_m)state={...state,x:at[0],y:at[1],z};
    }
    // Falling with the wing out: the wing takes him (a jump's fall, or a step off an edge).
    if(walkWing&&fr&&(!state.mode||state.mode==='walk')&&state.grounded===false&&(state.vz??0)<-2){
      state=startFreeride(fr.config,{x:state.x,y:state.y,z:state.z,heading:state.heading,vx:state.vx??0,vy:state.vy??0,vz:Math.max(state.vz,-6),mount:'foot',wing:true,grounded:false});
      enterFreeride();return;
    }
    if(stunned||state.dodging)character.interruptAttack?.();
    // Falling to deep water, or still going down through it: the body (character.js) and the camera make it a dive.
    const pool=(state.plunge||state.grounded===false&&(!state.mode||state.mode==='ground')&&(state.vz??0)<-4)?water?.(state.x+(state.vx??0)*.3,state.y+(state.vy??0)*.3):null;
    const drop=pool?state.z-pool.surface_z:0;
    dive=state.plunge?{phase:'plunge'}:pool&&pool.depth>=(characterConfig.walk.swim.plunge_depth_m??Infinity)&&(dive||drop>3)?{phase:'air'}:null;
    if(dive)Object.assign(dive,{vx:state.vx??0,vy:state.vy??0,vz:state.vz??0,height_m:drop,speed:Math.hypot(state.vx??0,state.vy??0,state.vz??0)});
    // He comes out of the plunge swimming under, where the fish are; Shift brings him up as always.
    if(beforeMode!=='swim'&&state.plunge)runToggled=true;
    if(queuedBranch)message=state.mode==='climb'?'No branch within reach · climb or circle toward a limb':'';
    else if(x||y)message='';
    queuedBranch=false;queuedSlide=false;
    if(state.mode==='branch'&&beforeMode!=='branch')movementYaw=null;
    const climbing=state.mode==='climb',
      // Stepping off the bark onto the floor is already walking to look at, even
      // though the core still reports the climb until the eased step ends.
      onBark=climbing&&state.climbPhase!=='dismount'||state.mode==='wall'&&['face','hang','leap'].includes(state.wallPhase),branching=state.mode==='branch',swimming=state.mode==='swim';
    character.object.position.set(state.x,state.z,-state.y);
    // Where the model faces now versus where it travels: a big gap asks for a pivot.
    const facing=new T.Vector3(0,0,1).applyQuaternion(character.object.quaternion),goalYaw=state.heading+Math.PI/2,turn=goalYaw-Math.atan2(facing.x,facing.z);
    // Running along a wall he leans into it (the model's +X is his left).
    const walling=state.mode==='wall'&&!['mantle','face','leap','hang','bound','vault'].includes(state.wallPhase),wallRun=walling&&state.wallPhase==='run';
    if(onBark)character.object.quaternion.setFromAxisAngle(new T.Vector3(0,1,0),state.heading+Math.PI/2);
    else if(state.speed>0||walling){
      const goal=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),state.heading+Math.PI/2);
      if(wallRun){const n=state.wallN,wallLeft=n[0]*Math.sin(state.heading)-n[1]*Math.cos(state.heading)>0;goal.multiply(wallLean.setFromAxisAngle(LEAN_AXIS,wallLeft?-.4:.4));}
      character.object.quaternion.slerp(goal,1-Math.exp(-dt*14));
    }
    const jumping=state.jumpPhase&&state.jumpPhase!=='grounded';
    // A rope ahead of him: he looks up at it as he runs, and once in the air his paws go out to it (wall-pose.js).
    const ropeGoal=ropeAhead(state,options.ropes),ropeReach=ropeGoal&&state.grounded===false?{...state,mode:'toward-rope',rope:ropeGoal.rope,near:Math.max(0,Math.min(1,(4.2-ropeGoal.far)/2.2))}:null;
    if(ropeGoal||ropeLook)character.lookAt(ropeGoal?{x:ropeGoal.rope.x,y:ropeGoal.rope.y,z:Math.min(ropeGoal.rope.z,state.z+4)}:null);
    ropeLook=!!ropeGoal;
    // On rock: which way he is moving over the face [across, up], 0..1, for his reaching paws and the climbing clip under them.
    const onRock=onBark&&state.mode==='wall'?state:null;let rock=null,rockClimb=null;
    if(onRock){const n=state.wallN,dx=(state.x-fromX)/Math.max(dt,1e-3),dy=(state.y-fromY)/Math.max(dt,1e-3),up=(state.z-fromZ)/Math.max(dt,1e-3),across=dx*-n[1]+dy*n[0];
      const still=state.wallPhase!=='face'||Math.hypot(across,up)<.25;rock={...state,stride:[Math.max(-1,Math.min(1,across/1.8)),Math.max(-1,Math.min(1,up/2.2))]};
      rockClimb={climbPhase:still?'grip':undefined,vz:up,around:across};}
    // On a village stair: the treads under each foot, and the vault and handrail slide scrubbed by
    // the core's own progress (the rail slide loops on its clock).
    const stair=state.mode==='stair'?state:null,stairClips=characterConfig.stair_clips;
    const stairName=stair&&stairClips?{vault:stairClips.vault,rail:stairClips.rail}[stair.stairPhase]:null,stairClip=character.actions?.[stairName]?stairName:null;
    const clipLength=stairClip?character.actions[stairClip].getClip().duration:1;
    const stairTime=!stairClip?undefined:stair.stairPhase==='vault'?(stair.stairProgress??0)*clipLength:stair.stairTime%clipLength;
    const floorUnder=state.mode==='wall'&&['face','hang','leap'].includes(state.wallPhase)?()=>state.z-2:stair?(x,y)=>stair.stairPhase==='walk'||stair.stairPhase==='hop'?stairFloor(stair.stair,stair.u,x,y):stair.z-2:state.deck?()=>state.groundZ:characterHeight;
    const bal=state.balance,down=bal&&bal.phase!=='steady'&&bal.phase!=='stumble';
    if(bal){const p=options.balance.config.phases;bal.progress=bal.phase==='trip'?bal.t/p.trip_s:bal.phase==='recover'?bal.t/p.recover_s:0;}
    // The gait follows the speed the feet actually have, not a key.
    const gait=gaitFor(state.speed,characterConfig.walk,characterConfig.clips);
    // On skates he stands a blade's height over the ice, and moving he strides (skates.js) instead of walking.
    const blade=state.skates?options.skateRig?.wear(true,characterConfig.scale)??0:0;
    if(blade&&!down&&!jumping&&!state.sliding&&!state.dodging&&state.speed>.3)
      character.update(dt,'idle',state.speed,{...options.skateRig.stride(dt,{speed:state.speed,pushing:Math.hypot(input.x,input.y)>.1,scale:characterConfig.scale}),balance:bal,turnRate:state.turnRate,accel:dt>0?(state.speed-before)/dt:0,groundZ:state.z});
    else{character.object.position.y+=blade;
    character.update(dt,onBark?'climb':swimming?'swim':down?'balance':walling?'run':jumping?'jump':state.speed>.05?gait:'idle',swimming?Math.hypot(state.speed,state.vz??0):walling?Math.max(state.wallSpeed,characterConfig.walk.run_mps*.7):state.speed,{balance:bal,dive,slide:state.sliding||state.dodging?state:null,climb:onBark?rockClimb??state:null,wall:rock??(state.wallPhase==='vault'||state.mode==='swing'?state:ropeReach),holds:options.holds,rockHeight:walkHeight,swim:swimming?state:null,jump:jumping&&!climbing&&!swimming&&!walling?state:null,turnRate:state.turnRate,accel:dt>0?(state.speed-before)/dt:0,facing:state.speed>.05?Math.atan2(Math.sin(turn),Math.cos(turn)):0,groundZ:branching||walling?state.z:stair?state.z-(state.hopZ??0):floorUnder(state.x,state.y)+blade,groundHeight:branching||walling?()=>state.z:blade?(x,y)=>floorUnder(x,y)+blade:floorUnder,knock:state.knock,knockSide:state.knockSide,bodyClip:stairClip??undefined,bodyTime:stairTime});}
    if(adrift&&parkedWing){
      adrift.left-=dt;adrift.y=Math.max(-3.5,adrift.y-dt);rig.position.x+=adrift.x*dt;rig.position.y+=adrift.y*dt;rig.position.z+=adrift.z*dt;
      const under=water?.(rig.position.x,-rig.position.z);if(adrift.left<=0||under&&rig.position.y<under.surface_z){adrift=parkedWing=null;rig.visible=false;}
    }else adrift=null;
    if(parkedWing)rig.userData.flightUpdate?.(dt,parkedWing);
    const profile=policy();let distanceFollow=false,distanceEase=0,distanceStart=false;
    // Tag: the camera looks past him along the line to the other player, a little to one side so he
    // never hides them, and pulls back and up as they part. It eases in and out over a second, and a
    // manual look holds it off for tagQuiet seconds. The usual follow resumes when the game ends.
    const partner=view==='chase'&&!state.mode?options.tagPartner?.()??null:null;
    if(partner&&tagWeight<.05){const dx=partner.x-state.x,dy=partner.y-state.y;tagSide=Math.sign(Math.atan2(Math.sin(yaw-Math.atan2(-dx,dy)),Math.cos(yaw-Math.atan2(-dx,dy))))||1;}
    if(partner)tagPartner=partner;
    const wasTag=tagWeight>.5;tagWeight+=((partner?1:0)-tagWeight)*(1-Math.exp(-dt*2.5));tagQuiet=Math.max(0,tagQuiet-dt);
    if(wasTag&&tagWeight<=.5)director.reset();
    if(view==='chase'&&tagWeight<=.5){const auto=director.step(dt,yaw,pitch,state.heading-Math.PI/2,state.speed>.15&&!busy,profile,drag,climbing,Math.hypot(state.x-fromX,state.y-fromY));yaw=auto.yaw;pitch=auto.pitch;boom.rotate(auto.transport??0);distanceFollow=auto.distanceFollow??false;distanceEase=auto.distanceEase??0;distanceStart=auto.distanceStart??false;}
    if(view==='chase'&&!shot){
      // A dive is seen from over his shoulder, looking down past him at what he is falling to, then levels under the water.
      if(dive&&!drag&&!tagQuiet&&tagWeight<=.5)pitch+=((dive.phase==='air'?-1.12:-.5)-pitch)*(1-Math.exp(-dt*(dive.phase==='air'?3.2:1.8)));
      const wide=62+(dive?16*Math.min(1,dive.speed/45):0);
      if(Math.abs(camera.fov-wide)>.05){camera.fov+=(wide-camera.fov)*(1-Math.exp(-dt*(dive?4:2.2)));camera.updateProjectionMatrix();}
    }
    let tagReach=0;
    if(view==='chase'&&tagPartner&&tagWeight>.01){
      const dx=tagPartner.x-state.x,dy=tagPartner.y-state.y,d=Math.hypot(dx,dy);
      // Close in (under 5 m) the cat can circle him faster than the view turns: stand back, look down more, turn quicker.
      const near=Math.max(0,Math.min(1,(5-d)/5));
      tagReach=tagWeight*(Math.min(7,d*.3)+near*2.5);
      // Hidden from the eye behind a trunk or a house for a moment: swing to the first angle that sees them both.
      // Not during a shot (the pan down after fast travel): its eye is kilometres up, and every ray from there
      // to the cat crossed every trunk and dwelling on the way.
      if(sightTest&&!shot){
        const cat=[tagPartner.x,tagPartner.y,tagPartner.z+.7],eye=[camera.position.x,-camera.position.z,camera.position.y];
        tagHidden=sightTest(eye,cat,.15)?tagHidden+dt:0;tagCheck-=dt;
        const reach=camera.position.distanceTo(target),chest=[target.x,-target.z,target.y],line=Math.atan2(-dx,dy);
        const from=(a,lift=0)=>[chest[0]+Math.sin(a)*Math.cos(pitch-lift)*reach,chest[1]-Math.cos(a)*Math.cos(pitch-lift)*reach,chest[2]-Math.sin(pitch-lift)*reach];
        const both=(a,lift=0)=>{const e=from(a,lift);return !sightTest(e,cat,.15)&&!sightTest(e,chest,.15);};
        if(tagHidden>.35){
          // No side sees both (a house between them): rise and look over it.
          const swing=TAG_SWINGS.map(o=>o*tagSide).find(o=>both(line+o));
          // Lifting only helps a near cat: a far one would leave the top of the frame, where hidden beats lost.
          if(swing!==undefined){tagSwing=Math.abs(swing);tagSide=Math.sign(swing);tagLift=0;}else tagLift=d>10?0:both(line+tagSide*tagSwing,.5)?.5:.8;
          tagHidden=0;tagCheck=1;
        }else if(tagCheck<=0&&(tagSwing!==.32||tagLift)){
          // Once a second, back to the usual framing when it would see them both again.
          if(both(line+tagSide*.32)){tagSwing=.32;tagLift=0;}tagCheck=1;
        }
      }
      if(d>.8&&!drag&&!tagQuiet){
        // On a cut (snap) the view is new anyway: straight to the cat, rather than turning to it on screen.
        const goal=Math.atan2(-dx,dy)+tagSide*tagSwing,k=snap?1:1-Math.exp(-dt*(3+3*near)*tagWeight);
        yaw+=Math.atan2(Math.sin(goal-yaw),Math.cos(goal-yaw))*k;
        // Never so steep the cat leaves the top of the frame: its elevation from the eye stays inside 80% of the half view.
        const ex=tagPartner.x-camera.position.x,ey=tagPartner.y+camera.position.z,inView=Math.atan2(tagPartner.z+.6-camera.position.y,Math.hypot(ex,ey))-.8*camera.fov*Math.PI/360;
        pitch+=(Math.max(CRANE_FLOOR+.15,inView,profile.pitch-Math.min(.22,d/60)-.25*near-tagLift)-pitch)*k;
      }
    }
    if(!partner&&tagWeight<.01){tagPartner=null;tagSwing=.32;tagHidden=0;tagLift=0;}
    character.object.visible=view==='chase';
    if(fr&&walkWing){hipsBone?.getWorldPosition(walkHips);fr.rig.update(dt,{...state,scale:characterConfig.scale,unicycle:false,wing:true,hips:walkHips});}
    if(view==='first'){
      camera.position.set(state.x,state.z+1.65*characterConfig.scale,-state.y);
      look.set(pitch,yaw,0);camera.quaternion.setFromEuler(look);snap=false;
    }else {
      // Preserve continuous tree framing while using the authored per-mode goals.
      // Heading, pitch and ground trailing range retain their travel-based curve.
      const treePlay=['climb','branch','tree-jump'].includes(state.mode),blend=1-Math.exp(-dt*5);
      treeFraming+=((treePlay?1:0)-treeFraming)*blend;
      framedDistance=snap||framedDistance===null?profile.distance:framedDistance+(profile.distance-framedDistance)*blend;
      framedLift=snap?profile.lift:framedLift+(profile.lift-framedLift)*blend;
      follow(dt,(framedDistance+tagReach)*characterConfig.scale,Math.PI/2,framedLift*characterConfig.scale,{direct:distanceFollow,introProgress:distanceEase,groundRange:profile.follow_distance_m>0,rangeEase:distanceFollow?distanceEase:undefined,rangeStart:distanceStart});
      if(state.mode==='stair')stairCamera(dt);else stairOn=false;
    }
    // Below the water's surface, the client tints and fogs the view (main.js).
    const overhead=water?.(camera.position.x,-camera.position.z);underwater=!!overhead&&camera.position.y<overhead.surface_z;
  }
  function updateCarried(dt,pad){
    const [rx,ry]=looking(pad);
    if(rx||ry)director.manual();yaw-=rx*dt*1.6;pitch=Math.max(-1.35,Math.min(1.35,pitch-ry*dt*1.4));
    const p=carried??state;
    character.object.position.set(p.x,p.z,-p.y);character.object.quaternion.setFromAxisAngle(new T.Vector3(0,1,0),p.heading+Math.PI/2);
    character.update(dt,'idle',0,{groundZ:p.z,groundHeight:()=>p.z});
    character.object.visible=view==='chase';
    if(view==='first'){camera.position.set(p.x,p.z+1.65*characterConfig.scale,-p.y);look.set(pitch,yaw,0);camera.quaternion.setFromEuler(look);snap=false;}
    else {const p=policy();follow(dt,p.distance*characterConfig.scale,Math.PI/2,p.lift);}
    orbit.target.copy(camera.position);
  }
  function flightPose(){
    if(!previousFlight||state.grounded)return state;
    // Render between physics ticks so both the pilot and camera aim move on
    // every frame. The simulation and instruments keep the current state.
    const pose={...state},alpha=accumulator*120;
    for(const key of ['x','y','z','pitch','bank','speed','pilotPitch','pilotRoll'])pose[key]=(previousFlight[key]??0)+((state[key]??0)-(previousFlight[key]??0))*alpha;
    const headingChange=state.heading-previousFlight.heading;
    pose.heading=previousFlight.heading+Math.atan2(Math.sin(headingChange),Math.cos(headingChange))*alpha;
    if(state.coupled&&previousFlight.coupled){
      pose.coupled={...state.coupled};
      for(const key of ['pilotPosition','wingPosition'])pose.coupled[key]=state.coupled[key].map((v,i)=>previousFlight.coupled[key][i]+(v-previousFlight.coupled[key][i])*alpha);
      pose.coupled.lineSlackM=previousFlight.coupled.lineSlackM+(state.coupled.lineSlackM-previousFlight.coupled.lineSlackM)*alpha;
      if(state.coupled.lineSlackBySideM&&previousFlight.coupled.lineSlackBySideM)
        pose.coupled.lineSlackBySideM=state.coupled.lineSlackBySideM.map((value,i)=>
          previousFlight.coupled.lineSlackBySideM[i]+(value-previousFlight.coupled.lineSlackBySideM[i])*alpha);
    }
    if(state.rotation&&previousFlight.rotation){
      pose.rotation={...state.rotation};
      pose.rotation.pressure=state.rotation.pressure.map((value,i)=>previousFlight.rotation.pressure[i]+(value-previousFlight.rotation.pressure[i])*alpha);
      for(const body of ['pilot','wing']){
        const orientation=interpolatedAttitude.fromArray(previousFlight.rotation[body].orientation)
          .slerp(nextAttitude.fromArray(state.rotation[body].orientation),alpha).toArray();
        pose.rotation[body]={...state.rotation[body],orientation};
      }
    }
    return pose;
  }
  function updateFlightPresentation(dt,pose=state,turn=0){
    const resetBody=dt===0&&snap;
    const frame=flightFrame(pose,config);
    const coupled=pose.coupled&&!pose.grounded&&!pose.collapsed;
    rig.position.set(frame.origin[0],frame.origin[2],-frame.origin[1]);
    rig.quaternion.setFromRotationMatrix(frameMatrix(frame,flightMatrix));
    if(coupled){
      frameMatrix(pilotFrame(pose,config),pilotMatrix);
      if(pilotMotion==='steady'&&!pose.rotation){
        // A single cable gives an effective particle orientation, not a rigid
        // human torso. Animate around the TRUE hip only; this posture and its
        // eye/equipment appearance never return to the shared force model.
        physicalPilotRotation.setFromRotationMatrix(pilotMatrix);
        const rotation=pilotPosture.update(physicalPilotRotation,dt,snap);
        pilotUp.set(0,1,0).applyQuaternion(rotation);
        pilotOrigin.set(pose.coupled.pilotPosition[0],pose.coupled.pilotPosition[2],-pose.coupled.pilotPosition[1]).addScaledVector(pilotUp,-config.coupled.harness_height_m);
        pilotMatrix.compose(pilotOrigin,rotation,unitScale);
      }else pilotPosture.reset();
      character.object.position.setFromMatrixPosition(pilotMatrix);
      character.object.quaternion.setFromRotationMatrix(pilotMatrix);
      pilotTransform.copy(flightMatrix).invert().multiply(pilotMatrix);
    }else{
      pilotPosture.reset();
      character.object.position.copy(rig.position);
      character.object.quaternion.copy(rig.quaternion);
      if(!pose.grounded&&!pose.collapsed){character.object.rotateX(-(pose.pilotPitch??0));character.object.rotateZ(pose.pilotRoll??-pose.bank*.25);}
    }
    if(!coupled)pilotMatrix.compose(character.object.position,character.object.quaternion,unitScale);
    // Touching down or a wing collapse hands the camera back to the chase view.
    const downed=!!(pose.grounded||pose.collapsed);
    if(view==='first'&&downed&&presentedDown===false){leftFirstPerson=true;view='chase';snap=true;yaw=0;pitch=-.34;}
    presentedDown=downed;
    character.object.visible=view==='chase';
    // A collapsed wing falls plainly; a long fall gives one compact rebound, then rests.
    const heavyLanding=characterConfig.landing?.heavy;
    if(pose.grounded&&!pose.collapsed&&!pose.launching&&presentedGrounded===false&&pose.landingQuality==='hard'){
      const action=character.actions?.[heavyLanding];landingClipLeft=action?.getClip().duration??0;
      // The fade can outlast the nominal clip timer; never wrap into a second
      // impact while the landing action is fading back to idle.
      if(action){action.setLoop(T.LoopOnce,1);action.clampWhenFinished=true;}
    }
    if(!pose.grounded||pose.launching)landingClipLeft=0;
    presentedGrounded=pose.grounded;
    const rebound=pose.fallBounce&&pose.vz>0?characterConfig.fall_clips?.bounce:undefined;
    const bodyClip=pose.collapsed?rebound:landingClipLeft>0?heavyLanding:undefined;
    const attachment=characterConfig.flight_attachment;
    const flightAnchor=attachment&&!pose.grounded&&!pose.collapsed?(coupled?new T.Vector3(pose.coupled.pilotPosition[0],pose.coupled.pilotPosition[2],-pose.coupled.pilotPosition[1]):rig.localToWorld(new T.Vector3().fromArray(attachment.position_m))):null;
    character.update(dt,pose.launching&&pose.launchStage==='running'?'run':pose.grounded?'idle':'flight',pose.launching?(pose.launchRunSpeed??0):0,{mode:pose.mode,bank:pose.bank,grounded:pose.grounded,bodyClip,
      flightAnchor,
      groundZ:pose.grounded?characterHeight(pose.x,pose.y):undefined,groundHeight:pose.grounded?characterHeight:undefined});
    landingClipLeft=Math.max(0,landingClipLeft-dt);
    if(view==='chase'){
      const heading=pose.rotation&&Math.hypot(frame.left[0],frame.left[1])>.1?
        Math.atan2(-frame.left[0],frame.left[1]):pose.heading;
      follow(dt,(policy().distance+Math.min(3,pose.speed*.08))*Math.max(1,.95/camera.aspect),heading);
    }else{
      character.object.visible=false;
      const head=firstPersonHead.update(pose,dt,effects,snap);
      if(pose.rotation){
        look.set(pitch+head.pitch,yaw+head.yaw,head.roll);
        camera.quaternion.setFromRotationMatrix(pilotMatrix).multiply(cockpitForward)
          .multiply(headAttitude.setFromEuler(look));
      }else{
        look.set(pitch+pose.pitch*.2+head.pitch,pose.heading-Math.PI/2+yaw+head.yaw,head.roll);
        camera.quaternion.setFromEuler(look);
      }
      const eye=coupled&&options.firstPersonEye?.();
      if(eye)fitCockpitCamera(camera,pilotMatrix,eye,options.firstPersonCollar?.(),.65,characterConfig.scale,head.sink,look.y,
        effects>0?Math.max(camera.fov,80):62,!!pose.rotation);
      else if(coupled)camera.position.set(0,config.landing_clearance_m+.15,0).applyMatrix4(pilotMatrix);
      else camera.position.set(pose.x,pose.z+.15,-pose.y);
      snap=false;
    }
    const presentation=options.flightPresentation?.(pose,view,dt,effects);
    const desired=presentation?.fov??(62+Math.min(18,Math.max(0,pose.speed-12)*.8)*effects);
    camera.fov=effects>0?camera.fov+(desired-camera.fov)*(1-Math.exp(-dt*3)):62;camera.updateProjectionMatrix();
    let pilotOffset;
    if(pose.launching&&attachment&&character.model){
      rig.updateMatrixWorld(true);character.object.updateMatrixWorld(true);
      const hips=character.model.getObjectByName(attachment.bone);
      if(hips)pilotOffset=rig.worldToLocal(hips.getWorldPosition(new T.Vector3())).sub(new T.Vector3().fromArray(attachment.position_m)).toArray();
    }
    const lineSagDirection=coupled?new T.Vector3(0,-1,0).transformDirection(new T.Matrix4().copy(flightMatrix).invert()).toArray():undefined;
    rig.userData.flightUpdate?.(dt,{...pose,harnessed:true},{pilotScale:characterConfig.scale,pilotAttachment:attachment?.position_m,pilotOffset,pilotTransform:coupled?pilotTransform:undefined,lineSagDirection,closeView:view==='first'&&coupled});
    const pilotVelocity=pose.coupled?.pilotVelocity;
    const previousVelocity=pose!==state?previousFlight?.coupled?.pilotVelocity:null;
    const velocity=previousVelocity&&pilotVelocity?
      pilotVelocity.map((value,i)=>previousVelocity[i]+(value-previousVelocity[i])*accumulator*120):pilotVelocity;
    options.firstPersonBody?.({active:!pose.grounded&&!pose.collapsed&&!pose.launching,view,pilotMatrix,
      pilotScale:characterConfig.scale,state:pose,dt,reset:resetBody,velocity,lean:-(pose.weightShift??turn)});
  }
  /** Steer, pedal or pole, brake, tuck and hop; a chase camera, or first person on V / Y. */
  function updateRide(dt,pad,x,y){
    const button=i=>pad?.buttons[i]?.pressed??false,edge=i=>{const was=pressed.has(i),now=button(i);now?pressed.add(i):pressed.delete(i);return now&&!was;};
    if(edge(0))hop=true;if(edge(3))toggleView();
    const input={steer:x,push:Math.max(0,y)+(pad?.buttons[7]?.value??0),brake:Math.max(0,-y)+(pad?.buttons[6]?.value??0),tuck:Number(crouchPress.read(keys.has('ShiftLeft')||button(1),hop))};
    const out=queuedHarness||edge(2);queuedHarness=false;  // E / X: out of the wagon
    const rideStep=(s,i,h)=>stepRide(s,i,h,ride.config,ride.height,ride.surfaceAt,hitTest);
    accumulator+=Math.min(dt,.05);let moving=[state.vx??0,state.vy??0];
    while(accumulator>=1/120){state=mode==='wagon'?stepWagon(options.wagon,state,input,1/120,rideStep,options.walkHeight?.waterAt):rideStep(state,{...input,hop},1/120);hop=false;accumulator-=1/120;if(!state.crashed)moving=[state.vx,state.vy];}
    // Ronin's wagon (shared/play/wagon.js): too sharp a turn at speed tips him out; a crash throws him and spills the
    // load (options.onRideCrash, for the courier); stopped a moment, he gets out.
    if(mode==='wagon'&&options.wagon){
      if(state.crashed){
        const [vx,vy]=moving,at=[state.x,state.y,state.z],why=state.crashed;select('walk');
        // Into water he just lands in it, most of his speed gone; on land he goes head over heels.
        state=why==='water'?{...state,speed:Math.hypot(vx,vy)*.3,vx:vx*.3,vy:vy*.3}:{...state,speed:Math.hypot(vx,vy),vx,vy,balance:{...createBalance(),phase:'trip',budget:0,vx,vy}};
        options.onRideCrash?.({mode:'wagon',why,at,v:[vx,vy]});return;
      }
      if(state.wagon.done||out){const [vx,vy]=moving;select('walk');state={...state,speed:Math.hypot(vx,vy),vx,vy};options.onRideEnd?.('wagon');return;}
    }
    // Short skis are for snow: where they run onto the ice he is on skates, at the same speed.
    if(fr&&mode==='skiblades'&&state.grounded&&!state.crashed&&options.walkHeight?.iceAt?.(state.x,state.y)!=null){ride.rig.visible=false;freerideToWalk({...state,skates:true});message='Skates on';return;}
    const p=new T.Vector3(state.x,state.z,-state.y),h=state.heading;
    ride.rig.position.copy(p);ride.rig.rotation.set(-state.pitch,h+Math.PI/2,state.lean);
    if(mode==='wagon')sitInWagon(dt);else poseOnSkis(dt,input.tuck);
    const profile=policy();
    if(view==='chase'){
      chase.set(p.x-Math.cos(h+yaw)*profile.distance,p.y+2.6-pitch*4,p.z+Math.sin(h+yaw)*profile.distance);
      // Down a meadow the ground behind him is nearly as high as the eye: over the grass there, not in it.
      if(mode==='wagon')chase.y=Math.max(chase.y,height(chase.x,-chase.z)+WAGON_EYE_M);
      if(snap)camera.position.copy(chase);else camera.position.lerp(chase,1-Math.exp(-dt*6));
      clearTerrainBoom(camera.position,new T.Vector3(p.x,p.y+1.2,p.z),height,cameraTerrainRadius(camera));
      camera.lookAt(p.x,p.y+1.2,p.z);
    }else{
      camera.position.set(p.x+Math.cos(h)*.15,p.y+1.62,p.z-Math.sin(h)*.15);
      look.set(pitch+state.pitch*.6,h-Math.PI/2+yaw,-state.lean*.5);camera.quaternion.setFromEuler(look);
    }
    snap=false;orbit.target.copy(p);
  }
  // Cat Ronin stands on the skis: his body rides the skis' pose, each ankle is held to its binding
  // (ride.json feet_m; +X is his left), and a tuck lowers him so his knees bend over them.
  const skiFeet={L:new T.Vector3(),R:new T.Vector3()};let skiCrouch=0;
  function poseOnSkis(dt,tuck){
    const scale=characterConfig.scale,[half,ankle]=ride.config.modes[mode].feet_m;
    skiCrouch+=(tuck*.22-skiCrouch)*(1-Math.exp(-dt*8));
    ride.rig.scale.setScalar(scale);ride.rig.updateMatrixWorld(true);
    skiFeet.L.set(half,ankle,0);skiFeet.R.set(-half,ankle,0);ride.rig.localToWorld(skiFeet.L);ride.rig.localToWorld(skiFeet.R);
    character.object.position.copy(ride.rig.position);character.object.position.y-=skiCrouch*scale;
    character.object.quaternion.copy(ride.rig.quaternion);
    character.update(dt,'idle',0,{grounded:true,pedals:skiFeet});
    character.object.visible=view==='chase';
  }
  /** Sat in the front of the wagon's bed (wagon.json ride.seat_m: forward, up), the tongue in his paws to steer by. */
  const seat=new T.Vector3();
  function sitInWagon(dt){
    const p=riderPose(options.wagon,state),h=state.heading;
    seat.set(Math.cos(h)*p.forward+Math.sin(h)*p.right,p.up,Math.cos(h)*p.right-Math.sin(h)*p.forward);ride.rig.rotation.z=p.roll;
    character.object.position.copy(ride.rig.position).add(seat);character.object.quaternion.copy(ride.rig.quaternion);
    character.update(dt,p.running?'run':'idle',p.running?Math.hypot(state.vx,state.vy):0,{grounded:true,...(p.running?{}:{bodyClip:'sit_lookaround'})});character.object.visible=view==='chase';
  }
  const walkHips=new T.Vector3(),freeAnchor=new T.Vector3(),freeQuat=new T.Quaternion();
  // A handoff between walking and freeride keeps the keys he is holding: pressing B mid-run
  // rides on with W still down. Only the camera and integrators start over.
  const handoff=()=>{director.reset();boom.reset();range.reset();terrainLift=0;movementYaw=null;accumulator=0;previousFlight=null;hop=false;crashRest=0;};
  function enterFreeride(){
    handoff();mode='unicycle';view='chase';yaw=0;pitch=0;message='';parkedWing=null;
    orbit.enabled=false;rig.visible=false;ride.rig.visible=false;character.object.visible=true;camera.fov=62;camera.updateProjectionMatrix();
    options.onFlightChange?.(mode,'here',weather);
  }
  /** Back on his feet where the freeride left him, carrying its speed; `trip` lands him in a stumble. */
  function freerideToWalk(s,trip=false){
    handoff();mode='walk';view='chase';walkWing=s.wing;fr.rig.body.visible=false;
    const speed=Math.hypot(s.vx,s.vy);
    state={x:s.x,y:s.y,z:s.z,heading:speed>.5?Math.atan2(s.vy,s.vx):s.heading,speed,vx:s.vx,vy:s.vy,vz:0,grounded:true,jumpPhase:'grounded',...(s.skates?{skates:true}:{})};
    if(trip)state.balance={...createBalance(),phase:'trip',budget:0,vx:s.vx,vy:s.vy};
    yaw=Math.atan2(-Math.cos(state.heading),Math.sin(state.heading));pitch=-.24;
    character.object.rotation.set(0,state.heading+Math.PI/2,0);camera.fov=62;camera.updateProjectionMatrix();
    options.onFlightChange?.(mode,'here',weather);updateWalk(0,0,0);
  }
  /** B: on foot it brings the unicycle under him (in the air too); riding, it puts it away on the
   * ground, or steps off it in the air; while he tumbles it chooses whether he gets back on. */
  /** Put him on the unicycle at [x, y], still, facing `heading`, the chase camera behind him (the Ghost Run's start). */
  function placeOnUnicycle(x,y,heading){
    state=startFreeride(fr.config,{x,y,z:fr.world.height(x,y),heading});enterFreeride();snap=true;hop=false;accumulator=0;
  }
  /** Someone went for him (shared/play/ghost-race.js). */
  function strike(hit){if(mode==='unicycle')state=strikeRider(state,hit,fr.config);}
  function toggleUnicycle(){
    if(mode==='walk'){
      if(state?.mode&&state.mode!=='walk'){message='Find open ground to ride';return false;}
      if(state.balance&&!['steady','stumble'].includes(state.balance.phase))return false;
      const air=state.grounded===false;
      state=startFreeride(fr.config,{x:state.x,y:state.y,z:state.z,heading:state.heading,vx:state.vx??0,vy:state.vy??0,vz:air?(state.vz??0)*.5:0,wing:walkWing,grounded:!air});
      enterFreeride();return true;
    }
    if(mode!=='unicycle')return false;
    if(state.tumble){state={...state,tumble:{...state.tumble,remount:!state.tumble.remount}};message=state.tumble.remount?'You will get back on':'You will get up on foot';return true;}
    if(state.grounded&&state.mount==='unicycle'){freerideToWalk(state);return true;}
    state={...state,mount:state.mount==='unicycle'?'foot':'unicycle',grind:null};return true;
  }
  /** B, by where he stands (S2 D2, the human's call): on ice, skates on or off; on snow, short skis
   * (and B again steps out of them); anywhere else the unicycle, as before. */
  function toggleGear(){
    if(mode==='skiblades'){select('walk');return true;}
    if(mode==='walk'&&(!state?.mode||state.mode==='walk')&&state.grounded!==false){
      if(options.walkHeight?.iceAt?.(state.x,state.y)!=null){state={...state,skates:!state.skates};message=state.skates?'Skates on':'Skates off';return true;}
      if(ride.config.modes.skiblades&&ride.surfaceAt(state.x,state.y)==='snow'){select('skiblades','here');return true;}
    }
    return fr?toggleUnicycle():false;
  }
  /** P: the speed wing out or away, on foot or riding. */
  function toggleWing(){
    if(mode==='walk'){walkWing=!walkWing;if(!walkWing)fr.rig.wing.visible=false;return true;}
    if(mode==='unicycle'){state={...state,wing:!state.wing};return true;}
    return false;
  }
  const FREE_MESSAGES={tumble:'Down! Steer with the fall · X: dig in · Space: pop up when ready',pop_miss:'Too soon: roll with it and dig in first',pop:'',stood:'',grind_start:'',grind_lost:'Off the rail'};
  /** Pedal, steer, brake, dig, tuck and hop; on a rail, steer to balance; down, steer with the
   * tumble, dig in and jump. A chase camera, or first person on V / Y. */
  function updateFreeride(dt,pad,x,y){
    const button=i=>pad?.buttons[i]?.pressed??false,edge=i=>{const was=pressed.has(i),now=button(i);now?pressed.add(i):pressed.delete(i);return now&&!was;};
    if(edge(0))hop=true;if(edge(3))toggleView();
    // The stick in the world, camera-relative, for steering a tumble.
    const a=state.heading+yaw,stick=[Math.cos(a)*y+Math.sin(a)*x,Math.sin(a)*y-Math.cos(a)*x];
    const input={steer:x,push:Math.max(0,y)+(pad?.buttons[7]?.value??0),brake:Math.max(0,-y)+(pad?.buttons[6]?.value??0),
      dig:Math.max(Number(keys.has('KeyX')),button(4)?1:0),tuck:Number(crouchPress.read(keys.has('ShiftLeft')||keys.has('ShiftRight')||button(1),hop)),stick};
    accumulator+=Math.min(dt,.05);let event=null;
    if(pinned){accumulator=0;hop=false;}
    while(accumulator>=1/120){state=stepFreeride(state,{...input,jump:hop},1/120,fr.config,fr.world);hop=false;accumulator-=1/120;event=state.event??event;if(state.onFoot)break;}
    if(event){freeEvent=event;if(event in FREE_MESSAGES)message=FREE_MESSAGES[event];}
    if(state.onFoot){freerideToWalk(state,event==='tumble_foot');return;}
    const s=state,scale=characterConfig.scale,down=!!s.tumble,riding=s.mount==='unicycle';
    const presented=fr.rig.update(dt,{...s,scale,unicycle:riding,wing:s.wing,down,flare:input.brake,airborne:!s.grounded,
      wheelRate:Math.hypot(s.vx,s.vy)/fr.config.unicycle.wheel_radius_m,hips:freeAnchor,height:(px,py)=>fr.world.height(px,py)});
    const p=new T.Vector3(s.x,s.z,-s.y);
    if(down){
      const bal=s.tumble.balance,phases=fr.world.balance.phases;
      const shown={...bal,progress:bal.phase==='trip'?bal.t/phases.trip_s:bal.phase==='recover'?bal.t/phases.recover_s:0};
      character.object.position.copy(p);character.object.quaternion.setFromAxisAngle(T.Object3D.DEFAULT_UP,s.heading+Math.PI/2);
      character.update(dt,'balance',Math.hypot(s.vx,s.vy),{balance:shown,groundZ:s.z,groundHeight:(px,py)=>fr.world.height(px,py)});
    }else if(presented){
      fr.rig.body.getWorldPosition(character.object.position);character.object.quaternion.copy(fr.rig.body.getWorldQuaternion(freeQuat));
      character.update(dt,'flight',0,{mode:'paraglider',grounded:false,flightAnchor:presented.seat,pedals:presented.pedals});
    }else{
      // On foot under the wing: hung in the harness, hips under the wing.
      freeAnchor.set(s.x,s.z+.55*scale,-s.y);character.object.position.copy(p);
      character.object.quaternion.setFromEuler(new T.Euler(0,s.heading+Math.PI/2,s.bank*.6,'YXZ'));
      character.update(dt,'flight',0,{mode:'paraglider',bank:s.bank,grounded:false,flightAnchor:freeAnchor});
    }
    character.object.visible=view==='chase';
    const speed=Math.hypot(s.vx,s.vy,s.vz),profile=policy(),h=s.heading;
    if(view==='chase'){
      const distance=(profile.distance*.8+(s.wing&&!s.grounded?Math.min(6,speed*.15):0))*Math.max(.7,scale),lift=(1+(s.wing&&!s.grounded?.8:0))*Math.max(.7,scale);
      chase.set(p.x-Math.cos(h+yaw)*distance,p.y+lift+1.4-pitch*4,p.z+Math.sin(h+yaw)*distance);
      // Up a tree or along a roof the boom would sit in a trunk or a wall: walk the eye in
      // from him until the sight line is clear, as the stair camera does.
      const from=[s.x,s.y,s.z+.9*scale],want=[chase.x,-chase.z,chase.y];let eye=from;
      for(let k=1;k<=8;k++){const next=from.map((v,i)=>v+(want[i]-v)*k/8);if(hitTest?.(eye,next,.25))break;eye=next;}
      chase.set(eye[0],eye[2],-eye[1]);
      if(snap)camera.position.copy(chase);else camera.position.lerp(chase,1-Math.exp(-dt*6));
      const look=new T.Vector3(p.x,p.y+.9*scale,p.z);
      clearTerrainBoom(camera.position,look,height,cameraTerrainRadius(camera));camera.lookAt(look);
    }else{
      const eye=riding&&!down?fr.config.unicycle.saddle_m+.62:1.1;
      camera.position.set(p.x+Math.cos(h)*.12,p.y+eye*scale,p.z-Math.sin(h)*.12);
      look.set(pitch+s.pitch*.6-.15,h-Math.PI/2+yaw,-s.lean*.5);camera.quaternion.setFromEuler(look);
    }
    // Speed widens the view a little, as in flight.
    const fov=62+Math.min(18,Math.max(0,speed-8)*.8)*effects;camera.fov+=(fov-camera.fov)*(1-Math.exp(-dt*3));camera.updateProjectionMatrix();
    snap=false;
  }
  function setWeather(name){if(!config.weather[name])return;flightLesson=null;weather=name;if(state&&config.modes[mode])state={...state,weather};else if(mode==='walk'&&state?.harnessMode)state={...state,harnessWeather:weather};options.onFlightChange?.(mode,siteIndex,weather);}
  function prepareFlightLesson(id,guided=false){
    const practiceSite=config.launches.indexOf(config.parakite_practice_launch);
    if(!guided&&(!config.experimentalParakite||practiceSite<0||mode!=='parakite'))return false;
    const progress=startParakiteLesson(id);
    const primaryHeld=keys.has('Space')||!!readPad()?.buttons[0]?.pressed;
    challengeId='';
    setWeather('calm');
    if(guided){
      const launch=launchFlight(config,'parakite',config.parakite_practice_launch,height,weather);
      placeGuidedFlight(launch);
    }else select('parakite',practiceSite);
    flightLesson={ready:true,progress,guided};
    actionArmed=!primaryHeld;
    return true;
  }
  function placeGuidedFlight(pose){
    if(mode!=='orbit'&&mode!=='parakite')select('orbit');
    if(mode==='orbit')select('parakite');
    clear();challengeId='';flightLesson=null;view='chase';siteIndex='here';
    state={...pose,guidedParakite:true};weather=state.weather;
    snap=true;yaw=0;pitch=-.34;message='';
    updateFlightPresentation(0);
    options.onFlightChange?.(mode,siteIndex,weather);
  }
  function endGuidedFlight(){
    flightLesson=null;
    if(state?.guidedParakite)state={...state,guidedParakite:false,followStep:undefined};
  }
  function beginFlightLesson(){
    if(!flightLesson?.ready)return;
    clear();
    flightLesson.ready=false;
  }
  /** Which phase of the day the light depicts; the core's diurnal wind table
   * decides what that means for the air. The phase is a name, never a speed. */
  function setTimeOfDay(name){if(name===timeOfDay)return;timeOfDay=name;refreshAir();}
  function setChallenge(id){if(id&&!config.challenges?.[id])throw new Error(`Unknown flight challenge: ${id}`);flightLesson=null;challengeId=id;if(state&&config.modes[mode])state=startFlightChallenge(state,id,config);}
  function setPilotMotion(value){if(!['steady','physical'].includes(value))throw new Error(`Unknown pilot posture: ${value}`);pilotMotion=value;pilotPosture.reset();}
  // Fixed renderer fields share the live wind clock/weather, while their
  // immutable floor/trail queries may be reused for this scene's lifetime.
  function fixedEnvironmentSampler({horizontalOnly=false,...options}={}){
    const sample=horizontalOnly?sampleHorizontalWind:sampleAir;
    return createFixedAirSampler((x,y,z,terrain)=>sample(config,air,{x,y,z,weather},time,terrain),height,options);
  }
  /** Stand him at [x, y] facing `heading` (rad, from east), the chase camera behind him. */
  function placeOnFoot(x,y,heading){
    // Out of the air first: select('walk') while flying only unhooks him where he has landed, and would leave him a pilot with no wing.
    if(config.modes[mode])select('orbit');
    if(mode!=='walk'){select('walk');shot=null;}
    state={x,y,z:height(x,y),heading,speed:0};yaw=Math.atan2(-Math.cos(heading),Math.sin(heading));pitch=-.3;snap=true;
    // A cut to a new place: drop the tag two-shot's blend, or it turns the new view toward a cat left behind. A game
    // still on here (a short hop) hands its partner back on the next frame and blends in again.
    tagPartner=null;tagWeight=0;tagSwing=.32;tagHidden=0;tagLift=0;tagCheck=0;
    // And the follow's memory of the run he was on, which would go on turning the view after he is set down.
    director.reset();movementYaw=null;
    character.object.rotation.set(0,heading+Math.PI/2,0);updateWalk(0,0,0);
  }
  /** Input tapes (balance.js playTape): record what walking is fed, frame by frame, then replay
   * it from the same start against the same rules. Identical inputs on consecutive frames merge. */
  function recordTape(){tape={start:{...state,balance:undefined},frames:[]};}
  function stopTape(){
    const t=tape;tape=null;if(!t)return null;
    const frames=[];for(const f of t.frames){const last=frames.at(-1);if(last&&last[2]===f[2]&&JSON.stringify(last[1])===JSON.stringify(f[1]))last[0]++;else frames.push(f);}
    return {...t,frames,end:{x:state.x,y:state.y,phase:state.balance?.phase??'steady'}};
  }
  function replayTape(t){
    const world={height:walkHeight,hitTest,waterAt:options.walkHeight?.waterAt,floorHeight:options.walkHeight?.floorHeight??options.floorHeight??height,balance:options.balance,iceAt:options.walkHeight?.iceAt,skate:options.skate};
    return playTape(t,{...t.start},(s,input,h)=>stepMoves(s,input,h,characterConfig.walk,world));
  }
  function setPlayerMode(on){playerMode=!!on;}
  /** Open on foot with an authored flight: `path(t, position, look)` sets the camera's place and what it looks at (scene
   * coordinates); from `settle` to `seconds` it eases onto the live chase view. Movement or look can cut to that view at
   * any time after entry. */
  function introShot(path,{seconds,settle,fov=camera.fov}){
    if(mode!=='walk')return;
    shot={path,look:new T.Vector3(),basis:new T.Matrix4(),seconds,settle,fov,raw:new T.Vector3(),aim:new T.Quaternion(),t:0,intro:true};
    path(0,camera.position,shot.look);camera.lookAt(shot.look);camera.fov=fov;camera.updateProjectionMatrix();
    keys.clear();queuedPrimary=queuedHarness=hop=queuedSlide=false;drag=false;
  }
  /** Start the walk-in glide from a held pose (the trail map's overhead view) instead of where the
   * camera was: one straight, eased move to the live chase view over `seconds`. */
  function glideFrom(position,quaternion,seconds){
    if(mode!=='walk')return;
    shot={from:position.clone(),q:quaternion.clone(),fov:camera.fov,raw:new T.Vector3(),aim:new T.Quaternion(),t:0,seconds};
    camera.position.copy(position);camera.quaternion.copy(quaternion);
  }
  /** In a scene, while navigation is not updating: he turns on the spot to face a core-frame point {x, y, z}, standing
   * idle, with his head and eye on it. null lets the look go (the next update takes him back). */
  function faceToward(target,dt){
    if(!target){character.lookAt(null);return;}
    if(mode!=='walk'||!state||state.mode)return;
    const turn=Math.atan2(Math.sin(Math.atan2(target.y-state.y,target.x-state.x)-state.heading),Math.cos(Math.atan2(target.y-state.y,target.x-state.x)-state.heading));
    state.heading+=turn*(1-Math.exp(-dt*5));state.speed=0;
    character.object.position.set(state.x,state.z,-state.y);character.object.quaternion.setFromAxisAngle(new T.Vector3(0,1,0),state.heading+Math.PI/2);
    character.lookAt(target);character.update(dt,'idle',0,{groundZ:state.z,groundHeight:height});
  }
  /** Take or give back his input. A scene and the menu can both have it: each gives back only its own. */
  function suspend(on,owner='scene'){
    if(on)holders.add(owner);else holders.delete(owner);
    suspended=holders.size>0;tuckPress.clear();crouchPress.clear();if(suspended){keys.clear();queuedPrimary=queuedHarness=hop=queuedSlide=false;return;}
    // The press that closed the menu or a scene was that press's work: held into play, it is no slash, jump or launch.
    readPad()?.buttons.forEach((b,i)=>{if(b.pressed){flightPressed.add(i);pressed.add(100+i);}});actionArmed=harnessArmed=false;
  }
  return {get dive(){return dive;},placeOnUnicycle,setLook({speed=lookSpeed,invert=lookUp<0}){lookSpeed=speed;lookUp=invert?-1:1;},setHold(once){tuckPress.once=crouchPress.once=once;},strike,/** Held on the start line. */set pinned(on){pinned=!!on;},toggleUnicycle,toggleWing,get walkWing(){return walkWing;},get freeEvent(){return freeEvent;},set puppet(fn){puppet=typeof fn==='function'?fn:null;},get puppet(){return puppet;},faceToward,setPlayerMode,suspend,get suspended(){return suspended;},placeOnFoot,recordTape,stopTape,replayTape,constrainCamera(){clearCameraTerrain(camera.position,height,cameraTerrainRadius(camera));},cameraProfile:policy,select,warmArrival,introShot,glideFrom,update,poll,clear,changeHarness,get canLetGo(){return !shot&&!!letGo();},launchHere,resumeFlight,launchFromTree,get preferredFlightMode(){return preferredFlightMode;},set preferredFlightMode(next){if(config.modes[next])preferredFlightMode=next;},carry,alight,setWeather,setTimeOfDay,setChallenge,setPilotMotion,fixedEnvironmentSampler,sampleFloor:height,sampleEnvironment(x,y,z){return renderAir.sample(x,y,z);},setEffects(value){effects=value;},get message(){return message;},get underwater(){return mode==='walk'&&underwater;},get weather(){return weather;},get siteIndex(){return siteIndex;},get view(){return view;},get mode(){return mode;},get state(){return state;},get shot(){return shot;},cancelShot(){shot=null;},get shotActive(){return shot!==null;},get air(){return state&&config.modes[mode]?sampleAir(config,air,state,time,height):null;},get timeOfDay(){return timeOfDay;},
    prepareFlightLesson,beginFlightLesson,placeGuidedFlight,endGuidedFlight,endFlightLesson(){flightLesson=null;},get flightLesson(){return flightLesson;},
    dispose(){renderAir.dispose();window.removeEventListener('keydown',kd);window.removeEventListener('keyup',ku);window.removeEventListener('blur',clear);window.removeEventListener('gamepaddisconnected',clear);document.removeEventListener('visibilitychange',clear);canvas.removeEventListener('pointercancel',cancel);canvas.removeEventListener('lostpointercapture',cancel);canvas.removeEventListener('wheel',wheel);canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('pointerup',up);canvas.removeEventListener('pointermove',move);}};
}
