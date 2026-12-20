/** The Ghost Run (ghost-race.json): a race down a trail against a replay that turns out not to be one.
 *
 * Engine-neutral, x east, y north, z up, SI, deterministic for a seed. The ghost lives in the run's own coordinates,
 * s metres along the line and o metres to its left, so it can neither leave the trail nor hit a tree; the player is
 * whatever the client rides (freeride.js) and is only read here. `step` returns what happened this frame, with any
 * `hit` the client must give the rider (freeride.js strikeRider).
 *
 *   replay ─(he is near, past the first stretch)─▶ hunt ─(he is gone, or it has had its turn)─▶ replay
 *   hunt: come alongside ─▶ windup ─▶ strike ─▶ recover;  countered, overbalanced or blade stuck ─▶ down ─▶ replay
 */
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));

/** A track as a line to race on: `project(x, y, near)` gives {s, o, d}, `at(s, o)` the point and heading there. */
export function createRaceLine(track){
  const p=track.polyline,S=[0];for(let k=1;k<p.length;k++)S.push(S[k-1]+Math.hypot(p[k][0]-p[k-1][0],p[k][1]-p[k-1][1]));
  const seg=s=>{let lo=0,hi=S.length-2;while(lo<hi){const m=(lo+hi+1)>>1;if(S[m]<=s)lo=m;else hi=m-1;}return lo;};
  return {length:S.at(-1),
    /** Nearest point of the line; with `near` (metres along), only within 60 m of it, so a switchback's other leg is not it. */
    project(x,y,near=null){
      const a=near===null?0:seg(Math.max(0,near-60)),b=near===null?p.length-2:seg(Math.min(S.at(-1),near+60));let best=null;
      for(let k=a;k<=b;k++){const dx=p[k+1][0]-p[k][0],dy=p[k+1][1]-p[k][1],L=S[k+1]-S[k]||1,t=clamp(((x-p[k][0])*dx+(y-p[k][1])*dy)/(L*L),0,1);
        const d=Math.hypot(x-p[k][0]-dx*t,y-p[k][1]-dy*t);if(!best||d<best.d)best={d,s:S[k]+t*L,o:(dx*(y-p[k][1])-dy*(x-p[k][0]))/L};}
      return best;
    },
    at(s,o=0){
      const q=clamp(s,0,S.at(-1)),k=seg(q),L=S[k+1]-S[k]||1,t=(q-S[k])/L,tx=(p[k+1][0]-p[k][0])/L,ty=(p[k+1][1]-p[k][1])/L;
      // The heading eases through each vertex, so a rider set on the line does not jerk at its corners.
      const n=t<.5?Math.max(0,k-1):Math.min(p.length-2,k+1),Ln=S[n+1]-S[n]||1,h0=Math.atan2(ty,tx),h1=Math.atan2(p[n+1][1]-p[n][1],p[n+1][0]-p[n][0]);
      return {x:p[k][0]+tx*L*t-ty*o,y:p[k][1]+ty*L*t+tx*o,heading:h0+wrap(h1-h0)*Math.abs(t-.5)};
    }};
}

/** A run, sampled every dt: {dt, s, o, h} (along, across, height over the tread). `sampleRun(rec, t)` reads it; `timeAt` is when it passed s. */
export function sampleRun(rec,t){
  const n=rec.s.length,f=clamp(t/rec.dt,0,n-1),k=Math.min(n-2,Math.floor(f)),u=f-k,mix=a=>a[k]+(a[k+1]-a[k])*u;
  return {s:mix(rec.s),o:mix(rec.o),h:mix(rec.h),v:(rec.s[k+1]-rec.s[k])/rec.dt,done:f>=n-1};
}
export function timeAt(rec,s){
  const k=rec.s.findIndex(v=>v>=s);if(k<0)return (rec.s.length-1)*rec.dt;if(!k)return 0;
  return (k-1+(s-rec.s[k-1])/((rec.s[k]-rec.s[k-1])||1))*rec.dt;
}
export function validRun(rec,config){
  return !!rec&&rec.dt>0&&['s','o','h'].every(k=>Array.isArray(rec[k])&&rec[k].length===rec.s.length&&rec[k].every(Number.isFinite))&&rec.s.length>20&&rec.s.at(-1)>=config.finish_m-5;
}

/** Start a race against `rec`. `seed` picks the order of its tricks. */
export function startRace(config,line,rec,seed=1){
  if(config.version!==1)throw new Error(`Unsupported ghost race version: ${config.version}`);
  const at=sampleRun(rec,0);
  return {phase:'countdown',t:-config.countdown_s,count:null,seed:seed>>>0||1,
    player:{s:config.start_m,o:-.8,v:0,w:0,down:false},ghost:{mode:'replay',s:at.s,o:at.o,h:at.h,v:0,w:0,clock:0,act:null,hunted:0,rest:0,cool:0,settle:0,tricks:0,side:1},
    mercy:0,off:0,foot:0,good:config.start_m,record:{dt:config.record_s,s:[],o:[],h:[]},next:0,result:null,ghostTime:null,crashes:0,hits:0,counters:0};
}
const random=r=>{r.seed=r.seed+0x6D2B79F5>>>0;let t=r.seed;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};

