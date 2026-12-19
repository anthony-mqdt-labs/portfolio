/** Who has the player's attention. The systems that want him, highest first; a lower one gives way to a higher.
 *
 *   scene  a conversation on screen (the courier's talk, juno's invitation)
 *   lead   someone is taking him somewhere (pip or hollis showing the way; juno's offer and her lesson)
 *   tag    the game of tag he is in
 *   hide   hide-and-seek
 *
 * Giving way is each system's own business, and is never a cut: tag holds through a scene and goes on after it, and is
 * called off without hard feelings for a lead (tag.js); hide-and-seek does the same (hide.js); neither starts under one.
 * world.claims: {[name]: true} for what is claimed from outside the cats' world; a game of tag counts by being on.
 */
export const RANKS=Object.freeze(['scene','lead','tag','hide']);

export function claim(world,name,on){
  if(!RANKS.includes(name))throw new Error(`Unknown claim: ${name}`);
  (world.claims??={})[name]=!!on;
}

/** The highest system above `name` that has the player now, or null: `name` may go on. */
export function outranked(world,name){
  const held=k=>world.claims?.[k]||k==='tag'&&!!world.tag&&!world.tag.out;
  return RANKS.slice(0,RANKS.indexOf(name)).find(held)??null;
}
