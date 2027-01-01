/** The Christmas festival on the lake's south shore (S2 D3), drawn only in the winter world.
 *
 * shared/play/festival.json owns where things stand; this module only rigs and draws them:
 *  - a bonfire: log teepee in a stone ring, three crossed flame cards, sparks rising in the vertex
 *    shader (no CPU per spark), a crackling voice through the soundscape;
 *  - its light is a warm pool laid on the snow (a soft additive warm light), not a scene light, so no other
 *    material compiles or pays for it; it grows as the sun goes down;
 *  - a ring of posts carrying one festoon of C9 bulbs, and the same bulbs strung along the branches of the
 *    real trees that stand round the spot (no prop tree: the human's call, 2026-12-06);
 *  - the ring's coloured light on the snow, summed once per vertex at build, and smoke over the fire.
 *    The catenary, the C9 palette and the bulb/halo look come from the atmospherics branch's
 *    rope-lights.js (2026-12-04), the parts of it the human kept: four colours, no white.
 * a canopy of strings from the pine to the posts, and a street, a pyramid and a rink of them: festival-props.js.
 * Scene coordinates are x east, y up, z = -map y; `height(x, y)` takes map coordinates.
 */
import * as T from '../vendor/three.module.min.js';
import {style,toonMaterial} from './style.js';
import {planProps,buildProps} from './festival-props.js';
import {hash} from './festival-pen.js';
import {createMusicBox} from './festival-music.js';

export const C9=['#ff2418','#16c83c','#2a5cff','#ffa214'];  // red, green, blue, amber

/** a*(cosh(L/(2a))-1) = sag, solved by bracket and bisection (falls monotonically in a). */
function catenaryParameter(L,sag){
  const sagAt=a=>a*(Math.cosh(L/(2*a))-1);
  let lo=1e-6,hi=Math.max(.01,L*L/(8*sag)),guard=0;
  while(sagAt(hi)>sag&&guard++<60&&hi<1e8)hi*=2;
  for(let i=0;i<48;i++){const mid=(lo+hi)/2;if(sagAt(mid)>sag)lo=mid;else hi=mid;}
  return (lo+hi)/2;
}
/** Scene point at fraction t along a span hanging `sag` below its chord at the middle. */
export function catenaryAt(span,t){
  const [ax,ay,az]=span.a,[bx,by,bz]=span.b,L=span.length;
  span.k||=catenaryParameter(L,span.sag);
  const drop=span.k*(Math.cosh(L*(t-.5)/span.k)-Math.cosh(L/(2*span.k)));
  return [ax+(bx-ax)*t,ay+(by-ay)*t+drop,az+(bz-az)*t];
}