/** One frame. `player` is {x, y, height, vx, vy, grounded, down, riding}: height is over the ground under him. Mutates and
 * returns events [{type, ...}]; a `hit` event carries {kind, push: [vx, vy], poise}; `rescue` carries {s}. */
export function stepRace(race,player,dt,config,line,rec){
  const events=[],emit=(type,data={})=>events.push({type,...data});
  if(race.phase==='done'||!(dt>0))return events;
  race.t+=dt;
  if(race.phase==='countdown'){
    const n=Math.ceil(-race.t);if(race.t<0){if(n<=3&&n!==race.count){race.count=n;emit('count',{n});}return events;}
    race.phase='racing';race.t=0;emit('go');
  }
  const p=race.player,was=p.down,at=line.project(player.x,player.y,p.s);
  // Along and across velocity, measured, so a shove or a lean reads the same whoever made it.
  p.v+=((at.s-p.s)/dt-p.v)*Math.min(1,dt*12);p.w+=((at.o-p.o)/dt-p.w)*Math.min(1,dt*12);
  p.s=at.s;p.o=at.o;p.down=!!player.down;p.air=!player.grounded&&player.height>config.hop_clear_m;
  if(p.down&&!was){race.crashes++;race.mercy=config.ghost.mercy_s;emit('crash',{by:race.struck>race.t-1.2?race.struckBy:null});}
  race.mercy=Math.max(0,race.mercy-dt);
  if(at.d<4&&!p.down)race.good=Math.max(race.good,p.s);

  if(race.phase==='racing'){
    while(race.next<=race.t){race.record.s.push(Math.round(p.s*100)/100);race.record.o.push(Math.round(p.o*100)/100);race.record.h.push(Math.round(Math.max(0,player.height)*100)/100);race.next+=config.record_s;}
    race.off=player.riding&&at.d>config.lost.off_m?race.off+dt:0;race.foot=player.riding?0:race.foot+dt;
    if(race.off>config.lost.after_s){race.off=0;emit('rescue',{s:Math.max(config.start_m,race.good-config.lost.back_m)});}
    if(race.foot>config.lost.foot_s){race.phase='done';emit('abandoned');return events;}
    if(p.s>=config.finish_m&&at.d<6){
      race.phase='finished';rollOut(race.record,p.v,config);race.result={time:race.t,won:race.ghostTime===null};emit('finish',{...race.result,ghost:race.ghostTime});race.after=0;
    }
  }else if(race.phase==='finished'){race.after+=dt;if(race.ghostTime!==null&&race.after>1||race.after>12)race.phase='done';}

  stepGhost(race,dt,config,rec,emit,line);
  const g=race.ghost;
  if(race.ghostTime===null&&g.s>=config.finish_m){race.ghostTime=race.t;emit('ghost_finish',{time:race.t,first:!race.result});}
  return events;
}

