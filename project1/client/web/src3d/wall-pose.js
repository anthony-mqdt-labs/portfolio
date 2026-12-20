/** How he holds rock: laid over the climbing clips each frame while the core (shared/activities/wall.js) has him on a
 * face, leaping across it or hanging from a lip. His paws are put on the rock by two-bone reach and stay where they were
 * put while his body moves, then swing to the next place one at a time, so he climbs hand over hand and never slides.
 * A leap gathers (a crouch toward the rock), springs (the trailing limbs stretched), and catches with both hands on the
 * hold, his weight dropping onto his arms and settling. In a vault one paw is planted on the stone's crest as he goes over,
 * his body low and tipped over that arm, legs swung out to the other side. Presentation only.
 */
import * as T from '../vendor/three.module.min.js';
const V=()=>new T.Vector3(),Q=()=>new T.Quaternion(),ease=t=>t*t*(3-2*t),clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const SWING_S=.17;          // a paw's move from one place to the next
const TUCK_M=.2;            // how much higher than the clip his feet are held through a vault
const HANG_M=.32;           // how far behind the rope his body hangs
const ARM_PAW_M=.2;         // forearm bone to the middle of the paw (the katana's grip sits there)

/** How far through a leap each part of it is: {gather, stretch, reach} 0..1 for progress k. */
export function leapPose(k){
  return {gather:ease(clamp(1-Math.abs(k-.06)/.16)),stretch:ease(clamp((k-.08)/.2))*(1-ease(clamp((k-.62)/.3))),reach:ease(clamp((k-.16)/.34))};
}

/** How much of his weight is on the planted paw at progress k of a vault whose crest lies at `at` (0..1 along it). */
export function plantPose(k,at){const p=clamp(at,.3,.7);return ease(clamp(k<p?1-(p-k)/.3:1-(k-p)/.2));}

/** `turnWorld(bone, rotation)` and `reachFoot(leg, ankleTarget)` are character.js's; `keep(bone)` remembers a bone's clip
 * rotation to be put back before the next frame's mixer. */
