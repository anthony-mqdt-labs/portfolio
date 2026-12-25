/** Kuri's journal (shared/story/journal.json): a page over the world, turned with a key. The loading screen shows the last
 * page the saved story has reached; a new game's is written into scene.html. */
const CSS=`
.kuri-page{position:fixed;inset:0;z-index:41;display:grid;place-items:center;padding:24px;opacity:0;background:#1b1d15}
.kuri-page[hidden]{display:none}
.kuri-page .leaf{width:min(620px,90vw);padding:54px 56px 30px;background:#efe7d5;color:#4a4739;border-left:3px double #a9947080;box-shadow:0 18px 60px #0009;
  background-image:repeating-linear-gradient(0deg,transparent 0 37px,#75634222 37px 38px);font:23px/38px 'Bradley Hand','Segoe Print',Georgia,serif}
.kuri-page p{margin:0 0 38px;text-wrap:pretty}
.kuri-page small{display:block;text-align:right;font:13px/1.4 "Avenir Next","Gill Sans",sans-serif;color:#7d745f}`;

export const pageFor=(journal,facts)=>journal.pages.filter(p=>!p.when||facts.includes(p.when)).at(-1);

/** On the loading screen, before the game is up. */
export function showLoadingPage(journal,facts){
  const el=document.getElementById('journal-page');if(!el)return;
  el.replaceChildren(...pageFor(journal,facts).lines.map(t=>Object.assign(document.createElement('p'),{textContent:t})));
}

export function createJournal(journal,root=document.body){
  if(!document.getElementById('kuri-page-style'))document.head.append(Object.assign(document.createElement('style'),{id:'kuri-page-style',textContent:CSS}));
  const el=Object.assign(document.createElement('div'),{className:'kuri-page',hidden:true}),leaf=Object.assign(document.createElement('div'),{className:'leaf'});
  el.setAttribute('role','dialog');el.setAttribute('aria-label','A page of Kuri’s journal');leaf.setAttribute('aria-live','polite');el.append(leaf);root.append(el);
  let turned=null,early=false,fade=null,since=0,pad=true;
  // A press while the world behind is still being changed counts: it turns as soon as it can.
  const turn=()=>{if(performance.now()-since<=900)return;if(turned){turned();turned=null;}else early=true;};
  const key=e=>{if(el.hidden)return;e.preventDefault();e.stopImmediatePropagation();if(!e.repeat&&['KeyE','KeyX','Enter','Space','Escape'].includes(e.code))turn();};
  addEventListener('keydown',key,true);el.addEventListener('click',turn);
  const poll=()=>{if(el.hidden)return;const now=!!(navigator.getGamepads?.()??[]).find(Boolean)?.buttons.some((b,i)=>i<4&&b.pressed);if(now&&!pad)turn();pad=now;requestAnimationFrame(poll);};
  const to=async(opacity,duration)=>{fade?.cancel();const from=getComputedStyle(el).opacity;el.style.opacity=opacity;fade=el.animate([{opacity:from},{opacity}],{duration,easing:'ease-in-out'});await fade.finished.catch(()=>{});};
  return {get open(){return !el.hidden;},
    /** Bring the page up; settles once it covers the world. */
    async show(id){
      const page=journal.pages.find(p=>p.id===id);leaf.replaceChildren(...page.lines.map(t=>Object.assign(document.createElement('p'),{textContent:t})),Object.assign(document.createElement('small'),{textContent:'Kuri’s journal · E / X to turn the page'}));
      el.style.opacity=0;el.hidden=false;pad=true;early=false;since=Infinity;requestAnimationFrame(poll);await to(1,700);since=performance.now();
    },
    /** Settles when he turns it. */
    turned:()=>new Promise(r=>{if(early)r();else turned=r;}),
    async hide(){await to(0,900);el.hidden=true;},
    dispose(){removeEventListener('keydown',key,true);el.remove();}};
}
