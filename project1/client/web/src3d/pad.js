/** The controller, read in one place: the first connected pad, or null.
 *
 * Play reads `gamePad()`. While the game is paused it is null, and after a pause, or when a pad is plugged in, it stays
 * null until every button is up: the press that closed the menu, or one held through a lost connection, does nothing in
 * the world. The menus read `menuPad()`, which is never held back.
 */
let paused=false,waiting=false;
globalThis.addEventListener?.('gamepadconnected',()=>{waiting=true;});

export function menuPad(){return [...(globalThis.navigator?.getGamepads?.()??[])].find(p=>p?.connected)??null;}

export function gamePad(){
  const pad=paused?null:menuPad();
  if(pad&&waiting){if(pad.buttons.some(b=>b?.pressed))return null;waiting=false;}
  return pad;
}

/** What is pressed now has been used: play waits for it to come up. */
export function usedPress(){waiting=true;}

export function pausePad(on){if(paused&&!on)waiting=true;paused=!!on;}
