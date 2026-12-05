/** Head and eyes turned toward a point, on top of whatever the animation posed: the head takes the turn up to its
 * limits and the eyes take what is left, so a face meets a gaze it cannot turn fully toward. Presentation only.
 *
 * createGaze({head, eyes, headYaw, headPitch, eyeYaw, eyePitch, rate}) → {apply(target, facing, dt), restore()}
 *   target  {x, y, z} in the core world frame (x east, y north, z up), or null to look ahead
 *   facing  the body's heading in that frame (radians from east, counter-clockwise)
 * Call restore() before the mixer poses the bones again; apply() after it. Turns are made in world terms (about up,
 * then about the body's own left), so they hold for any rig's bone axes. */
import * as T from '../vendor/three.module.min.js';

const UP=new T.Vector3(0,1,0),axis=new T.Vector3(),q=new T.Quaternion(),turnQ=new T.Quaternion(),parentQ=new T.Quaternion(),worldQ=new T.Quaternion(),at=new T.Vector3();
const clamp=(v,m)=>Math.max(-m,Math.min(m,v));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));

/** Turn `bone` about world up by `yaw`, then about the body's left at `facing + yaw` by `pitch` (positive: up). */
export function turnBone(bone,yaw,pitch,facing){
  axis.set(Math.cos(facing+yaw+Math.PI/2),0,-Math.sin(facing+yaw+Math.PI/2));
  bone.parent.getWorldQuaternion(parentQ);bone.getWorldQuaternion(worldQ);
  q.setFromAxisAngle(axis,-pitch).multiply(turnQ.setFromAxisAngle(UP,yaw)).multiply(worldQ);
  bone.quaternion.copy(parentQ.invert().multiply(q));
}

/** [yaw off `facing`, pitch] from `bone` to a core-frame target. */
export function aimFrom(bone,target,facing){
  bone.getWorldPosition(at);
  const dx=target.x-at.x,dy=target.y+at.z;
  return [wrap(Math.atan2(dy,dx)-facing),Math.atan2(target.z-at.y,Math.hypot(dx,dy))];
}

export function createGaze({head,eyes=[],headYaw=1.1,headPitch=.45,eyeYaw=.35,eyePitch=.25,rate=7}){
  let yaw=0,pitch=0,eyeY=0,eyeP=0;
  const base=new Map();
  return {
    get yaw(){return yaw;},get pitch(){return pitch;},
    restore(){for(const [bone,rest] of base)bone.quaternion.copy(rest);base.clear();},
    apply(target,facing,dt){
      if(!head)return;
      let wantYaw=0,wantPitch=0,restYaw=0,restPitch=0;
      if(target){
        head.updateWorldMatrix(true,false);
        const [off,up]=aimFrom(head,target,facing);
        // Past a shoulder, it looks ahead rather than wringing its neck.
        if(Math.abs(off)<headYaw*1.5){wantYaw=clamp(off,headYaw);wantPitch=clamp(up,headPitch);restYaw=clamp(off-wantYaw,eyeYaw);restPitch=clamp(up-wantPitch,eyePitch);}
      }
      const k=1-Math.exp(-dt*rate),ke=1-Math.exp(-dt*rate*2.5);  // eyes are quicker than the head
      yaw+=(wantYaw-yaw)*k;pitch+=(wantPitch-pitch)*k;eyeY+=(restYaw-eyeY)*ke;eyeP+=(restPitch-eyeP)*ke;
      if(Math.abs(yaw)+Math.abs(pitch)+Math.abs(eyeY)+Math.abs(eyeP)<.002)return;
      for(const bone of [head,...eyes])if(!base.has(bone))base.set(bone,bone.quaternion.clone());
      turnBone(head,yaw,pitch,facing);
      if(!eyes.length||Math.abs(eyeY)+Math.abs(eyeP)<.002)return;
      head.updateMatrixWorld(true);
      for(const eye of eyes)turnBone(eye,eyeY,eyeP,facing+yaw);
    }
  };
}

/** The skeleton's joint called `name` (meshes can share a joint's name). */
export const boneNamed=(root,name)=>{let found=null;root.traverse(n=>{if(!found&&n.isBone&&n.name===name)found=n;});return found;};
