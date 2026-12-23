/** Acting a line: what a cat's face, ears, arms and back do while it speaks, and while it is spoken to. The line's shapes,
 * stresses and moods are the core's (shared/npc/visemes.js); this decides what they look like here. Presentation only.
 *
 * createActor({energy}) → {speak(line, start), hear(line, start), meow(start, seconds), update(t, dt) → pose or null}
 * All times are seconds on whatever clock the caller keeps. A pose:
 *   face   channels for face.js set();  lid, lower, ears for its turn()
 *   bones  body turns for tag-moves.js createBoneLayer: [forward, turn, lean] about the body's own axes, or {aim, w}
 * Everything eases, so a line cut short by the player comes to rest rather than snapping. */
import {mouthAt,phraseAt} from '../../../shared/npc/visemes.js';

/** One mood. Face: smile, frown, brow (up), knit, pupil, 0..1; `wry`: one side of the smile and one brow. lid: eyes narrowed (+) or
 * wide (-), lower: cheeks up under them. ear: [forward (+) or back, out], lean: toward them, chin: up (-) or down,
 * tilt, turn: of the head, tail, paw: a raised-paw pose held through the sentence, beat: how big its gestures are. */
const PLAY={
  plain: {smile:.12,brow:.1,beat:.8},
  warm:  {smile:.75,brow:.25,lid:.1,lower:.16,ear:[.04,.08],lean:.05,tilt:.1,beat:.8,pupil:.35,paw:'heart'},
  happy: {smile:1,brow:.6,lower:.14,ear:[.14,-.05],lean:.02,chin:-.08,beat:1.35,pupil:.5,paw:'open',tail:.5},
  wonder:{smile:.2,brow:1,lid:-.16,ear:[.22,-.08],lean:-.06,chin:-.05,beat:.6,pupil:.9},
  worry: {frown:.7,knit:.9,brow:.35,ear:[-.16,.3],lean:.06,chin:.04,tilt:-.08,beat:.9,paw:'worry'},
  wry:   {wry:.85,lid:.16,lower:.06,ear:[.02,.1],tilt:.15,turn:.1,beat:.8},
  shy:   {smile:.3,knit:.35,lid:.18,ear:[-.12,.32],lean:-.03,chin:.17,turn:.26,beat:.4},
  hush:  {smile:.35,knit:.3,brow:.3,lid:.09,lower:.08,ear:[.16,.02],lean:.2,chin:.05,turn:-.1,tilt:.06,beat:.5,paw:'hush',soft:.75},
  brisk: {frown:.3,knit:.75,lid:.12,ear:[.06,.12],chin:.03,beat:1.1,paw:'point'},
  ask:   {smile:.2,brow:.85,lid:-.07,ear:[.18,-.02],lean:.07,tilt:.2,beat:.8,pupil:.4,paw:'open'},
  proud: {smile:.55,brow:.3,lid:.13,ear:[.08,0],lean:-.07,chin:-.12,beat:1,paw:'heart',tail:.3},
  sad:   {frown:.65,knit:.6,brow:.5,lid:.17,ear:[-.1,.34],lean:.03,chin:.14,tilt:-.1,beat:.5},
};
/** Arms, body frame, for the left side (+x outward): [upper arm, forearm]. */
const PAWS={open:[[.5,-.5,.6],[.42,.5,.8]],heart:[[.36,-.7,.5],[-.6,.55,.6]],worry:[[.2,-.5,.75],[-.36,.75,.55]],hush:[[.35,-.35,.85],[-.42,.86,.2]],point:[[.25,-.3,.9],[-.05,.35,1]]};
const TALL=['open','worry'];  // both paws; the others are one
// How much bigger the body plays than PLAY says: the scenes' wide shots stand 4 m off.
const BODY=1.5;
const NAMES=['smileL','smileR','frown','brow','browL','knit','pupil','lid','lower','earF','earO','lean','chin','tilt','turn','tail','listen'];
const bell=u=>u>0&&u<1?Math.sin(Math.PI*u)**2:0;
const mirror=v=>[-v[0],v[1],v[2]];

