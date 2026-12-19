/** How a conversation is filmed: where the two stand, and the camera for each line. Pure, world metres, x east,
 * y north, z up. talk-scene.js plays it.
 *
 * The grammar is film's plainest. A scene opens on both of them (two), then cuts between over his shoulder to whoever is
 * speaking (over) and back over theirs to him (reverse); the line that matters is a close-up (close); the last one
 * pulls back (wide). Every camera stays on one side of the line between them, so each always faces the same way
 * on screen. Each shot creeps in a little, and changes are cuts, on a new line.
 */
/** gap_m: how far apart they stand. fov: degrees, vertical. push: how far a shot creeps in, of its length, over push_s. */
const GAP=1.75,PUSH_S=9;
export const SHOTS=Object.freeze({
  two:{fov:38,push:.1},over:{fov:33,push:.05},reverse:{fov:33,push:.05},close:{fov:33,push:.09},wide:{fov:40,push:-.1},
});
const dirs=(n,from=0)=>Array.from({length:n},(_,k)=>from+k/n*2*Math.PI);

/** The camera of `kind` for `player` and `cat` ({x, y, z, h: height}) on `side` (1 or -1): {from, aim, fov}. */
export function frame(kind,player,cat,side){
  const dx=cat.x-player.x,dy=cat.y-player.y,d=Math.hypot(dx,dy)||1,a=[dx/d,dy/d],n=[-a[1]*side,a[0]*side];
  const at=(o,along,across,z)=>[o.x+a[0]*along+n[0]*across,o.y+a[1]*along+n[1]*across,z];
  const mid={x:(player.x+cat.x)/2,y:(player.y+cat.y)/2,z:(player.z+cat.z)/2},head=(o,k=.82)=>o.z+o.h*k;
  const shot={
    // Aimed low: the words take the bottom third of the screen, so the faces sit in the top half.
    two:[at(mid,-.25,3.4,mid.z+1.6),at(mid,0,0,mid.z+.74)],
    // Looking room: whoever speaks sits off centre, with space the way they face.
    over:[at(player,-1.75,1.2,head(player,1.2)),at(cat,-.3,-.1,head(cat,.66))],
    reverse:[at(cat,1.75,1.2,head(cat,1.2)),at(player,.3,-.1,head(player,.66))],
    close:[at(cat,-1.6,1.05,head(cat,.95)),at(cat,-.05,-.04,head(cat,.75))],
    wide:[at(mid,-1.2,5.4,mid.z+2.5),at(mid,0,0,mid.z+.4)],
  }[kind];
  return {kind,from:shot[0],aim:shot[1],fov:SHOTS[kind].fov};
}

/** Which shot the next line gets. `n`: how many lines came before it in this scene. */
export function pickShot({n,beat=null,peak=false},last=null){
  if(n===0)return 'two';
  if(beat==='scene_closing')return 'wide';
  if(peak||beat==='opening_parcel')return last==='close'?'over':'close';
  return last==='over'?'reverse':'over';
}

/** The camera `t` seconds into a shot: [x, y, z]. */
export function creep({kind,from,aim},t){
  const k=Math.min(1,t/PUSH_S),e=SHOTS[kind].push*k*(2-k);
  return from.map((v,i)=>v+(aim[i]-v)*e);
}

/** Blocking: marks for the two of them near where they met, and the side to film from, so that every shot is clear.
 * `stand(x, y)`: the height he could stand at there, or null. `floor(x, y)`: ground height. `hitTest(from, to, r)`: true
 * if something solid is in the way. `cover(x, y, z)`: 0 in the open to 1 deep in ferns. `sun`: [x, y] toward it, or null: they are filmed with the light on their faces.
 * Returns {player, cat, side, clear}; each with x, y, z, heading. Nothing better than where they stand: that. */
export function block(player,cat,{stand,floor,hitTest=null,cover=()=>0,sun=null,others=[]}){
  const now=Math.atan2(cat.y-player.y,cat.x-player.x);let best=null;
  const clear=(p,c,side)=>Object.keys(SHOTS).filter(k=>{
    const {from,aim}=frame(k,p,c,side);
    // Ferns stand as tall as a cat: none at the lens, nor half way along.
    if([1,.5].some(f=>cover(aim[0]+(from[0]-aim[0])*f,aim[1]+(from[1]-aim[1])*f,floor(from[0],from[1]))>.25))return false;
    return from[2]>floor(from[0],from[1])+.75&&!hitTest?.(from,aim,.2)&&!others.some(o=>Math.hypot(o.x-from[0],o.y-from[1])<1.1);
  }).length;
  // The cat keeps its place if that can be filmed; else the two of them move a few metres.
  for(const [r,angles] of [[0,[0]],[2.5,dirs(6)],[5,dirs(8)],[8,dirs(10)],[13,dirs(12)],[19,dirs(14)]]){
    for(const w of angles){
      const cx=cat.x+Math.cos(w)*r,cy=cat.y+Math.sin(w)*r,cz=r?stand(cx,cy):stand(cx,cy)??cat.z;if(!Number.isFinite(cz))continue;
      for(const turn of dirs(12,now)){
        const x=cx-Math.cos(turn)*GAP,y=cy-Math.sin(turn)*GAP,z=stand(x,y);if(!Number.isFinite(z)||Math.abs(z-cz)>.45)continue;
        const p={...player,x,y,z,heading:turn},c={...cat,x:cx,y:cy,z:cz,heading:turn+Math.PI};
        if(others.some(o=>Math.hypot(o.x-x,o.y-y)<.9||Math.hypot(o.x-cx,o.y-cy)<.9))continue;
        for(const side of [1,-1]){
          const free=clear(p,c,side),light=sun?(-Math.sin(turn)*sun[0]+Math.cos(turn)*sun[1])*side/(Math.hypot(...sun)||1):0;
          const score=free*2-(cover(x,y,z)+cover(cx,cy,cz))*3+light*.8+Math.cos(turn-now)*.5-Math.abs(z-cz)-r*.15;
          if(!best||score>best.score)best={player:p,cat:c,side,clear:free,score};
        }
      }
    }
    if(best?.clear===Object.keys(SHOTS).length&&cover(best.cat.x,best.cat.y,best.cat.z)+cover(best.player.x,best.player.y,best.player.z)<.3)break;
  }
  return best??{player,cat,side:1,clear:0};
}
