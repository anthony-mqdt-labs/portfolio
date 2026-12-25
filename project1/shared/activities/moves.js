/** Which movement mode the character is in, and when it changes: ground
 * (walk.js), climb (climb.js), stair (stairs.js), wall (wall.js). `world = {height, hitTest}`; `input` is the
 * walking input plus `stick: [right, forward]` (raw) and camera `pitch`.
 * A contract without `climb` or `wall` tuning is plain walking, field for field.
 */
import {mountNearbyBranch,stepBranch,stepTreeJump,branchLanding} from './branches.js';
import {stepWalk} from './walk.js';
import {findTrunk,attachClimb,stepClimb,pushOffTree,trunkGap} from './climb.js';
import {stepSwim} from './swim.js';
import {stepStair,findStair,attachStair} from './stairs.js';
import {wallMove,stepWall,alongLog} from './wall.js';
import {catchRope,stepSwing,towardRope} from './swing.js';
import {createBalance,stepBalance,senseGround,DOWN} from './balance.js';

const HELD_S=.4;  // how long a rock holds a roll still before he gets up
/** Walking spent against a balance budget (balance.js), when the world gives one:
 * `world.balance = {config, surfaceAt(x, y) → 'grass'|'granite'|'snow'}`; on ice the surface is 'ice'. On the ground
 * the budget scales the legs' response; once he is down, the balance's velocity moves
 * him through the same swept collision as walking, with his legs out of it. In the air
 * (a jump, a fall) the budget waits. `input.tuck` asks for a roll. Without
 * `world.balance` this is stepWalk, field for field. */
export function stepGround(state,input,dt,config,world,height=world.height){
  // On ice (`world.iceAt`, skate.json) the footing is 'ice'; with `state.skates` on (B, by the client) he skates
  // on `world.skate`'s tuning. Off the ice the skates come off.
  const ice=!state.deck&&world.iceAt?.(state.x,state.y)!=null;
  if(!ice&&state.skates)state={...state,skates:false};
  if(ice&&state.skates&&world.skate)config={...config,...world.skate};
  const bal=world.balance;
  if(!bal)return stepWalk(state,input,dt,config,height,world.hitTest);
  const before=state.balance??createBalance();
  const onFeet=(state.grounded??true)&&['grounded',undefined].includes(state.jumpPhase);
  if(!onFeet&&!DOWN.has(before.phase)){
    const s=stepWalk(state,input,dt,config,height,world.hitTest);
    // Down from a jump on the move with the tuck held, he rolls out of the landing and keeps his way.
    if(input.tuck&&!state.grounded&&s.grounded&&s.jumpPhase==='landing'&&s.speed>=bal.config.roll.level_mps)
      return {...s,jumpPhase:'grounded',jumpTime:0,balance:{...before,phase:'roll',t:0,vx:s.vx,vy:s.vy,tuckHeld:true,auto:false,once:true}};
    return {...s,balance:before};
  }
  // On a deck the boards are level and timber, whatever the slope below them.
  const ground=state.deck?{...senseGround(()=>state.z,state.x,state.y),surface:'granite'}:{...senseGround(height,state.x,state.y),surface:ice?'ice':bal.surfaceAt(state.x,state.y)};
  const b=stepBalance(before,ground,{vx:state.vx??0,vy:state.vy??0,heading:state.heading??0},input,dt,bal.config);
  if(DOWN.has(b.phase)){
    // No traction: the legs neither push nor brake, so the balance's velocity carries
    // him and the swept collision (trunks, walls, steps) still has its say.
    const s=stepWalk({...state,vx:b.vx,vy:b.vy,jumpPhase:'grounded'},{x:0,y:0},dt,{...config,accel_mps2:0,decel_mps2:0},height,world.hitTest);
    // Rolling on ground too steep to stand on ends where the slope eases. Held by a rock before that, he gets up there.
    const held=b.phase==='roll'&&Math.hypot(s.x-state.x,s.y-state.y)<bal.config.phases.rest_mps*dt?(before.held??0)+dt:0;
    return {...s,balance:{...b,vx:s.vx,vy:s.vy,held,...held>HELD_S&&{phase:'recover',t:0,held:0,auto:false,once:false,spent:!!input.tuck}}};
  }
  const k=b.control;
  return {...stepWalk(state,{...input,x:(input.x??0)*k,y:(input.y??0)*k,jump:(b.phase==='steady'||b.phase==='tuck')&&input.jump,slide:(b.phase==='steady'||b.phase==='tuck')&&input.slide},dt,config,height,world.hitTest),balance:b};
}

/** On foot or in the water, and nothing else (no trees, stairs or branches): the player's moves use it, and so
 * do the folk on their way into the lake or the river's shallows. With swimming, water is a surface he can walk
 * or fall onto, and then swims in. In water he walks (and falls) onto the bed. He starts swimming once it is
 * exit_depth_m deep where he stands, or as he passes the surface of water that deep, and only stops on dry land:
 * the gap keeps a ragged shore from flipping him between the two at every crossing. */