function stepGhost(race,dt,config,rec,emit,line){
  const g=race.ghost,p=race.player,G=config.ghost,ds=p.s-g.s,apart=Math.hypot(ds,p.o-g.o);
  const go=(mode,why)=>{g.mode=mode;g.act=null;emit(mode==='hunt'?'ghost_wakes':'ghost_rests',{why});};
  g.rest=Math.max(0,g.rest-dt);g.cool=Math.max(0,g.cool-dt);
  const racing=race.phase==='racing';
  if(g.mode==='replay'){
    // A replay should not know where he is. This one dawdles when it is ahead of him and hurries when it is behind.
    const D=G.drift,rate=!racing||p.s<G.innocent_m?1:ds<-D.beyond_m?D.wait:ds>D.beyond_m?D.chase:1;
    g.clock+=dt*rate;const r=sampleRun(rec,g.clock),ease=Math.min(1,dt*G.return_lateral_per_s);
    g.v=r.v*rate;g.s=r.s;g.w=(r.o-g.o)*G.return_lateral_per_s;g.o+=(r.o-g.o)*ease;g.h+=(r.h-g.h)*Math.min(1,dt*10);
    if(racing&&!race.mercy&&!g.rest&&p.s>G.innocent_m&&g.s>G.innocent_m&&apart<G.near_m&&!p.down&&p.s<config.finish_m-25){g.hunted=0;g.settle=0;g.cool=.5;pick(race,config);go('hunt','near');}
    return;
  }
  if(g.mode==='down'){
    g.v*=Math.exp(-dt*2.2);g.s+=g.v*dt;g.h=0;g.left-=dt;
    if(g.left<=0){g.clock=timeAt(rec,g.s);g.rest=G.rest_s;g.v=0;go('replay','up');}
    return;
  }
  // Hunting.
  g.hunted+=dt;g.h+=(0-g.h)*Math.min(1,dt*8);
  const done=()=>{g.clock=timeAt(rec,g.s);g.rest=G.rest_s;};
  if(!g.act&&(g.hunted>G.hunt_s||apart>G.leave_m||race.mercy||!racing||g.s>config.finish_m-15)){done();go('replay',race.mercy?'mercy':'gone');return;}
  const A=config.attacks[g.trick],a=g.act,tired=a?.phase==='recover';
  // Where it wants to be: beside him, or beside his wheel, on the side with the room, never off the tread.
  const wantS=p.s-A.behind_m,wantO=clamp(p.o+g.side*G.side_m,-G.edge_m,G.edge_m);
  // Once it has wound up for a shove it has picked its spot: brake and it goes past.
  const wantV=a?.kind==='shove'&&!tired?g.v:tired?Math.max(0,p.v-1.5):clamp(p.v+(wantS-g.s)*1.6,0,Math.max(p.v,6)+G.over_mps);
  g.v+=clamp(wantV-g.v,-G.brake_mps2*dt,G.accel_mps2*dt);
  const reachO=G.lateral_mps*(a?.phase==='windup'?.35:tired?.2:1);
  if(a?.phase!=='strike'){const w=clamp((wantO-g.o)*4,-reachO,reachO);g.w+=(w-g.w)*Math.min(1,dt*10);}
  g.s+=g.v*dt;g.o+=g.w*dt;
  const across=p.o-g.o,along=p.s-g.s,toward=Math.sign(across)||-g.side;
  // Bodies touch: neither passes through the other, and whoever leans in harder wins it.
  if(Math.abs(along)<.95&&Math.abs(across)<G.body_m&&!p.down&&!p.air){
    if(-p.w*toward-Math.max(0,g.w*toward)>config.counter_mps&&a?.phase!=='strike'){fall(race,G,emit,'countered');race.counters++;return;}
    g.o=p.o-toward*G.body_m;g.w=Math.min(0,g.w*toward)*toward;
  }
  if(!a){
    g.settle=Math.abs(wantS-g.s)<.7&&Math.abs(wantO-g.o)<.45?g.settle+dt:0;
    if(g.settle>config.settle_s&&!g.cool&&!p.down&&!p.air){g.act={kind:g.trick,phase:'windup',t:0,side:toward};emit('windup',{kind:g.trick});}
    return;
  }
  a.t+=dt;a.side=toward;
  if(a.phase==='windup'&&a.t>=A.windup_s){a.phase='strike';a.t=0;a.hit=false;if(a.kind==='shove')g.w=toward*G.lateral_mps*1.6;emit('strike',{kind:a.kind});}
  if(a.phase==='strike'){
    const inReach=Math.abs(along-A.behind_m)<A.along_m&&Math.abs(across)<A.reach_m;
    // Off the ground there is nothing in the blade's way, and a shove still finds him.
    if(!a.hit&&inReach&&!p.down&&!(a.kind==='spokes'&&p.air)){
      a.hit=true;race.hits++;race.struck=race.t;race.struckBy=a.kind;
      const {heading:h}=line.at(p.s),push=A.push_mps??0;
      emit('hit',{kind:a.kind,push:[-Math.sin(h)*toward*push,Math.cos(h)*toward*push],poise:A.poise??0});
    }
    if(a.t>=A.strike_s){
      if(!a.hit&&a.kind==='spokes'&&inReach&&p.air){fall(race,G,emit,'blade');return;}
      if(!a.hit&&a.kind==='shove'&&Math.abs(g.o+g.w*.3)>G.edge_m+.2){fall(race,G,emit,'overbalanced');return;}
      if(!a.hit)emit('missed',{kind:a.kind});
      a.phase='recover';a.t=0;
    }
  }else if(a.phase==='recover'&&a.t>=A.recover_s){
    g.act=null;g.settle=0;g.cool=config.cooldown_s[0]+random(race)*(config.cooldown_s[1]-config.cooldown_s[0]);pick(race,config);
  }
}

/** A kept run goes on past the line, coasting to a stop, so as a ghost it crosses it and rides clear. */
function rollOut(rec,v,config){
  const end=config.finish_m+18;v=Math.max(v,4);let s=Math.max(rec.s.at(-1),config.finish_m-1);const o=rec.o.at(-1);
  while(v>.2&&s<end){s+=v*rec.dt;v-=2.2*rec.dt;rec.s.push(Math.round(s*100)/100);rec.o.push(o);rec.h.push(0);}
}
/** The first trick is always the shove: the sword is the second surprise. */
function pick(race,config){
  const g=race.ghost;g.trick=!g.tricks?'shove':g.tricks===1?'spokes':random(race)<.5?'shove':'spokes';g.tricks++;
  // From the side with more room, so a shove sends him toward the near edge.
  g.side=race.player.o>=0?-1:1;
}
function fall(race,G,emit,why){const g=race.ghost;g.mode='down';g.act=null;g.left=G.down_s;g.h=0;emit('ghost_down',{why});}
