/** Running water from the springs (moraine.js seeps): each rill starts in the seep's hollow and follows the drawn
 * ground downhill to the river, the lake or the first low spot that holds it, where it spreads into a small pool.
 * Client presentation; deterministic. One draw for them all: a ribbon laid on the ground that carries its own wet
 * margin, pebble bed and water, with everything that moves done on the GPU from the shared clock. Grass steps aside
 * along it (rillClearing); stones, sedge and ferns line it. Wading through it makes the lake's own ripples, foam and
 * splashes (water-contact.js, water-ripples.js), through `waterAt`.
 */
import * as T from '../vendor/three.module.min.js';
import {style,toonMaterial} from './style.js';
import {hash} from './moraine.js';

/** The rill's line from (x, y): [{x, y, z, d, slope, half}] every metre, or null where water would not run.
 * `height` is the drawn ground; `open(x, y)` says the rill may pass (not under a boulder, trunk or tree); `isWater`
 * says it has reached standing or river water. */
export function traceRill({x,y},height,{open=()=>true,isWater=()=>false,max=130}={}){
  const line=[{x,y,z:height(x,y),d:0}];let heading=null,reached=false;
  for(let d=1;d<=max;d++){
    const p=line.at(-1);let best=null;
    // The lowest ground a step ahead, weighed against turning sharply, with a slow wander so it never runs ruler-straight.
    for(let k=-6;k<=6;k++){
      if(heading===null&&k>5)continue;
      const a=heading===null?k*Math.PI/5.5:heading+k*.17,drop=p.z-(height(p.x+Math.cos(a)*2.5,p.y+Math.sin(a)*2.5)??Infinity),sway=Math.sin(d*.31+hash(x,y,1901)*6.28)*.35+Math.sin(d*.13+hash(x,y,1902)*6.28)*.35;
      const score=drop-(heading===null?0:.02*Math.abs(k*.17-sway));
      if(drop>-.02&&open(p.x+Math.cos(a)*1.2,p.y+Math.sin(a)*1.2)&&(!best||score>best.score))best={a,score};
    }
    if(!best)break;
    heading=best.a;const q={x:p.x+Math.cos(heading),y:p.y+Math.sin(heading),d};q.z=height(q.x,q.y);if(q.z==null||q.z>p.z+.05)break;
    // Circling back on itself: it has found its low spot.
    if(line.some((o,i)=>i<d-8&&Math.hypot(o.x-q.x,o.y-q.y)<4))break;
    line.push(q);if(isWater(q.x,q.y)){reached=true;break;}
    // Level for a dozen metres: the water stands here.
    if(d>14&&line[d-12].z-q.z<.05)break;
  }
  if(line.length<10)return null;
  // Two passes of smoothing take the metre steps' corners off.
  for(let n=0;n<2;n++)for(let i=1;i<line.length-1;i++){line[i].x=(line[i-1].x+2*line[i].x+line[i+1].x)/4;line[i].y=(line[i-1].y+2*line[i].y+line[i+1].y)/4;}
  const end=line.length-1;
  line.forEach((p,i)=>{p.z=height(p.x,p.y);const a=line[Math.max(0,i-2)],b=line[Math.min(end,i+2)];p.slope=Math.max(0,(height(a.x,a.y)-height(b.x,b.y))/Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)));
    // Open water's half width: a runnel a stride wide filling out downhill, a pool at the spring and one where it stands.
    const pool=1.1*Math.exp(-((i/2.2)**2))+(reached?0:1.7*Math.exp(-(((end-i)/2.6)**2)));
    p.half=(.42+.4*Math.min(1,i/45)+.24*(hash(x,y,1910+i)-.5))*(1-.3*Math.min(1,p.slope*4))+pool;});
  return line;
}

