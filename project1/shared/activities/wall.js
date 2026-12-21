/** Wall running and wall jumps, in world metres (x east, y north, z up), off anything upright he
 * meets in the air: a building's or a dwelling's walls (meshes and boxes), a tree's bole, and the
 * granite's faces (terrain that rises face_m above his feet within a stride). Tuning: player.json
 * walk.wall.
 * All of them want a metre of open air over his head, so none starts in a cramped space.
 *   - In the air, meeting a wall at a glancing angle at run_min_mps along it, he runs along it:
 *     gravity eases off (run_gravity, back to full over run_s), he follows its surface round
 *     curves (a bole, a rounded wall) and flies on past its end.
 *   - Head on at up_min_mps into a building or a granite face, he runs up it (up_mps) and pulls
 *     himself onto a ledge within ledge_reach_m of his feet at the top. Boles are climbed instead.
 *   - A fresh jump press on a wall, running or in any airborne contact facing it, kicks him off:
 *     out_mps away from the face, up_kick_mps up, keeping `carry` of his run along it. A wall he
 *     just left cannot take him again for cooldown_s, so two facing walls chain. Trees keep their
 *     own push-off (climb.js) for a press against the bark.
 *   - Pushing into a granite face (on foot, or when a run up it runs out), he holds on and climbs it free:
 *     the stick's forward climbs (face_up_mps) or descends (face_down_mps), its sideways traverses
 *     (face_side_mps), and he follows the rock's own contour a hand's width off it. Where it no longer
 *     stands at his chest he pulls over the top; a jump kicks off, the tuck drops off, and climbing down
 *     onto ground he stands on puts him on his feet.
 *   - Pushing toward a boulder's lip within ledge_reach_m of his feet while in the air, he grabs it and
 *     mantles over, though its rounded flank never met his chest as an upright face.
 *   - On a granite face, a jump with the stick up or across leaps that way over the rock (leap_up_m, leap_side_m in
 *     leap_s) and catches it again; where the rock ends before the catch he flies on across the gap, and can take
 *     hold of whatever he meets. With the stick centred or back the jump kicks off.
 *     Where the world marks climbing holds (world.holds(x, y, z, reach) -> [{x, y, z}], each a hold's top), the leap goes
 *     for the one the stick points at, up to hold_reach_m away, and lands with his hands on it. A press during a leap
 *     is kept, so one leap runs into the next.
 *   - A lip too high to mantle but within hang_reach_m of his feet, he catches with his hands and hangs by: the
 *     stick's sideways shimmies along it (shimmy_mps) as far as the lip runs, forward pulls him up and over, back or
 *     the tuck drops him, and a jump leaps along the lip or, away from it, kicks off.
 *   - Moving on top of a rock, a jump pointed at another rock's top (world.tops(x, y, reach) -> [{x, y, z}]) within
 *     bound_reach_m is a bound: a running leap that lands him on it, still moving, so a line of stones is run from one
 *     to the next. From the ground, or pointed anywhere else, a jump is only a jump.
 *   - Running at a boulder or a fallen log too high to step over, he flows over it without a press: up to vault_up_m high
 *     and shallow enough, a vault (a paw planted on its crest, down on the far side at the pace he came with); higher, up
 *     to mount_up_m, or too deep to clear, he springs onto its top and runs on,
 *     and off its far edge too (edge_drop_m down at most). Walking, a rock only stops him and an edge still holds him.
 * Every exit hands him to walk.js in the air; the tuck (slide) lets go of a wall.
 */
const defaults={reach_m:.3,min_clear_m:.5,face_m:1.6,run_min_mps:5,run_rise_mps:3.5,run_gravity:.12,run_s:.9,run_drag_mps2:2,
  up_min_mps:4,up_mps:9,up_gravity:.9,up_s:.6,ledge_reach_m:1,mantle_s:.35,out_mps:7,up_kick_mps:11,carry:.6,cooldown_s:.35,
  face_up_mps:2.2,face_down_mps:3,face_side_mps:1.8,face_hold_m:.08,
  leap_up_m:2.6,leap_side_m:3.2,leap_s:.42,hold_reach_m:4.2,hands_m:1.26,hang_reach_m:1.8,hang_drop_m:1.3,shimmy_mps:1.5,hang_settle_s:.22,
  bound_reach_m:8.5,bound_min_m:1.8,bound_up_m:2.4,bound_down_m:5,bound_mps:8.5,
  vault_min_mps:5,vault_up_m:1.35,vault_far_m:6,vault_down_m:1.5,vault_look_m:2,mount_up_m:2.5,mount_mps:5,edge_drop_m:3,log_cone:.87,log_lead_m:1.5};
const rules=config=>({...defaults,...config.wall});
const gravity=config=>config.jump?.gravity_mps2??9.81;
const smooth=t=>t*t*(3-2*t);
/** In a move of its own. Leaving a tree, a limb or the water says 'ground', which is on foot, as no mode is. */
export const busy=s=>!!s.mode&&s.mode!=='ground';
/** Whether he is asked to run: the client's running is `run_amount` (keys and a full stick); `run` alone is a script's, or Shift's. */
const running=input=>(input.run_amount??(input.run?1:0))>.5;
/** Whether his body (spheres at the knee, chest and head) is stopped moving from `a` to `b`: the
 * face he runs on sits a hand's width off, outside a sphere a hair smaller than his own. */
const bodyBlocked=(world,r,a,b,at=[r+.05,.9,1.5])=>at.some(h=>world.hitTest?.([a[0],a[1],a[2]+h],[b[0],b[1],b[2]+h],r-.03));
const WALL_FIELDS=['wallPhase','wallN','wallSign','wallSpeed','wallTime','wallSolid','mantleFrom','mantleTo','leapFrom','leapTo','leapN','lipZ','hangDeep','leapNext','boundRise','vaultOn','vaultAt'];

/** What his feet would stand on at (x, y), no higher than `top`: a deck, gallery or bridge, else the terrain. */
function floorAt(world,x,y,top){
  const t=world.height(x,y),d=world.hitTest?.floor?.(x,y,top,Number.isFinite(t)?t:-Infinity)??null;
  return d!==null&&!(d<=t)?d:t;
}

/** The upright surface within `reach_m` of his body: {normal: [x, y] (unit, out of the face),
 * gap (m from his centre line to it), solid (the shape, or null for granite)} or null. Granite
 * counts once it rises `face` above his feet (running up one, any of it still above them does). */
