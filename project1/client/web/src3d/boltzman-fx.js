/** What Boltzman leaves and makes in the air: a plume of smoke, sparkling dust, and holographic rings.
 *
 * Plume and dust are stateless particles: the CPU writes each one once, at birth (where, when, how fast, what
 * colour), into a ring buffer; the vertex shader works out where it has drifted to from its age. Nothing is
 * stepped per frame, so the cost is the fill alone.
 * - Smoke: puffs stretched along the orb's path that swell, curl and erode. Density is warped noise; the side
 *   toward the sun is lit and the far side shaded by sampling that density a step toward the light.
 * - Dust: tumbling facets that flash as they turn, drawn as thin four-point glints or shards, never discs.
 * - Rings: one disc of fine lines, turning arcs and a band of unreadable script, inside a shallow hoop that gives
 *   it depth as you pass through. They draw themselves in, and break into dust when flown.
 * Blending is premultiplied (colour + (1 - alpha) x background): light over dark forest, body over bright snow.
 * Everything thins out near the eye, so a pilot inside the plume still sees the course.
 */
import * as T from '../vendor/three.module.min.js';
import {style} from './style.js';

/** How loud the trail is beside the rings and bursts: how much smoke and dust it lays, how solid, how much of the
 * ask's colour it takes (the rest is pale blue-grey). Toned down 2026-12-19 (the human: "a little too flamboyant"). */
const TRAIL={smoke:.62,dust:.42,colour:.5,solid:.56,ember:.5};
const TRAIL_GREY=[.34,.36,.46];
const SMOKE=360,DUST=2600,SMOKE_LIFE=6.5,DUST_LIFE=4.2;
/** Each ask has its own light. Scene-linear, kept saturated so it survives tone mapping. */
export const KIND_TINT={slalom:[.10,.85,.75],skim:[1,.42,.08],dive:[1,.12,.28],swoop:[.50,.22,1],loop:[1,.16,.80],chill:[1,.70,.22],glide:[.16,.55,1],trail:[.24,.42,1]};

/** Tileable cloud noise: two independent fbm channels. */
function noiseTexture(size=256){
 let seed=7331;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 const data=new Uint8Array(size*size*4),sum=[new Float32Array(size*size),new Float32Array(size*size)];
 for(const out of sum)for(let cells=4,amp=.5;cells<=64;cells*=2,amp*=.5){
  const grid=Float32Array.from({length:cells*cells},rand),f=cells/size,ease=t=>t*t*(3-2*t);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const i=x*f|0,j=y*f|0,u=ease(x*f-i),v=ease(y*f-j),i1=(i+1)%cells,j1=(j+1)%cells;
   out[y*size+x]+=amp*((grid[j*cells+i]*(1-u)+grid[j*cells+i1]*u)*(1-v)+(grid[j1*cells+i]*(1-u)+grid[j1*cells+i1]*u)*v);
  }
 }
 for(let k=0;k<size*size;k++){data[k*4]=sum[0][k]/.97*255;data[k*4+1]=sum[1][k]/.97*255;data[k*4+3]=255;}
 const t=new T.DataTexture(data,size,size);t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return t;
}
const premultiplied={transparent:true,depthWrite:false,blending:T.CustomBlending,blendEquation:T.AddEquation,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor};

