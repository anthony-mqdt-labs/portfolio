/** The festival's music and air, made here from nothing (no files): carols for the Christmas card that takes him into the
 * evening and out of it, and the evening's own air (a crowd talking, far bells, the carols again, quietly).
 * Tunes are traditional and long out of copyright: "Jingle Bells" (J. Pierpont, 1857), "We Wish You a Merry Christmas"
 * (trad. English) and "Deck the Halls" (trad. Welsh, as festival-music.js plays it on the music box).
 * A song is a list of [midi note, beats] and one chord a bar ([root midi, 'maj'|'min'|'dom']). */
import {TUNE as DECK} from './festival-music.js';

const C4=60,E4=64,F4=65,G4=67,D4=62;
const JINGLE_A=[[E4,1],[E4,1],[E4,2],[E4,1],[E4,1],[E4,2],[E4,1],[G4,1],[C4,1.5],[D4,.5],[E4,4]];
export const SONGS={
  jingle:{beat_s:.27,bar:4,sleigh:true,notes:[...JINGLE_A,[F4,1],[F4,1],[F4,1.5],[F4,.5],[F4,1],[E4,1],[E4,1],[E4,.5],[E4,.5],[E4,1],[D4,1],[D4,1],[E4,1],[D4,2],[G4,2],
    ...JINGLE_A,[F4,1],[F4,1],[F4,1.5],[F4,.5],[F4,1],[E4,1],[E4,1],[E4,.5],[E4,.5],[G4,1],[G4,1],[F4,1],[D4,1],[C4,4]],
    chords:[[48,'maj'],[48,'maj'],[48,'maj'],[48,'maj'],[53,'maj'],[48,'maj'],[50,'dom'],[43,'dom'],[48,'maj'],[48,'maj'],[48,'maj'],[48,'maj'],[53,'maj'],[48,'maj'],[43,'dom'],[48,'maj']]},
  wish:{beat_s:.42,bar:3,pickup:1,notes:[[62,1],[67,1],[67,.5],[69,.5],[67,.5],[66,.5],[64,1],[60,1],[64,1],[69,1],[69,.5],[71,.5],[69,.5],[67,.5],[66,1],[62,1],[62,1],
    [71,1],[71,.5],[72,.5],[71,.5],[69,.5],[67,1],[64,1],[62,.5],[62,.5],[64,1],[69,1],[66,1],[67,3]],
    chords:[[43,'maj'],[48,'maj'],[45,'dom'],[50,'maj'],[47,'dom'],[52,'min'],[50,'dom'],[43,'maj']]},
  deck:{beat_s:.36,bar:4,notes:DECK.map(([degree,beats])=>[65+({0:-1,1:0,2:2,3:4,4:5,4.5:6,5:7,6:9,7:11,8:12})[degree],beats]),
    chords:[[53,'maj'],[53,'maj'],[53,'maj'],[48,'dom'],[53,'maj'],[53,'maj'],[53,'maj'],[48,'dom'],[48,'maj'],[48,'maj'],[53,'maj'],[48,'dom'],[53,'maj'],[46,'maj'],[48,'dom'],[53,'maj']]},
};
const SHAPE={maj:[0,4,7],min:[0,3,7],dom:[0,4,10]};
const hz=m=>440*2**((m-69)/12);
/** Seconds the song lasts. */
export const length=song=>song.notes.reduce((s,[,b])=>s+b,0)*song.beat_s;

