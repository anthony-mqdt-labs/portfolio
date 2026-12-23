/** Ground movement and harness transitions in metres (x east, y north, z up).
 * Call at <= 50 ms; jumps integrate at <= 120 Hz. Inputs are held values, not
 * client events. Jump edges, phase, style and velocity belong to every client.
 */
import {launchFlight,canopySegment,canopyTouches} from './flight.js';
import {createTrailSampler} from './ride.js';
import {knockDirection} from './collision.js';
import {createWater,insideRing} from './water.js';
// The optional chain, release, apex, buffer and lift fields default to the
// original single fixed-height jump under constant gravity.
const jumpDefaults={gravity_mps2:10.8,takeoff_mps:4.8,hop_mps:3.8,takeoff_s:.12,landing_s:.18,air_control_mps2:2.4,max_ground_grade:1,
  speed_lift:0,release_gravity:1,apex_mps:0,apex_gravity:1,buffer_s:0,chain_s:0,chain_mps:[],chain_speed_mps:0};
const rules=config=>({...jumpDefaults,...config.jump});
// Recovery grows with touchdown speed beyond the jump's own launch speed, up to
// 2.8x: a big drop needs a deeper, longer crouch than a hop on level ground.
const landingTime=(s,j)=>j.landing_s*Math.min(2.8,Math.max(1,1+((s.landingSpeed??0)-(s.jumpVz??j.takeoff_mps))/4));

/** Exclude submerged ground using the core's named water footprints and bank
 * envelope. Height decides the shoreline inside that envelope, as for carving.
 */
export function createWalkHeight(worldmap,height,ice=null){
  const trailAt=createTrailSampler({...worldmap,tracks:worldmap.tracks??[]});
  // The published 8 m grid cannot hold every narrow tread. The declared
  // profile remains a physical surface for any activity, including landing. Beside the tread its bank slopes back
  // to the ground over the shoulder, as it does for riders: an edge that dropped straight off was a fall or a wall.
  const ground=(x,y)=>{const z=height(x,y);if(!Number.isFinite(z))return null;const t=trailAt(x,y);if(!t||z>=t.z)return z;
    const k=Math.max(0,Math.min(1,(t.d-t.bench)/(t.shoulder||1)));return t.z+(z-t.z)*k*k*(3-2*k);};
  /** The water at a point, or null: its surface, the depth over the floor, and
   * the river's flow direction (unit, along its polyline; lakes are still). */
  const water=createWater(worldmap,ground);
  // Ice (skate.json, `ice = {on, bodies}`): while on, all water inside a frozen lake's shoreline
  // (the river running through it too) is no water at all and its surface is the floor, so nothing
  // walking, falling or landing can pass through it.
  const rings=(worldmap.water?.bodies??[]).filter(b=>ice?.bodies.includes(b.id)&&b.outline_xy_m).map(b=>{
    const xs=b.outline_xy_m.map(p=>p[0]),ys=b.outline_xy_m.map(p=>p[1]);
    return {ring:b.outline_xy_m,box:[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]};
  });
  const frozen=(x,y)=>!!ice?.on&&rings.some(({ring,box})=>x>=box[0]&&y>=box[1]&&x<=box[2]&&y<=box[3]&&insideRing(ring,x,y));
  const iceAt=(x,y)=>{if(!frozen(x,y))return null;const w=water.waterAt(x,y);return w?w.surface_z:null;};
  const floorHeight=(x,y)=>{const z=ground(x,y),i=z===null?null:iceAt(x,y);return i===null?z:Math.max(z,i);};
  // Today's three fields only: swim and parity tests deepEqual this shape.
  const waterAt=(x,y)=>{const w=water.waterAt(x,y);return w&&!frozen(x,y)?{surface_z:w.surface_z,depth:w.depth,flow:w.flow}:null;};
  const walkHeight=(x,y)=>{const z=floorHeight(x,y);return !Number.isFinite(z)||waterAt(x,y)?null:z;};
  return Object.assign(walkHeight,{floorHeight,trailAt,waterAt,iceAt});
}

