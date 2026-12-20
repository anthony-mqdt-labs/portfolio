/** Ropes to swing on (shared/activities/swing.js), tied to the forest's own limbs in lines of three or four, so he can cross a grove from
 * rope to rope. Each hangs to his reach over the ground, its end bound in the orange of the climbing holds' lichen: the same sign,
 * here is something to take hold of. Presentation, and the list the rules read. Two draw calls for all of them.
 */
import * as T from '../vendor/three.module.min.js';
import {toonMaterial} from './style.js';
/** The knots [x, y, z] (core metres), line by line, found by client/web/tools/find-rope-lines.cjs in the placed forest. */
export const ROPE_LINES=[[[-517.73, -1695.02, 62.64], [-513.36, -1689.33, 61.89], [-510.36, -1679.82, 63.46], [-501.88, -1669.99, 61.34]],
 [[92.76, -1193.95, 54.98], [97.02, -1188.4, 54.24], [101.12, -1176.49, 54.91], [105.46, -1170.83, 54.16]],
 [[-1449.14, 935.74, 157.42], [-1437.21, 937.23, 160.17], [-1426.51, 943.93, 162.89], [-1422.25, 949.49, 162.16]],
 [[-1733.11, 1009.53, 132.76], [-1732.5, 1019.46, 134.89], [-1728.32, 1027.08, 133.91], [-1727.29, 1039.93, 133.2]],
 [[-447.52, 1559.34, 265.22], [-443.1, 1565.11, 264.45], [-441.43, 1572.45, 266.9], [-437.24, 1577.91, 266.18]],
 [[-210.19, 1759.21, 313.06], [-205.98, 1764.7, 312.33], [-203.62, 1776.6, 314.61], [-199.21, 1782.35, 313.84]],
 [[-135.01, -1899.46, 51.2], [-130.63, -1893.75, 50.44], [-127.52, -1884.34, 52.03]],
 [[-1323.63, -1810.35, 60.02], [-1319.6, -1805.09, 59.32], [-1314.1, -1800.3, 60.81]],
 [[1051.77, -1741.34, 49.9], [1058.42, -1731.7, 51.49], [1062.45, -1726.45, 50.8]],
 [[1710.25, -1743.58, 45.61], [1718.63, -1734.17, 48.85], [1723.4, -1726.17, 47.87]],
 [[-800, -1732.27, 61.85], [-795.8, -1726.79, 61.12], [-790.63, -1716.36, 61.67]],
 [[1534.24, -1589.28, 45.1], [1538.42, -1583.83, 44.38], [1541.63, -1574.3, 43]],
 [[1367.63, -1523.9, 44.18], [1360, -1514.68, 43.77], [1349.64, -1508.46, 43.09]],
 [[-1593.23, -1494.23, 57.42], [-1588.48, -1484.18, 59.77], [-1584.45, -1478.92, 59.07]]];
/** The river gorge above the footbridge, 34 m across and 13 m deep: two redwoods half torn out at its rims lean over the water, each holding
 * two ropes. They stand to one side of the way across and lean in over it, so his run-up and his landing are clear. `x, y` is mid-gorge
 * and he crosses toward +x; `height` is the ground. Returns their placement records (moraine.js's deadfall) and the ropes. */
