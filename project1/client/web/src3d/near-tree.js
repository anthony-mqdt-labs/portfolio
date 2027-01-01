/** The near tree (LOD 0) remodelled to draw the same needles with less (redwood-rendering.js `nearModel: 'trimmed'`).
 * Approved by eye 2027-01-01, the four wild species and then the village crowns; compare the two in tree-review/object-viewer.html.
 *
 * - Leaf cards are cut to the outline of their needles. Only 15-23% of a card is needle; the rest was shaded and thrown
 *   away. One bend is kept instead of two, its height fitted to the old curve. Needles, shading and places stay.
 * - Branches take as many sides as their thickness shows, and keep a bend only where it moves them (`may`).
 * - The bole keeps every facet to a tenth of its height above the lowest leaf, and half its sides and courses within it.
 * The needles modelled round a climber (climb-needles.js) come from the source cards, so they are the same ones. */
import * as T from '../vendor/three.module.min.js';
const CLEAR=.1;
/** What may move, in metres, and the mean radius at which a limb takes five sides, or three. `cardM`: a bough whose one bend would
 * leave it farther than this from its old curve keeps both. The village crown is drawn half as large again and its boughs are
 * bent down over the houses, some sharply; it is never nearer than the top walkway. */
export const WILD={bendM:.05,thickM:.2,thinM:.1,cardM:Infinity},VILLAGE={bendM:.1,thickM:.34,thinM:.18,cardM:.16};
/** Per bough picture (redwood-sprays.js, tiles 8-15): reach left of the middle at the foot, middle and tip, the same to the
 * right, then where the needles begin and end. The smallest three-row outline that holds all alpha over 3%, with a 1.5% margin. */
export const SPRAY_HULLS={
  redwood:[[0.228,0.488,0.196,0.209,0.483,0.221,0.046,1.0],[0.228,0.492,0.204,0.173,0.473,0.228,0.046,1.0],[0.173,0.468,0.218,0.191,0.483,0.224,0.046,1.0],[0.235,0.483,0.205,0.252,0.456,0.234,0.046,1.0],[0.236,0.492,0.209,0.218,0.497,0.208,0.046,1.0],[0.198,0.478,0.205,0.202,0.478,0.225,0.046,1.0],[0.236,0.497,0.202,0.198,0.483,0.218,0.046,1.0],[0.194,0.473,0.203,0.2,0.488,0.206,0.046,1.0]],
  fir:[[0.293,0.443,0.202,0.223,0.468,0.2,0.031,1.0],[0.29,0.447,0.202,0.212,0.458,0.199,0.035,1.0],[0.194,0.448,0.203,0.218,0.463,0.205,0.039,1.0],[0.234,0.473,0.189,0.222,0.468,0.192,0.035,1.0],[0.239,0.478,0.201,0.227,0.473,0.189,0.027,1.0],[0.216,0.463,0.195,0.208,0.458,0.203,0.031,1.0],[0.288,0.456,0.21,0.21,0.463,0.191,0.031,1.0],[0.216,0.463,0.186,0.216,0.463,0.189,0.031,1.0]],
  pine:[[0.394,0.394,0.274,0.394,0.386,0.289,0.046,1.0],[0.323,0.467,0.213,0.286,0.448,0.25,0.046,1.0],[0.26,0.473,0.224,0.278,0.477,0.214,0.05,1.0],[0.294,0.487,0.228,0.401,0.378,0.309,0.046,1.0],[0.343,0.463,0.229,0.289,0.5,0.197,0.046,1.0],[0.382,0.382,0.296,0.332,0.429,0.258,0.046,1.0],[0.347,0.467,0.226,0.364,0.405,0.281,0.046,1.0],[0.335,0.425,0.24,0.324,0.442,0.236,0.046,1.0]]
};

const point=(a,i)=>new T.Vector3().fromBufferAttribute(a,i);

/** Connected pieces of a triangle list, welded by position. */
function pieces(position,faces){
  const weld=new Map(),parent=[],id=i=>{const k=`${position.getX(i)},${position.getY(i)},${position.getZ(i)}`;let n=weld.get(k);if(n===undefined){n=parent.length;weld.set(k,n);parent.push(n);}return n;};
  const find=a=>{while(parent[a]!==a)a=parent[a]=parent[parent[a]];return a;},of=faces.map(id);
  for(let i=0;i<of.length;i+=3){const a=find(of[i]);parent[find(of[i+1])]=a;parent[find(of[i+2])]=a;}
  const out=new Map();
  for(let i=0;i<of.length;i+=3){const r=find(of[i]);if(!out.has(r))out.set(r,{faces:[],points:new Map()});const p=out.get(r);for(let k=0;k<3;k++){p.faces.push(faces[i+k]);if(!p.points.has(of[i+k]))p.points.set(of[i+k],faces[i+k]);}}
  return [...out.values()].map(p=>({faces:p.faces,ids:[...p.points.values()]}));
}

