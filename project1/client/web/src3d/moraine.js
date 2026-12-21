/** Focused stone sites on the valley floor, as client presentation. The meadow stays the meadow;
 * stones gather only where geology would put them: rockfall at the toe of a slope that rises
 * steeply above, and erratics perched on knolls. A few dozen sites, each a boulder or three with
 * smaller stones bedded round them, sedge in the shelter of their bases and a pebble apron on
 * the downhill side. Grass steps aside exactly where a stone lies (stoneClearing), never on the
 * cover grid, so the sward elsewhere is untouched. Deterministic: two loads agree.
 * Boulders reuse the river rock (about 1.9 m across at scale 1) through rock-lod.js, and are solid
 * and walkable (collision.js), so they can be stood on, run up and mantled.
 */
const ROCK='waterside/river_rock.glb',SPLIT='waterside/split_rock.glb',SEDGE='waterside/sedge.glb',GRAVEL='waterside/gravel.glb';
export const hash=(x,y,k)=>{let h=Math.imul((Math.round(x*8)|0)^0x9e3779b9,0x85ebca6b)^Math.imul((Math.round(y*8)|0)+k*0x632be5ab,0xc2b2ae35);
  h^=h>>>15;h=Math.imul(h,0x2c1b3c6d);h^=h>>>12;h=Math.imul(h,0x297a2d39);h^=h>>>15;return (h>>>0)/4294967296;};
const smooth=(a,b,v)=>{const t=Math.min(1,Math.max(0,(v-a)/(b-a)));return t*t*(3-2*t);};

/** How strongly geology puts stone at (x, y), 0..1: the toe of ground that rises steeply above
 * (rockfall), or a knoll's crown (a perched erratic). `soil(x, y)` is the drawn ground height. */
export function stoneSiteScore(x,y,soil){
  const h=soil(x,y);let ring=0,above=0;
  for(let k=0;k<8;k++){const a=k*Math.PI/4,c=Math.cos(a),s=Math.sin(a);ring+=soil(x+c*24,y+s*24)/8;above=Math.max(above,(soil(x+c*40,y+s*40)-h)/40);}
  return Math.max(smooth(1,3.5,h-ring),smooth(.3,.65,above));
}

/** Choose sites: `candidates` are [x, y] points already known to be open meadow, clear of water,
 * trails and anything placed. Highest score first, at least `spacing` m apart, at most `max`. */
export function chooseStoneSites(candidates,soil,{spacing=160,max=45,threshold=.45,score:rate=stoneSiteScore,avoid=[]}={}){
  const scored=candidates.map(([x,y])=>({x,y,score:rate(x,y,soil)*(.75+.25*hash(x,y,90))})).filter(s=>s.score>threshold).sort((a,b)=>b.score-a.score);
  const sites=[];
  for(const s of scored){if(sites.length>=max)break;if(sites.every(t=>Math.hypot(t.x-s.x,t.y-s.y)>=spacing)&&avoid.every(t=>Math.hypot(t.x-s.x,t.y-s.y)>=60))sites.push(s);}
  return sites;
}

const stoneRecord=(x,y,px,py,s,k,height)=>{
  const h=height(px,py);if(h==null)return null;
  // Uniform, so collision keeps the true mesh (collision.js boxes a stretched instance); yaw and size vary them.
  const weather=hash(x,y,10+k),tint=[.72+.18*weather,.74+.17*weather,.68+.15*weather];  // lichen-pale to fresh grey
  // Small stones sit deeper: half buried, they read as bedded in the till rather than dropped on it.
  return {asset:ROCK,position_m:[px,py,h-(s<.8?.25:.1)*s],yaw_deg:hash(x,y,9+k)*360,scale:[s,s,s],tint,moraine:true};
};

/** One site's stones and the plants at their feet. `height(x, y)` is the drawn ground, `downhill`
 * a unit [x, y] the ground falls toward. Returns {stones, plants}. */
