/** The frame rate as a windsock on a slip of map paper: it streams out straight at the full rate and hangs as frames are
 * dropped. Off until the player asks for it (settings.js `frameRate`). It reads twice a second and nothing moves in between,
 * so that it does not cost the frames it counts. */
import {WEB_FPS} from './frame-pacing.js';
const EVERY_MS=500,HANG_DEG=78,LIMP_FPS=15,STRIPES=4;

/** How far the sock hangs at a rate, in degrees: 0 streaming, HANG_DEG limp. Within two frames of full is full. */
export const droop=fps=>Math.round(HANG_DEG*Math.max(0,Math.min(1,(WEB_FPS-2-fps)/(WEB_FPS-2-LIMP_FPS))));

/** The sock from its ring out: each stripe hangs from the one before, so the turns add up to a curve. */
function stripes(k=0){
  if(k===STRIPES)return '';
  const wide=5.2-k*.8,next=wide-.8;
  return `<g class="sock-stripe"><path class="${k%2?'pale':'red'}" d="M0 ${-wide}L8 ${-next}V${next}L0 ${wide}Z"/><g transform="translate(8 0)">${stripes(k+1)}</g></g>`;
}

/** `element`: the page's <output>. `tick(time, frame)`: once a frame, with how many have been drawn in all. */
export function createFrameCounter(element){
  element.innerHTML=`<svg viewBox="0 0 48 40" aria-hidden="true"><path class="pole" d="M7 39V4M3.5 39h7"/><g transform="translate(7 10)">${stripes()}</g></svg><b>–</b><small>fps</small>`;
  const number=element.querySelector('b');let since=null,from=0;
  const clear=()=>{since=null;};
  return {clear,
    show(on){element.hidden=!on;number.textContent='–';clear();},
    tick(time,frame){
      if(element.hidden)return;
      if(since===null){since=time;from=frame;return;}
      if(time-since<EVERY_MS)return;
      const fps=Math.round(1000*(frame-from)/(time-since)),text=String(fps);
      if(number.textContent!==text){number.textContent=text;element.style.setProperty('--droop',`${droop(fps)}deg`);}
      since=time;from=frame;
    }};
}
