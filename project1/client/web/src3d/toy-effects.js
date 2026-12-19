/** A7: what using a toy looks like beyond the toy itself: seeds falling from the hand, and butterflies that rise where
 * they fell and drift about for a while (shared/play/reactions.json toys). The butterflies are the meadow's own
 * (ecology.js `butterfly`: same mesh, material and wingbeat), a small pool of extra instances. The rules and who answers are
 * shared/play/toys.js; this only draws. One small pool each, reused. Scene coordinates: x east, y up, z = -north.
 */
import * as T from '../vendor/three.module.min.js';

const SEEDS=64,FLIES=24;
/** A fixed sequence, so two captures of one build draw the same scatter (visual-review lesson, 2026-11-22). */
const sequence=seed=>()=>{seed=(seed+0x6d2b79f5)|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};

export function createToyEffects({scene,ground,butterfly=null}){
  const seedMat=new T.MeshStandardMaterial({color:'#d8c27a',roughness:.9,emissive:'#3a2e10'}),seedGeo=new T.SphereGeometry(.035,5,4);
  const seeds=new T.InstancedMesh(seedGeo,seedMat,SEEDS);seeds.count=0;seeds.frustumCulled=false;scene.add(seeds);
  // The meadow's butterflies, more of them: a geometry copy with its own per-instance wing seed and calm, the same material.
  let swarm=null;const flies=Array.from({length:FLIES},()=>({life:0}));
  if(butterfly){
    const geo=butterfly.geometry.clone();geo.setAttribute('aSeed',new T.InstancedBufferAttribute(new Float32Array(FLIES),1));geo.setAttribute('aCalm',new T.InstancedBufferAttribute(new Float32Array(FLIES),1));
    swarm=new T.InstancedMesh(geo,butterfly.material,FLIES);swarm.count=0;swarm.frustumCulled=false;swarm.setColorAt(0,new T.Color('#ffffff'));scene.add(swarm);
    flies.forEach((f,i)=>{geo.getAttribute('aSeed').array[i]=(i*.618034+.37)%1;});geo.getAttribute('aSeed').needsUpdate=true;
  }
  const q=new T.Quaternion(),e=new T.Euler(),one=new T.Vector3(),size=new T.Vector3(),col=new T.Color();
  const ringMat=new T.MeshBasicMaterial({color:'#f6e7b0',transparent:true,opacity:0,depthWrite:false}),ring=new T.Mesh(new T.TorusGeometry(.5,.012,6,40),ringMat);
  ring.rotation.x=Math.PI/2;ring.visible=false;scene.add(ring);let ringT=-1;
  let falling=[],uses=0;const m=new T.Matrix4();
  return {
    /** A toy_used event from the courier. */
    show(e){
      const s=e.show??{},random=sequence(++uses);
      // The bell: a faint ring, twice, widening out from his chest (signals stay faint in the world).
      if(e.anim==='ring'&&e.hand){ring.position.set(e.hand[0],e.hand[2]+1.1,-e.hand[1]);ringT=0;ring.visible=true;}
      if(s.particles){
        const [x,y]=s.particles.at;seedMat.color.set(s.particles.colour);
        // From his hand in an arc to where they land, spread a little.
        const [hx,hy,hz]=e.hand??[x,y,ground(x,y)],flight=.6;
        falling=Array.from({length:Math.min(SEEDS,s.particles.count)},()=>{const tx=x+(random()-.5)*1.6,ty=y+(random()-.5)*1.6,floor=ground(tx,ty)+.03,z0=hz+1.1;
          return {p:new T.Vector3(hx,z0,-hy),v:new T.Vector3((tx-hx)/flight,(floor-z0)/flight+9.8*flight/2,-(ty-hy)/flight),floor};});
      }
      if(s.swarm&&swarm){
        const [x,y]=s.swarm.at;let n=0;
        for(const [i,f] of flies.entries()){if(n>=s.swarm.count)break;if(f.life>0)continue;n++;
          f.life=f.total=s.swarm.seconds*(0.7+random()*.3);f.x=x;f.y=y;f.floor=ground(x,y);f.phase=random()*10;f.speed=.6+random()*.5;f.size=1.35+random()*.5;
          // Each on its own loop: its own reach each way, its own height and bob, so they never fly in step.
          f.ra=.8+random()*1.6;f.rb=.8+random()*1.6;f.fa=.6+random()*.6;f.fb=.5+random()*.6;f.up=.6+random()*1.4;
          swarm.setColorAt(i,col.set(s.swarm.colours[n%s.swarm.colours.length]));}
        swarm.instanceColor.needsUpdate=true;
      }
    },
    update(dt,now){
      if(ringT>=0){ringT+=dt;const k=(ringT%.45)/.45;ring.scale.setScalar(.6+k*2.2);ringMat.opacity=.35*(1-k)*(ringT<.9?1:0);if(ringT>=.9){ringT=-1;ring.visible=false;}}
      if(falling.length){
        let k=0;for(const s of falling){if(s.p.y>s.floor){s.v.y-=9.8*dt;s.p.addScaledVector(s.v,dt);if(s.p.y<s.floor){s.p.y=s.floor;s.v.set(0,0,0);}}
          m.makeTranslation(s.p.x,s.p.y,s.p.z);seeds.setMatrixAt(k++,m);}
        seeds.count=k;seeds.instanceMatrix.needsUpdate=true;
      }
      if(swarm){
        // Each butterfly keeps its slot (and colour); one that is done is drawn at no size.
        for(const [i,f] of flies.entries()){
          if(f.life>0)f.life-=dt;
          if(f.life<=0){m.makeScale(0,0,0);swarm.setMatrixAt(i,m);continue;}
          // Up out of the grass, then a meander about head height round where the seeds fell; it faces the way it flies.
          const t=now*f.speed+f.phase,rise=Math.min(f.up,(1-f.life/f.total)*4),px=f.x+Math.sin(t*f.fa)*f.ra+Math.sin(t*2.3)*.3,py=f.y+Math.cos(t*f.fb)*f.rb;
          const vx=Math.cos(t*f.fa)*f.ra*f.fa+Math.cos(t*2.3)*.69,vy=-Math.sin(t*f.fb)*f.rb*f.fb;
          m.compose(one.set(px,f.floor+.4+rise+Math.sin(t*1.7+f.phase)*.35,-py),q.setFromEuler(e.set(Math.sin(t*2.3)*.3-.1,Math.atan2(vx,-vy),0,'YXZ')),size.setScalar(f.size*Math.min(1,f.life/1.5)));
          swarm.setMatrixAt(i,m);}
        swarm.count=flies.some(f=>f.life>0)?FLIES:0;swarm.instanceMatrix.needsUpdate=true;
      }
    },
    /** Seeds stay where they fell until the next scatter; clear them on a trip. */
    clear(){falling=[];seeds.count=0;for(const f of flies)f.life=0;if(swarm)swarm.count=0;},
    dispose(){ring.removeFromParent();ring.geometry.dispose();ringMat.dispose();seeds.removeFromParent();seedGeo.dispose();seedMat.dispose();if(swarm){swarm.removeFromParent();swarm.geometry.dispose();}}};
}
