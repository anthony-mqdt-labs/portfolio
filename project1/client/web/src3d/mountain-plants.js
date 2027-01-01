/** Plants that hold on where nothing else can: junipers and wind-shorn pines on the mountains' ledges and in their
 * gullies, and sword ferns along the fallen redwoods. Real instanced plants, because colour on the rock read as paint
 * (natural-ground review, round 10). Client presentation; deterministic. Three shapes each: alpha-cut sprays within
 * NEAR m, a dozen or so broad boughs to FAR m, and beyond it 8 to 16 triangles, which from the valley
 * is a dark fleck on the cliff: tens of thousands of them are what makes a wall read as growing.
 */
import * as T from '../vendor/three.module.min.js';
import {treeMaterial} from './tree-material.js';
import {hash} from './moraine.js';
const smooth=(a,b,v)=>{const t=Math.min(1,Math.max(0,(v-a)/(b-a)));return t*t*(3-2*t);};
const NEAR=[150,200],FAR=[330,430],TILE=320;
// Past about 2 px (0.0025 rad, at 900 px over a 60 degree view) a speck is drawn by fewer, larger flecks: the share kept
// falls with the square of its angular size and the kept ones grow by its inverse root, so the cliff covers the same
// area at a fraction of the sub-pixel triangles (performance pass, 2026-12-16: 170,000 specks from 500 m).
const SPECK_RAD=.0025,SPECK_GROW=2.5,FORM_HEIGHT={juniper:1.1,pine:4.5,fern:.8};

/** Where plants take hold on the mountains: [x, y, z, form, size] over `area` ([x0, y0, x1, y1]). They root where soil
 * gathers, so they grow in lines: along a ledge, which follows the contour, or up and down a gully or crack, which
 * follows the fall line. Each line starts where the rock eases off under steep ground, or where it is hollowed, and
 * runs 15 to 80 m with gaps. `height(x, y)` is the drawn ground; `bare(x, y)` says bare rock (no meadow, trail, snow
 * or tree there). The last two numbers are the ground's slope there, east and north, so a mat can lie along it. */
export function ledgePlants(area,height,bare,{step=12,max=170000,low=60,high=1050,radius=3400}={}){
  const lines=[],[x0,y0,x1,y1]=area;
  const slope=(x,y,d)=>[(height(x+d,y)-height(x-d,y))/(2*d),(height(x,y+d)-height(x,y-d))/(2*d)];
  for(let gx=x0;gx<x1;gx+=step)for(let gy=y0;gy<y1;gy+=step){
    const x=gx+hash(gx,gy,1701)*step,y=gy+hash(gx,gy,1702)*step,h=height(x,y);
    if(h==null||h<low||h>high||x*x+y*y>radius*radius)continue;
    const n=height(x,y+16),s=height(x,y-16),e=height(x+16,y),w=height(x-16,y);if(n==null||s==null||e==null||w==null)continue;
    const broad=Math.hypot(e-w,n-s)/32;if(broad<.6)continue;  // a hillside, where the forest grows
    const local=Math.hypot(...slope(x,y,1.5)),gully=(n+s+e+w)/4-h,ledge=local<broad*.75,crack=gully>1.5;
    // Any face has joints too fine for the terrain to show: a few lines start on plain rock.
    if(hash(gx,gy,1703)>(ledge?.85:crack?.8:.2)*(1-.45*(h-low)/(high-low)))continue;
    const along=!crack||ledge,length=15+65*hash(gx,gy,1704)**2,lush=hash(gx,gy,1705),tilt=(hash(gx,gy,1713)-.5)*1.1,rank=1-smooth(250,900,h),out=[];  // ledges dip along the joints; trees stand tallest just over the forest
    for(const way of [-1,1]){
      let px=x,py=y;
      for(let d=way>0?0:2.5,k=0;d<length/2;k++){
        const [sx,sy]=slope(px,py,4),g=Math.hypot(sx,sy);if(!(g>.35&&g<3.2))break;
        const go=1.1+2*hash(px,py,1706),drift=(hash(px,py,1707)-.5)*.5;
        const ux=along?(-sy+sx*tilt)/g:sx/g,uy=along?(sx+sy*tilt)/g:sy/g,run=along?go:go/Math.sqrt(1+g*g);  // a step down a wall covers little ground
        px+=way*(ux*run-uy*drift*run);py+=way*(uy*run+ux*drift*run);d+=go;
        const ph=height(px,py);if(ph==null||ph>high)break;
        if(hash(px,py,1708)<.2)continue;
        // Set off the line by a metre or two, so a ledge holds a thicket and not a hedge.
        const off=(hash(px,py,1711)-.5)*(3.4+6*rank),qx=px+sx/g*off,qy=py+sy/g*off,qh=height(qx,qy);if(qh==null||!bare(qx,qy))continue;
        const pine=g<1.9&&hash(px,py,1709)<.1+.3*lush+.25*rank,r=hash(px,py,1710);
        out.push([qx,qy,qh,pine?'pine':'juniper',pine?.8+(.9+1.9*rank)*r:.6+1.3*r*r,...slope(qx,qy,1)]);
      }
    }
    if(out.length>2)lines.push(out);
  }
  // Too many: drop whole lines, since thinning plants one by one breaks every line into dots, and the high ones first,
  // so the walls are thickest over the forest and thin out toward the snow.
  // The walls round the valley floor come first; the ranges behind them are only ever seen from the air.
  const weight=([x,y,h])=>(1-.5*smooth(650,1050,h))*(1-.75*smooth(2700,3500,Math.hypot(x,y))),share=k=>lines.reduce((n,l)=>n+l.length*Math.min(1,k*weight(l[0])),0);
  let lo=0,hi=4;if(share(hi)>max)for(let i=0;i<20;i++){const k=(lo+hi)/2;share(k)>max?hi=k:lo=k;}
  return lines.filter(([p])=>hash(p[0],p[1],1712)<hi*weight(p)).flat();
}