export function stoneSite(site,height,downhill=[0,-1]){
  const {x,y}=site,stones=[],plants=[];
  const big=2+Math.floor(hash(x,y,1)*2.4);
  for(let b=0;b<big;b++){
    const a=hash(x,y,2+b)*Math.PI*2,r=b?5+hash(x,y,5+b)*8:0,bx=x+Math.cos(a)*r,by=y+Math.sin(a)*r;
    // About 5 to 9 m across, then 3 to 5 m: big enough to stand clear of a knee-deep sward.
    const s=(b?1.6:2.7)+hash(x,y,8+b)*(b?1.1:2);
    const rock=stoneRecord(bx,by,bx,by,s,0,height);if(!rock)continue;stones.push(rock);
    const satellites=5+Math.floor(hash(bx,by,11)*6);
    for(let k=1;k<=satellites;k++){
      const sa=hash(bx,by,20+k)*Math.PI*2,sr=s*(.95+hash(bx,by,40+k)*1.3);
      const small=stoneRecord(bx,by,bx+Math.cos(sa)*sr,by+Math.sin(sa)*sr,.4+.8*hash(bx,by,60+k)**2,k,height);if(small)stones.push(small);
    }
    // Sedge in the shelter of the base, all round but thickest on the uphill side where water collects.
    const clumps=8+Math.floor(hash(bx,by,70)*7);
    for(let k=0;k<clumps;k++){
      const ca=hash(bx,by,71+k)*Math.PI*2,uphill=-(Math.cos(ca)*downhill[0]+Math.sin(ca)*downhill[1]);
      if(uphill<-.3&&hash(bx,by,85+k)<.6)continue;
      const cr=s*.92+.2+hash(bx,by,95+k)*.7,px=bx+Math.cos(ca)*cr,py=by+Math.sin(ca)*cr,h=height(px,py);
      if(h!=null)plants.push({asset:SEDGE,position_m:[px,py,h],yaw_deg:hash(bx,by,99+k)*360,scale:.7+hash(bx,by,105+k)*.6});
    }
    // A pebble apron where frost has spalled the stone and the slope carried it down.
    const ax=bx+downhill[0]*(s*1.2+.6),ay=by+downhill[1]*(s*1.2+.6),ah=height(ax,ay);
    if(ah!=null)plants.push({asset:GRAVEL,position_m:[ax,ay,ah-.03],yaw_deg:hash(bx,by,110)*360,scale:.9+s*.25,tint:[.85,.85,.82],moraine:true});
  }
  return {stones,plants};
}

/** A test for "is (x, y) under or against a stone": blades and flowers there would grow through rock.
 * Each stone clears a disc about its own half-width (the river rock is 0.63 to 0.95 across per unit
 * of scale, by yaw), so the sward runs right up to it. */
export function stoneClearing(stones,cell=4){
  const grid=new Map(),key=(i,j)=>i*65536+j;
  for(const s of stones){const [x,y]=s.position_m,r=.85*s.scale[0]+.1,i0=Math.floor((x-r)/cell),i1=Math.floor((x+r)/cell),j0=Math.floor((y-r)/cell),j1=Math.floor((y+r)/cell);
    for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){const k=key(i,j);if(!grid.has(k))grid.set(k,[]);grid.get(k).push([x,y,r*r]);}}
  return (x,y)=>{const list=grid.get(key(Math.floor(x/cell),Math.floor(y/cell)));return !!list&&list.some(([sx,sy,r2])=>(x-sx)**2+(y-sy)**2<r2);};
}

/** How strongly water gathers at (x, y), 0..1: a hollow below its 24 m ring on ground gentle enough to hold it. */
export function seepScore(x,y,soil){
  const h=soil(x,y);let ring=0;
  for(let k=0;k<8;k++){const a=k*Math.PI/4;ring+=soil(x+Math.cos(a)*24,y+Math.sin(a)*24)/8;}
  const slope=Math.hypot(soil(x+4,y)-soil(x-4,y),soil(x,y+4)-soil(x,y-4))/8;
  return smooth(.4,1.6,ring-h)*(1-smooth(.12,.3,slope));
}

/** A spring seep: reeds round the standing water, a wide skirt of sedge and wildflowers. The water itself, and the
 * stones along it, are the rill's (rills.js). Returns {plants}. */
export function seepSite(site,height){
  const {x,y}=site,plants=[];
  const reeds=7+Math.floor(hash(x,y,201)*7);
  for(let k=0;k<reeds;k++){const a=hash(x,y,210+k)*Math.PI*2,r=1.9+Math.sqrt(hash(x,y,230+k))*1.5,px=x+Math.cos(a)*r,py=y+Math.sin(a)*r,h=height(px,py);
    if(h!=null)plants.push({asset:'waterside/reeds.glb',position_m:[px,py,h],yaw_deg:hash(x,y,250+k)*360,scale:.8+hash(x,y,270+k)*.5});}
  const sedge=14+Math.floor(hash(x,y,202)*10);
  for(let k=0;k<sedge;k++){const a=hash(x,y,300+k)*Math.PI*2,r=2.4+hash(x,y,330+k)*4.5,px=x+Math.cos(a)*r,py=y+Math.sin(a)*r,h=height(px,py);
    if(h!=null)plants.push({asset:SEDGE,position_m:[px,py,h],yaw_deg:hash(x,y,360+k)*360,scale:.75+hash(x,y,390+k)*.6});}
  plants.push(...flowers(x,y,7+Math.floor(hash(x,y,205)*6),2,6.5,[0,0,1],height,1200));
  return {plants};
}

