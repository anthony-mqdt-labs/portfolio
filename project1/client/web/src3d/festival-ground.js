/** What many feet leave: trodden snow along the festival's ways, paw prints beside them, skate marks on the rink. One flat
 * transparent mesh lying on the ground, lit like the snow under it. Offsets in metres from the spot; scene coordinates out.
 */
import * as T from '../vendor/three.module.min.js';
import {toonMaterial} from './style.js';
import {hash} from './festival-pen.js';

const cell=(i,j)=>hash(i*57.3+j*113.9+9);
function noise(x,y){const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j,a=u*u*(3-2*u),b=v*v*(3-2*v);return (cell(i,j)*(1-a)+cell(i+1,j)*a)*(1-b)+(cell(i,j+1)*(1-a)+cell(i+1,j+1)*a)*b;}
const smooth=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
function toLine(line,x,y){let best=Infinity;for(let i=1;i<line.length;i++){const [ax,ay]=line[i-1],[bx,by]=line[i],dx=bx-ax,dy=by-ay,t=Math.min(1,Math.max(0,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy)));best=Math.min(best,Math.hypot(x-ax-dx*t,y-ay-dy*t));}return best;}

/** `ways`: [{line:[[x,y],...], half}]; `ring`: {inner,outer} round the fire; `rink`: {centre,radii,z}; `floor(x,y)` takes map coordinates. */
export function buildGround({spot:[sx,sy],ways,ring,rink,floor}){
  const pos=[],col=[],tint=new T.Color();
  const vertex=(x,y,lift,alpha)=>{pos.push(sx+x,floor(sx+x,sy+y)+lift,-(sy+y));col.push(tint.r,tint.g,tint.b,alpha);};
  // Trodden snow: greyer where more feet pass, ragged at the edges.
  const trod=(x,y)=>{let a=smooth(ring.outer+1.5,ring.outer-3,Math.hypot(x,y))*smooth(ring.inner-1,ring.inner+1,Math.hypot(x,y))*.75;
    for(const {line,half} of ways)a=Math.max(a,1-smooth(half*.55,half*1.35,toLine(line,x,y)+(noise(x*.9,y*.9)-.5)*1.2));
    return a*(.1+.32*noise(x*1.7+40,y*1.7)+.16*noise(x*.35,y*.35+7));};
  const all=ways.flatMap(w=>w.line),box=k=>[Math.min(-ring.outer,...all.map(p=>p[k]))-4,Math.max(ring.outer,...all.map(p=>p[k]))+4],[x0,x1]=box(0),[y0,y1]=box(1),s=.7;
  tint.set('#7c8797');const seen=new Map(),at=(i,j)=>{const k=i*4096+j;if(!seen.has(k))seen.set(k,trod(x0+i*s,y0+j*s));return seen.get(k);};
  for(let i=0;i*s<x1-x0;i++)for(let j=0;j*s<y1-y0;j++){const a=[at(i,j),at(i+1,j),at(i,j+1),at(i+1,j+1)];if(Math.max(...a)<.01)continue;
    for(const [u,v] of [[0,0],[1,0],[0,1],[0,1],[1,0],[1,1]])vertex(x0+(i+u)*s,y0+(j+v)*s,.03,a[u+2*v]);}
  // Paw prints: cats going both ways along each way.
  const pad=(x,y,r,n,alpha)=>{for(let k=0;k<n;k++){const a=k/n*Math.PI*2,b=(k+1)/n*Math.PI*2;vertex(x,y,.04,alpha);vertex(x+Math.cos(a)*r,y+Math.sin(a)*r,.04,alpha*.8);vertex(x+Math.cos(b)*r,y+Math.sin(b)*r,.04,alpha*.8);}};
  tint.set('#5b6678');let seed=0;
  for(const {line,half} of ways)for(let walker=0;walker<4;walker++){
    const side=(hash(++seed*3.7)-.5)*half*1.5,way=walker%2?1:-1;let step=0,left=hash(seed)*.4;
    for(let i=1;i<line.length;i++){const [ax,ay]=line[i-1],[bx,by]=line[i],L=Math.hypot(bx-ax,by-ay),ux=(bx-ax)/L,uy=(by-ay)/L;
      for(;left<L;left+=.46){const off=side+Math.sin(left*.35+seed)*.35+(step++%2?.14:-.14),x=ax+ux*left-uy*off,y=ay+uy*left+ux*off,fx=ux*way,fy=uy*way;
        pad(x,y,.075,6,.42);for(const k of [-1.5,-.5,.5,1.5]){const f=.115-Math.abs(k)*.018,l=k*.05;pad(x+fx*f-fy*l,y+fy*f+fx*l,.027,4,.42);}}
      left-=L;}
  }
  // Skate marks: long pale arcs round the rink, and figures of eight near its middle.
  tint.set('#eef6ff');const {centre:[cx,cy],radii:[rx,ry]}=rink;
  const ribbon=(f,n,w,alpha)=>{let p=f(0);for(let k=1;k<=n;k++){const q=f(k/n),dx=q[0]-p[0],dy=q[1]-p[1],L=Math.hypot(dx,dy)||1,nx=-dy/L*w,ny=dx/L*w,fade=t=>alpha*Math.sin(Math.PI*t),a=fade((k-1)/n),b=fade(k/n);
    for(const [v,e,g] of [[p,1,a],[p,-1,a],[q,1,b],[q,1,b],[p,-1,a],[q,-1,b]])vertex(v[0]+nx*e,v[1]+ny*e,.03,g);p=q;}};
  for(let i=0;i<170;i++){const r=.3+hash(i+300)*.62,a0=hash(i+500)*6.283,turn=.25+hash(i+700)*.8,drift=(hash(i+900)-.5)*.08;ribbon(t=>{const a=a0+turn*t,k=r+drift*t;return [cx+Math.cos(a)*rx*k,cy+Math.sin(a)*ry*k];},26,.022+hash(i+20)*.02,.3+hash(i+40)*.3);}
  for(let i=0;i<14;i++){const ox=cx+(hash(i+61)-.5)*rx*1.1,oy=cy+(hash(i+83)-.5)*ry*1.1,r=1.6+hash(i+5)*2.4,q=hash(i+9)*3;ribbon(t=>{const a=t*Math.PI*2,x=Math.sin(a)*r,y=Math.sin(2*a)*r*.5;return [ox+x*Math.cos(q)-y*Math.sin(q),oy+x*Math.sin(q)+y*Math.cos(q)];},48,.028,.6);}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(col,4));
  g.setAttribute('normal',new T.Float32BufferAttribute(new Float32Array(pos.length).map((_,i)=>i%3===1?1:0),3));
  const mesh=new T.Mesh(g,toonMaterial({vertexColors:true,transparent:true,depthWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2}));
  mesh.name='festival_ground';mesh.receiveShadow=true;mesh.renderOrder=1;return mesh;
}
