/** Tag moves, acted out (presentation; the rules are shared/npc/tag.js, which holds both bodies still for the move,
 * sets where each ends up (move.land) and which way it then faces (move.yaw)). Procedural, on a still base clip:
 *   tap        a dash in and a paw on the shoulder; they flinch, hands up
 *   pounce     a crouch, a flat leap into their chest; they are bowled back a step, arms wheeling
 *   bump       alongside, a hip check; they stumble sideways and catch themselves
 *   tumble     a leap and a clinch: both topple sideways and log-roll twice along the ground, kicking,
 *              push apart and get up, the tagged one dazed
 *   head_bite  a kitten springs onto a taller one's head and chomps; they stagger, flailing at their sides,
 *              until it hops off; then they rub their head
 * Every move ends on move.land and move.yaw exactly, so nothing jumps when the rules take the bodies back.
 *
 * act(move, id, info, height) → pose or null. Core frame: x east, y north, z up. A pose is
 *   {x, y, z}   the hips, less hip_m straight down (standing, that is the feet)
 *   yaw         facing, radians from east; then, turned about the hips:
 *   pitch       forward lean (about the body's left); bank, to its right (about its forward);
 *   twist       about its own long axis (a log roll, once banked flat)
 *   bones       per bone, either [about the body's left, its up, its forward] (radians; spine, head, hips, tail) or
 *               {aim: [x, y, z], w}: the bone pointed that way in the body's frame (+x the body's left, +y up,
 *               +z forward), w of the way from the clip's pose (limbs).
 * `info` {[id]: {height_m, hip_m}}; `height(x, y)` the ground.
 * Limbs are aimed rather than turned so a pose means the same on every rig, whatever its bones' axes and rest pose:
 * directions below are written for the left side, +x outward, and mirrored for the right. */
import * as T from '../vendor/three.module.min.js';

const clamp=k=>Math.max(0,Math.min(1,k));
const seg=(u,a,b)=>clamp((u-a)/(b-a));
const inOut=k=>k*k*(3-2*k);
const out=k=>1-(1-k)**3;
const fall=k=>k*k;                                     // accelerating, as under gravity
const bell=(u,a,b)=>Math.sin(Math.PI*seg(u,a,b));      // 0 → 1 → 0 over [a, b]
const lerp=(a,b,k)=>a+(b-a)*k;
const mix=(p,q,k)=>[lerp(p[0],q[0],k),lerp(p[1],q[1],k)];
const mix3=(p,q,k)=>[lerp(p[0],q[0],k),lerp(p[1],q[1],k),lerp(p[2],q[2],k)];
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const turnTo=(a,b,k)=>a+wrap(b-a)*k;
const hop=k=>4*k*(1-k);                                // a unit arc