/** A test for "is (x, y) in a rill's bed": grass and ferns give way to the water and most of its wet margin. */
export function rillClearing(lines,cell=4){
  const grid=new Map(),key=(i,j)=>i*65536+j;
  for(const line of lines)for(const p of line){const r=p.half*1.5+.3;for(let i=Math.floor((p.x-r)/cell);i<=Math.floor((p.x+r)/cell);i++)for(let j=Math.floor((p.y-r)/cell);j<=Math.floor((p.y+r)/cell);j++){const k=key(i,j);if(!grid.has(k))grid.set(k,[]);grid.get(k).push([p.x,p.y,r*r]);}}
  return (x,y)=>{const list=grid.get(key(Math.floor(x/cell),Math.floor(y/cell)));return !!list&&list.some(([a,b,r2])=>(x-a)**2+(y-b)**2<r2);};
}

/** Stones bedded along a rill's edges, some standing in it, sedge in clumps on its banks and ferns where it is shaded by
 * them: {stones, plants, ferns}; ferns are [x, y, z, 'fern', size] for mountain-plants.js. */
export function rillBanks(line,height){
  const stones=[],plants=[],ferns=[],{x:x0,y:y0}=line[0];
  line.forEach((p,i)=>{
    const a=line[Math.max(0,i-1)],b=line[Math.min(line.length-1,i+1)],l=Math.hypot(b.x-a.x,b.y-a.y)||1,nx=-(b.y-a.y)/l,ny=(b.x-a.x)/l;
    for(let k=0;k<4;k++){
      if(hash(x0+i,y0,1950+k)>.72+p.slope)continue;
      const side=hash(x0+i,y0,1977+k)<.5?-1:1,mid=hash(x0+i,y0,2004+k)<.18,off=mid?p.half*.5*hash(x0+i,y0,1977+k):p.half*(1+.45*hash(x0+i,y0,1986+k))+.05,s=(mid?.13:.14)+.36*hash(x0+i,y0,1995+k)**2;
      const sx=p.x+nx*side*off,sy=p.y+ny*side*off,h=height(sx,sy),w=hash(x0+i,y0,2004+k);if(h==null)continue;
      stones.push({asset:'waterside/river_rock.glb',position_m:[sx,sy,h-.2*s],yaw_deg:w*360,scale:[s,s,s],tint:[.6+.2*w,.6+.19*w,.56+.18*w],moraine:true,rill:true});
    }
    if(hash(x0+i,y0,1991)<.42){
      const side=hash(x0+i,y0,1992)<.5?-1:1,off=p.half*1.45+.35+.5*hash(x0+i,y0,1993),sx=p.x+nx*side*off,sy=p.y+ny*side*off,h=height(sx,sy);
      if(h!=null)plants.push({asset:'waterside/sedge.glb',position_m:[sx,sy,h],yaw_deg:hash(x0+i,y0,1994)*360,scale:.55+.5*hash(x0+i,y0,1995)});
    }
    if(hash(x0+i,y0,1996)<.16){
      const side=hash(x0+i,y0,1997)<.5?-1:1,off=p.half*1.6+.5+.7*hash(x0+i,y0,1998),sx=p.x+nx*side*off,sy=p.y+ny*side*off,h=height(sx,sy);
      if(h!=null)ferns.push([sx,sy,h,'fern',.45+.4*hash(x0+i,y0,1999)]);
    }
  });
  return {stones,plants,ferns};
}

const ACROSS=12,WIDE=1.7;  // quads across the ribbon; its width over the open water's, for the wet margin
/** The rills as water for whatever touches them: waterAt(x, y) -> {surface_z, depth} or null, ankle deep. */
export function rillWaterAt(lines,height,cell=4){
  const grid=new Map(),key=(i,j)=>i*65536+j;
  for(const line of lines)for(const p of line)for(let i=Math.floor((p.x-p.half)/cell);i<=Math.floor((p.x+p.half)/cell);i++)for(let j=Math.floor((p.y-p.half)/cell);j<=Math.floor((p.y+p.half)/cell);j++){const k=key(i,j);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(p);}
  return (x,y)=>{const near=grid.get(key(Math.floor(x/cell),Math.floor(y/cell)));return near?.some(p=>(x-p.x)**2+(y-p.y)**2<p.half*p.half)?{surface_z:height(x,y)+.1,depth:.1}:null;};
}

