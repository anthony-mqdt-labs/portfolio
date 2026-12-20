/** Progress along a guided parakite course (S3), in core XYZ metres. Pure: no forces, no position writes.
 * A course is a line (x, y, planned z every ~20 m) with moments on it (shared/activities/guided-courses.json,
 * built by build-guided-courses.mjs). This says how far along the pilot is, where the guide should be, where the
 * next moment's ring stands, and what just happened: a ring flown through or missed, the pilot off the line, the end.
 *
 * The course bends to the pilot, not the other way round:
 * - A ring forms about RING_AHEAD_S of flight ahead, where this pilot can still get to from their own height and
 *   offset, then locks LOCK_S out so it never dodges. One no glide can reach is skipped, not missed.
 * - The guide leads from where the pilot is: part of their offset stays in its path and closes with distance, its
 *   height is one their glide can hold, and it never asks for a turn of more than TURN_MAX.
 * - Where a tree stands between the pilot and the guide, the guide swings to the side that is open.
 * - `ease` (0 pushing, 1 helping) goes up with misses, straying and crashes and down with rings flown. It widens
 *   the rings, shortens the lead and, high up, asks for a plain pass instead of a trick.
 * - After a failure, respawnPoint is the last ring flown, or SETBACK_M short of the failure if that ring (or the
 *   launch) is further back than that; a third failure in a row on the same stretch carries the pilot past the ring that keeps stopping them.
 */
export const STRAY_M = 160, END_M = 60, RING_AHEAD_S = 9, LOCK_S = 3.5, SHOW_S = 2.2, CARRY_AFTER = 3, SETBACK_M = 200, TURN_MAX = 50 * Math.PI / 180;
// Slopes a pilot can hold: a little under best glide, and a dive that is steep but not flat out.
const GLIDE = .1, DIVE = .3, RING_FLOOR_M = 9, GUIDE_FLOOR_M = 7;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export const ringRadius = ease => 13 + 11 * ease;
export const leadSeconds = ease => 3.3 - 1.4 * ease;
/** What the guide asks for at a moment: the trick itself, or just to fly through, when things are going badly. */
export const askFor = (kind, ease) => ease > .7 && ['loop', 'swoop', 'slalom', 'skim'].includes(kind) ? 'glide' : kind;

export function lineLengths(course){
 const along=[0];
 for(let i=1;i<course.line.length;i++)along.push(along[i-1]+Math.hypot(course.line[i][0]-course.line[i-1][0],course.line[i][1]-course.line[i-1][1]));
 return along;
}

/** The point at arc length s, with its planned height and heading. */
export function pointAt(course,along,s){
 const L=course.line,n=L.length;s=Math.max(0,Math.min(along[n-1],s));
 let i=0,j=n-1;while(j-i>1){const m=(i+j)>>1;if(along[m]<=s)i=m;else j=m;}
 const t=(s-along[i])/Math.max(1e-6,along[j]-along[i]),a=L[i],b=L[j];
 return {x:a[0]+(b[0]-a[0])*t,y:a[1]+(b[1]-a[1])*t,z:a[2]+(b[2]-a[2])*t,heading:Math.atan2(b[1]-a[1],b[0]-a[0]),station:i};
}

/** Nearest point of the line to (x, y), searched near the last answer so a winding line is not skipped. */
function project(course,along,x,y,hint,wide=false){
 const L=course.line;let best={d:Infinity,s:0};
 for(let i=Math.max(0,hint-15);i<(wide?L.length-1:Math.min(L.length-1,hint+40));i++){
  const [ax,ay]=L[i],[bx,by]=L[i+1],dx=bx-ax,dy=by-ay,len2=dx*dx+dy*dy||1,t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/len2));
  const d=Math.hypot(ax+dx*t-x,ay+dy*t-y);if(d<best.d)best={d,s:along[i]+t*Math.sqrt(len2),i};
 }
 return best;
}

/** Has this flight failed? A fold, a strike or a hard landing; a gentle touchdown is the pilot's own choice. */
export function courseFailed(state){
 return !!state&&!state.launching&&!!(state.collapsed||state.impact||state.grounded&&state.landingQuality==='hard');
}

const start=course=>({along:lineLengths(course),pilotS:0,hint:0,guideS:0,next:0,checkpoint:-1,fails:0,ease:.35,reached:[],missed:[],
 ring:null,guide:null,last:null,ended:false,strayed:false,events:[]});