export function stepWater(state,input,dt,config,world){
  if(state.mode==='swim')return stepSwim(state,input,dt,config,world);
  const swims=config.swim&&world.waterAt,bed=(x,y)=>world.waterAt(x,y)?world.floorHeight(x,y):world.height(x,y);
  let s=stepGround(state,input,dt,config,world,swims?bed:world.height);
  const water=swims&&world.waterAt(s.x,s.y);
  if(water&&water.depth>=config.swim.exit_depth_m&&(s.grounded||s.z<=water.surface_z+1e-6||s.jumpPhase==='bounce')){
    // A fall into deep water goes on into it (swim.js): `plunge` is the speed he broke the surface at.
    const c=config.swim,fall=Math.max(0,-(state.vz??0)),plunges=c.plunge_mps&&fall>=c.plunge_mps&&water.depth>=c.plunge_depth_m;
    s={...s,sliding:false,mode:'swim',balance:undefined,grounded:false,jumpPhase:'grounded',jumpTime:0,jumpBuffer:0,chainLeft:0,vz:plunges?-fall:0,plunge:plunges?fall:undefined,swimPhase:plunges?'dive':'wade'};
  }
  return s;
}

export function stepMoves(state,input,dt,config,world){
  if(state.mode==='branch')return stepBranch(state,input,dt,config,world);
  if(state.mode==='tree-jump')return stepTreeJump(state,input,dt,config,world);
  if(state.mode==='climb'){
    if(input.branch){const branch=mountNearbyBranch(state,config,world);if(branch)return branch;}
    return stepClimb(state,input,dt,config,world);
  }
  if(state.mode==='swim')return stepSwim(state,input,dt,config,world);
  if(state.mode==='stair')return stepStair(state,input,dt,config,world);
  if(state.mode==='wall')return stepWall(state,input,dt,config,world);
  if(state.mode==='swing')return stepSwing(state,input,dt,config,world);
  input=alongLog(state,towardRope(state,input,config,world),config,world);
  const s=stepWater(state,input,dt,config,world);
  if(s.mode==='swim')return s;
  const swing=catchRope(state,s,dt,config,world);if(swing)return swing;
  const landed=branchLanding(state,s,config,world);if(landed)return landed;
  // Feet on a village helix's treads lock him to the flight.
  if(config.stair&&world.hitTest?.stairs?.length){
    s.stairCooldown=Math.max(0,(state.stairCooldown??0)-dt);
    if(s.grounded&&!s.stairCooldown&&!s.sliding){const on=findStair(world.hitTest.stairs,s);if(on)return attachStair(s,on,config);}
  }
  // Upright faces in the air: a wall run, a run up it, a wall jump (trees keep their own push-off below).
  if(config.wall){const w=wallMove(state,s,input,dt,config,world);if(w)return w;}
  const c=config.climb;
  if(!c)return s;
  s.climbCooldown=Math.max(0,(state.climbCooldown??0)-dt);
  const box=s.climbCooldown>0?null:findTrunk(s,input,world,config);
  // A fresh airborne press at a trunk he is not already on pushes off it, keeping
  // the wall-to-wall parkour move. It is `state` that decides — he must have been
  // in the air when the press arrived — because the press that *started* this jump
  // is not also a wall push-off, or jumping at a trunk he is standing against
  // would shove him off it instead of taking hold.
  const jumpEdge=!!input.jump&&!state.jumpHeld;
  const wasAirborne=state.grounded===false;
  if(box&&jumpEdge&&wasAirborne&&box!==state.wallTree&&!['bounce','tumble'].includes(s.jumpPhase)){
    const angle=Math.atan2(s.y-box.trunk.y,s.x-box.trunk.x);
    return pushOffTree({...s,trunk:box.trunk,trunkBox:box,angle},input,config);
  }
  if(box&&takesHold(box,s,input,config))return attachClimb(s,box,config);
  if(s.grounded)s.wallTree=null;
  return s;
}

/** Whether this contact is his to take. In the air anything he meets is, unless
 * the stick is pushed away from it — he is leaving, not arriving, and that also
 * keeps a descent from re-mounting the tree it just left. On the ground it must
 * be bark he is already against with the stick pushed into it, so walking past a
 * trunk never takes hold. The stick is the only intent there is.
 */
function takesHold(box,s,input,config){
  const dx=box.trunk.x-s.x,dy=box.trunk.y-s.y,distance=Math.hypot(dx,dy);
  const magnitude=Math.hypot(input.x??0,input.y??0);
  const aim=distance>1e-6&&magnitude>1e-6?(dx*input.x+dy*input.y)/(distance*magnitude):0;
  if(s.dodging)return false;
  if(!s.grounded)return aim>-.35;
  return !s.sliding&&s.jumpPhase==='grounded'&&magnitude>=.5&&aim>.7&&trunkGap(box,s,config)<=config.radius_m+.02;
}
