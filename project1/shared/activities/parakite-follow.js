import {launchFlight,stepFlight} from './flight.js';

const STEP=1/120;
const LEAD_STEPS=108;
const MAX_GUIDE_STEPS=130*120;
export const parakiteTourLessons=['stall','tuck-left','spiral','abort','loop','clearance'];

// From the Lower North Bench over the tree village and the lake, down in two opposing spirals above
// the water, then low across it to the meadow by hollis's home: the first flight is the crossing.
// Full axes and neutral beats keep the same line flyable with keys or a stick. The times are fitted to
// the terrain and the wing; shared/tests/intro.test.mjs flies it and says when either has moved.
const route=[
  {until:8.5,input:{brake:-1},cue:'Follow Juno into the dive. Hold W or stick forward.'},
  {until:8.7,input:{},cue:'Centre for a beat.'},
  {until:14.05,input:{brake:1},cue:'Pull up for the loop. Hold S or stick back.'},
  {until:16,input:{},cue:'Centre and let the wing settle.'},
  {until:45.53,input:{brake:-1},cue:'Run out over the lake with Juno. Hold W or stick forward.'},
  {until:46.43,input:{},cue:'Centre for the spiral.'},
  {until:54.1,input:{turn:-1},cue:'Follow the descending spiral. Hold A or stick left.'},
  {until:55,input:{},cue:'Centre for a beat.'},
  {until:65.67,input:{turn:1},cue:'Spiral the other way. Hold D or stick right.'},
  {until:66.06,input:{},cue:'Centre for a beat.'},
  {until:68.39,input:{turn:-1},cue:'Bank left with Juno toward the far shore. Hold A or stick left.'},
  {until:69.75,input:{brake:1},cue:'Level out above the water. Pull S or stick back briefly.'},
  {until:75.42,input:{},cue:'Centre and glide low across the lake.'},
  {until:75.62,input:{brake:1},cue:'Centre and glide low across the lake.'},
  {until:Infinity,input:{},cue:'Centre and glide to the meadow on the far shore.'},
];
// Where a rewind may return to: after the loop, before the spirals, level above the water.
const CHECKPOINTS=[16,46,75].map(t=>t*120);
const leg=time=>route.find(segment=>time<segment.until);
export const followInput=time=>leg(time).input;
export const followCue=time=>leg(time).cue;

export function stepParakiteFollowFlight(state,input,dt,config,wind,height,hitTest,walkHeight=height){
  const next=stepFlight(state,input,dt,state.followStep*STEP,config,wind,height,hitTest,height,walkHeight);
  next.followStep=state.followStep+1;
  return next;
}

export function createParakiteFollow({config,wind,height,hitTest,walkHeight=height}){
  const initial={...launchFlight(config,'parakite',config.parakite_practice_launch,height,'calm'),guidedParakite:true,followStep:0};
  // Juno's inputs, air clock and collision world are fixed for this route.
  // Build her solver states once and reuse them even on a checkpoint rewind.
  const guideStates=[initial];
  const failed=s=>s.impact||s.landingQuality==='hard'||!s.grounded&&s.followStep>=MAX_GUIDE_STEPS;
  const stopped=s=>s.grounded||failed(s);
  function warmNext(){
    const last=guideStates.at(-1);
    if(stopped(last))return false;
    guideStates.push(stepParakiteFollowFlight(last,followInput(last.followStep*STEP),STEP,config,wind,height,hitTest,walkHeight));
    return true;
  }
  function guideAt(index){
    while(guideStates.length<=index&&warmNext()){}
    return guideStates[Math.min(index,guideStates.length-1)];
  }
  let elapsed=0,guide=guideAt(LEAD_STEPS),checkpoint={guide,player:initial},apart=0,collapsed=0;
  function retry(){
    guide=checkpoint.guide;
    elapsed=apart=collapsed=0;
    return {player:checkpoint.player,guide};
  }
  function advance(dt,player){
    let candidate=null;
    elapsed+=Math.min(dt,.05);
    while(elapsed>=STEP&&!stopped(guide)){
      elapsed-=STEP;
      guide=guideAt(guide.followStep+1);
      const t=guide.followStep-LEAD_STEPS;
      if(CHECKPOINTS.includes(t))candidate=guideStates[t];
    }
    if(stopped(guide))elapsed=0;
    const distance=Math.hypot(guide.x-player.x,guide.y-player.y,guide.z-player.z);
    const fullCollapse=player.collapsed||player.rotation?.pressure.every(value=>value<.28);
    collapsed=fullCollapse?collapsed+dt:0;
    apart=distance>(guide.grounded?110:155)?apart+dt:0;
    if(failed(guide))return 'guide-contact';
    if(guide.grounded&&player.grounded&&distance<=85&&!player.impact)return 'landed';
    // Being down in the same landing area is enough to finish the escort.
    // Give a low, bumpy arrival time to settle while Juno waits on the ground.
    const inLandingArea=guide.grounded&&distance<=85&&player.z-height(player.x,player.y)<16;
    const tooEarly=player.grounded&&!guide.grounded&&(distance>80||guide.z-height(guide.x,guide.y)>16);
    const missedLanding=player.grounded&&distance>85;
    if(player.impact||tooEarly||missedLanding||collapsed>2.4&&!inLandingArea||apart>3.5)return 'lost';
    if(candidate&&!fullCollapse&&!player.grounded&&
      Math.hypot(candidate.x-player.x,candidate.y-player.y)<62&&Math.abs(candidate.z-player.z)<42){
      // The player is still one or more render ticks behind the marker. Retain
      // the paired flight states from the crossing, even on a multi-step frame.
      checkpoint={player:candidate,guide:guideStates[candidate.followStep+LEAD_STEPS]};
    }
    return 'flying';
  }
  return {advance,retry,warmNext,get guide(){return guide;},get time(){return guide.followStep*STEP;},get checkpointTime(){return checkpoint.player.followStep*STEP;}};
}
