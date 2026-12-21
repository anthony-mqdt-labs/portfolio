/** Boltzman, the glass orb, as the guide on a guided parakite course (S3). The orb flies the course a few
 * seconds ahead of the pilot, trailing smoke and sparkling dust to follow, and raises a holographic ring at each
 * moment worth reaching. Small rings beyond it show what comes next: dropping away for a dive, dipping then
 * climbing for a swoop, round and over for a loop, side to side for a slalom, toward the wall for a close pass.
 * The orb waits in the ring and acts the move out. A ring flown breaks into dust with a chime; one missed fades.
 *
 * guided-course.js decides where everything goes and bends it to the pilot; this file only shows it. When a
 * flight fails, `respawn` says where to put the pilot back. At the end the orb rises in a spiral with a chord:
 * the full flourish on a course's first finish, a small one after. Rings flown score points (course-points.js),
 * the guide's one piece of screen furniture, and each one in a row chimes a step higher.
 *
 * It borrows the stage's one Organoid mesh through `organoid.guest`, like the tutor. Audio cues are
 * the soundscape's orb_* one-shots (audio.js).
 */
import {stepGuidedCourse,respawnPoint,courseFailed,pointAt} from '../../../shared/activities/guided-course.js';
import {createBoltzmanFx,KIND_TINT} from './boltzman-fx.js';

const FINISHED_KEY='tumbler.guided-finished',FOLD_S=.9;
const smooth=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t);};
const toScene=(x,y,z)=>[x,z,-y];

function loadFinished(){try{return new Set(JSON.parse(localStorage.getItem(FINISHED_KEY)??'[]'));}catch{return new Set();}}
function saveFinished(s){try{localStorage.setItem(FINISHED_KEY,JSON.stringify([...s]));}catch{}}

/** The small rings past a moment's own: [metres on along the line, metres to the side, metres up]. */
const onward={
 dive:()=>[[26,0,-7],[50,0,-16],[74,0,-26]],
 swoop:()=>[[24,0,-9],[48,0,-6],[70,0,12]],
 loop:()=>[[22,0,5],[32,0,20],[14,0,33]],
 slalom:()=>[[30,11,-2],[60,-11,-4],[90,11,-6]],
 skim:side=>[[26,side*5,-2],[52,side*8,-4],[78,side*8,-7]],
};

