/** Kuri's puppet: his clips blended, and over them everything that is not keyed: blinks, gaze, talk, hair, ears and scarf that
 * trail behind him, feet that find the slope, and rolling up into a ball. Presentation only; where he goes and why is
 * shared/npc/buddy.js. The model, its rig and its clips are shared/geometry/hedgehog.
 *
 * createHedgehog(asset,  → puppet
 *   play(name, {fade, once, rate, u})  blend to a clip; `once` holds its last pose; `u` 0..1 scrubs it instead of playing
 *   travel(speed)                      the gait for a ground speed, m/s, its feet kept to the ground
 *   say(text, {tone})                  speak a line (shared/npc/visemes.js); returns its seconds
 *   update(dt, {speed, turnRate, look, ground, camera, height_px, wet})   once a frame, after object is placed.
 *       look  {x, y, z} core metres to turn his face to, or null;  ground(x, y) → z, for his feet on a slope */
import * as T from '../vendor/three.module.min.js';
import {buildAssetMeshes} from './glb.js';
import {dressHedgehog} from './hedgehog-surface.js';
import {createGaze} from './gaze.js';
import {createBoneLayer} from './tag-moves.js';
import {createActor} from './acting.js';
import {perform} from '../../../shared/npc/visemes.js';

const GAITS=[['idle',.08],['stroll',1.05],['walk',2.5],['run',5.4],['sprint',9.9],['scurry',Infinity]];
const PROPS={pencil:['write_journal'],berry:['eat_berry']};
const MESHES={pencil:['pencil_wood'],berry:['berry_fruit','berry_leaf']};
const smooth=(a,b,x)=>{const k=Math.max(0,Math.min(1,(x-a)/(b-a)));return k*k*(3-2*k);},clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const LID=1.42,LOWER=1.02;  // how far each lid turns to close, radians
// Things that hang or flop: [bone, direction it points at rest, length, stiffness, damping, gravity]
const SPRINGS=[['ear.L',[.35,1,0],.10,210,15,0],['ear.R',[-.35,1,0],.10,210,15,0],['tail.1',[0,.1,-1],.10,150,12,0],
  ['scarf.1',[.02,-.8,-.6],.17,26,5,5],['scarf.2',[.02,-.95,-.25],.20,20,4.4,6],['scarf.3',[.02,-1,-.12],.14,16,4,6],['compass',[0,-1,0],.09,60,5,4]];