/** Everything placed, in scene coordinates; pure, so tests can check clearances without a renderer. */
export function planFestival(config,height,trees=[]){
  const [sx,sy]=config.spot_xy_m;
  const at=(dx,dy,up=0)=>{const x=sx+dx,y=sy+dy;return [x,height(x,y)+up,-y];};
  const groundUnder=p=>height(p[0],-p[2]);
  const L=config.lights,F=config.bonfire;
  const fire=at(F.offset_m[0],F.offset_m[1]);
  const posts=Array.from({length:L.posts},(_,i)=>{const a=i/L.posts*Math.PI*2+L.first_post_deg*Math.PI/180,dx=Math.cos(a)*L.ring_radius_m,dy=Math.sin(a)*L.ring_radius_m;
    return {foot:at(dx,dy),top:at(dx,dy,L.post_height_m)};});
  const bulbs=[],colour=[],spans=[];
  /** Hang a string from a to b with bulbs `drop` under it, tightened where its low point would come within a walker's reach. */
  const hang=(a,b,drop=0)=>{
    const length=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]),span={a,b,length,sag:Math.max(.2,length*L.sag_ratio)},i=spans.length;
    const lowest=()=>Math.min(...Array.from({length:21},(_,k)=>{const c=catenaryAt(span,k/20);return c[1]-drop-groundUnder(c);}));
    for(let tries=0;lowest()<L.min_clear_m&&tries<16;tries++){span.sag*=.8;span.k=0;}
    spans.push(span);
    const n=Math.max(2,Math.round(length/L.bulb_spacing_m));
    for(let k=0;k<n;k++){const p=catenaryAt(span,(k+.5)/n);bulbs.push(p[0],p[1]-drop,p[2]);colour.push((i*2+k)%C9.length);}
  };
  posts.forEach((p,i)=>hang(p.top,posts[(i+1)%posts.length].top,.14));  // under the garland that runs with them
  // The real trees round the spot: bulbs strung along the outer part of their own branches, as the collision
  // graph has them (map coordinates), so nothing floats beside a guessed cone.
  const ringBulbs=bulbs.length/3,D=config.trees;
  for(const tree of trees){
    const found=[];
    for(const branch of tree.branches){
      const path=branch.path,steps=path.slice(1).map((p,i)=>Math.hypot(p[0]-path[i][0],p[1]-path[i][1],p[2]-path[i][2])),length=steps.reduce((sum,v)=>sum+v,0);
      for(let d=length*D.outer_from;d<=length;d+=D.bulb_spacing_m){
        let i=0,left=d;while(i<steps.length-1&&left>steps[i])left-=steps[i++];
        const f=Math.min(1,left/Math.max(1e-6,steps[i])),p=[0,1,2].map(k=>path[i][k]+(path[i+1][k]-path[i][k])*f);
        if(p[2]-height(p[0],p[1])>=L.min_clear_m)found.push([p[0],p[2]+D.lift_m,-p[1]]);
      }
    }
    // Over the cap, keep an even sample up the whole tree rather than its first branches.
    found.sort((m,n)=>m[1]-n[1]);const keep=Math.min(found.length,D.max_bulbs_per_tree);
    for(let k=0;k<keep;k++){bulbs.push(...found[Math.floor(k*found.length/keep)]);colour.push(k%C9.length);}
  }
  const treeEnd=bulbs.length/3,props=planProps(config,height);
  props.bulbs.forEach((p,i)=>{bulbs.push(...p);colour.push(i%C9.length);});
  // A canopy of strings from the big pine in the ring out to every post, and the strings the props carry.
  const N=L.canopy,trunk=at(...N.around_m,N.height_m);
  for(const p of posts){const dx=p.top[0]-trunk[0],dz=p.top[2]-trunk[2],d=Math.hypot(dx,dz);hang([trunk[0]+dx/d*N.trunk_radius_m,trunk[1],trunk[2]+dz/d*N.trunk_radius_m],p.top);}
  for(const [a,b] of props.spans)hang(a,b);
  const seats=Array.from({length:config.seats.count},(_,i)=>{const a=(i+.5)/config.seats.count*Math.PI*2,dx=Math.cos(a)*config.seats.radius_m,dy=Math.sin(a)*config.seats.radius_m;
    return {at:at(F.offset_m[0]+dx,F.offset_m[1]+dy),yaw:a+Math.PI/2};});
  // What stops a walker (map coordinates): the fire, the logs and the ring's posts join the props' own boxes.
  const box=(id,p,hx,hy,top)=>({id:`festival:${id}`,kind:'structure',min:[p[0]-hx,-p[2]-hy,p[1]-1],max:[p[0]+hx,-p[2]+hy,p[1]+top]}),half=config.seats.length_m/2;
  const solids=[box('fire',fire,F.radius_m*.8,F.radius_m*.8,1.4),...posts.map((p,i)=>box(`post${i}`,p.foot,.09,.09,L.post_height_m)),
    ...seats.flatMap((s,i)=>[-.66,0,.66].map(k=>{const c=Math.cos(s.yaw),n=Math.sin(s.yaw),w=half/3;return box(`seat${i}${k}`,[s.at[0]+c*k*half,s.at[1],s.at[2]-n*k*half],Math.abs(c)*w+Math.abs(n)*.22,Math.abs(n)*w+Math.abs(c)*.22,.45);})),...props.solids];
  return {fire,posts,spans,bulbs:new Float32Array(bulbs),colour,ringBulbs,treeEnd,trunk,seats,groundUnder,props,solids};
}


