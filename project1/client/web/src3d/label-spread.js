/** Keeps the cats' labels off each other on screen, so a crowd round a fire can still be read.
 *
 * `labels`: [{x, y, w, h, rank, away}] in pixels, x the middle and y the bottom edge. rank 0 stays put (the talk with the
 * player, a game of tag), 1 is something said and moves up clear of the ones before it, 2 is a bare name and gives way.
 * away: it had given way or moved up last frame, so it needs a little more room to come back, and does not blink.
 * Returns, in the same order, how far up to move each one, or null: no room, do not show it. Nearer cats should come first.
 */
const GAP=4,BACK=14;
export function spreadLabels(labels){
  const out=new Array(labels.length).fill(0),placed=[];
  const order=labels.map((_,i)=>i).sort((a,b)=>labels[a].rank-labels[b].rank||a-b);
  for(const i of order){
    const l=labels[i],side=l.away?BACK:GAP,gap=l.away&&l.rank===2?BACK:GAP;let y=l.y;
    const hit=()=>placed.find(p=>Math.abs(p.x-l.x)<(p.w+l.w)/2+side&&y>p.y-p.h-gap&&y-l.h<p.y+gap);
    // Each move up clears one label for good, so there are at most as many moves as labels.
    if(l.rank===1)for(let p;(p=hit());)y=p.y-p.h-gap;
    if(l.rank&&(hit()||l.rank===1&&y!==l.y&&y-l.h<0)){out[i]=null;continue;}
    out[i]=l.y-y;placed.push({x:l.x,y,w:l.w,h:l.h});
  }
  return out;
}
