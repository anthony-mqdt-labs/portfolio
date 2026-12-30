/** The journal's hand, in a worker: the page's own thread is busy unpacking the valley, and a hand that stutters is not a
 * hand. Pencils the strokes of art/loading/journal-valley-strokes-v1.bin (tools/trace_loading_valley.py) in order, then lays the
 * colour over them wash by wash, as far as the loading has come, and says when it is done. Two canvases: the pencil, and
 * the paint, which the page multiplies over the paper so the lines show through. Started by scene.html before the rest. */
const PACE=1/14,CREEP=1/50,FINISH=1/3,SCALE=1.5; // whole pictures a second: at most, at least, once the valley is ready; pixels to a picture pixel
const DRAWN=.58,PAINT_FROM=.52; // of the whole: when the last line is down, and when the first wash goes on
const W=1334,H=556;
let to=0,hurry=false;

onmessage=async({data})=>{
  if(data.to!=null){to=Math.max(to,data.to);hurry||=!!data.hurry;return;}
  try{
    const get=async url=>{const reply=await fetch(url);if(!reply.ok)throw new Error(`${reply.status} ${url}`);return reply;};
    const colour=get(data.paint).then(r=>r.blob()).then(createImageBitmap);colour.catch(()=>{});
    const {strokes,washes}=read(await (await get(data.strokes)).arrayBuffer());
    await draw(data.pencil,data.wash,strokes,washes,colour,data.still);postMessage({done:true});
  }catch(error){postMessage({failed:error.message});}
};

function read(buffer){
  const view=new DataView(buffer);if(view.getUint32(0)!==0x54534b31)throw new Error('not a stroke file');
  const strokes=[],washes=[];let at=8;
  for(let i=0,n=view.getUint32(4,true);i<n;i++){
    const count=view.getUint8(at),weight=view.getUint8(at+1)/255,p=new Float32Array(count*2);at+=2;
    for(let j=0;j<count*2;j++,at+=2)p[j]=view.getUint16(at,true);
    strokes.push({p,weight});
  }
  for(let i=0,n=view.getUint32(at,true);i<n;i++)washes.push(Array.from({length:5},(_,j)=>view.getUint16(at+4+i*10+j*2,true)));
  return {strokes,washes};
}

/** Graphite catches the paper's tooth: the pencil's colour is a tile of grain. */
function graphite(ctx){
  const tile=new OffscreenCanvas(128,128),t=tile.getContext('2d'),image=t.createImageData(128,128);
  for(let i=0;i<image.data.length;i+=4){const g=Math.random();image.data.set([62,60,56,g<.16?40:120+135*g],i);}
  t.putImageData(image,0,0);return ctx.createPattern(tile,'repeat');
}

/** The mark of a loaded brush: a soft blot with an uneven rim. A few, so no two neighbours match. */
function blots(){
  return Array.from({length:6},()=>{
    const c=new OffscreenCanvas(128,128),x=c.getContext('2d');
    for(let i=0;i<26;i++){
      const a=Math.random()*7,d=Math.random()*30,r=16+Math.random()*18,cx=64+Math.cos(a)*d,cy=64+Math.sin(a)*d,g=x.createRadialGradient(cx,cy,r*.35,cx,cy,r);
      g.addColorStop(0,'rgba(0,0,0,.3)');g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(0,0,128,128);
    }
    return c;
  });
}

async function draw(pencil,wash,strokes,washes,colour,still){
  for(const c of [pencil,wash]){c.width=W*SCALE;c.height=H*SCALE;}
  const ctx=pencil.getContext('2d'),wet=wash.getContext('2d');ctx.scale(SCALE,SCALE);wet.scale(SCALE,SCALE);ctx.strokeStyle=graphite(ctx);ctx.lineCap='round';
  // How far along each stroke's start lies: by the points it has, plus the lift of the pencil between strokes.
  let total=0;for(const s of strokes){s.at=total;total+=s.p.length/2+1;}
  let area=0;const laid=washes.map(([x0,y0,x1,y1,r])=>{const n=Math.max(1,Math.ceil(Math.hypot(x1-x0,y1-y0)/(r*.4))),w={x0,y0,x1,y1,r,n,at:area};area+=n+2;return w;});
  let paint=null;colour.then(b=>{paint=b;},()=>{paint=false;});
  const marks=blots(),dab=new OffscreenCanvas(160,160),d=dab.getContext('2d');
  /** One short piece of a stroke: pressed in the middle, light where the pencil lands and leaves. */
  const piece=({p,weight},k)=>{
    const n=p.length/2,press=Math.sin(Math.PI*(k+.5)/(n-1))*.6+.4;
    ctx.globalAlpha=Math.min(1,(.18+.8*weight)*press);ctx.lineWidth=.55+1.15*weight*press;
    ctx.beginPath();ctx.moveTo(p[k*2],p[k*2+1]);ctx.lineTo(p[k*2+2],p[k*2+3]);ctx.stroke();
  };
  /** One touch of the brush: the finished colour, let through a blot. */
  const touch=({x0,y0,x1,y1,r,n},k)=>{
    const u=k/n,x=x0+(x1-x0)*u,y=y0+(y1-y0)*u,R=r*1.55,ix=paint.width/W,iy=paint.height/H;
    d.globalCompositeOperation='copy';d.save();d.translate(80,80);d.rotate(Math.random()*7);d.drawImage(marks[Math.random()*marks.length|0],-80,-80,160,160);d.restore();
    d.globalCompositeOperation='source-in';d.drawImage(paint,(x-R)*ix,(y-R)*iy,2*R*ix,2*R*iy,0,0,160,160);
    wet.globalAlpha=.55;wet.drawImage(dab,x-R,y-R,2*R,2*R);
  };
  let i=0,j=0,a=0,b=0,done=0,dry=0,last=performance.now();
  await new Promise(finish=>{
    const frame=now=>{
      const dt=Math.min(.1,(now-last)/1000);last=now;
      done=still?1:Math.min(1,done+dt*(hurry?FINISH:Math.max(CREEP,Math.min(PACE,(to-done)*.9))));
      const line=done/DRAWN*total,brush=(done-PAINT_FROM)/(1-PAINT_FROM)*area;
      while(i<strokes.length&&strokes[i].at+j<line){if(j+1<strokes[i].p.length/2)piece(strokes[i],j++);else{i++;j=0;}}
      if(paint&&!still)while(a<laid.length&&laid[a].at+b<brush){if(b<=laid[a].n)touch(laid[a],b++);else{a++;b=0;}}
      // The last of it dries: whatever the brush left thin comes up to its full colour.
      if(paint&&i>=strokes.length&&(still||a>=laid.length)){dry=still?1:Math.min(1,dry+dt/1.4);wet.globalAlpha=still?1:Math.min(1,dt*3.5);wet.drawImage(paint,0,0,W,H);}
      if(dry<1&&paint!==false||i<strokes.length)requestAnimationFrame(frame);else{if(paint){wet.globalAlpha=1;wet.drawImage(paint,0,0,W,H);}requestAnimationFrame(()=>requestAnimationFrame(finish));}
    };
    requestAnimationFrame(frame);
  });
  if(paint===false)throw new Error('no colour');
}
