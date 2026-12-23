/** Big shoals: hundreds of small fish that move as one body, split round a diver and close again behind them.
 * World metres (x east, y north, z up), so a hunter's position needs no conversion.
 *
 * No fish looks at any other. One leader point wanders the shoal's home; every fish has its own place in the body that
 * trails it (a turning ball, or a ribbon along the leader's track) and steers for that place. Fish that are scared
 * leave their place and find it again. The cost is one short step a fish.
 *
 * A fish is the agent of aquatic.js: {p, v, phase, size, behaviour}, with `fright` 0..1 and `gone` (s until it is back; caught).
 * home = {centre_m:[x,y,surface], radius_m, depth_range_m:[shallow,deep], count, form:'ball'|'ribbon', size, seed, look} */
const TRACK=64,TRACK_S=.35;  // the leader's track: this many points, this far apart in time
const CRUISE=.9,BURST=3.1;    // m/s
export function createShoal(home){
  let seed=home.seed>>>0;const random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
  const [cx,cy,surface]=home.centre_m,z=surface-(home.depth_range_m[0]+home.depth_range_m[1])/2,s={home,time:random()*100,fish:[],lead:[cx,cy,z],track:[],trackT:0,
    // The body's size grows with its number, so shoals of any size are as dense.
    r:.46*Math.cbrt(home.count)*(home.size/.28)};
  leadAt(s,s.time);
  for(let k=0;k<TRACK;k++)s.track.push(leadAt(s,s.time-k*TRACK_S,[]));
  for(let i=0;i<home.count;i++){
    const a=random()*2*Math.PI,r=Math.cbrt(random()),up=random()*2-1;
    // slot: angle, radius, height in a ball; place along, across, height in a ribbon. All fixed for its life.
    const f={p:[0,0,0],v:[CRUISE,0,0],phase:random()*2*Math.PI,size:home.size*(.78+random()*.44),behaviour:'school',fright:0,gone:0,slot:[a,r,up,random()]};
    place(s,f,f.p);s.fish.push(f);
  }
  return s;
}
/** Where the leader is at `t`: a wander that never repeats soon, inside the home. */
function leadAt(s,t,out=s.lead){
  const {centre_m:[cx,cy,surface],radius_m:r,depth_range_m:[a,b],seed}=s.home,q=seed%97;
  const pace=CRUISE*.75/r;  // rad/s that gives about the cruising speed at the home's edge
  out[0]=cx+r*(.62*Math.sin(t*pace+q)+.38*Math.sin(t*pace*2.3+q*2));
  out[1]=cy+r*(.62*Math.cos(t*pace*.9+q*3)+.38*Math.sin(t*pace*1.9+q));
  out[2]=surface-a-(b-a)*(.35+.35*Math.sin(t*.07+q));
  return out;
}
/** A fish's own place now, into `out`. */
function place(s,f,out){
  const [a,r,up,u]=f.slot;
  if(s.home.form==='ribbon'){
    const k=u*(TRACK-2),i=Math.floor(k),w=k-i,p=s.track[i],q=s.track[i+1],dx=p[0]-q[0],dy=p[1]-q[1],n=Math.hypot(dx,dy)||1;
    // Thin across, taller than wide, swelling in the middle, with a slow wave running down it.
    const thick=s.r*.42*Math.sin(Math.PI*(.12+.8*u)),side=Math.cos(a)*r*thick*.7+Math.sin(u*9-s.time*.8)*.5;
    out[0]=p[0]+(q[0]-p[0])*w-dy/n*side;out[1]=p[1]+(q[1]-p[1])*w+dx/n*side;out[2]=p[2]+(q[2]-p[2])*w+Math.sin(a)*r*thick*1.3;
  }else{
    // A ball that turns: the inner fish go round faster, and the whole leans and breathes.
    const flat=Math.sqrt(Math.max(0,1-up*up)),R=s.r*(1+.12*Math.sin(s.time*.5))*(.35+.65*r),turn=a+s.time*CRUISE*.8/Math.max(.8,R*Math.max(.35,flat));
    const x=Math.cos(turn)*flat*R,y=Math.sin(turn)*flat*R;
    out[0]=s.lead[0]+x;out[1]=s.lead[1]+y;out[2]=s.lead[2]+up*R*.72+.18*x*Math.sin(s.time*.23);
  }
  return out;
}
const want=[0,0,0];
/** `diver`: {p:[x,y,z], v:[vx,vy,vz]} of a body in the water, or null. `floor(x,y)`: the bed's height. */
export function stepShoal(s,dt,diver=null,floor=null){
  if(!(dt>0))return;
  s.time+=dt;leadAt(s,s.time);
  s.trackT+=dt;while(s.trackT>=TRACK_S){s.trackT-=TRACK_S;const p=s.track.pop();p[0]=s.lead[0];p[1]=s.lead[1];p[2]=s.lead[2];s.track.unshift(p);}
  const surface=s.home.centre_m[2],top=surface-.45,speed=diver?Math.hypot(...diver.v):0,reach=2.2+Math.min(6,speed*.32),dir=speed>.3?diver.v.map(k=>k/speed):null;
  for(const f of s.fish){
    if(f.gone>0){f.gone-=dt;if(f.gone<=0){f.gone=0;place(s,f,f.p);f.fright=0;}continue;}  // another takes its place in the shoal
    place(s,f,want);
    const dx=want[0]-f.p[0],dy=want[1]-f.p[1],dz=want[2]-f.p[2],off=Math.hypot(dx,dy,dz);
    // Toward its place: gently when near it, with a will when left behind.
    const go=Math.min(BURST*.75,CRUISE*.35+off*.9)/(off||1);
    let wx=dx*go,wy=dy*go,wz=dz*go,quick=2.2;
    if(diver){
      const ax=f.p[0]-diver.p[0],ay=f.p[1]-diver.p[1],az=f.p[2]-diver.p[2],d=Math.hypot(ax,ay,az)||1e-3;
      // Startled: those nearest first, the rest a beat later as it runs through the shoal.
      const near=d<reach?1-d/reach:0;if(near>0)f.fright=Math.min(1,f.fright+near*dt*(4+speed*.6));
      if(near>0&&f.fright>.08){
        // Out of the line he is going along, not straight away from him: that is what opens the shoal in two.
        let ox=ax,oy=ay,oz=az;if(dir){const along=ax*dir[0]+ay*dir[1]+az*dir[2];ox-=dir[0]*along*.8;oy-=dir[1]*along*.8;oz-=dir[2]*along*.8;}
        const n=Math.hypot(ox,oy,oz)||1e-3,k=BURST*(.35+.65*near)*(1-.35*f.fright)*Math.min(1,f.size<.5?1:1.12),mix=Math.min(1,.3+near*1.6);  // a burst tires it
        wx+=(ox/n*k-wx)*mix;wy+=(oy/n*k-wy)*mix;wz+=(oz/n*k*.6-wz)*mix;quick=7;
      }
    }
    f.fright=Math.max(0,f.fright-dt*.45);f.behaviour=f.fright>.12?'flee':'school';
    const e=1-Math.exp(-dt*quick);
    f.v[0]+=(wx-f.v[0])*e;f.v[1]+=(wy-f.v[1])*e;f.v[2]+=(wz-f.v[2])*e;
    for(let k=0;k<3;k++)f.p[k]+=f.v[k]*dt;
    const bed=floor?floor(f.p[0],f.p[1])??-Infinity:-Infinity;
    if(f.p[2]<bed+.35){f.p[2]=Math.min(top,bed+.35);f.v[2]=Math.max(0,f.v[2]);}
    if(f.p[2]>top){f.p[2]=top;f.v[2]=Math.min(0,f.v[2]);}
  }
}
