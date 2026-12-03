/** Browser cloth presentation of the core's inflated rest shape. A bounded
 * deformation, not a cloth solver: brakes/load flex the sail and its line ends.
 */
import * as T from '../vendor/three.module.min.js';
import {mergePrimitives} from './glb.js';
import {applyCanopyLighting} from './canopy-light.js';
import {controlGrip,SOURCE_GRIP} from '../../../shared/geometry/flight/contacts.js';

// Rest-space terms are constant over the lifetime of a wing.
function restCloth({x,y,z},mode){
  if(y<1.3)return null;
  const half=mode.span_m*.5,depth=mode.chord_m,span=x/half;
  const across=T.MathUtils.smoothstep(span,-.65,.65);
  const weight=T.MathUtils.smoothstep(y,1.3,3.6);
  const trailing=T.MathUtils.smoothstep(-z/depth,-.05,.45);
  const chord=depth*(1-.42*Math.min(1,span*span));
  const t=T.MathUtils.clamp(.52-(z+span*span*depth*.23)/chord,0,1);
  const centre=mode.canopy_height_m-mode.arc_m*span*span+chord*.055*Math.sin(Math.PI*t);
  const skin=T.MathUtils.smoothstep(y,2.8,3.6);
  const aRow=(.52-.15)*chord-span*span*depth*.23;
  const crumple=Math.sin(x*2.3+z*2.1)*Math.sin(x*.7-z*1.4);
  return {span,across,weight,trailing,chord,centre,skin,aRow,tipPull:.72+.28*Math.abs(span),
    front:1-T.MathUtils.smoothstep(t,.04,.58),tail:trailing*trailing*skin,
    clothY:.055+.16*crumple*crumple+(y-centre)*.025,foldSide:Math.sin(x*2+z),foldAft:3.4+.25*Math.cos(x*.8)};
}

// One continuous field, evaluated once for every welded rest-space point.
function deform({x,y,z},rest,mode,state,inflation,clock,out){
  if(!rest)return out.set(x,y,z);
  const {span,across,weight,trailing,chord,centre,skin,aRow,tipPull,front,tail,clothY,foldSide,foldAft}=rest;
  // +Z is forward, so +X is the pilot's LEFT (opposite camera-right).
  const brake=T.MathUtils.lerp(state.brakeRight??0,state.brakeLeft??0,across);
  const handle=T.MathUtils.lerp(state.handleRight??.45,state.handleLeft??.45,across);
  // A brake draws its line fan hardest outboard, so the tip section deflects first.
  const pull=brake*trailing*.52*tipPull;
  const pressure=state.rotation?T.MathUtils.lerp(state.rotation.pressure[0],state.rotation.pressure[1],across):state.pressure??1,bank=state.bank??0;
  // Approximate B/C riser travel about the forward A attachment. Pulling
  // lowers the rear section; release lowers incidence. No bank-only twist.
  const incidence=state.mode==='parakite'?(handle-.45)*(z-aRow)*.16:0;
  const ripple=Math.sin(x*13+z*7+clock*15)*.004*(1+Math.abs(state.turbulence??0))*(1-pressure*.5);
  const flex=span*span*(Math.abs(bank)*.12+(1-pressure)*.35);
  const trim=mode.trim_mps??1,dynamic=Math.min(2.5,((state.speed??0)/trim)**2);
  // Trailing-edge flutter grows with dynamic pressure and runs spanwise. Under
  // the 15 Hz limit of the 30 Hz cloth tick, so it cannot alias into a shimmer.
  const flutter=tail*(.004+.009*dynamic)*Math.sin(x*5.3+z*3.1-clock*47)*(1+.6*Math.sin(x*1.7+clock*9));
  // Load opens the arc: taut lines pull the tips out and flatten the wing.
  const load=T.MathUtils.clamp((state.load??1)-1,-1,2),opened=(mode.arc_m??0)*span*span*load*.07;
  // Lost cell pressure folds the nose first, on the half that lost it. tuckSide
  // is positive for the right half (-X); zero folds both, as a frontal does.
  const low=T.MathUtils.clamp((.82-pressure)/.82,0,1),side=state.rotation?0:state.tuckSide??0;
  const share=T.MathUtils.clamp(1-side*span,0,1);
  const fold=low*front*share*chord*(.62+.18*Math.sin(x*3.4+clock*11));
  const py=y+weight*(ripple-pull-flex+incidence+flutter+opened-fold+(y-centre)*(pressure-1)*.45*skin-(state.rollRate??0)*span*.08);
  // Parakite speed comes from the same handle/riser movement above; the
  // shared accelerator readout is its release fraction, not a speedbar.
  const speedbar=state.mode==='parakite'?0:(state.accelerator??0);
  const pz=z+weight*(speedbar*(y-3)*.1+pull*.22-fold*.45);
  const drop=1-inflation;
  // Reduced cloth shape: lower the centre first, lose cell volume, and let
  // broad folds settle aft. Common coordinates keep ribs and cascades attached.
  const sag=drop*drop*(3-2*drop);
  out.set(x*(1+weight*load*.012)+weight*sag*.13*foldSide,
    T.MathUtils.lerp(py,clothY,weight*sag),
    pz-weight*sag*foldAft);
  return out;
}

