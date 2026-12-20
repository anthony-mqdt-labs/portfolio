/** Swinging on a rope, in world metres (x east, y north, z up). `world.ropes(x, y, reach)` gives the ropes near a point,
 * [{id, x, y, z, len}]: where each is tied, and how far it hangs.
 *   - In the air with his hands within grab_m of a rope he catches it where he meets it, so nothing jumps: from there his
 *     hands move on a sphere about the knot, at the pace he came with, under the jump's own gravity.
 *   - The stick pushes the way he is already swinging (pump_mps2), so holding it builds the swing up to max_deg, and leans
 *     him a little to either side (steer_mps2).
 *   - A jump with the stick pointed at another rope within fly_m flies him to it and his hands land on it. Any other
 *     jump lets go: on along the swing (carry), and up (kick_mps). The tuck just drops. Feet on the ground let go, too.
 * A rope he just left cannot take him again for cooldown_s; another can at once, so ropes in a line are swung one to the next.
 * A press while the rope he points at is still too high to reach is kept for early_s as he rises, and he goes once it is in reach.
 * Tuning: player.json walk.swing over these. */
import {busy} from './wall.js';
const defaults={grab_m:1.2,hands_m:1.3,min_up_m:1.6,knot_m:.3,slide_mps:3,toward_m:9,pump_mps2:11,steer_mps2:7,drag:.12,max_deg:62,carry:1.12,kick_mps:10.5,cooldown_s:.7,early_s:.35,fly_m:14,fly_mps:13,catch_mps:11};
// How near the stick must point at a rope: 50 degrees, since keys give only eight ways and the camera trails behind.
const AIM=Math.cos(50*Math.PI/180);
const rules=config=>({...defaults,...config.swing});

/** His press, kept down while he is in the air toward a rope: a tap makes a short hop, which would drop him just shy of it. */
export function towardRope(state,input,config,world){
  if(!world.ropes||input.jump||!state.jumpHeld||busy(state)||!['takeoff','airborne'].includes(state.jumpPhase))return input;
  const m=Math.hypot(input.x??0,input.y??0);if(m<.4)return input;
  const c=rules(config),ahead=world.ropes(state.x,state.y,c.toward_m).some(r=>{const dx=r.x-state.x,dy=r.y-state.y;return !(r.id===state.lastRope&&state.ropeCooldown>0)&&(dx*input.x+dy*input.y)/m>.9*Math.hypot(dx,dy);});
  return ahead?{...input,jump:true}:input;
}

/** The nearest rope he is heading for, {rope, far}, or null: what he looks up at, and reaches for once he jumps. */
export function ropeAhead(state,ropes,reach=9){
  if(!ropes||busy(state)||!((state.speed??0)>2))return null;
  const ex=Math.cos(state.heading),ey=Math.sin(state.heading);let best=null;
  for(const rope of ropes(state.x,state.y,reach)){
    const dx=rope.x-state.x,dy=rope.y-state.y,far=Math.hypot(dx,dy);
    if(rope.id===state.lastRope&&state.ropeCooldown>0||far>1&&(dx*ex+dy*ey)/far<.9)continue;
    if(!best||far<best.far)best={rope,far};
  }
  return best;
}

/** After walk.js's step in the air: the rope he catches, as a swinging state, or null. */
export function catchRope(prev,s,dt,config,world){
  if(!world.ropes)return null;
  s.ropeCooldown=Math.max(0,(prev.ropeCooldown??0)-dt);
  if(s.grounded||busy(s)||s.sliding||s.jumpPhase!=='airborne')return null;
  const c=rules(config),hz=s.z+c.hands_m;let best=null;
  for(const rope of world.ropes(s.x,s.y,c.grab_m+.6)){
    if(rope.id===s.lastRope&&s.ropeCooldown>0||hz>rope.z-c.knot_m||hz<rope.z-rope.len)continue;
    // Nearest he came to it this step, so a long step at a low frame rate does not carry him past.
    const dx=s.x-prev.x,dy=s.y-prev.y,l=dx*dx+dy*dy,k=l?Math.max(0,Math.min(1,((rope.x-prev.x)*dx+(rope.y-prev.y)*dy)/l)):1;
    const gap=Math.hypot(prev.x+dx*k-rope.x,prev.y+dy*k-rope.y);if(gap<c.grab_m&&(!best||gap<best.gap))best={gap,rope};
  }
  if(!best)return null;
  const {rope}=best,hand=[s.x,s.y,hz],length=Math.hypot(hand[0]-rope.x,hand[1]-rope.y,hand[2]-rope.z);
  const speed=Math.hypot(s.vx??0,s.vy??0);
  return pose({...s,balance:undefined,mode:'swing',rope,ropeLength:length,hand,handV:[s.vx??0,s.vy??0,s.vz??0],swingTime:0,grounded:false,jumpHeld:true,jumpStyle:'leap',jumpProgress:.5,
    heading:speed>1?Math.atan2(s.vy,s.vx):s.heading},c);
}

