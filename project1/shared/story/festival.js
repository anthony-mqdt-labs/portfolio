/** The festival's evening (S6): who is there, and when it begins. Engine-neutral, X east, Y north, metres.
 *
 * Once the news is told and until it is over, whoever is on the guest list (shared/play/festival.json `guests`) is wished
 * to a spot of their own there while the player is about (influence.js). Their own minds pick what they do: sit, chat,
 * go and see each other. They are there before he is: a guest still elsewhere is put on its spot only while neither
 * place is in his view, or at a cut (a load, a trip). When he goes away the wish goes too, and the valley has them back.
 *
 * The evening begins when he first comes in on the ground. It waits for him, however long that takes, and nothing ends
 * it by leaving. state.js keeps `festival_t`; everything else here is worked out again after a load.
 */
import {stageOnFoot} from '../npc/folk.js';

/** cut_m: further than this between two steps is a trip, not a walk. room_m: nobody is put down on top of him. */
const CUT_M=30,ROOM_M=3,LOOK_S=1;
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

/** On from the news until it is over. */
export const festivalOpen=story=>story.news_t!==null&&story.festival_over_t===null;

export function createFestival({world,rules}){
  const {guests:g,spot_xy_m:[x0,y0]}=rules,spot={x:x0,y:y0};
  const guests=g.cats.flatMap(({cat:id,offset_m:[dx,dy],face_m:[fx,fy]=[0,0],call=null})=>{
    const cat=world.cats.find(c=>c.id===id);
    return cat?[{cat,call,x:x0+dx,y:y0+dy,heading:Math.atan2(fy-dy,fx-dx)}]:[];
  });
  let near=false,last=null,due=0;
  /** At a cut nobody sees where it was, so one in the air or on the gondola may come too. */
  const free=(c,cut=false)=>c.controller==='auto'&&(cut||c.body.mode==='walk')&&!c.hiding&&!world.tag?.cats?.includes(c.id);

  return {
    /** {[cat id]: influence} for now. */
    wishes:()=>near?Object.fromEntries(guests.map(p=>[p.cat.id,{at:[p.x,p.y],within_m:g.within_m,pull:g.pull,not:g.not,because:g.because}])):{},
    /** Is this cat at the evening, which has begun? */
    has:(story,cat)=>story.festival_t!==null&&festivalOpen(story)&&gap(cat.body.state,spot)<g.ground_m,
    /** After the folk have moved. `wish()` puts wishes() to the cats. Returns {began, caller}: the evening began this
     * step, and {cat, text} of the guest who calls out to him, or null. */
    step(story,dt,body,wish){
      const none={began:false,caller:null},cut=!last||gap(last,body)>CUT_M;last={x:body.x,y:body.y};
      const d=gap(body,spot),about=festivalOpen(story)&&d<(near?g.leave_m:g.near_m);
      if(about!==near){near=about;wish();due=0;}
      if(!near)return none;
      if(cut||(due-=dt)<=0){
        due=LOOK_S;
        for(const p of guests){
          const s=p.cat.body.state;
          if(!free(p.cat,cut)||p.cat.body.mode==='walk'&&gap(s,p)<g.ground_m||gap(body,p)<(cut?ROOM_M:g.unseen_m)||!cut&&gap(body,s)<g.unseen_m)continue;
          stageOnFoot(world,p.cat,{x:p.x,y:p.y,z:s.z,heading:p.heading});
        }
      }
      if(story.festival_t!==null||d>g.in_m||!(Math.abs(body.z-world.height(body.x,body.y))<2))return none;
      const caller=guests.filter(p=>p.call&&free(p.cat)&&gap(p.cat.body.state,body)<g.call_m).sort((a,b)=>gap(a.cat.body.state,body)-gap(b.cat.body.state,body))[0];
      return {began:true,caller:caller?{cat:caller.cat,text:caller.call}:null};
    }};
}