export const GORGE={x:-332,y:1132,half:17};
// Each leans as steeply as puts its first knot KNOT_UP over its own rim: above his hands at the top of a full jump.
const KNOT_UP=6.3,SIZE=1.1,TURN=36*Math.PI/180,SET=[-4.5,5.9],KNOTS=[10,18.7];  // degrees up; round; base behind and beside the rim; metres out along the ground
export function gorgeCrossing(height,{x,y,half}=GORGE){
  const logs=[],ropes=[];
  for(const e of [1,-1]){ // the near tree, then the far one, its mirror
    const bx=x-e*(half-SET[0]),by=y+SET[1],base=height(bx,by)-.25,dir=[e*Math.cos(TURN),-Math.sin(TURN)],rim=height(x-e*(half+1),y),tan=(rim+KNOT_UP-base)/KNOTS[0],lean=Math.atan(tan);
    logs.push({asset:'deadfall/fallen_redwood.glb',position_m:[bx,by,base],yaw_deg:Math.atan2(dir[1],dir[0])*180/Math.PI,pitch_deg:lean*180/Math.PI,leaning:true,scale:[SIZE,SIZE,SIZE],tint:[.95,.93,.9],deadfall:true});
    // The rims are rounded and he jumps from below their top, so the ropes hang a little past it.
    const pair=KNOTS.map(k=>{const r=SIZE*1.3*(1-.5*k/Math.cos(lean)/(22*SIZE)),z=base+k*tan-r*.05;return {x:bx+dir[0]*k,y:by+dir[1]*k,z,len:z-rim+.6};});
    ropes.push(...(e>0?pair:pair.reverse()));
  }
  return {logs,ropes:ropes.map((r,i)=>({id:`g.${i}`,...r,...(i?{}:{run:[1,0]})}))};
}
/** What a rope sounds like, from one frame's state to the next: names for the cue player (audio.js). He takes hold (`rope_grab`), the rope
 * creaks as his weight comes through the bottom of the swing (`rope_creak`), and he goes (`rope_go`). */