/** `geometry`: a fitted near tree with its `needleCard` ids (prepareClimbNeedles); its first `boleIndices` are the bole's.
 * Returns a new, compact geometry with the same attributes, and `userData.parts`, the triangles by part. */
export function remodelNearTree(geometry,boleIndices,{profile='redwood',boleSides=48,may=WILD}={}){
  const source=geometry.attributes,index=geometry.index.array,names=Object.keys(source).filter(n=>n!=='forestInterval');
  const data=Object.fromEntries(names.map(n=>[n,[]])),out=[];let count=0;const moved=new Map(),parts={};
  const value=(n,i)=>Array.from({length:source[n].itemSize},(_,k)=>source[n].getComponent(i,k));
  const keep=i=>{let n=moved.get(i);if(n===undefined){for(const name of names)data[name].push(...value(name,i));moved.set(i,n=count++);}return n;};
  // A new vertex: like vertex `i`, but for what `changed` says.
  const make=(i,changed)=>{for(const name of names)data[name].push(...(changed[name]??value(name,i)));return count++;};
  // New faces look the way their vertices' normals do.
  const face=(a,b,c)=>{const P=data.position,N=data.normal,v=(i,k)=>P[i*3+k],e=[0,1,2].map(k=>v(b,k)-v(a,k)),f=[0,1,2].map(k=>v(c,k)-v(a,k));
    const n=[e[1]*f[2]-e[2]*f[1],e[2]*f[0]-e[0]*f[2],e[0]*f[1]-e[1]*f[0]],d=[a,b,c].reduce((s,i)=>s+n[0]*N[i*3]+n[1]*N[i*3+1]+n[2]*N[i*3+2],0);d<0?out.push(a,c,b):out.push(a,b,c);};
  const mark=name=>{parts[name]=out.length/3-Object.values(parts).reduce((a,b)=>a+b,0);};

  // The bole: a grid of `boleSides` by courses. Within the crown every other side and course goes.
  const courses=new Map();
  for(let i=0;i<boleIndices;i++){const v=index[i],y=source.position.getY(v).toFixed(2);if(!courses.has(y))courses.set(y,new Map());const p=point(source.position,v);courses.get(y).set((Math.round(Math.atan2(p.z,p.x)*boleSides/(2*Math.PI))+boleSides)%boleSides,v);}  // one vertex a side: the seam has two
  const rings=[...courses.entries()].map(([y,m])=>[+y,[...m.values()]]).sort((a,b)=>a[0]-b[0]);
  let crown=Infinity;for(let i=boleIndices;i<index.length;i++)if(source.leafKind.getX(index[i])>0)crown=Math.min(crown,source.position.getY(index[i]));
  let low=0;while(low<rings.length-1&&rings[low+1][0]<crown+CLEAR*(rings.at(-1)?.[0]??0))low++;
  // Below the thick of the crown stands the source's own bole, its buttressed foot included.
  if(boleIndices&&rings.slice(low).every(([,r])=>r.length===boleSides)){
    const top=rings[low][0]+.02;
    for(let i=0;i<boleIndices;i+=3)if([0,1,2].every(k=>source.position.getY(index[i+k])<top))for(let k=0;k<3;k++)out.push(keep(index[i+k]));
    const sorted=rings.slice(low).map(([,r])=>{const a=v=>{const p=point(source.position,v);return (Math.round(Math.atan2(p.z,p.x)*boleSides/(2*Math.PI))+boleSides)%boleSides;};return r.sort((x,y)=>a(x)-a(y));});
    const kept=sorted.map((_,k)=>k).filter(k=>k%2===0||k===sorted.length-1),N=boleSides;
    for(let n=0;n+1<kept.length;n++){
      const a=sorted[kept[n]].map(keep),b=sorted[kept[n+1]].map(keep);
      for(let s=0;s<N;s+=2){const m=s+1,t=(s+2)%N;
        if(n===0){face(a[s],b[s],a[m]);face(a[m],b[s],b[t]);face(a[m],b[t],a[t]);}else{face(a[s],b[s],b[t]);face(a[s],b[t],a[t]);}}
    }
  }else for(let i=0;i<boleIndices;i++)out.push(keep(index[i]));
  mark('bole');

  const wood=[],cards=[];
  for(let i=boleIndices;i<index.length;){if(source.leafKind.getX(index[i])===2){cards.push(Array.from(index.subarray(i,i+18)));i+=18;}else{wood.push(index[i],index[i+1],index[i+2]);i+=3;}}
  for(const piece of pieces(source.position,wood)){
    const tube=piece.ids.length===25&&readTube(source.position,source.normal,piece.ids);
    if(!tube){for(const i of piece.faces)out.push(keep(i));continue;}
    const r=tube.reduce((s,q)=>s+q.radius,0)/5,sides=r>may.thickM?5:r>may.thinM?4:3,rows=[0];
    for(let k=1;k<4;k++){const a=tube[rows.at(-1)],c=tube[k+1],b=tube[k].centre,t=b.distanceTo(a.centre)/(b.distanceTo(a.centre)+c.centre.distanceTo(b));if(b.distanceTo(a.centre.clone().lerp(c.centre,t))>may.bendM)rows.push(k);}
    rows.push(4);
    // As thick to the eye as the five-sided one it stands for.
    const swell=Math.sqrt(5*Math.sin(2*Math.PI/5)/(sides*Math.sin(2*Math.PI/sides)));
    const made=rows.map(k=>{const {centre,a,b,light,like}=tube[k];return Array.from({length:sides},(_,s)=>{const t=s*2*Math.PI/sides,c=Math.cos(t),d=Math.sin(t);
      const normal=light[0].clone().addScaledVector(light[1],c).addScaledVector(light[2],d).normalize();
      return make(like,{position:centre.clone().addScaledVector(a,c*swell).addScaledVector(b,d*swell).toArray(),normal:normal.toArray()});});});
    for(let k=0;k+1<made.length;k++)for(let s=0;s<sides;s++){const t=(s+1)%sides,[a,b,c,d]=[made[k][s],made[k][t],made[k+1][s],made[k+1][t]];face(a,d,c);face(a,b,d);}
  }
  mark('branches');

  const hulls=SPRAY_HULLS[profile]??SPRAY_HULLS.redwood;
  for(const faces of cards){
    const ids=[...new Set(faces)],uv=ids.map(i=>[source.uv.getX(i)*4,source.uv.getY(i)*4]),tx=Math.floor((Math.min(...uv.map(p=>p[0]))+Math.max(...uv.map(p=>p[0])))/2),ty=Math.floor((Math.min(...uv.map(p=>p[1]))+Math.max(...uv.map(p=>p[1])))/2);
    const at=Array.from({length:4},()=>[]);ids.forEach((i,k)=>{at[Math.round((uv[k][1]-ty)*3)][Math.round(uv[k][0]-tx)]=i;});
    const hull=hulls[tx+4*ty-8];
    if(!hull||at.some(r=>r.length!==2||r[0]===undefined||r[1]===undefined)){for(const i of faces)out.push(keep(i));continue;}
    const [l0,lm,l1,r0,rm,r1,v0,v1]=hull,mid=(v0+v1)/2;
    const edge=(name,side,v)=>{const j=Math.min(2,Math.floor(v*3)),t=v*3-j;return point(source[name],at[j][side]).lerp(point(source[name],at[j+1][side]),t);};
    const off=[];
    // Along each edge: both ends stay, and the one bend goes where two straight runs lie closest to the old three.
    const rows=[0,1].map(side=>{
      const a=edge('position',side,v0),b=edge('position',side,v1),sum=new T.Vector3();let weight=0;
      for(const v of [1/3,mid,2/3]){const t=v<=mid?(v-v0)/(mid-v0):(v1-v)/(v1-mid),p=edge('position',side,v).addScaledVector(v<=mid?a:b,t-1);sum.addScaledVector(p,t);weight+=t*t;}
      const bend=sum.divideScalar(weight);
      for(const v of [1/3,2/3])off.push(a.clone().lerp(bend,Math.min(1,(v-v0)/(mid-v0))).lerp(b,Math.max(0,(v-mid)/(v1-mid))).distanceTo(edge('position',side,v)));
      return [a,bend,b];
    });
    const both=Math.max(...off)>may.cardM;
    // With both bends kept the card follows its old curve exactly, and the outline's widest reach serves at each.
    if(both)for(const side of [0,1])rows[side]=[rows[side][0],edge('position',side,1/3),edge('position',side,2/3),rows[side][2]];
    const made=(both?[[v0,l0,r0],[1/3,lm,rm],[2/3,lm,rm],[v1,l1,r1]]:[[v0,l0,r0],[mid,lm,rm],[v1,l1,r1]]).map(([v,l,r],k)=>[.5-l,.5+r].map(u=>make(at[Math.min(3,Math.round(v*3))][0],{
      position:rows[0][k].clone().lerp(rows[1][k],u).toArray(),normal:edge('normal',0,v).lerp(edge('normal',1,v),u).normalize().toArray(),uv:[(tx+u)/4,(ty+v)/4]})));
    for(let k=0;k+1<made.length;k++){const [[a,b],[c,d]]=[made[k],made[k+1]];face(a,c,b);face(b,c,d);}
  }
  mark('leaves');

  const g=new T.BufferGeometry();
  for(const name of names){const a=source[name];g.setAttribute(name,new T.BufferAttribute(a.normalized||a.array instanceof Uint8Array?new a.array.constructor(data[name].map(v=>a.normalized?Math.round(v*255):v)):new Float32Array(data[name]),a.itemSize,a.normalized));}
  g.setIndex(new T.BufferAttribute(count>65535?new Uint32Array(out):new Uint16Array(out),1));
  g.userData={...geometry.userData,parts};
  // The source's own bounds, which hold every trimmed card: culling, the lights hung on trees and the far pictures' frame stay put.
  if(!geometry.boundingBox)geometry.computeBoundingBox();if(!geometry.boundingSphere)geometry.computeBoundingSphere();
  g.boundingBox=geometry.boundingBox.clone();g.boundingSphere=geometry.boundingSphere.clone();return g;
}