/** A finite dry height, walkable local slope and room for the standing body.
 * Clients may supply null for water/unsupported terrain. No nearby-point search:
 * a rejected transition must never silently relocate the player.
 */
export function safeWalkGround(x,y,config,height,hitTest,{dropOffs=false,standing=false,low=config.radius_m+.02}={}){
  const z=height(x,y),r=config.radius_m;
  if(!Number.isFinite(z))return null;
  let samples=[height(x+r,y),height(x-r,y),height(x,y+r),height(x,y-r)];
  // To jump he needs footing, not level ground all round: a drop-off (or water)
  // beside a ledge reads as level; a wall face beside him still does not.
  if(dropOffs)samples=samples.map(h=>Number.isFinite(h)&&h>=z-config.max_step_m?h:z);
  if(!standing&&(!samples.every(Number.isFinite)||Math.hypot((samples[0]-samples[1])/(2*r),(samples[2]-samples[3])/(2*r))>rules(config).max_ground_grade))return null;
  // A hair above the feet: on a deck the lowest sphere would otherwise graze the boards it stands on.
  if(hitTest?.([x,y,z+low],[x,y,z+1.7-r],r))return null;
  return z;
}

/** Where a body that does not exist yet first stands: the walkable ground nearest (x, y), in rings out to
 * `reach_m`. For spawning only, as when leaving Look around to walk under the camera; a body already in the
 * world is never moved by this (see safeWalkGround). Returns [x, y, z], or null when nothing in reach holds.
 */
export function walkSpawn(x,y,config,height,hitTest,reach_m=600){
  const here=safeWalkGround(x,y,config,height,hitTest);if(here!==null)return [x,y,here];
  for(let r=8;r<=reach_m;r+=8){
    const steps=Math.max(8,Math.round(2*Math.PI*r/8));
    for(let k=0;k<steps;k++){const a=k/steps*2*Math.PI,px=x+Math.cos(a)*r,py=y+Math.sin(a)*r,z=safeWalkGround(px,py,config,height,hitTest);if(z!==null)return [px,py,z];}
  }
  return null;
}

/** Which locomotion slot of the character contract plays at this ground
 * speed: an optional stroll below `stroll_mps`, the walk, then the run a little
 * above walking speed. Clients map the slot to a clip (`clips[slot]`).
 */
export function gaitFor(speed,config,clips={}){
  if(speed>config.walk_mps*1.15)return 'run';
  return clips.stroll&&config.stroll_mps&&speed<config.stroll_mps?'stroll':'walk';
}