/** Ferns seated in the moss along a fallen redwood's back. `log` is its placement record (moraine.js deadfallSite). */
export function logFerns(log){
  const [x,y,z]=log.position_m,s=log.scale[0],a=log.yaw_deg*Math.PI/180,out=[];
  for(let k=0;k<11;k++){
    const t=.1+.8*(k+hash(x,y,1800+k)*.8)/11,r=1.3*(1-.5*t),side=(hash(x,y,1820+k)-.5)*1.1*r,up=r*.92+Math.sqrt(Math.max(0,r*r-side*side))*.93;
    out.push([x+Math.cos(a)*t*22*s+Math.sin(a)*side*s,y+Math.sin(a)*t*22*s-Math.cos(a)*side*s,z+up*s,'fern',.3+hash(x,y,1840+k)*.35]);
  }
  return out;
}

const V=(x,y,z)=>new T.Vector3(x,y,z),UP=V(0,1,0),lie=new T.Quaternion(),BARK=new T.Color('#5b4636'),TONES=['#203226','#37492f','#5a7040'].map(c=>new T.Color(c));
function kit(){
  const p=[],n=[],c=[],uv=[],leaf=[],ao=[];
  const push=(v,nn,col,u,w,l,o)=>{p.push(v.x,v.y,v.z);n.push(nn.x,nn.y,nn.z);c.push(col.r,col.g,col.b);uv.push(u,w);leaf.push(l);ao.push(o);};
  return {
    /** A spray: a drooping two-segment card from a to b, lit as part of the crown round `centre`. */
    spray(a,b,width,centre,tone,twist){
      const d=b.clone().sub(a),side=V(-d.z,0,d.x).normalize().applyAxisAngle(d.clone().normalize(),twist).multiplyScalar(width/2),mid=a.clone().addScaledVector(d,.55);mid.y+=d.length()*.12;
      const rows=[[a,0],[mid,.55],[b,1]];
      for(let i=0;i<2;i++){const [q,t]=rows[i],[r,w]=rows[i+1];
        for(const [at,s,v] of [[q,-1,t],[q,1,t],[r,-1,w],[q,1,t],[r,1,w],[r,-1,w]]){const e=at.clone().addScaledVector(side,s),nn=e.clone().sub(centre).normalize();nn.y=Math.abs(nn.y)*.6+.4;nn.normalize();push(e,nn,tone,(s+1)/2,v,2,.45+.55*v);}}
    },
    /** A solid lump of foliage: an icosahedron pushed about. `l` 1 = leaf shading without the cut-out. */
    lump(centre,rx,ry,rz,tone,seed,rough=false){
      const g=rough?new T.OctahedronGeometry(1):new T.IcosahedronGeometry(1),at=g.attributes.position;
      const bump=v=>{const w=.8+.4*hash(v.x*9+seed,v.y*9+v.z*5,seed);return V(v.x*rx*w,v.y*ry*w,v.z*rz*w).add(centre);};
      for(let i=0;i<at.count;i++){const v=V(at.getX(i),at.getY(i),at.getZ(i));push(bump(v),v.clone().setY(v.y*.8+.2).normalize(),tone,0,0,1,v.y>0?1:.5);}
      g.dispose();
    },
    wood(path,r0,r1,sides=5){
      const ring=(q,r)=>Array.from({length:sides},(_,j)=>V(q.x+Math.cos(j/sides*Math.PI*2)*r,q.y,q.z+Math.sin(j/sides*Math.PI*2)*r));
      for(let i=0;i<path.length-1;i++){const a=ring(path[i],r0+(r1-r0)*i/(path.length-1)),b=ring(path[i+1],r0+(r1-r0)*(i+1)/(path.length-1));
        for(let j=0;j<sides;j++){const k=(j+1)%sides;for(const [v,q] of [[a[j],path[i]],[b[j],path[i+1]],[b[k],path[i+1]],[a[j],path[i]],[b[k],path[i+1]],[a[k],path[i]]])push(v,v.clone().sub(q).normalize(),BARK,0,0,0,.8);}}
    },
    done(){const g=new T.BufferGeometry();for(const [name,array,size] of [['position',p,3],['normal',n,3],['color',c,3],['uv',uv,2],['leafKind',leaf,1],['canopyAO',ao,1]])g.setAttribute(name,new T.Float32BufferAttribute(array,size));g.computeBoundingBox();g.computeBoundingSphere();return g;},
  };
}
const R=(k,s)=>hash(k*1.375,s*2.25,1900);
/** A conifer bough's alpha and tone, drawn once (u across, v base to tip): a main twig, side twigs swept toward the
 * tip, all set thickly with short needles, paler at the ends. Green is the tone, as in fernFrondTexture. */