/** His body hangs in line with the rope under his hands. */
function pose(s,c){
  const r=s.rope,l=s.ropeLength,d=[(s.hand[0]-r.x)/l,(s.hand[1]-r.y)/l,(s.hand[2]-r.z)/l],v=s.handV;
  return {...s,x:s.hand[0]+d[0]*c.hands_m,y:s.hand[1]+d[1]*c.hands_m,z:s.hand[2]+d[2]*c.hands_m,ropeDir:d,vx:v[0],vy:v[1],vz:v[2],speed:Math.hypot(...v)};
}
function letGo(s,v,c,fields={}){
  const {mode,rope,ropeLength,hand,handV,ropeDir,swingTime,swingPress,fly,flyTime,...rest}=s,speed=Math.hypot(v[0],v[1]);
  // He straightens up as he lets go: his hands stay where they are, and his feet come under them.
  return {...rest,x:hand[0],y:hand[1],z:hand[2]-c.hands_m,grounded:false,jumpPhase:'airborne',jumpStyle:'leap',jumpTier:1,jumpTime:0,jumpProgress:0,jumpBuffer:0,jumpVz:Math.max(v[2],1),vx:v[0],vy:v[1],vz:v[2],speed,
    heading:speed>1?Math.atan2(v[1],v[0]):s.heading,lastRope:rope.id,ropeCooldown:c.cooldown_s,...fields};
}

/** The flight to the rope he points at: an arc for his hands, clear of everything; 'early' if one is only too high as yet; or null. */
function flyTo(s,input,config,world,c,g){
  const m=Math.hypot(input.x??0,input.y??0);if(m<.4)return null;
  const dx=input.x/m,dy=input.y/m,h=s.hand,v=s.handV;if(v[0]*dx+v[1]*dy<-5)return null;  // well into the swing away from it; a press just past the top still counts
  const picks=world.ropes(h[0],h[1],c.fly_m).filter(q=>q.id!==s.rope.id).map(q=>{const far=Math.hypot(q.x-h[0],q.y-h[1]);return {q,far,aim:((q.x-h[0])*dx+(q.y-h[1])*dy)/(far||1)};}).filter(q=>q.far>2&&q.aim>AIM).sort((a,b)=>b.aim-b.far*.03-a.aim+a.far*.03);
  let early=null;
  for(const {q,far} of picks){
    const to=[q.x,q.y,q.z-Math.max(c.min_up_m,Math.min(q.len-.3,q.len*.75))],time=Math.max(.45,Math.min(1.1,far/c.fly_mps)),up=(to[2]-h[2])/time+g*time/2;
    const at=t=>[h[0]+(to[0]-h[0])*t/time,h[1]+(to[1]-h[1])*t/time,h[2]+up*t-g*t*t/2-c.hands_m];let clear=up<19;
    for(let k=0;k<8&&clear;k++){const a=at(time*k/8),b=at(time*(k+1)/8);clear=b[2]>(world.height(b[0],b[1])??-Infinity)+.1&&![.35,.9,1.5].some(e=>world.hitTest?.([a[0],a[1],a[2]+e],[b[0],b[1],b[2]+e],config.radius_m));}
    if(up>=19)early='early';
    if(clear)return {...s,swingPress:0,fly:{rope:q,from:[...h],to,time,up},flyTime:0,heading:Math.atan2(to[1]-h[1],to[0]-h[0]),jumpCount:(s.jumpCount??0)+1,ropeDir:[0,0,-1]};
  }
  return early;
}
function stepFly(s,dt,c,g){
  const f=s.fly,t=Math.min(f.time,s.flyTime+dt),vx=(f.to[0]-f.from[0])/f.time,vy=(f.to[1]-f.from[1])/f.time,vz=f.up-g*t;
  const hand=[f.from[0]+vx*t,f.from[1]+vy*t,f.from[2]+f.up*t-g*t*t/2],at={...s,hand,handV:[vx,vy,vz],flyTime:t,x:hand[0],y:hand[1],z:hand[2]-c.hands_m,vx,vy,vz,speed:Math.hypot(vx,vy,vz),jumpPhase:'airborne',jumpStyle:'leap',jumpProgress:t/f.time};
  if(t<f.time)return at;
  const {fly,flyTime,...rest}=at,k=Math.min(1,c.catch_mps/(Math.hypot(vx,vy)||1));
  return pose({...rest,lastRope:s.rope.id,rope:f.rope,ropeLength:f.rope.z-f.to[2],hand:f.to,handV:[vx*k,vy*k,0],swingTime:0,jumpProgress:.5},c);
}

