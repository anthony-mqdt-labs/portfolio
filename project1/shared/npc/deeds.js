/** What the player does that a cat might remark on: movement state in, witness.js events out.
 * Engine-neutral, deterministic. Whacks and insects are the client's to report; it draws them.
 */
const OVER_M=45,CLEAR_M=70,ALOFT_M=6,LONG_S=3;

export function createDeeds(){
  let fall=null,rolling=false,flipping=false,over=false;
  /** `flying`: aloft under a wing. `cats`: [{x, y}]. `ground`: the height under the player. */
  return {step(dt,{flying,body,cats,ground}){
    const out=[],at={x:body.x,y:body.y},phase=flying?null:body.balance?.phase,jump=flying?null:body.jumpPhase;
    const hard=jump==='bounce'||jump==='tumble',down=phase==='tumble'||hard;
    // Told once he is up: how long and how hard is only known then, and the lines speak to someone getting up.
    if(down){fall??={t:0,hard:false};fall.t+=dt;fall.hard||=hard;rolling=false;}
    else if(fall&&phase!=='recover'&&phase!=='roll'){
      if(!flying)out.push({kind:'tumble',...at,facts:[...(fall.hard?['hard_tumble']:[]),...(fall.t>=LONG_S?['long_tumble']:[])]});
      fall=null;
    }
    if(phase==='roll')rolling=!fall;
    else if(rolling&&!down){rolling=false;out.push({kind:'roll',...at});}
    const flip=jump==='airborne'&&body.jumpStyle==='flip';
    if(flip&&!flipping)out.push({kind:'somersault',...at});flipping=flip;
    // Once a pass: again only after he has gone well clear of everyone.
    const near=flying&&body.z-ground>ALOFT_M?Math.min(...cats.map(c=>Math.hypot(c.x-body.x,c.y-body.y)),Infinity):Infinity;
    if(near<OVER_M&&!over){over=true;out.push({kind:'fly_over',...at,z:body.z});}else if(near>CLEAR_M)over=false;
    return out;
  }};
}
