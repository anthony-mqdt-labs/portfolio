/** Kuri, who goes where Ronin goes. Core metres (x east, y north, z up), no engine: a client draws what this decides
 * (client/web/src3d/hedgehog.js does for the web).
 *
 * createBuddy({config, bible, story, walk, random}) → buddy;  stepBuddy(buddy, dt, player, world)
 *   walk    the player's walking contract (player.json); he moves by the same rules (moves.js stepWater), at his own paces
 *   player  {mode, x, y, z, heading, speed, grounded, jumpPhase, jumpTier, swims} or null.
 *           mode: 'ground' he can be walked beside; 'away' he is up a tree, on a ride or in the air; null hides Kuri
 *   world   {height, floorHeight, waterAt, hitTest, seen(x, y, z) → is that place on screen, time?, facts?, busy?}
 *           time: the folk clock his memories are kept on; facts: what is true now (bible.schema.json); busy: someone else is talking
 * After a step: buddy.state (his body), buddy.act {clip, rate, once, travel, id}, buddy.look {x, y, z}|null,
 *   buddy.said {text, tone, id, until}|null, buddy.visible, and buddy.events, emptied each step, for the log.
 *
 * His mind is the cats' (mind.js, memory.js): needs that run down, a mood, and memories that are saved with theirs (world.buddy).
 * It decides what he does with a still moment, how often he rolls for fun, how soon he sits, and which of his bible's lines he says.
 * `story` is a placeholder script, a few beats that each play once (docs/design/KURI-STORY.md). observe() is all of it for a model.
 *
 * He keeps a place beside Ronin, on foot at any pace, and rolls up to catch up, or now and then on a long run because it is fun.
 * Lost (out of reach, or stuck) he turns up again out of view and comes running, and is never seen to jump there. */
import {stepWater} from '../activities/moves.js';
import {safeWalkGround} from '../activities/walk.js';
import {createMind,moodOf,remember,describe} from './mind.js';
import {createMemory,record,noteSaid} from './memory.js';
import {authoredLine} from './voice.js';

const NEEDS=['energy','social','fun','purpose','thrill'],clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const LOOPS={read_journal:5};  // seconds of a looping clip that make one fidget
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)),between=([a,b],r)=>a+(b-a)*r();

export function createBuddy({config,bible,story={beats:[]},walk,random=Math.random}){
  const c={...walk,...config.walk};delete c.parkour;delete c.slide;delete c.climb;delete c.wall;
  const mind={...createMind(config.temperament,random),memory:createMemory(),affect:config.mind.sunny};
  mind.known.player={kind:'player',first_seen_s:0,last_seen_s:0,meetings:0,affinity:1};  // Ronin: a friend from long before the valley.
  return {id:config.id,name:config.name,bio:config.bio,bible,story,needs:{energy:.8,social:.7,fun:.6,purpose:.6,thrill:.5},traits:config.traits,mind,activity:null,now:0,facts:[],beat:null,beatAt:0,together:0,
    config,walk:c,random,state:null,time:0,visible:false,act:{clip:'idle',id:0},look:null,said:null,events:[],rolling:false,going:false,
    still:0,fidgetAt:8,busy:null,talkAt:18,lineId:0,stuck:0,wasMode:null,airTop:0,met:false,side:1,rollAt:12};
}

function speak(b,line,moment){
  noteSaid(b.mind.memory,line.text);b.said={...line,id:++b.lineId,until:b.time+1.6+line.text.length*.062};
  b.talkAt=b.time+between(b.config.talk.gap_s,b.random);b.events.push({event:'buddy_said',moment});return b.said;
}
/** Say this line now, whatever he was saying ({text, act}): a scene's words. */
export function tell(b,line){b.beat=null;return speak(b,{tone:'plain',...line},'scene');}
/** Say the line of his bible that fits this moment best: what is true now, then what he has not said for longest. */
export function say(b,moment,force=false){
  if(b.said&&!force)return null;
  const line=authoredLine(b.bible,moment,{facts:b.facts,affinity:b.mind.known.player?.affinity??1,said:b.mind.memory.said});
  if(!line)return null;
  b.beat=null;return speak(b,line,moment);
}

/** Something happened that he will remember, and that moves him. */
function felt(b,kind,weight=.5){
  b.mind.affect=clamp(b.mind.affect+(b.config.mind.felt[kind]??0),-1,1);
  record(b.mind.memory,{t:b.now,kind,subject:'player',weight});
}

