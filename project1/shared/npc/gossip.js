/** B7: cats pass on what they know of the player when they chat, so news gets about: tumble in front of tobu and
 * ume may mention it later. Deterministic, plain memory.js entries, rules in folk.json mind.gossip.
 *
 * At the end of a chat the teller passes up to per_chat of its strongest memories about the player, of the kinds
 * worth telling, that the listener does not already have. The listener keeps each as second-hand (`from`: the
 * teller, `heard_t`: when), at fade of the weight; news too faint (under min_weight) is not passed on. A story
 * is the same story however it arrives (same kind and time), so twice told is once heard. */
import {record} from './memory.js';

export function pass(world,teller,listener){
  const g=world.config.mind.gossip,a=teller.mind.memory,b=listener.mind.memory;if(!a||!b)return [];
  const knows=e=>b.events.some(x=>x.kind===e.kind&&x.subject===e.subject&&x.t===e.t);
  const news=a.events.filter(e=>e.subject==='player'&&g.kinds.includes(e.kind)&&e.weight>=g.min_weight&&e.from!==listener.id&&!knows(e))
    .sort((x,y)=>y.weight-x.weight||y.t-x.t).slice(0,g.per_chat);
  for(const e of news)record(b,{...e,weight:e.weight*g.fade,from:teller.id,heard_t:world.time});
  return news.map(e=>e.kind);
}
