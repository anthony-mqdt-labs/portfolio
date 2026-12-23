/** A cat's face that moves: a mouth that opens, brows, cheeks and pupils that shift, lids and ears that turn. Works on
 * the game's cats as they are (the cinematic folk and the Cat Ronin): neither has a jaw or a morph target, but every one
 * is sculpted to one plan (build_folk.py, build_cat.py) with the mouth's line drawn on it as `mouth.L` and `mouth.R`. At
 * load the skin is cut along that line, and a dark mouth with a tongue is put behind the cut. After that the few thousand
 * vertices of the face are moved on the CPU, only while something on the face is changing: a still face costs nothing,
 * and its shells and materials need know nothing about it (they share the geometry).
 *
 * The plan is in head radii R, as those scripts write it, in the head's rest frame: x to its left, y up from the skull's
 * middle, z forward from the hinge of the jaw. */
import * as T from '../vendor/three.module.min.js';

export const CHANNELS=['open','wide','round','tongue','smileL','smileR','frown','brow','browL','knit','pupil'];
const C=Object.fromEntries(CHANNELS.map((n,i)=>[n,i])),N=CHANNELS.length;
/** XC: the corners of the mouth; LINE: the mouth's height at its middle. JAW: how far `open` 1 swings it (radians). */
// Moves under SEEN R (a third of a millimetre) are dropped.
const SEEN=.002,XC=.187,LINE=-.357,JAW=.36,HINGE_BACK=.95,HINGE_Y=-.22;
const sstep=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
const lobe=(x,y,cx,cy,rx,ry=rx)=>{const u=((x-cx)/rx)**2+((y-cy)/ry)**2;return u<1?(1-u)**2:0;};
const lens=u=>u<1?(1-u*u)**.8:0;

/** What each channel does to a point of the skin: writes N×3 numbers into `d`. `lineAt(x)`: the mouth's height there.
 * `lower`: it hangs from the lower lip. */
export function skinField(x,y,z,lineAt,lower,d){
  d.fill(0);
  const front=sstep(.12,.5,z);if(!front)return d;
  const ax=Math.abs(x),sx=Math.sign(x),h=lineAt(ax)-y,put=(c,dx,dy,dz)=>{const o=C[c]*3;d[o]+=dx*front;d[o+1]+=dy*front;d[o+2]+=dz*front;};
  if(lower){  // the jaw swings about its hinge, all of it at the chin and none at the corners of the mouth
    const w=lens(ax/(XC+.8*Math.max(0,h)))*(1-sstep(.2,.47,h)),qy=y-HINGE_Y,cs=Math.cos(JAW)-1,sn=Math.sin(JAW);
    put('open',0,w*(qy*cs-z*sn),w*(z*cs+qy*sn));
  }else put('open',0,.03*lens(ax/XC)*(1-sstep(0,.2,-h)),0);
  const cy=lineAt(XC);
  const corner=lobe(ax,y,XC,cy,.2),lips=lobe(x,y,0,LINE-.03,.36,.24);
  put('wide',sx*.055*corner,.012*corner,-.03*corner);
  put('round',-.42*x*lips,0,.075*lips);
  const cheek=lobe(ax,y,.44,-.16,.3,.24),s=x>=0?'smileL':'smileR';
  put(s,sx*(.045*corner+.03*cheek),.085*corner+.035*cheek,-.025*corner+.025*cheek);
  put('frown',sx*.012*corner,-.065*corner,-.01*corner);
  const brow=lobe(ax,y,.36,.44,.26,.2);
  put('brow',0,.075*brow,.012*brow);if(x>0)put('browL',0,.085*brow,.012*brow);
  const inner=lobe(ax,y,.17,.4,.2,.18);
  put('knit',-sx*.03*inner,-.055*inner,.035*inner);
  return d;
}

/** `geometry` cut along the mouth: triangles that cross it become ones that end on it, and the skin above and below no
 * longer share a vertex there. `at(i)` gives a vertex in the plan. Returns {geometry, lower}: which vertices hang below. */
