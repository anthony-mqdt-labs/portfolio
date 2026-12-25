/** The festival's hand-made things. The human, 2026-12-06: "make the area beautiful"; 2026-12-07: "Go bigger as it's an
 * anticipated attraction from other villages". So: a great gate under a star with two snow cats on guard, a street of stalls
 * with lights strung across it, a tall Christmas pyramid past the fire, a bandstand, a gate and lantern path down to a big lit rink with ice cats round a star mast in its middle,
 * and the guests' side of it: their villages' banners along the way in, their sleds, their lit tents.
 *
 * festival.json `decor` owns where they stand. `planProps` is pure (tests, collision); `buildProps` draws it all as a few
 * merged meshes (festival-pen.js), garland (festival-garland.js) and the pyramid (festival-pyramid.js).
 * Scene coordinates: x east, y up, z = -map y. A prop's local +z is its front.
 */
import * as T from '../vendor/three.module.min.js';
import {createPens,joinSet,lampMaterial,hash,box,tube,ball,cone,pole,stripes,star,barnStar,facets,bow,cat,fish,SNOW,WOOD,DARK,RED,GREEN,BLUE,GOLD,CREAM,AMBER} from './festival-pen.js';
import {buildGarland} from './festival-garland.js';
import {buildGround} from './festival-ground.js';
import {buildPyramid,pyramidLamps} from './festival-pyramid.js';

const GATE={width:6.4,depth:1.1,spring:3.5,wing:2.3};  // legs' gap and depth, where the arch springs, a side rail's bay
const STALL={width:3.2,depth:2,eave:2.35,rise:1.25,front:1.35};  // front: how far out the gable and awning reach
export const VILLAGES=[[RED,CREAM,'fish'],[BLUE,CREAM,'moon'],[GREEN,GOLD,'leaf'],['#6b3f7d',CREAM,'peak'],[GOLD,RED,'sun']];  // cloth, emblem colour, emblem

/** Points every `step` metres along a polyline, with its direction there. */
function along(line,step){
  const out=[];let left=0;
  for(let i=1;i<line.length;i++){const [ax,ay]=line[i-1],[bx,by]=line[i],L=Math.hypot(bx-ax,by-ay);
    for(;left<=L;left+=step)out.push({x:ax+(bx-ax)*left/L,y:ay+(by-ay)*left/L,dx:(bx-ax)/L,dy:(by-ay)/L});left-=L;}
  return out;
}
const arc=(n,f)=>Array.from({length:n+1},(_,i)=>f(i/n));

/** Where everything stands, as scene positions with a yaw, plus light strings to hang (spans), garland runs, bulbs, lamps and
 * solid boxes (map coordinates). */