/** A square grid draped on the ground (metre-ish cells, cells outside `radius` carry no light). */
function drapedGrid(centre,radius,height,lift){
  const n=Math.ceil(radius*2/.6),g=new T.PlaneGeometry(radius*2,radius*2,n,n);g.rotateX(-Math.PI/2);
  const p=g.attributes.position;for(let i=0;i<p.count;i++)p.setY(i,height(centre[0]+p.getX(i),-(centre[2]+p.getZ(i)))+lift-centre[1]);
  g.computeBoundingSphere();return g;
}

/** The fire's sound: a low roar of filtered noise and random crackles, at the fire, heard through `out`. */
export function createFireVoice(context,out,position,refDistance){
  const noise=context.createBuffer(1,context.sampleRate*2,context.sampleRate),d=noise.getChannelData(0);
  for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
  const panner=context.createPanner();panner.panningModel='HRTF';panner.distanceModel='inverse';panner.refDistance=refDistance;panner.rolloffFactor=1.3;panner.maxDistance=140;
  panner.positionX.value=position[0];panner.positionY.value=position[1]+.6;panner.positionZ.value=position[2];
  const level=context.createGain();level.gain.value=0;level.connect(panner).connect(out);
  const roar=context.createBufferSource(),low=context.createBiquadFilter(),roarLevel=context.createGain();
  roar.buffer=noise;roar.loop=true;low.type='lowpass';low.frequency.value=420;roarLevel.gain.value=.22;
  roar.connect(low).connect(roarLevel).connect(level);roar.start();
  let wait=0;
  return {set(on){level.gain.setTargetAtTime(on?1:0,context.currentTime,.4);},
    update(dt,near){
      if(!near||context.state!=='running')return;
      wait-=dt;if(wait>0)return;wait=.04+Math.random()*Math.random()*.6;
      // One crackle: a few milliseconds of band-passed noise with a sharp attack.
      const t=context.currentTime,s=context.createBufferSource(),band=context.createBiquadFilter(),g=context.createGain();
      s.buffer=noise;band.type='bandpass';band.frequency.value=1800+Math.random()*3200;band.Q.value=2.5;
      g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.12+Math.random()*.35,t+.002);g.gain.exponentialRampToValueAtTime(.001,t+.02+Math.random()*.05);
      s.connect(band).connect(g).connect(level);s.start(t,Math.random()*1.8,.09);s.onended=()=>{s.disconnect();band.disconnect();g.disconnect();};
    },
    dispose(){roar.stop();level.disconnect();}};
}

