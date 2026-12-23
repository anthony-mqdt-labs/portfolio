/** What stands along the Ghost Run: the start board, the finish arch and its chequered line, flags down the last stretch,
 * hay bales round the outside of the corners and split logs to grind beside the straights. Presentation, and the rails the
 * rules read. Two draw calls for all of it, and one for each board's words.
 */
import * as T from '../vendor/three.module.min.js';
import {toonMaterial} from './style.js';
import {createPens,joinSet,WOOD,DARK,RED,BLUE,GOLD,CREAM,GREEN} from './festival-pen.js';

const BEND=5,BALE_M=1.5,STRAW='#d9b95c',TWINE='#a8552d';
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
/** Is there room for something of radius r at (x, y) among the trunks? */
// The trunks go in a grid of CELL metres, searched as far as the widest of them reaches: the same answer as trying every one.
const CELL=16;
export const clearOf=trunks=>{
  const size=t=>t.profile?.[0]?t.profile[0][1]*(t.scale??1):t.radius??1,widest=Math.max(0,...trunks.map(size)),cells=new Map(),key=(i,j)=>(i+32768)*65536+j+32768;
  for(const t of trunks){const k=key(Math.floor(t.x/CELL),Math.floor(t.y/CELL));if(!cells.has(k))cells.set(k,[]);cells.get(k).push(t);}
  return (x,y,r)=>{
    const reach=r+widest;
    for(let i=Math.floor((x-reach)/CELL);i<=Math.floor((x+reach)/CELL);i++)for(let j=Math.floor((y-reach)/CELL);j<=Math.floor((y+reach)/CELL);j++)
      for(const t of cells.get(key(i,j))??[]){const d=r+size(t);if(Math.abs(t.x-x)<d&&Math.abs(t.y-y)<d&&Math.hypot(t.x-x,t.y-y)<d)return false;}
    return true;
  };
};

/** The plan, engine-neutral: {rails: [{kind, id, points}], bales: [[x, y, heading]], flags}. */
export function planCourse(line,config,height,clear=()=>true,half=1.7){
  const rails=config.rails.map(({from_m,to_m,o,h},i)=>{
    const points=[];for(let s=from_m;s<=to_m+1e-6;s+=3){const p=line.at(s,o);points.push([p.x,p.y,height(line.at(s,Math.sign(o)*(half-.2)).x,line.at(s,Math.sign(o)*(half-.2)).y)+h]);}
    return {kind:'edge',id:`race_rail${i}`,points};
  });
  // Bales on the outside of every corner tighter than config.bales.bend, where a run wide would leave the tread.
  const bales=[];
  for(let s=config.start_m+20;s<config.finish_m-15;s+=BALE_M*1.12){
    const bend=wrap(line.at(s+BEND).heading-line.at(s-BEND).heading)/(2*BEND);if(Math.abs(bend)<config.bales.bend)continue;
    const o=-Math.sign(bend)*(half+config.bales.off_m),p=line.at(s,o);
    if(clear(p.x,p.y,.8)&&!config.rails.some(r=>s>r.from_m-4&&s<r.to_m+4&&Math.sign(r.o)===Math.sign(o)))bales.push([p.x,p.y,p.heading]);
  }
  return {rails,bales};
}

function board(text,sub,w,h,ink='#26291f',paper=CREAM){
  const c=document.createElement('canvas');c.width=1024;c.height=Math.round(1024*h/w);const g=c.getContext('2d');
  g.fillStyle=paper;g.fillRect(0,0,c.width,c.height);g.strokeStyle=ink;g.lineWidth=14;g.strokeRect(16,16,c.width-32,c.height-32);
  g.fillStyle=ink;g.textAlign='center';g.textBaseline='middle';
  g.font=`700 ${c.height*(sub?.46:.6)}px "Avenir Next","Gill Sans",sans-serif`;g.fillText(text,512,c.height*(sub?.4:.53),940);
  if(sub){g.font=`italic 500 ${c.height*.19}px "Avenir Next","Gill Sans",sans-serif`;g.fillText(sub,512,c.height*.77,900);}
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return new T.Mesh(new T.PlaneGeometry(w,h),toonMaterial({map,side:T.DoubleSide}));
}

