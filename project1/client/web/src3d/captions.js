/** Captions for sounds that tell the player something and have no words of their own: who calls, and from which side.
 * Birds, wind and footsteps get none. What is said is always written, whatever this is set to. */
import {Vector3} from '../vendor/three.module.min.js';

const SHOWN_MS=3500;
/** Which side of the way he looks a thing at (dx, dy) from the eye is; `look` is [x, y] too. */
export function sideOf([lx,ly],dx,dy){
  const turn=Math.atan2(lx*dy-ly*dx,lx*dx+ly*dy)*180/Math.PI,off=Math.abs(turn);
  return off<35?'ahead':off>145?'behind you':turn>0?'to the left':'to the right';
}

/** `on()`: does the player want them? Returns `caption(text, at)`; `at` ({x, y}, metres) may be missing. */
export function createCaptions({camera,on}){
  const line=Object.assign(document.createElement('p'),{className:'sound-caption'}),look=new Vector3();
  line.setAttribute('role','status');document.body.append(line);let timer=0;
  return (text,at=null)=>{
    if(!on())return;
    camera.getWorldDirection(look);
    // Looking nearly straight down, as in the pan from the map, no side is left or right.
    line.textContent=at&&Math.hypot(look.x,look.z)>.3?`${text}, ${sideOf([look.x,-look.z],at.x-camera.position.x,at.y+camera.position.z)}`:text;
    clearTimeout(timer);timer=setTimeout(()=>{line.textContent='';},SHOWN_MS);
  };
}