const FLOWERS=['meadow/flower_cluster_white.glb','meadow/flower_cluster_violet.glb','meadow/flower_cluster_red.glb','meadow/flower_cluster_orange.glb'];
/** `count` wildflower clusters in a ring r0..r1 m round (x, y), from `palette` (indices into FLOWERS), tall enough to stand over the sward. */
function flowers(x,y,count,r0,r1,palette,height,k0){
  const out=[];
  for(let k=0;k<count;k++){const a=hash(x,y,k0+k)*Math.PI*2,r=r0+hash(x,y,k0+40+k)*(r1-r0),px=x+Math.cos(a)*r,py=y+Math.sin(a)*r,h=height(px,py);
    if(h!=null)out.push({asset:FLOWERS[palette[Math.floor(hash(x,y,k0+80+k)*palette.length)]],position_m:[px,py,h],yaw_deg:hash(x,y,k0+120+k)*360,scale:1.3+hash(x,y,k0+160+k)*.6});}
  return out;
}

/** A deadfall glade at a forest edge: a windthrown tree on its side with its root plate up, a broken limb, fireweed
 * (violet and red) in the light it let in, sedge along the trunk. The client raises the forest floor's ferns and
 * litter round it (main.js). Returns {logs, plants}; logs are solid, walkable and grabbed like boulders. */
export function deadfallSite(site,height,open=()=>true){
  const {x,y}=site,s=.85+hash(x,y,502)*.25,logs=[],plants=[];
  // A rigid trunk can only lie where the ground under its whole length is nearly even: of twelve headings take the
  // flattest that runs through no standing tree (`open`), bed it a little at its highest point, and leave the glade without a tree if none is even enough.
  let best=null;
  for(let k=0;k<12;k++){
    const a=k*Math.PI/6+(hash(x,y,501)-.5)*.5;let lo=Infinity,hi=-Infinity;
    for(let t=0;t<=22;t+=2){const v=height(x+Math.cos(a)*t*s,y+Math.sin(a)*t*s);if(v==null||!open(x+Math.cos(a)*t*s,y+Math.sin(a)*t*s)){hi=Infinity;break;}lo=Math.min(lo,v);hi=Math.max(hi,v);}
    if(!best||hi-lo<best.range)best={a,range:hi-lo,hi};
  }
  if(!best||best.range>1.1)return {logs,plants};
  const a=best.a,yaw=a*180/Math.PI,h=best.hi-.24*s;
  // The model carries its own bark, moss, heartwood and root soil (shared/geometry/deadfall); a little variation only.
  const bark=[.9+.12*hash(x,y,506),.9+.1*hash(x,y,507),.9+.08*hash(x,y,508)];
  logs.push({asset:'deadfall/fallen_redwood.glb',position_m:[x,y,h],yaw_deg:yaw,scale:[s,s,s],tint:bark,deadfall:true});
  // A broken limb lying off the trunk's side.
  const lx=x+Math.cos(a+1.4)*3.2+Math.cos(a)*1.5,ly=y+Math.sin(a+1.4)*3.2+Math.sin(a)*1.5,lh=height(lx,ly);
  if(lh!=null){const ls=.8+hash(x,y,503)*.4;logs.push({asset:'deadfall/fallen_limb.glb',position_m:[lx,ly,lh-.03],yaw_deg:yaw+40+hash(x,y,504)*60,scale:[ls,ls,ls],tint:bark,deadfall:true});}
  plants.push(...flowers(x,y,10+Math.floor(hash(x,y,505)*8),2.5,9,[1,1,2,0],height,520));
  for(let k=0;k<10;k++){const t=(hash(x,y,600+k)-.5)*8,o=(hash(x,y,620+k)<.5?-1:1)*(1+hash(x,y,640+k)*.8),px=x+Math.cos(a)*t-Math.sin(a)*o,py=y+Math.sin(a)*t+Math.cos(a)*o,ph=height(px,py);
    if(ph!=null)plants.push({asset:SEDGE,position_m:[px,py,ph],yaw_deg:hash(x,y,660+k)*360,scale:.7+hash(x,y,680+k)*.5});}
  return {logs,plants};
}