export function wallContact(s,world,config,face=rules(config).face_m){
  const c=rules(config),r=config.radius_m,probe=r+c.reach_m;
  let best=null;
  for(const h of [.9,1.5]){
    const hit=world.hitTest?.contact?.([s.x,s.y,s.z+h],probe);if(!hit)continue;
    const l=Math.hypot(hit.normal[0],hit.normal[1]);
    if(l>.8&&(!best||probe-hit.depth<best.gap))best={normal:[hit.normal[0]/l,hit.normal[1]/l],gap:probe-hit.depth,solid:hit.shape};
  }
  if(best)return best;
  // Granite: terrain a storey above his feet a stride away, its face turned toward him.
  for(let k=0;k<8;k++){
    const a=k*Math.PI/4,dx=Math.cos(a),dy=Math.sin(a),qx=s.x+dx*probe,qy=s.y+dy*probe,h=world.height(qx,qy);
    if(!Number.isFinite(h)||h<s.z+face)continue;
    const e=.5,gx=(world.height(qx+e,qy)-world.height(qx-e,qy))/(2*e),gy=(world.height(qx,qy+e)-world.height(qx,qy-e))/(2*e),g=Math.hypot(gx,gy);
    if(!(g>1.2))continue;  // steeper than 50 degrees: a face, not a slope he could have walked
    const n=[-gx/g,-gy/g];if(n[0]*dx+n[1]*dy>-.3)continue;
    const gap=probe*-(n[0]*dx+n[1]*dy);
    if(!best||gap<best.gap)best={normal:n,gap,solid:null};
  }
  return best;
}

/** Whether the stick pushes into a face turned toward `n`. */
const pushesInto=(input,n,k)=>{const m=Math.hypot(input.x??0,input.y??0);return m>.3&&-((input.x??0)*n[0]+(input.y??0)*n[1])/m>k;};

/** The granite in front of him at chest height (z + 0.9), searched along -n from (x, y): {at: [x, y], n, grade}
 * (grade is the rock's rise per metre there), or null where nothing stands that high within reach. */
function graniteAt(world,x,y,z,n){
  const top=z+.9,rise=(d)=>world.height(x-n[0]*d,y-n[1]*d)-top;
  let d0=-.6;if(!(rise(d0)<0))return null;  // already inside the rock: no sound contour here
  for(let d=d0+.1;d<=1.6;d+=.1){
    if(!(rise(d)>=0)){d0=d;continue;}
    let a=d0,b=d;for(let i=0;i<5;i++){const m=(a+b)/2;rise(m)>=0?b=m:a=m;}
    const qx=x-n[0]*b,qy=y-n[1]*b,e=.5,gx=(world.height(qx+e,qy)-world.height(qx-e,qy))/(2*e),gy=(world.height(qx,qy+e)-world.height(qx,qy-e))/(2*e),g=Math.hypot(gx,gy);
    return {at:[qx,qy],n:g>1e-6?[-gx/g,-gy/g]:n,grade:g};
  }
  return null;
}
// Holding rock is a recovery: a stumble or tumble he grabbed out of does not follow him off the face.
const onFace=(s,n)=>({...s,balance:undefined,sliding:false,mode:'wall',wallPhase:'face',wallN:n,wallSign:1,wallSpeed:0,wallTime:0,wallSolid:false,grounded:false,
  jumpPhase:'airborne',vx:0,vy:0,vz:0,speed:0,heading:Math.atan2(-n[1],-n[0]),jumpProgress:0});

/** Leave the wall for walk.js's air, moving at (vx, vy, vz). */
function leave(s,[vx,vy],vz,c,fields={}){
  const out={...s,mode:undefined,grounded:false,jumpPhase:'airborne',jumpTime:0,vx,vy,vz,jumpVz:Math.max(vz,1),speed:Math.hypot(vx,vy),
    heading:Math.hypot(vx,vy)>.1?Math.atan2(vy,vx):s.heading,parkourJump:false,wallCooldown:c.cooldown_s,lastWall:s.wallN,...fields};
  for(const k of WALL_FIELDS)delete out[k];
  return out;
}
/** The kick off a wall: away from it and up, keeping `carry` of the run along it, steered by the stick. */
function kick(s,n,along,input,c){
  const t=[-n[1],n[0]],mag=Math.hypot(input.x??0,input.y??0),steer=mag>.1?((input.x??0)*t[0]+(input.y??0)*t[1])/mag:0;
  const a=along*c.carry+steer*c.out_mps*.5;
  return leave({...s,wallN:n},[n[0]*c.out_mps+t[0]*a,n[1]*c.out_mps+t[1]*a],c.up_kick_mps,c,
    {jumpStyle:'wall',jumpTier:1,jumpCount:(s.jumpCount??0)+1,jumpBuffer:0,jumpProgress:0,jumpVz:c.up_kick_mps});
}

/** A boulder's lip he is pushing toward in the air, within reach of his feet. He grabs it and pulls over (the mantle), as a climber does, even where no upright
 * face met his chest: a rounded stone stops his knee but never reads as a wall. Needs the stick
 * held toward it, a lip above his own floor, a body blocked short of it, and room to stand on it. */
function ledgeGrab(s,input,world,config,c){
  const mag=Math.hypot(input.x??0,input.y??0);if(mag<.3||!world.hitTest)return null;
  const r=config.radius_m,dx=input.x/mag,dy=input.y/mag,lx=s.x+dx*(r+.45),ly=s.y+dy*(r+.45);
  const ledge=floorAt(world,lx,ly,s.z+c.ledge_reach_m);
  // A lip a little under his feet counts too: he has already risen past the shoulder that stopped him.
  if(!Number.isFinite(ledge)||ledge>s.z+c.ledge_reach_m||ledge<s.z-.6||ledge<floorAt(world,s.x,s.y,s.z)+.3)return null;
  if(ledge>s.z+.05&&!bodyBlocked(world,r,[s.x,s.y,s.z],[lx,ly,s.z]))return null;
  // Natural rock and fallen trees only (moraine boulders, deadfall logs): built things keep their faces' run-up and mantle, and their
  // decks and stair pockets are not grabbed into from below.
  const solid=[r+.05,.9].map(h=>world.hitTest.contact?.([s.x+dx*(r+.15),s.y+dy*(r+.15),s.z+h],r+.3)?.shape).find(Boolean)
    ??world.hitTest.contact?.([lx,ly,ledge-.1],r)?.shape;
  if(solid?.kind!=='boulder'&&solid?.kind!=='log')return null;
  // Room from the waist up: a rounded crown rising under his feet behind the lip is ground, not a ceiling.
  if(world.hitTest([lx,ly,ledge+.9],[lx,ly,ledge+1.7-r],r)||world.hitTest([s.x,s.y,s.z+1.5],[s.x,s.y,ledge+1.7],r))return null;
  return {...s,mode:'wall',wallN:[-dx,-dy],wallSign:1,wallSpeed:0,wallTime:0,wallSolid:true,grounded:false,jumpPhase:'airborne',
    wallPhase:'mantle',mantleFrom:[s.x,s.y,s.z],mantleTo:[lx,ly,ledge],vz:0,speed:0,jumpStyle:'push',jumpProgress:0};
}

