/** Pure browser presentation budgets. Every visible tree retains coverage one;
 * complete geometry costs, including both sides of a fade, reserve the budget.
 * Far spatial trees are never subject to a population/distance cutoff. */
export const TREE_BUDGETS=[800000,1050000,550000];
export const CLIMB_TREE_BUDGETS=[800000,525000,275000,Number.MAX_SAFE_INTEGER];
export const PROMOTED_TREE_BUDGETS=[525000,275000,Number.MAX_SAFE_INTEGER];
export const TREE_IMPOSTOR_PX=8;
export const TREE_FADE_MS=380;
export function treeBudgetsForQuality(quality=1,budgets=TREE_BUDGETS) {
  const scale=Math.max(.65,Math.min(1,quality));
  // Keep one full-detail hero tree. Lower render resolution alone cannot fix
  // vertex/shadow pressure, so middle/lattice geometry follows quality too.
  return budgets.map((budget,lod)=>lod===0&&budgets!==PROMOTED_TREE_BUDGETS?budget:Math.floor(budget*scale*scale));
}
export function projectedTreePixels(height,distance,fov,viewportHeight) {
  return height*viewportHeight/(2*Math.tan(fov*Math.PI/360)*Math.max(1,distance));
}
export function preferredTreeLod(pixels, previous=-1, farthest=3,promoted=false) {
  const thresholds=promoted?[150,24,TREE_IMPOSTOR_PX]:[650,150,24,TREE_IMPOSTOR_PX],h=previous<0?0:.12;
  for(let lod=0;lod<farthest;lod++)if(pixels>=thresholds[lod]*(previous<=lod?1-h:1+h))return lod;
  return farthest;
}
export function allocateTreeLods(trees,budgets=TREE_BUDGETS,{promoted=false}={}) {
  const farthest=budgets.length,climbOnly=farthest===4;
  const remaining=[...budgets],used=Array(farthest+1).fill(0),result=[];
  const priority=tree=>tree.priority*(tree.previous===0?1.15:tree.previous===1?1.05:1);
  const wanted=tree=>{
    let lod=preferredTreeLod(tree.pixels,tree.previous,farthest,promoted);
    // A camera inside/just above a crown always gets spatial geometry. LOD 1
    // is also a mesh, so admitting that tree need not spend a hero-tree budget.
    if(tree.clearance<14)lod=Math.min(lod,1);
    if(promoted&&(tree.climbing||tree.clearance<14))lod=0;
    if(climbOnly&&!promoted)lod=tree.climbing?0:Math.max(lod,1);
    if((climbOnly||promoted)&&tree.belowImpostor)lod=Math.min(lod,farthest-1);
    return lod;
  };
  // Only a tree that wants a budgeted stage competes for one. The rest (most of the forest) take the last stage
  // whatever their place in line, so only the competitors are sorted.
  const competing=[];
  for(const tree of trees){
    const lod=wanted(tree);
    if(lod<farthest)competing.push({tree,lod,rank:priority(tree)});else{used[lod]+=tree.costs[lod];result.push({tree,lod});}
  }
  // Whole-number answers: a decimal one makes a throwaway object, tens of thousands of them a frame.
  competing.sort((p,q)=>{
    const a=p.tree,b=q.tree;
    if(promoted&&!!a.climbing!==!!b.climbing)return a.climbing?-1:1;
    const near=a.clearance<14;
    if(near!==b.clearance<14)return near?-1:1;
    if(near&&a.clearance!==b.clearance)return a.clearance<b.clearance?-1:1;
    if(p.rank!==q.rank)return p.rank>q.rank?-1:1;
    return a.id<b.id?-1:a.id>b.id?1:0;
  });
  for(const entry of competing){
    const tree=entry.tree;let lod=entry.lod;
    while(lod<farthest&&remaining[lod]<tree.costs[lod])lod++;
    if(lod<farthest)remaining[lod]-=tree.costs[lod];used[lod]+=tree.costs[lod];
    entry.lod=lod;result.push(entry);
  }
  return {result,used};
}