export function planProps(config,height){
  const D=config.decor,[sx,sy]=config.spot_xy_m,solids=[];
  const at=([dx,dy])=>{const x=sx+dx,y=sy+dy;return [x,height(x,y),-y];};
  const facing=(p,[fx,fy]=[0,0])=>Math.atan2(sx+fx-p[0],-(sy+fy)-p[2]);  // yaw whose +z looks at a point given as an offset
  const solid=(id,p,hx,hy,top)=>solids.push({id:`festival:${id}`,kind:'structure',min:[p[0]-hx,-p[2]-hy,p[1]-1],max:[p[0]+hx,-p[2]+hy,p[1]+top]});
  const local=(prop,x,z,y=0)=>{const c=Math.cos(prop.yaw),s=Math.sin(prop.yaw),k=prop.scale??1;return [prop.at[0]+(x*c+z*s)*k,prop.at[1]+y*k,prop.at[2]+(-x*s+z*c)*k];};
  /** A turned box as a row of small upright ones: one big box would stop a walker well short of it. */
  const row=(id,prop,width,depth,top,n,z=0,x=0)=>{const c=Math.abs(Math.cos(prop.yaw)),s=Math.abs(Math.sin(prop.yaw)),k=prop.scale??1,w=width/n/2*k,d=depth/2*k;
    for(let i=0;i<n;i++)solid(`${id}:${i}`,local(prop,x+((i+.5)/n-.5)*width,z),w*c+d*s,w*s+d*c,top*k);};
  const runs=[],bulbs=[],spans=[],lamps=[],bows=[],pools=[];

  const gates=D.gates.map(({offset_m,look_m,scale},i)=>{
    const p={at:at(offset_m),scale};p.yaw=facing(p.at,look_m);
    for(const side of [-1,1]){row(`gate${i}${side}`,p,.36,GATE.depth+.3,GATE.spring,1,0,side*GATE.width/2);row(`gate${i}rail${side}`,p,2*GATE.wing,.2,1.5,8,0,side*(GATE.width/2+GATE.wing));}
    const R=GATE.width/2;
    for(const z of [-1,1]){
      const face=z*GATE.depth/2,arch=arc(60,f=>local(p,Math.cos(f*Math.PI)*R,face+z*.1,GATE.spring+Math.sin(f*Math.PI)*R));runs.push({points:arch,size:1.7*scale});
      bulbs.push(...arc(22,f=>local(p,Math.cos(f*Math.PI)*(R-.2),face+z*.24,GATE.spring+Math.sin(f*Math.PI)*(R-.2))));
      for(const side of [-1,1]){runs.push({points:arc(30,f=>{const a=f*Math.PI*6;return local(p,side*R+Math.cos(a)*.17,face+Math.sin(a)*.17,.15+f*(GATE.spring-.2));}),size:1.1*scale});
        bulbs.push(...arc(9,f=>{const a=f*Math.PI*6+1;return local(p,side*R+Math.cos(a)*.27,face+Math.sin(a)*.27,.4+f*(GATE.spring-.7));}));
        runs.push({points:arc(18,f=>{const a=f*Math.PI*2;return local(p,side*R+Math.cos(a)*.42,face+z*.3,2.35+Math.sin(a)*.42);}),size:1.1*scale});
        bows.push({at:local(p,side*R,face+z*.42,2.8),yaw:p.yaw+(z<0?Math.PI:0),size:2.1*scale});}
    }
    // Swags along the side rails.
    for(const side of [-1,1])for(const bay of [0,1]){const x=f=>side*(R+(bay+f)*GATE.wing),y=f=>1.42-Math.sin(f*Math.PI)*.4;runs.push({points:arc(12,f=>local(p,x(f),0,y(f))),size:1.1*scale});bulbs.push(...arc(5,f=>local(p,x(f*.9+.05),.15,y(f*.9+.05)-.06)));}
    lamps.push({at:local(p,0,0,3.2),power:5,reach:8},...[-1,1].flatMap(side=>[-1,1].map(z=>({at:local(p,side*(R-1),z*1.8,2.2),power:1.5,reach:5}))));pools.push([p.at,6*scale,.6]);
    return p;});

  // The street: stalls face each other across it, candy-cane poles between them carry the strings overhead.
  const M=D.market,[ax,ay]=M.from_m,[bx,by]=M.to_m,L=Math.hypot(bx-ax,by-ay),ux=(bx-ax)/L,uy=(by-ay)/L,side=(t,s)=>at([ax+ux*t-uy*s,ay+uy*t+ux*s]);
  const stalls=[],canes=[];
  for(let i=0;i<M.per_side;i++)for(const s of [-1,1]){const t=(i+.5)*L/M.per_side;stalls.push({at:side(t,s*M.set_back_m),look:[ax+ux*t,ay+uy*t]});}
  for(let i=0;i<=M.per_side;i++)for(const s of [-1,1]){const t=i*L/M.per_side,p={at:side(t,s*M.pole_back_m),height:M.pole_height_m};p.yaw=facing(p.at,[ax+ux*t,ay+uy*t]);canes.push(p);solid(`cane${i}${s}`,p.at,.13,.13,M.pole_height_m);lamps.push({at:local(p,0,.5,2.6),power:1,reach:5});}
  const tip=p=>local(p,0,.55,M.pole_height_m);
  for(let i=0;i<=M.per_side;i++){spans.push([tip(canes[2*i]),tip(canes[2*i+1])]);if(i<M.per_side)spans.push([tip(canes[2*i+1]),tip(canes[2*i+2])]);}
  stalls.push(...D.stalls.map(o=>({at:at(o),look:[0,0]})));
  stalls.push({at:at(D.skate_hut_m),look:[D.gates[1].offset_m[0],D.skate_hut_m[1]],kind:6});
  stalls.forEach((p,i)=>{p.kind??=(i*5+(i>>1))%6;p.yaw=facing(p.at,p.look);row(`stall${i}`,p,STALL.width,STALL.depth,2.4,3);
    const W=STALL.width/2+.3,edge=f=>{const x=(f*2-1)*W;return [x,STALL.eave+STALL.rise*(1-Math.abs(x)/W)];};
    runs.push({points:arc(16,f=>{const [x,y]=edge(f);return local(p,x,STALL.front+.06,y+.02);}),size:1});bulbs.push(...arc(12,f=>{const [x,y]=edge(f);return local(p,x,STALL.front+.16,y-.1);}));
    lamps.push({at:local(p,0,.1,2.15),power:2.6,reach:5},{at:local(p,0,2.5,2.1),power:1.7,reach:5});pools.push([local(p,0,2),4.2,.5]);});

  const pyramid={at:at(D.pyramid.offset_m),scale:D.pyramid.scale,yaw:0};
  for(const [hx,hy] of [[2.9,1.3],[2.2,2.2],[1.3,2.9]])solid(`pyramid${hx}`,pyramid.at,hx*pyramid.scale,hy*pyramid.scale,8*pyramid.scale);
  lamps.push(...pyramidLamps(pyramid,pyramid.scale));pools.push([pyramid.at,8.5,.7]);

  const B=D.bandstand,band={at:at(B.offset_m)};band.yaw=facing(band.at);
  for(const [hx,hy] of [[2.8,1.6],[1.6,2.8],[2.3,2.3]])solid(`bandstand${hx}`,band.at,hx,hy,4);
  runs.push({points:arc(36,f=>local(band,Math.sin(f*Math.PI*2)*2.95,Math.cos(f*Math.PI*2)*2.95,3.28)),size:1.2});bulbs.push(...arc(27,f=>local(band,Math.sin(f*Math.PI*2)*3.06,Math.cos(f*Math.PI*2)*3.06,3.08)));
  lamps.push({at:local(band,0,0,2.9),power:3.4,reach:6},{at:local(band,0,3.6,2),power:1.6,reach:6});pools.push([band.at,6.5,.6]);
  const benches=D.benches.map(([x,y,deg],i)=>{const p={at:at([x,y]),yaw:deg*Math.PI/180};p.at[1]=Math.max(p.at[1],D.rink.ice_z_m);row(`bench${i}`,p,1.9,.5,.5,3);return p;});

  const cats=D.snow_cats.map(([x,y,scale])=>({at:at([x,y]),scale,yaw:facing(at([x,y]))}));
  for(const s of [-1,1]){const g=gates[0],p={at:local(g,s*D.guards.side_m,-D.guards.out_m),scale:D.guards.scale,yaw:g.yaw+Math.PI-s*.35};p.at[1]=height(p.at[0],-p.at[2]);cats.push(p);lamps.push({at:local(p,0,1.6,.5),power:3,reach:6});pools.push([local(p,0,.8),4,.4]);}
  cats.forEach((p,i)=>solid(`snowcat${i}`,p.at,.45*p.scale,.45*p.scale,1.2*p.scale));

  const lanterns=D.lantern_paths.flatMap(line=>along(line,D.lantern_spacing_m).flatMap(p=>[-1,1].map(s=>at([p.x-p.dy*s*D.path_half_width_m,p.y+p.dx*s*D.path_half_width_m]))))
    .filter(p=>p[1]>D.lantern_min_z_m).map((p,i)=>({at:p,yaw:hash(i+5)*6.28}));
  lanterns.forEach((l,i)=>{solid(`lantern${i}`,l.at,.24,.24,.6);pools.push([l.at,1.9,.5]);});
  const banners=along(D.lantern_paths[0],D.banners.spacing_m).slice(1).flatMap((p,i)=>[-1,1].map(s=>{const b={at:at([p.x-p.dy*s*D.banners.half_width_m,p.y+p.dx*s*D.banners.half_width_m]),village:(i*2+(s>0))%VILLAGES.length};
    b.yaw=Math.atan2(p.dx,-p.dy);b.s=s;solid(`banner${i}${s}`,b.at,.08,.08,5);lamps.push({at:local(b,-s*1.2,.9,.5),power:1.3,reach:5},{at:local(b,-s*1.2,-.9,.5),power:1.3,reach:5});return b;}));

  const G=D.gifts,gifts=Array.from({length:G.count},(_,i)=>{const a=i/G.count*Math.PI*2,r=G.radius_m+hash(i+31)*1.3;return {at:at([G.around_m[0]+Math.cos(a)*r,G.around_m[1]+Math.sin(a)*r]),yaw:hash(i+90)*6.28,size:.3+hash(i+11)*.5};});
  const baubles=D.baubles.map(([x,y,r],i)=>{const p={at:at([x,y]),r,yaw:i*1.7};solid(`bauble${i}`,p.at,r*.75,r*.75,r*1.9);return p;});
  const tables=D.tables.map((o,i)=>{const p={at:at(o),yaw:i*1.3};solid(`table${i}`,p.at,.34,.34,1.05);return p;});
  const tents=D.tents.map((o,i)=>{const p={at:at(o),tint:i};p.yaw=facing(p.at);solid(`tent${i}`,p.at,1.6,1.6,2.4);lamps.push({at:local(p,0,2.7,.8),power:1.2,reach:4});pools.push([local(p,0,2.4),3.6,.5]);return p;});
  tents.slice(1).forEach((t,i)=>spans.push([tents[i],t].map(p=>[p.at[0],p.at[1]+3.2,p.at[2]])));
  const sleds=D.sleds.map(([x,y,deg])=>({at:at([x,y]),yaw:deg*Math.PI/180}));
  const woodpile={at:at(D.woodpile_m)};woodpile.yaw=facing(woodpile.at);solid('woodpile',woodpile.at,.75,.75,.9);

  // The rink: posts frozen into the ice, a string round them, swept snow between them but for a way in at each end.
  const R=D.rink,rink=Array.from({length:R.posts},(_,i)=>{const a=(i+.5)/R.posts*Math.PI*2-Math.PI/2,p=at([R.centre_m[0]+Math.cos(a)*R.radii_m[0],R.centre_m[1]+Math.sin(a)*R.radii_m[1]]);p[1]=R.ice_z_m;return {at:p,yaw:0,height:R.post_height_m};});
  rink.forEach((p,i)=>{solid(`rink${i}`,p.at,.1,.1,R.post_height_m);const q=rink[(i+1)%rink.length],top=o=>[o.at[0],o.at[1]+R.post_height_m,o.at[2]];spans.push([top(p),top(q)]);
    lamps.push({at:[p.at[0],p.at[1]+R.post_height_m+.3,p.at[2]],power:1.5,reach:4});pools.push([p.at,5,.45]);});
  const ice={at:at(R.centre_m),yaw:.4,radii:R.radii_m,gap:R.way_in_m,mast:R.mast_m};ice.at[1]=R.ice_z_m;solid('sculpture',ice.at,2.3,2.3,3);
  rink.forEach((p,i)=>{if(i%2)spans.push([[ice.at[0],ice.at[1]+R.mast_m-.3,ice.at[2]],[p.at[0],p.at[1]+R.post_height_m,p.at[2]]]);});  // a canopy of lights from the mast

  lamps.push(...[0,1,2,3,4].map(i=>({at:[ice.at[0]+Math.sin(i*1.257)*2.7,ice.at[1]+.5,ice.at[2]+Math.cos(i*1.257)*2.7],power:1.1,reach:5})));pools.push([ice.at,14,.4]);
    // Where feet go.
  const ways=[{line:[...[...D.lantern_paths[0]].reverse(),D.gates[0].offset_m,M.from_m,M.to_m,[7,-4.3]],half:2.6},{line:[[-1,10],D.gates[1].offset_m,...D.lantern_paths[1].slice(1)],half:1.7},
    {line:[[-9,3.5],[-14,5.8]],half:1.6},{line:[[3,-11],[4.4,-17]],half:1.4},{line:[[-2,-12],[-1.5,-24],[0,-33]],half:.9},{line:[[-9,-3],[-15.5,-4]],half:1.2},{line:[[-7,-10],[-10,-13.5]],half:1.2}];
  return {spot:config.spot_xy_m,ring:{inner:2.6,outer:config.lights.ring_radius_m},ways,band,benches,ice,gates,stalls,canes,pyramid,cats,lanterns,banners,gifts,baubles,tables,tents,sleds,woodpile,rink,runs,bulbs,spans,lamps,bows,pools,solids,local};
}

