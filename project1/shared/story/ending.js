/** The festival's ending as it is played (ending.json): beats of lines and presses. Pure: the client draws each cue
 * (client/web/src3d/festival-ending.js) and passes the key on.
 *
 * `createEnding(script, {holdOf, name})`: `holdOf(text)` is how long a line stays up, seconds. Then:
 *   begin()      the first beat
 *   press()      the key: what a beat asks for, or on past a line that has been up long enough to be meant. True if used
 *   step(dt)     returns what happened: {cue: beat id}, {line: {who, text, act}}, {ask: words} and, once, {over: true}
 *   skip()       straight to the end
 */
const MEANT_S=.5;

export function createEnding(script,{holdOf,name='Ronin'}){
  if(script.version!==1)throw new Error(`Unsupported ending version: ${script.version}`);
  let at=-1,line=-1,left=0,up=0,asking=null,over=false,out=[];
  const beat=()=>script.beats[at];
  function next(){
    asking=null;line=-1;
    if(++at>=script.beats.length){over=true;out.push({over:true});return;}
    left=beat().wait_s??0;out.push({cue:beat().id});
  }
  /** The wait, a line or the last hold has run out. */
  function on(){
    const b=beat(),lines=b.lines??[];
    if(line<lines.length)line++;
    if(line<lines.length){const l={...lines[line],text:lines[line].text.replaceAll('{name}',name)};left=holdOf(l.text);up=0;out.push({line:l});}
    else if(b.press){asking=b.press;out.push({ask:asking});}
    else if(line===lines.length&&b.hold_s){line++;left=b.hold_s;out.push({line:null});}
    else next();
  }
  const speaking=()=>at>=0&&!over&&line>=0&&line<(beat().lines?.length??0);
  return {
    begin(){if(at<0)next();},
    press(){
      if(over||at<0)return false;
      if(asking){next();return true;}
      if(speaking()&&up>=MEANT_S){on();return true;}
      return false;
    },
    skip(){if(!over&&at>=0){over=true;asking=null;out.push({over:true});}},
    step(dt){
      if(at>=0&&!over&&!asking){up+=dt;left-=dt;if(left<=0)on();}
      const o=out;out=[];return o;
    },
    get beat(){return over||at<0?null:beat().id;},get asking(){return asking;},get over(){return over;},get playing(){return at>=0&&!over;},
  };
}