/** A player on `out`: `play(name,{gain,loop,sleigh})`, `stop(fade_s)`, and `update()` each frame to keep it fed. */
export function createCarols(context,out){
  const bus=context.createGain();bus.gain.value=0;
  // A small hall: a second of decaying noise as the room.
  const room=context.createConvolver(),len=context.sampleRate*2.2,impulse=context.createBuffer(2,len,context.sampleRate);
  for(let c=0;c<2;c++){const d=impulse.getChannelData(c);for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*(1-i/len)**3;}
  room.buffer=impulse;const wet=context.createGain();wet.gain.value=.32;bus.connect(out);bus.connect(room).connect(wet).connect(out);
  const noise=context.createBuffer(1,context.sampleRate,context.sampleRate);{const d=noise.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;}
  const tone=(type,f,t,dur,peak,attack=.005)=>{const o=context.createOscillator(),e=context.createGain();o.type=type;o.frequency.value=f;
    e.gain.setValueAtTime(0,t);e.gain.linearRampToValueAtTime(peak,t+attack);e.gain.exponentialRampToValueAtTime(.0004,t+dur);o.connect(e).connect(bus);o.start(t);o.stop(t+dur+.05);o.onended=()=>{o.disconnect();e.disconnect();};};
  // A celesta-like bell: the fundamental and two of a bar's inharmonic partials.
  const bell=(m,t,v=1)=>{const f=hz(m+12);tone('sine',f,t,1.4,.20*v);tone('sine',f*2.76,t,.5,.05*v);tone('sine',f*5.4,t,.18,.02*v);};
  const pad=(root,shape,t,dur)=>{for(const k of SHAPE[shape])tone('triangle',hz(root+12+k),t,dur,.035,dur*.25);tone('sine',hz(root-12),t,Math.min(dur,1.2),.13,.01);};
  const shake=(t,v)=>{const s=context.createBufferSource(),h=context.createBiquadFilter(),e=context.createGain();s.buffer=noise;h.type='highpass';h.frequency.value=6500;
    e.gain.setValueAtTime(0,t);e.gain.linearRampToValueAtTime(.05*v,t+.004);e.gain.exponentialRampToValueAtTime(.0005,t+.13);s.connect(h).connect(e).connect(bus);s.start(t,Math.random()*.8,.2);s.onended=()=>{s.disconnect();h.disconnect();e.disconnect();};};
  let song=null,name=null,note=0,when=0,bar=0,barAt=0,beatAt=0,loop=false,sleigh=false,rest_s=0;
  const api={
    get playing(){return name;},
    play(next,{gain=.6,loop:again=true,sleigh:bells=SONGS[next].sleigh??false,rest=2}={}){
      song=SONGS[next];name=next;note=0;bar=0;loop=again;sleigh=bells;rest_s=rest;
      when=context.currentTime+.08;barAt=beatAt=when+(song.pickup??0)*song.beat_s;  // a pickup note comes before the first bar
      bus.gain.cancelScheduledValues(context.currentTime);bus.gain.setTargetAtTime(gain,context.currentTime,.15);
    },
    stop(fade=1.2){bus.gain.cancelScheduledValues(context.currentTime);bus.gain.setTargetAtTime(0,context.currentTime,fade/3);const was=name;setTimeout(()=>{if(name===was){song=null;name=null;}},fade*1000+100);},
    update(){
      if(!song||context.state!=='running')return;
      const now=context.currentTime,ahead=now+.3;if(when<now-.25){when=barAt=beatAt=now+.05;}  // back from a pause: go on from here
      while(beatAt<ahead){if(sleigh)shake(beatAt,1);if(sleigh)shake(beatAt+song.beat_s/2,.55);beatAt+=song.beat_s;}
      while(barAt<ahead&&bar<song.chords.length){const [root,shape]=song.chords[bar];if(barAt>=now-.05)pad(root,shape,barAt,song.bar*song.beat_s*.95);bar++;barAt+=song.bar*song.beat_s;}
      while(when<ahead){
        if(note>=song.notes.length){if(!loop){api.stop(2);return;}note=0;bar=0;when+=rest_s;barAt=beatAt=when;break;}
        const [m,beats]=song.notes[note++];if(when>=now-.05)bell(m,when);when+=beats*song.beat_s;
      }
    },
    dispose(){bus.disconnect();wet.disconnect();},
  };
  return api;
}

/** The evening's air, not placed: neighbours talking (voice-band noise that swells and falls), and now and then far bells.
 * `set(on)`, `update()` each frame. */
