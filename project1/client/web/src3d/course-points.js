/** Points on a guided course: a total at the top of the screen that rolls up as rings are flown, and a "+200" in the
 * ring's own light that flies into it. Rings flown in a row are worth more; a miss or a crash only ends the run of
 * them, never takes points away. Nothing is kept: each start is from zero. */
export const RING_POINTS=100,STREAK_MAX=5,FINISH_POINTS=500;
export const ringPoints=streak=>RING_POINTS*Math.min(Math.max(1,streak),STREAK_MAX);

export function createCoursePoints(parent=document.body){
  const el=(tag,className)=>Object.assign(document.createElement(tag),{className});
  const root=el('div','course-points'),total=el('output','points-total'),run=el('span','points-run');
  root.hidden=true;root.append(total,run);parent.append(root);
  const still=matchMedia('(prefers-reduced-motion:reduce)');
  let score=0,shown=0,streak=0,hold=0;
  const css=tint=>{const top=Math.max(...tint);return `rgb(${tint.map(v=>Math.round(255*(.35+.65*Math.sqrt(v/top)))).join()})`;};
  function add(points,tint,label=''){
    score+=points;hold=still.matches?0:.6;run.textContent=label||(streak>1?`×${Math.min(streak,STREAK_MAX)}`:'');
    const pop=el('span','points-pop');pop.textContent=`+${points}`;pop.style.color=css(tint);pop.ariaHidden='true';
    pop.addEventListener('animationend',()=>pop.remove());root.append(pop);
    if(!still.matches)total.animate([{transform:'scale(1)'},{transform:'scale(1.28)',color:css(tint)},{transform:'scale(1)'}],{duration:420,delay:620,easing:'ease-out'});
  }
  return {
    reset(){score=shown=streak=0;total.textContent='0';run.textContent='';root.querySelectorAll('.points-pop').forEach(p=>p.remove());},
    /** A ring flown: returns how many that makes in a row, which the chime climbs with. */
    ring(tint){streak++;add(ringPoints(streak),tint);return streak;},
    finish(tint){add(FINISH_POINTS,tint,'Course complete');},
    breakRun(){streak=0;run.textContent='';},
    update(dt,visible){
      root.hidden=!visible;if(!visible||shown===score||(hold-=dt)>0)return;  // the roll starts as the +200 lands
      shown=still.matches?score:Math.min(score,shown+Math.max(1,(score-shown)*(1-Math.exp(-dt*5)),dt*60));
      total.textContent=Math.round(shown).toLocaleString();
    },
    get score(){return score;},get streak(){return streak;},
  };
}
