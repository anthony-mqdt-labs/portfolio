/** Hunting fish: one rule, no score. Moving fast under water, a fish within reach of his mouth is his; he carries it
 * up, and a while after his head is out he has eaten it. World metres, z up.
 *
 * `fish`: any iterable of {p:[x,y,z], size (m, nose to tail), gone?}. The rule never moves a fish: it marks it `gone`
 * for BACK_S (its shoal lets another take the place) and its owner stops drawing it.
 * Events go to `onEvent({event, ...})`: 'fish_caught' {size, big, at}, 'fish_surfaced' {size, big}, 'fish_eaten' {size}. */
export const HUNT={fast_mps:2.4,reach_m:.7,see_m:8,cone:.55,pull_mps:1.5,big_m:.62,eat_s:4,back_s:75};
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],len=a=>Math.hypot(a[0],a[1],a[2]);
export function createHunt({rules=HUNT,onEvent=()=>{}}={}){
  let caught=null,last=null;
  /** The fish he is most nearly going for from `p` along `dir`: {fish, d, pull:[x,y,z]} or null. `pull` (m/s) is a gentle
   * correction toward it, across his path only: it steers him and never speeds him up. */
  function nearest(fish,p,dir){
    if(caught)return null;
    const n=len(dir)||1,u=dir.map(k=>k/n);let best=null,score=Infinity,to=null;
    for(const f of fish){
      if(f.gone>0)continue;const a=sub(f.p,p),d=len(a);if(d>rules.see_m||d<1e-6)continue;
      const c=dot(a,u)/d;if(c<rules.cone)continue;
      const v=d*(1+3*(1-c));if(v<score){score=v;best=f;to=a;}
    }
    if(!best)return null;
    const d=len(to),along=dot(to,u),side=to.map((k,i)=>k-u[i]*along),s=len(side),k=s>1e-6?rules.pull_mps*Math.min(1,s)*(1-.6*d/rules.see_m)/s:0;
    return {fish:best,d,pull:side.map(q=>q*k)};
  }
  /** One step. `mouth`: his mouth now, `v`: his velocity, `under`: his head is under. Returns the fish just taken, or null. */
  function step(dt,fish,{mouth,v,under}){
    const from=last??mouth;last=[...mouth];
    if(caught){
      caught.t+=dt;
      if(!under&&!caught.out){caught.out=true;caught.t=0;onEvent({event:'fish_surfaced',size:caught.size,big:caught.big});}
      if(caught.out&&caught.t>=rules.eat_s){const {size}=caught;caught=null;onEvent({event:'fish_eaten',size});}
      return null;
    }
    if(!under||len(v)<rules.fast_mps)return null;
    // The whole way since the last step: a plunge covers half a metre a frame. A jump (a placed body) counts from here.
    const path=sub(mouth,from),n=len(path)>4?0:dot(path,path);let best=null,close=Infinity;
    for(const f of fish){
      if(f.gone>0)continue;
      const a=sub(f.p,from),k=n?Math.max(0,Math.min(1,dot(a,path)/n)):1,q=n?[a[0]-path[0]*k,a[1]-path[1]*k,a[2]-path[2]*k]:sub(f.p,mouth),d=len(q)-f.size*.3;
      if(d<rules.reach_m&&d<close){close=d;best=f;}
    }
    return best&&take(best);
  }
  /** Take this fish now. */
  function take(f){
    if(caught)return null;
    caught={fish:f,size:f.size,big:f.size>=rules.big_m,t:0,out:false};f.gone=rules.back_s;
    onEvent({event:'fish_caught',size:f.size,big:caught.big,at:[...f.p]});return f;
  }
  return {nearest,step,take,
    /** What he carries: {fish, size, big, t, out} or null. `struggle` 0..1: how hard it fights just now. */
    get caught(){return caught;},
    get struggle(){if(!caught)return 0;const beat=Math.max(0,Math.sin(caught.t*(caught.big?2.1:3.4)))**2;return beat*(caught.big?1:.45)*Math.exp(-caught.t*(caught.big?.09:.5));},
    /** Let go, without eating it. */
    drop(){caught=null;}};
}