export function stepWalk(state,input,dt,config,height,hitTest){
  if(!(dt>0)||!Number.isFinite(dt))return {...state};
  const j=rules(config),s={...state},duration=Math.min(dt,.05);
  // The floor is the terrain, or a walkable structure (a deck, a gallery, a bridge: hitTest.floor)
  // no more than a step above his feet, whichever is higher. Over a structure the knee sphere is
  // left out: tread edges and slab lips are steps, and the floor already decides what is too high.
  const terrain=height;
  const deckAt=(x,y)=>{const t=terrain(x,y),d=hitTest?.floor?.(x,y,s.z+config.max_step_m,Number.isFinite(t)?t:-Infinity)??null;return d!==null&&!(d<=t)?d:null;};
  height=(x,y)=>deckAt(x,y)??terrain(x,y);
  const r=config.radius_m,ring=[[0,0],...[0,1,2,3,4,5,6,7].map(k=>[Math.cos(k*Math.PI/4)*(r+.05),Math.sin(k*Math.PI/4)*(r+.05)])];
  const near=(x,y)=>ring.some(([dx,dy])=>deckAt(x+dx,y+dy)!==null);
  const body=(...at)=>at.some(([x,y])=>near(x,y))?[.9,1.5]:[r,.9,1.5];
  s.grounded??=true;s.jumpPhase??='grounded';s.jumpTime??=0;s.jumpCount??=0;s.vz??=0;s.vx??=0;s.vy??=0;
  const inputX=input.x??0,inputY=input.y??0,magnitude=Math.hypot(inputX,inputY);
  // `run` is a held or toggled modifier. `run_amount` lets an analog client ask
  // for any pace from walk_mps (0) to run_mps (1), so a stick ramps continuously
  // to a full run; it never reaches the climb, swim or branch rules.
  const runAmount=Math.max(0,Math.min(1,input.run_amount??(input.run?1:0)));
  const speed=(config.walk_mps+(config.run_mps-config.walk_mps)*runAmount)*Math.min(1,magnitude);
  const vx=magnitude?(inputX/magnitude)*speed:0,vy=magnitude?(inputY/magnitude)*speed:0;
  const edge=!!input.jump&&!s.jumpHeld;s.jumpHeld=!!input.jump;
  const slideEdge=!!input.slide&&!s.slideHeld;s.slideHeld=!!input.slide;
  const slide=config.slide,parkour=config.parkour;
  const dodgeEdge=slideEdge&&parkour&&(input.tuck||(s.speed??0)<(slide?.min_mps??Infinity));
  if(parkour){
    s.dodgeLeft=Math.max(0,(s.dodgeLeft??0)-duration);
    s.dodgeCooldown=Math.max(0,(s.dodgeCooldown??0)-duration);
  }
  if(dodgeEdge&&s.grounded&&s.jumpPhase==='grounded'&&!s.dodgeCooldown){
    const dx=magnitude?inputX/magnitude:Math.cos(s.heading??0),dy=magnitude?inputY/magnitude:Math.sin(s.heading??0);
    s.vx=dx*parkour.dodge_mps;s.vy=dy*parkour.dodge_mps;
    s.sliding=false;
    s.dodgeLeft=parkour.dodge_s;s.dodgeCooldown=parkour.dodge_cooldown_s;
  }
  if(slide&&!dodgeEdge&&slideEdge&&s.grounded&&s.jumpPhase==='grounded'&&s.speed>=slide.min_mps){s.sliding=true;s.slideTime=0;}
  const spring=parkour&&edge&&s.sliding;
  if(s.sliding&&(!s.grounded||edge||s.slideTime>=slide.duration_s||s.speed<slide.stop_mps))s.sliding=false;
  if(s.sliding)s.slideTime+=duration;
  // A fresh press keeps for buffer_s, so one made just before touchdown still
  // jumps; so does one during the landing crouch. Holding never presses again.
  if(edge)s.jumpBuffer=j.buffer_s;
  // Standing on a rock or a deck, or with one against his shins (as walking has it), all he needs to jump is room for his body: at a boulder's rim the rock rising beside him would
  // fail the knee and the slope (he is standing, so it holds him), and with no room to run off it he would be stuck up there.
  // A jump keeps the velocity the feet actually have; older contracts snap to
  // input, so for them that is still the held direction.
  if((edge||s.jumpBuffer>0)&&(s.jumpPhase==='grounded'||s.jumpPhase==='landing')&&safeWalkGround(s.x,s.y,config,height,hitTest,{dropOffs:true,...near(s.x,s.y)&&{standing:true,low:.9}})!==null){
    // Jumping again within chain_s of touchdown climbs the chain, like Mario's
    // double and triple jump; its last link needs chain_speed_mps of ground speed.
    const last=1+j.chain_mps.length,tier=s.chainLeft>0&&(s.jumpTier??1)<last?(s.jumpTier??1)+1:1;
    s.jumpTier=tier===last&&tier>1&&s.speed<j.chain_speed_mps?1:tier;
    // Standing jumps play; moving ones are athletic: leap, tuck, then the flip.
    const moving=Math.max(speed,s.speed??0)>.5;
    s.jumpStyle=moving?['leap','tuck','flip'][s.jumpTier-1]:s.jumpTier>1?'star':['celebrate','heel_click','star'][s.jumpCount%3];
    s.sliding=false;s.jumpCount++;s.jumpPhase='takeoff';s.jumpTime=0;s.jumpBuffer=0;
    if(parkour){s.dodgeLeft=0;s.parkourJump=true;}
    // Chained hops carry their existing momentum through the next takeoff.
    if(parkour&&magnitude&&(spring||s.jumpTier===1)){
      const pace=spring?Math.max(s.speed??0,parkour.spring_mps):Math.max(s.speed??0,Math.min(speed,parkour.jump_start_mps));
      const along=spring?1:.45;
      s.vx=s.vx*(1-along)+inputX/magnitude*pace*along;
      s.vy=s.vy*(1-along)+inputY/magnitude*pace*along;
    }
    if(!(config.accel_mps2<Infinity)){s.vx=vx;s.vy=vy;}
  }
  const heading=s.heading??0;
  // A vault or a fall can set him down a little inside a rock's flank, where no push clears him and every sweep starts in contact.
  // From there a step that takes him further out is never refused. Wedged in a pocket narrower than he is (no push clears him), he may
  // squeeze any way that keeps his middle off the rock: a tenth of a metre, more than he covers in one step, so never through it.
  let wedged=false;
  const depth=(x,y,z,hs)=>Math.max(...hs.map(h=>hitTest?.contact?.([x,y,z+h],config.radius_m)?.depth??0));
  const leaving=(x,y,z,hs)=>{const now=depth(s.x,s.y,s.z,hs);if(!now)return false;const then=depth(x,y,z,hs);return then<now||wedged&&then<config.radius_m*.7;};
  const blocked=(x,y)=>{
    const z=height(x,y),distance=Math.hypot(x-s.x,y-s.y);
    return !Number.isFinite(z)||(s.grounded?Math.abs(z-s.z)>Math.max(config.max_step_m,distance*config.max_grade):z>s.z+config.max_step_m)
      ||hits(x,y,s.grounded?z:s.z)
      // The floor is terrain only, so passing over a structure in the air would
      // land him inside its box, where nothing can move him again. A trunk or mesh
      // he is already above (a flared trunk below a push-off) never stops him
      // moving: only a move that newly puts him over one does.
      ||(!s.grounded&&overSolid(x,y,z)&&!(overSolid.last.type&&overSolid(s.x,s.y,height(s.x,s.y))));
  };
  function hits(x,y,z){const hs=body([s.x,s.y],[x,y]);return hs.some(h=>hitTest?.([s.x,s.y,s.z+h],[x,y,z+h],config.radius_m))&&!leaving(x,y,z,hs);}
  // The sweep stops a hair above the floor, so a deck he would land on is not itself the solid in the way.
  function overSolid(x,y,z){overSolid.last=hitTest?.([x,y,s.z+config.radius_m],[x,y,Math.min(s.z,z+.05)+config.radius_m],config.radius_m);return !!overSolid.last;}
  // Trunks and meshes slide on their true surface: the move is made, then pushed
  // back out across the ground along the contact normal (collision.js pushOut), so
  // he hugs what stopped him. Null leaves the move to the world-axis slide (untyped
  // boxes, terrain, older clients); {stuck} means no push clears him.
  const flush=(x,y)=>{
    const z=s.grounded?height(x,y):s.z,out=hitTest?.pushOut?.(body([x,y]).map(h=>[x,y,z+h]),config.radius_m,{horizontal:true});
    return out?.offset?{x:x+out.offset[0],y:y+out.offset[1],normals:out.normals}:out??null;
  };
  // Pushed out past an edge, he falls from where he was.
  const pushedTo=({x,y})=>{
    s.x=x;s.y=y;if(!s.grounded)return;
    const z=height(x,y);
    if(z<s.z-config.max_step_m){s.grounded=false;s.jumpPhase='airborne';s.jumpTime=0;s.vz=0;s.jumpVz=j.hop_mps;s.sliding=false;}else s.z=z;
  };
  // Foliage (optional `foliage` contract): it slows the stride to `slow` of its
  // target, drags any motion at drag_per_s, and each crown he enters knocks him
  // sideways by knock times his speed, the same way for the same path.
  const leaves=config.foliage&&hitTest?.soft?config.foliage:null;
  for(let remaining=duration;remaining>1e-10;){
    const step=Math.min(remaining,1/120);remaining-=step;
    // A fall or a hop can end a hair inside a trunk or mesh, and every move would
    // then start blocked: step out of it first.
    const inside=flush(s.x,s.y);wedged=!!inside?.stuck;
    if(inside?.normals){
      pushedTo(inside);
    }
    if(s.sliding){
      // Friction removes momentum; downhill gravity adds only the slope component.
      const e=.2,hx=(height(s.x+e,s.y)-height(s.x-e,s.y))/(2*e),hy=(height(s.x,s.y+e)-height(s.x,s.y-e))/(2*e);
      if(Number.isFinite(hx)&&Number.isFinite(hy)){s.vx-=j.gravity_mps2*hx/(1+hx*hx+hy*hy)*step;s.vy-=j.gravity_mps2*hy/(1+hx*hx+hy*hy)*step;}
      const v=Math.hypot(s.vx,s.vy),decay=Math.max(0,1-slide.friction_mps2*step/(v||1));s.vx*=decay;s.vy*=decay;
    }else if(s.grounded&&s.jumpPhase!=='takeoff'&&!s.dodgeLeft){
      // Traction: speed up at accel_mps2, brake (release, reverse) at decel_mps2.
      // Contracts without them keep the original instant response. A tumble
      // ignores input and only brakes.
      const slow=leaves&&s.foliage?.length?leaves.slow:1;
      const [tx,ty,tspeed]=s.jumpPhase==='tumble'?[0,0,0]:[vx*slow,vy*slow,speed*slow];
      const dx=tx-s.vx,dy=ty-s.vy,length=Math.hypot(dx,dy);
      const rate=tx*s.vx+ty*s.vy>=0&&tspeed>=Math.hypot(s.vx,s.vy)?config.accel_mps2??Infinity:config.decel_mps2??Infinity;
      const amount=Math.min(1,rate*step/(length||1));
      s.vx+=dx*amount;s.vy+=dy*amount;
    }
    else if(!s.grounded&&s.jumpPhase!=='bounce'&&(magnitude||parkour&&s.parkourJump&&!input.jump)){
      const dx=vx-s.vx,dy=vy-s.vy,length=Math.hypot(dx,dy),amount=Math.min(1,(magnitude?j.air_control_mps2:parkour.air_brake_mps2)*step/(length||1));
      s.vx+=dx*amount;s.vy+=dy*amount;
    }
    if(s.jumpPhase==='bounce'){
      s.fallPitch=(s.fallPitch??0)+(s.fallSpin??0)*step;s.fallRoll=(s.fallRoll??0)+(s.fallRollRate??0)*step;
    }else if(s.jumpPhase==='tumble'){
      const settle=1-Math.exp(-9*step);s.fallPitch=(s.fallPitch??0)*(1-settle);s.fallRoll=(s.fallRoll??0)*(1-settle);
    }
    const oldFloor=height(s.x,s.y);
    let moved=false;
    if(blocked(s.x+s.vx*step,s.y+s.vy*step)){
      const out=flush(s.x+s.vx*step,s.y+s.vy*step);
      if(out?.normals&&!blocked(out.x,out.y)){
        pushedTo(out);moved=true;
        for(const [nx,ny] of out.normals){const into=s.vx*nx+s.vy*ny;if(into<0){s.vx-=into*nx;s.vy-=into*ny;}}
      }else if(out){s.vx=s.vy=0;}
      else{
        // Slide along what stopped us on a world axis: for an untyped box the
        // free axis of the move is the tangent; head-on contact still stops.
        const axes=Math.abs(s.vx)>=Math.abs(s.vy)?[[1,0],[0,1]]:[[0,1],[1,0]];
        const free=axes.find(([a,b])=>Math.abs(a*s.vx+b*s.vy)>1e-6&&!blocked(s.x+a*s.vx*step,s.y+b*s.vy*step));
        s.vx*=free?.[0]??0;s.vy*=free?.[1]??0;
      }
    }
    if(!moved&&(s.vx||s.vy)){s.x+=s.vx*step;s.y+=s.vy*step;if(s.grounded)s.z=height(s.x,s.y);}
    if(leaves){
      const inside=hitTest.soft([s.x,s.y,s.z+.9],config.radius_m),before=s.foliage??[];
      if(inside.length){const decay=Math.exp(-leaves.drag_per_s*step);s.vx*=decay;s.vy*=decay;}
      for(const {shape} of inside)if(!before.includes(shape.id)){
        const v=Math.hypot(s.vx,s.vy),[ux,uy]=knockDirection(shape,[s.x,s.y,s.z]);
        s.vx+=ux*leaves.knock*v;s.vy+=uy*leaves.knock*v;s.knock=Math.max(s.knock??0,leaves.knock*v);
        // Which way it pushed him, for presentation: +1 to his left, -1 to his right.
        const h=s.heading??0;s.knockSide=Math.sign(-ux*Math.sin(h)+uy*Math.cos(h))||1;
      }
      s.foliage=inside.map(({shape})=>shape.id);
    }
    s.speed=Math.hypot(s.vx,s.vy);
    if(s.speed>.01)s.heading=Math.atan2(s.vy,s.vx);
    if(s.jumpPhase==='takeoff'){
      s.jumpTime+=step;
      if(s.jumpTime>=j.takeoff_s){
        s.grounded=false;s.jumpPhase='airborne';s.jumpTime=0;
        // A running start adds speed_lift of the ground speed to the launch.
        s.vz=s.jumpVz=(s.jumpTier>1?j.chain_mps[s.jumpTier-2]:['hop','leap'].includes(s.jumpStyle)?j.hop_mps:j.takeoff_mps)+j.speed_lift*s.speed;
      }
    }else if(!s.grounded){
      // Stylized gravity: letting go on the way up raises it, ending the rise
      // early but smoothly, and holding through the top eases it so he hangs at
      // the peak (tap for a crisp hop, hold to float). A held arc stays
      // symmetric about the apex, so he lands as fast as he launched.
      const g=j.gravity_mps2*(s.jumpPhase!=='airborne'?1:!input.jump&&s.vz>0?j.release_gravity:input.jump&&Math.abs(s.vz)<j.apex_mps?j.apex_gravity:1);
      const next=s.z+s.vz*step-.5*g*step*step;
      const ceiling=hitTest?.([s.x,s.y,s.z+1.5],[s.x,s.y,next+1.5],config.radius_m);
      s.vz-=g*step;
      if(ceiling&&next>s.z)s.vz=Math.min(0,s.vz);else s.z=next;
      const floor=height(s.x,s.y)??oldFloor;
      if(Number.isFinite(floor)&&s.z<=floor){
        // A high fall bounces once (tumble_mps, rebound), then tumbles for tumble_s.
        const impact=-s.vz;s.z=floor;s.vz=0;s.jumpTime=0;
        if(parkour)s.parkourJump=false;
        if(s.jumpPhase==='bounce'){
          s.grounded=true;s.jumpPhase='tumble';s.fallPitch=Math.atan2(Math.sin(s.fallPitch??0),Math.cos(s.fallPitch??0));
          s.fallRoll=Math.atan2(Math.sin(s.fallRoll??0),Math.cos(s.fallRoll??0));s.fallSpin=s.fallRollRate=0;
        }
        else if(j.tumble_mps&&impact>j.tumble_mps){s.landingSpeed=impact;s.vz=impact*j.rebound;s.jumpPhase='bounce';
          // Impact impulse acting below the body centre: faster incoming travel
          // produces more rotation; the sign follows the actual contact velocity.
          const h=s.heading??0,forward=s.vx*Math.cos(h)+s.vy*Math.sin(h),side=-s.vx*Math.sin(h)+s.vy*Math.cos(h);
          s.fallPitch=0;s.fallRoll=0;s.fallSpin=Math.max(-18,Math.min(18,forward*impact*.035));
          s.fallRollRate=Math.max(-9,Math.min(9,side*impact*.035));
          s.vx*=.65;s.vy*=.65;}
        else{s.landingSpeed=impact;s.grounded=true;s.jumpPhase='landing';s.chainLeft=j.chain_s;}
      }
      else s.jumpTime+=step;
    }else if(s.jumpPhase==='landing'||s.jumpPhase==='tumble'){
      s.jumpTime+=step;
      if(s.jumpTime>=(s.jumpPhase==='tumble'?j.tumble_s:landingTime(s,j))){s.jumpPhase='grounded';s.jumpTime=0;s.fallPitch=s.fallRoll=0;}
    }
  }
  if(parkour)s.dodging=s.grounded&&s.dodgeLeft>0;
  s.groundZ=height(s.x,s.y)??state.groundZ??state.z;
  // On a structure's floor (for presentation: feet and shadow stand on it, not on the terrain below).
  s.deck=deckAt(s.x,s.y)!==null;
  // Signed yaw rate (rad/s, positive turning left) for leaning and turn clips.
  const turn=s.heading-heading;s.turnRate=Math.atan2(Math.sin(turn),Math.cos(turn))/duration;
  s.jumpBuffer=Math.max(0,(s.jumpBuffer??0)-duration);s.chainLeft=Math.max(0,(s.chainLeft??0)-duration);
  // The last knock, for presentation, fading at 4 per second.
  if(leaves)s.knock=(s.knock??0)*Math.exp(-4*duration);
  const phaseDuration=s.jumpPhase==='takeoff'?j.takeoff_s:s.jumpPhase==='landing'?landingTime(s,j):s.jumpPhase==='tumble'?j.tumble_s:
    2*s.landingSpeed*j.rebound/j.gravity_mps2;
  // In the air, progress follows the arc itself (0.5 at the apex), so a jump cut
  // short reaches its apex pose early instead of lagging behind it.
  const v0=s.jumpVz??j.takeoff_mps;
  s.jumpProgress=s.jumpPhase==='grounded'?0:s.jumpPhase==='airborne'?Math.min(1,Math.max(0,(v0-s.vz)/(2*v0))):Math.min(1,s.jumpTime/phaseDuration);
  return s;
}