export function createFestivalAir(context,out,{gain=.5}={}){
  const level=context.createGain();level.gain.value=0;level.connect(out);
  const noise=context.createBuffer(1,context.sampleRate*3,context.sampleRate);{const d=noise.getChannelData(0);let b=0;for(let i=0;i<d.length;i++){b=.97*b+.03*(Math.random()*2-1);d[i]=b*6;}}
  const talkers=[310,520,780,1150].map((f,i)=>{const s=context.createBufferSource(),band=context.createBiquadFilter(),g=context.createGain();s.buffer=noise;s.loop=true;
    band.type='bandpass';band.frequency.value=f;band.Q.value=2.2;g.gain.value=0;s.connect(band).connect(g).connect(level);s.start(context.currentTime,i*.7);return {g,f,next:0};});
  let on=false,nextBell=0;
  const toll=t=>{for(const [k,v,d] of [[1,.09,4],[2.0,.04,2.5],[2.98,.03,1.6],[4.2,.015,1]]){const o=context.createOscillator(),e=context.createGain();o.frequency.value=196*k;
    e.gain.setValueAtTime(0,t);e.gain.linearRampToValueAtTime(v,t+.01);e.gain.exponentialRampToValueAtTime(.0003,t+d);o.connect(e).connect(level);o.start(t);o.stop(t+d+.05);o.onended=()=>{o.disconnect();e.disconnect();};}};
  return {
    set(next){on=next;level.gain.setTargetAtTime(on?gain:0,context.currentTime,on?1.5:.6);},
    update(){
      if(!on||context.state!=='running')return;
      const now=context.currentTime;
      for(const t of talkers)if(now>=t.next){t.g.gain.setTargetAtTime(.02+Math.random()*.05,now,.35);t.next=now+.4+Math.random()*1.6;}
      if(nextBell===0)nextBell=now+12;
      if(now>=nextBell){for(let i=0;i<3;i++)toll(now+i*1.1);nextBell=now+40+Math.random()*30;}
    },
    dispose(){level.disconnect();},
  };
}

/** Christmas-film foley for the quiet moments, not placed: a far sparkle of glassy notes, a porch wind chime, sleigh bells
 * passing somewhere beyond the trees, and a soft breeze. `calm(k)` (0..1) fades it: heard while he stands, strolls or the
 * camera looks round, gone while he runs or flies. The fire's own crackle is festival-decor.js. `update()` each frame. */