export function createHedgehog(asset,){
  const object=new T.Group();object.name='buddy_kuri';
  const model=buildAssetMeshes(asset);object.add(model);
  const dress=dressHedgehog(model,asset),u=dress.uniforms,parts=dress.parts;
  const bones={};model.traverse(n=>{if(n.isBone)bones[n.name]=n;});
  const ball=asset.extras?.ball??{centre:[0,.37,0],radius:.36};
  const mixer=new T.AnimationMixer(model),clips=Object.fromEntries(asset.animations.map(c=>[c.name,c]));
  const actions=Object.fromEntries(asset.animations.map(c=>{const a=mixer.clipAction(c);if(!c.userData.loop){a.setLoop(T.LoopOnce,1);a.clampWhenFinished=true;}return [c.name,a];}));
  const driven=Object.fromEntries(asset.animations.map(c=>[c.name,new Set(c.tracks.map(t=>t.name.slice(0,t.name.lastIndexOf('.'))))]));
  const pose=Object.values(bones).map(b=>({b,rest:[b.position.clone(),b.quaternion.clone(),b.scale.clone()],p:b.position.clone(),q:b.quaternion.clone(),s:b.scale.clone()}));
  const gaze=createGaze({head:bones.head,eyes:[bones['eye.L'],bones['eye.R']],headYaw:1.05,headPitch:.5,eyeYaw:.42,eyePitch:.30,rate:6});
  const layer=createBoneLayer(model,object),actor=createActor({energy:1.05,seed:3});
  let current=null,name=null,clock=0,scrubbed=false,rolled=0,blinkIn=2.2,blink=0,wet=0,cue=-1;
  const face={},spin=new T.Quaternion(),turn=new T.Quaternion(),X=new T.Vector3(1,0,0);
  const last=new T.Vector3(),speed=new T.Vector3(),pull=new T.Vector3(),sway=new T.Vector3(),swayV=new T.Vector3();let settled=false;
  const v=()=>new T.Vector3(),q=()=>new T.Quaternion(),A=v(),B=v(),C=v(),D=v(),Q=q(),R=q(),P=q(),I=new T.Matrix4();
  const springs=SPRINGS.map(([bone,dir,length,k,damp,g])=>({bone:bones[bone],dir:v().fromArray(dir).normalize(),length,k,damp,g,at:v(),v:v(),scarf:bone.startsWith('scarf')}));
  const api={object,model,dress,bones,clips,actions,actor,face,onCue:null,
    get clip(){return name;},get time(){return current?.time??0;},get done(){return !!current&&!clips[name].userData.loop&&current.time>=clips[name].duration-1e-3;},get speaking(){return actor.speaking;},get ball(){return rolled;},
    seconds:n=>clips[n].duration,
    play(next,{fade=.18,rate=1,at=null,again=false}={}){
      const a=actions[next];if(!a)throw new Error(`Kuri has no clip ${next}`);
      if(a!==current||again){
        const was=current,gait=n=>clips[n]?.userData.ground_speed_mps;
        a.reset();a.enabled=true;a.setEffectiveWeight(1);
        if(was&&was!==a&&gait(name)&&gait(next))a.time=was.time/clips[name].duration*clips[next].duration;  // the gaits share a beat: change feet in step
        a.play();if(was&&was!==a){if(fade){a.fadeIn(fade);was.fadeOut(fade);}else was.stop();}
        current=a;name=next;cue=-1;
      }
      a.setEffectiveTimeScale(rate);scrubbed=at!==null;a.paused=scrubbed;if(scrubbed)a.time=clamp(at,0,1)*clips[next].duration;
      return clips[next].duration/Math.max(.01,rate);
    },
    travel(mps,{sneak=false,fade=.2}={}){
      let next=sneak&&mps>.08?'sneak':GAITS.find(([,top])=>mps<top)[0];
      const i=GAITS.findIndex(g=>g[0]===next),now=GAITS.findIndex(g=>g[0]===name);
      if(Math.abs(i-now)===1&&now>=0){const edge=GAITS[Math.min(i,now)][1];if(Math.abs(mps-edge)<edge*.10)next=name;}  // no dithering between two gaits
      const g=clips[next].userData.ground_speed_mps;return api.play(next,{fade,rate:g?clamp(mps/g,.45,1.9):1});
    },
    say(text,{tone='plain',act=null}={}){const line=perform(text,{tone,act});actor.speak(line,clock);return line.seconds;},
    hear(text,{tone='plain'}={}){actor.hear(perform(text,{tone}),clock);},hush(){actor.hush();},
    /** Moved without walking there (a warp, a seat): nothing trails behind him. */
    settle(){settled=false;},
    update,dispose(){mixer.stopAllAction();mixer.uncacheRoot(model);dress.dispose();object.removeFromParent();}};

  /** The face the clips ask for, each by its share of the pose. */
  function expression(){
    for(const k in face)face[k]=0;
    let sum=0;const on=[];for(const n in actions){const a=actions[n],w=a.isScheduled()?a.getEffectiveWeight():0;if(w>.002){on.push([n,a,w]);sum+=w;}}
    for(const [n,a,w] of on){const curves=clips[n].userData.face;for(const k in curves){const c=curves[k],f=a.time*15,i=Math.min(c.length-1,Math.floor(f)),j=Math.min(c.length-1,i+1);face[k]=(face[k]??0)+(c[i]+(c[j]-c[i])*Math.min(1,f-i))*w/sum;}}
    for(const prop in PROPS){let w=0;for(const [n,,x] of on)if(PROPS[prop].includes(n))w+=x/sum;for(const m of MESHES[prop])parts[m].visible=w>.3;}
  }
  function turnWorld(bone,rotation){bone.parent.getWorldQuaternion(P).invert();bone.getWorldQuaternion(Q);bone.quaternion.copy(P.multiply(rotation).multiply(Q));bone.updateMatrixWorld(true);}
  /** Put an ankle `rise` metres higher by bending the knee the way it already bends. */
  function lift(side,rise){
    const thigh=bones['thigh.'+side],shin=bones['shin.'+side],heel=bones['heel.'+side];
    thigh.getWorldPosition(A);shin.getWorldPosition(B);heel.getWorldPosition(C);heel.getWorldQuaternion(R);const flat=R.clone();
    D.copy(C);D.y+=rise;const a=A.distanceTo(B),b=B.distanceTo(C),r=clamp(A.distanceTo(D),Math.abs(a-b)+.01,a+b-1e-4);
    const upper=B.clone().sub(A),lower=C.clone().sub(B),axis=v().crossVectors(upper,lower);if(axis.lengthSq()<1e-9)axis.set(1,0,0).applyQuaternion(object.quaternion);axis.normalize();
    turnWorld(shin,R.setFromAxisAngle(axis,Math.acos(clamp((r*r-a*a-b*b)/(2*a*b),-1,1))-upper.angleTo(lower)));
    heel.getWorldPosition(C);turnWorld(thigh,R.setFromUnitVectors(C.sub(A).normalize(),D.sub(A).normalize()));
    heel.quaternion.copy(heel.parent.getWorldQuaternion(P).invert().multiply(flat));heel.updateMatrixWorld(true);
  }
  function plant(ground){
    const x=object.position.x,z=object.position.z,base=object.position.y,rise={};
    for(const s of ['L','R']){bones['heel.'+s].getWorldPosition(A);rise[s]=clamp(ground(A.x,-A.z)-base,-.30,.35);}
    const low=Math.min(rise.L,rise.R,0);if(Math.abs(rise.L)+Math.abs(rise.R)<.004)return;
    bones.hips.position.y+=low;bones.hips.updateMatrixWorld(true);
    for(const s of ['L','R'])if(rise[s]-low>.003)lift(s,rise[s]-low);
  }
  function trail(dt){
    const steps=Math.min(3,Math.ceil(dt/.012)),h=dt/steps;
    for(const s of springs){
      const b=s.bone;b.updateWorldMatrix(true,false);A.setFromMatrixPosition(b.matrixWorld);b.getWorldQuaternion(Q);
      D.copy(s.dir).applyQuaternion(Q);B.copy(A).addScaledVector(D,s.length);
      if(!settled||s.at.distanceToSquared(B)>1){s.at.copy(B);s.v.set(0,0,0);}
      for(let i=0;i<steps;i++){
        C.subVectors(B,s.at).multiplyScalar(s.k).addScaledVector(s.v,-s.damp);C.y-=s.g;
        s.v.addScaledVector(C,h);s.at.addScaledVector(s.v,h);
      }
      if(s.scarf){  // it lies on his back, never in it
        I.copy(bones.chest.matrixWorld).invert();C.copy(s.at).applyMatrix4(I);D.set(C.x/.31,(C.y+.22)/.52,C.z/.315);const d=D.length();
        if(d<1&&d>.01){C.set(C.x/d,(C.y+.22)/d-.22,C.z/d);s.at.copy(C.applyMatrix4(bones.chest.matrixWorld));}
      }
      C.subVectors(s.at,A).normalize();D.copy(s.dir).applyQuaternion(Q);s.at.copy(A).addScaledVector(C,s.length);
      turnWorld(b,R.setFromUnitVectors(D,C));
    }
  }
  function update(dt,{speed:mps=0,look:target=null,facing=null,ground=null,camera=null,height_px=900,wet:soaked=0}={}){
    clock+=dt;
    gaze.restore();layer.restore();
    for(const s of pose){s.b.position.copy(s.p);s.b.quaternion.copy(s.q);s.b.scale.copy(s.s);}
    const before=current?.time??0;mixer.update(dt);
    // A bone that no clip now playing moves goes back to its rest (the journal to its pouch).
    const playing=Object.keys(actions).filter(n=>actions[n].isScheduled());
    for(const s of pose)if(!playing.some(n=>driven[n].has(s.b.name)||driven[n].has(s.b.uuid))){s.b.position.copy(s.rest[0]);s.b.quaternion.copy(s.rest[1]);s.b.scale.copy(s.rest[2]);}
    for(const s of pose){s.p.copy(s.b.position);s.q.copy(s.b.quaternion);s.s.copy(s.b.scale);}
    if(current&&!scrubbed)for(const e of clips[name].userData.events){const t=current.time;if(t>=before?e.time>before&&e.time<=t||before===0&&e.time===0&&cue<0:e.time>before||e.time<=t)api.onCue?.(e.name,name);}cue=1;
    expression();
    object.updateMatrixWorld(true);
    // Up on the slope, then what he looks at and says.
    const upright=rolled<.05;if(ground&&upright)plant(ground);
    const acted=actor.update(clock,dt);if(acted)layer.apply(acted.bones);
    if(upright)gaze.apply(target,facing??object.rotation.y-Math.PI/2,dt);
    if(acted)for(const s of ['L','R']){const [f,o]=acted.ears[s],e=bones['ear.'+s];e.quaternion.premultiply(R.setFromEuler(new T.Euler(f*1.3,0,(s==='L'?-1:1)*o*1.2)));}
    // Blinks come in ones and twos.
    blinkIn-=dt;if(blinkIn<0){blink=.17;blinkIn=Math.random()<.2?.28:1.8+Math.random()*3.8;}blink=Math.max(0,blink-dt);
    const shut=blink>0?Math.sin(Math.PI*Math.min(1,blink/.17))**.6:0;
    const f=n=>face[n]??0,af=n=>acted?.face[n]??0;
    const lid=clamp(Math.max(f('lid')+(acted?.lid??0)*1.6,shut),-.35,1),lower=clamp(Math.max(f('lower')+(acted?.lower??0)*1.6,smooth(.45,1,lid)),0,1);
    // Shut with a smile, his eyes meet high and make two happy arcs; shut asleep they meet low.
    const joy=.74*smooth(.25,.7,Math.max(f('smileL'),af('smileL')))*smooth(.6,1,lid);
    for(const s of ['L','R']){bones['lid.'+s].rotation.x=LID*lid-joy;bones['lid_lower.'+s].rotation.x=-LOWER*lower-joy;
      if(face.lookx||face.looky)bones['eye.'+s].quaternion.premultiply(R.setFromEuler(new T.Euler(-.30*f('looky'),.40*f('lookx'),0)));}
    for(const n of ['open','wide','round','tongue','smileL','smileR','frown','brow','browL','knit'])dress.setFace(n,n.startsWith('smile')?Math.max(f(n)*(acted?.6:1),af(n)):clamp(f(n)+af(n),0,1.15));
    dress.setFace('puff',f('puff'));dress.setFace('sniff',f('sniff'));
    u.uPupil.value=clamp(f('pupil')+af('pupil')*.6,-1,1);u.uBlush.value=.75+.25*f('blush');u.uBristle.value=f('bristle');u.uShiver.value=f('shiver');
    wet+=((soaked?1:0)-wet)*(1-Math.exp(-dt*(soaked?8:.12)));u.uWet.value=wet;
    // The ball.
    rolled=clamp(f('ball'),0,1);
    const k=smooth(0,.5,rolled),body=1-smooth(.08,.62,rolled)*.98,rollingBall=rolled>.02;
    for(const n of ['ball_fur','ball_fur.fur'])parts[n].visible=rollingBall;
    const hidden=rolled>.985;for(const n in parts)if(!/^ball_/.test(n)&&!Object.values(MESHES).some(m=>m.includes(n))&&(hidden||parts[n].userData.balled)){parts[n].visible=!hidden;parts[n].userData.balled=hidden;}
    if(rollingBall){
      if(mps)spin.premultiply(turn.setFromAxisAngle(X,mps*dt/ball.radius));
      bones.ball.quaternion.copy(spin);bones.ball.position.fromArray(ball.centre);bones.ball.scale.setScalar(Math.max(.05,k*(1+.05*Math.sin(k*Math.PI))));
      bones.hips.scale.setScalar(Math.max(.02,body));bones.hips.position.lerp(A.fromArray(ball.centre),1-body);
    }else{bones.ball.scale.setScalar(.01);spin.identity();}
    // What trails: hair by how his speed changes, ears, tail and scarf each by where they were.
    if(dt>0){
      if(!settled){last.copy(object.position);speed.set(0,0,0);sway.set(0,0,0);swayV.set(0,0,0);}
      A.subVectors(object.position,last).divideScalar(dt);if(A.length()>45)A.copy(speed);
      pull.subVectors(A,speed).multiplyScalar(1-Math.exp(-dt*18));speed.add(pull);last.copy(object.position);
      B.copy(speed).multiplyScalar(-.045).applyQuaternion(R.copy(object.quaternion).invert());B.clampLength(0,.8);
      swayV.addScaledVector(C.subVectors(B,sway),dt*120).multiplyScalar(Math.exp(-dt*13));sway.addScaledVector(swayV,dt);u.uSway.value.copy(sway);
      object.updateMatrixWorld(true);if(rolled<.9)trail(dt);settled=true;
    }
    for(const s of ['L','R'])bones['ear.'+s].quaternion.slerp(P.identity(),.55);  // stuffed ears are stiff: they lean, never fold into his head
    u.uNeedle.value=-object.rotation.y;
    if(camera){
      u.uPixel.value=2*Math.tan(camera.fov*Math.PI/360)/height_px;
      const tall=1.6/(Math.max(.3,camera.position.distanceTo(object.position))*u.uPixel.value);  // how many pixels high he stands
      dress.detail(tall>620?1:tall>430?.56:tall>200?.45:.34);  // nine layers close up, four at play distance: side by side they look the same
    }
  }
  api.play('idle',{fade:0});
  return api;
}
