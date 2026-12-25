/** The neighbours at play: the E prompt, the parcels drawn, what the cats notice, and the saved game.
 * The rules, the words and the story are shared/story/courier.js; this feeds it and shows it.
 */
import {createCourier} from '../../../shared/story/courier.js';
import {createDeeds} from '../../../shared/npc/deeds.js';
import {createHeldItems} from './held-items.js';
import {buildWagon,placeWagon} from './wagon-model.js';
import {wagonPose} from '../../../shared/play/wagon.js';
import {createSaves,savePanel} from './save.js';

const CAST=['hollis','tobu','juno','ume'],SAVE_S=20,PROMPT_S=.1;
export const FILES=['shared/npc/witness.json','shared/play/items.json','shared/story/intro.json','shared/play/reactions.json','shared/play/wagon.json',...CAST.map(id=>`shared/npc/bibles/${id}.json`)];

/** `playerRoot`: the drawn player. `sky()`: facts the sky knows. `onWinter()`: the story has brought winter.
 * `onRide()`: E chose to ride the wagon (navigation starts the ride). `onNotice(text)`: tell the player. `onToy(event)`: a toy was used (A7; courier.js `toy_used`), to draw and sound.
 * `onRound({to})`: he takes pip's offer to go round the lake: move him to `to` ({x, y, heading}).
 * `festival`: festival.json. `onFestival()`: he has just walked in to its evening (shared/story/festival.js).
 * `available()`: false while something else has the player (a lesson, the map, a scene). */
export async function createNeighbours({fetchData,folk,placement,scene,playerRoot,sky,festival,available,onWinter,onFestival,onNotice,onToy,onRide,onRound,log=console}){
  const [rules,table,intro,reactions,wagon,...bibles]=await Promise.all(FILES.map(f=>fetchData(f)));
  const world=folk.api.world,saves=createSaves({intro,log});
  const note=(event,data)=>log.info?.(JSON.stringify({ts:new Date().toISOString(),level:'info',component:'neighbours',event,session_id:'web',pid:0,...data}));
  let due=SAVE_S,told=false,asked=0,body=null,mode=null,shown=null,bee=false,unsaid=saves.notice;
  const courier=createCourier({world,rules,bibles,intro,table,reactions,wagon,festival,sky,saved:saves.loaded,
    masts:placement.instances.filter(i=>i.kind==='mooring_mast').map(i=>i.position_m.slice(0,2)),
    onEvent:({event,...data})=>{note(event,event==='toy_used'?{item:data.item,answers:data.answers.length}:data);due=0;if(event==='toy_used')onToy?.(data);if(event==='festival_began')onFestival?.();if(event==='wagon_ride')onRide?.(data);if(event==='went_round')onRound?.(data);}});
  told=courier.winter;
  const deeds=createDeeds(),held=createHeldItems({scene,ids:Object.keys(table.items)});
  const cart=buildWagon();cart.visible=false;scene.add(cart);
  const giverRoot=folk.group.getObjectByName(`folk_${intro.giver.cat}`);
  const prompt=Object.assign(document.createElement('button'),{type:'button',className:'interact-prompt',hidden:true});
  prompt.addEventListener('click',()=>{press();prompt.blur();});document.body.append(prompt);
  const save=()=>{due=SAVE_S;try{saves.write(courier.save());}catch(e){log.error?.(JSON.stringify({ts:new Date().toISOString(),level:'error',component:'save',event:'save_failed',session_id:'web',pid:0,message:e.message}));}};
  addEventListener('pagehide',save);
  const watched=()=>world.player??body;
  /** The interact key (or X, or a click on the prompt). True if it was used, so nothing else may have it. */
  function press(){if(!body||!courier.talking&&!available())return false;const used=courier.press(mode,body);asked=0;return used;}
  /** U (or the pad's D-pad up): use the toy in his hands. True if it was used. */
  function useToy(){return !!body&&available()&&courier.use(mode,body);}
  return {courier,saves,press,useToy,
    panel:()=>savePanel({saves,current:()=>courier.save(),logs:log.exportText?()=>log.exportText():null}),
    /** A blow landed on something: the kinds it touched (shared/play/reactions.json), or plants cut. */
    whacked({kinds=[],plant=false}){
      const at=watched();if(!at||!kinds.length&&!plant)return;
      const post=kinds.some(k=>['straw_target','scarecrow','hanging_bell'].includes(k));
      courier.witness({kind:'whack',x:at.x,y:at.y,facts:[...(post?['whacked_post']:[]),...(plant||kinds.some(k=>['tall_grass','fern','dandelion'].includes(k))?['whacked_plant']:[])]});
    },
    /** After the folk have moved. `state` is the player's movement state, `flying` true under a wing, `onHead` while a bee sits on him,
     * `lesson` how juno's lesson stands (shared/story/director.js), `hold` what else has him (courier.js step). */
    update(dt,nextMode,state,{flying=false,onHead=false,lesson='idle',hold=null,put_away=false}={}){
      if(!(dt>0))return;mode=nextMode;body=state;
      if(unsaid){onNotice?.(unsaid);unsaid=null;}
      courier.step(dt,mode,body,{lesson,hold});
      if(body){
        const cats=world.cats.map(c=>c.body.state);
        for(const deed of deeds.step(dt,{flying,body,cats,ground:world.ground(body.x,body.y)}))courier.witness(deed);
        if(onHead&&!bee)courier.witness({kind:'bug_on_head',x:body.x,y:body.y});bee=onHead;
      }
      folk.api.speaker=courier.talking?.cat??null;
      const out=courier.story.parcels;
      // The wagon, where the courier keeps it (shared/play/wagon.js): behind him on foot, under him riding, or left behind.
      const w=courier.wagon;if(w)placeWagon(cart,w,(x,y)=>world.ground(x,y),mode==='wagon'&&body,mode==='wagon'?wagonPose(wagon,body):null);else cart.visible=false;
      if(put_away)cart.visible=false;
      held.update(courier.items,Object.keys(out).filter(id=>out[id].at==='giver').sort(),{player:playerRoot,giver:giverRoot,wagon:w?cart:null,plain:!!courier.talking?.scene});
      if((asked-=dt)<=0){asked=PROMPT_S;shown=available()?courier.prompt(mode,body)?.text??null:null;}
      prompt.hidden=!shown||!!courier.talking;if(shown&&prompt.dataset.text!==shown){prompt.dataset.text=shown;prompt.textContent=`${shown} · E / X`;}
      // Winter comes once ume has finished telling, not in the middle of her sentence.
      if(courier.winter&&!told&&!courier.talking){told=true;onWinter();}
      if((due-=dt)<=0)save();
    },
    dispose(){removeEventListener('pagehide',save);prompt.remove();held.dispose();cart.removeFromParent();}};
}