export function stepSwing(state,input,dt,config,world){
  const c=rules(config),g=config.jump?.gravity_mps2??9.81,r=config.radius_m,edge=!!input.jump&&!state.jumpHeld;
  let s={...state,jumpHeld:!!input.jump,swingTime:state.swingTime+dt};
  if(!(dt>0))return s;
  if(s.fly)return stepFly(s,dt,c,g);
  const v=s.handV;
  if(edge)s.swingPress=c.early_s;
  if(s.swingPress>0){
    const to=flyTo(s,input,config,world,c,g);if(to&&to!=='early')return to;
    s.swingPress-=dt;if(to!=='early'||!(v[2]>0)||!(s.swingPress>0))return letGo(s,[v[0]*c.carry,v[1]*c.carry,Math.max(0,v[2])*.5+c.kick_mps],c,{jumpCount:(s.jumpCount??0)+1});
  }
  if(input.tuck||input.slide)return letGo(s,v,c);
  // Caught close under the knot, he slides down to where there is rope to swing on.
  if(s.ropeLength<c.min_up_m)s.ropeLength=Math.min(c.min_up_m,s.rope.len-.2,s.ropeLength+c.slide_mps*dt);
  const A=[s.rope.x,s.rope.y,s.rope.z],L=s.ropeLength,m=Math.hypot(input.x??0,input.y??0),sx=m>.1?input.x/Math.max(1,m):0,sy=m>.1?input.y/Math.max(1,m):0;
  let h=[...s.hand],u=[...v];
  const steps=Math.ceil(Math.min(dt,.1)*240),q=Math.min(dt,.1)/steps,low=A[2]-L*Math.cos(c.max_deg*Math.PI/180);
  for(let i=0;i<steps;i++){
    const flat=Math.hypot(u[0],u[1]),e=flat>.4?[u[0]/flat,u[1]/flat]:m>.1?[sx/Math.min(1,m),sy/Math.min(1,m)]:[0,0],with_=sx*e[0]+sy*e[1],side=-sx*e[1]+sy*e[0],pump=h[2]<low?Math.max(0,with_)*c.pump_mps2:0;
    u[0]+=(e[0]*pump-e[1]*side*c.steer_mps2)*q;u[1]+=(e[1]*pump+e[0]*side*c.steer_mps2)*q;u[2]-=g*q;
    h=h.map((p,k)=>p+u[k]*q);
    // Back onto the rope's reach, and only motion across it kept.
    const d=h.map((p,k)=>p-A[k]),l=Math.hypot(...d),n=d.map(p=>p/l),out=u[0]*n[0]+u[1]*n[1]+u[2]*n[2],keep=1-c.drag*q;
    h=n.map((p,k)=>A[k]+p*L);u=u.map((p,k)=>(p-n[k]*out)*keep);
    // Never past max_deg: no more pace than carries him up to it from here.
    const most=Math.sqrt(2*g*Math.max(0,low-h[2])),pace=Math.hypot(...u);if(pace>most)u=u.map(p=>p*most/pace);
  }
  const next=pose({...s,hand:h,handV:u},c);
  // A trunk or a rock in the way: he comes off it, not through it.
  if([.35,.9].some(k=>world.hitTest?.([s.x,s.y,s.z+k],[next.x,next.y,next.z+k],r)))return pose({...s,handV:u.map(p=>-p*.25)},c);
  const floor=world.height(next.x,next.y);
  if(Number.isFinite(floor)&&next.z<=floor+.02)return letGo({...next,hand:[next.x,next.y,floor+.05+c.hands_m]},[u[0],u[1],0],c);
  // He turns to face where the stick points, a little at a time.
  if(m>.3){const want=Math.atan2(input.y,input.x),turn=Math.atan2(Math.sin(want-s.heading),Math.cos(want-s.heading));next.heading=s.heading+Math.sign(turn)*Math.min(Math.abs(turn),5*dt);}
  return {...next,jumpPhase:'airborne',jumpStyle:'leap',jumpProgress:.5};
}