function clothPoints(geometry){
  const rest=geometry.attributes.position.array.slice(),map=new Map(),points=[],indices=[];
  for(let i=0;i<rest.length;i+=3){
    const key=[rest[i],rest[i+1],rest[i+2]].map(v=>Math.round(v*1e5)).join(',');
    let index=map.get(key);
    if(index===undefined){index=points.length;map.set(key,index);points.push(new T.Vector3(rest[i],rest[i+1],rest[i+2]));}
    indices.push(index);
  }
  return {rest,points,indices:Uint32Array.from(indices),moved:new Float32Array(points.length*3),deformed:new Float32Array(points.length*3)};
}

// Average only sewn skin normals; keep ribs, intake walls and line edges crisp.
function smoothSkinGroups(primitives,rest){
  let offset=0;const groups=new Map();
  for(const p of primitives.filter(p=>p.alphaMode==='OPAQUE')){
    const count=p.geometry.index?.count??p.geometry.attributes.position.count;
    if(/^(upper|lower)_/.test(p.materialName))for(let i=offset;i<offset+count;i++){
      const key=[...rest.slice(i*3,i*3+3)].map(v=>Math.round(v*1e5)).join(',')+p.materialName.split('_')[0];
      if(!groups.has(key))groups.set(key,[]);groups.get(key).push(i);
    }
    offset+=count;
  }
  return [...groups.values()];
}
// The optional small-cat presentation fits only equipment around the core's
// hip attachment. Upper line ends and all sail geometry keep their world size.
function pilotFitWeights(primitives,cloth){
  const weights=new Float32Array(cloth.points.length);let offset=0;
  for(const p of primitives.filter(p=>p.alphaMode==='OPAQUE')){
    const count=p.geometry.index?.count??p.geometry.attributes.position.count;
    if(/^(harness|webbing_risers|maillons|brake_fan)$/.test(p.materialName))for(let i=offset;i<offset+count;i++){
      const point=cloth.indices[i],y=cloth.points[point].y;
      weights[point]=Math.max(weights[point],p.materialName==='harness'?1:1-T.MathUtils.smoothstep(y,1.3,1.72));
    }
    offset+=count;
  }
  return weights;
}
// Independent pilot motion carries the complete lower suspension, rather than
// only the straps that need fitting to the optional small character. Cascades
// blend back to the upper line ends; the source sail remains in the wing frame.
function controlFitWeights(primitives,cloth){
  const weights=new Float32Array(cloth.points.length);let offset=0;
  for(const p of primitives.filter(p=>p.alphaMode==='OPAQUE')){
    const count=p.geometry.index?.count??p.geometry.attributes.position.count;
    if(p.materialName==='brake_fan')for(let i=offset;i<offset+count;i++){
      const n=cloth.indices[i];weights[n]=Math.max(weights[n],1-T.MathUtils.smoothstep(cloth.points[n].y,1.25,1.72));
    }
    offset+=count;
  }return weights;
}
function coupledFitWeights(primitives,cloth){
  const weights=new Float32Array(cloth.points.length);let offset=0;
  for(const p of primitives.filter(p=>p.alphaMode==='OPAQUE')){
    const count=p.geometry.index?.count??p.geometry.attributes.position.count;
    if(/^(harness|webbing_risers|maillons|suspension_cascade|brake_fan)$/.test(p.materialName))for(let i=offset;i<offset+count;i++){
      const point=cloth.indices[i],y=cloth.points[point].y;
      weights[point]=Math.max(weights[point],p.materialName==='harness'?1:1-T.MathUtils.smoothstep(y,1.8,3.1));
    }
    offset+=count;
  }
  return weights;
}
// Suspension cascades are disconnected capped beams in the source glTF.
// Bind their vertices to the two cap centres once, so changing body frames
// moves each taut segment as one straight beam. Triangle ordering is irrelevant.
function suspensionBindings(primitives,cloth){
  const adjacent=new Map();let offset=0;
  const pointIndex=vertex=>cloth.indices[vertex];
  for(const primitive of primitives.filter(p=>p.alphaMode==='OPAQUE')){
    const count=primitive.geometry.index?.count??primitive.geometry.attributes.position.count;
    if(primitive.materialName==='suspension_cascade')for(let i=offset;i<offset+count;i+=3){
      const triangle=[pointIndex(i),pointIndex(i+1),pointIndex(i+2)];
      for(const point of triangle){
        if(!adjacent.has(point))adjacent.set(point,new Set());
        for(const other of triangle)adjacent.get(point).add(other);
      }
    }
    offset+=count;
  }
  const bindings=new Array(cloth.points.length),segments=[],seen=new Set();
  for(const first of adjacent.keys()){
    if(seen.has(first))continue;
    const component=[first];seen.add(first);
    for(const point of component)for(const other of adjacent.get(point))if(!seen.has(other)){seen.add(other);component.push(other);}
    // The most distant pair gives the longitudinal direction of a thin beam.
    let distance=0,a,b;
    for(const i of component)for(const j of component){
      const squared=cloth.points[i].distanceToSquared(cloth.points[j]);
      if(squared>distance){distance=squared;a=i;b=j;}
    }
    const direction=cloth.points[b].clone().sub(cloth.points[a]).normalize();
    const ordered=component.toSorted((i,j)=>cloth.points[i].dot(direction)-cloth.points[j].dot(direction));
    const centre=indices=>indices.reduce((v,i)=>v.add(cloth.points[i]),new T.Vector3()).multiplyScalar(1/indices.length);
    const min=cloth.points[ordered[0]].dot(direction),max=cloth.points[ordered.at(-1)].dot(direction);
    const cap=(end)=>ordered.filter(i=>Math.abs(cloth.points[i].dot(direction)-end)<(max-min)*.1);
    let low=centre(cap(min)),high=centre(cap(max));
    if(low.y>high.y)[low,high]=[high,low];
    const axis=high.clone().sub(low),lengthSquared=axis.lengthSq();
    const segment={low,high,axis:axis.normalize(),start:new T.Vector3(),end:new T.Vector3(),lowDeformed:new T.Vector3(),highDeformed:new T.Vector3(),rotation:new T.Quaternion(),side:(low.x+high.x)<0?0:1};
    segments.push(segment);
    for(const index of component){
      const point=cloth.points[index];
      const along=point.clone().sub(low).dot(high.clone().sub(low))/lengthSquared;
      const radial=point.clone().sub(low.clone().lerp(high,along));
      bindings[index]={segment,along,radial};
    }
  }
  return {bindings,segments};
}

