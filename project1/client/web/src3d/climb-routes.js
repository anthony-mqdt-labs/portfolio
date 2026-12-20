/** Climbing routes: lines of visible holds up chosen cliffs, the fast way to the top. A cliff is chosen where he can
 * walk to its foot and stand on its top; the route goes up the rock's own fall line, wandering from side to side.
 * The whole of any face can be climbed free (shared/activities/wall.js); on a route a jump springs from hold to hold.
 * Each hold is a granite flake with orange sunburst lichen (shared/geometry/climb/build_hold.py), every fifth one a
 * ledge; a cairn stands at the foot and at the top. Placed from the drawn ground; deterministic.
 */
import {hash} from './moraine.js';
const HOLD='climb/hold.glb',SPLIT='waterside/split_rock.glb',ROCK='waterside/river_rock.glb',LOG='deadfall/fallen_redwood.glb';

/** Cliffs worth a route inside `area` ([x0, y0, x1, y1]): [{path: [[x, y]...], rise}], highest first, `spacing` m apart.
 * `path` runs up the fall line from where he stands at the foot to the first ground over the brow that he could stand on. */
export function chooseRoutes(area,height,open=()=>true,{step=20,spacing=120,max=12,minRise=14,maxRise=215,maxFoot=320}={}){
  const grade=(x,y,e)=>[(height(x+e,y)-height(x-e,y))/(2*e),(height(x,y+e)-height(x,y-e))/(2*e)],found=[];
  for(let sx=area[0];sx<area[2];sx+=step)for(let sy=area[1];sy<area[3];sy+=step){
    const h=height(sx,sy);if(!(h<maxFoot)||Math.hypot(...grade(sx,sy,2))>.6||!open(sx,sy))continue;
    // Up the slope to a face that starts within 14 m.
    let x=sx,y=sy,onto=false,foot=[sx,sy];
    for(let k=0;k<14&&!onto;k++){const [a,b]=grade(x,y,3),l=Math.hypot(a,b)||1;x+=a/l;y+=b/l;const g=Math.hypot(...grade(x,y,1.5));onto=g>1.5;if(g<.8)foot=[x,y];}
    if(!onto)continue;
    const path=[[x,y]];let steep=0,top=false;
    for(let k=0;k<450&&!top;k++){
      const [a,b]=grade(x,y,1.5),l=Math.hypot(a,b);if(!(l>1e-3)){top=l<=1e-3;break;}  // level: a flat top
      if(l<.75){top=true;for(let j=1;j<8;j++)if(Math.hypot(...grade(x+a/l*j,y+b/l*j,1.5))>.9)top=false;if(top)break;}
      x+=a/l*.4;y+=b/l*.4;steep+=l>1.2;path.push([x,y]);
    }
    const rise=height(x,y)-height(...path[0]);
    if(top&&rise>=minRise&&rise<=maxRise&&steep/path.length>.8)found.push({path:[foot,...path],rise});
  }
  found.sort((a,b)=>b.rise-a.rise);const out=[];
  for(const r of found){if(out.length>=max)break;if(out.every(q=>Math.hypot(q.path[0][0]-r.path[0][0],q.path[0][1]-r.path[0][1])>=spacing))out.push(r);}
  return out;
}

/** The holds of a route, from a reach over the ground to just under the brow: [{x, y, z, n, size}]. (x, y, z) is the
 * hold's top on the face, n the face's direction there. Neighbours are 2.2 to 3.2 m apart, one leap. */