/** A quality reduction changes the destination budget immediately, but cannot
 * revoke geometry already participating in a fade. This temporary ceiling only
 * retains existing residents; it never exceeds their former allocation. */
export function treeTransitionBudgets(trees,requested,now) {
  const resident=requested.map(()=>0);
  for(const tree of trees){
    if(tree.previous>=0&&tree.previous<requested.length)resident[tree.previous]+=tree.costs[tree.previous];
    if(tree.from>=0&&tree.from<requested.length&&tree.from!==tree.previous&&now-tree.changedAt<TREE_FADE_MS)resident[tree.from]+=tree.costs[tree.from];
  }
  return requested.map((budget,lod)=>Math.max(budget,resident[lod]));
}

/** Schedule handoffs against geometry already on screen. Outgoing geometry
 * owns its reservation until its fade finishes, at every LOD. New arrivals wait
 * in a cheaper representation; a full middle budget cannot force a hard cut.
 * Finish an in-flight handoff before reconsidering its target: restarting from
 * the nominal LOD would throw away the coverage that was actually displayed. */
export function treeTransitionDraws(allocation,budgets,now,{promoted=false}={}) {
  const farthest=budgets.length,used=Array(farthest+1).fill(0),draws=[];
  const entries=allocation.result;
  // One target allocation may drive several frame-by-frame fade updates.
  for(const entry of entries)entry.wanted??=entry.lod;
  const fits=(tree,lod)=>lod===farthest||used[lod]+tree.costs[lod]<=budgets[lod];
  const reserve=(tree,lod)=>{used[lod]+=tree.costs[lod];};
  // Existing residents and both sides of active fades reserve first. A newly
  // visible tree must not evict a visible neighbour halfway through a fade.
  for(const entry of entries){
    const tree=entry.tree;
    if(!promoted&&farthest===4&&!tree.climbing){
      if(tree.previous===0){tree.previous=-1;tree.from=-1;}
      if(tree.from===0)tree.from=-1;
    }
    if(tree.previous<0)continue;
    if(tree.from>=0&&tree.from!==tree.previous&&now-tree.changedAt>=TREE_FADE_MS)tree.from=-1;
    reserve(tree,tree.previous);
    if(tree.from>=0&&tree.from!==tree.previous)reserve(tree,tree.from);
  }
  for(const entry of entries){
    const tree=entry.tree;
    if(tree.previous<0){let lod=entry.wanted;while(!fits(tree,lod))lod++;tree.previous=lod;tree.from=-1;reserve(tree,lod);}
  }
  // Release scarce stages before admitting promotions.
  const order=entries.filter(({tree,wanted})=>wanted!==tree.previous&&!(tree.from>=0&&tree.from!==tree.previous))
    .sort((a,b)=>Number(b.wanted>b.tree.previous)-Number(a.wanted>a.tree.previous));
  for(const entry of order){
    const tree=entry.tree,old=tree.previous;
    if((tree.from>=0&&tree.from!==old)||entry.wanted===old)continue;
    let next=entry.wanted;
    while(next<farthest&&!fits(tree,next))next++;
    if(next===old)continue;
    // Do not demote a resident merely because its requested promotion must wait.
    if(entry.wanted<old&&next>=old)continue;
    tree.from=old;tree.previous=next;tree.changedAt=now;reserve(tree,next);
  }
  let transitioning=0,pending=false;
  for(const entry of entries){
    const tree=entry.tree,lod=tree.previous;
    pending ||= lod!==entry.wanted;
    entry.lod=lod;
    let amount=1;
    if(tree.from>=0&&tree.from!==lod){
      const t=Math.max(0,Math.min(1,(now-tree.changedAt)/TREE_FADE_MS));amount=t*t*(3-2*t);transitioning++;
      draws.push({tree,lod:tree.from,lo:amount,hi:1});
    }
    draws.push({tree,lod,lo:0,hi:amount});
  }
  return {used,draws,transitioning,pending};
}