const NATURAL=shape=>shape?.kind==='boulder'||shape?.kind==='log';
/** On top of a fallen log and pushing along it, his steps keep to its back: the stick (same strength) is bent toward a point on the
 * trunk's centre line `log_lead_m` ahead. Pushed `log_cone` or more off its line he means to leave it, and the stick is his own; so is it for a jump. */
export function alongLog(state,input,config,world){
  const mag=Math.hypot(input.x??0,input.y??0);
  if(!config.wall||!state.deck||!state.grounded||mag<.4||input.jump||state.sliding||state.dodging||!world.hitTest?.contact)return input;
  const c=rules(config),log=world.hitTest.contact([state.x,state.y,state.z],config.radius_m)?.shape;if(log?.kind!=='log'||log.leaning||!log.mesh)return input;
  // Both fallen-tree models lie along their own +x (build_fallen_tree.py), so the first column is the trunk's line.
  const m=log.mesh.matrix,l=Math.hypot(m[0],m[1]),a=[m[0]/l,m[1]/l],along=(input.x*a[0]+input.y*a[1])/mag;if(Math.abs(along)<c.log_cone)return input;
  const side=(state.y-m[13])*a[0]-(state.x-m[12])*a[1],ahead=Math.sign(along)*c.log_lead_m,tx=a[0]*ahead+a[1]*side,ty=a[1]*ahead-a[0]*side,t=Math.hypot(tx,ty);
  return {...input,x:tx/t*mag,y:ty/t*mag};
}
/** The lip of a boulder or log in front of (x, y), whose face is turned toward `n`: {z, n, d} (d metres in from him) or
 * null. It is searched for inward from his chest, and is the rock nearest the height `near` within `slack` of it, so on a
 * sloping shoulder his hands keep their level. Holding on reaches a little farther in (`reach`) than catching, so a lip
 * he has hold of is not lost to a bulge that pushes him out. */
function lipAt(world,config,x,y,n,near,slack,reach=.75){
  const r=config.radius_m,hit=world.hitTest?.contact?.([x,y,near-.3],r+reach-.15);if(!hit||!NATURAL(hit.shape)||hit.shape.leaning)return null;  // a leaning trunk has no top to climb on to
  const l=Math.hypot(hit.normal[0],hit.normal[1]);if(l<.3)return null;
  const m=[hit.normal[0]/l,hit.normal[1]/l];if(m[0]*n[0]+m[1]*n[1]<.3)return null;
  let best=null;
  for(let d=r;d<=r+reach;d+=.1){
    const z=floorAt(world,x-m[0]*d,y-m[1]*d,near+slack);
    if(Number.isFinite(z)&&Math.abs(z-near)<=slack&&(!best||Math.abs(z-near)<Math.abs(best.z-near)-.02))best={z,n:m,d};
    // Already holding on, where the crown climbs straight past his hands he keeps their level against it.
    else if(!best&&reach>.75&&floorAt(world,x-m[0]*d,y-m[1]*d,near+2)>near+slack)return {z:near,n:m,d};
  }
  return best;
}
/** A lip over his reach to mantle, near the top of his rise or on the way down: he catches it and hangs. */
function hangGrab(s,input,world,config,c){
  const mag=Math.hypot(input.x??0,input.y??0);if(mag<.3||!world.hitTest?.contact||(s.vz??0)>2)return null;
  const n=[-input.x/mag,-input.y/mag],mid=s.z+(c.ledge_reach_m+c.hang_reach_m)/2,lip=lipAt(world,config,s.x,s.y,n,mid,(c.hang_reach_m-c.ledge_reach_m)/2);
  if(!lip||lip.z-c.hang_drop_m<floorAt(world,s.x,s.y,s.z)+.2)return null;  // his feet would be on the ground: he can walk round
  if(world.hitTest([s.x,s.y,s.z+1.5],[s.x,s.y,Math.max(s.z,lip.z-c.hang_drop_m)+1.6],config.radius_m))return null;
  return {...onFace(s,lip.n),wallPhase:'hang',wallSolid:true,lipZ:lip.z};
}

/** At the foot of a marked route whose rock leans back too far to read as a face (45 to 65 degrees) but is too steep to
 * walk: {normal, solid: null}, as wallContact gives, or null. Only with a hold within reach above him. */
function routeFoot(s,world,c){
  const e=.6,gx=(world.height(s.x+e,s.y)-world.height(s.x-e,s.y))/(2*e),gy=(world.height(s.x,s.y+e)-world.height(s.x,s.y-e))/(2*e),g=Math.hypot(gx,gy);
  if(!(g>.9)||!world.holds?.(s.x,s.y,s.z+c.hands_m,c.hold_reach_m).some(h=>h.z>s.z+1))return null;
  const n=[-gx/g,-gy/g];return graniteAt(world,s.x,s.y,s.z,n)?.grade>1?{normal:n,solid:null}:null;
}