/** How strongly a cliff sheds scree onto (x, y), 0..1: rock rising steeply above within 30 m. */
export function screeScore(x,y,soil){
  const h=soil(x,y);let above=0;
  for(let k=0;k<12;k++){const a=k*Math.PI/6;above=Math.max(above,(soil(x+Math.cos(a)*30,y+Math.sin(a)*30)-h)/30);}
  return smooth(.55,1,above);
}

/** A scree fan: frost-split rock spilled from the face above, spreading downhill in a fan. Blocks roll farther than
 * chips, so the stones grow toward the fan's toe. Split blocks with fresh faces (split_rock.glb), not river cobbles.
 * Packed close, so the rock covers the ground where the grass gives way: the sward steps
 * aside under every stone. Small enough to walk through; not solid. Returns {stones, plants}. */
export function screeFan(site,height,downhill=[0,-1]){
  const {x,y}=site,stones=[],plants=[],base=Math.atan2(downhill[1],downhill[0]),n=130+Math.floor(hash(x,y,701)*60);
  for(let k=0;k<n;k++){
    const t=Math.sqrt(hash(x,y,710+k)),d=1+t*12,a=base+(hash(x,y,800+k)-.5)*1.3*(.6+t*.4),px=x+Math.cos(a)*d,py=y+Math.sin(a)*d,h=height(px,py);if(h==null)continue;
    const s=(.4+.62*t)*(.7+.6*hash(x,y,900+k)),w=hash(x,y,950+k);
    // The split block (build_split_rock.py) is 1.3 m long at scale 1 against the river rock's 1.9, with its origin at
    // its flat base: scaled up to match, and bedded only a little.
    stones.push({asset:SPLIT,position_m:[px,py,h-.08*s],yaw_deg:hash(x,y,1000+k)*360,scale:[s*(1.05+.2*w),s*(.9+.15*w),s*(.72+.15*hash(x,y,1050+k))],  // mild: instanced normals are not re-normalised, so a hard squash goes black
      
      tint:[.74+.14*w,.74+.13*w,.7+.12*w],moraine:true,scree:true});
  }
  // No gravel: scaled up to fill gaps, its wet pebbles read as smooth black lumps among fresh breaks.
  return {stones,plants};
}

/** How strongly bedrock breaks through at (x, y), 0..1: a knoll's crown standing well above its 24 m ring, not too steep to hold turf round it. */
export function outcropScore(x,y,soil){
  const h=soil(x,y);let ring=0;
  for(let k=0;k<8;k++){const a=k*Math.PI/4;ring+=soil(x+Math.cos(a)*24,y+Math.sin(a)*24)/8;}
  const slope=Math.hypot(soil(x+4,y)-soil(x-4,y),soil(x,y+4)-soil(x,y-4))/8;
  return smooth(1.5,4,h-ring)*(1-smooth(.3,.55,slope));
}

/** A granite outcrop: jointed bedrock breaking through the turf on a knoll, three to six split blocks (split_rock.glb)
 * stepped along the joint direction, the largest 4 to 6 m long, bedded a third deep so they rise out of the ground.
 * Uniform scale keeps collision on the true mesh: they are climbed and stood on like boulders. Sedge and a few
 * flowers at their feet. Returns {stones, plants}. */
export function outcropSite(site,height){
  const {x,y}=site,stones=[],plants=[],joint=hash(x,y,1301)*Math.PI,n=3+Math.floor(hash(x,y,1302)*4);
  for(let k=0;k<n;k++){
    const along=(k-(n-1)/2)*(2.6+hash(x,y,1310+k)*1.6),off=(hash(x,y,1330+k)-.5)*3,px=x+Math.cos(joint)*along-Math.sin(joint)*off,py=y+Math.sin(joint)*along+Math.cos(joint)*off,h=height(px,py);
    if(h==null)continue;
    const s=(k===Math.floor(n/2)?3.3:1.6)+hash(x,y,1350+k)*(k===Math.floor(n/2)?1.4:1.6),w=hash(x,y,1370+k);
    stones.push({asset:SPLIT,position_m:[px,py,h-.68*s*.33],yaw_deg:joint*180/Math.PI+(hash(x,y,1390+k)-.5)*40,scale:[s,s,s],tint:[.8+.12*w,.8+.11*w,.76+.1*w],moraine:true,outcrop:true});
    for(let j=0;j<3;j++){const a=hash(x,y,1400+k*7+j)*Math.PI*2,r=s*.75+.4+hash(x,y,1450+k*7+j)*.8,qx=px+Math.cos(a)*r,qy=py+Math.sin(a)*r,qh=height(qx,qy);
      if(qh!=null)plants.push({asset:SEDGE,position_m:[qx,qy,qh],yaw_deg:hash(x,y,1500+k*7+j)*360,scale:.7+hash(x,y,1550+k*7+j)*.4});}
  }
  plants.push(...flowers(x,y,4+Math.floor(hash(x,y,1303)*4),3,7,[0,1,3],height,1600));
  return {stones,plants};
}

