/** A neighbour's scene on screen (S2 A6, A14): while a cat says its piece the two of them are put on their marks behind a
 * cut to black and filmed shot by shot (scene-shots.js), and the player stands still; E or X moves on, Esc or Leave
 * ends it. Then a plain screen says what came of it, and play resumes. What counts as a scene, its words and the
 * summary are shared/story/courier.js's; this only films them.
 * The placeholder screen is the seam a diegetic transition replaces later.
 */
import {gamePad} from './pad.js';
import {playNow} from './play-clock.js';
import {block,creep,frame,pickShot} from './scene-shots.js';
import {perform} from '../../../shared/npc/visemes.js';
import {safeWalkGround} from '../../../shared/activities/walk.js';

const SUMMARY_S=2,SKIP_S=.6,now=()=>playNow()/1000;

/** `courier`: the courier (shared/story/courier.js). `press()`: neighbours.press. `meow(at)`: a cat noise there. `listener`: the player's character (character.js), who hears each line.
 * `figure(id)`: a cat's model. `sun()`: [x, y] toward the sun, or null. `cover(x, y, z)`: how deep in ferns a spot is, 0..1. `playerHeight`: his, metres. */
export function createTalkScene({camera,canvas,navigation,world,courier,press,meow,soundscape,sun=()=>null,cover=()=>0,figure=()=>null,listener=null,playerHeight=1.25}){
  const box=Object.assign(document.createElement('div'),{className:'talk-scene',hidden:true});
  box.innerHTML='<div class="bar"></div><div class="bar low"></div><div class="line"><strong></strong><p aria-live="polite"></p><small>E / X to go on · Esc to leave <button type="button">Leave</button></small></div><div class="cut"></div>';
  const who=box.querySelector('strong'),words=box.querySelector('p'),cut=box.querySelector('.cut');
  const card=Object.assign(document.createElement('div'),{className:'scene-summary',hidden:true});
  card.innerHTML='<strong></strong><p></p>';
  document.body.append(box,card);
  // The card keeps the wall clock (less any pause): frame time is clamped, and on a slow frame rate 2 s of it can be 10.
  let saved=null,cat=null,peak=null,showing=0,age=0,shownAt=0,pad=[false,false];
  /** A pad's X and B, held or not (navigation does not read the pad while suspended). */
  const buttons=()=>{const p=gamePad();return [!!p?.buttons[2]?.pressed,!!p?.buttons[1]?.pressed];};

  /** Who stands where, for scene-shots.js. */
  const of=(s,h)=>({x:s.x,y:s.y,z:s.z,h}),pair=()=>[of(navigation.state,playerHeight),of(cat.body.state,cat.height_m??1.4)];
  let side=1,shot=null,lines=0,since=0,tackle=[];
  function open(id){
    cat=world.cats.find(c=>c.id===id);saved={fov:camera.fov};lines=0;shot=null;
    navigation.suspend(true);soundscape?.setDialogueActive(true);box.hidden=false;pad=buttons();
    // Behind the cut: both on their marks, the wagon beside him out of the way.
    const [p,c]=pair(),marks=block(p,c,{floor:navigation.sampleFloor,hitTest:world.hitTest,sun:sun(),cover,
      stand:(x,y)=>safeWalkGround(x,y,world.walk,world.height,world.hitTest),
      others:world.cats.filter(o=>o!==cat&&o.body.mode==='walk').map(o=>o.body.state)});
    side=marks.side;
    if(marks.clear){navigation.placeOnFoot(marks.player.x,marks.player.y,marks.player.heading);courier.mark(marks.cat,marks.player,side);}
    // A fisher lays the rod down to talk: its float hangs right across the face.
    tackle=[];figure(id)?.traverse(o=>{if(/^(rod|reel|line|float)$/.test(o.name)&&o.visible){o.visible=false;tackle.push(o);}});
    cut.classList.remove('go');void cut.offsetWidth;cut.classList.add('go');
  }
  function close(){
    navigation.faceToward(null);listener?.hear(null);for(const o of tackle)o.visible=true;
    camera.fov=saved.fov;camera.updateProjectionMatrix();
    const s=navigation.state;navigation.placeOnFoot(s.x,s.y,s.heading);  // the chase camera starts again behind him
    saved=cat=shot=null;box.hidden=true;soundscape?.setDialogueActive(false);
  }
  /** The camera for this frame: a new shot on a new line, else the one running, creeping in. It follows no one. */
  function film(t,dt){
    if(t.line!==lines){
      lines=t.line;since=0;shot=frame(pickShot({n:lines-1,beat:t.beat,peak:t.peak},shot?.kind),...pair(),side);
      who.textContent=cat.name;words.textContent=t.text;if(cat.said)listener?.hear(perform(cat.said.text,cat.said),-(cat.said.lead??0));
    }
    since+=dt;
    const [x,y,z]=creep(shot,since),floor=navigation.sampleFloor(x,y)+.6,[ax,ay,az]=shot.aim;
    camera.position.set(x,Math.max(z,floor),-y);camera.lookAt(ax,az,-ay);camera.fov=shot.fov;
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
  }
  /** The plain screen between the scene and play; the camera is put back behind it. */
  function summarise({title,quote}){
    card.querySelector('strong').textContent=title;card.querySelector('p').textContent=quote?`“${quote}”`:'';
    card.hidden=false;showing=SUMMARY_S;age=0;shownAt=now();navigation.suspend(true);
  }
  function resume(){card.hidden=true;showing=0;navigation.suspend(false);canvas.focus();}
  const go=()=>{if(saved)press();else if(showing&&age>SKIP_S)resume();};
  const leave=()=>{if(saved)courier.leave();else if(showing&&age>SKIP_S)resume();};

  function key(event){
    if(!saved&&!showing||event.repeat)return;
    const on={KeyE:go,KeyX:go,Enter:go,Escape:leave}[event.code];
    if(!on)return;
    event.preventDefault();event.stopImmediatePropagation();on();
  }
  box.querySelector('button').addEventListener('click',leave);
  card.addEventListener('click',()=>{if(age>SKIP_S)resume();});
  window.addEventListener('keydown',key,true);

  return {
    get cinematic(){return !!saved;},get shot(){return shot?.kind??null;},
    update(dt){
      const t=courier.talking;
      if(t?.scene&&!saved)open(t.cat);
      if(saved&&!t?.scene)close();
      const ended=courier.takeScene();if(ended)summarise(ended);
      if(saved){
        const g=cat.body.state;navigation.faceToward({x:g.x,y:g.y,z:g.z+(cat.height_m??1.4)*.88},dt);
        film(t,dt);
        if(t.peak&&peak!==t.text){peak=t.text;meow(g);}
        // X goes on and B leaves, on the press; one held when the scene opened does nothing.
        const now=buttons();if(now[0]&&!pad[0])go();if(now[1]&&!pad[1])leave();pad=now;
      }
      if(showing){age=now()-shownAt;if(age>=showing)resume();}
    },
    dispose(){window.removeEventListener('keydown',key,true);box.remove();card.remove();},
  };
}
