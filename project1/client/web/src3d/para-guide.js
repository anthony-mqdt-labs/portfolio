/** A compact navigation aid, not a visible world object or steering assist. */
import {Vector3} from '../vendor/three.module.min.js';
export function createParaGuide(element,camera){
 const forward=new Vector3();
 return {update(course,progress,state,enabled=true,air=null){
  element.hidden=!!(!enabled||!course||!state||((state.grounded||state.collapsed)&&!['landed','retry'].includes(progress?.phase)));
  if(element.hidden)return;
  const phase=progress?.phase,arrival=course.arrival;
  if(phase==='landed'||phase==='retry'){
   element.textContent=phase==='landed'?`${course.label} · Landed${state.landingQuality==='hard'?' · hard touchdown':''}`:`${course.label} · Run ended`;
   element.setAttribute('aria-label',element.textContent);return;
  }
  const pastEntry=arrival&&(state.x-arrival.entry_xy_m[0])*(arrival.landing_xy_m[0]-arrival.entry_xy_m[0])+
   (state.y-arrival.entry_xy_m[1])*(arrival.landing_xy_m[1]-arrival.entry_xy_m[1])>=0;
  if(arrival&&(phase==='approach'||phase==='exit'&&pastEntry)){
   const [cx,cy]=arrival.landing_xy_m,[ex,ey]=arrival.entry_xy_m,
    length=Math.hypot(cx-ex,cy-ey)||1,dx=(cx-ex)/length,dy=(cy-ey)/length,
    px=state.x-cx,py=state.y-cy,radius=arrival.landing_radius_m??220,
    along=px*dx+py*dy,cross=px*dy-py*dx,distance=Math.hypot(px,py),
    vx=state.vx??Math.cos(state.heading??0)*(state.groundSpeed??state.speed??0),
    vy=state.vy??Math.sin(state.heading??0)*(state.groundSpeed??state.speed??0),
    forwardSpeed=vx*dx+vy*dy,crossSpeed=vx*dy-vy*dx,
    projectedCross=cross+crossSpeed*Math.max(0,-along/Math.max(.1,forwardSpeed)),
    aligned=forwardSpeed>1&&Math.abs(projectedCross)<=radius,
    agl=air?.agl,known=Number.isFinite(agl);
   // The disc is usable ground, not a point to chase. Once past it we never
   // ask for a low turn back. Height and the current ground track must agree
   // before claiming a final; camera look direction cannot establish one.
   const cue=along>radius?'Past landing area · continue ahead; choose clear ground':
    known&&agl>60?(distance<=radius*2?'High overflight · landing area below':'High approach · landing area ahead'):
    Math.abs(cross)>radius?'Outside landing area · choose clear ground ahead':
    forwardSpeed<=1?'Moving away · choose clear ground ahead':
    !aligned?'Track misses landing area · choose clear ground ahead':
    known&&agl<=12&&distance<=radius&&(state.vario??0)>=-4&&(state.vario??0)<=.5?'Landing area · low, aligned approach':
    known&&agl<=35&&along<0&&(state.vario??0)<=.5?'Final approach · landing area ahead':
    'Landing area · assess height and approach';
   element.textContent=`${arrival.label} · ${cue}`;
   element.setAttribute('aria-label',`${course.label}: ${element.textContent}`);return;
  }
  const xy=phase==='exit'?arrival?.entry_xy_m:phase==='approach'?arrival?.landing_xy_m:null;
  const mark=xy?{label:phase==='exit'?'Valley exit':arrival.label,position_m:[...xy,state.z]}:course.landmarks[progress?.index??0];
  if(!mark){element.textContent=`${course.label} · Valley reached`;element.setAttribute('aria-label',`${course.label}: Valley reached`);return;}
  camera.getWorldDirection(forward);
  const target=Math.atan2(mark.position_m[1]-state.y,mark.position_m[0]-state.x),heading=Math.atan2(-forward.z,forward.x),angle=Math.atan2(Math.sin(target-heading),Math.cos(target-heading));
  const distance=Math.round(Math.hypot(mark.position_m[0]-state.x,mark.position_m[1]-state.y)),back=Math.abs(angle)>2.35;
  const arrow=Math.abs(angle)<.2?'↑':angle>0?(back?'↶':'↖'):(back?'↷':'↗');
  const index=progress?.index??0,next=course.landmarks[index+1],previous=course.landmarks[index-1];
  // Preview the authored next leg before the current shoulder is passed. This
  // reads route geometry only; the arrow never supplies steering or forces.
  let preview='';
  if(!xy&&next&&previous&&distance<=Math.min(350,Math.max(100,(state.speed??0)*8))){
   const a=mark.position_m.map((v,i)=>v-previous.position_m[i]),b=next.position_m.map((v,i)=>v-mark.position_m[i]);
   const turn=Math.atan2(a[0]*b[1]-a[1]*b[0],a[0]*b[0]+a[1]*b[1]);
   preview=` · then ${Math.abs(turn)<.35?'↑':turn>0?'↶':'↷'} ${next.label}`;
  }
  element.textContent=`${arrow}  ${mark.label} · ${distance} m${preview}`;
  element.setAttribute('aria-label',`${course.label}: ${mark.label}, ${distance} metres, ${Math.abs(angle)<.2?'ahead':angle>0?'left':'right'}${preview.replace('↶','left toward').replace('↷','right toward').replace('↑','ahead toward')}`);
 }};
}
