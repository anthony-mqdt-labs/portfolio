/** Fir garland: a dark rope of greenery with twigs lying forward along it, some frosted, red berries and gold balls tucked in.
 * (Round 3's was sprigs of loose needles; the human flagged it, 2026-12-07: it read as barbed wire.)
 * A run is {points:[[x,y,z],...], size}; size 1 is about 22 cm across.
 */
import * as T from '../vendor/three.module.min.js';
import {hash,lampLight,lampMaterial,ball,RED,GOLD} from './festival-pen.js';

/** Even steps along a run, each with a direction. */
export function steps(points,step){
  const out=[];let left=step/2;
  for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],d=[0,1,2].map(k=>b[k]-a[k]),L=Math.hypot(...d);if(L<1e-6)continue;
    for(;left<=L;left+=step)out.push({p:a.map((v,k)=>v+d[k]*left/L),t:d.map(v=>v/L)});left-=L;}
  return out;
}

export function buildGarland(runs,{lamps,night,put}){
  // A twig: needles in pairs down a stem, longest in the middle; lit as a flat spray.
  const pos=[],nor=[];const tri=(...v)=>{for(const p of v){pos.push(...p);nor.push(p[0]*3,.5,1);}};
  for(let k=0;k<8;k++){const y=.004+k*.021,L=.064-Math.abs(k-2.5)*.006;for(const s of [-1,1])tri([0,y-.006,0],[0,y+.02,0],[s*L,y+L*.8,(k%2-.5)*.05]);}
  tri([-.01,.16,0],[.01,.16,0],[0,.22,0]);
  const twig=new T.BufferGeometry();twig.setAttribute('position',new T.Float32BufferAttribute(pos,3));twig.setAttribute('normal',new T.Float32BufferAttribute(nor,3));twig.normalizeNormals();
  const at=[],turn=new T.Quaternion(),y=new T.Vector3(0,1,0),core=[];
  let seed=0;
  for(const {points,size=1} of runs){
    for(const {p,t} of steps(points,.0125*Math.max(.8,size))){
      const dir=new T.Vector3(...t),side=new T.Vector3(-t[2],0,t[0]);if(side.lengthSq()<.01)side.set(1,0,0);side.normalize();
      const out=side.applyAxisAngle(dir,seed*2.39996),f=dir.clone().multiplyScalar(.62).addScaledVector(out,.38+hash(seed)*.5).normalize();
      turn.setFromUnitVectors(y,f);turn.multiply(new T.Quaternion().setFromAxisAngle(y,hash(seed+77)*6.28));
      at.push({p:[p[0]+out.x*.03*size,p[1]+out.y*.03*size,p[2]+out.z*.03*size],q:turn.clone(),s:size*(.8+hash(seed+5)*.45),n:[out.x,out.y,out.z]});
      if(seed%70===13)put('clean',ball(.034,5),RED,[p[0]+out.x*.1*size,p[1]+out.y*.1*size,p[2]+out.z*.1*size],[0,0,0],size);
      if(seed%70===14)put('clean',ball(.03,5),RED,[p[0]+out.x*.12*size,p[1]+out.y*.1*size,p[2]+out.z*.12*size],[0,0,0],size);
      if(seed%240===60)put('clean',ball(.065,8),GOLD,[p[0]+out.x*.12*size,p[1]+out.y*.12*size-.02,p[2]+out.z*.12*size],[0,0,0],size,.25);
      seed++;
    }
    // The rope under the twigs, so no gap shows sky.
    const line=steps(points,.2);for(let i=1;i<line.length;i++)core.push([line[i-1],line[i],size]);
  }
  for(let i=at.length-1;i>0;i--){const j=Math.floor(hash(i+.5)*(i+1));[at[i],at[j]]=[at[j],at[i]];}  // mixed, so drawing the first part thins every run evenly
  const material=lampMaterial({color:'#ffffff',side:T.DoubleSide},night),tufts=new T.InstancedMesh(twig,material,at.length),m=new T.Matrix4(),c=new T.Color(),v=new T.Vector3(),s=new T.Vector3(),lamp=new Float32Array(at.length*3);
  at.forEach((a,i)=>{
    tufts.setMatrixAt(i,m.compose(v.set(...a.p),a.q,s.setScalar(a.s)));
    c.set(i%7===3?'#86a596':'#2a5c36').multiplyScalar(.75+hash(i+55)*.5);tufts.setColorAt(i,c);
    const near=.3+lampLight(a.p,a.n,lamps,.35);lamp[i*3]=c.r*near;lamp[i*3+1]=c.g*near*.75;lamp[i*3+2]=c.b*near*.45;  // .16: its own string of bulbs
  });
  twig.setAttribute('aLamp',new T.InstancedBufferAttribute(lamp,3));tufts.name='festival_garland';tufts.castShadow=true;
  const rope=new T.InstancedMesh(new T.CylinderGeometry(.045,.045,1,5,1,true),new T.MeshLambertMaterial({color:'#234a2d',emissive:'#0c1d10'}),core.length);rope.name='festival_garland_rope';
  core.forEach(([a,b,size],i)=>{const d=new T.Vector3(b.p[0]-a.p[0],b.p[1]-a.p[1],b.p[2]-a.p[2]),L=d.length();turn.setFromUnitVectors(y,d.divideScalar(L||1));rope.setMatrixAt(i,m.compose(v.set(...[0,1,2].map(k=>(a.p[k]+b.p[k])/2)),turn,s.set(size,L*1.1,size)));});
  /** Far off a twig is under a pixel and the rope carries the line: draw half past 100 m from the fire, a fifth past 160 m. */
  const thin=distance=>{tufts.count=Math.round(at.length*(distance<100?1:distance<160?.5:.2));};
  return {meshes:[tufts,rope],thin};
}