/** After walk.js's step (`s`, from `prev`): a ledge grab, a wall run, a run up a wall, a wall jump, or null. */
export function wallMove(prev,s,input,dt,config,world){
  const c=rules(config);
  if(prev.grounded&&input.jump&&!prev.jumpHeld&&!busy(prev)&&world.tops){const over=bound(prev,input,config,world,c);if(over)return over;}
  if(s.grounded){
    const over=vault(prev,s,input,dt,config,world,c)??runOff(prev,s,input,config,world,c);if(over)return over;
    s.lastWall=null;s.wallCooldown=0;s.wallUpUsed=false;
    // On foot against a granite face, pushing into it: he takes hold and climbs.
    if(s.sliding||s.jumpPhase!=='grounded'||Math.hypot(input.x??0,input.y??0)<.5)return null;
    const hit=wallContact(s,world,config)??routeFoot(s,world,c);
    return hit&&!hit.solid&&pushesInto(input,hit.normal,.7)&&!world.hitTest?.([s.x,s.y,s.z+1.5],[s.x,s.y,s.z+2.2],config.radius_m)?onFace(s,hit.normal):null;
  }
  s.wallCooldown=Math.max(0,(prev.wallCooldown??0)-dt);
  if(s.jumpPhase!=='airborne'||busy(s)||s.sliding)return null;
  if(s.z-floorAt(world,s.x,s.y,s.z+.05)<c.min_clear_m)return null;
  const grab=ledgeGrab(s,input,world,config,c)??(s.wallCooldown>0?null:hangGrab(s,input,world,config,c));if(grab)return grab;
  const hit=wallContact(s,world,config);if(!hit)return null;
  const n=hit.normal;
  // Not in a cramped space (under a helix's next turn, a gallery's underside): a metre of air over his head.
  if(world.hitTest?.([s.x,s.y,s.z+1.5],[s.x,s.y,s.z+2.5],config.radius_m))return null;
  if(s.wallCooldown>0&&s.lastWall&&n[0]*s.lastWall[0]+n[1]*s.lastWall[1]>.8)return null;
  // walk.js has already slid him along the face, so his approach is the velocity he came in with.
  const vx=prev.vx??0,vy=prev.vy??0,into=-(vx*n[0]+vy*n[1]),t=[-n[1],n[0]],along=vx*t[0]+vy*t[1];
  // A tree (a round bole, or an older client's box with a trunk record) is climbed, or pushed off by climb.js.
  const trunk=!!hit.solid&&(hit.solid.type==='trunk'||!!hit.solid.trunk||hit.solid.kind==='tree'),mag=Math.hypot(input.x??0,input.y??0);
  const away=mag>.1&&((input.x??0)*n[0]+(input.y??0)*n[1])/mag>.3;
  // A press that launched this jump is not also a kick: he must already have been in the air.
  if(input.jump&&!prev.jumpHeld&&prev.grounded===false&&!trunk&&into>-1)return kick(s,n,along,input,c);
  if(away)return null;
  const wall={...s,mode:'wall',wallN:n,wallTime:0,wallSolid:!!hit.solid,grounded:false,jumpPhase:'airborne'};
  if(Math.abs(along)>=c.run_min_mps&&Math.abs(along)>=into*.8)
    return {...wall,wallPhase:'run',wallSign:Math.sign(along),wallSpeed:Math.abs(along),vz:Math.max(s.vz??0,c.run_rise_mps),speed:Math.abs(along)};
  // Granite he meets without the pace to run up: he holds on, if he is pushing into it.
  if(!hit.solid&&into<c.up_min_mps&&Math.abs(along)<c.run_min_mps&&pushesInto(input,n,.5))return onFace(s,n);
  if(!trunk&&!s.wallUpUsed&&into>=c.up_min_mps&&into>Math.abs(along))
    return {...wall,wallPhase:'up',wallSign:1,wallSpeed:0,vz:Math.max(s.vz??0,c.up_mps),wallUpUsed:true,speed:0,heading:Math.atan2(-n[1],-n[0])};
  return null;
}

export function stepWall(state,input,dt,config,world){
  if(!(dt>0))return {...state};
  const c=rules(config),g=gravity(config),r=config.radius_m,s={...state};
  const edge=!!input.jump&&!s.jumpHeld;s.jumpHeld=!!input.jump;
  s.wallTime+=dt;
  let n=s.wallN;
  if(s.wallPhase==='mantle'){
    // Up first, then over the lip onto the ledge.
    const k=Math.min(1,s.wallTime/c.mantle_s),a=s.mantleFrom,b=s.mantleTo,up=smooth(Math.min(1,k*1.6)),over=smooth(Math.max(0,k*1.6-.6)/1);
    Object.assign(s,{x:a[0]+(b[0]-a[0])*Math.min(1,over),y:a[1]+(b[1]-a[1])*Math.min(1,over),z:a[2]+(b[2]-a[2])*up,jumpProgress:k,speed:0});
    if(k<1)return s;
    const out={...s,mode:undefined,x:b[0],y:b[1],z:b[2],groundZ:b[2],grounded:true,jumpPhase:'landing',jumpTime:0,landingSpeed:0,vx:0,vy:0,vz:0,speed:0,
      lastWall:null,wallCooldown:0,wallUpUsed:false};
    for(const k of WALL_FIELDS)delete out[k];
    return out;
  }
  if(s.wallPhase==='bound'||s.wallPhase==='vault')return stepBound(s,input,dt,c);
  if(s.wallPhase==='leap')return stepLeap(s,edge,dt,world,config,c);
  if(s.wallPhase==='hang')return stepHang(s,n,edge,input,dt,config,world,c);
  if(s.wallPhase==='face')return stepFace(s,n,edge,input,dt,config,world,c);
  const tan=[-n[1]*s.wallSign,n[0]*s.wallSign];
  if(edge)return kick(s,n,s.wallSpeed*s.wallSign,input,c);
  if(input.slide||input.tuck&&s.wallPhase==='up')return leave(s,[tan[0]*s.wallSpeed*.9+n[0]*1.5,tan[1]*s.wallSpeed*.9+n[1]*1.5],Math.min(s.vz,0),c);
  if(s.wallPhase==='up'){
    s.vz-=g*c.up_gravity*dt;
    // A gallery or a roof overhead ends the climb: he drops off the face.
    if(bodyBlocked(world,r,[s.x,s.y,s.z],[s.x,s.y,s.z+s.vz*dt]))return leave(s,[n[0]*1.5,n[1]*1.5],Math.min(s.vz,0),c);
    s.z+=s.vz*dt;
    // A ledge he can pull onto: the floor just inside the face, within reach of his feet, with room to stand.
    const lx=s.x-n[0]*(r+.45),ly=s.y-n[1]*(r+.45),ledge=floorAt(world,lx,ly,s.z+c.ledge_reach_m);
    if(Number.isFinite(ledge)&&ledge<=s.z+c.ledge_reach_m&&ledge>s.z-.3&&ledge>floorAt(world,s.x,s.y,s.z)+c.min_clear_m
      &&!world.hitTest?.([lx,ly,ledge+r+.05],[lx,ly,ledge+1.7-r],r))
      return {...s,wallPhase:'mantle',wallTime:0,mantleFrom:[s.x,s.y,s.z],mantleTo:[lx,ly,ledge],vz:0,jumpStyle:'push',jumpProgress:0};
    // Run out against granite with the stick still into it: he holds on and climbs on.
    if((s.vz<=0||s.wallTime>=c.up_s)&&!s.wallSolid&&pushesInto(input,n,.5)&&graniteAt(world,s.x,s.y,s.z,n))return {...onFace(s,n),wallUpUsed:true};
    if(s.vz<=0||s.wallTime>=c.up_s||!wallContact(s,world,config,.3))return leave(s,[n[0]*1.5,n[1]*1.5],Math.min(s.vz,0),c);
    return s;
  }
  // Running along it.
  const k=Math.min(1,s.wallTime/c.run_s);
  s.vz-=g*(c.run_gravity+(1-c.run_gravity)*k*k)*dt;
  s.wallSpeed=Math.max(0,s.wallSpeed-c.run_drag_mps2*dt);
  const speed=s.wallSpeed,nx=s.x+tan[0]*speed*dt,ny=s.y+tan[1]*speed*dt,nz=s.z+s.vz*dt;
  if(s.wallTime>=c.run_s||speed<c.run_min_mps*.6)return leave(s,[tan[0]*speed+n[0]*1.2,tan[1]*speed+n[1]*1.2],s.vz,c);
  // Something across his path (a corner, a post, a gallery overhead) ends the run against it; walk.js takes the knock.
  if(bodyBlocked(world,r,[s.x,s.y,s.z],[nx,ny,nz]))return leave(s,[n[0]*1.2,n[1]*1.2],Math.min(s.vz,0),c);
  const floor=floorAt(world,nx,ny,Math.max(s.z,nz)+.05);
  if(Number.isFinite(floor)&&nz<=floor){
    // Only onto a floor he has room to stand on; anywhere tighter, walk.js lands him.
    if(world.hitTest?.([nx,ny,floor+r+.02],[nx,ny,floor+1.7-r],r))return leave(s,[tan[0]*speed,tan[1]*speed],s.vz,c);
    const out={...s,mode:undefined,x:nx,y:ny,z:floor,groundZ:floor,grounded:true,jumpPhase:'landing',jumpTime:0,landingSpeed:-s.vz,
      vx:tan[0]*speed,vy:tan[1]*speed,vz:0,speed,lastWall:null,wallCooldown:0,wallUpUsed:false};
    for(const k of WALL_FIELDS)delete out[k];
    return out;
  }
  Object.assign(s,{x:nx,y:ny,z:nz});
  const hit=wallContact(s,world,config);
  // Off its end: on past the corner at the pace he had.
  if(!hit||hit.normal[0]*n[0]+hit.normal[1]*n[1]<.5)return leave(s,[tan[0]*speed,tan[1]*speed],s.vz,c);
  n=hit.normal;
  const t2=[-n[1],n[0]],sign=t2[0]*tan[0]+t2[1]*tan[1]>=0?s.wallSign:-s.wallSign,along=[-n[1]*sign,n[0]*sign];
  // Hold him a hand's width off a solid's face as it curves away (a bole, a rounded wall).
  if(hit.solid){const pull=hit.gap-(r+.05);s.x-=n[0]*pull;s.y-=n[1]*pull;}
  Object.assign(s,{wallN:n,wallSign:sign,vx:along[0]*speed,vy:along[1]*speed,speed,heading:Math.atan2(along[1],along[0]),
    jumpProgress:Math.min(1,s.wallTime/c.run_s)});
  return s;
}