export function routeHolds({path},height){
  const [x0,y0]=path[0],foot=height(x0,y0),top=height(...path.at(-1)),out=[];
  let next=foot+2.2,i=0,k=0;
  while(next<top-1.2&&k<200){
    while(i<path.length-1&&height(...path[i])<next)i++;
    // Off the line to one side and then the other; the same height is then found again on the face there.
    const [px,py]=path[i],e=1,g0=[(height(px+e,py)-height(px-e,py))/2,(height(px,py+e)-height(px,py-e))/2],l0=Math.hypot(...g0)||1,n0=[-g0[0]/l0,-g0[1]/l0],wander=3.4*(Math.sin(k*.3+6.3*hash(x0,y0,2090))-Math.sin(6.3*hash(x0,y0,2090)))*Math.min(1,(top-next)/12),side=wander+(hash(x0,y0,2100+k)-.5)*1.7;  // back on the line for the top-out
    let x=px-n0[1]*side,y=py+n0[0]*side;
    for(let t=0;t<24;t++){const d=height(x,y)-next;if(Math.abs(d)<.03)break;const a=(height(x+.5,y)-height(x-.5,y)),b=(height(x,y+.5)-height(x,y-.5)),m=a*a+b*b;if(m<.2)break;const s=Math.max(-.6/Math.sqrt(m),Math.min(.6/Math.sqrt(m),d/m));x-=a*s;y-=b*s;}
    const a=height(x+.4,y)-height(x-.4,y),b=height(x,y+.4)-height(x,y-.4),l=Math.hypot(a,b),z=height(x,y);
    if(l/.8>.9&&Math.abs(z-next)<.6)out.push({x,y,z,n:[-a/l,-b/l],size:(k%5===3?1.3:.65)+.35*hash(x0,y0,2400+k)});
    next+=1.9+.6*hash(x0,y0,2300+k);k++;
  }
  return out;
}

/** A cairn, as walkers leave to mark a way: four split stones, each on the last. */
export function buildCairn(x,y,height){
  const out=[];let z=height(x,y);[.62,.46,.34,.22].forEach((s,k)=>{const w=hash(x,y,2500+k);out.push({asset:SPLIT,position_m:[x+(w-.5)*.12*s,y+(hash(x,y,2510+k)-.5)*.12*s,z-(k?.03:.08)],yaw_deg:w*360,scale:[s,s,s],tint:[.8,.79,.75],moraine:true,hold:true});z+=.5*s;});return out;
}

/** What a route adds to the scene: its holds and a cairn at the foot and the top, as rock records (rock-lod.js). */
export function routeStones(route,holds,height){
  const stones=holds.map(h=>({asset:HOLD,position_m:[h.x-h.n[0]*.04*h.size,h.y-h.n[1]*.04*h.size,h.z],yaw_deg:Math.atan2(h.n[1],h.n[0])*180/Math.PI,scale:[h.size,h.size,h.size],tint:[.86,.85,.81],moraine:true,hold:true}));
  const cairn=(x,y)=>stones.push(...buildCairn(x,y,height));
  const [x0,y0]=route.path[0],[x1,y1]=route.path.at(-1),a=route.path[Math.min(12,route.path.length-1)],b=route.path[Math.max(0,route.path.length-12)],unit=(u,v)=>{const l=Math.hypot(u,v)||1;return [u/l,v/l];};
  const out=unit(x0-a[0],y0-a[1]),on=unit(x1-b[0],y1-b[1]);
  cairn(x0+out[0]*3-out[1]*1.8,y0+out[1]*3+out[0]*1.8);cairn(x1+on[0]*2.5-on[1]*1.5,y1+on[1]*2.5+on[0]*1.5);
  return stones;
}

/** Look-up for the climb (wall.js `world.holds`): the holds within `reach` m of (x, y, z). */
export function holdFinder(holds,cell=6){
  const grid=new Map(),key=(i,j)=>i*65536+j;for(const h of holds){const k=key(Math.floor(h.x/cell),Math.floor(h.y/cell));if(!grid.has(k))grid.set(k,[]);grid.get(k).push(h);}
  return (x,y,z,reach)=>{const out=[],i0=Math.floor((x-reach)/cell),i1=Math.floor((x+reach)/cell),j0=Math.floor((y-reach)/cell),j1=Math.floor((y+reach)/cell);
    for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++)for(const h of grid.get(key(i,j))??[])if(Math.hypot(h.x-x,h.y-y,h.z-z)<=reach)out.push(h);return out;};
}

/** A line of stones to run and jump along, from the open ground up to an outcrop: seven split blocks, low and close at the
 * start, taller and farther apart toward the rock, winding a little. Of sixteen headings the first whose whole line is
 * open and nearly level is taken; null where none is. Records are solid boulders (main.js). */
