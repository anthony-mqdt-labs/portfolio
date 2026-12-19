/** Cat Ronin's ice skates and how he skates in them (S2 D2). Presentation only: skate.json and moves.js own where he
 * is and how fast. A boot and blade ride each foot bone; the stride says where each ankle goes in his own frame
 * (+x his left, +y up, +z forward) and character.js reaches for it as it does for a pedal.
 */
import * as T from '../vendor/three.module.min.js';
import {toonMaterial} from './style.js';
import {createPens,joinSet,box,tube,ball,RED,CREAM,DARK} from './festival-pen.js';

export const BLADE_M=.075;                // ice to the sole
const ANKLE=[.15,.075,.01],CROUCH=.14;    // his ankle standing (the left one), and how far his hips sink to skate
const mix=(a,b,t)=>a+(b-a)*t,ease=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};

/** One stride at `phase` (0..1, the left foot's push in its first half), `push` 1 striding, 0 coasting on both blades.
 * {L, R}: ankle {x, y, z} over the ice and `yaw`, toes out; `sway`: how far his hips lean over the gliding foot. */
export function skateStride(phase,push=1){
  const foot=(side,u)=>{
    // Pushed out and back along the ice to .5, lifted round behind and set down under him by .78, then it carries him.
    const out=ease(.06,.5,u)*(1-ease(.52,.78,u)),lift=Math.sin(Math.PI*ease(.5,.8,u));
    const x=ANKLE[0]-.04+.2*out,z=ANKLE[2]+.06-.3*out,coast=side*.045;
    return {x:side*mix(ANKLE[0]-.01,x,push),y:BLADE_M+ANKLE[1]+.09*lift*push,z:mix(ANKLE[2]+coast,z,push),yaw:side*push*.6*out};
  };
  const u=((phase%1)+1)%1;
  return {L:foot(1,u),R:foot(-1,(u+.5)%1),sway:-.06*push*Math.sin(2*Math.PI*(u-.04))};
}

function skate(side,material){
  const {pen,sets}=createPens([]),put=pen({at:[0,0,0]}),x=side*.152;
  // The boot closes round his paw (.18 x .11 x .25 m), with a fleece cuff at the ankle and laces down the front.
  put('clean',ball(1,14),RED,[x,.058,.045],[0,0,0],[.102,.068,.14]);
  put('clean',tube(.074,.084,.1,12),RED,[x,.12,-.005]);
  put('clean',new T.TorusGeometry(.076,.022,6,14).rotateX(Math.PI/2),CREAM,[x,.17,-.005]);
  put('clean',ball(1,10),'#27324a',[x,.195,.005],[.35,0,0],[.072,.1,.078]);  // a thick sock, seen where a bent knee draws the trouser leg off the boot
  for(let i=0;i<3;i++)put('clean',box(.075-.008*i,.011,.016),CREAM,[x,.126-.008*i,.07+.026*i],[.5,0,0]);
  put('clean',box(.115,.02,.25),DARK,[x,-.002,.045]);
  // Two stanchions and a blade longer than the sole, its toe turned up.
  for(const z of [-.04,.12])put('clean',box(.03,.04,.05),'#8f9ca8',[x,-.028,z]);
  put('clean',box(.02,.032,.33),'#dce6ee',[x,-BLADE_M+.016,.045]);
  put('clean',box(.02,.03,.065),'#dce6ee',[x,-BLADE_M+.034,.228],[-.75,0,0]);
  const mesh=new T.Mesh(joinSet(sets.clean),material);mesh.name=`skate.${side>0?'L':'R'}`;mesh.castShadow=true;mesh.visible=false;return mesh;
}

export function createSkates(character){
  const material=toonMaterial({vertexColors:true}),meshes=[];
  // Fitted to his paws as he stands, then carried by the foot bones.
  character.update(0,'idle',0);character.object.updateMatrixWorld(true);
  for(const [name,side] of [['foot.L',1],['foot.R',-1]]){
    const bone=character.model.getObjectByName(name),mesh=skate(side,material);if(!bone)throw new Error(`Ronin is missing ${name} for his skates`);
    mesh.applyMatrix4(bone.matrixWorld.clone().invert().multiply(character.object.matrixWorld));bone.add(mesh);meshes.push(mesh);
  }
  let phase=0,push=0;const pedals={L:new T.Vector3(),R:new T.Vector3()},off=new T.Vector3();
  return {
    meshes,
    /** Skates on or off; returns how far they lift him off the ice. */
    wear(on,scale=1){for(const m of meshes)m.visible=on;if(!on)phase=push=0;return on?BLADE_M*scale:0;},
    /** Place him and his ankles for this frame, his body standing at `object` on the ice. Returns character.update's context. */
    stride(dt,{speed,pushing,scale=1}){
      push+=((pushing?1:0)-push)*(1-Math.exp(-dt*5));phase=(phase+dt*(.6+.05*speed))%1;
      const object=character.object,s=skateStride(phase,push),swing=Math.cos(2*Math.PI*(phase-.42))*push;
      object.updateMatrixWorld(true);
      for(const k of ['L','R'])pedals[k].set(s[k].x,s[k].y,s[k].z).multiplyScalar(scale).applyQuaternion(object.quaternion).add(object.position);
      object.position.add(off.set(s.sway,BLADE_M-CROUCH,-.03).multiplyScalar(scale).applyQuaternion(object.quaternion));
      // Chest down over the gliding knee, each arm swinging forward as its own leg goes back.
      character.pose?.({spine:[mix(.2,.48,push),.3*swing,-1.2*s.sway],head:[-mix(.12,.36,push),-.22*swing,0],
        'upper_arm.L':{aim:[.6,-.7,-.15+1.1*swing],w:.9},'upper_arm.R':{aim:[-.6,-.7,-.15-1.1*swing],w:.9}});
      return {grounded:true,pedals,pedalYaw:{L:s.L.yaw,R:s.R.yaw}};
    },
  };
}