/** One step of the free climb on granite (see the header). */
function stepFace(s,n,edge,input,dt,config,world,c){
  const r=config.radius_m;
  const [right,forward]=input.stick??[0,0],t=[-n[1],n[0]];
  if(edge||s.leapNext){delete s.leapNext;return leap(s,n,t,right,forward,input,config,world,c);}
  if(input.slide||input.tuck)return leave(s,[n[0]*1.5,n[1]*1.5],0,c);
  const up=forward>0?forward*c.face_up_mps:forward*c.face_down_mps,side=right*c.face_side_mps;
  const x=s.x+t[0]*side*dt,y=s.y+t[1]*side*dt;let z=s.z+up*dt;
  const mantle=(to)=>({...s,wallPhase:'mantle',wallTime:0,mantleFrom:[s.x,s.y,s.z],mantleTo:to,vz:0,speed:0,jumpStyle:'push',jumpProgress:0});
  const face=graniteAt(world,x,y,z,n);
  if(!face){
    // The rock no longer stands at his chest: the top, within reach, and he pulls over it.
    const lx=x-n[0]*(r+.45),ly=y-n[1]*(r+.45),ledge=world.height(lx,ly);
    if(Number.isFinite(ledge)&&ledge<=z+.9+.05&&ledge>=z-.5&&!world.hitTest?.([lx,ly,ledge+r+.05],[lx,ly,ledge+1.7-r],r))return mantle([lx,ly,ledge]);
    return leave(s,[n[0]*1.2,n[1]*1.2],0,c);
  }
  // Eased to a slope he could walk: over the shoulder onto it.
  if(face.grade<1){const h=world.height(face.at[0],face.at[1]);return mantle([face.at[0],face.at[1],h]);}
  const hold=r+c.face_hold_m,px=face.at[0]+face.n[0]*hold,py=face.at[1]+face.n[1]*hold,feet=world.height(px,py);
  if(Number.isFinite(feet)&&z<=feet){
    // Climbing down onto ground he can stand on puts him on his feet; otherwise his feet rest on the step.
    if(up<0){const out={...s,mode:undefined,x:px,y:py,z:feet,groundZ:feet,grounded:true,jumpPhase:'grounded',jumpTime:0,vx:0,vy:0,vz:0,speed:0,lastWall:null,wallCooldown:c.cooldown_s,wallUpUsed:false};
      for(const k of WALL_FIELDS)delete out[k];return out;}
    z=feet;
  }
  // Rock overhead (an overhang, a placed thing) stops the climb up.
  if(up>0&&world.hitTest?.([px,py,s.z+1.5],[px,py,z+1.6],r))z=s.z;
  return {...s,x:px,y:py,z,wallN:face.n,heading:Math.atan2(-face.n[1],-face.n[0]),speed:Math.hypot(up,side),wallSpeed:Math.hypot(up,side),
    vx:0,vy:0,vz:0,jumpProgress:0};
}

/** A jump on the face: up or across the rock with the stick, off it without. The catch is looked for along the way, longest
 * leap first, so he never leaps into rock that bulges out or onto a spot with something in the way. */