export function unharnessFlight(state,walkConfig,flightConfig,height,hitTest){
  if(!state?.grounded||state.impact||!flightConfig.modes[state.mode])return null;
  const z=safeWalkGround(state.x,state.y,walkConfig,height,hitTest);
  if(z===null||Math.abs(state.z-flightConfig.landing_clearance_m-z)>.15)return null;
  return {x:state.x,y:state.y,z,groundZ:z,heading:state.heading,speed:0,grounded:true,jumpPhase:'grounded',jumpCount:0,
    harnessMode:state.mode,harnessWeather:state.weather};
}

/** Letting go of a wing in the air: only where the fall ends in water deep enough to dive into, from high enough to turn
 * head down. Returns the falling body with the wing's own way on it, or null to stay hooked in. */
export function letGoOverWater(state,walkConfig,flightConfig,waterAt){
  if(!state||state.grounded||state.launching||!flightConfig.modes[state.mode])return null;
  const deep=walkConfig.swim?.plunge_depth_m,way=state.groundSpeed??state.speed??0,vx=state.vx??Math.cos(state.heading)*way,vy=state.vy??Math.sin(state.heading)*way;
  const below=waterAt?.(state.x,state.y),drop=below?state.z-below.surface_z:0;
  if(!deep||!(below?.depth>=deep)||drop<4)return null;
  const t=Math.sqrt(2*drop/(walkConfig.jump?.gravity_mps2??jumpDefaults.gravity_mps2));
  for(const k of [.5,1])if(!(waterAt(state.x+vx*t*k,state.y+vy*t*k)?.depth>=deep))return null;
  return {x:state.x,y:state.y,z:state.z,heading:state.heading,speed:way,vx,vy,vz:Math.min(0,state.vertical??0),mode:'ground',grounded:false,
    jumpPhase:'airborne',jumpStyle:'hop',jumpTime:0,jumpCount:1,fallFrom:state.z,harnessMode:state.mode,harnessWeather:state.weather};
}

