/** Freeride presentation: the unicycle (frame, a spinning wheel that carries its cranks, pedals
 * kept level at the crank ends), the speed wing over his hips, and where his seat and paws go.
 * Presentation only: shared/activities/freeride.js owns where everything is and how fast.
 *
 * The unicycle asset tells its parts apart by material name (shared/geometry/sports/
 * build_sports.py): `wheel_*` spins, `pedal_L_*` / `pedal_R_*` are authored at their crank ends
 * with the left crank down, everything else is the frame.
 */
import * as T from '../vendor/three.module.min.js';
import {mergePrimitives} from './glb.js';
import {rotateFlightVector} from '../../../shared/activities/rotational-flight.js';

const G=9.81;

export function createFreerideRig(unicycleAsset,wingAsset,config,flightAttachment=[0,.65,0]){
  const u=config.unicycle,R=u.wheel_radius_m;
  const part=test=>{
    const merged=mergePrimitives(unicycleAsset.primitives.filter(p=>test(p.materialName??'')),'opaque');
    const mesh=new T.Mesh(merged.geometry.clone(),merged.material);mesh.castShadow=true;mesh.receiveShadow=true;return mesh;
  };
  const group=new T.Group();group.name='player_freeride';
  // The unicycle: heading, then pitch, then lean, about its ground contact.
  const body=new T.Group();body.rotation.order='YXZ';group.add(body);
  const frame=part(n=>!n.startsWith('wheel_')&&!n.startsWith('pedal_'));
  const wheel=part(n=>n.startsWith('wheel_'));wheel.geometry.translate(0,-R,0);
  const hub=new T.Group();hub.position.set(0,R,0);hub.add(wheel);
  const pedals={};
  for(const [side,sign,down] of [['L',1,-1],['R',-1,1]]){
    const mesh=part(n=>n.startsWith(`pedal_${side}_`));mesh.geometry.translate(-sign*u.pedal_offset_m,-(R+down*u.crank_m),0);
    pedals[side]={mesh,sign,phase:side==='L'?0:Math.PI};body.add(mesh);
  }
  body.add(frame,hub);
  const wingMerged=mergePrimitives(wingAsset.primitives,'opaque'),wingMesh=new T.Mesh(wingMerged.geometry,wingMerged.material);
  wingMesh.castShadow=true;wingMesh.position.set(-flightAttachment[0],-flightAttachment[1],-flightAttachment[2]);
  const wing=new T.Group();wing.rotation.order='YXZ';wing.add(wingMesh);group.add(wing);
  // When he goes down the unicycle carries on by itself, then lies where it fell.
  const loose={on:false,p:new T.Vector3(),v:new T.Vector3(),yaw:0,lean:0,side:1,spin:0};
  const v3=()=>new T.Vector3(),seat=new T.Vector3(),hips=new T.Vector3(),pedalWorld={L:new T.Vector3(),R:new T.Vector3()};
  let wheelAngle=0;const wingBasis=new T.Matrix4();
  /** pose: the freeride state plus {scale, unicycle, wing, down, hips (world, for the wing when
   * he is not seated), height(x, y) in core axes}. Returns {seat, pedals} in world space while he rides. */
  function update(dt,pose){
    const s=pose.scale??1;group.scale.setScalar(1);
    const shown=pose.unicycle&&!pose.down;
    if(pose.down&&pose.unicycle){
      if(!loose.on){
        loose.on=true;body.updateMatrixWorld(true);loose.p.copy(body.getWorldPosition(v3()));
        loose.v.set(pose.vx??0,(pose.vz??0)+1.5,-(pose.vy??0));loose.yaw=body.rotation.y;loose.lean=body.rotation.z;loose.side=Math.sign(loose.lean)||1;loose.spin=pose.wheelRate??0;
      }
      loose.v.y-=G*dt;loose.p.addScaledVector(loose.v,dt);
      const floor=pose.height?.(loose.p.x,-loose.p.z)??loose.p.y;
      if(loose.p.y<=floor){loose.p.y=floor;loose.v.y=Math.abs(loose.v.y)>1?-loose.v.y*.3:0;loose.v.x*=Math.exp(-dt*4);loose.v.z*=Math.exp(-dt*4);
        loose.lean+=(loose.side*1.45-loose.lean)*Math.min(1,dt*3);}
      loose.spin*=Math.exp(-dt*.8);wheelAngle+=loose.spin*dt;
      body.position.copy(loose.p);body.rotation.set(0,loose.yaw,loose.lean);body.scale.setScalar(s);body.visible=true;
    }else{
      loose.on=false;body.visible=shown;
      body.position.set(pose.x,pose.z,-pose.y);body.rotation.set(-(pose.pitch??0),pose.heading+Math.PI/2,pose.lean??0);body.scale.setScalar(s);
      wheelAngle=pose.wheel??wheelAngle;
    }
    hub.rotation.x=wheelAngle;
    // A unicycle is direct drive: the cranks turn with the wheel, the pedals stay level.
    for(const p of Object.values(pedals)){
      const a=wheelAngle+p.phase;p.mesh.position.set(p.sign*u.pedal_offset_m,R-Math.cos(a)*u.crank_m,-Math.sin(a)*u.crank_m);
    }
    body.updateMatrixWorld(true);
    seat.set(0,u.saddle_m+.045,-.02);body.localToWorld(seat);
    for(const [side,p] of Object.entries(pedals))pedalWorld[side].set(0,.07,-.025).add(p.mesh.position).applyMatrix4(body.matrixWorld);
    // The wing flies over his hips, banked into its turn, pitched back as it flares.
    wing.visible=!!pose.wing;
    if(wing.visible&&pose.wingRotation){
      // The rotational speed wing: where the solver has it. Mesh axes are core left, up and
      // forward; core (x, y, z) is three (x, z, -y). The group origin is the hang point.
      const q=pose.wingRotation.wing.orientation,at=pose.wingRotation.wing.position;
      const [l,u,f]=[[0,1,0],[0,0,1],[1,0,0]].map(axis=>{const v=rotateFlightVector(q,axis);return new T.Vector3(v[0],v[2],-v[1]);});
      wingBasis.makeBasis(l,u,f);wing.quaternion.setFromRotationMatrix(wingBasis);
      wing.position.set(at[0],at[2],-at[1]).addScaledVector(u,-(config.wing.canopy_height_m-flightAttachment[1]));wing.scale.setScalar(s);
    }else if(wing.visible){
      hips.copy(shown?seat:pose.hips??seat);
      wing.position.copy(hips);wing.scale.setScalar(s);
      wing.rotation.set(-(pose.flare??0)*.25-(pose.airborne?.1:0),pose.heading+Math.PI/2,(pose.bank??0)*.8);
    }
    return shown?{seat,pedals:pedalWorld}:null;
  }
  return {group,body,wing,update,get loose(){return loose.on;},
    dispose(){for(const m of [frame,wheel,wingMesh,...Object.values(pedals).map(p=>p.mesh)])m.geometry.dispose();}};
}