const EMBLEM={ // Signs over the stalls and on the banners, about a metre across, front and back alike.
  mug(put,c,p,s){put('clean',tube(.2,.17,.36,12),c,p,[0,0,0],[s,s,.35*s]);put('clean',new T.TorusGeometry(.12,.035,5,10,Math.PI),c,[p[0]+.19*s,p[1],p[2]],[0,0,-Math.PI/2],s);},
  sun(put,c,p,s){put('clean',star,c,p,[0,0,0],[s*.8,s*.8,s]);put('clean',star,c,p,[0,0,Math.PI/5],[s*.8,s*.8,s*.9]);},
  star(put,c,p,s){put('clean',star,c,p,[0,0,0],[s*.75,s*.75,s]);},
  fish(put,c,p,s){fish(put,c,[p[0]+.08*s,p[1],p[2]],s*1.45);},
  moon(put,c,p,s){const m=new T.Shape();m.absarc(0,0,.34,Math.PI*.3,Math.PI*1.7,false);m.absarc(.17,0,.277,Math.PI*1.54,Math.PI*.46,true);put('clean',new T.ExtrudeGeometry(m,{depth:.08,bevelEnabled:false}).translate(0,0,-.04),c,p,[0,0,0],s);},
  leaf(put,c,p,s){for(const k of [-1,0,1])put('clean',ball(.2,8),c,[p[0]+k*.13*s,p[1]+(k?-.02:.1)*s,p[2]],[0,0,-k*.8],[.42*s,s*1.2,.25*s]);},
  peak(put,c,p,s){for(const [x,h] of [[-.14,.5],[.16,.36]])put('clean',new T.CylinderGeometry(0,h*.62,h,4,1).rotateY(Math.PI/4),c,[p[0]+x*s,p[1]+(h/2-.25)*s,p[2]],[0,0,0],[s,s,.14*s]);},
  ball(put,c,p,s){put('clean',ball(.24,12),c,p,[0,0,0],[s,s,.4*s]);put('clean',box(.1,.1,.06),GOLD,[p[0],p[1]+.27*s,p[2]],[0,0,0],s);},
  cane(put,c,p,s){for(const k of [-1,1]){put('clean',ball(.15,12),k<0?RED:GREEN,[p[0]+k*.13*s,p[1]+.1*s,p[2]],[0,0,0],[s,s,.4*s]);put('clean',new T.TorusGeometry(.08,.025,5,14),CREAM,[p[0]+k*.13*s,p[1]+.1*s,p[2]+.04],[0,0,0],s);put('clean',box(.04,.34,.04),WOOD,[p[0]+k*.07*s,p[1]-.16*s,p[2]],[0,0,-k*.35],s);}},
  yarn(put,c,p,s){put('clean',ball(.24,10),c,p,[0,0,0],[s,s,.5*s]);for(const k of [-1,0,1])put('clean',new T.TorusGeometry(.235,.018,4,16),CREAM,p,[0,0,k*.5],[s*(1-Math.abs(k)*.3),s,.55*s]);},
};
EMBLEM.skate=(put,c,p,s)=>{put('clean',box(.16,.34,.06),c,[p[0]-.08*s,p[1]+.06*s,p[2]],[0,0,0],s);put('clean',box(.36,.14,.06),c,[p[0]+.02*s,p[1]-.06*s,p[2]],[0,0,0],s);put('clean',box(.46,.035,.06),DARK,[p[0]+.02*s,p[1]-.2*s,p[2]],[0,0,0],s);for(const k of [-.1,.12])put('clean',box(.03,.08,.05),DARK,[p[0]+k*s,p[1]-.15*s,p[2]],[0,0,0],s);};
const SELLS=['mug','star','ball','fish','cane','yarn','skate'],INK=[DARK,'#a8662f',RED,BLUE,RED,GREEN,BLUE];