export function cutMouth(geometry,at,lineAt){
  const n=geometry.attributes.position.count,index=geometry.index?Uint32Array.from(geometry.index.array):Uint32Array.from({length:n},(_,i)=>i);
  const s=new Float32Array(n),near=new Uint8Array(n);
  for(let i=0;i<n;i++){const [x,y,z]=at(i),ax=Math.abs(x);if(z<.3||ax>1)continue;near[i]=z>.55&&ax<XC*1.25?1:0;const v=y-lineAt(ax);s[i]=Math.abs(v)<1e-5?1e-5:v;}
  const added=[],lower=Array.from(s,v=>v<0),made=new Map(),more=[];
  const cross=(a,b,low)=>{const key=`${Math.min(a,b)}_${Math.max(a,b)}_${low}`;let id=made.get(key);
    if(id===undefined){id=n+added.length;added.push([a,b,s[a]/(s[a]-s[b])]);lower.push(low);made.set(key,id);}return id;};
  for(let t=0;t<index.length;t+=3){
    const i0=index[t],i1=index[t+1],i2=index[t+2];if(!(near[i0]&&near[i1]&&near[i2]))continue;
    const low=[s[i0]<0,s[i1]<0,s[i2]<0],k=low[0]+low[1]+low[2];if(k===0||k===3)continue;
    const tri=[i0,i1,i2],lone=low.indexOf(k===1),a=tri[lone],b=tri[(lone+1)%3],c=tri[(lone+2)%3],A=s[a]<0;
    index[t]=a;index[t+1]=cross(a,b,A);index[t+2]=cross(a,c,A);
    more.push(cross(a,b,!A),b,c, cross(a,b,!A),c,cross(a,c,!A));
  }
  const out=new Uint32Array(index.length+more.length);out.set(index);out.set(more,index.length);
  const cut=new T.BufferGeometry();
  for(const [name,attr]of Object.entries(geometry.attributes)){
    const size=attr.itemSize,array=new attr.array.constructor((n+added.length)*size);array.set(attr.array);
    added.forEach(([a,b,u],i)=>{for(let k=0;k<size;k++)array[(n+i)*size+k]=attr.array[a*size+k]*(1-u)+attr.array[b*size+k]*u;});
    cut.setAttribute(name,new T.BufferAttribute(array,size,attr.normalized));
  }
  cut.setIndex(new T.BufferAttribute(out,1));cut.userData={...geometry.userData};
  return {geometry:cut,lower,cuts:added.length};
}

/** Vertices for which `keep[i]` come first, so that moving them is one short upload. */
function sortFirst(geometry,keep){
  const n=geometry.attributes.position.count,to=new Uint32Array(n);let first=0;
  for(let i=0;i<n;i++)if(keep[i])to[i]=first++;let next=first;for(let i=0;i<n;i++)if(!keep[i])to[i]=next++;
  for(const attr of Object.values(geometry.attributes)){const from=attr.array.slice(),s=attr.itemSize;for(let i=0;i<n;i++)for(let k=0;k<s;k++)attr.array[to[i]*s+k]=from[i*s+k];}
  const ix=geometry.index;for(let i=0;i<ix.count;i++)ix.array[i]=to[ix.array[i]];
  return first;
}

const V=()=>new T.Vector3();
const boneOf=(root,name)=>{let b=null;root.traverse(n=>{if(!b&&n.isBone&&n.name===name)b=n;});return b;};