export function reharnessWalk(state,walkConfig,flightConfig,height,hitTest){
  // Only from the ground: never from a trunk or the water.
  if(state?.mode&&state.mode!=='ground')return null;
  if(!state?.harnessMode||state.grounded===false||!['grounded',undefined].includes(state.jumpPhase))return null;
  const z=safeWalkGround(state.x,state.y,walkConfig,height,hitTest);
  if(z===null||Math.abs(state.z-z)>.15||!flightConfig.modes[state.harnessMode])return null;
  const s=launchFlight(flightConfig,state.harnessMode,{xy_m:[state.x,state.y],heading_deg:state.heading*180/Math.PI,clearance_m:flightConfig.landing_clearance_m},height,state.harnessWeather);
  return {...s,grounded:true,speed:0,vertical:0,vario:0,engine:0,throttle:0,pressure:0,figure:'Harnessed · ready to launch'};
}

/** Assisted ground run/hop at this exact contact position, without a preset or
 * awarded height. Gliding wings need descending ground or lift; motor spools
 * from idle. The client must require a fresh launch input.
 */
export function relaunchGround(state,walkConfig,flightConfig,height,hitTest){
  if(relaunchRefusal(state,walkConfig,flightConfig,height,hitTest))return null;
  if(flightConfig.ground_launch)return {...state,grounded:true,launching:true,launchTime:0,launchProgress:0,launchInflation:0,launchRunSpeed:0,launchDistance:0,launchAborted:false,
    speed:0,vertical:0,vario:0,pressure:0,pilotPitch:0,pilotRoll:0,pilotPitchRate:0,pilotRollRate:0,
    bank:0,rollRate:0,pitch:0,pitchRate:0,brakeLeft:0,brakeRight:0,accelerator:0,
    landingSpeed:undefined,landingGroundSpeed:undefined,landingNormalSpeed:undefined,landingVelocity:undefined,landingQuality:undefined,
    handleLeft:state.mode==='parakite'?.45:0,handleRight:state.mode==='parakite'?.45:0,
    throttle:state.mode==='paramotor'?.65:0,engine:0,figure:'Inflating wing',collapsed:false,knock:0,foliage:[]};
  const vertical=3.2,speed=flightConfig.modes[state.mode].trim_mps;
  return {...state,grounded:false,speed,vertical,vario:vertical,
    pressure:.45,throttle:state.mode==='paramotor'?.65:0,engine:0,figure:'Ground launch',
    // A collapsed wing is laid out again for the launch.
    ...(state.collapsed!==undefined?{collapsed:false,knock:0,foliage:[]}:{})};
}