/** Draw the plan. `garlands`: more runs to hang greenery on; `bows`: {at,yaw,size}; `seats`: plan seats; `lamps`: more lamps. */
export function buildProps(plan,{shine={value:1},garlands=[],bows=[],seats=[],seatLength=2,posts=[],postHeight=4,lamps=[],height,night}){
  const group=new T.Group();group.name='festival_props';
  const allLamps=[...plan.lamps,...lamps],pens=createPens(allLamps),{pen,sets}=pens;

  plan.gates.forEach(g=>{ // Two arches on four timbers, tied together, a star over them, rails out to the sides.
    const put=pen(g,g.scale),R=GATE.width/2;
    for(const s of [-1,1]){
      for(const z of [-1,1]){put('snowy',box(.24,GATE.spring,.24),WOOD,[s*R,GATE.spring/2,z*GATE.depth/2]);put('snowy',box(.42,.3,.42),DARK,[s*R,.15,z*GATE.depth/2]);}
      for(const y of [.95,1.7,GATE.spring-.05])put('snowy',box(.14,.14,GATE.depth),DARK,[s*R,y,0]);
      put('clean',box(.1,GATE.spring-1.1,.1),DARK,[s*R,1.9,0]);
      for(const bay of [1,2]){const x=s*(R+bay*GATE.wing);put('snowy',box(.16,1.5,.16),WOOD,[x,.75,0]);put('glow',box(.16,.22,.16),AMBER,[x,1.66,0]);put('snowy',cone(.2,.16,4),DARK,[x,1.85,0],[0,Math.PI/4,0]);}
      for(const y of [.45,.95])put('snowy',box(2*GATE.wing,.1,.08),WOOD,[s*(R+GATE.wing),y,0]);
    }
    for(const z of [-1,1])put('snowy',new T.TorusGeometry(R,.11,6,28,Math.PI),WOOD,[0,GATE.spring,z*GATE.depth/2]);
    for(let i=1;i<12;i++){const a=i/12*Math.PI;put('snowy',box(.1,.1,GATE.depth),DARK,[Math.cos(a)*R,GATE.spring+Math.sin(a)*R,0],[0,0,a]);}
    put('snowy',box(.14,.9,.14),DARK,[0,GATE.spring+R+.4,0]);put('glow',barnStar,facets('#ffb54a','#ff8420'),[0,GATE.spring+R+1.5,0],[0,0,0],2.4);
    for(const s of [-1,1]){const a=Math.PI/2-s*.36,x=Math.cos(a)*R,y=GATE.spring+Math.sin(a)*R;put('glow',barnStar,facets('#ffb54a','#ff8420'),[x,y+.65,0],[0,0,-s*.2],1.1);}
    // Hung under the crown: a paw sign and big baubles at different drops.
    const y=GATE.spring+R-1.25;put('clean',tube(.015,.015,1,4),DARK,[0,y+.8,0]);put('snowy',tube(.62,.62,.1,20),WOOD,[0,y,0],[Math.PI/2,0,0]);put('clean',new T.TorusGeometry(.62,.06,6,24),GOLD,[0,y,0]);
    for(const z of [-1,1]){put('glow',ball(.2,10),AMBER,[0,y-.14,z*.06],[0,0,0],[1.15,.9,.2]);for(const [x,h] of [[-.3,.1],[-.11,.26],[.11,.26],[.3,.1]])put('glow',ball(.09,8),AMBER,[x,y+h,z*.06],[0,0,0],[.9,1.15,.3]);}
    [[-2.1,.9,RED],[-1.3,.75,GOLD],[1.3,.75,GREEN],[2.1,.9,BLUE]].forEach(([x,drop,tint],i)=>{const top=GATE.spring+Math.sqrt(R*R-x*x);put('clean',tube(.012,.012,drop,4),DARK,[x,top-drop/2,0]);put('clean',ball(.24,14),tint,[x,top-drop-.22,0],[0,i,0],1,.12);put('clean',tube(.06,.06,.1,8),GOLD,[x,top-drop+.02,0]);});
  });

  for(const p of plan.canes){ // Candy canes as tall as a lamp post, their hooks over the street.
    const put=pen(p),h=p.height,r=.28;
    put('clean',pole(.11,h-r),stripes(RED,CREAM,h-r,.11),[0,(h-r)/2,0]);for(let i=0;i<9;i++){const a=(i+.5)/9*Math.PI;put('clean',tube(.11,.11,.115),i%3===1?RED:CREAM,[0,h-r+Math.sin(a)*r,r-Math.cos(a)*r],[-(a-Math.PI),0,0]);}
    put('snowy',cone(.42,.3,9),SNOW,[0,.1,0]);bow(put,0,1.9,.14,1.7,GREEN);
  }

  for(const l of plan.lanterns){ // Snow lanterns: packed snow with a candle in the middle.
    const put=pen(l);put('snowy',tube(.22,.29,.22),SNOW,[0,.1,0],[0,0,0],1,.12);put('glow',tube(.13,.13,.2),AMBER,[0,.31,0]);
    for(let i=0;i<4;i++){const a=i*Math.PI/2+.4;put('snowy',box(.07,.22,.07),SNOW,[Math.cos(a)*.17,.31,Math.sin(a)*.17],[0,0,0],1,.3);}
    put('snowy',cone(.33,.2),SNOW,[0,.51,0],[0,0,0],1,.12);put('snowy',ball(.06,6),SNOW,[0,.63,0]);
  }

  plan.stalls.forEach((s,n)=>{ // Painted chalets: a gable to the street, a deep lit counter.
    const put=pen(s),{width:W,depth:Z,eave:E,rise,front:F}=STALL,tint=[RED,GREEN,BLUE][n%3],wall=['#8a5c38','#7c6146','#94653a'][n%3],h=i=>hash(i+s.kind*13+n*7);
    for(let i=0;i<10;i++){const x=(i-4.5)*W/10,shade=new T.Color(wall).multiplyScalar(.86+h(i)*.26);
      put('clean',box(W/10-.012,.92,.06),i%5===2||i%5===3?tint:shade,[x,.46,Z/2-.05]);put('clean',box(W/10-.012,E,.06),shade,[x,E/2,-Z/2]);}
    put('clean',box(W,E,.03),DARK,[0,E/2,-Z/2]);put('clean',box(W,.92,.03),DARK,[0,.46,Z/2-.05]);for(const x of [-1,1])put('clean',box(.03,E*.98,Z*.58),DARK,[x*W/2,E/2,-Z*.2]);  // backing, so no light shows between boards
    for(const x of [-1,1]){for(let i=0;i<5;i++)put('clean',box(.06,E,Z/5-.012),new T.Color(wall).multiplyScalar(.84+h(i+20)*.26),[x*W/2,E/2,(i-2)*Z/5],[0,0,0],[1,i>2?.4:1,1]);
      for(const z of [-1,1])put('clean',box(.13,E,.13),DARK,[x*W/2,E/2,z*Z/2]);}
    put('snowy',box(W+.24,.07,.6),DARK,[0,.95,Z/2-.12]);
    // Roof: two slopes, ridge towards the street, with a fat roll of snow.
    const half=W/2+.35,slope=Math.atan2(rise,W/2+.3),len=half/Math.cos(slope),mid=(F-Z/2-.25)/2,deep=F+Z/2+.25;
    for(const x of [-1,1]){put('snowy',box(len,.07,deep),DARK,[x*half/2,E+rise/2+.02,mid],[0,0,-x*slope]);put('snowy',box(len-.04,.2,deep-.1),SNOW,[x*half/2,E+rise/2+.17,mid],[0,0,-x*slope]);put('snowy',tube(.1,.1,deep-.1,6),SNOW,[x*(half-.02),E-.02,mid],[Math.PI/2,0,0]);
      put('clean',box(.1,.1,F-Z/2+.1),DARK,[x*(W/2),E-.06,(F+Z/2)/2]);}
    put('snowy',tube(.15,.15,deep-.1,7),SNOW,[0,E+rise+.16,mid],[Math.PI/2,0,0]);
    const gable=new T.Shape();gable.moveTo(-W/2-.2,0);gable.lineTo(W/2+.2,0);gable.lineTo(0,rise*.92);gable.closePath();const board=new T.ExtrudeGeometry(gable,{depth:.06,bevelEnabled:false});
    for(const z of [F-.08,-Z/2])put('clean',board,tint,[0,E,z]);
    put('clean',tube(.36,.36,.06,18),CREAM,[0,E+.46,F+.02],[Math.PI/2,0,0],1,.1);EMBLEM[SELLS[s.kind]](put,INK[s.kind],[0,E+.46,F+.08],.85);
    for(let i=0;i<11;i++){const x=(i-5)*(W+.36)/11;put('clean',box((W+.36)/11,.03,.42),i%2?CREAM:tint,[x,E-.12,F+.1],[.75,0,0]);put('clean',tube((W+.36)/22,(W+.36)/22,.03,8),i%2?CREAM:tint,[x,E-.27,F+.26],[Math.PI/2+.1,0,0]);}
    // Snow drifted against the walls, and stock waiting beside them.
    for(const x of [-1,1])put('snowy',ball(1,8),SNOW,[x*(W/2+.1),-.04,-.1],[0,0,0],[.34,.3,Z*.56]);put('snowy',ball(1,8),SNOW,[0,-.04,-Z/2-.1],[0,0,0],[W*.56,.34,.36]);
    { const x=(n%2?1:-1)*(W/2+.48);put('snowy',box(.5,.42,.5),WOOD,[x,.21,.35],[0,h(70)*.5,0]);put('snowy',box(.4,.34,.4),'#94653a',[x+.04,.59,.33],[0,h(71),0]);
      if(n%3)for(let k=0;k<5;k++)put('clean',ball(.08,7),[RED,GOLD,GREEN][(n+k)%3],[x+Math.sin(k*1.4)*.1,.8+(k===4)*.08,.33+Math.cos(k*1.4)*.1]);
      put('clean',tube(.22,.2,.6,10),WOOD,[-x,.3,.2]);put('clean',tube(.225,.225,.05,10),DARK,[-x,.45,.2]);put('snowy',tube(.2,.2,.05,10),CREAM,[-x,.6,.2]);}
    // Inside: two lamps, shelves of stock.
    for(const x of [-1,1]){put('clean',tube(.012,.012,.3,4),DARK,[x*.8,E-.15,.25]);put('glow',ball(.13,10),AMBER,[x*.8,E-.38,.25]);put('clean',cone(.2,.14,10),DARK,[x*.8,E-.24,.25]);}
    for(const y of [1.2,1.62,2.04]){put('clean',box(W-.3,.05,.28),DARK,[0,y,-Z/2+.2]);
      for(let i=0;i<12;i++){const x=(i-5.5)*.235,k=(i*3+Math.round(y*7))%5,c=[RED,CREAM,GREEN,GOLD,BLUE][k],q=.8+h(i+y*9)*.35;
        if(s.kind===5)put('clean',ball(.095,8),c,[x,y+.11,-Z/2+.2],[0,0,0],q);else if(s.kind===2)put('clean',ball(.085,8),c,[x,y+.11,-Z/2+.2],[0,0,0],q,.1);
        else if(k%2)put('clean',tube(.075,.065,.2,8),c,[x,y+.12,-Z/2+.2],[0,0,0],q);else put('clean',box(.15,.2,.14),c,[x,y+.12,-Z/2+.2],[0,0,0],q);}}
    // On the counter and hung over it.
    const C=.99,front=Z/2-.12;
    for(let i=0;i<9;i++){const x=(i-4)*.32,j=h(i+40);
      if(s.kind===0){put('clean',tube(.07,.058,.15,10),[RED,CREAM,GREEN][i%3],[x,C+.07,front+j*.16]);put('clean',tube(.055,.055,.02,8),'#4a2a18',[x,C+.145,front+j*.16]);put('clean',ball(.035,6),CREAM,[x,C+.16,front+j*.16]);}
      else if(s.kind===1){put('clean',star,'#b06a30',[x,C+.15,front+.02],[-.3,j-.5,0],[.4,.4,.45]);put('clean',tube(.11,.13,.05,10),CREAM,[x,C+.02,front]);}
      else if(s.kind===2){put('clean',ball(.11,12),[RED,GOLD,BLUE,GREEN][i%4],[x,E-.62-j*.22,front+.14],[0,0,0],1,.12);put('clean',tube(.006,.006,.5,3),CREAM,[x,E-.28-j*.1,front+.14]);put('clean',box(.2,.12,.2),CREAM,[x,C+.05,front]);}
      else if(s.kind===3){if(i%2)fish(put,['#7c93a6','#c98a5a'][i>>1&1],[x,E-.6,front+.12],1.15,[0,0,Math.PI/2]);put('clean',tube(.13,.1,.08,10),'#c98f4e',[x,C+.04,front]);put('clean',ball(.11,8),'#dca763',[x,C+.07,front],[0,0,0],[1,.45,1]);}
      else if(s.kind===4){put('clean',tube(.1,.1,.2,10),['#c4dfe6',CREAM][i%2],[x,C+.1,front]);for(let k=0;k<3;k++)put('clean',tube(.016,.016,.24,5),k%2?CREAM:RED,[x+(k-1)*.04,C+.3,front],[0,0,(k-1)*.18]);put('clean',ball(.07,8),[RED,GREEN,GOLD][i%3],[x+.12,C+.36,front-.1],[0,0,0],[1,1,.4]);put('clean',tube(.008,.008,.34,4),CREAM,[x+.12,C+.18,front-.1]);}
      else if(s.kind===6){const c=[RED,CREAM,BLUE,GREEN][i%4];for(const k of [-1,1]){put('clean',box(.07,.17,.09),c,[x+k*.055,C+.15,front-.03]);put('clean',box(.07,.07,.2),c,[x+k*.055,C+.1,front+.03]);put('clean',box(.015,.05,.25),'#c9d6df',[x+k*.055,C+.035,front+.03]);}}
      else{if(i%2===0){const c=[RED,GREEN,BLUE,GOLD,'#6b3f7d'][i>>1];for(let k=0;k<6;k++)put('clean',box(.17,.13,.03),k%2?CREAM:c,[x,E-.38-k*.13,front+.16]);}else put('clean',ball(.12,9),[RED,BLUE,GOLD,GREEN][i>>1],[x,C+.11,front]);}}
    if(s.kind===0)for(const x of [-1,1]){put('clean',ball(.24,12),'#a8683a',[x*.95,C+.2,.4],[0,0,0],[1,.9,1]);put('clean',tube(.05,.13,.14),'#a8683a',[x*.95,C+.46,.4]);}
  });

  for(const c of plan.cats)cat(pen(c,c.scale),'snowy',SNOW,[RED,GREEN,BLUE][Math.round(c.scale*10)%3]);

  for(const b of plan.banners){ // The guests' villages: a long cloth on a bent-top pole, its sign on both sides.
    const hold=pen({...b,hang:4.95}),put=(set,...rest)=>hold(set==='clean'?'cloth':set,...rest),[cloth,ink,sign]=VILLAGES[b.village],x=-b.s*.62;
    put('snowy',tube(.045,.06,5.2,7),DARK,[0,2.6,0]);put('snowy',tube(.03,.03,1.3,5),DARK,[x,5.02,0],[0,0,Math.PI/2]);hold('clean',ball(.1,8),GOLD,[0,5.25,0]);
    const g=new T.PlaneGeometry(1.1,3.5,2,14),P=g.attributes.position;for(let i=0;i<P.count;i++)P.setZ(i,Math.sin((1.75-P.getY(i))*1.9+b.village)*.09*(1.75-P.getY(i))/2);g.computeVertexNormals();
    put('clean',g,cloth,[x,3.22,0],[0,0,0],1,.08);for(const y of [4.75,1.75])put('clean',box(1.1,.12,.05),ink,[x,y,y<2?.06:0],[0,0,0],1,.08);
    EMBLEM[sign](put,ink,[x,3.9,.02],1.25);
    for(let k=0;k<5;k++)put('clean',cone(.09,.3,4),ink,[x+(k-2)*.22,1.42,.03],[Math.PI,0,0],[1,1,.3]);
    put('snowy',cone(.4,.26,8),SNOW,[0,.08,0]);
  }

  for(const t of plan.tents){ // The guests' tents, lit from inside.
    const put=pen(t),cloth=['#e8d6b0','#d9b98c','#e3c9a8','#dfc7b8'][t.tint%4],trim=[RED,BLUE,GREEN,'#6b3f7d'][t.tint%4];
    put('clean',new T.CylinderGeometry(1.75,1.95,.9,12,3,true),cloth,[0,.45,0],[0,0,0],1,.5);put('snowy',new T.ConeGeometry(1.95,1.9,12,5,true),cloth,[0,1.85,0],[0,0,0],1,.24);
    for(let i=0;i<12;i++){const a=(i+.5)/12*Math.PI*2;put('clean',cone(.24,.32,3),i%2?trim:CREAM,[Math.sin(a)*1.92,.8,Math.cos(a)*1.92],[Math.PI,a,0],[1,1,.25],.25);}
    put('clean',tube(.04,.04,.6,5),DARK,[0,2.95,0]);put('clean',cone(.14,.5,3),trim,[.24,3.1,0],[0,0,-Math.PI/2],[1,1,.2]);
    put('glow',new T.CylinderGeometry(.52,.52,.02,3).scale(.72,1,1.25),'#b8622a',[0,.62,1.9],[Math.PI/2-.12,0,Math.PI]);
    for(const x of [-1,1])put('clean',box(.5,1.25,.05),trim,[x*.52,.62,1.86],[-.12,x*.5,x*.2],1,.3);
  }

  plan.gifts.forEach((g,i)=>{const put=pen(g),a=g.size,h=a*(.7+hash(i+60)*.5),wrap=[RED,GREEN,BLUE,GOLD,CREAM][i%5],ribbon=i%5>2?RED:CREAM;
    put('snowy',box(a,h,a),wrap,[0,h/2,0]);put('clean',box(a*1.02,h*1.02,a*.16),ribbon,[0,h/2,0]);put('clean',box(a*.16,h*1.02,a*1.02),ribbon,[0,h/2,0]);bow(put,0,h+a*.14,0,a*1.5,ribbon);});
  plan.baubles.forEach((b,i)=>{const put=pen(b),r=b.r,tint=[RED,GOLD,BLUE,GREEN][i%4];put('snowy',ball(r,22),tint,[0,r*.9,0],[.18,0,.12],1,.1);
    for(const k of [-1,0,1])put('clean',new T.TorusGeometry(r*Math.cos(k*.42)*1.005,r*.035,5,32),k?CREAM:GOLD,[0,r*.9+Math.sin(k*.42)*r,0],[Math.PI/2,0,0],1,.1);
    put('clean',tube(r*.18,r*.2,r*.2,10),GOLD,[0,r*1.95,0]);put('clean',new T.TorusGeometry(r*.12,r*.03,5,12),GOLD,[0,r*2.14,0]);put('snowy',cone(r*1.15,r*.3,14),SNOW,[0,r*.08,0]);});
  plan.tables.forEach((t,i)=>{const put=pen(t);put('clean',tube(.3,.26,.9,12),WOOD,[0,.45,0]);put('clean',tube(.31,.31,.05,12),DARK,[0,.25,0]);put('clean',tube(.315,.315,.05,12),DARK,[0,.68,0]);put('snowy',tube(.46,.46,.06,14),WOOD,[0,.94,0]);
    put('glow',tube(.05,.05,.14,7),AMBER,[0,1.06,0]);for(let k=0;k<3;k++){const a=k*2.1+i;put('clean',tube(.06,.05,.13,9),[RED,CREAM,GREEN][k],[Math.sin(a)*.28,1.04,Math.cos(a)*.28]);}});
  { const put=pen(plan.woodpile);for(let row=0,k=0;row<4;row++)for(let i=0;i<6-row;i++,k++){const r=.1+hash(k+7)*.02,x=(i-(5-row)/2)*.215,y=.1+row*.18;
      put('snowy',tube(r,r,1.2,7),DARK,[x,y,0],[Math.PI/2,0,0]);put('clean',tube(r*.86,r*.86,1.22,7),'#b98a58',[x,y,0],[Math.PI/2,0,0]);} }
  plan.sleds.forEach((s,i)=>{const put=pen(s,1.25),tint=VILLAGES[i%VILLAGES.length][0];for(const x of [-1,1]){put('snowy',box(.04,.04,1.1),tint,[x*.22,.06,0]);put('clean',new T.TorusGeometry(.13,.02,5,8,Math.PI/2),tint,[x*.22,.19,.55],[0,-Math.PI/2,-Math.PI/2]);for(const z of [-.35,.3])put('clean',box(.03,.16,.03),tint,[x*.22,.14,z]);}
    for(let k=-1;k<=1;k++)put('snowy',box(.15,.03,1.05),'#a8713f',[k*.17,.24,0]);
    if(i%2){put('clean',ball(.24,8),'#9a7b52',[0,.42,-.2],[0,0,0],[1,.9,1.1]);put('clean',box(.4,.1,.3),tint,[0,.3,.22]);}});
  { // The bandstand: six posts and a snowy roof over a drum, a fiddle and stools, waiting for players.
    const put=pen(plan.band),n=6;put('clean',tube(2.75,2.85,.5,6),RED,[0,.25,0]);put('snowy',tube(2.9,2.9,.08,6),WOOD,[0,.53,0]);
    for(let i=0;i<n;i++){const a=i/n*Math.PI*2,x=Math.sin(a)*2.6,z=Math.cos(a)*2.6,b=a+Math.PI/n;put('clean',tube(.09,.09,2.8,8),CREAM,[x,1.95,z]);put('clean',ball(.13,8),GOLD,[x,3.25,z]);put('clean',star,GOLD,[Math.sin(b)*2.46,.25,Math.cos(b)*2.46],[0,b,0],[.4,.4,.5]);
      if(i!==0&&i!==n-1){const r=2.6*Math.cos(Math.PI/n);for(const y of [.95,1.35])put('clean',box(2.5,.07,.07),CREAM,[Math.sin(b)*r,y,Math.cos(b)*r],[0,b,0]);}}
    put('snowy',cone(3.35,1.5,6),GREEN,[0,4.1,0]);put('clean',tube(3.3,3.3,.12,6),RED,[0,3.34,0]);put('glow',barnStar,facets('#ffb54a','#ff8420'),[0,5.35,0],[0,0,0],1.3);
    put('clean',tube(.015,.015,.5,4),DARK,[0,3.1,0]);put('glow',ball(.17,10),AMBER,[0,2.8,0]);
    put('clean',tube(.48,.48,.6,16),RED,[-1.05,1.05,-.4]);for(const y of [.77,1.33])put('clean',tube(.5,.5,.06,16),GOLD,[-1.05,y,-.4]);put('clean',tube(.46,.46,.02,16),CREAM,[-1.05,1.37,-.4]);
    put('clean',ball(.3,12),'#9a5526',[1.05,1,-.5],[-.15,0,0],[1,1,.4]);put('clean',ball(.22,12),'#9a5526',[1.05,1.4,-.57],[-.15,0,0],[1,1,.45]);put('clean',box(.07,.8,.05),DARK,[1.05,1.9,-.64],[-.15,0,0]);
    for(const x of [-1.05,0,1.05]){put('clean',tube(.22,.2,.06,10),WOOD,[x,1.02,.75-Math.abs(x)*.3]);for(let k=0;k<3;k++)put('clean',tube(.02,.02,.46,4),DARK,[x+Math.sin(k*2.1)*.15,.8,.75-Math.abs(x)*.3+Math.cos(k*2.1)*.15]);}
  }
  plan.benches.forEach((b,i)=>{const put=pen(b);for(const z of [-.12,.12])put('snowy',box(1.9,.07,.2),WOOD,[0,.46,z]);for(const x of [-.75,.75])put('snowy',box(.12,.44,.4),DARK,[x,.22,0]);put('clean',box(.6,.03,.46),[RED,BLUE,GREEN][i%3],[(i%2-.5)*.8,.51,0]);});
  { // The rink's middle: ice cats round a star mast. Its edge: swept snow, with a way in at each end.
    const p=plan.ice,put=pen(p),[rx,ry]=p.radii,H=p.mast,ICE='#86bcd8';put('ice',tube(2.5,2.7,.4,12),ICE,[0,.2,0]);put('ice',tube(1.1,1.3,.5,10),'#a6d4e8',[0,.6,0]);
    for(let i=0;i<12;i++){const a=(i+.5)/12*Math.PI*2,h=1.3+hash(i+31)*1.3;put('ice',cone(.17,h,5),i%2?ICE:'#b9def0',[Math.sin(a)*.85,.6+h*.45,Math.cos(a)*.85],[.2,a,0]);}
    for(let i=0;i<4;i++){const a=i*Math.PI/2;cat(put,'ice','#b4dcee',[RED,GREEN,BLUE,GOLD][i],[Math.sin(a)*1.75,.4,Math.cos(a)*1.75],1.35,a);}
    put('clean',pole(.2,H),stripes(RED,CREAM,H,.2),[0,H/2,0],[0,0,0],1,.15);put('clean',ball(.32,10),GOLD,[0,H,0]);for(const turn of [0,Math.PI/2])put('glow',barnStar,facets('#ffb54a','#ff8420'),[0,H+1.35,0],[0,turn,0],2.6);
    const edge=pen({at:p.at}),L=Math.round(Math.PI*(rx+ry)/1.9);for(let i=0;i<L;i++){const a=i/L*Math.PI*2,x=Math.cos(a)*(rx+1.2),y=Math.sin(a)*(ry+1.2);if(Math.abs(x)<p.gap)continue;const t=Math.atan2(Math.cos(a)*ry,-Math.sin(a)*rx);edge('snowy',ball(1,7),SNOW,[x,.0,-y],[0,t,0],[1.5+hash(i)*.4,.26+hash(i+9)*.2,.5+hash(i+4)*.25]);}
  }
  for(const p of plan.rink){const put=pen(p),h=p.height;put('clean',pole(.08,h),stripes(BLUE,CREAM,h,.08),[0,h/2,0],[0,0,0],1,.2);put('glow',tube(.12,.1,.26,6),AMBER,[0,h+.15,0]);put('snowy',cone(.2,.18,6),DARK,[0,h+.36,0]);put('snowy',cone(.34,.24,8),SNOW,[0,.08,0]);}

  seats.forEach((s,i)=>{const put=pen(s),tint=['#8e2229','#2c5f43','#2b4f7d'][i%3],x=(hash(i+3)-.5)*.5,over=(w,r)=>new T.CylinderGeometry(r,r,w,10,1,true,-.15,Math.PI+.3);  // a blanket over each log
    put('clean',tube(.22,.24,seatLength),'#6a4c34',[0,.2,0],[0,0,Math.PI/2]);for(const k of [-1,1])put('clean',tube(.19,.19,.02),'#b98a58',[k*seatLength/2,.2,0],[0,0,Math.PI/2]);
    put('clean',over(seatLength*.34,.262),tint,[x,.2,0],[0,0,Math.PI/2]);for(const k of [-1,1])put('clean',over(.05,.268),CREAM,[x+k*seatLength*.13,.2,0],[0,0,Math.PI/2]);});
  for(const p of posts){const put=pen({at:p.foot});put('snowy',tube(.08,.1,postHeight,7),WOOD,[0,postHeight/2,0]);put('snowy',cone(.36,.24,8),SNOW,[0,.08,0]);}
  for(const b of [...plan.bows,...bows])bow(pen(b),0,0,0,b.size??1);

  const still=pen({at:[0,0,0]}),greens=buildGarland([...plan.runs,...garlands],{lamps:allLamps,night,put:(set,g,tint,p,r,size,self)=>still(set,g,tint,p,r,size,(self??0)+.3)});
  const clean=lampMaterial({vertexColors:true,side:T.DoubleSide},night),pyramid=buildPyramid(plan.pyramid,plan.pyramid.scale,pens,clean);group.add(...greens.meshes,pyramid.group);
  const floor=(x,y)=>Math.max(height(x,y),plan.ice.at[1]),D=plan.spot;group.add(buildGround({spot:D,ways:plan.ways,ring:plan.ring,rink:{centre:[plan.ice.at[0]-D[0],-plan.ice.at[2]-D[1]],radii:plan.ice.radii},floor}));
  const mesh=(name,list,material)=>{const o=new T.Mesh(joinSet(list),material);o.name=name;group.add(o);return o;};
  const snowyMesh=mesh('festival_props_snowy',sets.snowy,lampMaterial({vertexColors:true},night)),cleanMesh=mesh('festival_props_clean',sets.clean,clean);
  const cloth=mesh('festival_props_cloth',sets.cloth,lampMaterial({vertexColors:true,side:T.DoubleSide},night,true)),ice=mesh('festival_props_ice',sets.ice,lampMaterial({vertexColors:true,transparent:true,opacity:.84},night));
  for(const o of [snowyMesh,cleanMesh,cloth,ice])o.castShadow=o.receiveShadow=true;
  const glowMaterial=new T.MeshBasicMaterial({vertexColors:true});mesh('festival_props_glow',sets.glow,glowMaterial);

  // Warm light on the snow round every candle, stall and gate: small draped patches in one mesh, brighter as night falls.
  const pos=[],lit=[];for(const [c,r,gain] of plan.pools){const n=Math.max(8,Math.ceil(r*2.2)),P=(i,j)=>{const x=c[0]+(i/n*2-1)*r,z=c[2]+(j/n*2-1)*r,d=Math.hypot(x-c[0],z-c[2])/r;return [[x,Math.max(height(x,-z),plan.rink[0].at[1])+.05,z],gain*Math.max(0,1-d)**2];};
    for(let i=0;i<n;i++)for(let j=0;j<n;j++)for(const [a,b] of [[0,0],[0,1],[1,0],[1,0],[0,1],[1,1]]){const [p,l]=P(i+a,j+b);pos.push(...p);lit.push(l);}}
  const poolGeometry=new T.BufferGeometry();poolGeometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));poolGeometry.setAttribute('aLit',new T.Float32BufferAttribute(lit,1));
  const pool=new T.Mesh(poolGeometry,new T.ShaderMaterial({name:'festival_pools',uniforms:{uNight:night},transparent:true,depthWrite:false,blending:T.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
    vertexShader:'attribute float aLit;varying float vLit;void main(){vLit=aLit;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'uniform float uNight;varying float vLit;void main(){gl_FragColor=vec4(vec3(1.,.5,.18)*vLit*uNight,1.);}'}));
  pool.name='festival_pools';pool.renderOrder=2;group.add(pool);
  return {group,snowy:[snowyMesh],update(time,distance){greens.thin(distance);glowMaterial.color.setScalar((1+night.value*.9)*(.06+.94*shine.value));pyramid.update(time);}};
}