export function createRopeCues(){
  let held=null,vz=0;
  return state=>{
    const s=state?.mode==='swing'&&!state.fly?state:null,out=[];
    if(held!==null&&s?.rope.id!==held)out.push('rope_go');
    if(s&&s.rope.id!==held){out.push('rope_grab');vz=0;}
    else if(s&&vz<0&&s.handV[2]>=0&&s.speed>2.5)out.push('rope_creak');
    if(s&&s.handV[2])vz=s.handV[2];
    held=s?s.rope.id:null;return out;
  };
}
const NEEDLES=14,NEEDLE_S=2.6;
const END_UP=2.2,RADIUS=.035,BIND_M=.34;
/** The ropes whose limb is still there (the forest may be re-placed under them): [{id, x, y, z, len}]. */
export function hangRopes(lines,height,limbNear){
  return lines.flatMap((line,i)=>line.map(([x,y,z],j)=>({id:`${i}.${j}`,x,y,z,len:z-height(x,y)-END_UP}))).filter(r=>r.len>2&&limbNear(r));
}
export function buildRopeSwings(height,hitTest,more=[],lines=ROPE_LINES){
  const ropes=[...hangRopes(lines,height,r=>hitTest.branchesNear([r.x,r.y,r.z],.4).length>0),...more],n=ropes.length,group=new T.Group();group.name='rope_swings';
  // Two straight lengths each (knot to hands, hands to end), a wrap round the limb, and the bound end.
  const cord=new T.InstancedMesh(new T.CylinderGeometry(RADIUS,RADIUS,1,6,1,true),toonMaterial({color:'#b59a6a'}),n*3),ends=new T.InstancedMesh(new T.CylinderGeometry(RADIUS*1.9,RADIUS*2.3,1,7),toonMaterial({color:'#d9772b'}),n);
  const up=new T.Vector3(0,1,0),a=new T.Vector3(),b=new T.Vector3(),d=new T.Vector3(),q=new T.Quaternion(),one=new T.Vector3(),M=new T.Matrix4(),swing=ropes.map(()=>({x:0,y:0,vx:0,vy:0}));
  // A grab shakes a few dead needles out of the limb: drawn only while they fall.
  const needles=new T.InstancedMesh(new T.PlaneGeometry(.012,.11),toonMaterial({color:'#7d6a34',side:T.DoubleSide}),NEEDLES);needles.visible=false;
  let shaken=null,fallen=0,was=null;const tumble=new T.Euler(),size=new T.Vector3(1,1,1);
  const shed=h=>{
    if(!shaken)return;fallen+=h;needles.visible=fallen<NEEDLE_S;if(!needles.visible){shaken=null;return;}
    for(let i=0;i<NEEDLES;i++){const a=i*2.4,t=Math.max(0,fallen-i*.035),fade=Math.min(1,(NEEDLE_S-fallen)/.4);
      one.set(shaken.x+Math.cos(a)*(.15+.5*((i*.37)%1))+Math.sin(t*3+i)*.12,shaken.z-.15-Math.min(shaken.len,1.5*t+.5*t*t),-(shaken.y+Math.sin(a)*(.15+.5*((i*.61)%1))));
      M.compose(one,q.setFromEuler(tumble.set(t*4+i,t*3,i)),size.setScalar(fade));needles.setMatrixAt(i,M);}
    needles.instanceMatrix.needsUpdate=true;
  };
  for(const m of [cord,ends,needles]){m.frustumCulled=false;m.castShadow=false;m.receiveShadow=true;group.add(m);}
  const put=(mesh,i,p,e,thick=1)=>{d.subVectors(p,e);const l=d.length()||1e-3;M.compose(one.addVectors(p,e).multiplyScalar(.5).clone(),q.setFromUnitVectors(up,d.multiplyScalar(1/l)),new T.Vector3(thick,l,thick));mesh.setMatrixAt(i,M);};
  let time=0,last=null;
  /** `eye`: the camera's position; a rope it passes close to thins away, so none fills the screen. */
  function update(dt,state,eye){
    time+=dt;const held=state?.mode==='swing'?state:null,h=Math.min(dt,.05),on=held&&!held.fly?held.rope.id:null;
    if(on!==null&&on!==was){shaken=held.rope;fallen=0;}was=on;shed(h);
    ropes.forEach((r,i)=>{
      const s=swing[i],mine=held&&!held.fly&&held.rope.id===r.id,thick=mine||!eye?1:Math.min(1,Math.max(.02,(Math.hypot(eye.x-r.x-s.x*.6,eye.z+r.y+s.y*.6)-1)/2));
      if(mine){s.x=(held.hand[0]-r.x)/held.ropeLength*r.len;s.y=(held.hand[1]-r.y)/held.ropeLength*r.len;s.vx=held.handV[0]*.6;s.vy=held.handV[1]*.6;}
      else{ // Let go, it swings on by itself and settles; at rest it barely stirs in the air.
        for(const [k,v,w] of [['x','vx',.9],['y','vy',1.3]]){s[v]+=(-s[k]*9.81*2/r.len+Math.sin(time*w+i*2.1)*.06)*h;s[v]*=1-.7*h;s[k]+=s[v]*h;}
        const far=Math.hypot(s.x,s.y),most=r.len*.85;if(far>most){s.x*=most/far;s.y*=most/far;}
      }
      const drop=Math.sqrt(Math.max(.01,r.len**2-s.x**2-s.y**2));a.set(r.x,r.z,-r.y);
      if(mine){b.set(held.hand[0],held.hand[2],-held.hand[1]);put(cord,i*3,a,b);
        // Below his hands the rest hangs nearly plumb, trailing a little.
        // The grab runs down the loose end as a jerk.
        const rest=Math.max(.5,r.len-held.ropeLength),jerk=Math.exp(-held.swingTime*5)*Math.sin(held.swingTime*28)*.35,tx=-held.handV[0]*.03+jerk*Math.sin(held.heading),ty=-held.handV[1]*.03-jerk*Math.cos(held.heading);a.copy(b);b.set(a.x+tx*rest,a.y-rest,a.z-ty*rest);put(cord,i*3+1,a,b);}
      else{d.set(s.x*.5,-drop*.5,-s.y*.5);b.copy(a).add(d);put(cord,i*3,a,b,thick);a.copy(b);b.set(r.x+s.x,r.z-drop,-(r.y+s.y));put(cord,i*3+1,a,b,thick);}
      const e=b.clone(),l=d.subVectors(b,a).normalize().clone();put(ends,i,e.clone().addScaledVector(l,-BIND_M),e,thick);
      if(last===null){a.set(r.x,r.z+.12,-r.y);b.set(r.x,r.z-.06,-r.y);put(cord,i*3+2,a,b,2.6);}
    });
    last=true;cord.instanceMatrix.needsUpdate=ends.instanceMatrix.needsUpdate=true;
  }
  update(0,null);
  return {group,ropes,update,near:(x,y,reach)=>ropes.filter(r=>Math.hypot(r.x-x,r.y-y)<=reach),dispose(){for(const m of [cord,ends,needles]){m.geometry.dispose();m.material.dispose();m.dispose();}}};
}
