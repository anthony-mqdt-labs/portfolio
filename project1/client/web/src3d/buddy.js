/** `home`: where his homestead stands, [x, y]. `update`'s `facts` are what is true now, `time` the folk clock, `busy` that someone else is talking.
 *
 * Kuri in the world: shared/npc/buddy.js decides, hedgehog.js moves the puppet, and this places him, shows his words and
 * logs what he did. `update(dt, player)` once a frame after Ronin has moved; `player` as stepBuddy takes it. */
import * as T from '../vendor/three.module.min.js';
import {createBuddy,stepBuddy} from '../../../shared/npc/buddy.js';
import {createHedgehog} from './hedgehog.js';

const WORDS_M=26,DRAW_M=160;

export function createBuddyLayer({config,bible,story,home,asset,walk,height,drawnHeight,hitTest,scene,camera,canvas,log}){
  const puppet=createHedgehog(asset),object=puppet.object;object.visible=false;scene.add(object);
  const seconds=Object.fromEntries(Object.entries(puppet.clips).map(([n,c])=>[n,c.duration]));
  const buddy=createBuddy({config:{...config,seconds,home:{...config.home,xy_m:home}},bible,story,walk}),frustum=new T.Frustum(),view=new T.Matrix4(),ball=new T.Sphere(new T.Vector3(),1.3),v=new T.Vector3();
  const goal=new T.Quaternion(),up=new T.Vector3(0,1,0);let act=0,line=0,lift=null;
  const inView=(x,y,z)=>{view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);frustum.setFromProjectionMatrix(view);ball.center.set(x,z+.8,-y);return frustum.intersectsSphere(ball);};
  const world={height,floorHeight:height.floorHeight,waterAt:height.waterAt,hitTest,seen:inView};
  // His words, in the paper bubble the cats' talk has (its style is folk.js's).
  const label=document.createElement('div'),name=document.createElement('span'),said=document.createElement('span');
  label.className='folk-label talk';label.hidden=true;name.textContent=config.name;said.className='said';label.append(name,said);canvas.parentElement.appendChild(label);
  let bubble=null,size=null;  // where his words are on screen, for the cats' labels to keep clear of (label-spread.js)
  function words(quiet){
    bubble=null;const s=buddy.state;label.hidden=quiet||!buddy.said||!object.visible||camera.position.distanceTo(object.position)>WORDS_M;if(label.hidden)return;
    if(said.textContent!==buddy.said.text){said.textContent=buddy.said.text;size=null;}
    v.set(s.x,object.position.y+config.height_m+.28,-s.y).project(camera);if(v.z>1||Math.abs(v.x)>1.05||Math.abs(v.y)>1.05){label.hidden=true;return;}
    const w=canvas.parentElement.clientWidth,h=canvas.parentElement.clientHeight;
    const x=(v.x*.5+.5)*w,y=(-v.y*.5+.5)*h;size??=[label.offsetWidth,label.offsetHeight];bubble={x,y,w:size[0],h:size[1],rank:0};
    label.style.transform=`translate3d(${Math.round(x)}px,${Math.round(y)}px,0) translate(-50%,-100%)`;
  }
  return {buddy,puppet,object,label,get bubble(){return bubble;},
    update(dt,player,{quiet=false,busy=false,facts=[],time,post=null}={}){
      Object.assign(world,{facts,time,post,busy:quiet||busy});
      stepBuddy(buddy,dt,player,world);
      for(const e of buddy.events)log?.info({component:'buddy',...e});
      const s=buddy.state;if(!buddy.visible||!s){object.visible=false;label.hidden=true;bubble=null;puppet.hush();return;}
      const swims=s.mode==='swim',far=camera.position.distanceTo(v.set(s.x,s.z,-s.y));
      // On his feet he stands on the ground as it is drawn; a step in it is eased, not jumped.
      const z=!swims&&s.grounded!==false?drawnHeight(s.x,s.y)??s.z:s.z,on=s.deck?s.z:z;
      lift=lift===null||buddy.moved||s.grounded===false||swims?on:Math.abs(on-lift)>.9?on:lift+(on-lift)*(1-Math.exp(-dt*22));
      object.position.set(s.x,lift,-s.y);goal.setFromAxisAngle(up,s.heading+Math.PI/2);
      if(buddy.moved){object.quaternion.copy(goal);puppet.settle();}else object.quaternion.slerp(goal,1-Math.exp(-dt*11));
      object.visible=far<DRAW_M&&inView(s.x,s.y,s.z);
      const a=buddy.act;
      if(a.travel)puppet.travel(s.speed);
      else if(a.u!==null&&a.u!==undefined)puppet.play(a.clip,{at:a.u,fade:.09});
      else puppet.play(a.clip,{again:a.id!==act&&!!a.once&&a.clip===puppet.clip,fade:a.clip==='ball_roll'?.22:.25});
      act=a.id;
      if(buddy.said&&buddy.said.id!==line){line=buddy.said.id;puppet.say(buddy.said.text,buddy.said);}
      if(object.visible)puppet.update(dt,{speed:s.speed,look:buddy.look,facing:2*Math.atan2(object.quaternion.y,object.quaternion.w)-Math.PI/2,
        ground:!swims&&s.grounded!==false&&!s.deck?drawnHeight:null,camera,height_px:canvas.height,wet:swims?1:0});
      else puppet.settle();
      words(quiet);
    },
    dispose(){puppet.dispose();label.remove();}};
}