// Limb directions, body frame, left side (+x outward).
const D={
  hang:[.25,-1,0], reach:[.12,.05,1], reachFore:[.05,.2,1], windup:[.15,-.6,-.8], trail:[.15,-.5,-.85],
  startle:[.55,.35,.55], startleFore:[.1,1,.3], overhead:[.3,1,.2], overheadFore:[.05,1,.15], out:[1,.15,.15],
  hug:[.2,-.1,1], hugFore:[-.85,0,.45], push:[.15,.1,1], pushFore:[.05,.3,1], rub:[.7,.45,.45], rubFore:[-.3,.85,.4],
  stand:[.08,-1,0], shinStand:[0,-1,0], crouch:[.12,-.45,.9], shinCrouch:[0,-.85,-.55], tuck:[.1,-.15,1], shinTuck:[0,-.7,-.7],
  trailLeg:[.06,-.6,-.8], shinTrail:[0,-.3,-.95], grip:[.5,-.45,.75], shinGrip:[-.35,-.93,-.1], step:[.08,-.8,.6], shinStep:[0,-.9,-.45],
};
const side=(v,s)=>s==='L'?v:[-v[0],v[1],v[2]];
const arm=(B,s,upper,fore=upper,w=1)=>{B[`upper_arm.${s}`]={aim:side(upper,s),w};B[`forearm.${s}`]={aim:side(fore,s),w};};
const leg=(B,s,thigh,shin=thigh,w=1)=>{B[`thigh.${s}`]={aim:side(thigh,s),w};B[`shin.${s}`]={aim:side(shin,s),w};};
const arms=(B,upper,fore,w=1)=>{arm(B,'L',upper,fore,w);arm(B,'R',upper,fore,w);};
const legs=(B,thigh,shin,w=1)=>{leg(B,'L',thigh,shin,w);leg(B,'R',thigh,shin,w);};
const crouchLegs=(B,k)=>{if(k>.001)legs(B,D.crouch,D.shinCrouch,k);};
/** For a party (folk.js flourishes): both paws up over the head, and the knees bent to spring, `w` of the way. */
export const pawsUp=(B,w)=>{if(w>.001)arms(B,[.62,.8,-.04],[.5,.88,-.04],w);};  // a V over the head: overhead's paws met in front of the face
export const crouch=crouchLegs;
/** A running stride (legs and counter-swinging arms) at `phase` radians, `w` of the way in. */
function stride(B,phase,w){
  if(w<.001)return;
  const s=Math.sin(phase),c=Math.cos(phase);
  leg(B,'L',[.08,-.85,.55*s],[0,-.9,-.5*Math.max(0,-c)-.1],w);leg(B,'R',[.08,-.85,-.55*s],[0,-.9,-.5*Math.max(0,c)-.1],w);
  arm(B,'L',[.3,-.85,-.45*s],[.1,-.3,.8],w);arm(B,'R',[.3,-.85,.45*s],[.1,-.3,.8],w);
  B.spine=[.18*w,0,0];
}

const Y=new T.Vector3(0,1,0),X=new T.Vector3(1,0,0),Z=new T.Vector3(0,0,1);
const qa=new T.Quaternion(),qb=new T.Quaternion();
/** A pose's turn as a three.js quaternion (model axes: +x left, +y up, +z forward). */
export function turnOf(pose,q=new T.Quaternion()){
  q.setFromAxisAngle(Y,pose.yaw+Math.PI/2);
  if(pose.pitch)q.multiply(qa.setFromAxisAngle(X,pose.pitch));
  if(pose.bank)q.multiply(qa.setFromAxisAngle(Z,pose.bank));
  if(pose.twist)q.multiply(qa.setFromAxisAngle(Y,pose.twist));
  return q;
}
const v3=new T.Vector3();
/** Where a point `up` metres along the body's own up axis sits, core frame. */
function along(pose,hip,up){
  v3.set(0,up,0).applyQuaternion(turnOf(pose,qb));
  return [pose.x+v3.x,pose.y-v3.z,pose.z+hip+v3.y];
}

export function act(move,id,info,height){
  if(!move||(id!==move.tagger&&id!==move.tagged))return null;
  const t=move.t,S=move.seconds,u=Math.min(1,t/S);
  const T_=move.tagger,V_=move.tagged,A=move.from[T_],B=move.from[V_],dir=move.dir;
  const toward=Math.atan2(dir[1],dir[0]),back=toward+Math.PI;
  const zOf=(p,id)=>{const z=height(p[0],p[1]);return Number.isFinite(z)?z:move.z[id]??0;};
  const fit=(k_)=>[B[0]-dir[0]*k_,B[1]-dir[1]*k_];      // on the line in, k_ short of where they stood
  const size=who=>info[who]??{height_m:1.4,hip_m:.55};
  const pose=(who,p,lift,yaw)=>({x:p[0],y:p[1],z:zOf(p,who)+lift,yaw,pitch:0,bank:0,twist:0,bones:{}});
  // Each turns from where it was heading to face the move, over its first 0.16 s.
  const settle=(o,who)=>{o.yaw=turnTo(move.yaw0?.[who]??o.yaw,o.yaw,inOut(seg(t,0,.16)));return o;};
  // A dash from where it stood to `to`, done by `until`; a step's bob on the way if it is far.
  const dash=(who,from,to,until,o)=>{const k=inOut(seg(u,0,until)),d=Math.hypot(to[0]-from[0],to[1]-from[1]);
    const steps=Math.max(1,Math.round(d/.75)),phase=Math.PI*steps*k,moving=d>.3?Math.sin(Math.PI*Math.min(1,k*1.15)):0;
    return {p:mix(from,to,k),lift:.045*Math.abs(Math.sin(phase))*moving,k,legs:B=>stride(B,phase,moving)};};

  const role=id===T_?'tagger':'tagged';
  const roles=MOVES[move.kind];
  if(!roles)return null;
  const ctx={move,t,S,u,A,B,dir,toward,back,fit,size,pose,dash,zOf,T_,V_};
  if(role==='tagger')return settle(roles.tagger(ctx),T_);
  return settle(roles.tagged(ctx),V_);
}