let bough=null;
function boughTexture(){
  if(bough)return bough;
  const N=256,data=new Uint8Array(N*N*4);for(let i=0;i<N*N;i++)data.set([30,30,30,0],i*4);
  const stroke=(x0,y0,x1,y1,w,tone)=>{const n=Math.ceil(Math.hypot(x1-x0,y1-y0)*N*1.5);
    for(let i=0;i<=n;i++){const t=i/n,cx=(x0+(x1-x0)*t)*N,cy=(y0+(y1-y0)*t)*N,r=w*(1-.6*t),g=Math.round((.0704+Math.min(1,Math.max(0,tone*(.6+.6*t)))*.168)*255);
      for(let y=Math.floor(cy-r);y<=cy+r;y++)for(let x=Math.floor(cx-r);x<=cx+r;x++)if(x>=0&&y>=0&&x<N&&y<N)data.set([g,g,g,255],(y*N+x)*4);}};
  const twig=(x0,y0,angle,length,k)=>{const dx=Math.sin(angle),dy=Math.cos(angle);
    for(let i=0,n=Math.round(length*110);i<n;i++){const t=(i+.5)/n,side=i%2?1:-1,a=angle+side*(.55+.5*R(i,k)),l=.05*(1.1-.4*t)*(.7+.6*R(i,k+1));
      stroke(x0+dx*length*t,y0+dy*length*t,x0+dx*length*t+Math.sin(a)*l,y0+dy*length*t+Math.cos(a)*l,1.5,.25+.75*R(i,k+2));}
    stroke(x0,y0,x0+dx*length,y0+dy*length,1.6,.1);};
  for(let i=0;i<9;i++)for(const side of [-1,1]){const v=.05+i*.088,l=.36*Math.sin(Math.PI*Math.min(1,.28+i*.085))*(.85+.3*R(i,40+side));twig(.5,v,side*(.85-.03*i+.15*R(i,44+side)),l,50+i*6+side);}
  twig(.5,0,0,.93,120);
  bough=new T.DataTexture(data,N,N,T.RGBAFormat);bough.generateMipmaps=true;bough.minFilter=T.LinearMipmapLinearFilter;bough.magFilter=T.LinearFilter;bough.anisotropy=4;bough.needsUpdate=true;return bough;
}
/** A juniper mat: boughs fanning from a low heart, the outer ones lying on the rock. About 2.6 m across, 1 m high at size 1. */
function juniper(near,speck){
  const k=kit();
  if(speck){k.lump(V(.15,.25,.05),1.45,.75,1.25,TONES[1],3,true);return k.done();}
  if(!near){k.lump(V(0,.16,0),.95,.42,.9,TONES[0],3);for(let i=0;i<9;i++){const a=i*2.39996,u=.1+.95*((i+.5)/9),d=V(Math.cos(a)*Math.cos(u),Math.sin(u),Math.sin(a)*Math.cos(u));k.spray(d.clone().multiplyScalar(.15),d.clone().multiplyScalar(1.3-.25*u),1.05,V(0,-.35,0),TONES[2],(i%3-1)*.6);}return k.done();}
  for(let i=0;i<64;i++){
    const a=i*2.39996+R(i,1)*.5,up=((i+.5)/64)**.8*1.35-.12,dir=V(Math.cos(a)*Math.cos(up),Math.sin(up),Math.sin(a)*Math.cos(up)),l=(.78+.5*R(i,2))*(1-.25*up);
    const from=V(Math.cos(a)*.35*R(i,3),.06+.25*R(i,5)*up,Math.sin(a)*.35*R(i,3));
    k.spray(from,from.clone().addScaledVector(dir,l),.62+.25*R(i,4),V(0,-.35,0),TONES[2],(R(i,6)-.5)*1.5);
  }
  return k.done();
}
/** A stunted pine, shorn by the wind: a leaning, crooked trunk and layered boughs streaming to one side. About 4.5 m at size 1. */
function pine(near,speck){
  const k=kit(),trunk=[V(0,-.8,0),V(.06,.7,.05),V(.32,1.7,-.06),V(.45,2.8,.1),V(.85,4.1,.05)],at=t=>{const i=Math.min(3,Math.floor(t*4));return trunk[i].clone().lerp(trunk[i+1],t*4-i);};
  if(speck){k.lump(V(.45,1.9,0),1.5,1.35,1.4,TONES[0],4,true);k.lump(V(.85,3.3,0),1.15,1.25,1.1,TONES[1],6,true);return k.done();}
  k.wood(trunk,.17,.035,near?7:3);
  if(!near){  // the same layered silhouette in a dozen and a half broad boughs
    for(let i=0;i<17;i++){const t=.34+.62*i/17,a=i*2.39996,l=(1.7*(1.05-t)+.5)*(.75+.45*Math.cos(a)),from=at(t);k.spray(from,from.clone().add(V(Math.cos(a)*l+.2*l,.12*l,Math.sin(a)*l)),1.25*(1.2-t*.6),from.clone().setY(from.y-.5),TONES[2],(i%3-1)*.6);}
    k.spray(at(.85),at(1).add(V(.1,.5,0)),.8,at(.7),TONES[2],0);k.spray(at(.85),at(1).add(V(.1,.5,0)),.8,at(.7),TONES[2],Math.PI/2);return k.done();}
  for(let b=0;b<17;b++){
    const t=.33+.64*(b+.5*R(b,10))/17,a=b*2.39996+R(b,11)*.6,wind=.72+.45*Math.cos(a),l=(1.55*(1.05-t)+.45)*wind*(.8+.4*R(b,12)),from=at(t),out=V(Math.cos(a),.12+.25*R(b,13),Math.sin(a)),to=from.clone().addScaledVector(out,l);to.x+=.25*l;
    k.wood([from,to],.045,.012,4);
    for(let i=0;i<9;i++){const q=.3+.7*i/8,side=i%2?1:-1,root=from.clone().lerp(to,q),yaw=a+side*(i===8?0:.75+.3*R(i,b+14)),s=.55+.3*R(i,b+33);
      k.spray(root,root.clone().add(V(Math.cos(yaw)*s+.12,.1+.22*R(i,b+52),Math.sin(yaw)*s)),.5,from.clone().setY(from.y-.5),TONES[2],(R(i,b+71)-.5)*.9);}
  }
  for(let i=0;i<7;i++){const a=i*2.4;k.spray(at(.93),at(.93).add(V(Math.cos(a)*.35+.1,.5+.25*R(i,90),Math.sin(a)*.35)),.45,at(.8),TONES[2],0);}
  return k.done();
}
/** A sword fern for the logs: fourteen arching fronds; at a distance, a low tuft. */
function fern(near){
  const k=kit();if(!near){k.lump(V(0,.35,0),.8,.4,.8,TONES[2],4);return k.done();}
  for(let i=0;i<14;i++){const a=i*2.39996,l=.9+.5*R(i,20),dir=V(Math.cos(a),0,Math.sin(a));k.spray(dir.clone().multiplyScalar(.05),dir.clone().multiplyScalar(l*.8).setY(l*(.25+.5*R(i,21))),.26,V(0,-.4,0),TONES[2],(R(i,22)-.5)*.5);}
  return k.done();
}