export function boulderRun(site,height,open){
  const {x,y}=site,h0=height(x,y),turn=hash(x,y,2600)*Math.PI*2;
  for(let k=0;k<16;k++){
    const a=turn+k*Math.PI/8,out=[];let d=6.2,ok=true;
    for(let i=6;i>=0&&ok;i--){
      const bend=Math.sin(i*.9+hash(x,y,2601)*6)*1.5,px=x+Math.cos(a)*d-Math.sin(a)*bend,py=y+Math.sin(a)*d+Math.cos(a)*bend,h=height(px,py);
      if(h==null||Math.abs(h-h0)>5||Math.hypot(height(px+2,py)-h,height(px,py+2)-h)>.8||!open(px,py)){ok=false;break;}
      const s=1.8+.2*i+.3*hash(px,py,2602),w=hash(px,py,2603);
      out.unshift({asset:SPLIT,position_m:[px,py,h-.12*s],yaw_deg:hash(px,py,2604)*360,scale:[s,s,s],tint:[.8+.12*w,.8+.11*w,.76+.1*w],moraine:true,run:true});
      d+=3.9+.26*i;
    }
    if(ok)return out;
  }
  return null;
}

/** The tops of solid stones he could land on, for the running leap from rock to rock (wall.js `world.tops`):
 * (x, y, reach) -> [{x, y, z}]. A top counts where there is room to stand and it is clear of the ground. */
export function rockTops(stones,hitTest,height,cell=10){
  const grid=new Map(),key=(i,j)=>i*65536+j;
  for(const s of stones){
    const [x,y,z]=s.position_m,r=s.scale[0];let best=null;
    // The middle first; a lopsided block may stand highest a little to one side.
    for(const [dx,dy] of [[0,0],[.25,0],[-.25,0],[0,.25],[0,-.25]]){const px=x+dx*r,py=y+dy*r,g=height(px,py),t=hitTest.floor(px,py,z+r*1.6,g);if(t!=null&&t>g+.7&&(!best||t>best.z+.15)&&!hitTest([px,py,t+.8],[px,py,t+1.4],.35))best={x:px,y:py,z:t};}
    if(best){const k=key(Math.floor(best.x/cell),Math.floor(best.y/cell));if(!grid.has(k))grid.set(k,[]);grid.get(k).push(best);}
  }
  return (x,y,reach)=>{const out=[];for(let i=Math.floor((x-reach)/cell);i<=Math.floor((x+reach)/cell);i++)for(let j=Math.floor((y-reach)/cell);j<=Math.floor((y+reach)/cell);j++)for(const t of grid.get(key(i,j))??[])if(Math.hypot(t.x-x,t.y-y)<=reach)out.push(t);return out;};
}

/** The linked routes: ways to keep moving from one thing to climb, run over or swing on to the next. `legs` are open ground between
 * features already in the world (core x, y), and linkStones fills them. `way` is the whole route as it is played, for the check
 * (client/web/tools/review-route.cjs).
 *  - high line: the 105 m climb, the stones and outcrop at its top, the meadow (the gentle way across it: the ground falls away west of the first outcrop), the second line of stones, the gorge rim, over the gorge
 *    by rope, and out along the far bank.
 *  - short cliff: the 29 m climb, then down the line of stones behind it. */
export const LINKED_ROUTES=[
  {name:'high line',climb:[-293,720],legs:[[[-261,736],[-246,763],[-234,788]],[[-255,798],[-247,826],[-250,846],[-249,862],[-254,874],[-264,888],[-266,899],[-280,910],[-292,931],[-304,955],[-325,973],[-328,984]],[[-324,1026],[-306,1044],[-300,1068],[-300,1092],[-300,1124]],[[-358,1129],[-378,1134],[-404,1141]]],
    way:[[-261,736],[-246,763],[-234,790],[-253,789],[-255,798],[-247,826],[-250,846],[-249,862],[-254,874],[-264,888],[-266,899],[-280,910],[-292,931],[-304,955],[-325,973],[-328,984],[-334,1014],[-324,1026],[-306,1044],[-300,1068],[-300,1092],[-300,1126],'ropes',[-358,1129],[-378,1134],[-404,1141]]},
  {name:'short cliff',climb:[-140,442],legs:[[[-130,468],[-116,470],[-102,468]]],way:[[-131,460],[-130,468],[-116,470],[-102,468],[-90,466],[-64,478],[-52,484]]},
];
/** What fills a leg: a train of erratics, as ice leaves them, about a stone's run apart. Most are low enough to vault, some tall enough to
 * spring onto and run off, one a windfallen trunk where the ground is even; small ones lie about them, and a cairn stands by the way now
 * and then. `open(x, y)` is false where a stone may not go. Records as moraine.js makes them; `logs` apart, for the ferns and the grass. */