const perpOf=d=>[-d[1],d[0]];

const MOVES={
  tap:{
    tagger(c){
      const {u,A,move,T_,toward}=c,end=move.land[T_],d=c.dash(T_,A,end,.46),o=c.pose(T_,d.p,d.lift,toward),Bn=o.bones;
      d.legs(Bn);
      // A paw drawn back as it arrives, out to their shoulder at 0.5, held a beat, back down.
      const reach=inOut(seg(u,.32,.5))*(1-inOut(seg(u,.64,.95))),wind=bell(u,.18,.4)*(1-reach);
      arm(Bn,'R',mix3(D.windup,D.reach,reach),mix3(D.windup,D.reachFore,reach),Math.max(reach,wind));
      if(reach>.01)arm(Bn,'L',D.trail,D.trail,.5*reach);
      o.pitch=.1*reach;Bn.spine=[.15*reach,-.2*reach,0];Bn.head=[-.05*reach,.12*reach,0];
      return o;
    },
    tagged(c){
      const {u,B,move,V_,back}=c,end=move.land[V_];
      const flinch=inOut(seg(u,.5,.57))*(1-inOut(seg(u,.64,.98)));
      const o=c.pose(V_,mix(B,end,out(seg(u,.5,.75))),.06*bell(u,.5,.68),back),Bn=o.bones;
      o.pitch=-.2*flinch;o.z+=.04*flinch;Bn.spine=[-.22*flinch,0,0];Bn.head=[-.3*flinch,0,.18*flinch];
      if(flinch>.01)leg(Bn,'L',D.step,D.shinStep,.7*flinch);
      if(flinch>.01)arms(Bn,D.startle,D.startleFore,flinch);
      return o;
    }
  },

  pounce:{
    tagger(c){
      const {u,t,A,B,move,T_,toward}=c,end=move.land[T_];
      const far=Math.hypot(B[0]-A[0],B[1]-A[1])>1.15,L=far?c.fit(1.05):A,hit=c.fit(.58);
      let o;
      if(u<.34){
        // In, then down into a crouch held a beat, rump up: the spring is coming.
        const d=c.dash(T_,A,L,.16);o=c.pose(T_,d.p,d.lift,toward);d.legs(o.bones);
        const k=inOut(seg(u,.12,.24));o.z-=.16*k+.02*Math.sin(t*30)*seg(u,.24,.34);o.pitch=.3*k;crouchLegs(o.bones,k);
        if(k>.01)arms(o.bones,D.windup,D.windup,k);o.bones.spine=[.25*k,0,0];
      }else if(u<.56){
        // Flat out through the air, paws first, into the chest.
        const k=seg(u,.34,.56);
        o=c.pose(T_,mix(L,hit,k),.42*hop(k)+lerp(-.16,.22,k),toward);o.pitch=lerp(.3,1.05,inOut(Math.min(1,k*1.6)))-.45*seg(k,.6,1);
        arms(o.bones,D.reach,D.reachFore);legs(o.bones,D.trailLeg,D.shinTrail);o.bones.head=[-.45,0,0];
      }else{
        // Carried on as they go over, then down onto its feet, knees taking it.
        const k=out(seg(u,.56,.76)),land=bell(u,.68,.9);
        o=c.pose(T_,mix(hit,end,k),.22*(1-k)-.1*land,toward);o.pitch=lerp(.6,0,inOut(seg(u,.56,.9)));
        crouchLegs(o.bones,Math.max(land,.6*(1-k)));
        const push=1-inOut(seg(u,.66,.92));if(push>.01)arms(o.bones,D.push,D.pushFore,push);
        const pleased=bell(u,.88,1);o.z+=.05*pleased;o.bones.head=[-.1*pleased,0,.15*pleased*Math.sin(t*16)];
      }
      return o;
    },
    tagged(c){
      const {u,t,B,move,V_,back}=c,end=move.land[V_];
      const k=out(seg(u,.56,.82)),over=bell(u,.56,.92);
      const o=c.pose(V_,mix(B,end,k),.05*Math.abs(Math.sin(Math.PI*2*k))*(k<1?1:0),back+.12*Math.sin(t*9)*over),Bn=o.bones;
      const brace=inOut(seg(u,.3,.5))*(1-seg(u,.56,.62));
      o.pitch=-.4*over;Bn.spine=[-.12*brace-.2*over,0,0];Bn.head=[-.15*brace-.3*over,0,0];
      if(brace>.01)arms(Bn,D.push,D.startleFore,brace);
      if(over>.01){const s1=Math.sin(t*15),s2=Math.sin(t*15+2.4);
        arm(Bn,'L',[.6+.3*s1,.6+.4*s1,.3],D.overheadFore,over);arm(Bn,'R',[.6+.3*s2,.6+.4*s2,.3],D.overheadFore,over);
        const step=Math.sin(Math.PI*2*k);leg(Bn,'L',D.step,D.shinStep,over*Math.max(0,step));leg(Bn,'R',D.step,D.shinStep,over*Math.max(0,-step));}
      const shake=bell(u,.82,1);Bn.head[1]=.3*shake*Math.sin(t*24);
      return o;
    }
  },

  bump:{
    tagger(c){
      // Alongside them (they are on its right), then a hip check: upper body away, hips in.
      const {u,t,A,dir,move,T_,toward}=c,end=move.land[T_],sd=perpOf(dir),wide=[end[0]+sd[0]*.16,end[1]+sd[1]*.16];
      const d=c.dash(T_,A,wide,.4),thrust=out(seg(u,.38,.48)),settleK=inOut(seg(u,.5,.85));
      const o=c.pose(T_,mix(d.p,end,thrust),d.lift,turnTo(toward,move.yaw[T_],settleK)),Bn=o.bones;
      d.legs(Bn);
      // A lean toward them first (the wind-up), then the hips swung in hard, upper body away.
      const lean=bell(u,.26,.4),check=bell(u,.38,.68);
      o.bank=.18*lean-.5*check;Bn.hips=[0,0,-.15*lean+.45*check];Bn.spine=[0,0,.1*lean-.2*check];
      if(check>.01){arm(Bn,'L',D.out,D.out,.8*check);arm(Bn,'R',[.1,-.6,.3],[.05,-.2,.9],.7*check);leg(Bn,'L',D.step,D.shinStep,.6*check);}
      const smug=seg(u,.6,1)*(1-seg(u,.96,1));Bn.head=[-.08*smug,-.35*smug,.22*smug+.04*Math.sin(t*5)*smug];
      return o;
    },
    tagged(c){
      const {u,t,B,move,V_,back}=c,end=move.land[V_],k=out(seg(u,.44,.82)),reel=bell(u,.44,.85);
      const o=c.pose(V_,mix(B,end,k),.07*bell(u,.48,.64)+.05*bell(u,.64,.8),turnTo(back,move.yaw[V_],inOut(seg(u,.55,1)))),Bn=o.bones;
      o.bank=.45*reel;o.pitch=-.1*reel;Bn.spine=[0,0,-.2*reel];Bn.head=[-.1*reel,0,-.3*reel];
      if(reel>.01){arm(Bn,'L',[1,.25+.2*Math.sin(t*12),.2],D.out,reel);arm(Bn,'R',[1,.4,.1],D.out,reel);}
      const st=bell(u,.48,.66),st2=bell(u,.6,.78);if(st>.01)leg(Bn,'L',[.6,-.75,.2],D.shinStep,st);if(st2>.01)leg(Bn,'R',[-.3,-.85,.2],D.shinStep,st2);
      return o;
    }
  },

  tumble:{
    tagger:c=>tumble(c,true),
    tagged:c=>tumble(c,false)
  },

  head_bite:{
    tagger(c){
      const {u,t,A,B,move,T_,V_,toward}=c,end=move.land[T_],hipK=c.size(T_).hip_m;
      // On top of the head, a hand's width toward the back of it (they face back along the line, so +dir).
      const top=uu=>{const v=biteVictim(c,uu),i=c.size(V_),p=along(v,i.hip_m,i.height_m*.86-i.hip_m),b=[Math.cos(v.yaw+Math.PI),Math.sin(v.yaw+Math.PI)];
        return [p[0]+b[0]*.12,p[1]+b[1]*.12,p[2]];};
      const facing=uu=>biteVictim(c,uu).yaw;
      const far=Math.hypot(B[0]-A[0],B[1]-A[1])>.95,L=far?c.fit(.85):A;
      let o;
      if(u<.13){
        const d=c.dash(T_,A,L,.1);o=c.pose(T_,d.p,d.lift,toward);d.legs(o.bones);
        const k=inOut(seg(u,.07,.13));o.z-=.12*k;crouchLegs(o.bones,k);o.pitch=.2*k;if(k>.01)arms(o.bones,D.windup,D.windup,k);
      }else if(u<.26){
        // Up and onto the head, reaching for it.
        const k=seg(u,.13,.26),h=top(.26),z0=c.zOf(L,T_);
        // Twisting round in the air to land facing the way they do.
        o=c.pose(T_,mix(L,h,k),0,turnTo(toward,facing(.26),inOut(seg(k,.2,.9))));o.z=lerp(z0-.12,h[2]-hipK*.3,inOut(k))+.45*hop(k);
        o.pitch=.5*inOut(k);arms(o.bones,D.overhead,D.reachFore);legs(o.bones,D.tuck,D.shinTuck);
      }else if(u<.82){
        // Draped over the head, belly down, paws round it, chomping in bursts.
        const v=biteVictim(c,u),h=top(u),chomp=Math.max(0,Math.sin(Math.PI*2*4.5*t))*(Math.sin(Math.PI*2*.9*t)>-.3?1:0);
        o={x:h[0],y:h[1],z:h[2]-hipK*.3+.02*chomp,yaw:v.yaw,pitch:.5+.06*Math.sin(t*7),bank:v.bank,twist:0,bones:{}};
        arms(o.bones,[.4,-.55,.75],[-.45,-.75,.3]);legs(o.bones,D.grip,D.shinGrip);
        o.bones.head=[.35+.4*chomp,.12*Math.sin(t*5),0];o.bones.spine=[.25,0,0];
        o.bones['tail.1']=[0,.5*Math.sin(t*6),0];o.bones['tail.3']=[0,.6*Math.sin(t*6-1),0];
      }else{
        // Up on its hind legs off the head (to .86), then a spring off to the side, landing on its feet facing them.
        const rise=inOut(seg(u,.82,.86)),k=seg(u,.86,.98),h=top(.82),z1=c.zOf(end,T_),v=biteVictim(c,.82);
        const z0=h[2]-hipK*.3+.1*rise;
        o=c.pose(T_,mix(h,end,inOut(k)),0,turnTo(facing(.82),move.yaw[T_],inOut(k)));
        o.z=lerp(z0,z1,fall(k))+.55*hop(k);o.pitch=lerp(.5,.15,rise)*(1-inOut(seg(k,0,.6)));o.bank=v.bank*(1-rise);
        const grip=1-rise;
        if(grip>.01){arms(o.bones,[.4,-.55,.75],[-.45,-.75,.3],grip);legs(o.bones,D.grip,D.shinGrip,grip);}
        if(k<.01)crouchLegs(o.bones,rise);else if(k<.7)legs(o.bones,D.tuck,D.shinTuck,1-k/.7);
        const land=bell(u,.95,1);o.z-=.08*land;crouchLegs(o.bones,Math.max(land,k<.01?rise:0));
        if(k>0&&k<1)arms(o.bones,D.out,D.out,.6*bell(k,0,1));
      }
      return o;
    },
    tagged:c=>biteVictim(c,c.u)
  }
};