/** Give the cat under `root` (standing in its bind pose, before any clip has played) a face. Null if it has no drawn mouth. */
export function createFace(root){
  root.updateWorldMatrix(true,true);
  const head=boneOf(root,'head'),meshes=[];root.traverse(n=>{if(n.isMesh)meshes.push(n);});
  const lips=['L','R'].map(s=>meshes.find(m=>m.parent?.name===`mouth.${s}`||m.name===`mouth.${s}`));
  const skin=meshes.find(m=>/^fur/.test(m.material.name)&&(['skull','head'].includes(m.parent?.name)||['skull','head'].includes(m.name))&&m.geometry.attributes.position.count>5000);
  if(!head||!skin||lips.some(l=>!l))return null;
  const inverse=new T.Matrix4().copy(root.matrixWorld).invert(),restOf=o=>new T.Matrix4().multiplyMatrices(inverse,o.matrixWorld);
  // The mouth's drawn line gives the plan its scale and place: height and depth by distance from the middle.
  const BINS=12,line=Array.from({length:BINS+1},()=>[0,0,0]);let half=0;const drawn=[],v=V();
  for(const lip of lips){const m=restOf(lip),at=lip.geometry.attributes.position;for(let i=0;i<at.count;i++){v.fromBufferAttribute(at,i).applyMatrix4(m);drawn.push([Math.abs(v.x),v.y,v.z]);half=Math.max(half,Math.abs(v.x));}}
  for(const [x,y,z]of drawn){const u=x/half*BINS,i=Math.min(BINS,Math.round(u)),w=1-Math.abs(u-i);line[i][0]+=w;line[i][1]+=y*w;line[i][2]+=z*w;}
  const filled=line.map((l,i)=>l[0]>0?[i/BINS*half,l[1]/l[0],l[2]/l[0]]:null).filter(Boolean);
  const read=(x,k)=>{const i=filled.findIndex(l=>l[0]>=x);if(i<0)return filled.at(-1)[k];if(i===0)return filled[0][k];const a=filled[i-1],b=filled[i];return a[k]+(b[k]-a[k])*(x-a[0])/(b[0]-a[0]);};
  const R=half/XC,middle=read(0,1)-LINE*R,hinge=read(0,2)-HINGE_BACK*R;
  const lineAt=x=>(read(x*R,1)-middle)/R,lipZ=x=>(read(x*R,2)-hinge)/R;
  const plan3=[0,0,0],planOf=(p,rest)=>{p.applyMatrix4(rest);plan3[0]=p.x/R;plan3[1]=(p.y-middle)/R;plan3[2]=(p.z-hinge)/R;return plan3;};

  const moved=[],d=new Float32Array(N*3),shape=new Float32Array(N),last=new Float32Array(N);
  /** Let `mesh`'s vertices follow the face: `field(plan, i, d)` fills their N×3 moves. */
  function follow(geometry,rest,field,{sort=true}={}){
    const at=geometry.attributes.position,total=at.count,back=new T.Matrix3().setFromMatrix4(rest).invert().multiplyScalar(R),B=back.elements,p=V(),keep=new Uint8Array(total);
    let count=0,all=new Float32Array(4096*N*3);
    for(let i=0;i<total;i++){
      const plan=planOf(p.fromBufferAttribute(at,i),rest);if(sort&&plan[2]<.12)continue;  // skinField moves nothing behind this
      field(plan,i,d);let any=!sort;for(let k=0;k<d.length&&!any;k++)any=Math.abs(d[k])>SEEN;if(!any)continue;
      if((count+1)*N*3>all.length){const grown=new Float32Array(all.length*2);grown.set(all);all=grown;}
      all.set(d,count*N*3);keep[i]=1;count++;
    }
    if(!count)return null;
    if(sort)sortFirst(geometry,keep);
    const moves=CHANNELS.map((_,c)=>{let m=null;
      for(let i=0;i<count;i++){const o=(i*N+c)*3,x=all[o],y=all[o+1],z=all[o+2];if(!x&&!y&&!z)continue;
        m??=new Float32Array(count*3);m[i*3]=B[0]*x+B[3]*y+B[6]*z;m[i*3+1]=B[1]*x+B[4]*y+B[7]*z;m[i*3+2]=B[2]*x+B[5]*y+B[8]*z;}
      return m;});
    at.setUsage(T.DynamicDrawUsage);
    const part={at,count,base:at.array.slice(0,count*3),moves};moved.push(part);if(last.some(Boolean))write(part);return part;
  }
  function write({at,count,base,moves}){
    const a=at.array,n=count*3;let started=false;
    for(let c=0;c<N;c++){const m=moves[c],w=shape[c];if(!m||!w)continue;
      if(started)for(let i=0;i<n;i++)a[i]+=m[i]*w;else for(let i=0;i<n;i++)a[i]=base[i]+m[i]*w;started=true;}
    if(!started)a.set(base);
    at.clearUpdateRanges();at.addUpdateRange(0,n);at.needsUpdate=true;
  }

  // An eyepatch lies on his right cheek and brow (x < 0) and does not give, so the skin under it stays down.
  const patched=meshes.some(m=>/^eyepatch/.test(`${m.name} ${m.parent?.name}`));
  const underPatch=(d,x,y)=>{if(patched&&y>-.36){const k=1-sstep(-.36,-.24,y)*(1-sstep(-.12,-.02,x));for(const c of ['smileR','brow','knit'])for(let j=0;j<3;j++)d[C[c]*3+j]*=k;}return d;};
  // The skin, cut.
  const skinRest=restOf(skin),at0=skin.geometry.attributes.position,q=V(),cut=cutMouth(skin.geometry,i=>planOf(q.fromBufferAttribute(at0,i),skinRest),lineAt);
  skin.geometry.dispose();skin.geometry=cut.geometry;
  follow(cut.geometry,skinRest,([x,y,z],i,d)=>underPatch(skinField(x,y,z,lineAt,cut.lower[i],d),x,y));
  // The drawn line stays on the upper lip; a copy of it goes down with the lower one, seen only while the mouth is open.
  const ajar=[];
  const child=(mesh,geometry,material,name)=>{const m=new T.Mesh(geometry,material);m.name=name;m.castShadow=false;m.receiveShadow=true;m.visible=false;mesh.add(m);ajar.push(m);return m;};
  for(const lip of lips){
    const rest=restOf(lip),low=lip.geometry.clone();
    follow(lip.geometry,rest,([x,y,z],i,d)=>skinField(x,y,z,lineAt,false,d));
    follow(low,rest,([x,,z],i,d)=>skinField(x,lineAt(Math.abs(x)),z,lineAt,true,d));
    child(lip,low,lip.material,'lower.inside');
  }
  const groove=meshes.find(m=>[m.name,m.parent?.name].includes('philtrum'));
  if(groove)follow(groove.geometry,restOf(groove),([x,y,z],i,d)=>skinField(x,y,z,lineAt,false,d));

  // Behind the cut: a pocket, its roof and floor meeting in the dark at the back, and a tongue lying on its floor.
  const inside=insideMouth(lineAt,lipZ,lips[0].material.isMeshToonMaterial?.5:.85),insideRest=restOf(skin),toMesh=insideRest.clone().invert(),place=inside.geometry.attributes.position,p=V();
  for(let i=0;i<place.count;i++){p.fromBufferAttribute(place,i).multiplyScalar(R);p.y+=middle;p.z+=hinge;p.applyMatrix4(toMesh);place.setXYZ(i,p.x,p.y,p.z);}
  inside.geometry.computeVertexNormals();
  const flesh=lips[0].material.clone();flesh.name='mouth_inside';flesh.vertexColors=true;flesh.side=T.DoubleSide;flesh.map=null;flesh.color?.set('#ffffff');
  const pocket=child(skin,inside.geometry,flesh,'mouth.inside');
  follow(inside.geometry,insideRest,(plan,i,d)=>inside.field(i,d),{sort:false});

  // Pupils widen across the eyeball, keeping to its surface.
  for(const m of meshes)if(/^pupil/.test(m.parent?.name)||/^pupil/.test(m.name)){
    const eye=meshes&&boneOf(root,/\.R$/.test(`${m.parent?.name}`)||/\.R$/.test(m.name)?'eye.R':'eye.L');if(!eye)continue;
    const g=m.geometry,rest=restOf(m);g.computeBoundingBox();
    const ball=V().setFromMatrixPosition(restOf(eye)),centre=g.boundingBox.getCenter(V()).applyMatrix4(rest),o=V(),to=V();
    follow(g,rest,([x,y,z],i,d)=>{d.fill(0);o.set(x*R,y*R+middle,z*R+hinge);const r=o.distanceTo(ball);
      to.copy(o).sub(centre);to.x*=1.75;to.z*=1.75;to.y*=1.08;to.add(centre).sub(ball).setLength(r+.0025*R).add(ball).sub(o).divideScalar(R);d.set([to.x,to.y,to.z],C.pupil*3);});
  }

  // Lids and ears hang from the head: a turn about the head's own axes (x to its left, y up, z forward).
  const headRest=new T.Quaternion().setFromRotationMatrix(restOf(head)),headBack=headRest.clone().invert(),e=new T.Euler(),t=new T.Quaternion();
  const hung=Object.fromEntries(['lid.L','lid.R','lid_lower.L','lid_lower.R','ear.L','ear.R'].map(n=>[n,boneOf(root,n)]).filter(([,b])=>b).map(([n,b])=>[n,{bone:b,rest:b.quaternion.clone()}])),before=new Map();

  return {
    root,skin,cuts:cut.cuts,R,pocket,channels:CHANNELS,
    /** Hair grown on the skin (cat-fur.js) goes with it: `geometry` is in the skin's own space, four corners a hair, `root` a corner's vertex to follow. */
    adopt(mesh,geometry){
      if(mesh!==skin||geometry.userData.face)return;geometry.userData.face=true;
      follow(geometry,skinRest,([x,y,z],i,d)=>underPatch(skinField(x,y,z,lineAt,y<lineAt(Math.abs(x)),d),x,y));
    },
    /** The face, as {channel: 0..1}; what is left out is at rest. Nothing is done if nothing changed. */
    set(want){
      let same=true;for(let c=0;c<N;c++){const w=want?.[CHANNELS[c]]??0;shape[c]=Math.abs(w)<.004?0:w;if(Math.abs(shape[c]-last[c])>.004||!shape[c]!==!last[c])same=false;}
      if(same)return false;
      for(const part of moved)if(part.moves.some((m,c)=>m&&shape[c]!==last[c]))write(part);
      last.set(shape);const open=shape[C.open]>.015;for(const m of ajar)m.visible=open;
      return true;
    },
    get shape(){return Object.fromEntries(CHANNELS.map((c,i)=>[c,last[i]]));},
    /** Put lids and ears back as the clip had them, before the mixer runs. */
    restore(){for(const [bone,was]of before)bone.quaternion.copy(was);before.clear();},
    /** After the mixer: `lid` closes (+) or widens (-) the eyes and `lower` lifts the lower lids, radians, less so in a blink;
     * `ears`: {L, R}: [forward, out, twist] radians each. */
    turn({lid=0,lower=0,ears=null}){
      const go=(name,x,y,z)=>{const h=hung[name];if(!h||!(x||y||z))return;before.set(h.bone,h.bone.quaternion.clone());
        // Turned in the head's frame: head⁻¹ · turn · head, on the parent's side.
        t.setFromEuler(e.set(x,y,z)).premultiply(headBack).multiply(headRest);h.bone.quaternion.premultiply(t);};
      for(const s of ['L','R']){
        const h=hung[`lid.${s}`],blink=h?Math.min(1,h.bone.quaternion.angleTo(h.rest)/.4):0;
        go(`lid.${s}`,lid*(1-blink),0,0);go(`lid_lower.${s}`,-lower*(1-blink),0,0);
        const ear=ears?.[s];if(ear)go(`ear.${s}`,ear[0],(s==='L'?1:-1)*(ear[2]??0),(s==='L'?-1:1)*ear[1]);
      }
    },
    dispose(){pocket.geometry.dispose();flesh.dispose();for(const m of ajar)m.geometry.dispose();},
  };
}