// The merged rig is a non-indexed triangle stream. Cache only the lower
// equipment that can move between cloth ticks, including every triangle whose
// normal changes when any one of its corners moves. Sewn sail normals stay in
// the 30 Hz cloth cache; these attachment triangles are deliberately crisp.
function attachmentIndices(cloth,pilotFit,coupledFit,lineBindings){
  const points=[],vertices=[],triangles=[];
  for(let i=0;i<cloth.points.length;i++)if(pilotFit[i]||coupledFit[i]||lineBindings[i])points.push(i);
  for(let i=0;i<cloth.indices.length;i++)if(pilotFit[cloth.indices[i]]||coupledFit[cloth.indices[i]]||lineBindings[cloth.indices[i]])vertices.push(i);
  for(let i=0;i<cloth.indices.length;i+=3)if([0,1,2].some(k=>pilotFit[cloth.indices[i+k]]||coupledFit[cloth.indices[i+k]]||lineBindings[cloth.indices[i+k]]))triangles.push(i);
  return {attachmentPoints:Uint32Array.from(points),attachmentVertices:Uint32Array.from(vertices),attachmentTriangles:Uint32Array.from(triangles),
    attachmentStart:triangles[0]??0,attachmentEnd:triangles.length?triangles.at(-1)+3:0};
}
// Keep pending full-cloth uploads if simulation presentation updates more
// often than the renderer draws. A partial gear update must not discard them.
function queueUpdate(attribute,start,count){
  if(!count)return;
  if(!attribute.updateRanges.some(range=>range.start<=start&&range.start+range.count>=start+count))attribute.addUpdateRange(start,count);
  attribute.needsUpdate=true;
}
// A parked canopy keeps its cloth draw but releases the equipment that would
// otherwise obscure a standing pilot. Reuse the same vertex/deformation data;
// switching the draw index also keeps depth and sun-shadow passes consistent.
function releasedDrawIndex(primitives){
  let offset=0;const indices=[];
  for(const primitive of primitives.filter(p=>p.alphaMode==='OPAQUE')){
    const count=primitive.geometry.index?.count??primitive.geometry.attributes.position.count;
    if(!/^(harness|webbing_risers|maillons|suspension_cascade|brake_fan)$/.test(primitive.materialName))
      for(let i=0;i<count;i++)indices.push(offset+i);
    offset+=count;
  }
  return new T.BufferAttribute(Uint32Array.from(indices),1);
}
// Seen from the pilot's own eye the rig's chase-weight straps and tubes would fill
// the view, and the first-person apparatus draws them finer. Same data, shorter draw.
function closeDrawIndex(primitives,cloth){
  let offset=0;const indices=[];
  for(const primitive of primitives.filter(p=>p.alphaMode==='OPAQUE')){
    const count=primitive.geometry.index?.count??primitive.geometry.attributes.position.count;
    const near=/^(harness|webbing_risers|maillons|brake_fan)$/.test(primitive.materialName);
    for(let i=0;i<count;i+=3){
      const low=[0,1,2].every(k=>cloth.points[cloth.indices[offset+i+k]].y<1.85);
      if(!near||!low)indices.push(offset+i,offset+i+1,offset+i+2);
    }
    offset+=count;
  }
  return new T.BufferAttribute(Uint32Array.from(indices),1);
}
export function createFlightRig(assets,config,{parakiteLivery}={}){
  const group=new T.Group();group.name='player_parafoil';group.rotation.order='YXZ';group.visible=false;
  const wings={};
  for(const name of ['paraglider','parakite']){
    const primitives=assets[config.modes[name].wing_asset??config.wing_asset].primitives;
    const fabric=name==='parakite'&&parakiteLivery?primitives.map(p=>{
      const paint=parakiteLivery[p.materialName];
      return paint?{...p,baseColorFactor:[...new T.Color(paint).toArray(),p.baseColorFactor[3]]}:p;
    }):primitives;
    const data=mergePrimitives(fabric,'opaque');
    applyCanopyLighting(data.material);
    const mesh=new T.Mesh(data.geometry,data.material);mesh.name=`${name}_fabric`;
    mesh.castShadow=true;mesh.frustumCulled=false;
    const cloth=clothPoints(mesh.geometry);
    const pilotFit=pilotFitWeights(primitives,cloth),coupledFit=coupledFitWeights(primitives,cloth);
    const suspension=suspensionBindings(primitives,cloth);
    const mode=config.modes[name],restClothPoints=cloth.points.map(point=>restCloth(point,mode));
    for(const segment of suspension.segments){
      segment.lowCloth=restCloth(segment.low,mode);
      segment.highCloth=restCloth(segment.high,mode);
    }
    wings[name]={mesh,...cloth,restClothPoints,pilotFit,coupledFit,...suspension,controlFit:controlFitWeights(primitives,cloth),...attachmentIndices(cloth,pilotFit,coupledFit,suspension.bindings),smooth:smoothSkinGroups(primitives,cloth.rest),inflation:1,attachedIndex:mesh.geometry.index,releasedIndex:releasedDrawIndex(primitives),closeIndex:closeDrawIndex(primitives,cloth),cacheKey:null,floors:[]};group.add(mesh);
  }
  const source=assets[config.motor_asset].primitives;
  const cage=mergePrimitives(source.filter(p=>p.materialName!=='propeller'),'opaque');
  const motor=new T.Group();motor.position.set(0,.95,-.7);group.add(motor);
  motor.add(new T.Mesh(cage.geometry,cage.material));
  const blade=mergePrimitives(source.filter(p=>p.materialName==='propeller'),'opaque');
  const prop=new T.Mesh(blade.geometry,blade.material);motor.add(prop);
  let clock=0,last=-1,lastMode=null,elapsed=0;
  const grips=[new T.Vector3(),new T.Vector3()];
  const point=new T.Vector3(),normal=new T.Vector3(),edgeA=new T.Vector3(),edgeB=new T.Vector3(),pilotPivot=new T.Vector3(),pilotPoint=new T.Vector3(),sagDirection=new T.Vector3(),pilotRotation=new T.Quaternion(),pilotEuler=new T.Euler();
  /** Optional presentation input: localAir is the shared air vector rotated
   * into rig axes (+Z forward); groundAt(x,z) returns local floor Y. Without
   * it, landed air is still, harnessed reads presentation then state and defaults true; floor Y is zero.
   * pilotScale (default 1) fits the straps/motor around pilotAttachment (rig
   * coordinates from the character contract), retaining the full-size sail.
   * pilotTransform maps the independent pilot's frame into the wing rig. It
   * moves the harness/motor and blends the cascades while retaining upper ends.
   * No lift/locomotion is awarded by this visual inflation approximation.
   */
  function update(dt,state,presentation={}){
    const harnessed=presentation.harnessed??state.harnessed??true;
    const pilotScale=presentation.pilotScale??1,anchor=presentation.pilotAttachment??[0,0,0];
    const gripActive=!(presentation.grounded??state.grounded)&&!state.collapsed&&!state.launching&&harnessed;
    const liveGrips=gripActive?[controlGrip(state,1),controlGrip(state,-1)]:null;
    const pilotTransform=!state.grounded&&!state.collapsed?presentation.pilotTransform:null;
    pilotPivot.fromArray(anchor);
    for(let k=0;k<2;k++){
      const side=k===0?1:-1,g=grips[k].fromArray(liveGrips?.[k]??[side*SOURCE_GRIP[0],SOURCE_GRIP[1],SOURCE_GRIP[2]]);
      g.sub(pilotPivot).multiplyScalar(pilotScale).add(pilotPivot);
      if(pilotTransform)g.applyMatrix4(pilotTransform);
      else if(!state.grounded&&!state.collapsed)g.sub(pilotPivot).applyEuler(pilotEuler.set(-(state.pilotPitch??0),0,state.pilotRoll??0,'XYZ')).add(pilotPivot);
      const offset=presentation.pilotOffset??[0,0,0];g.x+=offset[0];g.y+=offset[1];g.z+=offset[2];
    }
    pilotRotation.setFromEuler(pilotEuler.set(state.grounded||state.collapsed?0:-(state.pilotPitch??0),0,state.grounded||state.collapsed?0:(state.pilotRoll??0),'XYZ'));
    motor.scale.setScalar(pilotScale);
    motor.position.set(anchor[0]*(1-pilotScale),anchor[1]+(.95-anchor[1])*pilotScale,anchor[2]+(-.7-anchor[2])*pilotScale);
    if(pilotTransform){motor.position.applyMatrix4(pilotTransform);motor.quaternion.setFromRotationMatrix(pilotTransform);}
    else{motor.position.sub(pilotPivot).applyQuaternion(pilotRotation).add(pilotPivot);motor.quaternion.copy(pilotRotation);}
    const pilotOffset=presentation.pilotOffset??[0,0,0];motor.position.add(pilotPoint.fromArray(pilotOffset));
    clock+=dt;motor.visible=state.mode==='paramotor'&&harnessed;
    elapsed+=dt;
    prop.rotation.z+=dt*(12+(state.engine??0)*150);
    const name=state.mode==='parakite'?'parakite':'paraglider',grounded0=presentation.grounded??state.grounded??false;
    for(const [key,w] of Object.entries(wings)){
      w.mesh.visible=key===name;
      const index=!harnessed?w.releasedIndex:presentation.closeView&&!grounded0?w.closeIndex:w.attachedIndex;
      if(w.mesh.geometry.index!==index)w.mesh.geometry.setIndex(index);
    }
    const w=wings[name],{mesh,points,indices,moved,deformed}=w,positions=mesh.geometry.attributes.position;
    const grounded=presentation.grounded??state.grounded??false;
    // Cloth and full-mesh normal work stay at 30 Hz. Mode/ground transitions
    // invalidate immediately; physical lower-equipment motion never waits for
    // that cache, so it cannot detach from an interpolated hip between ticks.
    const tick=Math.floor(clock*30),cacheKey=[state.mode,grounded,!!state.collapsed,harnessed,!!state.launching].join(':');
    const refresh=tick!==last||state.mode!==lastMode||w.cacheKey!==cacheKey;
    if(refresh){last=tick;lastMode=state.mode;w.cacheKey=cacheKey;}
    const air=presentation.localAir;
    const feed=air?Math.max(0,-air.z):0;
    // A collapsed wing (docs/design/COLLISION.md) trails crumpled above him in the
    // air and lies flat once he is down, like the parked wing.
    const target=state.launching?(state.launchInflation??state.launchProgress??0):state.collapsed?(grounded?0:.15):grounded?(!harnessed?0:T.MathUtils.smoothstep(feed,1.5,5.5)*(1-Math.max(state.brakeLeft??0,state.brakeRight??0)*.75)):1;
    if(refresh){
      w.inflation+=(target-w.inflation)*(1-Math.exp(-elapsed*(target>w.inflation?1.5:1.05)));
      elapsed=0;
    }
    // Sample a small floor lattice, then interpolate it for all skin/line
    // points. This bounds terrain reads independently of asset tessellation.
    const cols=17,rows=9,half=config.modes[name].span_m*.5+.5;
    if(refresh){
      w.floors=[];
      if(grounded&&presentation.groundAt)for(let row=0;row<rows;row++)for(let col=0;col<cols;col++)w.floors.push(presentation.groundAt(-half+col*half*2/(cols-1),-6+row*9/(rows-1))+.025);
    }
    const floors=w.floors;
    const floorAt=(x,z)=>{
      if(!floors.length)return .025;
      const a=T.MathUtils.clamp((x+half)/(half*2)*(cols-1),0,cols-1.000001),b=T.MathUtils.clamp((z+6)/9*(rows-1),0,rows-1.000001);
      const ix=Math.floor(a),iz=Math.floor(b),i=iz*cols+ix;
      return T.MathUtils.lerp(T.MathUtils.lerp(floors[i],floors[i+1],a-ix),T.MathUtils.lerp(floors[i+cols],floors[i+cols+1],a-ix),b-iz);
    };
    const slopeX=grounded?floorAt(.5,-3)-floorAt(-.5,-3):0;
    const slopeZ=grounded?floorAt(0,-2.5)-floorAt(0,-3.5):0;
    const slope2=slopeX*slopeX+slopeZ*slopeZ;
    const slack=pilotTransform?Math.max(0,state.coupled?.lineSlackM??0):0;
    const sideSlack=pilotTransform?state.coupled?.lineSlackBySideM:null;
    sagDirection.fromArray(presentation.lineSagDirection??[0,-1,0]);
    if(sideSlack)for(const segment of w.segments){
      for(const [rest,cloth,cached,target] of [[segment.low,segment.lowCloth,segment.lowDeformed,segment.start],[segment.high,segment.highCloth,segment.highDeformed,segment.end]]){
        // Upper endpoints share the sail's 30 Hz deformation clock; only
        // the independent pilot transform advances between cloth ticks.
        if(refresh||segment.cacheTick===undefined)deform(rest,cloth,config.modes[name],state,w.inflation,clock,cached);
        target.copy(cached);
        const weight=1-T.MathUtils.smoothstep(rest.y,1.8,3.1);
        pilotPoint.copy(target).applyMatrix4(pilotTransform);target.lerp(pilotPoint,weight);
      }
      segment.cacheTick=tick;
      normal.copy(segment.end).sub(segment.start).normalize();
      segment.rotation.setFromUnitVectors(segment.axis,normal);
    }
    const selected=refresh?null:w.attachmentPoints,count=selected?selected.length:points.length;
    for(let k=0;k<count;k++){
      const i=selected?selected[k]:k;
      const p=points[i];
      if(refresh){
        deform(p,w.restClothPoints[i],config.modes[name],state,w.inflation,clock,point);
        point.toArray(deformed,i*3);
      }else point.fromArray(deformed,i*3);
      const control=liveGrips?w.controlFit[i]:0;
      if(control){const side=p.x>=0?1:-1,g=liveGrips[side===1?0:1];point.x+=(g[0]-side*SOURCE_GRIP[0])*control;point.y+=(g[1]-SOURCE_GRIP[1])*control;point.z+=(g[2]-SOURCE_GRIP[2])*control;}
      const fit=(pilotScale-1)*w.pilotFit[i];
      point.x+=(point.x-anchor[0])*fit;point.y+=(point.y-anchor[1])*fit;point.z+=(point.z-anchor[2])*fit;
      // The pilot, straps and motor rotate about one hip attachment. Lower
      // risers blend back to the unchanged upper suspension endpoints.
      if(pilotTransform){
        const weight=w.coupledFit[i];
        if(weight){pilotPoint.copy(point).applyMatrix4(pilotTransform);point.lerp(pilotPoint,weight);}
        // A visual sag in the intermediate cascades makes a slack cable
        // readable. Taut lines receive no sag; endpoints stay attached.
        if(slack&&weight>0&&weight<1)point.addScaledVector(sagDirection,slack*2*weight*(1-weight));
      }else if(w.pilotFit[i]){pilotPoint.copy(point).sub(pilotPivot).applyQuaternion(pilotRotation).add(pilotPivot);point.lerp(pilotPoint,w.pilotFit[i]);}
      point.x+=pilotOffset[0]*w.pilotFit[i];point.y+=pilotOffset[1]*w.pilotFit[i];point.z+=pilotOffset[2]*w.pilotFit[i];
      if(grounded&&p.y>=1.3){
        const drop=1-w.inflation,sag=T.MathUtils.smoothstep(p.y,1.3,3.6)*drop*drop*(3-2*drop);
        // Preserve approximate cloth length on a hillside: compress the
        // horizontal component along its gradient before projecting to it.
        // Merely lifting an unchanged footprint stretches it up steep faces.
        if(slope2>.0001){
          const along=(point.x*slopeX+(point.z+3.4)*slopeZ)/slope2;
          const fold=along*(1-1/Math.sqrt(1+slope2))*sag;
          point.x-=slopeX*fold;point.z-=slopeZ*fold;
        }
        const floor=floorAt(point.x,point.z);
        point.y+=floor*sag;
        point.y=Math.max(point.y,floor);
      }
      const binding=sideSlack&&w.bindings[i];
      if(binding){
        const {segment,along,radial}=binding;
        point.copy(segment.start).lerp(segment.end,along);
        pilotPoint.copy(radial).applyQuaternion(segment.rotation);point.add(pilotPoint);
        point.addScaledVector(sagDirection,Math.max(0,sideSlack[segment.side])*.5*Math.sin(Math.PI*T.MathUtils.clamp(along,0,1)));
      }
      moved[i*3]=point.x;moved[i*3+1]=point.y;moved[i*3+2]=point.z;
    }
    const vertexIndices=refresh?null:w.attachmentVertices,vertexCount=vertexIndices?vertexIndices.length:positions.count;
    for(let k=0;k<vertexCount;k++){
      const i=vertexIndices?vertexIndices[k]:k;
      const n=indices[i]*3;positions.setXYZ(i,moved[n],moved[n+1],moved[n+2]);
    }
    const normals=mesh.geometry.attributes.normal;
    if(refresh){
      mesh.geometry.computeVertexNormals();
      for(const ids of w.smooth){
        normal.set(0,0,0);for(const i of ids)normal.add(point.fromBufferAttribute(normals,i));normal.normalize();
        for(const i of ids)normals.setXYZ(i,normal.x,normal.y,normal.z);
      }
      positions.clearUpdateRanges();normals.clearUpdateRanges();
      queueUpdate(positions,0,positions.array.length);queueUpdate(normals,0,normals.array.length);
    }else{
      // Exact face normals for the moved, non-indexed equipment triangles;
      // no new whole-sail normal calculation or trigonometric deformation.
      for(const i of w.attachmentTriangles){
        point.fromBufferAttribute(positions,i);edgeA.fromBufferAttribute(positions,i+1).sub(point);edgeB.fromBufferAttribute(positions,i+2).sub(point);
        normal.crossVectors(edgeA,edgeB).normalize();
        for(let k=0;k<3;k++)normals.setXYZ(i+k,normal.x,normal.y,normal.z);
      }
      const start=w.attachmentStart*3,count=(w.attachmentEnd-w.attachmentStart)*3;
      queueUpdate(positions,start,count);queueUpdate(normals,start,count);
    }
  }
  return {group,wings,motor,prop,update,getGripWorld(side,out=new T.Vector3()){group.updateWorldMatrix(true,false);return out.copy(grips[side>0?0:1]).applyMatrix4(group.matrixWorld);},dispose(){group.traverse(m=>{if(m.isMesh){m.geometry.dispose();m.material.dispose();}});}};
}