export function createActor({energy=1,seed=0}={}){
  const now=Object.fromEntries(NAMES.map(n=>[n,0])),mouth={open:0,wide:0,round:0,tongue:0},want={},paws={L:0,R:0},aims={L:null,R:null};
  let said=null,heard=null,call=null,idle=true;
  const target=(p,k,side)=>{
    want.smileL=(p.smile??0)*k+(p.wry??0)*(side>0?1:.12);want.smileR=(p.smile??0)*k+(p.wry??0)*(side>0?.12:1);
    for(const n of ['frown','brow','knit','pupil','lid','lower','lean','chin','tail'])want[n]=(p[n]??0)*k;
    want.browL=(p.wry??0)*k;want.tilt=(p.tilt??0)*k*side;want.turn=(p.turn??0)*k*side;want.earF=(p.ear?.[0]??0)*k;want.earO=(p.ear?.[1]??0)*k;
  };
  return {
    /** Say `line` (visemes.js perform) from `start`. */
    speak(line,start){said={line,start};heard=null;},
    /** Someone is saying `line` to it. */
    hear(line,start){heard={line,start};},
    /** Stop: walked off, or cut short. */
    hush(){said=heard=null;},
    meow(start,seconds){call={start,seconds};},
    get speaking(){return !!said;},
    get idle(){return idle;},
    /** The pose for `t`, `dt` after the last; null when there is nothing to play and everything is at rest. */
    update(t,dt){
      if(idle&&!said&&!heard&&!call)return null;
      for(const n of NAMES)want[n]=0;
      const bones={},shape={open:0,wide:0,round:0,tongue:0};let nod=0,sway=0,beat=null,pose=null,soft=1;
      if(said&&t>said.start+said.line.seconds+.9)said=null;
      if(heard&&t>heard.start+heard.line.seconds+1.2)heard=null;
      if(call&&t>call.start+call.seconds)call=null;
      if(said){
        const u=t-said.start,line=said.line,phrase=phraseAt(line,Math.max(0,u+.18)),n=phrase?line.phrases.indexOf(phrase):0,side=(n+seed)%2?-1:1;  // the face gets there just before the words
        const p=PLAY[phrase?.mood]??PLAY.plain;target(p,.75+.25*energy,side);soft=p.soft??1;
        mouthAt(line,u,shape);
        // Leaned-on words: the head dips into each, the brows go with it, and the main one of a sentence has a paw.
        for(const w of line.words){
          if(!w.stress||w.t>u+.2||w.t+.55<u)continue;
          const b=bell((u-w.t+.14)/.5)*w.stress*(p.beat??1)*energy;nod=Math.max(nod,b);if(w.stress===1)beat=Math.max(beat??0,b);
        }
        if(p.paw&&phrase&&u<line.seconds)pose={paw:p.paw,side:side>0?'R':'L',w:Math.min(1,(.7+.2*energy))};
        else if(beat>.05)pose={paw:'open',side:side>0?'R':'L',w:.8*beat,only:true};
        sway=Math.sin(u*1.55+seed)*.045*energy*Math.min(1,Math.max(0,u));  // the weight goes from foot to foot
        if(phrase?.asks)want.brow=Math.max(want.brow,.35+.6*Math.min(1,Math.max(0,(u-phrase.t)/Math.max(.2,phrase.end-phrase.t))));
      }else if(heard){
        // Half a beat behind the words: it takes the mood in, and nods where a sentence lands.
        const u=t-heard.start-.35,line=heard.line,phrase=phraseAt(line,Math.max(0,u)),n=phrase?line.phrases.indexOf(phrase):0,side=(n+seed)%2?-1:1;
        const mood={hush:'wonder',brisk:'plain',shy:'warm',sad:'worry',wry:'wry',ask:'wonder',proud:'happy'}[phrase?.mood]??phrase?.mood??'plain';
        target(PLAY[mood],.85,side);want.earF+=.13;want.lean+=phrase?.mood==='hush'?.14:.03;
        for(const f of line.phrases){const v=(u-f.end)/.62;if(v>0&&v<1)nod=Math.max(nod,(f.asks?2:1.4)*bell(v));}
        want.listen=1;
      }
      if(call){const v=(t-call.start)/call.seconds;if(v>0){shape.open=Math.max(shape.open,1.1*Math.sin(Math.PI*Math.min(1,v*1.12))**.7*(v<.9?1:0));shape.round=v>.5?.6*(v-.5)*2:0;shape.wide=v<.45?.6:0;want.chin-=.12*bell(v);want.lid=Math.max(want.lid,.2);}}
      // Ease. The mouth is quick, the face slower, the body slowest.
      const ease=r=>1-Math.exp(-dt*r),km=ease(38),kf=ease(9),kb=ease(5);
      mouth.open+=(shape.open*soft*(.85+.15*energy)-mouth.open)*km;for(const c of ['wide','round','tongue'])mouth[c]+=(shape[c]-mouth[c])*km;
      for(const n of NAMES)now[n]+=(want[n]-now[n])*(['lean','chin','tilt','turn','tail'].includes(n)?kb:kf);
      for(const s of ['L','R']){
        const on=pose&&(pose.side===s||TALL.includes(pose.paw)&&!pose.only),w=on?pose.w:0;if(on)aims[s]=PAWS[pose.paw];
        paws[s]+=(w-paws[s])*ease(on?8:4.5);
      }
      const still=!said&&!heard&&!call&&Math.max(...Object.values(now).map(Math.abs),...Object.values(mouth),paws.L,paws.R)<.006;
      if(still){idle=true;for(const n of NAMES)now[n]=0;for(const c in mouth)mouth[c]=0;paws.L=paws.R=0;return null;}
      idle=false;
      const flick=now.listen*.1*bell((t*.9+seed)%2.3);  // an ear goes to the sound now and then
      bones.hips=[0,0,sway*.35];
      bones.spine=[(now.lean+.05*nod)*BODY,now.turn*.3*BODY,(sway-now.tilt*.25)*BODY];
      bones.head=[(now.chin-now.lean*.55+.13*nod)*BODY,now.turn*.7,(now.tilt-sway*.8)*BODY];
      if(now.tail>.02)bones['tail.1']=[0,.35*now.tail*Math.sin(t*5.2+seed),0];
      for(const [i,s]of ['L','R'].entries())if(paws[s]>.01&&aims[s]){
        const [upper,fore]=aims[s],lift=(beat??0)*.5,put=v=>s==='L'?v:mirror(v);
        bones[`upper_arm.${s}`]={aim:put([upper[0],upper[1]+lift*.5,upper[2]+lift*.3]),w:paws[s]};
        bones[`forearm.${s}`]={aim:put([fore[0]+(i?0:.03),fore[1]+lift,fore[2]]),w:paws[s]};
      }
      return {face:{open:Math.min(1.1,mouth.open),wide:mouth.wide*.8,round:mouth.round,tongue:mouth.tongue*(mouth.open>.05?1:0),
        smileL:now.smileL,smileR:now.smileR,frown:now.frown,brow:Math.min(1.2,now.brow+.3*nod),browL:now.browL,knit:now.knit,pupil:now.pupil},
        lid:now.lid-.03*nod,lower:now.lower+.08*Math.min(1,(now.smileL+now.smileR)*.5),
        ears:{L:[now.earF+flick+.05*nod,now.earO,0],R:[now.earF+.05*nod,now.earO,0]},bones};
    },
  };
}

/** The meow recording (assets/audio/character/charge.wav), seconds; it sounds from end to end. */
export const MEOW_CLIP_S=.68;
/** When a mouth is open for `voice` (soundscape.meow's second argument): {delay, seconds} from the call. */
export function meowSpan(voice){
  const v=typeof voice==='object'&&voice||{},rate=Math.max(.2,v.bend?Math.min(...v.bend):v.rate??(voice===true?1.25:.98));
  return {delay:v.delay??0,seconds:Math.min(v.length??MEOW_CLIP_S,MEOW_CLIP_S-(v.offset??0))/rate};
}