/** Five rings of five points along a limb, root first, or null if the piece is no such tube. */
function readTube(position,normal,ids){
  const p=ids.map(i=>({i,at:point(position,i)}));let best=0,pair=null;
  for(const a of p)for(const b of p){const d=a.at.distanceToSquared(b.at);if(d>best){best=d;pair=[a.at,b.at];}}
  const along=pair[1].clone().sub(pair[0]).normalize();for(const q of p)q.t=q.at.dot(along);p.sort((a,b)=>a.t-b.t);
  const rings=[0,1,2,3,4].map(k=>p.slice(k*5,k*5+5));
  for(let k=0;k<4;k++)if(rings[k][4].t>=rings[k+1][0].t)return null;
  const out=rings.map(r=>{const centre=r.reduce((c,q)=>c.add(q.at),new T.Vector3()).divideScalar(5);return {centre,radius:r.reduce((s,q)=>s+q.at.distanceTo(centre),0)/5,like:r[0].i,first:r[0].at,r};});
  if(out[0].radius<out[4].radius)out.reverse();
  const guide=out[0].first.clone().sub(out[0].centre);
  for(const [k,r] of out.entries()){const way=out[Math.min(4,k+1)].centre.clone().sub(out[Math.max(0,k-1)].centre).normalize();
    // The ring is a regular pentagon stretched with the crown, an oval: these two arrows are its shape, exactly.
    const u=guide.clone().addScaledVector(way,-guide.dot(way)).normalize(),v=way.clone().cross(u),turn=q=>Math.atan2(q.dot(v),q.dot(u));
    const five=r.r.map(p=>({q:p.at.clone().sub(r.centre),n:point(normal,p.i)})).sort((p,q)=>turn(p.q)-turn(q.q)),first=five.reduce((b,p,i)=>Math.abs(turn(p.q))<Math.abs(turn(five[b].q))?i:b,0);
    r.a=new T.Vector3();r.b=new T.Vector3();r.light=[new T.Vector3(),new T.Vector3(),new T.Vector3()];  // and its light the same way, from the source's own normals
    for(let i=0;i<5;i++){const {q,n}=five[(first+i)%5],t=i*2*Math.PI/5,c=.4*Math.cos(t),d=.4*Math.sin(t);r.a.addScaledVector(q,c);r.b.addScaledVector(q,d);r.light[0].addScaledVector(n,.2);r.light[1].addScaledVector(n,c);r.light[2].addScaledVector(n,d);}
    guide.copy(r.a);}
  return out;
}