/** Where to put the pilot after a failure, on the line, and the progress to fly on with. */
export function respawnPoint(course,progress){
 const p=progress??start(course);p.fails++;p.ease=clamp(p.ease+.2,0,1);
 const carried=p.fails>=CARRY_AFTER&&p.next<course.moments.length;
 if(carried){p.checkpoint=p.next;p.fails=0;}
 const ring=i=>i<0?0:p.along[course.moments[i].station],s=carried?ring(p.checkpoint):Math.max(ring(p.checkpoint),p.pilotS-SETBACK_M),at=pointAt(course,p.along,s);
 // Rings from here on are to be flown again, missed or not.
 const again=course.moments.findIndex((m,i)=>i>p.checkpoint&&p.along[m.station]>s+1),next=again<0?course.moments.length:again;
 Object.assign(p,{pilotS:s,guideS:s,hint:at.station,next,ring:null,guide:null,last:null,strayed:false,events:[]});
 p.missed=p.missed.filter(i=>i<next);
 // The line is flown downhill: head along the next 60 m of it, not just this 20 m piece.
 const on=pointAt(course,p.along,s+60);
 return {progress:p,carried,x:at.x,y:at.y,z:at.z,heading:Math.atan2(on.y-at.y,on.x-at.x)||at.heading};
}

/** The ring for moment `index`, where this pilot can fly through it; null when no glide gets there. */
function placeRing(course,p,index,state,env){
 const m=course.moments[index],ms=p.along[m.station],at=pointAt(course,p.along,ms),D=Math.max(0,ms-p.pilotS);
 const ahead=pointAt(course,p.along,ms+30),behind=pointAt(course,p.along,ms-30),heading=Math.atan2(ahead.y-behind.y,ahead.x-behind.x);
 // Sideways: whatever part of their offset they cannot close in the distance left, up to 35 m.
 const off=p.side??0,shift=Math.sign(off)*clamp(Math.abs(off)-.25*D,0,35);
 let x=m.xy_m[0]-Math.sin(heading)*shift,y=m.xy_m[1]+Math.cos(heading)*shift;
 const floor=(env.ground?.(x,y)??-Infinity)+RING_FLOOR_M,top=state.z-GLIDE*D,low=state.z-DIVE*D;
 if(top<floor-4)return null;
 let z=Math.max(floor,clamp(m.z_m,Math.min(low,top),top));
 // Not inside a tree: lift it clear if that is still reachable, else leave it on the course's own line.
 if(env.clear&&!env.clear(x,y,z,5)){
  let up=z;while(up<top&&!env.clear(x,y,up,5))up+=4;
  if(up<top)z=up;else if(shift){x=m.xy_m[0];y=m.xy_m[1];z=Math.max((env.ground?.(x,y)??-Infinity)+RING_FLOOR_M,Math.min(m.z_m,top));}
 }
 return {index,kind:m.kind,ask:askFor(m.kind,p.ease),side:m.side??1,x,y,z,heading,radius:ringRadius(p.ease),locked:false};
}

/** Step the guide sideways until the way from the pilot to it is open, `env.clear(x, y, z, radius)`. */
function openWay(t,state,env){
 if(!env.clear)return t;
 const dx=t.x-state.x,dy=t.y-state.y,d=Math.hypot(dx,dy);if(d<15)return t;
 const nx=-dy/d,ny=dx/d;
 for(const side of [0,9,-9,18,-18,27,-27]){
  let open=true;
  for(let k=.35;k<=1.01&&open;k+=.16)open=env.clear(state.x+dx*k+nx*side*Math.min(1,k*1.6),state.y+dy*k+ny*side*Math.min(1,k*1.6),state.z+(t.z-state.z)*k+2,4.5);
  if(open)return side?{x:t.x+nx*side,y:t.y+ny*side,z:t.z}:t;
 }
 return t;
}