export function createWallPose(model,{turnWorld,reachFoot,keep,legs}){
  const arms=['L','R'].map(side=>({side,sign:side==='L'?1:-1,upper:model.getObjectByName('upper_arm.'+side),fore:model.getObjectByName('forearm.'+side)})).filter(a=>a.upper&&a.fore);
  const ready=arms.length===2&&legs.length===2;
  const paws=[...arms.map((a,i)=>({limb:a,arm:true,turn:i})),...legs.map((l,i)=>({limb:l,arm:false,sign:i?-1:1,turn:1-i}))].map(p=>({...p,at:null,from:V(),to:V(),t:1}));
  let on=0,hold=0,phase=null,lean=0,drop=0,dropV=0,lastSwing=1;
  /** Put an arm's paw on a world point, elbow out and down. */
  function reachHand(arm,target,weight){
    keep(arm.upper);keep(arm.fore);
    const s=arm.upper.getWorldPosition(V()),e=arm.fore.getWorldPosition(V()),h=arm.fore.localToWorld(V().set(0,ARM_PAW_M,0)),goal=h.clone().lerp(target,weight);
    const u=e.clone().sub(s),f=h.clone().sub(e),a=u.length(),b=f.length(),reach=clamp(goal.distanceTo(s),Math.abs(a-b)+.01,a+b-.004);
    // Point the arm at the goal, then open or close the elbow in a plane that carries it out and down.
    const dir=goal.clone().sub(s).normalize(),side=V().set(arm.sign,0,0).transformDirection(model.matrixWorld),pole=side.multiplyScalar(.9).add(V().set(0,-.6,0));
    pole.addScaledVector(dir,-pole.dot(dir)).normalize();
    const c=clamp((a*a+reach*reach-b*b)/(2*a*reach),-1,1),elbow=s.clone().addScaledVector(dir,a*c).addScaledVector(pole,a*Math.sqrt(1-c*c)),hand=s.clone().addScaledVector(dir,reach);
    turnWorld(arm.upper,Q().setFromUnitVectors(u.normalize(),elbow.clone().sub(s).normalize()));
    const e2=arm.fore.getWorldPosition(V()),h2=arm.fore.localToWorld(V().set(0,ARM_PAW_M,0));
    turnWorld(arm.fore,Q().setFromUnitVectors(h2.sub(e2).normalize(),hand.sub(e2).normalize()));
  }
  /** `wall` is the core's state on the wall, or null; `height(x, y)` the rock's. Moves `model` a little and poses its limbs. */
  return {ready,
    get paws(){return paws.map(p=>p.at&&p.at.clone());},
    update(dt,wall,{height,holds}={}){
      if(ready&&wall?.mode==='swing'){
        // Hanging from a rope: his whole body in line with it, one paw over the other, knees coming up as he swings forward.
        const d=wall.ropeDir,up=V().set(-d[0],-d[2],d[1]).applyQuaternion(model.parent.getWorldQuaternion(Q()).invert()),h=wall.hand,at=o=>V().set(h[0]-d[0]*o,h[2]-d[2]*o,-(h[1]-d[1]*o));
        on=wall.fly?clamp(on-dt/.1):clamp(on+dt/.1);model.rotation.x+=Math.atan2(up.z,up.y)*on;model.rotation.z-=up.x*on;
        const ahead=clamp((wall.vx*Math.cos(wall.heading)+wall.vy*Math.sin(wall.heading))/9,-1,1);// He hangs behind the rope, his arms round it, and pivots at his paws, not his feet.
        model.rotation.x-=ahead*.18*on;model.position.z+=(ahead*.18*1.2-HANG_M)*on;model.updateWorldMatrix(true,true);
        // In the air between ropes he reaches for the next.
        // What he reached he has hold of: the grip carries over the catch.
        const reach=hold=wall.fly?Math.max(hold-dt/.12,ease(clamp((wall.flyTime/wall.fly.time-.45)/.4))):clamp(hold+dt/.1),next=wall.fly&&wall.fly.to;
        arms.forEach((arm,i)=>reachHand(arm,next?V().set(next[0],next[2]-(i?.18:0),-next[1]):at(i?-.18:0),reach));
        if(!wall.fly)for(const leg of legs)reachFoot(leg,leg.heel.getWorldPosition(V()).add(V().set(Math.cos(wall.heading),.35,-Math.sin(wall.heading)).multiplyScalar(.22*Math.max(0,ahead)*on)));
        for(const p of paws)p.at=null;phase=null;drop=dropV=lean=0;return;
      }
      if(ready&&wall?.mode==='toward-rope'){
        // In the air toward a rope: both paws go out to where he will take it.
        const r=wall.rope,z=Math.min(r.z-.3,Math.max(r.z-r.len+.2,wall.z+1.3));hold=Math.max(hold-dt/.15,ease(wall.near));
        if(hold>.01)arms.forEach((arm,i)=>reachHand(arm,V().set(r.x,z-(i?.18:0),-r.y),hold));
        for(const p of paws)p.at=null;phase=null;on=drop=dropV=lean=0;return;
      }
      hold=0;
      if(ready&&wall?.wallPhase==='vault'&&wall.vaultAt){
        const a=wall.leapFrom,b=wall.leapTo,c=wall.vaultAt,far=Math.hypot(b[0]-a[0],b[1]-a[1])||1,w=plantPose(wall.jumpProgress??0,Math.hypot(c[0]-a[0],c[1]-a[1])/far);
        // His left paw, a little to that side of his line (wallN points back the way he came).
        const left=[wall.wallN[1],-wall.wallN[0]],low=wall.vaultOn?.08:.16;
        model.position.y-=low*w;model.rotation.z-=(wall.vaultOn?.12:.5)*w;model.rotation.x+=.35*w;model.updateWorldMatrix(true,true);
        const paw=V().set(c[0]+left[0]*.28,c[2]+.04,-(c[1]+left[1]*.28));if(w>.02)reachHand(arms[0],paw,w);
        // Legs held tucked clear of the stone's far shoulder until just before he lands.
        const k=wall.jumpProgress??0,tuck=wall.vaultOn?0:TUCK_M*ease(clamp(k/.25))*ease(clamp((1-k)/.1));
        if(tuck>.005)for(const leg of legs)reachFoot(leg,leg.heel.getWorldPosition(V()).add(V().set(0,tuck,0)));
        for(const p of paws)p.at=null;phase=null;on=drop=dropV=lean=0;return;
      }
      const active=ready&&!!wall&&['face','leap','hang'].includes(wall.wallPhase);
      on=clamp(on+(active?dt/.12:-dt/.15));
      if(!active){for(const p of paws)p.at=null;phase=null;drop=dropV=lean=0;return;}
      const n=wall.wallN,t=[-n[1],n[0]],hang=wall.wallPhase==='hang',leaping=wall.wallPhase==='leap';
      const landed=phase==='leap'&&!leaping;phase=wall.wallPhase;
      // Body: sinks into the gather, and drops onto the arms at the catch on a quick, damped spring.
      if(landed)dropV=-1.5;
      dropV+=(-drop*260-dropV*22)*dt;drop+=dropV*dt;
      const k=leaping?clamp(wall.jumpProgress??0):0,pose=leapPose(k),a=wall.leapFrom,b=wall.leapTo;
      const across=leaping&&a&&b?((b[0]-a[0])*t[0]+(b[1]-a[1])*t[1])/Math.max(1,Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])):0;
      lean+=((leaping?across*.55*Math.sin(Math.PI*k):0)-lean)*(1-Math.exp(-dt*14));
      model.rotation.z-=lean;model.position.y+=drop-.13*pose.gather;model.updateWorldMatrix(true,true);
      // Where a paw belongs against the rock: `side` along the face, `up` from his feet.
      const onRock=(side,up)=>{
        let x=wall.x+t[0]*side,y=wall.y+t[1]*side;const z=wall.z+up;
        if(!height)return V().set(x-n[0]*.42,z,-(y-n[1]*.42));
        for(let d=0;d<1.3;d+=.06){const px=x-n[0]*d,py=y-n[1]*d;if(height(px,py)>=z){x=px;y=py;break;}if(d>1.2){x-=n[0]*.45;y-=n[1]*.45;}}
        return V().set(x+n[0]*.05,z,-(y+n[1]*.05));
      };
      const swings=paws.filter(p=>p.t<1).length,pace=wall.wallSpeed??0,along=wall.stride??[0,0];
      for(const p of paws){
        const sign=p.arm?p.limb.sign:p.sign;let want;
        if(p.arm){
          if(leaping&&b){const m=wall.leapN??n,mt=[-m[1],m[0]];want=V().set(b[0]-mt[0]*sign*.15-m[0]*.4,b[2]+1.26,-(b[1]-mt[1]*sign*.15-m[1]*.4));}
          else if(hang)want=V().set(wall.x-t[0]*sign*.19-n[0]*.4,wall.lipZ+.03,-(wall.y-t[1]*sign*.19-n[1]*.4));
          else{
            // On a hold when one is under his hands, both paws share it; otherwise spread on the open rock, led by where he is going.
            const hold=holds?.(wall.x-n[0]*.43,wall.y-n[1]*.43,wall.z+1.26,.5)?.[0];
            want=hold?V().set(hold.x-t[0]*sign*.13+n[0]*.1,hold.z+.03,-(hold.y-t[1]*sign*.13+n[1]*.1)):onRock(-sign*.24+along[0]*.16,1.2+along[1]*.16);
          }
        }else if(hang){const sway=Math.sin(wall.wallTime*2.1+sign)*.02;want=onRock(-sign*.12+sway,.34+(sign>0?.1:0));}
        else want=onRock(-sign*.17+along[0]*.12,.3+(sign>0?.1:0)+along[1]*.1);
        if(!p.at){p.at=want.clone();p.t=1;}
        if(leaping){
          // The near hand lets go first; feet push until the spring, trail, then come up under him.
          const w=p.arm?pose.reach:ease(clamp((k-.55)/.45));
          if(p.leapBase===undefined||k<.04)p.leapBase=p.at.clone();
          const trail=p.arm?V():V().set(0,-.22*pose.stretch,0).addScaledVector(V().set(n[0],0,-n[1]),.12*pose.stretch);
          const goal=p.arm?want:onRock(-sign*.17,.3+(sign>0?.1:0)),hipsMove=V().set(wall.x-(a?.[0]??wall.x),wall.z-(a?.[2]??wall.z),-(wall.y-(a?.[1]??wall.y)));
          p.at.copy(p.leapBase).addScaledVector(hipsMove,p.arm?pose.stretch:ease(clamp((k-.1)/.2))).add(trail).lerp(goal,w);p.t=1;continue;
        }
        delete p.leapBase;
        if(p.t<1){p.t=Math.min(1,p.t+dt/(SWING_S/Math.max(1,pace/2)));p.to.copy(want);p.at.lerpVectors(p.from,p.to,ease(p.t));const lift=Math.sin(Math.PI*p.t)*.07;p.at.x+=n[0]*lift;p.at.z-=n[1]*lift;p.at.y+=p.arm&&hang?lift*.6:0;}
        else if(p.at.distanceTo(want)>(p.arm?.16:.13)&&(swings<2&&p.turn!==lastSwing||p.at.distanceTo(want)>.42)){p.from.copy(p.at);p.t=0;lastSwing=p.turn;}
      }
      for(const p of paws)if(p.arm)reachHand(p.limb,p.at,on);
      else{const ankle=p.limb.heel.getWorldPosition(V());reachFoot(p.limb,ankle.lerp(p.at,on*(hang?.75:1)));}
    }};
}