export function linkStones(path,height,open,{every=14,ends=9}={}){
  const stones=[],logs=[],seg=path.slice(1).map((b,i)=>{const a=path[i],l=Math.hypot(b[0]-a[0],b[1]-a[1]);return {a,l,d:[(b[0]-a[0])/l,(b[1]-a[1])/l]};}),total=seg.reduce((t,q)=>t+q.l,0);
  const at=t=>{for(const q of seg){if(t<=q.l||q===seg.at(-1))return {x:q.a[0]+q.d[0]*t,y:q.a[1]+q.d[1]*t,d:q.d};t-=q.l;}};
  const tint=(x,y)=>{const w=hash(x,y,4001);return [.72+.18*w,.74+.17*w,.68+.15*w];},rock=(x,y,s,k)=>stones.push({asset:ROCK,position_m:[x,y,height(x,y)-(s<.8?.25:.12)*s],yaw_deg:hash(x,y,4002+k)*360,scale:[s,s,s],tint:tint(x,y),moraine:true});
  for(let t=ends,k=0;t<total-ends;k++){
    const {x:px,y:py,d}=at(t),n=[-d[1],d[0]],w=hash(px,py,4010);let x=px,y=py,ok=false;
    for(const off of [0,1.2,-1.2,2.2,-2.2]){x=px+n[0]*off;y=py+n[1]*off;if(open(x,y)){ok=true;break;}}
    const straight=[-16,16].every(o=>{const q=at(Math.max(0,Math.min(total,t+o))).d;return q[0]*d[0]+q[1]*d[1]>.96;});
    t+=every*(.85+.3*hash(px,py,4011));if(!ok)continue;
    // A trunk across the way, crossed between its root plate and its first broken limb (those would stop him), once on a long leg, where the way runs straight: at a bend it would lie along it.
    if(!logs.length&&total>90&&k>=2&&straight){
      const side=w<.5?1:-1,s=.9,a=Math.atan2(n[1]*side,n[0]*side),bx=x-Math.cos(a)*6.5*s,by=y-Math.sin(a)*6.5*s;const on=q=>height(bx+Math.cos(a)*q*s,by+Math.sin(a)*q*s),rise=(on(22)-on(0))/(22*s);let over=0,under=0,clear=Math.abs(rise)<.45;
      // It lies along the slope, so only the ground's bumps under it matter.
      for(let q=-2;q<=22;q+=2){const v=on(q)-on(0)-rise*q*s;over=Math.max(over,v);under=Math.min(under,v);if(!open(bx+Math.cos(a)*q*s,by+Math.sin(a)*q*s))clear=false;}
      if(clear&&over-under<1.3){logs.push({asset:LOG,position_m:[bx,by,on(0)+over-.24*s],yaw_deg:a*180/Math.PI,pitch_deg:Math.atan(rise)*180/Math.PI,scale:[s,s,s],tint:[.95,.94,.92],deadfall:true});continue;}
    }
    rock(x,y,w<.72?1.65+.4*hash(px,py,4012):2.8+.5*hash(px,py,4013),0);
    for(let j=0;j<3;j++){const a=hash(px,py,4020+j)*6.28,r=2.1+1.6*hash(px,py,4030+j),sx=x+n[0]*Math.sign(Math.cos(a)||1)*r+d[0]*Math.sin(a)*1.4,sy=y+n[1]*Math.sign(Math.cos(a)||1)*r+d[1]*Math.sin(a)*1.4;if(open(sx,sy))rock(sx,sy,.28+.28*hash(px,py,4040+j),j+1);}
    if(k%4===1){const cx=px+n[0]*3.4-d[0]*4,cy=py+n[1]*3.4-d[1]*4;if(open(cx,cy))stones.push(...buildCairn(cx,cy,height));}
  }
  return {stones,logs};
}