/** Why a relaunch here would be refused, or null: 'ground' for footing, slope or
 * an obstacle in the run, 'canopy' when the wing would rise into foliage or a solid.
 */
export function relaunchRefusal(state,walkConfig,flightConfig,height,hitTest){
  if(!unharnessFlight(state,walkConfig,flightConfig,height,hitTest))return 'ground';
  const vertical=3.2,speed=flightConfig.modes[state.mode].trim_mps,base=state.z-flightConfig.landing_clearance_m;
  const ahead=[state.x+Math.cos(state.heading)*3,state.y+Math.sin(state.heading)*3],z=height(...ahead);
  if(!Number.isFinite(z)||z>state.z||hitTest?.([state.x,state.y,state.z],[...ahead,z+flightConfig.landing_clearance_m],.45))return 'ground';
  for(let distance=.2;distance<=3.001;distance+=.2){
    const floor=height(state.x+Math.cos(state.heading)*distance,state.y+Math.sin(state.heading)*distance),t=distance/speed;
    if(!Number.isFinite(floor)||floor>base+vertical*t-6*t*t-.01)return 'ground';
  }
  if(flightConfig.collapse&&hitTest){
    // The wing rises over the first 0.7 s of the run: none of it may meet foliage or a
    // solid there, or the launch would only collapse a moment later.
    const reach=speed*.7;
    for(let d=0;d<=reach+1e-9;d+=.5)
      if(canopyTouches(canopySegment({...state,bank:0,x:state.x+Math.cos(state.heading)*d,y:state.y+Math.sin(state.heading)*d},flightConfig),hitTest))return 'canopy';
  }
  return null;
}
