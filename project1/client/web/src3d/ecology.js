/** Client of the core's water habitats and ephemeral meadow populations. */
import * as T from '../vendor/three.module.min.js';
import {mergePrimitives} from './glb.js';
import {buildStylizedForest} from './forest.js';
import {buildRockLod,isRock} from './rock-lod.js';
import {style} from './style.js';
import {createVisit,FLEE,fleeStep} from './insect-visits.js';
import {createSchool,stepSchool,createRaft,stepRaft} from '../../../shared/ecology/aquatic.js';
import {createShoal,stepShoal} from '../../../shared/ecology/shoal.js';
import {createHunt} from '../../../shared/activities/hunt.js';
import {createFish,swimBody,LOOKS} from './fish.js';
export function buildEcology(habitats,meadowData,assets,ground,cover,renderer,sampleAir){
  const group=new T.Group();group.name='living_habitats';
  const MOTES=Math.min(150,Math.ceil(meadowData.windborne.per_hectare*2.3));
  const schools=new Map(habitats.habitats.map(h=>[h.id,createSchool(h)]));let lastTime=0;
  // Phase 11 (shared/ecology/aquatic.json, merged in by main.js): trout over the deep basin and rafts of ducks.
  const deepSchools=(habitats.deep_schools??[]).map(h=>({h,school:createSchool(h)}));
  const rafts=(habitats.rafts??[]).map(r=>({r,raft:createRaft(r)}));
  const matrix=new T.Matrix4(),position=new T.Vector3(),quat=new T.Quaternion(),scale=new T.Vector3(),up=new T.Vector3(0,1,0),tint=new T.Color();
  const make=(path,count)=>{const merged=mergePrimitives(assets[path].primitives,'opaque');merged.material.side=T.DoubleSide;const m=new T.InstancedMesh(merged.geometry,merged.material,count);m.name=path;m.count=0;m.frustumCulled=false;group.add(m);return m;};
  const shoals=(habitats.shoals??[]).map(createShoal);
  const fish=createFish([...habitats.habitats,...habitats.deep_schools??[]].reduce((n,h)=>n+h.fish_count,1)+shoals.reduce((n,s)=>n+s.fish.length,0));group.add(fish.group);
  // The fish drawn this frame, where they are in the world: what a diver can hunt (shared/activities/hunt.js).
  let live=[],diver=null,diverCat=null,onHunt=()=>{};const hunt=createHunt({onEvent:e=>onHunt(e)}),mouthAt=new T.Vector3(),mouthTurn=new T.Quaternion(),held={struggle:0};
  const frog=make('waterside/frog.glb',habitats.habitats.length*2);
  const dragon=make('waterside/dragonfly.glb',habitats.habitats.length*3);
  const wings=make('waterside/dragonfly_wings.glb',habitats.habitats.length*3);
  const duck=rafts.length?make('waterside/duck.glb',rafts.reduce((n,x)=>n+x.r.count,0)):null;
  // Rings on the water: a fish rising, a frog plopping in, a duck's wake. Additive, so a ring fades by darkening.
  const RINGS=64,ringMesh=(()=>{const g=new T.RingGeometry(.82,1,40);g.rotateX(-Math.PI/2);
    const m=new T.InstancedMesh(g,new T.MeshBasicMaterial({color:'#ffffff',transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide}),RINGS);
    m.name='water_rings';m.frustumCulled=false;m.count=0;m.setColorAt(0,tint.set('#000000'));group.add(m);return m;})();
  const rings=[];let ringSeed=7;
  // A fixed sequence, not Math.random(), so two captures of one build agree (visual-review LESSONS).
  const chance=()=>{ringSeed=(Math.imul(1664525,ringSeed)+1013904223)>>>0;return ringSeed/4294967296;};
  let sink=null;
  const ripple=(x,y,z,size=1,life=2.4,kind='splash')=>{if(rings.length>=RINGS)rings.shift();rings.push({x,y,z,size,life,age:0});sink?.splash(x,y,z,{radius:size*.4,strength:Math.min(1,size*.8),kind});};
  // Frogs: sit on their roost, turn now and then, and leap for the water when someone comes close.
  const frogState=new Map(habitats.habitats.map(h=>[h.id,h.frog_roosts_m.map((p,i)=>({mode:'sit',t:0,yaw:Math.sin(h.seed+i)*3,next:4+((h.seed*7+i*3)%9)}))]));
  const plantRecords=habitats.plantings.map(p=>({...p,scale:Array.isArray(p.scale)?p.scale:[p.scale,p.scale,p.scale]}));
  const bankForest=buildStylizedForest({instances:plantRecords},assets,renderer,{filter:r=>!isRock(r),name:'bank_plantings',tileM:128,enterM:85,leaveM:110});group.add(bankForest.group);
  const rocks=buildRockLod(plantRecords.filter(isRock),assets);group.add(rocks.group);
  // Nothing in these two ever moves (their plants and stones are instances): placed once, not every frame.
  for(const g of [bankForest.group,rocks.group])g.traverse(o=>{o.updateMatrix();o.matrixAutoUpdate=false;});
  const meadowMeshes=meadowData.species.map(species=>{const mesh=make(species.asset,Math.ceil(species.per_hectare*3.24));return {species:{...species,ids:new Int32Array(mesh.instanceMatrix.count),flee:new Float32Array(mesh.instanceMatrix.count*4)},mesh};});
  // Encounters with the player: one bee and one butterfly at a time borrow the ordinary flight (see insect-visits.js).
  const visits={bee:createVisit('bee'),butterfly:createVisit('butterfly')};let player=null,lastVisitTime=0;
  const wingTints=['#f08a24','#f2d649','#7aa6e8','#f4f1e6','#d8553f'];
  for(const {species,mesh} of meadowMeshes){
    const butterfly=species.kind==='butterfly',original=mesh.material.onBeforeCompile;
    mesh.setColorAt(0,new T.Color('#ffffff'));
    if(butterfly){mesh.geometry.setAttribute('aSeed',new T.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count),1));mesh.geometry.setAttribute('aCalm',new T.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count),1));}
    if(species.kind!=='bee')mesh.material.onBeforeCompile=shader=>{original(shader);shader.uniforms.uTime=style.time;
      // Butterflies hinge the wings about the body with a fold, and glide open between bursts; other insects keep the buzz shear.
      shader.vertexShader=(butterfly?'attribute float aSeed;attribute float aCalm;\n':'')+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
${butterfly?`float ph=aSeed*6.2832,flap=smoothstep(-.3,.3,sin(uTime*.9+ph*3.)),th=.45+sin(uTime*(24.+aSeed*6.)+ph)*.8*flap-.15*(1.-flap);
th=mix(th,1.05+.08*sin(uTime*1.4+ph),aCalm);float ax=abs(position.x);transformed.x=sign(position.x)*ax*cos(th);transformed.y+=ax*sin(th);`:`transformed.y+=sin(uTime*90.)*abs(position.x)*.65;`}`);};
    mesh.material.customProgramCacheKey=()=>`insect-wing-${species.kind}`;
  }
  // Windborne bits: glinting dust, tumbling petals and seed fluff, one instanced sprite mesh per kind.
  const sprite=(shape)=>{const n=32,d=new Uint8Array(n*n*4).fill(255);
    for(let y=0;y<n;y++)for(let x=0;x<n;x++)d[(y*n+x)*4+3]=Math.round(255*Math.max(0,Math.min(1,shape((x+.5)/n*2-1,(y+.5)/n*2-1))));
    const t=new T.DataTexture(d,n,n,T.RGBAFormat);t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.needsUpdate=true;return t;};
  const moteKinds=[
    {size:.05,tints:['#fff1c8','#ffe6a8','#fffaf0'],map:sprite((u,v)=>Math.pow(Math.max(0,1-Math.hypot(u,v)),1.7)*1.4)},
    {size:.085,tints:['#e9b3bd','#eed48f','#f1e6d4','#c9d98f'],map:sprite((u,v)=>{const e=Math.hypot(u/.95,v/.5-.12*u*u);return Math.min(1,(1-e)*5)*(.82+.18*Math.abs(v));})},
    {size:.14,tints:['#ffffff','#fff8ea'],map:sprite((u,v)=>{const r=Math.hypot(u,v),k=Math.pow(Math.abs(Math.cos(Math.atan2(v,u)*7)),30);return Math.max(0,1-r)*(r<.14?3:k*1.2+.15*(r<.3));})},
  ].map(kind=>{
    const mesh=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:kind.map,transparent:true,depthWrite:false,side:T.DoubleSide,opacity:.5}),MOTES);
    mesh.frustumCulled=false;mesh.setColorAt(0,tint.set('#ffffff'));group.add(mesh);return {...kind,mesh,n:0};});
  const rnd=(i,k=0)=>{const v=Math.sin(i*12.9898+k*78.233)*43758.5453;return v-Math.floor(v);};
  // Each mote is its own: a kind (mostly dust), a drag that sets how much of the wind it takes, and its own slow wander.
  const motes=Array.from({length:MOTES},(_,i)=>{const k=[0,0,0,0,1,0,0,2,0,1][i%10],kind=moteKinds[k];
    return {x:NaN,y:0,z:0,gen:0,k,phase:rnd(i,1)*40,drag:.5+rnd(i,2)*.9,wander:.1+rnd(i,3)*.3,size:.5+rnd(i,4)*1.1,tint:new T.Color(kind.tints[Math.floor(rnd(i,5)*kind.tints.length)])};});
  const euler=new T.Euler(),identity=new T.Quaternion(),smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
  // Bee wings beat too fast to see: a faint shimmering haze either side of the thorax stands in for them.
  const beeCount=meadowMeshes.find(m=>m.species.kind==='bee')?.mesh.instanceMatrix.count??0;
  const haze=(()=>{
    const pos=[],uv=[],idx=[];
    for(const side of [-1,1])for(const deg of [38,12,-16]){
      const a=deg*Math.PI/180,L=.085,ox=side*.012,oy=.028,dx=side*Math.cos(a)*L,dy=Math.sin(a)*L,base=pos.length/3;
      pos.push(ox,oy,-.022, ox+dx,oy+dy,-.022, ox+dx,oy+dy,.036, ox,oy,.036);uv.push(0,0,1,0,1,1,0,1);idx.push(base,base+1,base+2,base,base+2,base+3);
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);
    const map=sprite((u,v)=>{const x=(u+1)/2,y=(v+1)/2,e=Math.hypot((x-.4)/.6,(y-.5)/.5);return Math.pow(Math.max(0,1-e),1.3)*(.8+.2*Math.cos(y*20));});
    const mesh=new T.InstancedMesh(g,new T.MeshBasicMaterial({map,color:'#f2f8f6',transparent:true,depthWrite:false,side:T.DoubleSide,opacity:.3}),Math.max(1,beeCount));
    mesh.frustumCulled=false;mesh.count=0;group.add(mesh);return mesh;
  })();
  // Bee fur: the body drawn again as stacked, slightly inflated shells over smooth normals. Each shell keeps only the
  // strands tall enough to reach it, so the silhouette is soft and has no facets. Strand cells are hashed from the
  // undisplaced surface point, which keeps every strand radial across the shells.
  const fur=(()=>{
    const parts=[[[0,-.002,-.03],[.034,.032,.04]],[[0,.001,.012],[.028,.027,.022]],[[0,-.002,.044],[.021,.02,.018]]],LAYERS=12,P=[],N=[],part=[],I=[];
    parts.forEach(([c,r],k)=>{
      const g=new T.SphereGeometry(1,18,13);g.rotateX(Math.PI/2);g.scale(...r);g.translate(...c);
      const off=P.length/3,count=g.attributes.position.count;
      for(let i=0;i<count*3;i++){P.push(g.attributes.position.array[i]);N.push(g.attributes.normal.array[i]);}
      for(let i=0;i<count;i++)part.push(k);for(const x of g.index.array)I.push(x+off);g.dispose();
    });
    const base=P.length/3,positions=[],normals=[],parts_=[],shells=[],index=[];
    for(let l=0;l<LAYERS;l++){positions.push(...P);normals.push(...N);parts_.push(...part);for(let i=0;i<base;i++)shells.push(l/(LAYERS-1));for(const x of I)index.push(x+l*base);}
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    g.setAttribute('aPart',new T.Float32BufferAttribute(parts_,1));g.setAttribute('aShell',new T.Float32BufferAttribute(shells,1));g.setIndex(index);
    const material=new T.MeshStandardMaterial({roughness:1,metalness:0});
    material.onBeforeCompile=shader=>{
      shader.uniforms.uTime=style.time;shader.vertexShader='uniform float uTime;attribute float aShell;attribute float aPart;varying vec3 vFur;varying float vShell;varying float vPart;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
vFur=position;vShell=aShell;vPart=aPart;transformed+=normal*aShell*.0115;transformed.y-=aShell*aShell*.0018;transformed.xy+=vec2(sin(uTime*2.5+position.z*90.),cos(uTime*2.1+position.z*70.))*.0007*aShell*aShell;`);
      shader.fragmentShader=`varying vec3 vFur;varying float vShell;varying float vPart;
float h31(vec3 p){p=fract(p*vec3(.1031,.103,.0973));p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float band(float z,float lo,float hi){return smoothstep(lo-.0025,lo+.0025,z)*(1.-smoothstep(hi-.0025,hi+.0025,z));}
`+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
{
  // Flaps, not strands: cells wrap the body by angle and run along it, leaning back from head to tail.
  vec3 q=vec3(atan(vFur.y,vFur.x+1e-6)/6.2832*34.,0.,(vFur.z+vShell*.012)*105.);q.x+=.5*mod(floor(q.z),2.);vec3 cell=floor(q);
  vec2 jit=vec2(h31(cell+1.7),h31(cell+5.3))*.4-.2;float wide=.8+.4*h31(cell+7.9);
  float reach=.35+.65*h31(cell);vec2 f=abs(fract(q).xz-.5-jit)/vec2(.46*wide*(1.-vShell*.5),.5*(1.-vShell*.35));
  float m=pow(pow(f.x,2.5)+pow(f.y,2.5),.4),aa=max(.08,fwidth(m)),cover=1.-smoothstep(1.-aa,1.+aa,m);
  // A fine second pass of hairs reaches past the flaps, so the outline fringes softly. They fade with distance.
  vec3 q2=vec3(atan(vFur.y,vFur.x+1e-6)/6.2832*170.,0.,(vFur.z+vShell*.01)*430.),cell2=floor(q2);
  vec2 g=abs(fract(q2).xz-.5-(vec2(h31(cell2+8.1),h31(cell2+2.4))*.5-.25))/vec2(.4*(1.-vShell*.6),.5);
  float hairLod=1.-smoothstep(.12,.35,fwidth(q2.x)),hair=(1.-smoothstep(.75,1.,length(g)))*step(vShell,.4+.6*h31(cell2+3.3))*hairLod;
  if(vShell>.001&&((vShell>reach||cover<.35)&&hair<.3))discard;
  float z=vFur.z;vec3 gold=vec3(.87,.46,.023),dark=vec3(.024,.015,.009),headc=vec3(.9,.67,.25),col;
  if(vPart>1.5)col=headc;
  else if(vPart>.5)col=mix(gold,dark,band(z,.011,.024));
  else{
    col=mix(gold,dark,clamp(band(z,-.0205,-.0095)+band(z,-.0405,-.0295),0.,1.));
    col=mix(col,dark,1.-smoothstep(-.0525,-.0475,z));  // the whole rear end is black
  }
  diffuseColor.rgb=col*mix(.5,.98,vShell)*(.88+.2*reach)*(1.+.25*hair*vShell);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.95,.72,.34)*.55*mix(.4,1.,vShell),hair*vShell*.55);
}`).replace('#include <opaque_fragment>',`{float rim=pow(1.-clamp(dot(normalize(normal),normalize(vViewPosition)),0.,1.),2.6);outgoingLight+=vec3(1.,.8,.5)*rim*vShell*vShell*.5;}
#include <opaque_fragment>`);
    };
    const mesh=new T.InstancedMesh(g,material,Math.max(1,beeCount));mesh.frustumCulled=false;mesh.count=0;group.add(mesh);return mesh;
  })();
  function place(mesh,n,x,z,y,yaw=0,s=1,roll=0,pitch=0){position.set(x,y,-z);quat.setFromEuler(euler.set(pitch,yaw,roll,'YXZ'));scale.setScalar(s);matrix.compose(position,quat,scale);mesh.setMatrixAt(n,matrix);}
  /** `contacts`: the frame's water contacts (water-contact.js), told of every plop, leap, dabble and wake. */
  function update(camera,time,contacts=null){
    sink=contacts;
    bankForest.update(camera);rocks.update(camera);
    const dt=Math.min(.05,time-lastTime);lastTime=time;
    // Fish mind a body in the water, not the eye that watches it.
    const wet=diver&&diver.mode==='swim'?{p:[diver.x,diver.y,diver.z+.55],v:[diver.vx??0,diver.vy??0,diver.vz??0]}:null;live=[];fish.begin();
    const watcher=player??{active:false,top:visits.bee.v.pos,nose:visits.butterfly.v.pos};
    visits.bee.tick(dt,watcher,time);visits.butterfly.tick(dt,watcher,time);let nd=0,nr=0,nk=0;
    const near=([cx,cy,surface])=>Math.hypot(cx-camera.position.x,-cy-camera.position.z)<=230&&camera.position.y<=surface+150;
    // One school's fish onto the shared fish meshes, from its local frame (X along `h.along`).
    const swim=(h,school)=>{
      const [cx,cy,surface]=h.centre_m,[tx,ty]=h.along;
      const dx=wet?wet.p[0]-cx:1e4,dy=wet?wet.p[1]-cy:1e4;
      stepSchool(school,dt,[dx*tx+dy*ty,-dx*ty+dy*tx,wet?wet.p[2]-surface:1e4]);
      // Now and then one fish rises to take something off the surface (a ring), and one in four leaps clear.
      school.nextRise??=time+2+chance()*8;
      if(time>=school.nextRise&&!school.leap){
        const i=Math.floor(chance()*school.fish.length),f=school.fish[i];
        const x=cx+tx*f.p[0]-ty*f.p[1],y=cy+ty*f.p[0]+tx*f.p[1];
        if(chance()<.25)school.leap={i,t:0};else ripple(x,y,surface+.03,.5+f.size*.3,2,'fish');
        school.nextRise=time+3+chance()*9;
      }
      school.fish.forEach((f,i)=>{
        if(f.agent?.gone>0){f.agent.gone-=dt;return;}
        let x=cx+tx*f.p[0]-ty*f.p[1],y=cy+ty*f.p[0]+tx*f.p[1];
        const floor=ground.height(x,y)??surface-2;
        let z=Math.max(floor+.10,surface+f.p[2]),pitch=0;
        const vx=tx*f.v[0]-ty*f.v[1],vy=ty*f.v[0]+tx*f.v[1];
        const leap=school.leap?.i===i?school.leap:null;
        if(leap){
          // A 0.6 s arc out of the water and back along the fish's heading, nose up then down.
          const u=leap.t/.6,speed=Math.max(.6,Math.hypot(vx,vy));
          if(leap.t===0)ripple(x,y,surface+.03,.6,1.6,'fish');
          x+=vx/speed*u*.9;y+=vy/speed*u*.9;z=surface+Math.sin(Math.PI*u)*(.35+.2*f.size)-.05;pitch=-Math.cos(Math.PI*u)*1.1;  // +z-facing model: negative pitch is nose up
          leap.t+=dt;if(leap.t>=.6){ripple(x,y,surface+.03,.9,2.2,'fish');school.leap=null;}
        }else if(z>surface-.1)return;
        // f.size is a scale of the 0.42 m fish these schools were made for.
        const size=f.size*.42,b=swimBody(f,vx,vy,f.v[2],dt,size),a=f.agent??={p:[0,0,0],size,gone:0,look:h.fish_scale?LOOKS.trout:LOOKS.perch};a.p[0]=x;a.p[1]=y;a.p[2]=z;if(!leap)live.push(a);
        fish.add(x,z,-y,{yaw:b.yaw,pitch:leap?pitch:b.pitch,roll:b.roll,size,look:h.fish_scale?LOOKS.trout:LOOKS.perch,phase:b.phase,beat:leap?1.4:b.beat,bend:b.bend,surface});
      });
    };
    for(const h of habitats.habitats){
      const [cx,cy,surface]=h.centre_m;
      if(Math.hypot(cx-camera.position.x,-cy-camera.position.z)>230||camera.position.y>surface+150)continue;
      swim(h,schools.get(h.id));
      for(let i=0;i<3;i++){
        // Hover in place, then dart to the next perch in the air: a dragonfly's hunting beat, not a loop.
        const [x,y,z]=h.shore_m,period=1.6+((h.seed+i*.37)%1)*1.4,clock=time/period+h.seed*.13+i*.41,n=Math.floor(clock),u=clock-n;
        const at=k=>[x+(rnd(k,h.seed+i)-.5)*7,y+(rnd(k,h.seed+i+9)-.5)*5,z+.5+rnd(k,h.seed+i+17)*1.1];
        const a=at(n),b=at(n+1),dart=smooth(.78,1,u);
        // On about one perch in three she dips to tap the water (laying eggs), then rises again.
        const tap=rnd(n,h.seed+i+31)<.33?Math.sin(Math.PI*smooth(.2,.55,u))**2:0;
        const px=a[0]+(b[0]-a[0])*dart+Math.sin(time*7+i)*.03,py=a[1]+(b[1]-a[1])*dart+Math.cos(time*6+i)*.03,hover=a[2]+(b[2]-a[2])*dart+Math.sin(time*5+i*2)*.04;
        const pz=hover+(z-.01-hover)*tap;
        if(tap>0)sink?.point(`dragonfly.${h.id}.${i}`,px,py,pz,{radius:.02,reach:.08,kind:'dragonfly'});
        const heading=Math.atan2(b[0]-a[0],-(b[1]-a[1]));
        place(dragon,nd,px,py,pz,heading,.9);place(wings,nd,px,py,pz,heading,.9);nd++;
      }
      const watcher=player?.active?player.top:camera.position,frogs=frogState.get(h.id);
      for(const [i,p] of h.frog_roosts_m.entries()){
        const f=frogs[i],near=!player?.hidden&&Math.hypot(watcher.x-p[0],-watcher.z-p[1])<3.2&&Math.abs(watcher.y-p[2])<4;f.t+=dt;
        let x=p[0],y=p[1],z=p[2],yaw=f.yaw,s=1;
        if(f.mode==='sit'){
          // A throat that pulses, a turn every few seconds, and a leap for the water when someone comes close.
          s=1+Math.max(0,Math.sin(time*5+i*2))*.04;
          if(f.t>f.next){f.t=0;f.next=5+chance()*9;f.yaw+=(chance()-.5)*1.6;}
          z+=Math.max(0,Math.sin(Math.min(1,f.t/.25)*Math.PI))*.06;
          if(near){const wx=h.centre_m[0]-p[0],wy=h.centre_m[1]-p[1],d=Math.hypot(wx,wy)||1;f.mode='leap';f.t=0;f.dir=[wx/d,wy/d];f.yaw=Math.atan2(wx,-wy);}
        }else if(f.mode==='leap'){
          const u=Math.min(1,f.t/.5);x+=f.dir[0]*u*1.7;y+=f.dir[1]*u*1.7;z=p[2]+(h.centre_m[2]-p[2])*u+Math.sin(Math.PI*u)*.45;
          if(u>=1){ripple(x,y,h.centre_m[2]+.03,.5,1.8,'frog');f.mode='under';f.t=0;f.next=8+chance()*10;}
        }else{
          // Under the water until all is quiet, then back on its roost.
          if(f.t<f.next||near){f.t=near?0:f.t;continue;}
          f.mode='sit';f.t=0;f.next=4+chance()*6;
        }
        place(frog,nr++,x,y,z,yaw,s);
      }
    }
    for(const {h,school} of deepSchools)if(near(h.centre_m))swim(h,school);
    for(const s of shoals){
      if(!near(s.home.centre_m))continue;
      stepShoal(s,dt,wet,(x,y)=>ground.height(x,y));const look=LOOKS[s.home.look]??0;
      for(const f of s.fish){
        if(f.gone>0)continue;f.look=look;live.push(f);
        // Now and then a turn runs through the shoal and each flank it reaches goes over to the sun; so does a startled one.
        const wave=Math.sin(f.p[0]*.55+f.p[1]*.4+f.p[2]*.3-time*2.1+s.home.seed)*Math.sin(time*.31+s.home.seed),flash=1.25*smooth(.55,.95,wave)+(f.fright>.3?.7*Math.sin(f.phase*9+time*11):0);
        const b=swimBody(f,f.v[0],f.v[1],f.v[2],dt,f.size,flash);
        // One that passes right by the lens would hide him: it dwindles instead.
        const lens=smooth(.5,1.8,Math.hypot(f.p[0]-camera.position.x,f.p[2]-camera.position.y,-f.p[1]-camera.position.z));if(lens<=0)continue;
        fish.add(f.p[0],f.p[2],-f.p[1],{yaw:b.yaw,pitch:b.pitch,roll:b.roll,size:f.size*lens,look,phase:b.phase,beat:b.beat,bend:b.bend,surface:s.home.centre_m[2]});
      }
    }
    if(diver&&diverCat){
      diverCat.mouth(mouthAt,mouthTurn);hunt.step(dt,live,{mouth:[mouthAt.x,-mouthAt.z,mouthAt.y],v:[diver.vx??0,diver.vy??0,diver.vz??0],under:diver.mode==='swim'&&!!diver.under});
      const c=hunt.caught;held.struggle=hunt.struggle;diverCat.carry(c?held:null);
      if(c){const b=c.fish.body??{phase:0};fish.add(mouthAt.x,mouthAt.y,mouthAt.z,{quaternion:mouthTurn,size:Math.max(c.size,Math.min(.52,c.size*1.45)), /* a prize that shows past his cheeks */ look:c.fish.look??0,phase:b.phase+=dt*(4+26*held.struggle),beat:.25+1.5*held.struggle,bend:.5*held.struggle*Math.sin(time*9)});}
    }
    for(const {r,raft} of rafts){
      if(!near(r.centre_m))continue;
      const [cx,cy,surface]=r.centre_m;
      stepRaft(raft,dt,player?.hidden?[1e4,1e4,1e4]:[camera.position.x-cx,-camera.position.z-cy,camera.position.y-surface]);
      for(const d of raft.ducks){
        const x=cx+d.p[0],y=cy+d.p[1],speed=Math.hypot(d.v[0],d.v[1]);
        // Dabbling: every quarter minute or so a calm duck upends, tail to the sky, then rights itself.
        const u=((time+d.phase*9)/(15+d.phase*2))%1,up=d.behaviour==='flee'?0:smooth(0,.03,u)*(1-smooth(.12,.16,u));
        if(up>.5&&!d.wasUp)ripple(x,y,surface+.02,.35,1.4,'duck');d.wasUp=up>.5;
        // Its breast cuts the water all the time: moving, that is a wake (trace), still, nothing.
        sink?.point(d,x,y,surface,{radius:.12*d.size,reach:.3,kind:'duck'});
        // A wake behind a duck on the move.
        d.wakeAt=(d.wakeAt??0)+dt;if(d.wakeAt>(speed>.3?.35:2.6)){d.wakeAt=0;ripple(x-d.v[0]/Math.max(.01,speed)*.25,y-d.v[1]/Math.max(.01,speed)*.25,surface+.02,.3,speed>.3?1.6:2.2);}
        place(duck,nk++,x,y,surface+.012*Math.sin(time*1.3+d.phase)-.06*up,Math.atan2(d.v[0],-d.v[1]),d.size,0,1.75*up);  // models face +z: a positive pitch puts the head down, tail up
      }
    }
    let nring=0;
    for(let i=rings.length-1;i>=0;i--){const r=rings[i];r.age+=dt;if(r.age>=r.life){rings.splice(i,1);continue;}
      const u=r.age/r.life,fade=(1-u)*(1-u)*smooth(0,.08,u);
      position.set(r.x,r.z,-r.y);quat.identity();scale.setScalar(r.size*(.15+u*1.1));
      ringMesh.setMatrixAt(nring,matrix.compose(position,quat,scale));ringMesh.setColorAt(nring++,tint.setScalar(.32*fade));}
    ringMesh.count=nring;ringMesh.instanceMatrix.needsUpdate=true;if(ringMesh.instanceColor)ringMesh.instanceColor.needsUpdate=true;
    fish.end(!style.underwater.value);
    for(const [mesh,n] of [[dragon,nd],[wings,nd],[frog,nr],...(duck?[[duck,nk]]:[])]){mesh.count=n;mesh.instanceMatrix.needsUpdate=true;}
    for(const {species,mesh} of meadowMeshes){
      let n=0,nf=0;const butterfly=species.kind==='butterfly',seed=mesh.geometry.getAttribute('aSeed'),calmAttr=mesh.geometry.getAttribute('aCalm'),ids=species.ids;
      const size=90,cx=Math.floor(camera.position.x/size)*size,cy=Math.floor(-camera.position.z/size)*size;
      for(let i=0;i<mesh.instanceMatrix.count;i++){
        const angle=i*2.399;let px=cx+Math.sin(i*133.7)*size+Math.sin(time*.3+i)*2,py=cy+Math.cos(i*78.7)*size+Math.cos(time*.45+i)*2,heading=angle+time*.3,bob=0,s=1.2;
        const fly=butterfly?{ma:7,mb:5,ra:.22,rb:.17,fl:.5,wr:1.9,bob:.12,bobr:5,s:1.35+i%4*.18}:species.kind==='bee'?{ma:6,mb:4.5,ra:.13,rb:.1,fl:.9,wr:1.1,bob:.22,bobr:2.3,s:1.7+i%3*.15}:null;
        if(fly){
          // A wandering meander plus a quick flutter; the heading follows the velocity, so the insect flies where it faces.
          const f=1+i%5*.12,a=time*fly.ra*f+i,b=time*fly.rb*f+i*1.7,w=time*fly.wr+i*3;
          px=cx+Math.sin(i*133.7)*size+Math.sin(a)*fly.ma+Math.sin(w)*fly.fl;py=cy+Math.cos(i*78.7)*size+Math.cos(b)*fly.mb+Math.cos(w*1.3)*fly.fl;
          const vx=Math.cos(a)*fly.ma*fly.ra*f+Math.cos(w)*fly.fl*fly.wr,vy=-Math.sin(b)*fly.mb*fly.rb*f-Math.sin(w*1.3)*fly.fl*fly.wr*1.3;
          heading=Math.atan2(vx,-vy);bob=Math.sin(time*fly.bobr+i*2)*fly.bob;s=fly.s;
        }
        const visit=visits[species.kind];let guest=visit&&visit.v.id===i?visit.v:null;
        let z=0;
        if(!guest){
          if(!cover.contains(px,py))continue;
          const floor=ground.height(px,py);if(floor===null||camera.position.y>floor+70)continue;
          z=floor+species.height_m[0]+(.5+.5*Math.sin(time*(butterfly?.35:1)+i))* (species.height_m[1]-species.height_m[0])+bob;
          // Scared off its wander by a player on the move; back to it once calm (insect-visits.js).
          const rule=FLEE[species.kind];
          if(rule){const o=species.flee;fleeStep(o,i*4,px,py,z,watcher.active&&watcher.moving&&!watcher.hidden?[watcher.top.x,-watcher.top.z,watcher.top.y-.6]:null,dt,rule);px+=o[i*4];py+=o[i*4+1];z+=o[i*4+2];}
          if(visit&&visit.claim(i,px,z,-py,watcher))guest=visit.v;
        }
        let roll=Math.sin(time*1.7+i*2.1)*.4,pitch=Math.sin(time*2.3+i)*.3-.1,calm=0,wings=1;
        if(guest){px=guest.pos.x;py=-guest.pos.z;z=guest.pos.y;heading=guest.heading;roll=guest.roll;pitch=guest.pitch;calm=guest.landed?1:0;wings=guest.landed?0:1;s=(fly?.s??s)*guest.fade*(butterfly?1-.45*guest.shrink:1);}
        else if(visit&&i===visit.v.lastId&&time-visit.v.releasedAt<1.2)s*=smooth(0,1.2,time-visit.v.releasedAt);
        if(species.kind==='bee'){
          // Heavy and unhurried: the body rolls and nods as it wallows along, and the wing haze shimmers (and stills when landed).
          place(mesh,n,px,py,z,heading,s,roll,pitch);if(Math.hypot(px-camera.position.x,z-camera.position.y,-py-camera.position.z)<24)place(fur,nf++,px,py,z,heading,s,roll,pitch);place(haze,n,px,py,z,heading,s*wings*(1+.1*Math.sin(time*97+i*5)),roll,pitch);
        }else place(mesh,n,px,py,z,heading,s,guest?roll:0,guest?pitch:0);
        if(calmAttr)calmAttr.array[n]=calm;
        mesh.setColorAt(n,tint.set(butterfly?wingTints[i%wingTints.length]:'#ffffff'));
        if(seed)seed.array[n]=(i*.618034)%1;
        ids[n]=i;
        n++;
      }
      if(species.kind==='bee'){haze.count=n;haze.instanceMatrix.needsUpdate=true;fur.count=nf;fur.instanceMatrix.needsUpdate=true;}
      mesh.count=n;mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;if(seed)seed.needsUpdate=true;if(calmAttr)calmAttr.needsUpdate=true;
    }
    for(const kind of moteKinds)kind.n=0;
    for(let i=0;i<MOTES;i++){
      const mote=motes[i];
      if(!Number.isFinite(mote.x)||Math.hypot(mote.x-camera.position.x,mote.y+camera.position.z)>45){
        // Spread the first batch through the disc, then respawn off-centre, drifting in world space. Never attach motion to the camera.
        const first=!Number.isFinite(mote.x),angle=rnd(i,10+mote.gen++)*6.2832,r=first?38*Math.sqrt(rnd(i,6)):33+rnd(i,7)*4;
        mote.x=camera.position.x+Math.sin(angle)*r;mote.y=-camera.position.z+Math.cos(angle)*r;
        mote.z=(ground.height(mote.x,mote.y)??0)+.5+rnd(i,8)*3.2;
      }
      const air=sampleAir(mote.x,mote.y,mote.z);
      mote.x+=(air.wx*mote.drag+Math.sin(time*.6+mote.phase)*mote.wander)*dt;mote.y+=(air.wy*mote.drag+Math.cos(time*.45+mote.phase*1.3)*mote.wander)*dt;
      const floor=(ground.height(mote.x,mote.y)??0)+.35;
      mote.z=Math.max(floor,Math.min(floor+4,mote.z+(air.lift*.15-.08)*dt));
      if(!cover.contains(mote.x,mote.y)||camera.position.y>mote.z+45)continue;
      const kind=moteKinds[mote.k],dist=Math.hypot(mote.x-camera.position.x,mote.y+camera.position.z);
      // Fade in from the spawn ring and out of the lens, so nothing pops.
      const s=kind.size*mote.size*smooth(45,33,dist)*smooth(.6,2,dist)*(mote.k===0?.8+.2*Math.sin(time*(1.5+mote.phase%2)+mote.phase):1);
      position.set(mote.x,mote.z+Math.sin(time*1.7+mote.phase)*.08,-mote.y);
      if(mote.k===1)quat.setFromEuler(euler.set(time*(.8+mote.phase%1.3)+mote.phase,time*1.1+mote.phase*2,time*1.5));
      else quat.copy(camera.quaternion??identity);
      kind.mesh.setMatrixAt(kind.n,matrix.compose(position,quat,scale.setScalar(s)));kind.mesh.setColorAt(kind.n++,mote.tint);
    }
    for(const kind of moteKinds){kind.mesh.count=kind.n;kind.mesh.instanceMatrix.needsUpdate=true;kind.mesh.instanceColor.needsUpdate=true;}
  }
  /** The closest live insects of one kind, as scene-space positions with a stable id, for spatial audio. */
  function nearby(kind,camera,maxM,limit){
    const found=[];
    for(const {species,mesh} of meadowMeshes){
      if(species.kind!==kind)continue;const a=mesh.instanceMatrix.array;
      for(let n=0;n<mesh.count;n++){const x=a[n*16+12],y=a[n*16+13],z=a[n*16+14],d=Math.hypot(x-camera.position.x,y-camera.position.y,z-camera.position.z);if(d<maxM)found.push({x,y,z,d,id:species.ids[n]});}
    }
    return found.sort((p,q)=>p.d-q.d).slice(0,limit);
  }
  // butterfly: the meadow's own butterfly mesh, for toy-effects.js to fly a few more of the same (A7's seeds).
  return {group,update,nearby,visits,butterfly:meadowMeshes.find(m=>m.species.kind==='butterfly')?.mesh??null,setPlayer(p){player=p;},
    /** The body in the water: his movement state (or null) and his character (character.js: mouth, carry). */
    setDiver(state,character){if(!state&&diver){hunt.drop();character?.carry(null);}diver=state;diverCat=character;},
    /** For the hunt (hunt.js): `nearest(p, dir)` → {fish, d, pull} in world metres, `take(fish)`, `caught`, `struggle`; `onEvent` gets fish_caught, fish_surfaced, fish_eaten. */
    hunt:{nearest:(p,dir)=>hunt.nearest(live,p,dir),take:hunt.take,get caught(){return hunt.caught;},get struggle(){return hunt.struggle;},set onEvent(f){onHunt=f??(()=>{});},get fish(){return live;}},
    fishFlash:fish.flash,shoals,rocks,dispose(){rocks.dispose();},rebuildImpostors(){bankForest.rebuildImpostors();},stats:{habitats:habitats.habitats.length,plantings:habitats.plantings.length}};
}