/** The one bitten, at any moment `u` (the kitten rides its head, so it needs this for any u). */
function biteVictim(c,u){
  const {S,B,V_,back}=c,t=u*S,tf=Math.max(0,t-.24*S);
  const f=inOut(seg(u,.24,.3))*(1-inOut(seg(u,.78,.86)));
  const off=[.15*Math.sin(Math.PI*2*.9*tf)*f,.12*Math.sin(Math.PI*2*.6*tf+1)*f];
  const o=c.pose(V_,[B[0]+off[0],B[1]+off[1]],.04*Math.abs(Math.sin(Math.PI*2*2.6*tf))*f-.07*bell(u,.24,.34),
    back+.45*Math.sin(Math.PI*2*.55*tf)*f),Bn=o.bones;
  o.bank=.14*Math.sin(Math.PI*2*1.3*tf)*f;
  const look=inOut(seg(u,.1,.24))*(1-seg(u,.24,.3));
  Bn.head=[-.35*look+.2*f,.2*Math.sin(t*9)*f,0];Bn.spine=[.06*f,0,.1*Math.sin(Math.PI*2*1.3*tf+.5)*f];
  const startle=bell(u,.22,.32);
  if(f>.01){
    // Flailing: arms flapping out at the sides and up, out of step (short arms can't reach over a big head).
    const w=11,s1=Math.sin(t*w),s2=Math.sin(t*w+2.6),c1=Math.cos(t*w*1.3),c2=Math.cos(t*w*1.1+2);
    arm(Bn,'L',[.85,.35+.55*s1,.25+.25*c1],[.35,.9,.25*c1],f);arm(Bn,'R',[.85,.35+.55*s2,.25+.25*c2],[.35,.9,.25*c2],f);
    const st=Math.sin(Math.PI*2*1.3*tf);leg(Bn,'L',D.step,D.shinStep,.5*f*Math.max(0,st));leg(Bn,'R',D.step,D.shinStep,.5*f*Math.max(0,-st));
  }else if(startle>.01)arms(Bn,D.startle,D.startleFore,startle);
  // Gone: a rub where it bit, and a shake.
  const rub=bell(u,.84,1);if(rub>.01){arm(Bn,'R',D.rub,D.rubFore,rub);Bn.head=[.15*rub,.25*rub*Math.sin(t*20),0];}
  return o;
}

