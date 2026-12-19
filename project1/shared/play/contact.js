/** Bodies that do not pass through one another: Ronin, the cats and his parked wagon. Engine-neutral, metres.
 * The world's own solids (trunks, walls) are collision.js's; these move, so they push instead of blocking: whoever
 * walks into one slides round it. A solid is a disc, {x, y, r}. */

/** Where `p` ({x, y}) with radius `r` ends up, pushed clear of every disc it overlaps: [x, y], or null if it is clear. */
export function pushClear(p,r,discs){
  let {x,y}=p,moved=false;
  for(let pass=0;pass<3;pass++){
    let worst=null,deep=1e-4;
    for(const d of discs){const o=r+d.r-Math.hypot(x-d.x,y-d.y);if(o>deep){deep=o;worst=d;}}
    if(!worst)break;
    const dx=x-worst.x,dy=y-worst.y,l=Math.hypot(dx,dy);
    // Dead centre: any way out will do, the same one every time.
    x+=(l>1e-6?dx/l:1)*deep;y+=(l>1e-6?dy/l:0)*deep;moved=true;
  }
  return moved?[x,y]:null;
}

/** The wagon's footprint as discs: its bed is about 1.6 by 1 m (wagon-model.js WAGON_SCALE). */
export const wagonDiscs=w=>[-.45,.45].map(k=>({x:w.x+Math.cos(w.heading)*k,y:w.y+Math.sin(w.heading)*k,r:.5}));