/** A ring buffer of `count` quads: aBorn = place, birth time; aMove = velocity, seed; aLook = tint, size. */
function quads(count){
 const g=new T.InstancedBufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));g.setIndex([0,1,2,0,2,3]);
 const make=name=>{const a=new T.InstancedBufferAttribute(new Float32Array(count*4),4).setUsage(T.DynamicDrawUsage);g.setAttribute(name,a);return a;};
 const born=make('aBorn'),move=make('aMove'),look=make('aLook');for(let i=0;i<count;i++)born.array[i*4+3]=-1e3;
 g.instanceCount=count;let head=0,fresh=0;
 return {geometry:g,
  add(x,y,z,t,vx,vy,vz,tint,size){const o=head*4;born.array.set([x,y,z,t],o);move.array.set([vx,vy,vz,Math.random()],o);look.array.set([tint[0],tint[1],tint[2],size],o);head=(head+1)%count;fresh=Math.min(count,fresh+1);},
  /** Upload only what was born since the last frame. */
  flush(){if(!fresh)return;const from=(head-fresh+count)%count,spans=from+fresh<=count?[[from,fresh]]:[[from,count-from],[0,from+fresh-count]];
   for(const a of [born,move,look]){a.clearUpdateRanges();for(const [s,n] of spans)a.addUpdateRange(s*4,n*4);a.needsUpdate=true;}fresh=0;},
  clear(){for(let i=0;i<count;i++)born.array[i*4+3]=-1e3;for(const a of [born,move,look]){a.clearUpdateRanges();a.needsUpdate=true;}fresh=0;}};
}

const DRIFT=`
 // Where a particle has drifted to: thrown, slowed by drag, then carried by a slow swirl that grows with age.
 vec3 drift(vec3 p,vec3 v,float age,float seed,float drag,float curl){
  p+=v*(1.-exp(-drag*age))/drag;
  vec3 q=p*.13+seed*.8;float a=curl*age/(1.+.25*age);
  return p+a*vec3(sin(q.y*1.7+uTime*.5)+.5*sin(q.z*3.1-uTime*.8),.7*sin(q.z*1.9+uTime*.6)+.4*sin(q.x*2.7+uTime*.4),cos(q.x*1.5-uTime*.5)+.5*cos(q.y*2.9+uTime*.7));
 }`;