export function buildFestival(config,height,trees=[]){
  const plan=planFestival(config,height,trees),F=config.bonfire;
  const group=new T.Group();group.name='festival';group.visible=false;
  // night: how far evening has come; lit: how many of the lights are on (1 all, 0 only the fire); lamps: what the lamps give.
  const night={value:0},lit={value:1},lamps={value:0},flicker={value:1},pixelScale={value:800};
  const matrix=new T.Matrix4(),q=new T.Quaternion(),s=new T.Vector3(1,1,1),v=new T.Vector3(),up=new T.Vector3(0,1,0);
  const dark=toonMaterial({color:'#4a3322',emissive:'#4a1c08'}),stone=toonMaterial({color:'#7d7a74',emissive:'#2a1408'});
  const snowy=[];  // what takes a snow cap (main.js markSnowCaps)
  const instanced=(geometry,material,items,place)=>{const m=new T.InstancedMesh(geometry,material,items.length);items.forEach((it,i)=>{place(it,i);m.setMatrixAt(i,matrix);});m.instanceMatrix.needsUpdate=true;m.castShadow=true;group.add(m);return m;};

  // The cable the bulbs hang on; posts, seats and the rest are the pen's, lit by the lamps.
  const lights=config.lights;
  // Greenery along the festoon and wound up each post, with a red bow under its top.
  const winding=p=>Array.from({length:40},(_,i)=>{const a=i/39*Math.PI*6,r=.1;return [p.foot[0]+Math.cos(a)*r,p.foot[1]+.15+i/39*(lights.post_height_m-.25),p.foot[2]+Math.sin(a)*r];});
  const collar=[-.35,0,.35].map(y=>({points:Array.from({length:25},(_,k)=>{const a=k/24*Math.PI*2,r=lights.canopy.trunk_radius_m+.06;return [plan.trunk[0]+Math.cos(a)*r,plan.trunk[1]+y,plan.trunk[2]+Math.sin(a)*r];}),size:1.8}));
  const dressing=buildProps(plan.props,{height,night:lamps,shine:lit,seats:plan.seats,seatLength:config.seats.length_m,posts:plan.posts,postHeight:lights.post_height_m,
    lamps:[{at:[plan.fire[0],plan.fire[1]+1.6,plan.fire[2]],power:26,reach:24}],
    garlands:[...plan.spans.slice(0,plan.posts.length).map(span=>({points:Array.from({length:25},(_,k)=>catenaryAt(span,k/24)),size:1.15})),...plan.posts.map(p=>({points:winding(p),size:.9})),...collar],
    bows:plan.posts.map(p=>{const yaw=Math.atan2(p.foot[0]-plan.fire[0],p.foot[2]-plan.fire[2]);return {at:[p.top[0]+Math.sin(yaw)*.16,p.top[1]-.35,p.top[2]+Math.cos(yaw)*.16],yaw,size:1.5};})});
  group.add(dressing.group);snowy.push(...dressing.snowy);
  const cable=[];for(const span of plan.spans)for(let k=0;k<24;k++)cable.push(...catenaryAt(span,k/24),...catenaryAt(span,(k+1)/24));
  const cableGeometry=new T.BufferGeometry();cableGeometry.setAttribute('position',new T.Float32BufferAttribute(cable,3));
  group.add(Object.assign(new T.LineSegments(cableGeometry,new T.LineBasicMaterial({color:'#211c17'})),{name:'festival_cable'}));

  // The bonfire: logs leaning in, a ring of stones.
  const fire=plan.fire,logs=Array.from({length:6},(_,i)=>i),grow=F.radius_m/1.1;
  instanced(new T.CylinderGeometry(.08*grow,.1*grow,1.5*grow,6),dark,logs,i=>{const a=i/6*Math.PI*2;
    q.setFromEuler(new T.Euler(-.5,a,0,'YXZ'));matrix.compose(v.set(fire[0]+Math.sin(a)*.32*grow,fire[1]+.6*grow,fire[2]+Math.cos(a)*.32*grow),q,s);});
  instanced(new T.DodecahedronGeometry(.2,0),stone,Array.from({length:14},(_,i)=>i),i=>{const a=i/14*Math.PI*2;
    q.setFromAxisAngle(up,hash(i)*6);matrix.compose(v.set(fire[0]+Math.cos(a)*F.radius_m,plan.groundUnder([fire[0]+Math.cos(a)*F.radius_m,0,fire[2]+Math.sin(a)*F.radius_m])+.08,fire[2]+Math.sin(a)*F.radius_m),q,s.set(1,.7,1));});
  s.set(1,1,1);

  // Flames: three crossed cards, a flickering tongue of noise, additive.
  const flameMaterial=new T.ShaderMaterial({name:'festival_flame',uniforms:{uTime:style.time,uFlicker:flicker},transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`uniform float uTime,uFlicker;varying vec2 vUv;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+1.),u.x),u.y);}
      void main(){
        vec2 p=vUv;float rise=n(vec2(p.x*4.,p.y*3.-uTime*2.6))*.6+n(vec2(p.x*9.,p.y*7.-uTime*4.1))*.4;
        float width=(1.-p.y)*.46*(.7+.5*rise);float body=1.-smoothstep(width*.5,width,abs(p.x-.5));
        float flame=body*smoothstep(1.,.15,p.y+rise*.35)*smoothstep(0.,.08,p.y);
        if(flame<.01)discard;
        vec3 c=mix(vec3(1.,.25,.04),vec3(1.,.72,.3),smoothstep(.2,.8,flame));c=mix(c,vec3(1.,.95,.8),smoothstep(.85,1.,flame)*(1.-p.y));
        gl_FragColor=vec4(c*2.2*uFlicker,flame);}`});
  const flameGeometry=new T.PlaneGeometry(1.5*F.radius_m,F.flame_height_m);flameGeometry.translate(0,F.flame_height_m/2+.1,0);
  for(let i=0;i<3;i++){const m=new T.Mesh(flameGeometry,flameMaterial);m.position.set(...fire);m.rotation.y=i*Math.PI/3;m.renderOrder=3;m.name='festival_flame';group.add(m);}

  // Sparks: each rises, drifts and dies on its own clock in the vertex shader.
  const sparkSeed=new Float32Array(F.sparks).map((_,i)=>hash(i+17));
  const sparkGeometry=new T.BufferGeometry();sparkGeometry.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(F.sparks*3),3));sparkGeometry.setAttribute('aSeed',new T.BufferAttribute(sparkSeed,1));
  const sparks=new T.Points(sparkGeometry,new T.ShaderMaterial({name:'festival_sparks',uniforms:{uTime:style.time,uScale:pixelScale,uFire:{value:new T.Vector3(...fire)},uHeight:{value:F.flame_height_m}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`uniform float uTime,uScale,uHeight;uniform vec3 uFire;attribute float aSeed;varying float vLife;
      void main(){float rate=.35+aSeed*.4,life=fract(uTime*rate+aSeed*13.);vLife=life;float a=aSeed*40.;
        vec3 p=uFire+vec3(cos(a)*(.15+life*.9)+sin(uTime*3.+a)*.12*life,.4+life*uHeight*3.2,sin(a)*(.15+life*.9));
        vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp(.06*uScale/max(1.,-mv.z),1.,6.);}`,
    fragmentShader:`varying float vLife;void main(){float r=length(gl_PointCoord-.5)*2.;float a=(1.-r)*(1.-vLife)*(1.-vLife);if(a<.01)discard;gl_FragColor=vec4(vec3(1.,.55,.18)*2.,a);}`}));
  sparks.frustumCulled=false;sparks.name='festival_sparks';group.add(sparks);

  // The fire's pool of light on the snow, stronger as night falls. Additive: a dst*(1+light) blend drew nothing
  // here (r3 probe: the mesh draws, the blend leaves no mark), so the pool is a soft warm add kept low.
  const glow=new T.Mesh(drapedGrid(fire,F.glow_radius_m,height,.04),new T.ShaderMaterial({name:'festival_glow',uniforms:{uNight:night,uFlicker:flicker,uGain:{value:F.glow_gain}},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-8,
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`uniform float uNight,uFlicker,uGain;varying vec2 vUv;void main(){float d=length(vUv-.5)*2.;float l=pow(1.-smoothstep(0.,1.,d),2.2)*uGain*uNight*uFlicker;gl_FragColor=vec4(vec3(1.,.45,.16)*l*.32,1.);}`}));
  glow.position.set(...fire);glow.renderOrder=2;glow.name='festival_glow';group.add(glow);

  // The ring bulbs' own light on the snow: each vertex sums the bulbs over it by colour, once, at build.
  const C=config.lights,spill=drapedGrid(fire,C.ring_radius_m+C.spill_m,height,.04),sp=spill.attributes.position,light=new Float32Array(sp.count*3),tint=C9.map(c=>new T.Color(c));
  for(let i=0;i<sp.count;i++){
    const x=fire[0]+sp.getX(i),z=fire[2]+sp.getZ(i),edge=1-T.MathUtils.smoothstep(Math.hypot(sp.getX(i),sp.getZ(i)),C.ring_radius_m+C.spill_m*.4,C.ring_radius_m+C.spill_m);
    for(let k=0;k<plan.ringBulbs;k++){const dx=plan.bulbs[k*3]-x,dz=plan.bulbs[k*3+2]-z,w=edge/(1+(dx*dx+dz*dz)*1.6),c=tint[plan.colour[k]];light[i*3]+=c.r*w;light[i*3+1]+=c.g*w;light[i*3+2]+=c.b*w;}
  }
  spill.setAttribute('aLight',new T.BufferAttribute(light,3));
  const spillMesh=new T.Mesh(spill,new T.ShaderMaterial({name:'festival_spill',uniforms:{uNight:lamps,uGain:{value:C.spill_gain}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-8,
    vertexShader:'attribute vec3 aLight;varying vec3 vLight;void main(){vLight=aLight;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'uniform float uNight,uGain;varying vec3 vLight;void main(){gl_FragColor=vec4(vLight*uGain*uNight,1.);}'}));
  spillMesh.position.set(...fire);spillMesh.renderOrder=2;spillMesh.name='festival_spill';group.add(spillMesh);

  // Smoke: soft puffs that rise, widen, lean with the wind and thin out, all in the vertex shader; lit by the fire low down.
  const puff=new T.InstancedBufferGeometry(),quad=new T.PlaneGeometry(2,2);puff.index=quad.index;puff.setAttribute('position',quad.attributes.position);
  puff.setAttribute('aSeed',new T.InstancedBufferAttribute(new Float32Array(F.smoke_puffs).map((_,i)=>(i+hash(i+71)*.6)/F.smoke_puffs),1));puff.instanceCount=F.smoke_puffs;
  const smoke=new T.Mesh(puff,new T.ShaderMaterial({name:'festival_smoke',uniforms:{uTime:style.time,uNight:night,uWind:style.wind,uFire:{value:new T.Vector3(...fire)},uBase:{value:F.flame_height_m*.8},uRise:{value:F.smoke_height_m}},transparent:true,depthWrite:false,
    vertexShader:`uniform float uTime,uBase,uRise;uniform vec2 uWind;uniform vec3 uFire;attribute float aSeed;varying vec2 vCorner;varying float vLife,vSeed;
      void main(){float life=fract(uTime*.07+aSeed);vLife=life;vSeed=aSeed;vCorner=position.xy;
        vec2 lean=uWind*.9*life*life+vec2(sin(aSeed*40.+life*5.),cos(aSeed*31.+life*4.))*.5*life;
        vec4 mv=viewMatrix*vec4(uFire+vec3(lean.x,uBase+life*uRise,lean.y),1.);mv.xy+=position.xy*mix(.35,2.6,life);gl_Position=projectionMatrix*mv;}`,
    fragmentShader:`uniform float uNight;varying vec2 vCorner;varying float vLife,vSeed;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+1.),u.x),u.y);}
      void main(){float r=length(vCorner)+(n(vCorner*2.2+vSeed*57.)-.5)*.7;float a=(1.-smoothstep(.15,.95,r))*smoothstep(0.,.12,vLife)*(1.-vLife)*(1.-vLife)*.3;if(a<.004)discard;
        vec3 c=mix(vec3(.62,.63,.66),vec3(.3,.31,.38),uNight)+vec3(.55,.24,.08)*uNight*pow(1.-vLife,6.);gl_FragColor=vec4(c,a);}`}));
  smoke.frustumCulled=false;smoke.renderOrder=4;smoke.name='festival_smoke';group.add(smoke);

  // Bulbs and their halos, coloured C9 with a slow twinkle.
  const count=plan.bulbs.length/3,colours=C9.map(c=>new T.Color(c));
  const bulbMaterial=new T.MeshBasicMaterial({color:new T.Color('#ffffff').multiplyScalar(5)});
  const bulbs=new T.InstancedMesh(new T.SphereGeometry(.05,6,4),bulbMaterial,count);bulbs.name='festival_bulbs';
  const haloColour=new Float32Array(count*3);
  for(let i=0;i<count;i++){matrix.makeTranslation(plan.bulbs[i*3],plan.bulbs[i*3+1],plan.bulbs[i*3+2]);bulbs.setMatrixAt(i,matrix);bulbs.setColorAt(i,colours[plan.colour[i]]);colours[plan.colour[i]].toArray(haloColour,i*3);}
  group.add(bulbs);
  const haloGeometry=new T.BufferGeometry();haloGeometry.setAttribute('position',new T.BufferAttribute(plan.bulbs,3));haloGeometry.setAttribute('aColor',new T.BufferAttribute(haloColour,3));
  haloGeometry.setAttribute('aPhase',new T.BufferAttribute(new Float32Array(count).map((_,i)=>hash(i+3121)*6.283),1));
  const halos=new T.Points(haloGeometry,new T.ShaderMaterial({name:'festival_halos',uniforms:{uTime:style.time,uScale:pixelScale,uNight:night},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`uniform float uTime,uScale,uNight;attribute vec3 aColor;attribute float aPhase;varying vec3 vColor;varying float vGlow;
      void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp(.55*uScale/max(1.,-mv.z),5.,40.);
        vColor=aColor;vGlow=mix(.3,1.,uNight)*(1.+.15*sin(uTime*(.7+fract(aPhase)*1.4)+aPhase));}`,
    fragmentShader:`varying vec3 vColor;varying float vGlow;void main(){float r=length(gl_PointCoord-.5)*2.;float a=pow(max(0.,1.-r),1.6)*vGlow;if(a<.002)discard;
      vec3 c=mix(vColor,vec3(1.,.95,.85),.3*pow(max(0.,1.-r),4.));gl_FragColor=vec4(c,a);}`}));
  halos.frustumCulled=false;halos.name='festival_halos';group.add(halos);

  let voice=null,music=null;const boxAt=plan.props.pyramid.at,boxCentre=new T.Vector3(...boxAt);
  const centre=new T.Vector3(...fire);
  return {group,plan,snowy,
    /** Hook the fire's voice and the pyramid's music box into the soundscape (audio.js addVoice). */
    voice(soundscape){soundscape?.addVoice?.((context,out)=>{voice=createFireVoice(context,out,fire,F.sound_ref_m);voice.set(group.visible);});
      soundscape?.addVoice?.((context,out,tunes=out)=>{music=createMusicBox(context,tunes,boxAt,config.music);music.set(group.visible);});},
    setVisible(on){group.visible=on;voice?.set(on);music?.set(on);for(const s of plan.solids)s.off=!on;},
    /** How much of the string light is on, 1 to 0: the trees and stalls go first, then the ring, post by post. */
    dim(k){lit.value=k;const n=Math.round(count*k);bulbs.count=n;haloGeometry.setDrawRange(0,n);},
    update(dt,camera,canvasHeight){
      if(!group.visible)return;
      const t=style.time.value;
      flicker.value=.86+.1*Math.sin(t*11.3)*Math.sin(t*7.1+1.3)+.04*Math.sin(t*23.7);
      night.value=1-T.MathUtils.smoothstep(style.skySun.value.y,.12,.6);
      lamps.value=night.value*(.16+.84*lit.value);  // the fire's own light is baked in with the lamps', so some stays
      pixelScale.value=canvasHeight/(2*Math.tan(T.MathUtils.degToRad(camera.fov)/2));
      const distance=camera.position.distanceTo(centre);
      dressing.update(t,distance);voice?.update(dt,distance<90);music?.update(camera.position.distanceTo(boxCentre)<60);
    },
    dispose(){voice?.dispose();music?.dispose();group.traverse(o=>{o.geometry?.dispose();});}};
}
