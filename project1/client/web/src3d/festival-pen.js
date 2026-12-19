/** How the festival's hand-made things are drawn: a pen merges small coloured solids into a few meshes, and bakes the
 * lamps' warm light into each vertex (`aLamp`), which the material adds as night falls. No scene lights, so no other
 * material in the valley compiles or pays for them, and a hundred lamps cost what none do.
 */
import * as T from '../vendor/three.module.min.js';
import {style,toonMaterial} from './style.js';

export const hash=i=>{const s=Math.sin(i*127.1+311.7)*43758.5453;return s-Math.floor(s);};
export const SNOW='#e6ebf1',WOOD='#7a5233',DARK='#4c3321',RED='#b9202b',GREEN='#2f7a47',BLUE='#2d5f9a',GOLD='#d99a2b',CREAM='#efe3c8',AMBER='#ff9c35';
const WARM=[1,.56,.24],COLD=[.62,.86,1],snow=new T.Color(SNOW);

/** The light at a point with a normal from lamps [{at,power,reach}] (scene coordinates). `wrap`: how much reaches the far side. */
export function lampLight(p,n,lamps,wrap=.22){
  let sum=0;
  for(const l of lamps){
    const x=l.at[0]-p[0],y=l.at[1]-p[1],z=l.at[2]-p[2],d=Math.hypot(x,y,z);if(d>=l.reach)continue;
    sum+=l.power*(wrap+(1-wrap)*Math.max(0,(x*n[0]+y*n[1]+z*n[2])/Math.max(d,1e-4)))/(1+d*d/1.6)*(1-d/l.reach);
  }
  return sum;
}

