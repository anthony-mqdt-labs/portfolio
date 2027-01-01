/** Seconds of the wall that count as play: `performance.now()`, less the time spent paused. For what is timed off the
 * frame's own step (a card's two seconds, the next carol) and must still stand still in a pause. */
let since=null,lost=0;
export const playNow=()=>(since??performance.now())-lost;
export function pausePlay(on){
  const now=performance.now();
  if(on)since??=now;else if(since!==null){lost+=now-since;since=null;}
}
