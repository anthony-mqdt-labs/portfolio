/** The festival's landmark: a Christmas pyramid, the candle-turned wooden tower of old winter markets. Three open floors of
 * painted figures go round under a paddle rotor. Returns the turning parts; the frame goes into the pen's sets.
 */
import * as T from '../vendor/three.module.min.js';
import {createPens,joinSet,box,tube,ball,cone,star,cat,fish,WOOD,DARK,RED,GREEN,BLUE,GOLD,CREAM,AMBER} from './festival-pen.js';

export const PYRAMID={tiers:[{y:.7,r:2.5,h:2.2},{y:3.2,r:1.85,h:1.85},{y:5.35,r:1.3,h:1.5}],rotor:7.5,height:8.5};

export function buildPyramid(p,scale,pens,material){
  const put=pens.pen(p,scale),{tiers}=PYRAMID,spin=[];
  put('snowy',tube(2.75,2.95,.4,12),WOOD,[0,.2,0]);put('snowy',tube(2.55,2.65,.22,12),DARK,[0,.5,0]);
  for(let i=0;i<12;i++){const a=(i+.5)/12*Math.PI*2;put('clean',star,i%2?GOLD:CREAM,[Math.sin(a)*2.79,.2,Math.cos(a)*2.79],[0,a,0],[.34,.34,.4]);}
  put('clean',tube(.09,.12,PYRAMID.rotor,8),GOLD,[0,PYRAMID.rotor/2+.2,0]);
  tiers.forEach((t,k)=>{
    const next=tiers[k+1]?.r??.75,roof=t.y+t.h,n=6,tint=[RED,GREEN,BLUE][k];
    put('snowy',tube(t.r+.06,t.r+.06,.14,12),tint,[0,t.y,0]);put('clean',new T.TorusGeometry(t.r+.07,.035,5,24),GOLD,[0,t.y+.02,0],[Math.PI/2,0,0]);
    put('snowy',tube(next+.12,t.r+.22,.26,12),tint,[0,roof+.02,0]);put('clean',new T.TorusGeometry(t.r+.2,.035,5,24),GOLD,[0,roof-.1,0],[Math.PI/2,0,0]);
    for(let i=0;i<n;i++){
      const a=i/n*Math.PI*2,b=(i+.5)/n*Math.PI*2,r=t.r-.06,x=Math.sin(a)*r,z=Math.cos(a)*r;
      put('clean',tube(.055,.055,t.h,6),CREAM,[x,t.y+t.h/2,z]);put('clean',ball(.1,6),tint,[x,t.y+t.h*.5,z]);
      for(const s of [-1,1])put('clean',box(.05,.05,.42),CREAM,[x+Math.cos(a)*s*.15,roof-.28,z-Math.sin(a)*s*.15],[s*.8,a+Math.PI/2,0]);
      // A low rail and a candle between each pair of posts.
      const L=2*r*Math.sin(Math.PI/n),mx=Math.sin(b)*r*Math.cos(Math.PI/n),mz=Math.cos(b)*r*Math.cos(Math.PI/n);
      put('clean',box(L,.05,.04),CREAM,[mx,t.y+.36,mz],[0,b,0]);for(let j=-2;j<=2;j++)put('clean',box(.035,.3,.03),tint,[mx+Math.cos(b)*j*L/6,t.y+.2,mz-Math.sin(b)*j*L/6],[0,b,0]);
      const o=t.r+.02;put('clean',tube(.05,.055,.26,7),CREAM,[Math.sin(b)*o,t.y+.2,Math.cos(b)*o]);put('glow',cone(.05,.17,6),AMBER,[Math.sin(b)*o,t.y+.42,Math.cos(b)*o]);
    }
    // The turning floor and its figures, lit by the candles round it.
    const ring=Array.from({length:n},(_,i)=>{const b=(i+.5)/n*Math.PI*2;return {at:[Math.sin(b)*t.r,.55,Math.cos(b)*t.r],power:1.1,reach:3};}),turn=createPens([...ring,{at:[0,t.h-.2,0],power:1,reach:3}]),fig=turn.pen({at:[0,0,0]});
    fig('clean',tube(t.r*.84,t.r*.84,.07,20),WOOD,[0,.1,0]);
    const count=[8,7,5][k];for(let i=0;i<count;i++){
      const a=i/count*Math.PI*2,r=t.r*.6,x=Math.sin(a)*r,z=Math.cos(a)*r;
      if(k===0){if(i%2)cat(fig,'clean',['#d98a3d','#e9e2d4','#6f6a68','#3b3532'][i>>1],[RED,GREEN,BLUE,GOLD][i>>1],[x,.14,z],.95,a);
        else for(let j=0;j<3;j++)fig('clean',cone(.42-j*.1,.52,8),j===2?'#3f8a56':GREEN,[x,.5+j*.32,z]);}
      else if(k===1){fig('clean',tube(.02,.02,.7,4),GOLD,[x,.45,z]);fish(fig,[RED,GOLD,BLUE,CREAM][i%4],[x,.85+.12*(i%2),z],1.5,[0,a,0]);}
      else fig('clean',star,i%2?CREAM:GOLD,[x,.62,z],[0,a,0],[.75,.75,1],.25);
    }
    const mesh=new T.Mesh(joinSet(turn.sets.clean),material);mesh.name=`festival_pyramid_${k}`;mesh.castShadow=true;spin.push([mesh,t.y,k%2?-.32:.26]);
  });
  { // The rotor: long tilted paddles that the rising heat turns.
    const turn=createPens([{at:[0,-.9,0],power:5,reach:5}]),fig=turn.pen({at:[0,0,0]}),blades=12;
    fig('clean',tube(.22,.28,.24,10),GOLD);fig('clean',cone(.16,.42,8),GOLD,[0,.32,0]);
    for(let i=0;i<blades;i++){const a=i/blades*Math.PI*2,r=1.35;fig('clean',tube(.018,.018,1.3,4),DARK,[Math.sin(a)*.8,0,Math.cos(a)*.8],[Math.PI/2,a,0]);
      fig('clean',box(.46,.03,1.5),i%2?RED:CREAM,[Math.sin(a)*(r+.2),0,Math.cos(a)*(r+.2)],[0,a,.5]);}
    const mesh=new T.Mesh(joinSet(turn.sets.clean),material);mesh.name='festival_pyramid_rotor';mesh.castShadow=true;spin.push([mesh,PYRAMID.rotor,.5]);
  }
  const group=new T.Group();group.name='festival_pyramid';group.position.set(...p.at);group.scale.setScalar(scale);
  for(const [mesh,y] of spin){mesh.position.y=y;group.add(mesh);}
  return {group,update(time){for(const [mesh,,rate] of spin)mesh.rotation.y=time*rate;}};
}
/** Lamps the rest of the festival sees from it. */
export const pyramidLamps=(p,scale)=>PYRAMID.tiers.flatMap(t=>[0,1,2,3].map(i=>{const a=i*Math.PI/2+.5,r=(t.r+.5)*scale;return {at:[p.at[0]+Math.sin(a)*r,p.at[1]+(t.y+.5)*scale,p.at[2]+Math.cos(a)*r],power:1.2,reach:5};}));