/** `height` is the tread a rider stands on, `ground` the land beside it, `trunks` collision.js's. */
export function buildRaceCourse(line,config,height,ground,trunks=[]){
  const group=new T.Group();group.name='ghost_run';const clear=clearOf(trunks),plan=planCourse(line,config,height,clear);
  const {pen,sets}=createPens([],{solid:[],cloth:[]});
  const box=new T.BoxGeometry(1,1,1),post=new T.CylinderGeometry(.09,.11,1,8),log=new T.CylinderGeometry(.11,.11,1,8),tri=new T.ConeGeometry(.17,.34,3,1);
  const put=(x,y,z,heading,hang=1)=>pen({at:[x,z,-y],yaw:heading+Math.PI/2,hang});
  const yaw=heading=>heading-Math.PI/2; // a board's face toward the rider coming at it

  const gate=(s,w,top,text,sub,tint)=>{
    const c=line.at(s),z=height(c.x,c.y),p=put(c.x,c.y,z,c.heading);
    for(const side of [-1,1]){const e=line.at(s,side*w/2),foot=Math.min(ground(e.x,e.y),z)-z-.3;
      p('solid',post,WOOD,[side*w/2,(top+foot)/2,0],[0,0,0],[1.6,top-foot,1.6]);
      for(let k=0;k<4;k++)p('solid',post,k%2?CREAM:tint,[side*w/2,.35+k*.35,0],[0,0,0],[1.75,.35,1.75]);}
    p('solid',box,DARK,[0,top+.02,0],[0,0,0],[w+.7,.16,.2]);
    const b=board(text,sub,w-.5,.95);b.position.set(c.x,z+top-.58,-c.y);b.rotation.y=yaw(c.heading);group.add(b);
    const back=b.clone();back.rotation.y+=Math.PI;back.position.x-=Math.cos(c.heading)*-.03;back.position.z-=Math.sin(c.heading)*.03;group.add(back);
    return {c,z,p};
  };
  gate(config.start_m+3,4.8,3.5,'GHOST RUN','Race your best time. It is only a replay.',BLUE);
  const end=gate(config.finish_m,5.2,3.7,'FINISH',null,RED);
  // The chequered line, two rows, a finger above the tread and following its bank.
  for(let i=0;i<12;i++)for(let j=0;j<2;j++){const o=(i-5.5)*.28,q=line.at(config.finish_m+(j-.5)*.28,o);
    
    // +x is the tile's left: it lies with the tread's bank and fall, just proud of the drawn surface.
    const l=line.at(config.finish_m,o+.5),r=line.at(config.finish_m,o-.5),n=line.at(config.finish_m+1,o),b=line.at(config.finish_m-1,o);
    put(q.x,q.y,height(q.x,q.y),q.heading)('solid',box,(i+j)%2?'#1d1f19':'#f4f1e4',[0,.05,0],[Math.atan((height(b.x,b.y)-height(n.x,n.y))/2),0,Math.atan(height(l.x,l.y)-height(r.x,r.y))],[.285,.05,.285]);}
  // Flags on a sagging line down both sides of the run-in.
  const TINTS=[RED,GOLD,BLUE,GREEN,CREAM];
  for(const side of [-1,1])for(let s=config.finish_m-36;s<config.finish_m-1;s+=9){
    const ends=[s,Math.min(config.finish_m,s+9)].map((t,k)=>{const q=line.at(t,side*(k&&s+9>=config.finish_m?2.6:2.5));return {...q,z:ground(q.x,q.y)+2.5};});
    const [a,b]=ends;if(!clear(a.x,a.y,.2))continue;
    put(a.x,a.y,a.z-2.5,a.heading)('solid',post,WOOD,[0,1.15,0],[0,0,0],[.7,2.9,.7]);
    for(let k=1;k<14;k++){const u=k/14,x=a.x+(b.x-a.x)*u,y=a.y+(b.y-a.y)*u,z=a.z+(b.z-a.z)*u-1.6*u*(1-u);
      put(x,y,z,a.heading+Math.PI/2)('solid',tri,TINTS[k%5],[0,-.17,0],[Math.PI,0,0],[1,1,.12]);}
  }
  for(const [x,y,h] of plan.bales){const z=ground(x,y),p=put(x,y,z,h);
    p('solid',box,STRAW,[0,.36,0],[0,0,0],[.8,.78,BALE_M]);for(const e of [-.4,.4])p('solid',box,TWINE,[0,.36,e],[0,0,0],[.82,.8,.04]);}
  for(const r of plan.rails)r.points.forEach((a,k)=>{
    const floor=ground(a[0],a[1]);if(k%2===0)put(a[0],a[1],floor,0)('solid',post,DARK,[0,(a[2]-floor)/2-.15,0],[0,0,0],[.9,Math.max(.1,a[2]-floor+.2),.9]);
    const b=r.points[k+1];if(!b)return;
    const d=new T.Vector3(b[0]-a[0],b[2]-a[2],-(b[1]-a[1])),L=d.length(),yawed=Math.atan2(d.x,d.z),pitch=Math.acos(d.y/L);
    pen({at:[(a[0]+b[0])/2,(a[2]+b[2])/2-.11,-(a[1]+b[1])/2],yaw:0})('solid',log,'#c98f55',[0,0,0],[pitch,yawed,0],[1,L+.05,1]);
  });
  const mesh=new T.Mesh(joinSet(sets.solid),toonMaterial({vertexColors:true}));mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
  return {group,rails:plan.rails,bales:plan.bales};
}
