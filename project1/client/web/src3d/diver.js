/** The diver's body: bone turns laid over the prone swimming clip, for a head-first dive, the plunge after it, and swimming
 * under water. Aims are in the body's own frame (+z toward the head, +y his back, +x his left), so they hold at any pitch.
 * For tag-moves.js createBoneLayer(model, model). */
const mix=(a,b,k)=>a.map((v,i)=>v+(b[i]-v)*k),mirror=v=>[-v[0],v[1],v[2]],clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const ease=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
/** How he points along his way: 0 level, PI/2 straight down, -PI/2 straight up. `v` = {vx, vy, vz}. */
export function pathPitch({vx=0,vy=0,vz=0}){const flat=Math.hypot(vx,vy),speed=Math.hypot(flat,vz);return speed<1e-6?0:Math.atan2(-vz,flat)*ease(.15,.9,speed);}
/** `phase`: 'air', 'plunge', 'swim' or 'hover'; `speed` m/s; `t` s; `w` 0..1 how much of it shows; `turn` rad/s, + to his left.
 * `stroke`: the phase of his swimming, rad, kept by the caller so that a change of speed does not jump it. */
export function diverTurns({phase,speed=0,t=0,w=1,turn=0,stroke=t*6,struggle=0}){
  const plunge=phase==='plunge',air=phase==='air',still=phase==='hover';
  // Long and narrow while fast; as the water stops him his paws open and he flares.
  const long=air?1:plunge?ease(4.5,11,speed):0,flare=plunge?(1-long)*ease(2.5,5,speed):0,swim=air||plunge?(1-long)*(1-flare):1;
  const s=Math.sin(stroke),c=Math.cos(stroke),bones={},put=(name,v,weight=1)=>{if(w*weight>.01)bones[name]={aim:v,w:clamp(w*weight,0,1)};};
  for(const side of ['L','R']){
    const left=side==='L',a=left?s:-s,b=left?c:-c,own=v=>left?v:mirror(v),small=air?.05*Math.sin(t*5.3+(left?0:2)):0;
    // Forelegs: together past his nose; spread to brake; or a cat's paddle, reaching ahead and pressing down and back by turns.
    const reach=[[.42+small,-.04+small,.9],[.02,.02+small,1]],brake=[[.86,-.28,.42],[.8,-.05,.6]],still2=[[.62,-.62,.3+.12*a],[.5,-.3+.15*b,.75]];
    const paddle=[[.3,-.62-.22*b,.5+.5*a],[.12,-.5+.42*b,.72+.3*a]],go=still?still2:paddle;
    for(const [i,bone] of ['upper_arm','forearm'].entries())put(`${bone}.${side}`,own(mix(mix(go[i],brake[i],flare),reach[i],long)));
    // Hind legs: straight behind; else kicking from the hip, knee a beat late.
    const kick=still?.22:.42,straight=[[.05,.02+small*.6,-1],[.03,.06,-1]],loose=[[.1,-.12-kick*a,-1],[.06,-.05-kick*.9*(left?Math.sin(stroke-1):-Math.sin(stroke-1)),-1]];
    for(const [i,bone] of ['thigh','shin'].entries())put(`${bone}.${side}`,own(mix(loose[i],straight[i],Math.max(long,flare*.4))));
  }
  // His back works like an otter's under way; the tail streams, a wave running down it, and steers.
  const roll=stroke*.5,wave=.11*swim*(still?.35:1);
  bones.spine=[w*(wave*Math.sin(roll)-.16*flare),w*clamp(turn*.09,-.25,.25)*(1-long*.5),struggle*.12*Math.sin(t*17)];
  bones.head=[w*(-wave*.9*Math.sin(roll-.6)+.5*long-.22*flare),w*clamp(turn*.14,-.4,.4)+struggle*.3*Math.sin(t*19),struggle*.22*Math.sin(t*13)];
  const beat=air?t*7:plunge?t*10:stroke*.5,size=air?.10:plunge?.07+.2*flare:still?.3:.36;
  for(let k=1;k<=7;k++){const u=k/7,p=beat-k*.62;put(`tail.${k}`,[size*u*1.1*Math.sin(p)-clamp(turn*.2,-.6,.6)*u,.16+.1*(1-u)+size*u*.8*Math.cos(p*.9)+.5*flare*u,-1],.95);}
  return bones;
}