/** `stones` are the rills' own stone records (rillBanks): the water breaks white round those standing in it. */
export function buildRills(lines,height,stones=[]){
  const group=new T.Group();group.name='rills';const stats={rills:lines.length,metres:lines.reduce((n,l)=>n+l.length,0),triangles:0};
  if(!lines.length)return {group,stats,dispose(){}};
  const stoneGrid=new Map();
  for(const st of stones){const k=`${Math.floor(st.position_m[0]/2)},${Math.floor(st.position_m[1]/2)}`;if(!stoneGrid.has(k))stoneGrid.set(k,[]);stoneGrid.get(k).push([st.position_m[0],st.position_m[1],st.scale[0]]);}
  // How broken the water is at (x, y), flowing along (dx, dy): a collar round each stone and a tail below it.
  const breaks=(x,y,dx,dy)=>{let most=0;for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const [sx,sy,s] of stoneGrid.get(`${Math.floor(x/2)+i},${Math.floor(y/2)+j}`)??[]){
    const along=(x-sx)*dx+(y-sy)*dy,across=Math.abs((x-sx)*dy-(y-sy)*dx),r=s*.8,collar=1-Math.abs(Math.hypot(along,across)-r)/(.1+r*.35),tail=along>0?Math.max(0,1-across/(r*.9))*Math.max(0,1-along/(r*3.2)):0;most=Math.max(most,collar*.7,tail*.8);}return Math.max(0,Math.min(1,most));};
  // One mesh per 256 m tile of rills (by where each starts), so those off screen are culled instead of drawn with the
  // rest (performance pass, 2026-12-17: one mesh of 87,000 triangles was drawn from everywhere).
  const tiles=new Map();for(const line of lines){const k=`${Math.floor(line[0].x/256)},${Math.floor(line[0].y/256)}`;if(!tiles.has(k))tiles.set(k,[]);tiles.get(k).push(line);}
  const geometries=[...tiles.values()].map(tile=>{
  const position=[],rill=[],broken=[],index=[];
  for(const line of tile){
    // Quarter-metre rows, with a rounded cap of three past each end.
    const rows=[],end=line.length-1;
    for(let t=0;t<=end;t+=.25){const i=Math.min(end-1,Math.floor(t)),f=t-i,a=line[i],b=line[i+1],mix=k=>a[k]+(b[k]-a[k])*f;rows.push({x:mix('x'),y:mix('y'),d:t,slope:mix('slope'),half:mix('half'),i});}
    const dir=i=>{const a=rows[Math.max(0,i-4)],b=rows[Math.min(rows.length-1,i+4)],l=Math.hypot(b.x-a.x,b.y-a.y)||1;return [(b.x-a.x)/l,(b.y-a.y)/l];};
    const strip=rows.map((r,i)=>({...r,dir:dir(i),squeeze:1}));
    for(const [at,way] of [[0,-1],[rows.length-1,1]]){const r=strip[at===0?0:strip.length-1],cap=[.4,.75,.97].map(q=>({...r,x:r.x+r.dir[0]*way*q*r.half*WIDE,y:r.y+r.dir[1]*way*q*r.half*WIDE,d:r.d+way*q*r.half*WIDE,squeeze:Math.sqrt(1-q*q),cap:q}));
      way<0?strip.unshift(...cap.reverse()):strip.push(...cap);}
    const first=position.length/3;
    strip.forEach((r,n)=>{for(let j=0;j<=ACROSS;j++){
      const u=(j/ACROSS*2-1)*r.squeeze,w=u*r.half*WIDE,x=r.x-r.dir[1]*w,y=r.y+r.dir[0]*w;
      position.push(x,(height(x,y)??0)+.05,-y);rill.push(Math.hypot(u,r.cap??0)*WIDE,r.d,r.slope,w);broken.push(breaks(x,y,r.dir[0],r.dir[1]));
      if(n&&j){const c=first+n*(ACROSS+1)+j,a=c-ACROSS-1;index.push(a-1,a,c-1,a,c,c-1);}}});
  }
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(position,3));geometry.setAttribute('aRill',new T.Float32BufferAttribute(rill,4));geometry.setAttribute('aBroken',new T.Float32BufferAttribute(broken,1));geometry.setIndex(index);geometry.computeVertexNormals();stats.triangles+=index.length/3;
  return geometry;});
  const material=toonMaterial({color:'#ffffff',transparent:true,depthWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
  const original=material.onBeforeCompile;
  material.onBeforeCompile=shader=>{
    original.call(material,shader);
    Object.assign(shader.uniforms,{uRillTime:style.time,uRillSun:style.sun,uRillLight:style.waterLight,uRillRipple:style.ripple,uRillRippleArea:style.rippleArea});
    shader.vertexShader='attribute vec4 aRill;attribute float aBroken;varying vec4 vRill;varying float vBroken;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvRill=aRill;vBroken=aBroken;');
    shader.fragmentShader=`varying vec4 vRill;varying float vBroken;uniform float uRillTime;uniform vec3 uRillSun,uRillLight;uniform sampler2D uRillRipple;uniform vec4 uRillRippleArea;
     float rHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
     float rNoise(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(rHash(i),rHash(i+vec2(1,0)),f.x),mix(rHash(i+vec2(0,1)),rHash(i+1.),f.x),f.y);}
     // Pebbles: the nearest of nine jittered stones. x: 0 at a stone's middle to 1 at its edge, y: that stone's own number.
     vec2 rPebble(vec2 x){vec2 i=floor(x),f=fract(x);float best=9.,id=0.;for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++){vec2 g=vec2(a,b);float h=rHash(i+g);vec2 c=g+vec2(h,rHash(i+g+7.3))*.7+.15-f;float d=dot(c,c);if(d<best){best=d;id=h;}}return vec2(min(1.,sqrt(best)*1.5),id);}
     // The water's surface height: wavelets riding down the rill, faster where it is steep. Along is distance downstream.
     float rWave(vec2 p,float pace,float t){return rNoise(vec2(p.x*5.,p.y*2.2-t*pace*2.2))*.6+rNoise(vec2(p.x*11.+4.,p.y*5.5-t*pace*5.))*.4;}
     `+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
     vec2 rGround=vPlace.xz;float rAcross=vRill.x+(rNoise(rGround*1.7)-.5)*.5+(rNoise(rGround*6.)-.5)*.22;
     float rNear=1.-smoothstep(.012,.06,max(length(dFdx(rGround)),length(dFdy(rGround))));
     float rWet=1.-smoothstep(.86,1.,rAcross),rSteep=smoothstep(.04,.2,vRill.z);
     vec2 rStone=rPebble(rGround*7.5);
     vec3 rBed=mix(vec3(.075,.062,.045),mix(vec3(.13,.12,.1),vec3(.3,.28,.24),rStone.y)*(1.-.6*rStone.x*rStone.x),mix(.5,smoothstep(.2,.7,rNoise(rGround*2.3)+.25*rWet),rNear)*smoothstep(1.45,.9,rAcross));
     // The margin is dark wet earth; under the water the bed is darker still and a little green, deepest mid-stream.
     diffuseColor.rgb=mix(rBed*.8,rBed*mix(vec3(.62,.68,.6),vec3(.3,.42,.37),smoothstep(.9,.1,rAcross)),rWet);
     // Sunlight focused by the wavelets, drifting over the bed in a fine net, where the water is clear and near.
     if(rNear>0.&&rWet>0.){vec2 rp=vec2(vRill.w*2.6,vRill.y*1.5-uRillTime*.35);
      float c1=1.-abs(rNoise(rp*2.1+rNoise(rp*1.3+uRillTime*.2)*1.2)*2.-1.),c2=1.-abs(rNoise(rp*2.9-vec2(uRillTime*.23,-uRillTime*.1)+5.)*2.-1.);
      diffuseColor.rgb*=1.+2.2*pow(c1*c2,5.)*rNear*rWet;}
     diffuseColor.a=mix(1.-smoothstep(1.05,1.5,rAcross),1.,rWet);
     if(diffuseColor.a<.01)discard;`)
     .replace('#include <opaque_fragment>',`
     if(rWet>.001){
      float pace=.5+rSteep*1.1;vec2 p=vec2(vRill.w,vRill.y);const float e=.03;
      float h=rWave(p,pace,uRillTime),hx=rWave(p+vec2(e,0.),pace,uRillTime),hy=rWave(p+vec2(0.,e),pace,uRillTime);
      // The shared live ripples: his own wading rings and wake (water-ripples.js).
      vec2 rUv=(vPlace.xz-uRillRippleArea.xy)/uRillRippleArea.z;vec2 rPush=vec2(0.);float rFoam=0.;
      if(uRillRippleArea.w>.5&&min(rUv.x,rUv.y)>.01&&max(rUv.x,rUv.y)<.99){float q=1./512.;vec4 c=texture2D(uRillRipple,rUv);rPush=vec2(texture2D(uRillRipple,rUv+vec2(q,0.)).r-c.r,texture2D(uRillRipple,rUv+vec2(0.,q)).r-c.r);rFoam=c.b;}
      vec3 up=normalize(cross(dFdx(vPlace),dFdy(vPlace)));if(up.y<0.)up=-up;
      vec3 n=normalize(up+vec3(hx-h,0.,hy-h)*(.9+rSteep*1.4)*mix(.25,1.,rNear)/e*.035+vec3(-rPush.x,0.,-rPush.y)*9.),eye=normalize(cameraPosition-vPlace);
      float facing=max(0.,dot(n,eye)),fresnel=.03+.97*pow(1.-facing,5.);
      // So low in the grass a shallow glance reflects the meadow and the trees, not the sky; only a steeper one finds it.
      float rise=reflect(-eye,n).y;vec3 sky=mix(vec3(.10,.14,.07),mix(vec3(.50,.60,.68),vec3(.28,.44,.66),clamp(rise,0.,1.)),smoothstep(.12,.6,rise+(h-.5)*.35))*uRillLight;
      float lit=smoothstep(.02,.35,dot(outgoingLight,vec3(1.))/max(.001,dot(diffuseColor.rgb,vec3(1.))));
      float glint=pow(max(0.,dot(reflect(-eye,n),normalize(uRillSun))),180.)*2.2*lit;
      // White water only where it tumbles: broken crests riding down.
      float crest=smoothstep(.58,.8,rWave(p*1.4+9.,pace*1.2,uRillTime))*rSteep*.75;
      // And where it breaks round a stone, in lace that never holds still; and where he has just stepped.
      float lace=rWave(p*2.3+3.,pace*.8,uRillTime);float stir=clamp(vBroken,0.,1.);crest=max(crest,smoothstep(.62,.82,lace+stir*.3)*smoothstep(.05,.5,stir)*.6);
      float wake=clamp(rFoam,0.,1.);crest=max(crest,wake*smoothstep(.3,.7,lace+wake*.35)*.7);
      vec3 water=mix(outgoingLight,sky,fresnel*.85)+glint*vec3(1.,.95,.85)*uRillLight;
      water=mix(water,vec3(.82,.88,.88)*uRillLight*mix(.45,1.,lit),crest);
      outgoingLight=mix(outgoingLight,water,rWet);
     }
     #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=>'rills-v2';
  for(const geometry of geometries){const mesh=new T.Mesh(geometry,material);mesh.name='rill_water';mesh.receiveShadow=true;mesh.renderOrder=2;group.add(mesh);}
  stats.meshes=geometries.length;
  return {group,stats,dispose(){geometries.forEach(g=>g.dispose());material.dispose();group.clear();}};
}
