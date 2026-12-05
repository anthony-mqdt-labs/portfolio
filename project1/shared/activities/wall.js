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
 * Every exit hands him to walk.js in the air; the tuck (slide) lets go of a wall.
 */
const defaults={reach_m:.3,min_clear_m:.5,face_m:1.6,run_min_mps:5,run_rise_mps:3.5,run_gravity:.12,run_s:.9,run_drag_mps2:2,
  up_min_mps:4,up_mps:9,up_gravity:.9,up_s:.6,ledge_reach_m:1,mantle_s:.35,out_mps:7,up_kick_mps:11,carry:.6,cooldown_s:.35};
const rules=config=>({...defaults,...config.wall});
const gravity=config=>config.jump?.gravity_mps2??9.81;
const smooth=t=>t*t*(3-2*t);
/** Whether his body (spheres at the knee, chest and head) is stopped moving from `a` to `b`: the
 * face he runs on sits a hand's width off, outside a sphere a hair smaller than his own. */
const bodyBlocked=(world,r,a,b)=>[r+.05,.9,1.5].some(h=>world.hitTest?.([a[0],a[1],a[2]+h],[b[0],b[1],b[2]+h],r-.03));
const WALL_FIELDS=['wallPhase','wallN','wallSign','wallSpeed','wallTime','wallSolid','mantleFrom','mantleTo'];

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

/** After walk.js's step (`s`, from `prev`): a wall run, a run up a wall, a wall jump, or null. */
export function wallMove(prev,s,input,dt,config,world){
  const c=rules(config);
  if(s.grounded){s.lastWall=null;s.wallCooldown=0;s.wallUpUsed=false;return null;}
  s.wallCooldown=Math.max(0,(prev.wallCooldown??0)-dt);
  if(s.jumpPhase!=='airborne'||s.mode||s.sliding)return null;
  if(s.z-floorAt(world,s.x,s.y,s.z+.05)<c.min_clear_m)return null;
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