export function stepGuidedCourse(course,progress,state,dt,env={}){
 const p=progress??start(course),along=p.along,end=along.at(-1);
 p.events=[];
 if(!state)return p;
 // Off the line, look all the way down it: a pilot who cuts a corner rejoins further on.
 const near=project(course,along,state.x,state.y,p.hint,p.strayed);
 p.hint=near.i??p.hint;p.offLine=near.d;
 const on=pointAt(course,along,near.s);
 p.side=-Math.sin(on.heading)*(state.x-on.x)+Math.cos(on.heading)*(state.y-on.y);
 if(near.d<STRAY_M)p.pilotS=Math.max(p.pilotS,near.s);
 const strayed=near.d>STRAY_M;
 if(strayed!==p.strayed){p.strayed=strayed;p.events.push(strayed?'strayed':'rejoined');if(strayed)p.ease=clamp(p.ease+.15,0,1);}
 const speed=Math.max(12,Math.hypot(state.vx??0,state.vy??0)||state.speed||20),moments=course.moments;

 // Rings behind the pilot are passed: flown through, missed, or never reachable.
 while(p.next<moments.length){
  const ms=along[moments[p.next].station],D=ms-p.pilotS;
  if(!strayed&&!p.ring?.locked&&D<Math.max(200,speed*RING_AHEAD_S)){
   // Too close to aim for by the time it would show (a moment at the launch itself): let it go by.
   const want=!p.ring&&D<speed*SHOW_S?null:placeRing(course,p,p.next,state,env);
   if(!want){p.ring=null;p.events.push({skipped:p.next,kind:moments[p.next].kind});p.next++;continue;}
   const was=p.ring;
   if(was){const k=1-Math.exp(-dt*2);for(const key of ['x','y','z','radius'])want[key]=was[key]+(want[key]-was[key])*k;}
   want.locked=D<speed*LOCK_S;p.ring=want;
   if(!was)p.events.push({ring:p.next,kind:want.kind});
  }
  const r=p.ring;
  if(r&&p.last){
   // Through the ring: the step from the last position crosses its plane inside the rim (or a wingtip's width past it).
   const c=Math.cos(r.heading),s=Math.sin(r.heading),a=(p.last.x-r.x)*c+(p.last.y-r.y)*s,b=(state.x-r.x)*c+(state.y-r.y)*s;
   if(a<0&&b>=0){
    const k=a/(a-b),dx=p.last.x+(state.x-p.last.x)*k-r.x,dy=p.last.y+(state.y-p.last.y)*k-r.y,dz=p.last.z+(state.z-p.last.z)*k-r.z;
    if(Math.hypot(dx,dy,dz)<=r.radius+3){
     p.reached.push(p.next);p.checkpoint=p.next;p.fails=0;p.ease=clamp(p.ease-.12,0,1);
     p.events.push({reached:p.next,kind:r.kind});p.next++;p.ring=null;continue;
    }
   }
  }
  if(D<-25){p.missed.push(p.next);p.ease=clamp(p.ease+.12,0,1);p.events.push({missed:p.next,kind:moments[p.next].kind});p.next++;p.ring=null;continue;}
  break;
 }
 p.last={x:state.x,y:state.y,z:state.z};

 // The guide: a few seconds ahead of the pilot along the line, waiting at the next ring.
 const ringS=p.next<moments.length?along[moments[p.next].station]:Infinity;
 p.guideS=Math.min(end,ringS,p.pilotS+speed*leadSeconds(p.ease));
 const wait=p.ring&&p.guideS>=ringS-1;p.waiting=!!wait;
 let t;
 if(wait)t={x:p.ring.x,y:p.ring.y,z:p.ring.z};
 else{
  const q=pointAt(course,along,p.guideS),d=Math.max(0,p.guideS-p.pilotS),keep=Math.sign(p.side)*clamp(Math.abs(p.side)-.35*d,0,40);
  t={x:q.x-Math.sin(q.heading)*keep,y:q.y+Math.cos(q.heading)*keep,z:clamp(q.z,state.z-DIVE*d-4,state.z-GLIDE*d+6)};
 }
 // Seen from the pilot: no further than the lead when off the line, and never a turn sharper than TURN_MAX at once.
 const track=Math.atan2(state.vy??0,state.vx??1),dx=t.x-state.x,dy=t.y-state.y,far=Math.hypot(dx,dy),turn=wrap(Math.atan2(dy,dx)-track),reach=speed*leadSeconds(p.ease);
 if(far>(wait?40:8)&&(Math.abs(turn)>TURN_MAX||far>reach*1.8)){
  const h=track+clamp(turn,-TURN_MAX,TURN_MAX),r=Math.min(far,reach);
  t={x:state.x+Math.cos(h)*r,y:state.y+Math.sin(h)*r,z:state.z-GLIDE*r+2};
 }
 // Looked at ten times a second, and held between: the swing is a decision, not a flicker.
 if(!wait){p.look=(p.look??0)-dt;if(p.look<=0){const o=openWay(t,state,env);p.swing=[o.x-t.x,o.y-t.y];p.look=.1;}t.x+=p.swing[0];t.y+=p.swing[1];}
 t.z=Math.max(t.z,(env.ground?.(t.x,t.y)??-Infinity)+GUIDE_FLOOR_M);
 // It streaks there at up to 2.4 times the pilot's speed; it does not jump.
 const g=p.guide??={x:state.x+Math.cos(track)*20,y:state.y+Math.sin(track)*20,z:state.z+2,heading:track};
 const gap=Math.hypot(t.x-g.x,t.y-g.y,t.z-g.z),step=Math.min(gap,speed*2.4*dt,gap*(1-Math.exp(-dt*5))+speed*dt);
 if(gap>1e-6){g.x+=(t.x-g.x)/gap*step;g.y+=(t.y-g.y)/gap*step;g.z+=(t.z-g.z)/gap*step;}
 g.heading=wait?p.ring.heading:pointAt(course,along,p.guideS).heading;
 if(!p.ended&&p.pilotS>=end-END_M){p.ended=true;p.events.push('ended');}
 p.progress=p.pilotS/end;
 return p;
}