/** A test for "is (x, y) under a fallen trunk": a capsule along each deadfall log's own axis (the model runs along
 * +x from its root plate; yaw turns +x to (cos, sin) in world east/north), so grass and ferns step aside for it. */
export function logClearing(logs){
  const caps=logs.map(l=>{const s=l.scale[0],a=l.yaw_deg*Math.PI/180,tree=l.asset.endsWith('fallen_redwood.glb'),len=l.leaning?3:(tree?22.5:5.6)*s,r=(tree?1.4:.32)*s+.15;
    return {x:l.position_m[0],y:l.position_m[1],dx:Math.cos(a),dy:Math.sin(a),len,r};});
  return (x,y)=>caps.some(c=>{const t=Math.min(c.len,Math.max(0,(x-c.x)*c.dx+(y-c.y)*c.dy));return Math.hypot(x-c.x-c.dx*t,y-c.y-c.dy*t)<c.r;});
}

/** How strongly a mountain face sheds talus onto (x, y), 0..1, and which way it spills: {score, down}. The toe of a
 * face: ground lying back near the angle of repose, rock standing steeply over it within 36 m. */
export function talusAt(x,y,height){
  const h=height(x,y);let above=0,down=[0,-1],below=Infinity;if(h==null)return {score:0,down};
  // Most ground is nowhere near a face: four looks settle that before the full round of twelve.
  if(Math.max(height(x+36,y)??0,height(x-36,y)??0,height(x,y+36)??0,height(x,y-36)??0)-h<14)return {score:0,down};
  for(let k=0;k<12;k++){const a=k*Math.PI/6,c=Math.cos(a),s=Math.sin(a),v=height(x+c*36,y+s*36);if(v==null)return {score:0,down};
    if((v-h)/36>above){above=(v-h)/36;down=[-c,-s];}}
  const v=height(x+down[0]*30,y+down[1]*30);if(v!=null)below=(h-v)/30;
  return {score:smooth(.85,1.5,above)*(1-smooth(.55,.85,below))*smooth(-.1,.1,below),down};
}

/** A talus apron at the foot of a mountain face: frost-split blocks (split_rock.glb) in a cone about 35 m long and as
 * wide, sorted as rockfall sorts itself, chips under the face and the biggest blocks rolled out to the toe, a few of
 * them house-sized. Aprons from neighbouring sites run together along a wall. Blocks from scale .9 up (knee high) are solid and
 * climbable (main.js), so a toe is also a boulder field to cross. Returns stones. */
export function talusApron(site,height,down){
  const {x,y}=site,stones=[],base=Math.atan2(down[1],down[0]),n=300+Math.floor(hash(x,y,2001)*80),reach=26+hash(x,y,2002)*14;
  for(let k=0;k<n;k++){
    const t=hash(x,y,2010+k)**.85,a=base+(hash(x,y,3400+k)-.5)*2,px=x-down[0]*6+Math.cos(a)*t*reach,py=y-down[1]*6+Math.sin(a)*t*reach,h=height(px,py);if(h==null)continue;
    // Past its angle of repose (about 40 degrees) the ground holds no loose stone.
    const gx=height(px+2,py),gy=height(px,py+2);if(gx==null||gy==null||Math.hypot(gx-h,gy-h)/2>.85)continue;
    const giant=t>.5&&k%41===0,r=hash(x,y,2420+k),s=giant?2.6+2.2*r:(.55+1.25*t)*(.6+1.*r*r),w=hash(x,y,2820+k);
    stones.push({asset:SPLIT,position_m:[px,py,h-(giant?.25:.14)*s],yaw_deg:hash(x,y,3000+k)*360,scale:[s,s,s],tint:[.78+.16*w,.78+.15*w,.75+.14*w],moraine:true,talus:true});
  }
  return stones;
}