const told=(b,id)=>b.mind.memory.first[`story_${id}`]!==undefined;
/** The next beat of the script that may play now, or null. */
export function nextBeat(b){
  return b.story.beats.find(({id,needs:n})=>!told(b,id)&&(n.after??[]).every(a=>told(b,a))&&(n.facts??[]).every(f=>b.facts.includes(f))&&!n.unless?.some(f=>b.facts.includes(f))&&b.together>=(n.together_min??0)*60)??null;
}
/** One line of a beat at a time; it counts as told at its last line, so one cut short is told again. */
function tellBeat(b){
  const {beat,at}=b.beat,line=beat.lines[at];b.beat=at+1<beat.lines.length?{beat,at:at+1}:null;
  speak(b,{tone:'plain',...line},`story_${beat.id}`);
  if(!b.beat){b.mind.memory.first[`story_${beat.id}`]=b.now;b.beatAt=b.time+b.story.gap_s;}
}

/** The need he is shortest of picks what he does with a still moment. */
function fidget(b){
  const all=Object.entries(b.config.mind.fidgets).map(([clip,gives])=>[clip,.02+Object.entries(gives).reduce((sum,[k,v])=>sum+v*(1-b.needs[k])*b.traits[k],0)]);
  let r=b.random()*all.reduce((sum,[,w])=>sum+w,0);
  return (all.find(([,w])=>(r-=w)<0)??all[0])[0];
}
function gain(b,gives,times=1){for(const [k,v] of Object.entries(gives??{}))b.needs[k]=clamp(b.needs[k]+v*times);}

/** Needs run down and are met by what he is doing; feelings settle back to sunny. */
function stepMind(b,dt,{beside,swims}){
  const m=b.config.mind,min=dt/60;
  for(const k of NEEDS)b.needs[k]=clamp(b.needs[k]-m.decay_per_min[k]*min*(.5+.5*b.traits[k]));
  if(beside)gain(b,m.per_min.beside,min);
  if(b.facts.includes('at_home'))gain(b,m.per_min.home,min);
  gain(b,m.per_min[swims?'swim':b.rolling?'rolling':b.act.clip==='nap'?'nap':/^sit/.test(b.act.clip)?'sit':''],min);
  b.mind.affect=m.sunny+(b.mind.affect-m.sunny)*Math.exp(-m.settle_per_min*min);
  b.activity=b.act.clip==='travel'||b.rolling?'keeping up with Ronin':b.act.clip;
}

/** Everything about him a model would need, as plain JSON: the same shape of answer folk.observe gives for a cat. */
export function observe(b){
  const near=b.mind.seen.map(e=>({...e}));
  return {id:b.id,name:b.name,needs:Object.fromEntries(NEEDS.map(k=>[k,Math.round(b.needs[k]*100)/100])),mood:moodOf(b),facts:[...b.facts],activity:b.activity,nearby:near,
    known:structuredClone(b.mind.known),memory:structuredClone(b.mind.memory),told:b.story.beats.filter(x=>told(b,x.id)).map(x=>x.id),situation:describe(null,b)};
}

/** Act out a clip once; anything that needs his feet ends it. */
function perform(b,clip,seconds,keep=false){b.busy={clip,until:b.time+seconds,keep};b.act={clip,once:true,id:b.act.id+1};}

/** A place `back` metres off Ronin where Kuri can stand and nobody is looking, or null. */
function unseen(b,p,world,back){
  for(let i=0;i<14;i++){
    const a=p.heading+Math.PI+(i%2?1:-1)*Math.ceil(i/2)*.42,r=back*(1-.045*i),x=p.x+Math.cos(a)*r,y=p.y+Math.sin(a)*r;
    const z=safeWalkGround(x,y,b.walk,world.height,world.hitTest);
    if(z!==null&&Math.abs(z-p.z)<9&&!world.seen?.(x,y,z))return [x,y,z];
  }
  return null;
}
function arrive(b,p,world,why){
  const at=unseen(b,p,world,b.config.follow.return_m);if(!at)return false;
  b.state={x:at[0],y:at[1],z:at[2],heading:Math.atan2(p.y-at[1],p.x-at[0]),speed:0,grounded:true};b.visible=true;b.moved=true;b.stuck=0;b.busy=null;b.going=true;
  b.events.push({event:'buddy_arrived',why});return true;
}

/** `world.post`: a spot he holds instead of keeping up with Ronin, {x, y, heading, clip, look, cut}: he walks to it, faces
 * `heading` and does `clip` there; `cut` puts him on it at once (once for each new post). */