export function createFestivalFoley(context,out,{gain=.5}={}){
  const level=context.createGain();level.gain.value=0;level.connect(out);
  const echo=context.createDelay(1),back=context.createGain(),wet=context.createGain();echo.delayTime.value=.37;back.gain.value=.42;wet.gain.value=.5;
  echo.connect(back).connect(echo);echo.connect(wet).connect(level);
  const noise=context.createBuffer(1,context.sampleRate*2,context.sampleRate);{const d=noise.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;}
  const ping=(f,t,dur,peak,pan=0,to=level)=>{const o=context.createOscillator(),e=context.createGain(),p=context.createStereoPanner();o.frequency.value=f;p.pan.value=pan;
    e.gain.setValueAtTime(0,t);e.gain.linearRampToValueAtTime(peak,t+.004);e.gain.exponentialRampToValueAtTime(.0002,t+dur);o.connect(e).connect(p).connect(to);if(to===level)p.connect(echo);
    o.start(t);o.stop(t+dur+.05);o.onended=()=>{o.disconnect();e.disconnect();p.disconnect();};};
  // A breeze: low-passed noise whose level wanders.
  const breeze=context.createBufferSource(),soft=context.createBiquadFilter(),air=context.createGain();breeze.buffer=noise;breeze.loop=true;
  soft.type='lowpass';soft.frequency.value=420;air.gain.value=.03;breeze.connect(soft).connect(air).connect(level);breeze.start();
  const PENTA=[0,2,4,7,9];
  const sparkle=t=>{const n=4+Math.floor(Math.random()*5),base=84+Math.floor(Math.random()*3)*2,pan=Math.random()*1.4-.7;  // a glissando of bell-glass
    for(let i=0;i<n;i++){const m=base+PENTA[i%5]+12*Math.floor(i/5);ping(hz(m),t+i*.07+Math.random()*.02,1.6,.022,pan+i*.04);ping(hz(m)*2.01,t+i*.07,.5,.006,pan);}};
  const chime=t=>{const tubes=[72,76,79,81,84],pan=Math.random()*.8-.4;  // a few tubes knocked by the wind
    for(let i=0,at=t;i<3+Math.floor(Math.random()*4);i++,at+=.25+Math.random()*.6){const f=hz(tubes[Math.floor(Math.random()*tubes.length)]);ping(f,at,3,.03,pan);ping(f*2.76,at,1.2,.008,pan);}};
  const sleigh=t=>{const pass=7,p=context.createStereoPanner(),g=context.createGain(),band=context.createBiquadFilter(),from=Math.random()<.5?-1:1;  // far off, crossing
    band.type='highpass';band.frequency.value=5000;p.pan.setValueAtTime(from*.9,t);p.pan.linearRampToValueAtTime(-from*.9,t+pass);
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.05,t+pass*.5);g.gain.linearRampToValueAtTime(0,t+pass);band.connect(g).connect(p).connect(level);
    for(let at=t;at<t+pass;at+=.16+Math.random()*.05){const s=context.createBufferSource(),e=context.createGain();s.buffer=noise;
      e.gain.setValueAtTime(0,at);e.gain.linearRampToValueAtTime(.6,at+.003);e.gain.exponentialRampToValueAtTime(.001,at+.12);s.connect(e).connect(band);s.start(at,Math.random(),.15);s.onended=()=>{s.disconnect();e.disconnect();};
      if(Math.random()<.5)ping(2900+Math.random()*900,at,.25,.004,from*.5);}
    setTimeout(()=>{band.disconnect();g.disconnect();p.disconnect();},(pass+1)*1000);};
  let on=false,calm=0,next={sparkle:0,chime:0,sleigh:0};
  const apply=()=>level.gain.setTargetAtTime(on?gain*calm:0,context.currentTime,on?1.2:.5);
  return {
    set(v){on=v;if(on){const now=context.currentTime;next={sparkle:now+6,chime:now+14,sleigh:now+30};}apply();},
    calm(k){k=Math.max(0,Math.min(1,k));if(Math.abs(k-calm)>.05){calm=k;apply();}},
    update(){
      if(!on||context.state!=='running')return;
      const now=context.currentTime;
      if(Math.random()<.01)air.gain.setTargetAtTime(.015+Math.random()*.04,now,2);
      if(calm<.3)return;  // events wait for a quiet moment
      if(now>=next.sparkle){sparkle(now);next.sparkle=now+18+Math.random()*22;}
      if(now>=next.chime){chime(now);next.chime=now+25+Math.random()*30;}
      if(now>=next.sleigh){sleigh(now);next.sleigh=now+70+Math.random()*60;}
    },
    dispose(){breeze.stop();level.disconnect();},
  };
}

/** Mugs knocked together at a place (sim coordinates {x, y, z}), heard through `out`: two or three bright ceramic tinks. */
export function createClinks(context,out){
  return (at,delay=0)=>{
    const p=context.createPanner(),g=context.createGain();p.panningModel='HRTF';p.refDistance=6;p.positionX.value=at.x;p.positionY.value=at.z+1;p.positionZ.value=-at.y;
    g.gain.value=.5;g.connect(p).connect(out);const t=context.currentTime+delay,f=1900+Math.random()*700;
    for(let i=0;i<2+Math.floor(Math.random()*2);i++)for(const [k,v,d] of [[1,.07,.25],[2.4,.04,.12],[4.1,.02,.06]]){const o=context.createOscillator(),e=context.createGain(),s=t+i*.05+Math.random()*.02;
      o.frequency.value=f*k*(1+i*.03);e.gain.setValueAtTime(0,s);e.gain.linearRampToValueAtTime(v,s+.002);e.gain.exponentialRampToValueAtTime(.0002,s+d);o.connect(e).connect(g);o.start(s);o.stop(s+d+.05);}
    setTimeout(()=>{g.disconnect();p.disconnect();},(delay+1.2)*1000);
  };
}