function leap(s,n,t,right,forward,input,config,world,c){
  const mag=Math.hypot(right,forward);if(mag<.4||forward<-.3*mag)return kick(s,n,0,input,c);
  const r=config.radius_m,hold=r+c.face_hold_m,a=right/mag,b=Math.max(0,forward/mag);
  // A hold he is pointing at: the one nearest the stick's direction, a good leap away, that rock and air let him reach.
  const hx=s.x-n[0]*hold,hy=s.y-n[1]*hold,hz=s.z+c.hands_m,marked=(world.holds?.(hx,hy,hz,c.hold_reach_m)??[]).map(h=>{
    const side=(h.x-hx)*t[0]+(h.y-hy)*t[1],up=h.z-hz,far=Math.hypot(side,up);return {h,far,aim:far>.9?(side*right+up*forward)/(far*mag):-1};}).filter(m=>m.aim>.7).sort((p,q)=>q.aim-Math.abs(q.far-2.6)*.2-p.aim+Math.abs(p.far-2.6)*.2);
  for(const {h} of marked){
    const z=h.z-c.hands_m,face=[0,.7,-.6].map(out=>graniteAt(world,h.x+n[0]*(hold+out),h.y+n[1]*(hold+out),z,n)).find(Boolean);if(!face||face.n[0]*n[0]+face.n[1]*n[1]<.2)continue;
    const to=[face.at[0]+face.n[0]*hold,face.at[1]+face.n[1]*hold,z];
    if(world.height(to[0],to[1])>z+.3||!leapClear(s,to,n,world)||bodyBlocked(world,r,[s.x+n[0]*.3,s.y+n[1]*.3,s.z],[to[0]+n[0]*.3,to[1]+n[1]*.3,z]))continue;
    return {...s,wallPhase:'leap',wallTime:0,leapFrom:[s.x,s.y,s.z],leapTo:to,leapN:face.n,vz:0,speed:0,jumpStyle:'push',jumpProgress:0,jumpCount:(s.jumpCount??0)+1};
  }
  for(const k of [1,.75,.5]){
    const x=s.x+t[0]*a*c.leap_side_m*k,y=s.y+t[1]*a*c.leap_side_m*k,z=s.z+b*c.leap_up_m*k;
    // Along a curving face the rock may stand nearer or farther than straight across: search from a little outside it.
    const face=[0,.7,-.6].map(out=>graniteAt(world,x+n[0]*out,y+n[1]*out,z,n)).find(Boolean);
    if(!face||face.grade<1||face.n[0]*n[0]+face.n[1]*n[1]<.2)continue;
    const to=[face.at[0]+face.n[0]*hold,face.at[1]+face.n[1]*hold,z],ground=world.height(to[0],to[1]);
    // A catch that gained little ground is the corner he is leaving, not the far side.
    if(Math.abs(a)>.4&&((to[0]-s.x)*t[0]+(to[1]-s.y)*t[1])*Math.sign(a)<.6*Math.abs(a)*c.leap_side_m*k)continue;
    if(ground>z+.3||!leapClear(s,to,n,world)||bodyBlocked(world,r,[s.x+n[0]*.3,s.y+n[1]*.3,s.z],[to[0]+n[0]*.3,to[1]+n[1]*.3,z]))continue;
    return {...s,wallPhase:'leap',wallTime:0,leapFrom:[s.x,s.y,s.z],leapTo:to,leapN:face.n,vz:0,speed:0,jumpStyle:'push',jumpProgress:0,jumpCount:(s.jumpCount??0)+1};
  }
  // Up with no rock left to catch: he is near the top, and climbing on finds the mantle.
  if(Math.abs(a)<.4)return s;
  return leave(s,[t[0]*a*c.out_mps+n[0]*1.2,t[1]*a*c.out_mps+n[1]*1.2],c.up_kick_mps*.6,c,{jumpStyle:'wall',jumpTier:1,jumpCount:(s.jumpCount??0)+1,jumpBuffer:0,jumpProgress:0});
}
/** Where his feet are k (0..1) through a leap: eased along the line, swung out from the rock in between. */
function leapAt(a,b,n,k){const e=1-(1-k)**2,off=Math.sin(Math.PI*k)*.35;return [a[0]+(b[0]-a[0])*e+n[0]*off,a[1]+(b[1]-a[1])*e+n[1]*off,a[2]+(b[2]-a[2])*e];}
/** A leap whose path stays out of the ground: a face that bulges between here and the catch would take him through it. */
function leapClear(s,to,n,world){return [.2,.4,.6,.8].every(k=>{const [x,y,z]=leapAt([s.x,s.y,s.z],to,n,k);return !(world.height(x,y)>z+.3);});}
function stepLeap(s,edge,dt,world,config,c){
  if(edge)s.leapNext=true;
  const k=Math.min(1,s.wallTime/c.leap_s),a=s.leapFrom,b=s.leapTo,n=s.wallN,[x,y,z]=leapAt(a,b,n,k),pace=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])/c.leap_s;
  if(k<1)return {...s,x,y,z,speed:pace,wallSpeed:pace,jumpProgress:k};
  const out=onFace({...s,x:b[0],y:b[1],z:b[2]},s.leapN);delete out.leapFrom;delete out.leapTo;delete out.leapN;return out;
}

/** One step of hanging from a lip by his hands (see the header). */
function stepHang(s,n,edge,input,dt,config,world,c){
  const r=config.radius_m,[right,forward]=input.stick??[0,0],t=[-n[1],n[0]];
  if(edge){
    if(Math.abs(right)>.4&&Math.abs(right)>Math.abs(forward)){const a=Math.sign(right);return leave(s,[t[0]*a*c.out_mps*.8+n[0]*.8,t[1]*a*c.out_mps*.8+n[1]*.8],c.up_kick_mps*.6,c,{jumpStyle:'wall',jumpTier:1,jumpCount:(s.jumpCount??0)+1,jumpBuffer:0,jumpProgress:0});}
    if(forward<.3)return kick(s,n,0,input,c);
  }
  if(input.slide||input.tuck||forward<-.6&&s.wallTime>c.hang_settle_s)return leave(s,[n[0]*1.2,n[1]*1.2],0,c);
  if((forward>.5&&Math.abs(forward)>=Math.abs(right)||edge)&&s.wallTime>c.hang_settle_s){
    for(const d of [r+.45,r+.7,r+.95]){
    const lx=s.x-n[0]*d,ly=s.y-n[1]*d,ledge=floorAt(world,lx,ly,s.lipZ+.7);
    if(Number.isFinite(ledge)&&ledge>s.lipZ-.3&&!world.hitTest([lx,ly,ledge+.9],[lx,ly,ledge+1.7-r],r)&&!world.hitTest([s.x,s.y,s.z+1.5],[s.x,s.y,ledge+1.7],r))
      return {...s,wallPhase:'mantle',wallTime:0,mantleFrom:[s.x,s.y,s.z],mantleTo:[lx,ly,ledge],vz:0,speed:0,jumpStyle:'push',jumpProgress:0};
    }
  }
  // His weight settles to arm's length under the lip.
  const settle=(z,lip)=>{const d=lip-c.hang_drop_m-z;return z+Math.sign(d)*Math.min(Math.abs(d),5*dt);};
  const go=Math.abs(right)>.2?right*c.shimmy_mps*dt:0;
  if(go){
    // A step along the lip is a couple of centimetres, so he is moved and then eased clear of whatever he touches: rock that
    // bulges or flares under the lip pushes his body off it instead of stopping him. Something he cannot be eased clear of does.
    let x=s.x+t[0]*go,y=s.y+t[1]*go,touching=false,deep=0;
    const touch=()=>{let worst=null;for(const h of [r+.05,.9,1.5]){const hit=world.hitTest.contact([x,y,s.z+h],r),l=hit?Math.hypot(hit.normal[0],hit.normal[1]):0;
      if(hit&&l>.3&&(!worst||hit.depth>worst.depth))worst={depth:hit.depth,n:[hit.normal[0]/l,hit.normal[1]/l]};}return worst;};
    for(let i=0;i<3;i++){const hit=touch();deep=hit?.depth??0;if(!(deep>.005))break;touching=true;const out=Math.min(.05,deep);x+=hit.n[0]*out;y+=hit.n[1]*out;}
    let lip=deep<.12||deep<(s.hangDeep??Infinity)?lipAt(world,config,x,y,n,s.lipZ,.35,1.05):null;
    // Eased out of arm's reach of the lip: he stays in against the bulge instead, pressed to it, as deep as a chest gives.
    if(!lip&&touching){x=s.x+t[0]*go;y=s.y+t[1]*go;deep=touch()?.depth??0;if(deep<.2||deep<(s.hangDeep??Infinity))lip=lipAt(world,config,x,y,n,s.lipZ,.35,1.05);}
    if(lip){
      if(!touching){const pull=Math.max(-.02,Math.min(.02,lip.d-(r+.2)));x-=lip.n[0]*pull;y-=lip.n[1]*pull;}
      const z=settle(s.z,lip.z),pace=Math.abs(right)*c.shimmy_mps;
      if(!(floorAt(world,x,y,z+1.2)>z+.9)&&((x-s.x)*t[0]+(y-s.y)*t[1])*go>0)
        return {...s,x,y,z,wallN:lip.n,lipZ:lip.z,hangDeep:deep,heading:Math.atan2(-lip.n[1],-lip.n[0]),speed:pace,wallSpeed:pace,vx:0,vy:0,vz:0};
    }
  }
  return {...s,z:settle(s.z,s.lipZ),speed:0,wallSpeed:0,vx:0,vy:0,vz:0};
}