/** The tumble, both bodies from one clinch: a leap, a topple sideways, two log rolls carrying the pair along, apart, up. */
function tumble(c,isTagger){
  const {u,t,A,B,dir,move,T_,V_,toward,back}=c,id=isTagger?T_:V_,me=c.size(id);
  const endT=move.land[T_],endV=move.land[V_],C1=mix(endT,endV,.5),C0=c.fit(.25),h=.24,lying=.17;
  const travel=Math.hypot(C1[0]-C0[0],C1[1]-C0[1]),R=travel/(4*Math.PI);
  const face=isTagger?toward:back,sign=isTagger?-1:1;  // both topple to the tagger's left
  const far=Math.hypot(B[0]-A[0],B[1]-A[1])>1.05,L=far?c.fit(1):A,hit=c.fit(.42);
  let o;
  if(u<.24){
    if(isTagger){
      if(u<.14){const d=c.dash(T_,A,L,.1);o=c.pose(T_,d.p,d.lift,face);d.legs(o.bones);
        const k=inOut(seg(u,.08,.14));o.z-=.14*k;crouchLegs(o.bones,k);o.pitch=.2*k;if(k>.01)arms(o.bones,D.windup,D.windup,k);}
      else{const k=seg(u,.14,.24);o=c.pose(T_,mix(L,hit,k),.32*hop(k)+lerp(-.14,.15,k),face);o.pitch=.5*k;
        arms(o.bones,D.reach,D.hugFore);legs(o.bones,D.tuck,D.shinTuck);}
    }else{
      // It sees it coming.
      o=c.pose(V_,B,0,face);const k=inOut(seg(u,.12,.24));if(k>.01)arms(o.bones,D.startle,D.startleFore,k);o.bones.head=[-.15*k,0,0];
    }
    return o;
  }
  // The clinch: hips either side of the pair's centre along the line, chest to chest, arms round each other.
  const clinch=Bn=>{arms(Bn,D.hug,D.hugFore);Bn.head=[.35,0,0];};
  if(u<.36){
    const k=fall(seg(u,.24,.36)),start=isTagger?hit:B,to=[C0[0]+dir[0]*(isTagger?-h:h),C0[1]+dir[1]*(isTagger?-h:h)];
    o=c.pose(id,mix(start,to,k),0,face);
    const z0=c.zOf(start,id)+(isTagger?.15:0),z1=c.zOf(to,id)+lying;o.z=lerp(z0+me.hip_m,z1,k)-me.hip_m;
    o.bank=sign*Math.PI/2*k;o.pitch=(isTagger?.5:-.2)*(1-k);clinch(o.bones);
    legs(o.bones,D.tuck,D.shinTuck,k);
    return o;
  }
  if(u<.84){
    // Two turns about the pair's own long axis, rolling it along the ground like a wheel; fast, then slowing.
    const k=seg(u,.36,.84),phi=4*Math.PI*(.45*k+.55*(1-(1-k)**2));
    const C=[C0[0]+dir[0]*R*phi,C0[1]+dir[1]*R*phi],s=isTagger?-1:1;
    const hip=[C[0]+dir[0]*s*h*Math.cos(phi),C[1]+dir[1]*s*h*Math.cos(phi)];
    // A bounce each half turn, dying away: a scrap that hops along rather than sinks into the grass.
    const bounce=.22*(1-.6*k)*Math.abs(Math.sin(phi));
    const zc=c.zOf(C,id)+lying+h*Math.abs(Math.sin(phi))+bounce,z=zc-s*h*Math.sin(phi);
    o={x:hip[0],y:hip[1],z:z-me.hip_m,yaw:face,pitch:0,bank:sign*Math.PI/2,twist:phi,bones:{}};
    clinch(o.bones);
    // Bunny kicks, out of step with each other.
    const w=16,ph=isTagger?0:1.3,kick=x=>[.1,-.5+.45*Math.sin(x),.85],shin=x=>[0,-.85,-.5+.6*Math.sin(x+1)];
    leg(o.bones,'L',kick(t*w+ph),shin(t*w+ph));leg(o.bones,'R',kick(t*w+ph+Math.PI),shin(t*w+ph+Math.PI));
    o.bones['tail.1']=[0,.6*Math.sin(t*11+ph),0];
    return o;
  }
  // Apart (to .9), then up (to 1): banked back upright onto its feet where the rules want it.
  const end=isTagger?endT:endV,apart=out(seg(u,.84,.9)),up=inOut(seg(u,.88,1));
  const hipNow=mix([C1[0]+dir[0]*(isTagger?-h:h),C1[1]+dir[1]*(isTagger?-h:h)],end,apart);
  o=c.pose(id,hipNow,0,face);
  o.z=lerp(c.zOf(hipNow,id)+lying,c.zOf(end,id)+me.hip_m,up)-me.hip_m;
  o.bank=sign*Math.PI/2*(1-up);
  const Bn=o.bones,hold=1-apart;
  if(hold>.01)arms(Bn,D.hug,D.hugFore,hold);
  const push=bell(u,.86,.98);if(push>.01)arms(Bn,D.push,D.pushFore,push);
  crouchLegs(Bn,bell(u,.84,1));
  if(isTagger){const shake=bell(u,.94,1);Bn.head=[0,.28*shake*Math.sin(t*28),0];}
  else{const daze=seg(u,.9,1);Bn.head=[.1*daze,.3*daze*Math.sin(t*6),.25*daze*Math.sin(t*6+1.2)];Bn.spine=[0,0,.1*daze*Math.sin(t*6+.5)];}
  return o;
}

