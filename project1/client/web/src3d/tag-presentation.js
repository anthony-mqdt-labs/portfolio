/** The game of tag, shown and heard (presentation only; the rules are shared/npc/tag.js, a session the player and
 * any number of cats share). Whoever is "it" wears a chevron over the head, drawn through scenery. The rules'
 * announcements (session.feed) become banners across the screen for the game's moments (starting, being tagged or
 * tagging, a cat tuckered out, it passing on, the end), small toasts for a cat joining, a flash at the screen's edge
 * for the player's own moments, faint rings where a tag lands, and a faint dust trail along a tumble that stirs the
 * grass (gust()). Cats tagging each other get no line: the move and the marker show it. Lines state, never order:
 * "You're it!", not "catch someone!". Settled with the user on the indicators review page, 2026-12-05.
 *
 * update(dt, view, player): `view` is null or {session, feed, it ('player' or a cat id), cats: [{id, name, x, y, z,
 * height}], coming: [cats on their way], left (seconds), tags, count (id counting, or null)}; `player` {x, y, z,
 * height}. World frame (x east, y north, z up).
 *
 * sound(kind, at, detail) voices it: kind is 'coming' | 'start' | 'joining' | 'join' | 'tag' (detail {move, tagger,
 * tagged, player: the player took part, violent}) | 'you_it' | 'them_it' | 'taunt' | 'quit' | 'end', and on leaving
 * 'time_out' | 'handed' | 'bye' | 'far' | 'waved_off'; `at` {x, y, z}.
 *
 * left(result, player) shows him leaving (tag.js leave's result, with the cat's name and where it is, `at`), by how it
 * went: a banner when a cat was in it with him (stopped short, handed it, said bye), a toast when nobody was close,
 * a cat was only on its way, or he travelled off. A game he has left is not shown at all (main.js tagView). */
import * as T from '../vendor/three.module.min.js';

export const TAG_COLORS={it:'#ffb35c',free:'#9fe6ff',tired:'#c9c2e8',dust:'#cdb48a'};
const STYLE_ID='tag-presentation-style';
const WHY={time:'time\'s up',quit:'',['everyone is tuckered out']:'everyone is tuckered out',['the player left']:'you left the game'};