export function createBoltzmanFx(scene){
 const noise=noiseTexture(),uTime={value:0},group=new T.Group();group.name='boltzman_fx';group.visible=false;scene.add(group);
 const smoke=quads(SMOKE),dust=quads(DUST);
 const smokeMaterial=new T.ShaderMaterial({...premultiplied,uniforms:{uTime,uNoise:{value:noise},uSun:style.sun,uDay:style.waterLight},
  vertexShader:`uniform float uTime;uniform vec3 uSun;attribute vec4 aBorn,aMove,aLook;varying vec2 vUv,vLight;varying float vK,vFade,vSeed;varying vec3 vTint;${DRIFT}
   void main(){
    float age=uTime-aBorn.w;vK=age/${SMOKE_LIFE.toFixed(1)};vSeed=aMove.w;vTint=aLook.rgb;vUv=position.xy;vFade=0.;vLight=vec2(0.);
    gl_Position=vec4(2.,2.,2.,1.);if(vK<0.||vK>=1.)return;
    vec4 mv=viewMatrix*vec4(drift(aBorn.xyz,aMove.xyz,age,vSeed,1.3,.55)+vec3(0.,.18*age,0.),1.);
    float near=smoothstep(7.,30.,-mv.z);if(near<.01)return;
    vFade=near*smoothstep(0.,.03,vK)*pow(1.-vK,1.3);
    // Young puffs are drawn out along the way they were thrown, so the plume reads as one combed body.
    vec3 v=(viewMatrix*vec4(aMove.xyz,0.)).xyz;float run=length(v.xy);vec2 along=run>.01?v.xy/run:vec2(1.,0.);
    float stretch=1.+1.5*(1.-smoothstep(0.,.4,vK))*smoothstep(0.,6.,run);
    float size=aLook.w*mix(.55,3.6,pow(vK,.55));
    vec2 c=vec2(position.x*stretch,position.y)*size;
    mv.xy+=along*c.x+vec2(-along.y,along.x)*c.y;
    vec2 sun=(viewMatrix*vec4(uSun,0.)).xy;vLight=vec2(dot(sun,along),dot(sun,vec2(-along.y,along.x)));
    gl_Position=projectionMatrix*mv;}`,
  fragmentShader:`uniform float uTime;uniform sampler2D uNoise;uniform vec3 uDay;varying vec2 vUv,vLight;varying float vK,vFade,vSeed;varying vec3 vTint;
   float body(vec2 p){
    vec2 q=p*.17+vec2(vSeed*7.3,vSeed*3.1);
    vec2 w=texture2D(uNoise,q*.8+vec2(0.,vK*.10)).rg-.5;
    float n=texture2D(uNoise,q*1.5+w*.34+vec2(vK*.16,0.)).r*.58+texture2D(uNoise,q*4.1+w*.6-vec2(0.,vK*.3)).g*.28+texture2D(uNoise,q*9.7+w*1.1).r*.14;
    return (1.-dot(p,p))*1.15-(1.-n)*mix(.75,1.75,vK);}
   void main(){
    if(dot(vUv,vUv)>1.)discard;
    float d=body(vUv);if(d<=0.)discard;
    float thick=smoothstep(0.,.5,d),shade=clamp(.46+(d-body(vUv+vLight*.2))*2.3,0.,1.);
    // Smoke: ink-violet in its shadows, the moment's tint in its lit side, paling as it thins out with age.
    vec3 ink=mix(vec3(.030,.018,.11),vec3(.11,.10,.22),vK),lit=mix(vTint*.55+vec3(.05,.04,.11),vec3(.34,.32,.48),smoothstep(.2,.95,vK)*.75);
    vec3 color=mix(ink,lit,shade)*uDay;
    float a=thick*vFade*${TRAIL.solid.toFixed(2)};
    // Still alight where it has just left the orb, in threads along the densest folds.
    vec3 ember=${TRAIL.ember.toFixed(2)}*(vTint*1.15+.05)*exp(-vK*12.)*smoothstep(.18,.75,d)*vFade;
    gl_FragColor=vec4(color*a+ember,a);}`});
 const dustMaterial=new T.ShaderMaterial({...premultiplied,uniforms:{uTime,uPixel:{value:1/800}},
  vertexShader:`uniform float uTime,uPixel;attribute vec4 aBorn,aMove,aLook;varying vec2 vUv;varying float vGlint,vFade,vShard;varying vec3 vTint;${DRIFT}
   void main(){
    float age=uTime-aBorn.w,k=age/(${DUST_LIFE.toFixed(1)}*(.45+.55*fract(aMove.w*37.)));vUv=position.xy;vTint=vec3(0.);vGlint=vFade=vShard=0.;
    gl_Position=vec4(2.,2.,2.,1.);if(k<0.||k>=1.)return;
    float s=aMove.w;vec4 mv=viewMatrix*vec4(drift(aBorn.xyz,aMove.xyz,age,s,1.1,.9)-vec3(0.,.22*age*age,0.),1.);
    float near=smoothstep(2.,9.,-mv.z);if(near<.01)return;
    // A facet turning end over end: dim most of the time, then a flash as it faces the light.
    vGlint=pow(abs(sin(uTime*(2.5+7.*fract(s*13.))+s*60.)),14.);
    vFade=near*smoothstep(0.,.04,k)*(1.-k*k);vShard=step(.72,fract(s*91.));
    float px=-mv.z*uPixel,size=max(aLook.w*(.45+1.7*vGlint),px*(1.1+3.2*vGlint));
    vec3 v=(viewMatrix*vec4(aMove.xyz,0.)).xyz;float run=length(v.xy),turn=s*6.283+uTime*(fract(s*7.)-.5)*3.;
    vec2 along=vShard>.5&&run>.01?v.xy/run:vec2(cos(turn),sin(turn));
    vec2 c=position.xy*size*(vShard>.5?vec2(2.6,.38):vec2(1.));
    mv.xy+=along*c.x+vec2(-along.y,along.x)*c.y;
    // Each flash splits toward its own colour, as light does through cut glass.
    vec3 prism=.5+.5*cos(6.283*(s*3.+uTime*.15+vec3(0.,.33,.67)));
    vTint=mix(aLook.rgb,prism*prism,.38)+vGlint*.25;gl_Position=projectionMatrix*mv;}`,
  fragmentShader:`varying vec2 vUv;varying float vGlint,vFade,vShard;varying vec3 vTint;
   void main(){vec2 p=abs(vUv);float star=1.-(sqrt(p.x)+sqrt(p.y)),shard=1.-(p.x+p.y),d=mix(star*1.6,shard,vShard);if(d<=0.)discard;
    float a=smoothstep(0.,.45,d)*vFade*(.35+.65*vGlint);gl_FragColor=vec4(vTint*a*1.25+vec3(1.,.97,.9)*smoothstep(.55,1.2,d)*vGlint*vFade,a*.75);}`});
 for(const [p,m,order,name] of [[smoke,smokeMaterial,3,'plume'],[dust,dustMaterial,5,'dust']]){const mesh=new T.Mesh(p.geometry,m);mesh.name=`boltzman_${name}`;mesh.frustumCulled=false;mesh.renderOrder=order;group.add(mesh);}
 dustMaterial.uniforms.uPixel.value=.0012;

 // ---- Rings
 const ringVertex='varying vec2 vP;varying float vDepth;void main(){vP=position.xy;vec4 mv=modelViewMatrix*vec4(position,1.);vDepth=-mv.z;gl_Position=projectionMatrix*mv;}';
 const ringFragment=`uniform float uTime,uForm,uGone,uSeed,uGhost;uniform vec3 uTint;uniform sampler2D uNoise;varying vec2 vP;varying float vDepth;
  const float TAU=6.2831853;
  float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float line(float x,float at,float w,float aa){return 1.-smoothstep(w,w+aa,abs(x-at));}
  // Script no one can read: each cell of the band is a small grid of strokes, rewritten now and then.
  float script(float r,float turn,float aa){
   float cells=44.,a=fract(turn)*cells,id=floor(a);vec2 c=vec2(fract(a)*1.35-.17,(r-1.035)/.075);if(c.x<0.||c.x>1.||c.y<0.||c.y>1.)return 0.;
   vec2 g=c*vec2(3.,4.),cell=floor(g),f=abs(fract(g)-.5);float era=floor(uTime*.35+hash(vec2(id,uSeed))*9.);
   float on=step(.46,hash(vec2(id*7.+cell.x,cell.y+era*3.+uSeed)));return on*(1.-smoothstep(.36,.46,max(f.x,f.y)));}
  void main(){
   float r=length(vP),turn=atan(vP.y,vP.x)/TAU+.5,aa=fwidth(r)*1.2,thin=max(.0095,aa*.8);if(r>1.24)discard;
   // Hair-fine colour split at the edges, as a hologram shows off its axis.
   float split=.007+aa*.4;vec3 rim=vec3(line(r,1.-split,thin*1.6,aa),line(r,1.,thin*1.6,aa),line(r,1.+split,thin*1.6,aa));
   float body=dot(rim,vec3(.34));
   float dash=line(r,.94,thin,aa)*step(.35,fract(turn*72.+uTime*.12));
   float arcs=line(r,1.16,thin*1.5,aa)*smoothstep(.30,.34,abs(fract(turn*3.-uTime*.07)-.5))+line(r,.885,thin,aa)*smoothstep(.36,.38,abs(fract(turn*2.+uTime*.11)-.5));
   float glyphs=script(r,turn+uTime*.012,aa)*(1.-smoothstep(.02,.06,aa));
   // The membrane: slow interference, strongest at the rim, all but clear in the middle where you look through.
   float n=texture2D(uNoise,vP*.22+vec2(uTime*.02,uSeed)).r,wave=.5+.5*sin(r*34.-uTime*2.2+n*16.),inside=1.-smoothstep(.97,1.,r);
   float film=inside*(pow(r,5.)*.30+.035)*mix(.35,1.,wave)*smoothstep(5.,18.,vDepth)*(1.-uGhost);
   float scan=.82+.18*sin(gl_FragCoord.y*1.6-uTime*9.);
   // Drawn in from two opposite points; the script and film follow the line.
   float sweep=abs(fract(turn*2.+.25)*2.-1.),drawn=smoothstep(sweep-.02,sweep+.02,uForm*1.3-.04),late=smoothstep(.55,1.,uForm);
   float tip=(1.-step(1.,uForm))*exp(-abs(uForm*1.3-.04-sweep)*38.)*line(r,1.,.03,aa);
   float I=(body*1.15+dash*.6*(1.-uGhost))*drawn+(arcs*.75+glyphs*.8*(1.-uGhost))*late*scan;
   // Breaking up: eaten away by noise, bright along the edge of each hole.
   float eat=texture2D(uNoise,vP*1.3+uSeed).g*.8+.1,keep=1.,burn=0.;if(uGone>0.){keep=smoothstep(uGone-.02,uGone+.02,eat);burn=exp(-abs(eat-uGone)*34.)*step(.01,keep);}
   vec3 iris=.5+.5*cos(TAU*(turn*2.+r*1.5-uTime*.06+vec3(0.,.33,.67)));
   vec3 tint=mix(uTint,iris*uTint*1.6+iris*.12,.35)*.86;
   float halo=(exp(-abs(r-1.)*26.)*.20)*drawn*(1.-.5*uGhost);
   vec3 color=tint*(I+halo)+vec3(rim.r*.3,rim.g*.08,rim.b*.4)*drawn*.4+vec3(1.,.95,.85)*(tip+body*burn*1.5)+mix(tint,iris,.5)*film*late;
   float a=clamp(I*.96+halo*.8+film*late*.7+tip,0.,1.)*keep;
   gl_FragColor=vec4(color*keep*mix(1.,.7,uGhost),a*mix(1.,.6,uGhost));}`;
 const hoopFragment=`uniform float uTime,uForm,uGone,uSeed;uniform vec3 uTint;uniform sampler2D uNoise;varying vec2 vUv2;varying float vDepth;
  void main(){float v=abs(vUv2.y-.5)*2.,tick=step(.82,fract(vUv2.x*144.+uTime*.2))*step(.5,fract(sin(floor(vUv2.x*144.+uTime*.2)*91.7+uSeed)*437.5));
   float I=(smoothstep(.9,1.,v)*.55+tick*(1.-v)*.65+.10*(1.-v))*smoothstep(.5,1.,uForm);
   float keep=uGone>0.?smoothstep(uGone-.02,uGone+.02,texture2D(uNoise,vUv2*vec2(5.,1.)).g*.8+.1):1.;
   I*=keep*smoothstep(1.,6.,vDepth);gl_FragColor=vec4(uTint*I*.86,I*.75);}`;
 const discGeometry=new T.PlaneGeometry(2.5,2.5),hoopGeometry=new T.CylinderGeometry(1,1,.16,96,1,true).rotateX(Math.PI/2);
 const shared={uTime,uNoise:{value:noise}},rings=[],axis=new T.Vector3(0,0,1),facing=new T.Vector3();
 function ringObject(){
  const uniforms={...shared,uForm:{value:0},uGone:{value:0},uSeed:{value:Math.random()*10},uGhost:{value:0},uTint:{value:new T.Vector3()}};
  const disc=new T.Mesh(discGeometry,new T.ShaderMaterial({...premultiplied,side:T.DoubleSide,uniforms,vertexShader:ringVertex,fragmentShader:ringFragment}));
  const hoop=new T.Mesh(hoopGeometry,new T.ShaderMaterial({...premultiplied,side:T.DoubleSide,uniforms,
   vertexShader:'varying vec2 vUv2;varying float vDepth;void main(){vUv2=uv;vec4 mv=modelViewMatrix*vec4(position,1.);vDepth=-mv.z;gl_Position=projectionMatrix*mv;}',fragmentShader:hoopFragment}));
  const object=new T.Group();object.add(disc,hoop);disc.renderOrder=hoop.renderOrder=4;object.visible=false;group.add(object);
  return {object,hoop,uniforms,state:'free',t:0,wait:0,radius:1};
 }
 for(let i=0;i<10;i++)rings.push(ringObject());

 /** A ring at scene position `at` facing scene direction `normal`; ghosts are the small ones that show the way on. */
 function ring({at,normal,radius,tint,ghost=false,delay=0}){
  const r=rings.find(r=>r.state==='free')??rings.find(r=>r.state==='going')??rings[0];
  r.state='forming';r.t=-delay;r.radius=radius;r.ghost=ghost;r.uniforms.uTint.value.fromArray(tint);r.uniforms.uGhost.value=ghost?1:0;r.uniforms.uForm.value=0;r.uniforms.uGone.value=0;
  r.object.visible=true;r.hoop.visible=!ghost;moveRing(r,at,normal,radius);return r;
 }
 function moveRing(r,at,normal,radius=r.radius){r.radius=radius;r.object.position.fromArray(at);r.object.quaternion.setFromUnitVectors(axis,facing.fromArray(normal).normalize());}
 /** Let a ring go: `flown` bursts it into dust from the rim; otherwise it just fades to nothing. */
 function release(r,{flown=false,delay=0}={}){if(!r||r.state==='free'||r.state==='going')return;r.state='going';r.t=-delay;r.flown=flown;if(flown)rimBurst(r,260,9);}
 const u=new T.Vector3(),w=new T.Vector3();
 /** Dust off a ring's rim, thrown outward (positive speed) or drawn in as it forms. */
 function rimBurst(r,count,speed){
  const tint=r.uniforms.uTint.value.toArray();u.set(1,0,0).applyQuaternion(r.object.quaternion);w.set(0,1,0).applyQuaternion(r.object.quaternion);const p=r.object.position;
  for(let i=0;i<count;i++){const a=Math.random()*2*Math.PI,c=Math.cos(a),s=Math.sin(a),v=speed*(.3+Math.random()),R=r.radius,q=v*.5*(Math.random()-.2);
   dust.add(p.x+(u.x*c+w.x*s)*R,p.y+(u.y*c+w.y*s)*R,p.z+(u.z*c+w.z*s)*R,uTime.value,u.x*(c*v-s*q)+w.x*(s*v+c*q),u.y*(c*v-s*q)+w.y*(s*v+c*q),u.z*(c*v-s*q)+w.z*(s*v+c*q),tint,.10+Math.random()*.16);}
 }

 /** The orb moved from `a` to `b` (scene) in dt: lay plume and dust along the way, wound in two strands round the path. */
 const dir=new T.Vector3(),s1=new T.Vector3(),s2=new T.Vector3(),up=new T.Vector3(0,1,0);let owedSmoke=0,owedDust=0;const soft=[0,0,0];
 function trail(a,b,dt,tint,strength=1){
  dir.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);const gone=dir.length(),speed=gone/Math.max(dt,1e-3);if(gone>1e-4)dir.divideScalar(gone);else dir.set(0,1,0);
  s1.crossVectors(dir,up);if(s1.lengthSq()<.01)s1.set(1,0,0);s1.normalize();s2.crossVectors(s1,dir);
  const base=uTime.value;for(let i=0;i<3;i++)soft[i]=TRAIL_GREY[i]+(tint[i]-TRAIL_GREY[i])*TRAIL.colour;
  owedSmoke=Math.min(24,owedSmoke+(gone*.95+dt*9)*strength*TRAIL.smoke);owedDust=Math.min(160,owedDust+(gone*7+dt*130)*strength*TRAIL.dust);
  const spot=(k,arm,radius)=>{const t=base-dt*(1-k),a0=t*5.2+arm*Math.PI,c=Math.cos(a0)*radius,s=Math.sin(a0)*radius;
   return [a[0]+(b[0]-a[0])*k+s1.x*c+s2.x*s,a[1]+(b[1]-a[1])*k+s1.y*c+s2.y*s,a[2]+(b[2]-a[2])*k+s1.z*c+s2.z*s,t,s1.x*c+s2.x*s,s1.y*c+s2.y*s,s1.z*c+s2.z*s];};
  const carry=Math.min(speed,40)*.22;
  for(let n=Math.floor(owedSmoke),i=0;i<n;i++){const p=spot((i+Math.random())/n,i&1,1.1);owedSmoke--;
   smoke.add(p[0],p[1],p[2],p[3],dir.x*carry+p[4]*1.1,dir.y*carry+p[5]*1.1,dir.z*carry+p[6]*1.1,soft,.95+Math.random()*.85);}
  for(let n=Math.floor(owedDust),i=0;i<n;i++){const p=spot((i+Math.random())/n,i&1,.5+Math.random()*1.5);owedDust--;const j=()=>(Math.random()-.5)*3.4;
   dust.add(p[0],p[1],p[2],p[3],dir.x*carry*.8+p[4]*1.3+j(),dir.y*carry*.8+p[5]*1.3+j(),dir.z*carry*.8+p[6]*1.3+j(),soft,.05+Math.random()*Math.random()*.15);}
 }
 /** A puff and a spray of dust where something happened. */
 function burst(at,tint,strength=1){
  for(let i=0;i<16*strength;i++){const v=()=>(Math.random()-.5)*9;smoke.add(at[0],at[1],at[2],uTime.value,v(),v(),v(),tint,1+Math.random());}
  for(let i=0;i<170*strength;i++){const v=()=>(Math.random()-.5)*22;dust.add(at[0],at[1],at[2],uTime.value,v(),v(),v(),tint,.07+Math.random()*.2);}
 }
 function update(dt){
  uTime.value+=dt;smoke.flush();dust.flush();
  for(const r of rings){
   if(r.state==='free')continue;r.t+=dt;const before=r.t<0;
   if(r.state==='forming'){const f=Math.max(0,r.t/(r.ghost?.6:1.1));r.uniforms.uForm.value=Math.min(1,f*f*(3-2*Math.min(1,f)));if(f>0&&!r.dusted&&!r.ghost){r.dusted=true;rimBurst(r,110,-3);}if(f>=1)r.state='up';}
   if(r.state==='going'&&!before){const g=r.t/(r.flown?.75:1.2);r.uniforms.uGone.value=Math.max(.001,g);r.object.scale.setScalar(r.radius*(r.flown?1+g*.35:1));if(g>=1){r.state='free';r.object.visible=false;r.dusted=false;}continue;}
   // A breath, so it never looks like scenery.
   r.object.scale.setScalar(r.radius*(1+.012*Math.sin(uTime.value*1.7+r.uniforms.uSeed.value)));
  }
 }
 function clear(){smoke.clear();dust.clear();owedSmoke=owedDust=0;for(const r of rings){r.state='free';r.object.visible=false;r.dusted=false;}}
 return {group,ring,moveRing,release,trail,burst,update,clear,
  get live(){return rings.filter(r=>r.state!=='free').length;},
  dispose(){scene.remove(group);noise.dispose();smoke.geometry.dispose();dust.geometry.dispose();smokeMaterial.dispose();dustMaterial.dispose();discGeometry.dispose();hoopGeometry.dispose();for(const r of rings)for(const m of r.object.children)m.material.dispose();}};
}
