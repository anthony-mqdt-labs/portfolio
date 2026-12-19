/** A music box in the pyramid: "Deck the Halls" (trad. Welsh), plucked quietly, then a rest. Heard close by only.
 * `out` is the soundscape's bus; nothing is loaded.
 */
const LINE=[[5,1.5],[4,.5],[3,1],[2,1],[1,1],[2,1],[3,1],[1,1]],FA=[[2,.5],[3,.5],[4,.5],[2,.5],[3,1.5],[2,.5],[1,1],[0,1],[1,2]];
export const TUNE=[...LINE,...FA,...LINE,...FA,[2,1.5],[3,.5],[4,1],[2,1],[3,1.5],[4,.5],[5,1],[2,1],[3,.5],[4.5,.5],[5,1],[6,.5],[7,.5],[8,1],[7,1],[6,1],[5,2],...LINE,[6,.5],[6,.5],[6,.5],[6,.5],[5,1.5],[4,.5],[3,1],[2,1],[1,2]];
const SEMITONES={0:-1,1:0,2:2,3:4,4:5,4.5:6,5:7,6:9,7:11,8:12};  // scale degree (0: the seventh below) to semitones over the key

export function createMusicBox(context,out,position,{gain,ref_m,beat_s,rest_s}){
  const panner=context.createPanner();panner.panningModel='HRTF';panner.distanceModel='inverse';panner.refDistance=ref_m;panner.rolloffFactor=1.6;panner.maxDistance=120;
  panner.positionX.value=position[0];panner.positionY.value=position[1]+3;panner.positionZ.value=position[2];
  const level=context.createGain();level.gain.value=0;level.connect(panner).connect(out);
  let next=0,when=0;
  const pluck=(hz,t)=>{for(const [k,g,fade] of [[1,1,1.7],[3.01,.22,.6],[5.4,.07,.25]]){const o=context.createOscillator(),e=context.createGain();o.frequency.value=hz*k;
    e.gain.setValueAtTime(0,t);e.gain.linearRampToValueAtTime(g,t+.004);e.gain.exponentialRampToValueAtTime(.0005,t+fade);o.connect(e).connect(level);o.start(t);o.stop(t+fade+.02);o.onended=()=>{o.disconnect();e.disconnect();};}};
  return {set(on){level.gain.setTargetAtTime(on?gain:0,context.currentTime,.5);},
    update(near){
      if(!near||context.state!=='running')return;
      const now=context.currentTime;if(when<now-.2)when=now+.1;  // back after a pause: go on from here, don't catch up
      while(when<now+.25){const [degree,beats]=TUNE[next];pluck(698.46*2**(SEMITONES[degree]/12),when);when+=beats*beat_s;if(++next===TUNE.length){next=0;when+=rest_s;}}
    },
    dispose(){level.disconnect();}};
}
