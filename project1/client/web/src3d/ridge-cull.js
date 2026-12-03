/** Ridge culling: is a point hidden from the eye by the terrain between them? (2026-11-23, the human: "we never render
 * what can not be immediately seen. that changes between walking, paragliding and camera mode. walking/player mode
 * can be aggressive with culling".)
 * A sight line is marched over the height grid (nearest sample, every 1.5 grid cells); it is blocked where the ground
 * stands above it. Cautious mode (flight, camera) needs the ground CAUTIOUS_M above the line, so a grid sample that
 * overstates a crest never hides what can be seen; aggressive mode (on foot) hides on contact.
 * Three.js coordinates: x east, y up, z = -north.
 */
const CAUTIOUS_M=12;
// Short runs recover the block skip sooner after a crossing or a near crest.
const BLOCK_SHIFT=6,BLOCK_SIZE=1<<BLOCK_SHIFT,RUN_SAMPLES=8;
const WALK_REACH_M=192,WALK_BLOCK_SHIFT=3;
export function createRidgeCull(grid,walkingGrid=null){
  const {values,resolution:n,quad,offsetX,offsetY}=grid;
  const columns=Math.ceil(n/BLOCK_SIZE),maxima=new Float64Array(columns*columns).fill(-Infinity);
  let top=-Infinity;
  for(let r=0;r<n;r++){
    const row=r*n,blockRow=(r>>BLOCK_SHIFT)*columns;
    for(let c=0;c<n;c++){
      const height=values[row+c],index=blockRow+(c>>BLOCK_SHIFT);
      if(height>maxima[index])maxima[index]=height;
      if(height>top)top=height;
    }
  }
  const step=quad*1.5,skip=Math.ceil(64/step);
  /** True when the terrain hides the point (x, y, z) from the eye. The first and last 64 m of the line are skipped. */
  function hidden(eye,x,y,z,aggressive=false){
    const margin=aggressive?0:CAUTIOUS_M,ex=eye.x,en=-eye.z,dx=x-ex,dn=-z-en,dy=y-eye.y,d=Math.hypot(dx,dn);
    if(d<step*4)return false;
    const steps=Math.ceil(d/step),end=steps-skip;
    let s=skip;
    while(s<=end){
      const t=s/steps,ray=eye.y+dy*t+margin;
      if(ray>top)return false;
      const c=Math.round((ex+dx*t-offsetX)/quad),r=Math.round((en+dn*t-offsetY)/quad);
      const last=Math.min(s+RUN_SAMPLES-1,end);
      if(c>=0&&r>=0&&c<n&&r<n){
        if(values[r*n+c]>ray)return true;
        const blockX=c>>BLOCK_SHIFT,blockY=r>>BLOCK_SHIFT,blockMax=maxima[blockY*columns+blockX];
        if(last>s&&ray>=blockMax){
          const lastT=last/steps,lastRay=eye.y+dy*lastT+margin;
          const lastC=Math.round((ex+dx*lastT-offsetX)/quad),lastR=Math.round((en+dn*lastT-offsetY)/quad);
          // The rounded cell coordinates and ray height are monotone. If
          // both ends clear one block, all intervening samples clear it too.
          if((lastC>>BLOCK_SHIFT)===blockX&&(lastR>>BLOCK_SHIFT)===blockY&&lastRay>=blockMax){
            if(lastRay>top)return false;
            s=last+1;
            continue;
          }
        }
      }
      // An inconclusive bound keeps the original sample positions and order.
      for(s++;s<=last;s++){
        const t=s/steps,ray=eye.y+dy*t+margin;
        if(ray>top)return false;
        const c=Math.round((ex+dx*t-offsetX)/quad),r=Math.round((en+dn*t-offsetY)/quad);
        if(c>=0&&r>=0&&c<n&&r<n&&values[r*n+c]>ray)return true;
      }
    }
    return false;
  }
  if(!walkingGrid)return {hidden};
  // A sample interpolates between the vertices of one terrain face. The
  // highest of the block's vertices (including its outer row/column) bounds
  // all of those samples. Keep the same marcher for custom sample providers.
  const {values:nearValues,resolution:nearN,quad:nearStep,offsetX:nearX,offsetY:nearY}=walkingGrid;
  const walkSpan=1<<WALK_BLOCK_SHIFT,walkColumns=Math.ceil(nearN/walkSpan);
  const nearMax=nearValues&&new Float32Array(walkColumns*walkColumns);
  if(nearMax){
    for(let row=0;row<walkColumns;row++)for(let col=0;col<walkColumns;col++){
      let height=-Infinity;
      for(let r=row*walkSpan;r<=Math.min((row+1)*walkSpan,nearN-1);r++)
        for(let c=col*walkSpan;c<=Math.min((col+1)*walkSpan,nearN-1);c++)height=Math.max(height,nearValues[r*nearN+c]);
      nearMax[row*walkColumns+col]=height;
    }
  }
  let lastRow=Infinity,lastCol=Infinity,neighbourhoodTop=-Infinity;
  function nearEyeTop(eye){
    const span=walkSpan*nearStep,col=Math.floor((eye.x-nearX)/span),row=Math.floor((-eye.z-nearY)/span);
    if(lastCol!==col||lastRow!==row){
      lastCol=col;lastRow=row;neighbourhoodTop=-Infinity;
      const reach=Math.ceil((WALK_REACH_M+nearStep*.5)/span);
      for(let r=Math.max(0,row-reach);r<=Math.min(walkColumns-1,row+reach);r++)
        for(let c=Math.max(0,col-reach);c<=Math.min(walkColumns-1,col+reach);c++)
          neighbourhoodTop=Math.max(neighbourhoodTop,nearMax[r*walkColumns+c]);
    }
    return neighbourhoodTop;
  }
  function blockedNear(eye,x,y,z,radius){
    const dx=x-eye.x,dz=z-eye.z,dy=y-eye.y,d=Math.hypot(dx,dz);
    // The coarse ray covers the long run. Bound the extra work to the local
    // terrain where the old coarse ray skips the first 64 m.
    const step=walkingGrid.quad,limit=Math.min(d-radius-2*step,WALK_REACH_M);
    if(limit<2*step)return false;
    const lowest=eye.y+dy*(dy>=0?2*step:limit)/d+2;
    if(nearMax&&lowest>=nearEyeTop(eye)+1e-6)return false;
    for(let distance=2*step;distance<=limit;distance+=step){
      const t=distance/d,ground=walkingGrid.sample(eye.x+dx*t,-eye.z-dz*t);
      if(ground!==null&&ground>eye.y+dy*t+2)return true;
    }
    return false;
  }
  /** In walking view finer terrain close to the eye can hide a whole batch.
   * Require the elevated centre and both lateral traces to be obstructed. */
  function hiddenWalking(eye,centre,radius){
    const dx=centre.x-eye.x,dz=centre.z-eye.z,d=Math.hypot(dx,dz);
    const y=centre.y+radius;
    if(hidden(eye,centre.x,y,centre.z,true))return true;
    if(!blockedNear(eye,centre.x,y,centre.z,radius))return false;
    const sx=dz/d*radius,sz=-dx/d*radius;
    return blockedNear(eye,centre.x+sx,y,centre.z+sz,radius)&&blockedNear(eye,centre.x-sx,y,centre.z-sz,radius);
  }
  return {hidden,hiddenWalking};
}