/** The guests' party moments, as a plan to play: a list of {who (index into the singers), delay_s, voice (soundscape.meow's)},
 * {who, delay_s, clink: true} or {who, delay_s, move: 'hop'|'cheer'|'sway', dur_s} (folk.js flourishes). `n` is how many cats stand together (1+). Kinds:
 *  carol  the group sings a carol's first line in meows, then cheers;   solo   one starts it, the rest join for the end;
 *  chase  two giggle at each other in quick chirps;                      toast  mugs clink, then happy trills;
 *  cheer  rising yowls all round.  Melodies come from SONGS; G4 sings at the recording's own pitch. */
export const PARTY=['carol','solo','chase','toast','cheer'];
const LINES={wish:[0,9],jingle:[0,11],deck:[0,8]};
export function planParty(kind,n,rand=Math.random){
  const out=[],rate=m=>2**((m-67)/12),jit=a=>(rand()*2-1)*a;
  const cheer=(from,who)=>{for(const w of who){const d=from+rand()*.4;out.push({who:w,delay_s:d,voice:{offset:0,length:.45,rate:1.05+rand()*.25,bend:[1,1.45],gain:.4}},{who:w,delay_s:Math.max(0,d-.15),move:'cheer',dur_s:.7});}};
  const line=()=>{const names=Object.keys(LINES),name=names[Math.floor(rand()*names.length)],song=SONGS[name],[a,b]=LINES[name];
    let t=0;return song.notes.slice(a,b).map(([m,beats])=>{const at=t;t+=beats*song.beat_s*1.15;return {m,at,len:Math.min(.42,beats*song.beat_s*1.05)};});};
  const sing=(who,notes,gain)=>{const tune=1+jit(.025),last=notes.at(-1);for(const {m,at,len} of notes)out.push({who,delay_s:Math.max(0,at+jit(.03)),voice:{offset:0,length:len,rate:rate(m)*tune,gain}});
    out.push({who,delay_s:notes[0].at,move:'sway',dur_s:last.at+last.len-notes[0].at+.4});};
  const all=[...Array(Math.max(1,n)).keys()];
  if(kind==='carol'){const notes=line(),end=notes.at(-1).at+notes.at(-1).len;for(const w of all.slice(0,5))sing(w,notes,.32);cheer(end+.35,all.slice(0,5));}
  else if(kind==='solo'){const notes=line(),end=notes.at(-1).at+notes.at(-1).len;sing(0,notes,.42);for(const w of all.slice(1,5))sing(w,notes.slice(-2),.3);cheer(end+.4,all.slice(0,5));}
  else if(kind==='chase'){const pair=[0,Math.min(1,n-1)];for(let i=0,t=0;i<6+Math.floor(rand()*5);i++,t+=.16+rand()*.2){out.push({who:pair[i%2],delay_s:t,voice:{offset:0,length:.16,rate:1.35+i*.04+jit(.08),bend:[1,1.25],gain:.45}});if(i%4<2)out.push({who:pair[i%2],delay_s:t,move:'hop',dur_s:.42});}}
  else if(kind==='toast'){for(const w of all.slice(0,5))out.push({who:w,delay_s:rand()*.25,clink:true});for(const w of all.slice(0,5)){const d=.5+rand()*.5;out.push({who:w,delay_s:d,voice:{offset:0,length:.22,rate:1.3+jit(.12),bend:[1.1,1.4,1.2],gain:.38}},{who:w,delay_s:d,move:'hop',dur_s:.45},{who:w,delay_s:d+.45,move:'sway',dur_s:2.2});}}
  else if(kind==='cheer')cheer(0,all.slice(0,6));
  return out.sort((x,y)=>x.delay_s-y.delay_s);
}