/** The bound from the rock he stands on to the one he is running at (see the header), or null for an ordinary jump. */
function bound(s,input,config,world,c){
  const mag=Math.hypot(input.x??0,input.y??0);if(mag<.4||s.sliding||s.dodging)return null;
  if(!(s.z>world.height(s.x,s.y)+.5))return null;  // on the ground: an ordinary jump
  const dx=input.x/mag,dy=input.y/mag,r=config.radius_m;
  const picks=world.tops(s.x,s.y,c.bound_reach_m).map(t=>{const far=Math.hypot(t.x-s.x,t.y-s.y);return {t,far,aim:((t.x-s.x)*dx+(t.y-s.y)*dy)/(far||1)};})
    .filter(({t,far,aim})=>far>c.bound_min_m&&aim>.82&&t.z-s.z<c.bound_up_m&&s.z-t.z<c.bound_down_m).sort((a,b)=>b.aim-b.far*.03-a.aim+a.far*.03);
  for(const {t,far} of picks){
    const rise=Math.max(.7,.5+far*.11)+Math.max(0,t.z-s.z),at=k=>[s.x+(t.x-s.x)*k,s.y+(t.y-s.y)*k,arc(s.z,t.z,rise,k)];
    let clear=true;for(let k=0;k<1&&clear;k+=.125)clear=!bodyBlocked(world,r,at(k),at(Math.min(.97,k+.125)),[.9,1.5]);
    if(!clear)continue;
    const h=Math.atan2(t.y-s.y,t.x-s.x);
    return {...s,mode:'wall',wallPhase:'bound',wallN:[-Math.cos(h),-Math.sin(h)],wallSign:1,wallSpeed:0,wallTime:0,wallSolid:false,leapFrom:[s.x,s.y,s.z],leapTo:[t.x,t.y,t.z],boundRise:rise,
      grounded:false,jumpHeld:true,jumpPhase:'airborne',jumpStyle:'leap',jumpTier:1,jumpProgress:0,jumpCount:(s.jumpCount??0)+1,jumpBuffer:0,heading:h,balance:s.balance&&{...s.balance,phase:'steady'},speed:far/Math.max(.42,far/c.bound_mps)};
  }
  return null;
}
/** Over the boulder or log he is running at, or onto it (see the header); null for anything else. Tried each step from
 * vault_look_m out, lowest arc first, so he leaves the ground where a low arc just clears the crest. */
function vault(prev,s,input,dt,config,world,c){
  const mag=Math.hypot(input.x??0,input.y??0),pace=Math.hypot(prev.vx??0,prev.vy??0);
  if(!running(input)||mag<.5||pace<c.vault_min_mps||!prev.grounded||busy(prev)||busy(s)||s.sliding||s.dodging||s.jumpPhase!=='grounded'||!world.hitTest?.contact)return null;
  if(s.balance&&s.balance.phase!=='steady')return null;
  const dx=input.x/mag,dy=input.y/mag,r=config.radius_m,o=[prev.x,prev.y,prev.z];
  if((prev.vx*dx+prev.vy*dy)/pace<.8)return null;
  const p=d=>[o[0]+dx*d,o[1]+dy*d];
  // Brought up short by something he could have stepped over (a limb, a low split stone) is a thing to hop, too.
  const caught=(s.speed??0)<pace*.35,low=caught?.12:config.max_step_m;
  if(!caught&&!bodyBlocked(world,r,o,[...p(c.vault_look_m),o[2]],[config.max_step_m+r]))return null;
  // What stands in his way: its near edge, its crest, and where it ends, read off the floor along his line.
  const floor=[],step=.15;let near=null,crest=null;
  for(let d=0;d<=c.vault_far_m;d+=step){const z=floorAt(world,...p(d),o[2]+c.mount_up_m+.3);if(!Number.isFinite(z))return null;floor.push(z);
    if(near===null&&z>o[2]+low)near=d;
    if(near!==null&&d<=near+2.4&&(crest===null||z>floor[crest]))crest=floor.length-1;}
  if(near===null||near>c.vault_look_m+r)return null;
  const top=floor[crest],rise=top-o[2];if(rise>c.mount_up_m)return null;
  const shape=[top-.15,o[2]+low].map(z=>world.hitTest.contact([...p(near+.1),z],r+.15)?.shape).find(Boolean);if(!NATURAL(shape))return null;
  // (Slowed by it already, as by a splinter sticking out low down: next step he would be too slow to spring at all.)
  const close=caught||(s.speed??0)<pace*.8||near<r+pace*Math.max(.05,dt*1.6),at=(d)=>floor[Math.min(floor.length-1,Math.max(0,Math.round(d/step)))];
  const set={on:false,pace,at:[...p(crest*step),top]};
  const arcTo=(far,z,on)=>flow(s,o,[dx,dy],far,z,Math.max(rise,z-o[2]),close?[.1,.3,.55,.85]:[.1,.3],at,world,r,{...set,on,pace:on?Math.min(pace,c.mount_mps+1.5):pace});
  if(rise<=c.vault_up_m)for(let i=crest+1,tries=0;i+3<floor.length&&tries<4;i++){
    // Down on the far side, a stride clear of the stone, on ground no deeper than he would hop down to.
    const far=(i+3)*step,z=floor[i+3];
    if(floor[i]>Math.min(top-Math.min(.35,rise*.6),o[2]+config.max_step_m)||Math.abs(z-floor[i])>.5||Math.abs(floor[Math.min(i+5,floor.length-1)]-z)>.4)continue;
    if(o[2]-z>c.vault_down_m)break;
    if((world.waterAt?.(...p(far))?.depth??0)>.4||bodyBlocked(world,r,[...p(far),z+.1],[...p(far+.3),z+.1],[config.max_step_m+r,1.5]))continue;
    tries++;const over=arcTo(far,z,false);if(over)return over;
  }
  // Low enough to clear but not from here: he runs on in, and only springs onto it if it cannot be cleared close up either.
  if(rise<=c.vault_up_m&&!close)return null;
  // Onto it: the first place near its crest level enough to stand on.
  for(let i=Math.ceil((near+.3)/step);i<=crest+2&&i<floor.length;i++){
    if(top-floor[i]>.35||Math.abs(at((i+1)*step)-floor[i])>step*config.jump.max_ground_grade)continue;
    const z=floor[i],l=p(i*step);if(world.hitTest([...l,z+.9],[...l,z+1.7-r],r))continue;
    const on=arcTo(i*step,z,true);if(on)return on;
  }
  return null;
}
/** The set arc a vault, a spring onto a rock and a run off one all are: from `o` to `far` metres along `dir`, at height `z`, cresting the
 * first of `lifts` over `rise` that takes his tucked feet over the floor (`at(d)`) and his body through clear air. Null if none does. */