export function stepBuddy(b,dt,player,world){
  b.events.length=0;b.moved=false;b.time+=dt;
  const f=b.config.follow,p=player;
  if(b.said&&b.time>b.said.until)b.said=null;
  if(!p?.mode){b.visible=false;b.state=null;b.said=null;b.wasMode=null;return b;}
  const post=world.post??null;
  if(post&&post!==b.post&&(post.cut||!b.state)){
    b.state={x:post.x,y:post.y,z:world.height(post.x,post.y)??p.z,heading:post.heading,speed:0,grounded:true};
    Object.assign(b,{visible:true,moved:true,stuck:0,busy:null,going:false,still:0,met:true,greet:null});
  }
  b.post=post;
  if(!b.state||!b.visible){
    if(p.mode!=='ground'||!arrive(b,p,world,'joined'))return b;
  }
  b.now=world.time??b.time;const home=b.config.home;
  let s=b.state;b.facts=[...(world.facts??[]),...(home?.xy_m&&Math.hypot(s.x-home.xy_m[0],s.y-home.xy_m[1])<home.near_m?['at_home']:[])];
  const dx=p.x-s.x,dy=p.y-s.y,far=Math.hypot(dx,dy),near=far<b.config.talk.hear_m;
  const away=p.mode==='away';
  // Ronin back on the ground a long way off, or Kuri held up by something: he turns up near by, unseen.
  if(!away&&!post&&(far>f.lost_m||b.stuck>f.stuck_s&&far>4)){if(arrive(b,p,world,far>f.lost_m?'lost':'stuck')){s=b.state;if(b.wasMode==='away')b.greet='second_visit';}}
  // Where he wants to be: beside Ronin, on whichever side he already is.
  const cx=Math.cos(p.heading),cy=Math.sin(p.heading),across=(s.x-p.x)*-cy+(s.y-p.y)*cx;
  if(Math.abs(across)>.5)b.side=Math.sign(across);
  const back=f.behind_m-p.speed*f.lead_s,tx=post?post.x:p.x-cx*back-cy*b.side*f.side_m,ty=post?post.y:p.y-cy*back+cx*b.side*f.side_m,gx=tx-s.x,gy=ty-s.y,gap=Math.hypot(gx,gy);
  if(b.going?gap<f.settle_m&&p.speed<.3:gap>f.leave_m||far<.7||p.speed>.6&&gap>f.settle_m)b.going=!b.going;
  if(post)b.going=gap>(b.going?.12:.4);
  else if(away)b.going=false;
  // He matches Ronin's pace and adds what the gap asks for.
  const pace=post&&b.going?Math.min(b.walk.walk_mps,.35+gap*1.4):b.going?Math.min(b.walk.run_mps,Math.max(gap<1?.55:.9,p.speed*Math.min(1,.55+gap*.3)+Math.max(0,gap-.5)*1.1)):0;
  if(b.going&&b.busy&&!b.busy.keep)b.busy=null;
  if(b.busy&&b.time>b.busy.until)b.busy=null;
  const m=pace<=b.walk.walk_mps?pace/b.walk.walk_mps:1,input=b.busy?.keep||pace<.05||gap<.05?{x:0,y:0}:
    {x:gx/gap*m,y:gy/gap*m,run_amount:Math.max(0,(pace-b.walk.walk_mps)/(b.walk.run_mps-b.walk.walk_mps)),jump:false};
  // A step too high to walk, or Ronin above him: he jumps for it.
  if(b.going&&!post&&b.stuck>.25&&s.grounded!==false&&far>1)input.jump=true;
  if(s.jumpPhase==='airborne'&&s.vz>0)input.jump=true;
  const wet=s.mode==='swim',x0=s.x,y0=s.y;
  s=b.state=stepWater(s,input,dt,b.walk,world);
  if((input.x||input.y)&&Math.hypot(s.x-x0,s.y-y0)<pace*dt*.2)b.stuck+=dt;else b.stuck=Math.max(0,b.stuck-dt*2);
  const swims=s.mode==='swim';if(swims&&!wet&&!b.said){say(b,'swim');felt(b,'swim',.2);}
  if(post){if(!b.going)s.heading+=wrap(post.heading-s.heading)*(1-Math.exp(-dt*4));}
  else if(!b.going&&!swims&&!away&&far>.4)s.heading+=wrap(Math.atan2(dy,dx)-s.heading)*(1-Math.exp(-dt*(b.still>.4&&Math.abs(wrap(Math.atan2(dy,dx)-s.heading))>.9?4:0)));
  // What Ronin just did.
  if(p.mode==='ground'){
    if(p.grounded===false)b.airTop=Math.max(b.airTop,p.jumpTier??1);
    else if(b.airTop){if(b.airTop>=3&&near&&!b.going){perform(b,b.random()<.5?'cheer':'clap',1.6);say(b,'wow');felt(b,'wow');}b.airTop=0;}
    if(p.jumpPhase==='tumble'&&b.lastPhase!=='tumble'&&far<20){b.greet=null;perform(b,'surprised',1.0);say(b,'player_tumbled',true);felt(b,'player_tumbled',.6);}
    b.lastPhase=p.jumpPhase;
  }
  if(away&&b.wasMode!=='away'){b.awayFor=0;}
  if(away){b.awayFor=(b.awayFor??0)+dt;if(b.awayFor-dt<1.5&&b.awayFor>=1.5&&p.flying){perform(b,'wave',2);say(b,'player_flew_over');felt(b,'player_flew_over',.3);}}
  if(b.wasMode==='away'&&!away)b.greet='second_visit';
  b.wasMode=p.mode;
  if(!b.met&&near&&!post&&p.mode==='ground'&&p.speed<2){b.met=true;b.greet=null;if(!b.going)perform(b,'wave',2);say(b,'greet');felt(b,'greet',.3);remember(b,'player','player',b.now,{meeting:true});}
  else if(b.greet&&near&&p.mode==='ground'){if(p.speed<2&&!b.going)perform(b,'wave',2);say(b,b.greet);felt(b,b.greet,.3);b.greet=null;}
  // Standing about: fidgets, then he sits, then he naps.
  const sits=b.config.rest.sit_s*(.5+.7*b.needs.energy)*(b.facts.includes('at_home')?.6:1);
  const idle=!b.going&&!swims&&s.grounded!==false&&s.speed<.1;b.still=idle?b.still+dt:0;
  if(!idle)b.fidgetAt=between(b.config.rest.fidget_s,b.random);
  if(idle&&!post&&!b.busy&&!b.said&&b.still>b.fidgetAt&&b.still<sits-6){
    const clip=fidget(b);gain(b,b.config.mind.fidgets[clip]);perform(b,clip,LOOPS[clip]??b.config.seconds?.[clip]??3);b.fidgetAt=b.still+between(b.config.rest.fidget_s,b.random);}
  if(near)b.together+=dt;
  // The script first, when the two of them are still and nobody else is talking; walked away from, a beat waits and starts again.
  if(b.beat&&(post||!(idle&&near)))b.beat=null;
  if(b.beat){if(!b.said&&!world.busy)tellBeat(b);}
  else if(idle&&near&&!post&&!b.said&&!world.busy&&b.still>3&&b.time>b.beatAt&&b.time>b.talkAt-b.config.talk.gap_s[0]+12){const beat=nextBeat(b);if(beat){b.beat={beat,at:0};tellBeat(b);}}
  if(idle&&near&&!post&&!b.said&&!world.busy&&b.time>b.talkAt&&b.still>3&&b.still<b.config.rest.nap_s)say(b,'quiet');
  // What his body shows.
  const quick=!swims&&s.grounded!==false&&s.speed>(b.rolling?f.unroll_mps:f.roll_mps);
  if(b.time>b.rollAt+f.roll_for_s)b.rollAt=b.time+between(f.roll_every_s,b.random)*(.6+.8*b.needs.fun);
  if(!quick)b.rollAt=Math.max(b.rollAt,b.time+4);
  b.rolling=quick&&(b.time>=b.rollAt||far>(b.rolling?f.roll_gap_m*.6:f.roll_gap_m));
  const show=(clip,more={})=>{if(b.act.clip!==clip||!!b.act.once)b.act={clip,id:b.act.id+1};Object.assign(b.act,{rate:1,travel:false,u:null},more);};
  if(swims)show(s.speed>.15?'swim_paddle':'swim_tread');
  else if(s.grounded===false||s.jumpPhase==='takeoff')show(s.speed>.5?'jump_run_leap':'jump_hop',{u:s.jumpPhase==='takeoff'?.12*s.jumpProgress:.12+.70*s.jumpProgress});
  else if(b.rolling)show('ball_roll');
  else if(s.speed>.08)show('travel',{travel:true});
  else if(b.busy);
  else if(post)show(post.clip??(b.said?'talk':'idle'));
  else if(b.still>b.config.rest.nap_s&&!b.said)show('nap');
  else if(b.still>sits)show(b.said?'sit':'sit_lookaround');
  else show(b.said?'talk':'idle');
  b.mind.seen=near?[{kind:'player',id:'player',name:'Ronin',distance_m:Math.round(far*10)/10,bearing_deg:Math.round(wrap(Math.atan2(dy,dx)-s.heading)*180/Math.PI)}]:[];
  if(near)remember(b,'player','player',b.now);
  stepMind(b,dt,{beside:near&&!away,swims});
  // He looks at Ronin when Ronin is near or talked to, up at him when he flies, else where he is going.
  b.look=post?.look?post.look:b.act.clip==='nap'||b.rolling?null:away||b.said||near&&Math.sin(b.time*.37)+Math.sin(b.time*.23+1)>-.2?{x:p.x,y:p.y,z:p.z+1.35}:null;
  return b;
}