function overlay(parent){
  const doc=parent.ownerDocument;
  if(!doc.getElementById(STYLE_ID)){
    const style=doc.createElement('style');style.id=STYLE_ID;
    style.textContent=`
@keyframes tag-banner{0%{opacity:0;transform:translate(-50%,-40%) scale(1.8)}12%{opacity:1;transform:translate(-50%,-50%) scale(.94)}20%{transform:translate(-50%,-50%) scale(1.04)}28%,78%{opacity:1;transform:translate(-50%,-50%) scale(1)}100%{opacity:0;transform:translate(-50%,-62%) scale(.96)}}
@keyframes tag-tired{0%{opacity:0;transform:translate(-50%,-30%) scale(.9)}15%,82%{opacity:1;transform:translate(-50%,-50%) scale(1)}50%{transform:translate(-50%,-48%) scale(1.01) rotate(-1deg)}100%{opacity:0;transform:translate(-50%,-40%) scale(.97)}}
@keyframes tag-flash{0%{opacity:0}10%{opacity:1}100%{opacity:0}}
@keyframes tag-pulse{0%,100%{transform:translateX(-50%) scale(1)}50%{transform:translateX(-50%) scale(1.08)}}
@keyframes tag-still{0%,85%{opacity:1}100%{opacity:0}}
@keyframes tag-toast{0%{opacity:0;transform:translateY(-6px)}12%,80%{opacity:1;transform:none}100%{opacity:0}}
.tag-banner{position:absolute;left:50%;top:34%;pointer-events:none;text-align:center;white-space:nowrap;z-index:8;font:800 46px/1.05 system-ui,sans-serif;letter-spacing:.02em;text-shadow:0 2px 0 #0008,0 0 24px currentColor;animation:tag-banner 2.6s ease-out forwards}
.tag-banner.tired{font-size:40px;animation:tag-tired 4s ease-in-out forwards}
.tag-banner small{display:block;margin-top:8px;font:600 18px/1.2 system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px #000c;letter-spacing:0}
.tag-flash{position:absolute;inset:0;pointer-events:none;z-index:7;animation:tag-flash .9s ease-out forwards}
.tag-status{position:absolute;left:50%;top:38px;transform:translateX(-50%);pointer-events:none;z-index:8;padding:6px 16px;border-radius:999px;font:700 17px/1.2 system-ui,sans-serif;color:#10131a;white-space:nowrap;box-shadow:0 2px 10px #0006}
.tag-status.hurry{animation:tag-pulse .5s ease-in-out infinite}
.tag-aloud{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.tag-toasts{position:absolute;left:50%;top:78px;transform:translateX(-50%);pointer-events:none;z-index:8;display:flex;flex-direction:column;align-items:center;gap:4px}
.tag-toast{padding:3px 12px;border-radius:999px;background:rgba(10,14,22,.72);color:#fff;font:600 14px/1.25 system-ui,sans-serif;white-space:nowrap;animation:tag-toast 2.8s ease-out forwards}
/* Reduced motion (settings.js): what is said stays, and nothing moves, beats or flashes. */
:root[data-motion="reduced"] .tag-banner{transform:translate(-50%,-50%);animation-name:tag-still}
:root[data-motion="reduced"] .tag-toast{animation-name:tag-still}
:root[data-motion="reduced"] .tag-status.hurry{animation:none}
:root[data-motion="reduced"] .tag-flash{display:none}`;
    doc.head.appendChild(style);
  }
  const status=doc.createElement('div');status.className='tag-status';status.hidden=true;parent.appendChild(status);
  const toasts=doc.createElement('div');toasts.className='tag-toasts';parent.appendChild(toasts);
  // The banner comes and goes as a new element, so what it says is said again here, for a screen reader only.
  const aloud=doc.createElement('div');aloud.className='tag-aloud';aloud.setAttribute('role','status');toasts.setAttribute('role','status');parent.appendChild(aloud);
  // Removed on a timer, not animationend: a paused animation (hidden, or a background tab) would never end.
  const expire=(el,seconds)=>setTimeout(()=>el.remove(),seconds*1000);
  return {
    status,
    banner(text,sub,color,kind=''){
      const el=doc.createElement('div');el.className=`tag-banner ${kind}`;el.style.color=color;el.textContent=text;
      if(sub){const s=doc.createElement('small');s.textContent=sub;el.appendChild(s);}
      aloud.textContent=[text,sub].filter(Boolean).join('. ');
      parent.querySelectorAll('.tag-banner').forEach(old=>old.remove());
      parent.appendChild(el);expire(el,kind==='tired'?4:2.6);
    },
    toast(text){
      const el=doc.createElement('div');el.className='tag-toast';el.textContent=text;toasts.appendChild(el);
      while(toasts.children.length>3)toasts.firstChild.remove();
      expire(el,2.8);
    },
    flash(color){
      const el=doc.createElement('div');el.className='tag-flash';el.style.boxShadow=`inset 0 0 140px 40px ${color}`;
      parent.appendChild(el);expire(el,.9);
    },
    dispose(){status.remove();toasts.remove();aloud.remove();parent.querySelectorAll('.tag-banner,.tag-flash').forEach(el=>el.remove());}
  };
}

/** Seen through everything, unfogged, unlit. */
const glow=color=>new T.MeshBasicMaterial({color,transparent:true,depthTest:false,depthWrite:false,fog:false,side:T.DoubleSide});