function flow(s,o,dir,far,z,rise,lifts,at,world,r,{on,pace,at:plant=null}){
  for(const lift of lifts){
    const h=rise+lift,end=on?.9:.97,q=k=>[o[0]+dir[0]*far*k,o[1]+dir[1]*far*k,arc(o[2],z,h,k)];let clear=true;
    for(let k=0;k<1&&clear;k+=.1){const a=q(Math.min(end,k)),b=q(Math.min(end,k+.1));clear=at(far*(k+.05))<(a[2]+b[2])/2+(on&&k>.6?.6:.35)&&!bodyBlocked(world,r,a,b,[1,1.5]);}
    if(clear)return {...s,x:o[0],y:o[1],z:o[2],mode:'wall',wallPhase:'vault',vaultOn:on,vaultAt:plant,wallN:[-dir[0],-dir[1]],wallSign:1,wallSpeed:pace,wallTime:0,wallSolid:true,
      leapFrom:o,leapTo:[o[0]+dir[0]*far,o[1]+dir[1]*far,z],boundRise:h,grounded:false,jumpPhase:'airborne',jumpStyle:on?'push':plant?'tuck':'leap',jumpTier:1,jumpProgress:0,jumpBuffer:0,heading:Math.atan2(dir[1],dir[0]),speed:pace};
  }
  return null;
}
/** Running off the edge of a rock or log he is on top of, where the ground is a hop down: out over it, and on at his pace. */
function runOff(prev,s,input,config,world,c){
  const mag=Math.hypot(input.x??0,input.y??0),pace=Math.hypot(prev.vx??0,prev.vy??0),r=config.radius_m;
  if(!running(input)||mag<.5||pace<c.mount_mps*.7||!prev.grounded||busy(prev)||busy(s)||s.sliding||s.dodging||s.jumpPhase==='airborne'||!(s.z>world.height(s.x,s.y)+.25))return null;
  const dx=input.x/mag,dy=input.y/mag,o=[prev.x,prev.y,prev.z],p=d=>[o[0]+dx*d,o[1]+dy*d],floor=d=>floorAt(world,...p(d),o[2]+config.max_step_m);if((prev.vx*dx+prev.vy*dy)/pace<.8)return null;
  let edge=0;while(edge<1.2&&!(floor(edge)<o[2]-config.max_step_m))edge+=.15;
  if(edge>=1.2||!NATURAL(world.hitTest?.contact?.(o,r)?.shape))return null;
  for(const more of [0,.6,1.2]){
    const drop=o[2]-floor(edge+1.5),far=Math.max(edge+.8,pace*(.12+Math.sqrt(Math.max(0,2*drop)/gravity(config))))+more,z=floor(far);
    if(!(o[2]-z<=c.edge_drop_m)||(world.waterAt?.(...p(far))?.depth??0)>.4||Math.abs(floor(far+.3)-z)>.5||bodyBlocked(world,r,[...p(far),z+.1],[...p(far+.3),z+.1],[config.max_step_m+r,1.5]))continue;
    const off=flow(s,o,[dx,dy],far,z,0,[.12,.3],floor,world,r,{on:false,pace});if(off)return off;
  }
  return null;
}
/** Height along a bound: from a to b over a crest `rise` above the start. */
const arc=(a,b,rise,k)=>{const d=b-a,q=2*rise-d+2*Math.sqrt(rise*(rise-d));return a+(d+q)*k-q*k*k;};
function stepBound(s,input,dt,c){
  const a=s.leapFrom,b=s.leapTo,far=Math.hypot(b[0]-a[0],b[1]-a[1]),over=s.wallPhase==='vault',time=Math.max(over?.3:.42,far/(over?s.wallSpeed:c.bound_mps)),k=Math.min(1,s.wallTime/time);
  if(k<1)return {...s,x:a[0]+(b[0]-a[0])*k,y:a[1]+(b[1]-a[1])*k,z:arc(a[2],b[2],s.boundRise,k),jumpProgress:k,speed:far/time};
  // Down on it and still running if he is pushing on; stopping, he has the rock's own width to do it in.
  const go=Math.hypot(input.x??0,input.y??0)>.3?Math.min(far/time,over?s.vaultOn?c.mount_mps:s.wallSpeed:4.5):1,vx=Math.cos(s.heading)*go,vy=Math.sin(s.heading)*go;
  const out={...s,mode:undefined,x:b[0],y:b[1],z:b[2],groundZ:b[2],grounded:true,jumpPhase:'landing',jumpTime:0,landingSpeed:5,vx,vy,vz:0,speed:go,lastWall:null,wallCooldown:0,wallUpUsed:false};
  for(const f of WALL_FIELDS)delete out[f];
  return out;
}