export function buildMountainPlants(plants){
  const group=new T.Group();group.name='mountain_plants';
  const material=treeMaterial({toonBands:4,rimStrength:.2,canopyShade:.8,transmission:.45,leafThickness:.3,sprayCutoff:.4,leafProfile:'pine'},{sprayMap:boughTexture(),palette:['#182820','#324631','#5b7046'].map(x=>new T.Color(x).toArray())});
  const shapes={juniper:[juniper(true),juniper(false),juniper(false,true)],pine:[pine(true),pine(false),pine(false,true)],fern:[fern(true),fern(false)]},tiles=new Map(),dummy=new T.Object3D(),batches=[];
  const stats={plants:plants.length,near:0,triangles:0};
  for(const p of plants){const key=`${p[3]},${Math.floor(p[0]/TILE)},${Math.floor(p[1]/TILE)}`;if(!tiles.has(key))tiles.set(key,[]);tiles.get(key).push(p);}
  for(const [key,list] of tiles){
    const form=key.split(',')[0],box=new T.Box3();
    const matrices=list.map(([x,y,z,,size,sx=0,sy=0])=>{dummy.position.set(x,z-.06*size,-y);dummy.rotation.set((hash(x,y,1731)-.5)*.2,(form==='pine'?.9+(hash(x,y,1730)-.5):hash(x,y,1730)*6.283),(hash(x,y,1732)-.5)*.2);  // the pines all stream with the same wind
      // A mat lies along the rock it grows on; a pine stands up from it.
      if(form==='juniper'&&(sx||sy))dummy.quaternion.premultiply(lie.setFromUnitVectors(UP,V(-sx*.8,1,sy*.8).normalize()));
      dummy.scale.set(size,size*(.85+.3*hash(x,y,1733)),size);dummy.updateMatrix();box.expandByPoint(dummy.position);return dummy.matrix.clone();});
    const tint=list.map(([x,y])=>{const w=hash(x,y,1734);return new T.Color(.82+.4*w,.85+.25*w,.8+.2*hash(x,y,1735));}),sphere=box.getBoundingSphere(new T.Sphere());sphere.radius+=8;
    // A tile's instance buffers are made the first time that shape is wanted there: most tiles are only ever seen from far off.
    const meshes=shapes[form].map(()=>null),mesh=lod=>meshes[lod]??=(()=>{
      const shape=shapes[form][lod],g=new T.BufferGeometry();for(const name in shape.attributes)g.setAttribute(name,shape.attributes[name]);g.boundingBox=shape.boundingBox;g.boundingSphere=shape.boundingSphere;
      g.setAttribute('forestInterval',new T.InstancedBufferAttribute(new Float32Array(list.length*2),2));
      const made=new T.InstancedMesh(g,material,list.length);made.name=`mountain_plants_${key}_${lod}`;made.boundingSphere=sphere;made.receiveShadow=true;made.matrixAutoUpdate=false;made.setColorAt(0,tint[0]);made.count=0;group.add(made);return made;})();
    batches.push({tallest:Math.max(1,...list.map(p=>p[4])),meshes,mesh,matrices,tint,sphere,list,form,last:null,settled:false});
  }
  const last=new T.Vector3(Infinity,Infinity,Infinity),grown=new T.Matrix4(),spread=new T.Vector3();
  function update(camera){
    const at=camera.position;if(at.distanceToSquared(last)<1)return;last.copy(at);stats.near=stats.triangles=0;
    for(const b of batches){
      const reach=at.distanceTo(b.sphere.center)-b.sphere.radius,beyond=reach>FAR[1]*b.tallest;
      // A tile wholly past FAR is rewritten only when the camera has moved 8% of its distance (its specks thin with
      // distance); one past NEAR every 6 m, as its fade is long.
      if(!(beyond&&b.settled&&at.distanceToSquared(b.last)<(.08*reach)**2)&&(!b.last||reach<NEAR[1]||beyond||at.distanceToSquared(b.last)>36)){
        const count=[0,0,0],fade=(range,d)=>Math.min(1,Math.max(0,(d-range[0])/(range[1]-range[0]))),shapesHere=b.meshes.length;
        b.matrices.forEach((m,i)=>{
          const d=Math.hypot(at.x-m.elements[12],at.y-m.elements[13],at.z-m.elements[14]),near=1-fade(NEAR,d),mid=shapesHere>2?1-fade(FAR,d/Math.max(1,b.list[i][4])):1;  // a tall pine keeps its boughs farther, in proportion
          const put=(lod,lo,hi,matrix=m)=>{if(hi<=lo)return;const mesh=b.mesh(lod),k=count[lod]++;mesh.setMatrixAt(k,matrix);mesh.setColorAt(k,b.tint[i]);mesh.geometry.attributes.forestInterval.setXY(k,lo,hi);};
          put(0,0,near);put(1,near,mid);
          if(shapesHere>2&&mid<1){const angle=FORM_HEIGHT[b.form]*b.list[i][4]/d,keep=Math.min(1,(angle/SPECK_RAD)**2);
            if(keep>=1)put(2,Math.max(near,mid),1);
            else if(hash(b.list[i][0],b.list[i][1],1736)<keep)put(2,Math.max(near,mid),1,grown.copy(m).scale(spread.setScalar(Math.min(SPECK_GROW,1/Math.sqrt(keep)))));}
        });
        b.meshes.forEach((mesh,lod)=>{if(!mesh)return;mesh.count=count[lod];mesh.visible=mesh.count>0;mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=mesh.geometry.attributes.forestInterval.needsUpdate=true;});
        (b.last??=new T.Vector3()).copy(at);b.settled=beyond;
      }
      if(b.meshes[1])b.meshes[1].visible=b.meshes[1].count>0&&!(b.form==='fern'&&reach>400);
      stats.near+=b.meshes[0]?.count??0;b.meshes.forEach((m,lod)=>stats.triangles+=(m?.count??0)*shapes[b.form][lod].attributes.position.count/3);
    }
  }
  return {group,stats,update,dispose(){for(const b of batches)for(const m of b.meshes)if(m){m.geometry.dispose();m.dispose();}Object.values(shapes).flat().forEach(g=>g.dispose());material.dispose();bough?.dispose();bough=null;material.studioMaskMaterial?.dispose();group.clear();}};
}
