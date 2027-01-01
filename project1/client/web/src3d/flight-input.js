/** Device mapping only. Flight meaning and response remain in shared/. */
/** A button that is held, or, for who would rather not hold, pressed once to begin and again to end. `read(down, ends)`:
 * is it on? `ends` is a press that also ends it (a jump), on the frame it comes. */
export function createHold(){
  let once=false,on=false,was=false,ended=false;
  return {set once(v){once=!!v;on=false;},clear(){on=false;},
    read(down,ends=false){
      if(down&&!was)on=!on;else if(ends&&!ended)on=false;
      was=down;ended=ends;return once?on:down;
    }};
}
export const flightDeadzone=v=>{
  const a=Math.abs(v??0);return a<=.12?0:Math.sign(v)*Math.pow(Math.min(1,(a-.12)/.88),1.35);
};
export function flightInput(pad,keys=new Set()){
  const axis=(i)=>flightDeadzone(pad?.axes[i]);
  return {
    turn:Math.max(-1,Math.min(1,Number(keys.has('KeyD'))-Number(keys.has('KeyA'))+axis(0))),
    brake:Math.max(-1,Math.min(1,Number(keys.has('KeyS'))-Number(keys.has('KeyW'))+axis(1))),
    // Independent handles: LT / RT pull partway, J / K pull fully while held.
    brakeLeft:Math.max(pad?.buttons[6]?.value??0,Number(keys.has('KeyJ'))),brakeRight:Math.max(pad?.buttons[7]?.value??0,Number(keys.has('KeyK'))),
    maneuver:keys.has('ShiftLeft')||keys.has('ShiftRight')||(pad?.buttons[1]?.pressed??false),
    throttle:Number(keys.has('KeyR'))-Number(keys.has('KeyF'))+Number(pad?.buttons[5]?.pressed??false)-Number(pad?.buttons[4]?.pressed??false),
    lookX:axis(2),lookY:axis(3),
  };
}
