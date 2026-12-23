/** Every fish in the water, drawn in one call: one light body (about 400 triangles) bent in the vertex shader, its colours, scales,
 * eye and gill painted in the fragment shader. A wave runs down it to the tail as it swims; its flanks are mirrors, so
 * a fish that rolls to the sun flashes, and a shoal glitters from far above.
 *
 * begin(), then add(...) for each fish, then end(). Scene axes (y up). `look`: LOOKS below. */
import * as T from '../vendor/three.module.min.js';
import {toonMaterial} from './style.js';
export const LOOKS={silver:0,trout:1,perch:2};
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
/** Half height and half width at `s` (0 nose, 1 root of the tail fin), body lengths. */
const PROFILE=[[0,.010,.008],[.035,.034,.026],[.09,.062,.044],[.18,.092,.06],[.3,.112,.066],[.43,.110,.062],[.56,.092,.05],[.69,.064,.034],[.8,.040,.02],[.88,.027,.012],[.93,.026,.008]];
export function fishGeometry(){
  const pos=[],at=[],idx=[],M=12;
  // aAt: how far along (0 nose .. 1.1 tail tip), how far up (-1 belly .. 1 back), and 1 on a fin.
  const put=(x,y,s,up,fin)=>{pos.push(x,y,.5-s);at.push(s,up,fin);return pos.length/3-1;};
  for(const [s,h,w] of PROFILE)for(let k=0;k<M;k++){const a=k/M*2*Math.PI,c=Math.cos(a),n=Math.sin(a);put(Math.sign(c)*Math.abs(c)**1.15*w,n*h*(n<0?1.06:.94)+.006*Math.sin(s*3),s,n,0);}
  for(let r=0;r<PROFILE.length-1;r++)for(let k=0;k<M;k++){const a=r*M+k,b=r*M+(k+1)%M;idx.push(a,b,a+M,b,b+M,a+M);}
  const nose=put(0,0,-.004,0,0);for(let k=0;k<M;k++)idx.push(nose,(k+1)%M,k);
  const fan=points=>{const first=points.map(([x,y,s,up])=>put(x,y,s,up,1))[0];for(let k=1;k<points.length-1;k++)idx.push(first,first+k,first+k+1);};
  fan([[0,0,.9,0],[0,.026,.92,.3],[0,.085,1.02,.8],[0,.118,1.1,1],[0,.058,1.055,.55],[0,.012,1.03,.1]]);     // tail, forked: upper lobe
  fan([[0,0,.9,0],[0,.012,1.03,.1],[0,-.052,1.055,-.55],[0,-.112,1.1,-1],[0,-.082,1.02,-.8],[0,-.026,.92,-.3]]);  // lower
  fan([[0,.09,.36,.2],[0,.165,.44,1],[0,.15,.5,.9],[0,.118,.56,.6],[0,.08,.6,.2]]);                              // back
  fan([[0,.045,.76,.2],[0,.068,.815,.9],[0,.03,.83,.2]]);                                                        // the little one behind it
  fan([[0,-.07,.62,-.2],[0,-.118,.69,-1],[0,-.085,.74,-.7],[0,-.05,.755,-.2]]);                                  // under the tail
  for(const x of [-1,1]){
    fan([[x*.052,-.035,.235,-.1],[x*.105,-.075,.315,-1],[x*.085,-.085,.345,-.9],[x*.056,-.06,.29,-.3]]);         // breast
    fan([[x*.026,-.098,.45,-.2],[x*.052,-.135,.52,-1],[x*.024,-.108,.535,-.5]]);                                 // belly
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('aAt',new T.Float32BufferAttribute(at,3));g.setIndex(idx);g.computeVertexNormals();return g;
}
const HEAD=`attribute vec3 aAt;attribute vec4 aSwim;attribute float aLook;varying vec3 vAt;varying vec3 vFish;varying float vLook;varying float vLevel;varying vec3 vSea;
// Sideways place and slope of the body at s: the wave grows toward the tail (aSwim: phase, size), and the whole bends into a turn (aSwim.z).
vec2 fishBend(float s){float k=5.2,a=aSwim.y*(.018+.115*s*s),da=aSwim.y*.23*s,p=aSwim.x-s*k;
  float c=s-.3;return vec2(a*sin(p)+aSwim.z*c*c*sign(c)*.55,da*sin(p)-a*k*cos(p)+aSwim.z*abs(c)*1.1);}
`;
const PAINT=`#include <color_fragment>
{ float s=vAt.x,up=vAt.y,fin=vAt.z;vec3 back,flank,belly,finc;
  if(vLook<.5){back=vec3(.035,.10,.13);flank=vec3(.42,.52,.55);belly=vec3(.72,.76,.74);finc=vec3(.20,.27,.28);}
  else if(vLook<1.5){back=vec3(.075,.085,.03);flank=vec3(.42,.31,.12);belly=vec3(.70,.60,.38);finc=vec3(.26,.17,.07);}
  else{back=vec3(.05,.085,.03);flank=vec3(.30,.36,.13);belly=vec3(.68,.66,.48);finc=vec3(.55,.13,.03);}
  vec3 c=mix(flank,back,smoothstep(.18,.62,up));c=mix(c,belly,smoothstep(-.35,-.8,up));
  if(vLook>.5&&vLook<1.5){ // a trout's spots, dark and a few red ones along the middle, and its rose stripe
    vec2 g=vec2(s*17.,up*3.4),q=floor(g),f=fract(g)-.5;float r=fract(sin(dot(q,vec2(12.98,78.2)))*43758.5);
    float spot=smoothstep(.30,.18,length(f+vec2(r-.5,fract(r*7.)-.5)*.4))*step(.35,r)*smoothstep(-.45,.0,up)*step(.16,s);
    c=mix(c,r>.86&&up<.35?vec3(.55,.06,.02):vec3(.02,.018,.012),spot*.85);c=mix(c,vec3(.55,.20,.16),smoothstep(.22,.0,abs(up-.05))*.35*smoothstep(.2,.4,s));}
  if(vLook>1.5)c=mix(c,vec3(.02,.03,.012),smoothstep(.15,.65,sin(s*34.+up*.8))*smoothstep(-.5,.15,up)*step(.2,s)*.7);
  if(vLook<.5)c=mix(c,vec3(.03,.08,.10),smoothstep(.09,.03,abs(up-.12))*.55*smoothstep(.15,.3,s));
  float gill=smoothstep(.010,.002,abs(length(vec2(s-.135,up*.055))-.062))*step(.16,s);c*=1.-.5*gill;
  c*=1.-.35*smoothstep(.006,.0,abs(up+.22-s*2.))*step(s,.05);
  if(fin>.5){float ray=.75+.25*sin((s*1.3+up*.2)*110.);c=mix(finc,flank,.25)*ray;}
  else{float e=length(vec2((s-.072),(vFish.y-.014)));c=mix(c,vec3(.80,.62,.18),smoothstep(.0205,.0185,e));c=mix(c,vec3(.004),smoothstep(.0135,.0115,e));c=mix(c,vec3(1.),smoothstep(.0045,.003,length(vec2(s-.067,vFish.y-.020))));}
  diffuseColor.rgb*=c; }`;
const SHINE=`{
  float side=(1.-smoothstep(.35,.8,abs(vAt.y-.02)))*(1.-vAt.z)*smoothstep(.02,.16,vAt.x);
  vec3 look=normalize(vViewPosition),nn=normalize(normal);float facing=clamp(dot(nn,look),0.,1.);
  // Scales: rows of small facets, each tipped its own way. They fade out before they are smaller than a pixel.
  vec2 g=vec2(vAt.x*74.,vAt.y*13.);g.x+=.5*mod(floor(g.y),2.);vec2 q=floor(g);float r=fract(sin(dot(q,vec2(41.3,17.9)))*9631.7),close=1.-smoothstep(.25,.8,fwidth(g.x));
  vec3 facet=normalize(nn+(vec3(r,fract(r*13.),fract(r*29.))-.5)*.5*close);
  // Films of colour that slide along the flank as it turns.
  vec3 film=.5+.5*cos(6.2832*(vec3(.0,.33,.62)+facing*1.15+vAt.x*.55+r*.12*close));
  float metal=vLook<.5?1.:.45;
  outgoingLight+=film*side*metal*.13*(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse)/max(vec3(.06),diffuseColor.rgb);
  #if NUM_DIR_LIGHTS > 0
    vec3 h=normalize(directionalLights[0].direction+look);float shine=pow(max(dot(facet,h),0.),38.)*.9+pow(max(dot(nn,h),0.),9.)*.22;
    outgoingLight+=directionalLights[0].color*sunlight*shine*side*metal*mix(vec3(1.),film*1.5,.35);
  #endif
}
#include <opaque_fragment>`;
const SEEN_FROM_ABOVE=`{
  float under=max(0.,vLevel-vSea.y),up=clamp((cameraPosition.y-vSea.y)/max(.01,distance(cameraPosition,vSea)),.02,1.);
  float way=under/sqrt(1.-(1.-up*up)/1.77),mirrored=.02+.98*pow(1.-up,5.);
  // The light that reaches it is dimmed on the way down, its red first; then it is lost again on the way up.
  outgoingLight*=exp(-under*vec3(.16,.05,.06));diffuseColor.a*=mix(1.,exp(-way*.075)*(1.-mirrored)*(1.-mirrored)*(.3+.7*uFlash),smoothstep(0.,.05,under));
  // From high up a flank is smaller than a pixel: what reaches the eye is its flash as it rolls, now one fish, now another.
  float far=uFlash*smoothstep(12.,45.,distance(cameraPosition,vSea));outgoingLight*=1.+far*1.6;outgoingLight+=far*pow(max(0.,abs(normalize(normal).x)),3.)*.28*vec3(.8,1.,.95)*exp(-under*.12);
}
`;
export function createFish(count){
  const geometry=fishGeometry(),flash={value:1};
  const swim=new T.InstancedBufferAttribute(new Float32Array(count*4),4),look=new T.InstancedBufferAttribute(new Float32Array(count),1);
  for(const a of [swim,look])a.setUsage(T.DynamicDrawUsage);geometry.setAttribute('aSwim',swim);geometry.setAttribute('aLook',look);
  // Two ways to draw the same fish. Under water: solid, before the water. From above the surface is as good as opaque over
  // a deep bed, whatever swims just under it, so there they are drawn after it, each as faint as the water over its back makes it.
  const make=above=>{const material=toonMaterial({color:'#ffffff',side:T.DoubleSide,transparent:above}),original=material.onBeforeCompile;
  material.onBeforeCompile=shader=>{original(shader);shader.uniforms.uFlash=flash;
    shader.vertexShader=HEAD+shader.vertexShader.replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
      vec2 fishAt=fishBend(aAt.x);objectNormal=normalize(vec3(objectNormal.x,objectNormal.y,objectNormal.z+fishAt.y*objectNormal.x));`)
      .replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed.x+=fishAt.x;vAt=aAt;vFish=position;vLook=aLook;vLevel=aSwim.w;vSea=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;');
    shader.fragmentShader='uniform float uFlash;varying vec3 vAt;varying vec3 vFish;varying float vLook;varying float vLevel;varying vec3 vSea;\n'+shader.fragmentShader.replace('#include <color_fragment>',PAINT).replace('#include <opaque_fragment>',above?SHINE.replace('#include <opaque_fragment>',SEEN_FROM_ABOVE+'#include <opaque_fragment>'):SHINE);};
  material.customProgramCacheKey=()=>'river-fish'+(above?'-above':'');return material;};
  // Named as the old one was: main.js keeps the river's fish through the winter by it.
  const mesh=new T.InstancedMesh(geometry,make(false),count),over=new T.InstancedMesh(geometry,make(true),0),group=new T.Group();
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);over.instanceMatrix=mesh.instanceMatrix;over.renderOrder=5;
  for(const m of [mesh,over]){m.name='river_fish';m.count=0;m.frustumCulled=false;group.add(m);}
  const m=new T.Matrix4(),p=new T.Vector3(),q=new T.Quaternion(),e=new T.Euler(),k=new T.Vector3();let n=0;
  return {group,mesh,over,/** How much sun reaches the water, 0..1: what a flank can flash with. */ flash,begin(){n=0;},
    /** A fish `size` metres long at x, y (up), z, nose along `yaw` (about y; 0 = +z) and `pitch` (positive nose down), rolled about its length.
     * `surface`: the water's level over it. `phase` of its wave, `beat` how hard it swims (1: cruising), `bend` into a turn. */
    add(x,y,z,{yaw=0,pitch=0,roll=0,quaternion=null,size=.3,look:kind=0,phase=0,beat=1,bend=0,surface=-1e4}){
      if(n>=count)return;
      m.compose(p.set(x,y,z),quaternion??q.setFromEuler(e.set(pitch,yaw,roll,'YXZ')),k.setScalar(size));mesh.setMatrixAt(n,m);
      swim.setXYZW(n,phase,beat,bend,surface);look.setX(n,kind);n++;
    },
    /** `above`: the eye is over the water. The other mesh stays, drawing none, so that its shader is ready for the dive. */
    end(above=false){mesh.count=above?0:n;over.count=above?n:0;for(const a of [mesh.instanceMatrix,swim,look]){a.clearUpdateRanges();a.addUpdateRange(0,n*a.itemSize);a.needsUpdate=true;}},
    get count(){return n;}};
}
/** What a swimming thing's body does between two frames: its wave's phase, how hard it beats, its bend and roll. Kept on `f.body`. */
export function swimBody(f,vx,vy,vz,dt,size,flash=0){
  const b=f.body??={phase:f.phase,beat:.6,bend:0,yaw:Math.atan2(vx,-vy),pitch:0,roll:0},speed=Math.hypot(vx,vy,vz),flat=Math.hypot(vx,vy);
  const goal=flat>.03?Math.atan2(vx,-vy):b.yaw,turn=Math.atan2(Math.sin(goal-b.yaw),Math.cos(goal-b.yaw)),k=1-Math.exp(-dt*9);
  b.yaw+=turn*k;b.pitch+=(Math.max(-1.1,Math.min(1.1,Math.atan2(-vz,Math.max(.12,flat))))-b.pitch)*k;
  // Body lengths a second set the beat, as in real fish: small ones flicker, big ones sweep.
  const lengths=speed/Math.max(.1,size);b.beat+=(Math.min(1.5,.35+lengths*.16)-b.beat)*(1-Math.exp(-dt*6));b.phase+=dt*(3.5+Math.min(34,lengths*4.2));
  b.bend+=(Math.max(-1,Math.min(1,turn*1.6))-b.bend)*(1-Math.exp(-dt*12));
  b.roll+=(Math.max(-.9,Math.min(.9,-turn*1.1))+flash-b.roll)*(1-Math.exp(-dt*10));
  return b;
}
export {smooth};