/** The pocket and tongue in the plan, with their colours (linear) and how each vertex moves. */
function insideMouth(lineAt,lipZ,shade){
  const COLS=20,ROWS=6,DEPTH=.52,pos=[],col=[],tri=[],kind=[],LIP=[.055,.018,.018],DEEP=[.035,.006,.009],ROOF=[.23,.05,.055];
  const mix=(a,b,k)=>a.map((v,i)=>v+(b[i]-v)*k);
  const sheet=floor=>{const first=pos.length/3;
    for(let r=0;r<=ROWS;r++)for(let c=0;c<=COLS;c++){
      const u=c/COLS*2-1,x0=u*XC*.985,ax=Math.abs(x0),k=r/ROWS,room=(1-u*u)*Math.sin(Math.PI*Math.min(1,k*1.15)*.5)*.055;
      pos.push(x0*(1-.25*k),lineAt(ax)+(floor?-1:1)*(room+.012),lipZ(ax)-.012-DEPTH*k*(1-.35*u*u));  // the rim is tucked behind the lip
      kind.push({floor,x0,k});
      col.push(...(r===0?LIP:mix(ROOF,DEEP,sstep(.1,.85,k))));}
    for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){const a=first+r*(COLS+1)+c,b=a+COLS+1;tri.push(a,b,a+1,a+1,b,b+1);}
    return first;};
  const roof=sheet(false),floor=sheet(true),end=ROWS*(COLS+1);
  for(let c=0;c<COLS;c++){const a=roof+end+c,b=floor+end+c;tri.push(a,b,a+1,a+1,b,b+1);}
  // Its sides: without them the roof and floor part at the corners and the far side of the world shows through.
  for(let r=0;r<ROWS;r++)for(const c of [0,COLS]){const a=roof+r*(COLS+1)+c,b=floor+r*(COLS+1)+c;tri.push(a,b,a+COLS+1,a+COLS+1,b,b+COLS+1);}
  // The tongue: a flat drop, its tip toward the lips, dished along the middle.
  const first=pos.length/3,RING=16,LEN=11,tipZ=lipZ(0)-.075,y0=lineAt(0)-.05;
  for(let r=0;r<=LEN;r++)for(let c=0;c<RING;c++){
    const k=r/LEN,a=c/RING*2*Math.PI,w=.112*Math.sqrt(Math.max(0,1-(1-Math.min(1,k*2.1))**2))*(1-.12*k),h=.03*Math.sqrt(Math.max(0,1-(1-Math.min(1,k*3))**2));
    const x=Math.cos(a)*w,top=Math.sin(a);pos.push(x,y0+top*h-(top>0?.014*Math.exp(-((x/.022)**2))*Math.min(1,k*3):0)-.02*k,tipZ-.4*k);kind.push({tongue:true,k});
    col.push(...mix([.62,.17,.17],[.16,.03,.035],sstep(.15,.9,k)));}
  for(let r=0;r<LEN;r++)for(let c=0;c<RING;c++){const a=first+r*RING+c,b=first+r*RING+(c+1)%RING;tri.push(a,a+RING,b,b,a+RING,b+RING);}
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));geometry.setAttribute('color',new T.Float32BufferAttribute(col.map(v=>v*shade),3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(pos.length/3*2),2));geometry.setIndex(tri);
  const plan=pos.slice();
  return {geometry,field(i,d){
    const {floor,tongue,x0,k}=kind[i],x=plan[i*3],y=plan[i*3+1],z=plan[i*3+2];
    if(tongue){
      const w=.9*(1-.25*k),qy=y-HINGE_Y;d.fill(0);
      d.set([0,w*(qy*(Math.cos(JAW)-1)-z*Math.sin(JAW)),w*(z*(Math.cos(JAW)-1)+qy*Math.sin(JAW))],C.open*3);
      const tip=1-sstep(0,.55,k);d.set([0,.085*tip,.02*tip],C.tongue*3);d.set([-.25*x,0,-.02],C.round*3);return;}
    // The rim goes exactly where the lip above or below it goes; deeper in, less of what the lips do to each other.
    skinField(x0,lineAt(Math.abs(x0)),lipZ(Math.abs(x0)),lineAt,floor,d);
    if(k)for(let c=0;c<N;c++)if(c!==C.open)for(let j=0;j<3;j++)d[c*3+j]*=1-.6*k;
    if(k&&floor)for(let j=0;j<3;j++)d[C.open*3+j]*=1-.35*k;
  }};
}