/** env: {ground(x,y), clear(x,y,z,radius)} in core metres, so rings and orb keep out of the hill and the trees. */
export function createBoltzmanGuide({scene,organoid,soundscape,env={},points=null,onFinish=null,scale=3}){
 const fx=createBoltzmanFx(scene),pose={position:[0,0,0],scale:0,notice:0,pulse:0,front:-1},finished=loadFinished();
 let course=null,progress=null,clock=0,gesture=null,flourish=null,burst=0,arrive=0,last=null,main=null,ghosts=[],folded=0,tint=[...KIND_TINT.trail];

 function dropRings(how){fx.release(main,how);ghosts.forEach((g,i)=>fx.release(g,{delay:how?.flown?.9*(i+1):0}));main=null;ghosts=[];}
 function start(next){
  course=next;progress=null;gesture=null;flourish=null;arrive=0;last=null;folded=0;burst=0;main=null;ghosts=[];fx.clear();points?.reset();
  fx.group.visible=!!course;if(!course&&organoid.guest===pose)organoid.guest=null;
 }

 /** The onward rings for the ring now standing, each facing the way to the next. */
 function raiseGhosts(r){
  const steps=onward[r.ask]?.(r.side);if(!steps)return;
  const s0=progress.along[course.moments[r.index].station],base=pointAt(course,progress.along,s0);
  const at=steps.map(([on,side,up])=>{
   const q=pointAt(course,progress.along,s0+on),x=q.x-Math.sin(q.heading)*side+(r.x-base.x),y=q.y+Math.cos(q.heading)*side+(r.y-base.y);
   return [x,y,Math.max(r.z+up,(env.ground?.(x,y)??-Infinity)+6)];});
  const path=[[r.x,r.y,r.z],...at];
  ghosts=at.map((p,i)=>{const a=path[i],b=path[Math.min(path.length-1,i+2)];
   return fx.ring({at:toScene(...p),normal:toScene(b[0]-a[0],b[1]-a[1],b[2]-a[2]),radius:r.radius*.42,tint:KIND_TINT[r.ask],ghost:true,delay:.2*i});});
 }

 /** Where the orb is now: where the guide leads, plus the moment's gesture while it waits in the ring. */
 function place(dt){
  const g0=progress.guide,side=[-Math.sin(g0.heading),Math.cos(g0.heading)],r=progress.ring;
  let {x,y,z}=g0;
  const here=progress.waiting&&r&&Math.hypot(r.x-x,r.y-y,r.z-z)<12;
  if(here&&gesture?.moment!==r.index)gesture={moment:r.index,kind:r.ask,side:r.side,t:0};
  if(!here)gesture=null;
  if(gesture){gesture.t+=dt;const g=gesture.t,k=smooth(g/.6),w=Math.sin(g*2.4);
   // Gestures repeat while the orb waits, each about 2.6 s, so a late pilot still sees one whole.
   if(gesture.kind==='slalom'){x+=side[0]*w*9*k;y+=side[1]*w*9*k;}
   else if(gesture.kind==='skim'){x+=side[0]*gesture.side*7*k;y+=side[1]*gesture.side*7*k;z-=3*k;}
   else if(gesture.kind==='dive')z-=(5+4*w)*k;
   else if(gesture.kind==='swoop'){const c=(g%2.6)/2.6;z+=c<.5?-9*Math.sin(c*2*Math.PI):16*Math.sin((c-.5)*2*Math.PI);}
   else if(gesture.kind==='loop'){const a=(g%2.6)/2.6*2*Math.PI;x+=Math.cos(g0.heading)*Math.sin(a)*12;y+=Math.sin(g0.heading)*Math.sin(a)*12;z+=12-12*Math.cos(a);}
   else if(gesture.kind==='chill'){x+=side[0]*r.radius*1.25*k;y+=side[1]*r.radius*1.25*k;z+=(4+2*Math.sin(g))*k;}
   else {const a=g*2.2;x+=side[0]*Math.cos(a)*r.radius*.8*k;y+=side[1]*Math.cos(a)*r.radius*.8*k;z+=Math.sin(a)*r.radius*.8*k;}
   const floor=(env.ground?.(x,y)??-Infinity)+4;z=Math.max(z,floor);
  }
  if(flourish){flourish.t+=dt;const f=flourish.t,R=6+f*3;x=flourish.at[0]+Math.cos(f*3)*R;y=flourish.at[1]+Math.sin(f*3)*R;z=flourish.at[2]+f*(flourish.full?9:5);}
  return [x,y,z];
 }

 function update(dt,state,airborne){
  if(!course)return;
  if(!airborne||!state){pose.scale=Math.max(0,pose.scale-dt*4);if(organoid.guest===pose&&pose.scale<=0)organoid.guest=null;fx.update(dt);points?.update(dt,false);return;}
  if(!(dt>0))return;
  clock+=dt;arrive=Math.min(1,arrive+dt/1.2);
  progress=stepGuidedCourse(course,progress,state,dt,env);
  for(const e of progress.events){
   if(e?.ring!==undefined){const r=progress.ring;dropRings();main=fx.ring({at:toScene(r.x,r.y,r.z),normal:toScene(Math.cos(r.heading),Math.sin(r.heading),0),radius:r.radius,tint:KIND_TINT[r.ask]});}
   else if(e?.reached!==undefined){const row=points?.ring(main?.uniforms.uTint.value.toArray()??KIND_TINT[e.kind])??1;
    soundscape.cue('orb_reach',row-1);if(e.kind==='chill')soundscape.cue('orb_view');burst=1;dropRings({flown:true});}
   else if(e?.missed!==undefined||e?.skipped!==undefined){if(e.missed!==undefined)points?.breakRun();dropRings();}
   else if(e==='strayed'){soundscape.cue('orb_call');dropRings();progress.ring=null;}
   else if(e==='ended'){const full=!finished.has(course.id);finished.add(course.id);saveFinished(finished);onFinish?.(course.id);dropRings();
    const g=progress.guide;flourish={t:0,at:[g.x,g.y,g.z],full};points?.finish(KIND_TINT.chill);soundscape.cue(full?'orb_end':'orb_reach',5);burst=full?2:1;}
  }
  const r=progress.ring;
  if(r&&main){fx.moveRing(main,toScene(r.x,r.y,r.z),toScene(Math.cos(r.heading),Math.sin(r.heading),0),r.radius);
   if(r.locked&&!ghosts.length&&!r.shown){r.shown=true;raiseGhosts(r);}}
  if(progress.strayed&&clock%6<dt)soundscape.cue('orb_call');
  const [x,y,z]=place(dt),at=toScene(x,y,z);
  if(flourish&&flourish.t>(flourish.full?6:3))pose.scale=Math.max(0,pose.scale-dt*2);
  else pose.scale=scale*smooth(arrive);
  pose.position[0]=x;pose.position[1]=y;pose.position[2]=z;
  pose.notice=gesture||progress.strayed?1:.5;pose.pulse=burst;pose.front=-1.1+(clock%1.6)*2.2;
  organoid.guest=pose.scale>0?pose:null;
  // The plume takes on the colour of what is being asked, over about a second.
  const want=KIND_TINT[r?.ask]??KIND_TINT.trail,k=1-Math.exp(-dt*1.6);for(let i=0;i<3;i++)tint[i]+=(want[i]-tint[i])*k;
  if(burst>=1&&!flourish)fx.burst(at,tint,.6);
  if(last&&pose.scale>.2)fx.trail(last,at,dt,flourish?.full?KIND_TINT.chill:tint,flourish?1.6:1);
  last=at;burst=Math.max(0,burst-dt*1.5);fx.update(dt);points?.update(dt,true);
 }

 /** True the moment this flight has failed: a fold, a strike, a hard landing, or a wing that stays limp. */
 function failed(state,dt){
  if(!course||!state||progress?.ended)return false;
  const limp=!state.grounded&&!state.launching&&state.rotation?.pressure?.every(v=>v<.18);folded=limp?folded+dt:0;
  return courseFailed(state)||folded>FOLD_S;
 }
 /** Where to fly on from after a failure, lifted until the first `seconds` ahead are clear. The orb is there waiting. */
 function respawn(){
  const at=respawnPoint(course,progress),c=Math.cos(at.heading),s=Math.sin(at.heading);progress=at.progress;
  const open=z=>{for(let d=0;d<=70;d+=7)for(const up of [0,5])if(env.clear&&!env.clear(at.x+c*d,at.y+s*d,z-d*.1+up,6)||z-d*.1<(env.ground?.(at.x+c*d,at.y+s*d)??-Infinity)+5)return false;return true;};
  let z=Math.max(at.z,(env.ground?.(at.x,at.y)??-Infinity)+10);for(let i=0;i<30&&!open(z);i++)z+=4;
  folded=0;gesture=null;last=null;dropRings();arrive=.6;points?.breakRun();
  progress.guide={x:at.x+c*38,y:at.y+s*38,z:z+2,heading:at.heading};
  fx.burst(toScene(at.x+c*38,at.y+s*38,z+2),KIND_TINT.trail,.8);soundscape.cue('orb_call');
  return {x:at.x,y:at.y,z,heading:at.heading,carried:at.carried};
 }

 return {start,update,failed,respawn,fx,get course(){return course;},get finished(){return finished.size;},
  get state(){return course&&progress?{id:course.id,pilotS:Math.round(progress.pilotS),guideS:Math.round(progress.guideS),next:progress.next,reached:[...progress.reached],missed:[...progress.missed],
   checkpoint:progress.checkpoint,fails:progress.fails,ease:+progress.ease.toFixed(2),waiting:!!progress.waiting,
   ring:progress.ring&&{index:progress.ring.index,kind:progress.ring.kind,ask:progress.ring.ask,at:[progress.ring.x,progress.ring.y,progress.ring.z].map(Math.round),radius:Math.round(progress.ring.radius),locked:progress.ring.locked},
   strayed:progress.strayed,ended:progress.ended,offLine:Math.round(progress.offLine??0),orb:pose.position.map(Math.round),scale:pose.scale}:null;},
  dispose(){fx.dispose();if(organoid.guest===pose)organoid.guest=null;}};
}
