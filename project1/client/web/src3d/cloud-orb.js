/** A great pale orb hidden in a cloud, with a black onyx cube inside it. Nobody in the game speaks of it.
 *
 * Now and then it drifts out until a cloud that faces the valley all but covers it, stays a while, and sinks back. The clouds
 * are marched to the opaque scene's depth (clouds.js), so the cloud itself veils it; how deep it must lie is measured in the
 * cloud's own density. It is one sphere: its shader finds the cube within by ray, so nothing here is transparent and nothing sorts. */
import * as T from '../vendor/three.module.min.js';
import {cloudCellBounds,skyFor} from './cloud-shadow-field.js';
import {cloudForm,cloudDensityAt} from './cloud-field.js';

/** Every slot_s it may come (chance), for shown_s of it, drift_s each way. veil: how much cloud lies over it while it shows, as the
 * optical depth of the thinnest part before it (1.1 lets a third of it through); hidden, it has sunk sink_m deeper. */
export const ORB={radius_m:62,cube_m:46,slot_s:300,chance:.14,shown_s:130,drift_s:26,veil:1.1,sink_m:140,least_billow_m:110,valley_xy_m:[-700,100],reach_m:6500};
// clouds.js: light lost a metre in full cloud, and how far before a solid thing its cloud begins to thin.
const EXTINCTION=.014,THIN_M=90;

/** How far out it is, 0 hidden to 1, at time t (s). `roll(slot)`: 0..1 for that slot, twice (come at all, and when). */
export function orbShowing(t,roll){
  const slot=Math.floor(t/ORB.slot_s),[come,when]=roll(slot);
  if(come>=ORB.chance)return 0;
  const start=when*(ORB.slot_s-ORB.shown_s),u=t-slot*ORB.slot_s-start,k=Math.min(u,ORB.shown_s-u)/ORB.drift_s,c=Math.max(0,Math.min(1,k));
  return c*c*(3-2*c);
}

/** Where it can hide in a sky: for each near cloud, the billow that bulges most toward the valley.
 * [{cell, middle, to, r}] in scene coordinates: the billow's centre and radius, and the way from it to the valley. */
export function orbPlaces(atmosphere){
  return atmosphere.cloud_cells.filter(c=>Math.max(...c.centre_xy_m.map(Math.abs))<ORB.reach_m).flatMap(c=>{
    const {centre,extent}=cloudCellBounds(c,atmosphere),{billows,form}=cloudForm(c.seed,extent),[x,y,z]=centre,width=form[3];
    const dx=ORB.valley_xy_m[0]-x,dz=-ORB.valley_xy_m[1]-z,d=Math.hypot(dx,dz),to=[dx/d*.95,-.31,dz/d*.95];
    let best=null;
    for(let i=4;i<billows.length;i+=4){
      const r=width/billows[i+3];if(r<ORB.least_billow_m)continue;
      const middle=[x+billows[i]*extent[0],y+billows[i+1]*width,z+billows[i+2]*extent[2]],s=(middle[0]-x)*to[0]+(middle[1]-y)*to[1]+(middle[2]-z)*to[2]+r;
      if(!best||s>best.s)best={s,middle,r};
    }
    return best?[{cell:{centre,extent,seed:c.seed,billows,form},middle:best.middle,to,r:best.r}]:[];
  });
}

/** How far from the billow's middle, toward the valley (m; behind it is negative), the orb lies under ORB.veil of cloud.
 * Null: the cloud is too thin for it anywhere on that line. */
export function orbDepth({cell,middle,to,r},wind,time,step=12){
  // Straight ahead and at four points of its face: the thinnest counts.
  const side=[to[2],0,-to[0]],up=[-to[1]*to[0],to[0]*to[0]+to[2]*to[2],-to[1]*to[2]],l=Math.hypot(...side),R=ORB.radius_m*.7,rays=[[0,0],[R,0],[-R,0],[0,R],[0,-R]];
  const top=r+220,n=Math.ceil((2*r+440)/step),thick=rays.map(([a,b])=>Array.from({length:n},(_,i)=>cloudDensityAt(middle.map((v,k)=>v+to[k]*(top-i*step)+side[k]/l*a+up[k]*b),cell,wind,time)));
  for(let i=1;i<n;i++){
    // The orb's near face at sample i: cloud over it, thinned close to it as clouds.js thins it.
    let least=Infinity;for(const d of thick){let sum=0;for(let j=0;j<i;j++)sum+=d[j]*Math.min(1,(i-j)*step/THIN_M);least=Math.min(least,sum*step*EXTINCTION);}
    if(least>=ORB.veil)return top-i*step-ORB.radius_m;
  }
  return null;
}