export function createTagPresentation({scene,parent,camera=null,sound=()=>{}}){
  const ui=parent?overlay(parent):null;
  // The "it" marker: a turning downward chevron over the head, with a faint, still halo.
  const marker=new T.Group();marker.name='tag_it_marker';marker.visible=false;marker.renderOrder=999;
  const cone=new T.Mesh(new T.ConeGeometry(.2,.42,4),glow(TAG_COLORS.it));cone.rotation.x=Math.PI;
  const halo=new T.Mesh(new T.RingGeometry(.3,.36,40),glow(TAG_COLORS.it));halo.rotation.x=-Math.PI/2;halo.position.y=.32;halo.material.opacity=.18;
  for(const m of [cone,halo])m.renderOrder=999;
  marker.add(cone,halo);scene.add(marker);
  // Faint rings spreading from a tag (barely there: the move is the event); tan ones for dust.
  const bursts=[],ringGeometry=new T.RingGeometry(.86,1,64);
  function burst(at,color,{delay=0,size=1,opacity=.2,gust=0}={}){
    for(const d of [0,.12]){
      const mesh=new T.Mesh(ringGeometry,glow(color));mesh.renderOrder=998;mesh.rotation.x=-Math.PI/2;
      mesh.position.set(at.x,at.z+.15,-at.y);mesh.visible=false;scene.add(mesh);
      bursts.push({mesh,t:-delay-d,size,opacity,gust:d?0:gust,at});
    }
  }
  let session=null,seen=0,markerAt=null,markerFrom=null,flight=1,clock=0,nextTaunt=0,lastIt=null,active=false,puff=null;
  const announcedComing=new Set();
  const top=who=>new T.Vector3(who.x,who.z+(who.height??1.2)+.7,-who.y);
  const nameOf=(view,id,names)=>id==='player'?'You':names.get(id)??view?.cats.find(c=>c.id===id)?.name??id;

  function announce(entry,view,player,names,where){
    const at=id=>id==='player'?player:where.get(id)??player,mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:Math.min(a.z,b.z)});
    const name=id=>nameOf(view,id,names);
    switch(entry.kind){
      case 'start':
        ui?.banner('Tag!',entry.it==='player'?'You\'re it!':`${name(entry.it)} is it`,TAG_COLORS.it);ui?.flash(TAG_COLORS.it);
        burst(at(entry.it),TAG_COLORS.it);sound('start',at(entry.it));break;
      case 'joining':ui?.toast(`${name(entry.cat)} wants to join!`);sound('joining',at(entry.cat));break;
      case 'join':ui?.toast(`${name(entry.cat)} joins the game!`);burst(at(entry.cat),TAG_COLORS.free,{size:.5});sound('join',at(entry.cat));break;
      case 'tag':{
        const {tagger,tagged,move}=entry,player=tagger==='player'||tagged==='player',place=mid(at(tagger),at(tagged));
        if(tagged==='player'){ui?.banner('You\'re it!','',TAG_COLORS.it);ui?.flash(TAG_COLORS.it);}
        else if(tagger==='player'){ui?.banner(`Tagged ${name(tagged)}!`,'',TAG_COLORS.free);ui?.flash(TAG_COLORS.free);}
        burst(place,player?(tagged==='player'?TAG_COLORS.it:TAG_COLORS.free):TAG_COLORS.it,{size:player?1:.6});
        // Dust along the roll, nearly clear; each puff presses the grass aside as it goes.
        if(move==='tumble')for(let k=0;k<5;k++)burst({...place,x:place.x+(entry.dir?.[0]??0)*k*.5,y:place.y+(entry.dir?.[1]??0)*k*.5},TAG_COLORS.dust,{delay:.45+k*.3,size:.35,opacity:.1,gust:1});
        sound('tag',at(tagger),{move,tagger,tagged,player,violent:!!entry.violent,victim:at(tagged)});
        if(tagged==='player')sound('you_it',at(tagged));else if(tagger==='player')sound('them_it',at(tagged));
        break;
      }
      case 'it':if(entry.why==='quit'&&entry.it==='player'){ui?.banner('You\'re it!','The one who was it is too tired to chase',TAG_COLORS.it);sound('you_it',player);}break;
      case 'quit':
        ui?.banner(`${name(entry.cat)} is all tuckered out!`,`flops down for a nap${view?.cats.length?` · ${view.cats.length} still playing`:''}`,TAG_COLORS.tired,'tired');
        sound('quit',at(entry.cat));break;
      case 'end':
        if(entry.why!=='called away')ui?.banner('Game over',`${entry.tags} tag${entry.tags===1?'':'s'}${WHY[entry.why]?` · ${WHY[entry.why]}`:''}`,TAG_COLORS.free);
        ui?.flash(TAG_COLORS.free);sound('end',player);break;
    }
  }

  // The names of everyone ever in this game, so a cat that has left is still named when its quit is announced.
  const names=new Map(),where=new Map();
  function update(dt,view,player){
    clock+=dt;
    for(const c of view?.cats??[]){names.set(c.id,c.name);where.set(c.id,c);}
    for(const c of view?.coming??[]){names.set(c.id,c.name);where.set(c.id,c);}
    // A cat on its way to start a game.
    if(view&&!view.session&&player)for(const c of view.coming)if(!announcedComing.has(c.id)){
      announcedComing.add(c.id);ui?.banner(`${c.name} is coming to play tag!`,`${Math.round(Math.hypot(c.x-player.x,c.y-player.y))} m away`,TAG_COLORS.it);sound('coming',c);
    }
    // The rules' announcements, each once.
    const s=view?.session??view?.ended??null;
    if(s&&s!==session){session=s;seen=0;}
    if(session&&player)for(const entry of session.feed)if(entry.seq>seen){seen=entry.seq;announce(entry,view,player,names,where);}
    if(!view?.session){announcedComing.forEach(id=>{if(!view?.coming.some(c=>c.id===id))announcedComing.delete(id);});}
    active=!!view?.session||!!view?.coming.length;

    // The marker over whoever is it, flying across on a tag.
    const live=view?.session&&player;
    const it=live?view.it:null,itAt=it==='player'?player:view?.cats.find(c=>c.id===it);
    if(live&&itAt){
      if(lastIt!==null&&lastIt!==it){markerFrom=marker.position.clone();flight=0;}
      lastIt=it;markerAt=top(itAt);
    }else lastIt=null;
    marker.visible=!!(live&&itAt);
    if(marker.visible){
      flight=Math.min(1,flight+dt/.45);
      const k=flight*flight*(3-2*flight);
      if(markerFrom&&flight<1)marker.position.lerpVectors(markerFrom,markerAt,k).setY(marker.position.y+Math.sin(Math.PI*flight)*.6);
      else marker.position.copy(markerAt);
      marker.position.y+=Math.sin(clock*4)*.05;
      // About the same size on screen near or far: never a lid over his head in a close shot, still a beacon at 40 m.
      marker.scale.setScalar(camera?Math.min(2.5,Math.max(.45,camera.position.distanceTo(marker.position)/9)):1);
      cone.rotation.y=clock*2.4;
      // A runner well clear calls back now and then.
      const runner=view.cats.filter(c=>c.id!==it).map(c=>({c,d:Math.hypot(c.x-itAt.x,c.y-itAt.y)})).sort((a,b)=>b.d-a.d)[0];
      if(runner&&runner.d>9&&clock>=nextTaunt){if(nextTaunt)sound('taunt',runner.c);nextTaunt=clock+6+3*Math.random();}
    }

    puff=null;
    for(let i=bursts.length;i--;){
      const b=bursts[i];b.t+=dt;if(b.t<0)continue;
      const k=b.t/.8;b.mesh.visible=k<1;
      if(k>=1){scene.remove(b.mesh);b.mesh.material.dispose();bursts.splice(i,1);continue;}
      b.mesh.scale.setScalar((.4+7*(1-(1-k)**3))*b.size);
      b.mesh.material.opacity=(1-k)**1.5*b.opacity;
      if(b.gust&&(!puff||(1-k)>puff.w))puff={x:b.at.x,y:b.at.y,z:b.at.z,w:(1-k)*b.gust};
    }

    if(ui){
      const coming=!view?.session&&view?.coming.length?view.coming[0]:null;
      ui.status.hidden=!view?.session&&!coming;
      if(view?.session){
        const left=view.left==null?'':` · ${Math.floor(view.left/60)}:${String(Math.floor(view.left%60)).padStart(2,'0')} left`;
        const n=view.cats.length,who=view.it==='player'?'You\'re it!':`${nameOf(view,view.it,names)} is it${view.count===view.it?' · counting…':''}`;
        ui.status.textContent=`TAG · ${who} · ${n} cat${n===1?'':'s'}${left}`;
        ui.status.style.background=view.it==='player'?TAG_COLORS.free:TAG_COLORS.it;
        ui.status.classList.toggle('hurry',view.left!=null&&view.left<10);
      }else if(coming&&player){
        ui.status.textContent=`TAG · ${coming.name} is coming to play · ${Math.round(Math.hypot(coming.x-player.x,coming.y-player.y))} m`;
        ui.status.style.background=TAG_COLORS.it;ui.status.classList.remove('hurry');
      }
    }
  }
  /** He left the game (tag.js leave): said by how it went. */
  function left(r,player){
    const name=r.name??'The cat',on=r.playing?`${r.playing} still playing`:r.seekName?`${name} goes to find ${r.seekName}`:`${name} sits down`,at=r.at??player;
    if(r.situation==='chased'){ui?.banner('Time out!',`${name} stops short · ${on}`,TAG_COLORS.tired);ui?.flash(TAG_COLORS.tired);sound('time_out',at);}
    else if(r.situation==='it'){ui?.banner(`You hand it to ${name}`,r.playing?on:'',TAG_COLORS.it);ui?.flash(TAG_COLORS.it);sound('handed',at);}
    else if(r.situation==='near'){ui?.banner('You left the game',`${name} waves bye · ${on}`,TAG_COLORS.free);sound('bye',at);}
    else if(r.situation==='far'){ui?.toast('You left the game');sound('far',at);}
    else if(r.situation==='coming'){ui?.toast(`You waved ${name} off`);sound('waved_off',at);}
    else ui?.toast('You left the game of tag');
  }
  /** The story called him out of the game (shared/npc/claims.js): one quiet word. */
  function called(){ui?.toast('Tag can wait');}
  return {update,left,called,get active(){return active;},marker,
    /** The strongest dust puff now, {x, y, z, w} in the world frame, for the grass to be pressed aside by; or null. */
    gust:()=>puff,
    dispose(){scene.remove(marker);for(const b of bursts)scene.remove(b.mesh);ui?.dispose();}};
}