/** A toon material that adds the baked lamplight at night. `sway`: cloth that moves by its own `aSway` (how far, which way). */
export function lampMaterial(parameters,night,sway=false){
  const material=toonMaterial(parameters),compile=material.onBeforeCompile,key=material.customProgramCacheKey.bind(material);
  material.onBeforeCompile=(shader,renderer)=>{
    compile.call(material,shader,renderer);shader.uniforms.uLampNight=night;
    shader.vertexShader='attribute vec3 aLamp;varying vec3 vLamp;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
vLamp=aLamp;${sway?'transformed+=aSway*(sin(uTime*1.3+position.x*.31+length(aSway)*5.)*.75+sin(uTime*2.9+position.z*.7+length(aSway)*9.)*.25);':''}`);
    if(sway)shader.vertexShader=`attribute vec3 aSway;${/uniform float uTime\b/.test(shader.vertexShader)?'':'uniform float uTime;'}
`+shader.vertexShader;shader.uniforms.uTime=style.time;
    shader.fragmentShader='uniform float uLampNight;varying vec3 vLamp;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vLamp*uLampNight;');
  };
  material.customProgramCacheKey=()=>key()+`:festival-lamp-v2:${+sway}`;
  return material;
}

/** `pen(prop, scale)` gives put(set, geometry, colour, [x,y,z], [rx,ry,rz], size, self) in the prop's own frame, +z its front;
 * rx and rz tilt the piece where it stands, then ry turns it.
 * Sets: `snowy` takes a snow cap, `clean` does not, `glow` is a light itself. `ice` is clear and lit cold, `cloth`
 * hangs and sways. `self`: light of its own (a lit tent's canvas). */
export function createPens(lamps,sets={snowy:[],clean:[],glow:[],ice:[],cloth:[]}){
  const m=new T.Matrix4(),world=new T.Matrix4(),q=new T.Quaternion(),e=new T.Euler(0,0,0,'YXZ'),c=new T.Color(),up=new T.Vector3(0,1,0);
  const pen=(p,scale=1)=>{
    const frame=new T.Matrix4().compose(new T.Vector3(...p.at),new T.Quaternion().setFromAxisAngle(up,p.yaw??0),new T.Vector3(scale,scale,scale));
    const near=lamps.filter(l=>Math.hypot(l.at[0]-p.at[0],l.at[2]-p.at[2])<l.reach+4*scale);
    const front=new T.Vector3(0,0,1).applyAxisAngle(up,p.yaw??0);
    return (set,geometry,tint,pos=[0,0,0],rot=[0,0,0],size=[1,1,1],self=0)=>{
      m.compose(new T.Vector3(...pos),q.setFromEuler(e.set(...rot)),new T.Vector3(...(typeof size==='number'?[size,size,size]:size)));world.multiplyMatrices(frame,m);
      const g=(geometry.index?geometry.toNonIndexed():geometry.clone()).applyMatrix4(world),P=g.attributes.position.array,N=g.attributes.normal.array,color=new Float32Array(P.length),lamp=new Float32Array(P.length);
      for(let i=0;i<P.length;i+=3){
        c.set(typeof tint==='function'?tint(i/9|0):tint);c.toArray(color,i);
        if(set==='glow')continue;
        const n=[N[i],N[i+1],N[i+2]],light=lampLight([P[i],P[i+1],P[i+2]],n,near,set==='snowy'?.3:.22)+self,a=set==='snowy'&&n[1]>.6?snow:c,hue=set==='ice'?COLD:WARM;
        lamp[i]=a.r*hue[0]*light;lamp[i+1]=a.g*hue[1]*light;lamp[i+2]=a.b*hue[2]*light;
      }
      const part={position:P,normal:N,color,aLamp:lamp};
      if(set==='cloth'){part.aSway=new Float32Array(P.length);for(let i=0;i<P.length;i+=3){const w=Math.max(0,(p.hang-(P[i+1]-p.at[1]))/p.hang)**1.5*.5;part.aSway[i]=front.x*w;part.aSway[i+2]=front.z*w;}}  // still at the top, `hang` metres up
      sets[set].push(part);
    };
  };
  return {pen,sets};
}

export function joinSet(list){
  const g=new T.BufferGeometry();
  for(const k of Object.keys(list[0])){const a=new Float32Array(list.reduce((n,p)=>n+p[k].length,0));let o=0;for(const p of list){a.set(p[k],o);o+=p[k].length;}g.setAttribute(k,new T.BufferAttribute(a,3));}
  return g;
}

export const box=(x,y,z)=>new T.BoxGeometry(x,y,z),tube=(a,b,h,n=8)=>new T.CylinderGeometry(a,b,h,n),ball=(r,n=8)=>new T.SphereGeometry(r,n,Math.max(4,n-2)),cone=(r,h,n=8)=>new T.ConeGeometry(r,h,n);
/** A candy-cane pole: its twelve sides wind round it, and `stripes` colours them in threes (two stripes a turn). */
export function pole(r,h){
  const rows=Math.max(4,Math.round(h/r/1.2)),g=new T.CylinderGeometry(r,r,h,12,rows,true),P=g.attributes.position,N=g.attributes.normal;
  for(let i=0;i<P.count;i++){const a=P.getY(i)/r*.5,c=Math.cos(a),s=Math.sin(a);for(const v of [P,N]){const x=v.getX(i),z=v.getZ(i);v.setXYZ(i,x*c-z*s,v.getY(i),x*s+z*c);}}
  return g;
}
export const stripes=(a,b,h,r)=>{const rows=Math.max(4,Math.round(h/r/1.2));return tri=>Math.floor((tri>>1)/rows)%6<3?a:b;};  // CylinderGeometry indexes side by side, each side top to bottom
const starShape=new T.Shape();for(let i=0;i<10;i++){const a=i/10*Math.PI*2+Math.PI/2,r=i%2?.2:.46;starShape[i?'lineTo':'moveTo'](Math.cos(a)*r,Math.sin(a)*r);}
export const star=new T.ExtrudeGeometry(starShape,{depth:.08,bevelEnabled:true,bevelThickness:.05,bevelSize:.02,bevelSegments:1}).translate(0,0,-.04);
/** A faceted star, a point out in front and behind; `facets` shades its sides in turn. */
export const barnStar=(()=>{const v=[],p=i=>{const a=i/10*Math.PI*2+Math.PI/2,r=i%2?.2:.5;return [Math.cos(a)*r,Math.sin(a)*r,0];};
  for(let i=0;i<10;i++)v.push(...p(i),...p(i+1),0,0,.13,...p(i+1),...p(i),0,0,-.13);
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.computeVertexNormals();return g;})();
export const facets=(light,deep)=>tri=>(tri>>1)%2?deep:light;
const loop=cone(.13,.26,6),knot=ball(.06,6),tail=box(.07,.34,.02);
export function bow(put,x,y,z,s=1,tint=RED){
  for(const k of [-1,1]){put('clean',loop,tint,[x+k*.13*s,y,z],[0,0,k*Math.PI/2],[s,s,.55*s]);put('clean',tail,tint,[x+k*.07*s,y-.2*s,z],[0,0,k*.3],s);}
  put('clean',knot,tint,[x,y,z+.01],[0,0,0],s);
}
/** A sitting cat, in snow or in paint. */
export function cat(put,set,fur,scarf,[x,y,z]=[0,0,0],s=1,yaw=0){
  const C=Math.cos(yaw),S=Math.sin(yaw),at=(a,b,c)=>[x+(a*C+c*S)*s,y+b*s,z+(-a*S+c*C)*s],part=(to,g,tint,p,r=[0,0,0],size=[1,1,1])=>put(to,g,tint,at(...p),[r[0],r[1]+yaw,r[2]],size.map(v=>v*s));
  part(set,ball(.46,12),fur,[0,.36,0],[0,0,0],[1,.95,1]);part(set,ball(.32,12),fur,[0,.96,.03]);
  for(const k of [-1,1]){part(set,cone(.12,.24,5),fur,[k*.19,1.27,.02],[0,0,-k*.25]);part('clean',ball(.04,6),'#1d1a18',[k*.12,1.02,.32]);part(set,ball(.13,8),fur,[k*.2,.12,.4]);
    for(const j of [-1,1])part('clean',tube(.006,.006,.3,3),DARK,[k*.24,.93+j*.03,.3],[0,0,Math.PI/2+k*j*.16]);}
  part('clean',ball(.035,6),'#d4707a',[0,.94,.35]);part(set,new T.TorusGeometry(.3,.09,6,12,3.4),fur,[.28,.2,-.3],[Math.PI/2,0,.4]);
  part('clean',new T.TorusGeometry(.27,.075,6,16),scarf,[0,.73,.02],[Math.PI/2,0,0]);part('clean',box(.13,.34,.05),scarf,[.14,.56,.4],[-.15,0,.1]);
}
/** A fish on its side, nose to +x. */
export function fish(put,tint,[x,y,z],s=1,rot=[0,0,0]){
  const turn=new T.Vector3(-.27*s,0,0).applyEuler(new T.Euler(...rot,'YXZ'));
  put('clean',ball(.2,10),tint,[x,y,z],rot,[s,.5*s,.3*s]);put('clean',cone(.12,.18,4),tint,[x+turn.x,y+turn.y,z+turn.z],[rot[0],rot[1],rot[2]-Math.PI/2],[s,s,.3*s]);
}