const VERTEX=`varying vec3 vAt;void main(){vAt=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
// Object space: the orb is the unit sphere. uTurn takes a direction into the cube's own frame.
const FRAGMENT=`uniform vec3 uEye,uSun,uTint;uniform mat3 uTurn;uniform float uHalf;varying vec3 vAt;
void main(){
  vec3 ray=normalize(vAt-uEye),n=normalize(vAt);
  float facing=clamp(dot(-ray,n),0.,1.),sun=dot(n,uSun)*.5+.5;
  // Milk glass: paler toward the rim, a little sky in it, lit as the cloud round it is.
  vec3 colour=mix(vec3(.50,.58,.66),vec3(.93,.94,.96),pow(1.-facing,1.6))*(.5+.6*sun)*uTint;
  vec3 o=uTurn*vAt,d=uTurn*ray,inv=1./d,a=(-uHalf-o)*inv,b=(uHalf-o)*inv,near=min(a,b),far=max(a,b);
  float enter=max(max(near.x,near.y),near.z),leave=min(min(far.x,far.y),far.z);
  if(leave>max(enter,0.)){
    vec3 hit=o+d*enter,face=step(near.yzx,near.xyz)*step(near.zxy,near.xyz)*-sign(d);
    vec3 at=abs(hit)/uHalf;float edge=max(min(at.x,at.y),max(min(at.y,at.z),min(at.x,at.z)));
    float glint=pow(max(dot(reflect(d,face),uTurn*uSun),0.),60.);
    vec3 onyx=vec3(.012,.013,.018)+vec3(.10,.12,.15)*smoothstep(.965,1.,edge)+uTint*glint*.8;
    // Seen through the milk, thinnest straight on.
    colour=mix(colour,onyx,.55+.4*facing);
  }
  gl_FragColor=vec4(colour,1.);
}`;

/** `style`: its uniforms (style.js). `atmosphere`: the map's. `floor(x, y)`: the ground, map axes. */
export function createCloudOrb({atmosphere,style,floor=()=>0,random=Math.random}){
  const uniforms={uEye:{value:new T.Vector3()},uSun:{value:new T.Vector3()},uTint:style.cloudTint,uTurn:{value:new T.Matrix3()},uHalf:{value:ORB.cube_m/2/ORB.radius_m}};
  const mesh=new T.Mesh(new T.SphereGeometry(1,48,32),new T.ShaderMaterial({uniforms,vertexShader:VERTEX,fragmentShader:FRAGMENT}));
  mesh.name='cloud_orb';mesh.visible=false;
  const rolls=new Map(),turn=new T.Matrix4(),spin=new T.Euler();
  // One roll a slot, forgotten as the next comes: chance, time, and which cloud.
  const roll=slot=>{if(!rolls.has(slot)){rolls.clear();rolls.set(slot,[random(),random(),random()]);}return rolls.get(slot);};
  const measure=place=>orbDepth(place,style.cloudWind.value.toArray(),style.time.value);
  const at=(place,depth)=>place.middle.map((v,k)=>v+place.to[k]*depth);
  /** Clear of the mountains there, and all the way in to the valley. */
  const open=(place,depth)=>{const [x,y,z]=at(place,depth);for(let i=0;i<=8;i++){const u=i/8*.8,h=floor(x+(ORB.valley_xy_m[0]-x)*u,-z+(ORB.valley_xy_m[1]+z)*u)??0;if(y+(floor(...ORB.valley_xy_m)+80-y)*u<h+(i?0:ORB.radius_m*2.5))return false;}return true;};
  let t=0,chosen=null,last=null,depth=0,wanted=0,next=0;
  return {
    mesh,
    /** `light`: the sky's name, which says where the clouds are. */
    update(dt,camera,light){
      t+=dt;
      const k=orbShowing(t,roll),slot=Math.floor(t/ORB.slot_s),key=`${slot},${light}`;mesh.visible=false;if(!k)return;
      if(key!==last){
        last=key;chosen=null;const places=orbPlaces(skyFor(atmosphere,light)),from=Math.floor(roll(slot)[2]*places.length);
        for(let i=0;i<places.length&&!chosen;i++){const place=places[(from+i)%places.length],d=measure(place);if(d!==null&&open(place,d)){chosen=place;depth=wanted=d;next=t+3;}}
      }
      if(!chosen)return;
      // The cloud churns on: keep as much of it overhead.
      if(t>next){next=t+3;wanted=measure(chosen)??wanted;}
      depth+=(wanted-depth)*(1-Math.exp(-dt/4));
      mesh.visible=true;mesh.position.fromArray(at(chosen,depth-(1-k)*ORB.sink_m));mesh.scale.setScalar(ORB.radius_m*Math.min(1,.05+k*1.6));
      uniforms.uEye.value.copy(camera.position).sub(mesh.position).divideScalar(mesh.scale.x);
      uniforms.uSun.value.copy(style.sun.value).normalize();
      uniforms.uTurn.value.setFromMatrix4(turn.makeRotationFromEuler(spin.set(t*.021+.6,t*.033,.62)).transpose());
    },
  };
}