const tmp=new T.Quaternion(),lift=new T.Vector3(),turned=new T.Vector3();
/** Put a model's root at a pose: turned about the hips (`hip` metres up), so it rolls rather than pivots on its feet. */
export function place(object,pose,hip=.5){
  turnOf(pose,object.quaternion);
  lift.set(0,hip,0);turned.copy(lift).applyQuaternion(object.quaternion);
  object.position.set(pose.x,pose.z,-pose.y).add(lift).sub(turned);
}

/** Extra bone turns about the body's own axes (`frame`'s: +x left, +y up, +z forward), laid over the clip and undone
 * before the next frame poses the bones again: [x, y, z] turns, or {aim, w} pointing a bone (toward its first child)
 * along a body-frame direction. Independent of the rig's bone axes, and of where `frame` is turned. Parents first. */
export function createBoneLayer(root,frame=root){
  const order=[],base=new Map(),fq=new T.Quaternion(),fi=new T.Quaternion(),pq=new T.Quaternion(),bw=new T.Quaternion();
  const e=new T.Euler(),r=new T.Quaternion(),id=new T.Quaternion(),a=new T.Vector3(),b=new T.Vector3(),want=new T.Vector3();
  const seen=new Set();root.traverse(n=>{if(n.isBone&&!seen.has(n.name)){seen.add(n.name);order.push(n);}});
  // Where each bone points: at the bone after it. A forearm ends in a paw, which is a mesh (what he holds is the bone there).
  const tips=new Map(order.map(n=>{
    const paw=n.children.find(k=>/^paw\./.test(k.name)),next=n.children.find(k=>k.isBone);
    if(!paw)return [n,next?next.position:null];
    const box=new T.Box3(),m=new T.Matrix4();n.updateWorldMatrix(true,false);
    paw.traverse(o=>{if(o.isMesh){o.updateWorldMatrix(true,false);o.geometry.computeBoundingBox();box.union(o.geometry.boundingBox.clone().applyMatrix4(m.copy(n.matrixWorld).invert().multiply(o.matrixWorld)));}});
    return [n,box.isEmpty()?next?.position??null:box.getCenter(new T.Vector3())];}));
  return {
    restore(){for(const [bone,q] of base)bone.quaternion.copy(q);base.clear();},
    apply(turns){
      if(!turns)return;
      frame.getWorldQuaternion(fq);fi.copy(fq).invert();
      for(const bone of order){
        const v=turns[bone.name];if(!v)continue;
        if(v.aim){
          const tip=tips.get(bone);if(!tip||!(v.w>0))continue;
          bone.getWorldPosition(a);b.copy(tip).applyMatrix4(bone.matrixWorld);
          b.sub(a).normalize();want.fromArray(v.aim).normalize().applyQuaternion(fq);
          r.setFromUnitVectors(b,want);if(v.w<1)r.slerp(id,1-v.w);  // not slerpQuaternions(id,r,w): it copies id over r first
        }else{
          // About the body's axes, in world terms: frame · turn · frame⁻¹.
          r.setFromEuler(e.set(v[0],v[1],v[2]));r.premultiply(fq).multiply(fi);
        }
        if(!base.has(bone))base.set(bone,bone.quaternion.clone());
        bone.parent.getWorldQuaternion(pq);bone.getWorldQuaternion(bw);
        bone.quaternion.copy(pq.invert().multiply(r.multiply(bw)));
        bone.updateMatrixWorld(true);
      }
    }
  };
}
