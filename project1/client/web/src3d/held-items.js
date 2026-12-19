/** The parcels and toys (A7), drawn: strapped to the player's back or hollis's, loose in the air, or lying on the
 * ground. Where each one is belongs to shared/play/items.js; this only shows it.
 * Scene coordinates: x east, y up, z = -north.
 */
import * as T from '../vendor/three.module.min.js';
import {boneNamed} from './gaze.js';
import {parcelIcon} from './wagon-model.js';

// Each recipient's string, so three brown parcels can be told apart.
const STRING={parcel_tobu:'#3f6f8f',parcel_juno:'#d89b2d',parcel_ume:'#7d9a4b'};
const SHAPE={parcel_tobu:[.34,.2,.2],parcel_juno:[.3,.24,.24],parcel_ume:[.26,.18,.2]};
const TOY_SCALE=2;

function parcel(id){
  const [w,h,d]=SHAPE[id]??[.28,.2,.2],group=new T.Group(),paper=new T.MeshStandardMaterial({color:'#b98d58',roughness:.95}),string=new T.MeshStandardMaterial({color:STRING[id]??'#efe6d2',roughness:.8});
  const box=(x,y,z,material)=>{const m=new T.Mesh(new T.BoxGeometry(x,y,z),material);m.castShadow=m.receiveShadow=true;group.add(m);return m;};
  box(w,h,d,paper);box(w+.012,h+.012,.022,string);box(.022,h+.012,d+.012,string);
  const bow=new T.Mesh(new T.TorusGeometry(.032,.009,5,12),string);bow.position.y=h/2+.018;bow.rotation.y=.7;group.add(bow);
  // Lying in the meadow it would be lost: the grass stands about a metre. A cane with a ribbon shows over it.
  const flag=new T.Group(),cane=new T.Mesh(new T.CylinderGeometry(.012,.016,1.75,5),new T.MeshStandardMaterial({color:'#8a6a3e',roughness:.9}));
  cane.position.y=.875-h/2;flag.add(cane);
  for(const [turn,len] of [[.35,.42],[-.25,.34]]){const r=new T.Mesh(new T.PlaneGeometry(len,.09),new T.MeshStandardMaterial({color:STRING[id]??'#efe6d2',roughness:.8,side:T.DoubleSide}));r.geometry.translate(len/2,0,0);r.position.y=1.68-h/2;r.rotation.set(0,turn,-.45);flag.add(r);}
  group.add(flag);
  // Its neighbour's mark floats over it (the user, 2026-12-16): in the wagon, or lying in the grass, where it rides higher.
  const icon=parcelIcon(id,STRING[id]??'#8a6a3e');icon.position.y=h/2+.3;group.add(icon);
  group.name=id;group.userData={height:h,flag,icon};return group;
}

/** A7's toys, a few primitives each: tobu's brass bell on a red string, ume's cloth seed pouch, juno's propeller
 * on a stick. Each carries the same tall cane flag as a parcel, for when it lies in the meadow. */
/** One propeller blade from the hub out along +x: tapered, rounded at the tip, twisted 35 degrees root to tip.
 * `from` starts it part way out (0..1), for the painted tip. */
function bladeGeometry(from=0){
  const len=.2,n=10,pos=[],idx=[];
  for(let i=0;i<=n;i++){
    const t=from+(1-from)*i/n,x=.016+t*len,w=(.026+.03*Math.sin(Math.PI*Math.min(1,t*1.15)))*(t>.92?Math.cos((t-.92)/.08*Math.PI/2):1),twist=(.6-.6*t)+.1;
    for(const s of [-1,1])pos.push(x,s*w*Math.sin(twist),s*w*Math.cos(twist));
    if(i)idx.push(2*i-2,2*i-1,2*i,2*i-1,2*i+1,2*i);
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();return g;
}

function toy(id){
  const group=new T.Group(),m=(c,extra={})=>new T.MeshStandardMaterial({color:c,roughness:.6,...extra}),add=(geo,mat,x=0,y=0,z=0)=>{const o=new T.Mesh(geo,mat);o.position.set(x,y,z);o.castShadow=true;group.add(o);return o;};
  let h=.12;
  if(id==='toy_bell'){
    add(new T.CylinderGeometry(.035,.06,.08,12,1,true),m('#c9a13b',{metalness:.7,roughness:.35,side:T.DoubleSide}),0,.04,0);
    add(new T.SphereGeometry(.014,8,6),m('#8a6a2a',{metalness:.6}),0,0,0);add(new T.CylinderGeometry(.004,.004,.16,4),m('#b0322a'),0,.16,0);h=.24;
  }else if(id==='toy_seeds'){
    add(new T.SphereGeometry(.06,10,8),m('#c8b48a',{roughness:.95}),0,.05,0).scale.set(1,.85,1);
    add(new T.CylinderGeometry(.018,.03,.04,8),m('#c8b48a',{roughness:.95}),0,.115,0);add(new T.TorusGeometry(.02,.004,5,10),m('#7d9a4b'),0,.12,0).rotation.x=Math.PI/2;h=.14;
  }else{
    // Juno's wind-up propeller: a turned stick with a grip and a bead, a painted hub, two tapered blades twisted along
    // their length like a real prop, each tipped in her blimp orange.
    const wood=m('#a07a4a',{roughness:.7});
    add(new T.LatheGeometry([[0,0],[.011,0],[.013,.012],[.011,.06],[.008,.07],[.007,.2],[0,.21]].map(([r,y])=>new T.Vector2(r,y)),10),wood);
    add(new T.SphereGeometry(.012,10,8),m('#b0322a',{roughness:.4}),0,.205,0);
    const blades=new T.Group();blades.position.y=.215;group.add(blades);
    blades.add(Object.assign(new T.Mesh(new T.CylinderGeometry(.03,.03,.024,16),m('#c4402e',{roughness:.4})),{castShadow:true}));
    for(const k of [0,1]){
      const b=new T.Mesh(bladeGeometry(),m('#f1e2b8',{roughness:.55,side:T.DoubleSide}));b.rotation.y=k*Math.PI;b.castShadow=true;blades.add(b);
      const tip=new T.Mesh(bladeGeometry(.78),m('#d8732d',{roughness:.5,side:T.DoubleSide}));tip.rotation.y=k*Math.PI;tip.position.y=.0005;blades.add(tip);
    }
    group.userData.blades=blades;h=.24;
  }
  // A cane thick enough to see across the meadow (the user, 2026-12-16), ribbons in the toy's colour.
  const flag=new T.Group(),cane=new T.Mesh(new T.CylinderGeometry(.028,.034,1.75,8),m('#8a6a3e',{roughness:.9}));cane.position.y=.875;flag.add(cane);
  const ribbon={toy_bell:'#d8352a',toy_seeds:'#7fb33f',toy_propeller:'#ff8a2a'}[id]??'#e9e4d4';
  // Two narrow streamers hanging off the top and lifting a little, bright enough to catch the eye in the grass.
  for(const [turn,len,droop] of [[.5,.7,-.5],[-.6,.55,-.8]]){const r=new T.Mesh(new T.PlaneGeometry(len,.05),m(ribbon,{side:T.DoubleSide,emissive:ribbon,emissiveIntensity:.35}));
    r.geometry.translate(len/2,0,0);r.position.y=1.74;r.rotation.set(0,turn,droop);flag.add(r);}
  group.add(flag);
  // Drawn about twice life size, like the parcels' cane: at play distance a real one is a few pixels.
  const body=new T.Group();for(const c of [...group.children])if(c!==flag)body.add(c);body.scale.setScalar(TOY_SCALE);group.add(body);
  group.name=id;Object.assign(group.userData,{height:h*TOY_SCALE,flag,body});return group;
}

const TRAIL=14;
/** A faint streak behind a thrown toy: a flat ribbon through its last TRAIL positions, fading toward the tail. */
function trail(scene){
  const pos=new Float32Array(TRAIL*2*3),alpha=new Float32Array(TRAIL*2),idx=[];
  for(let i=1;i<TRAIL;i++)idx.push(2*i-2,2*i-1,2*i,2*i-1,2*i+1,2*i);
  // Faint, and faded at both ends: brightest just behind the toy, gone at its head and toward the tail.
  for(let i=0;i<TRAIL;i++){const t=i/(TRAIL-1);alpha[2*i]=alpha[2*i+1]=.22*Math.min(1,t*5)*(1-t);}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('alpha',new T.BufferAttribute(alpha,1));g.setIndex(idx);
  // Additive: a see-through blend drew solid in this pipeline (visual-review lessons, winter world 2026-12-04).
  const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,uniforms:{color:{value:new T.Color('#fff4d6')}},
    vertexShader:'attribute float alpha;varying float a;void main(){a=alpha;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'uniform vec3 color;varying float a;void main(){gl_FragColor=vec4(color*a,1.);}'});
  const mesh=new T.Mesh(g,mat);mesh.frustumCulled=false;mesh.visible=false;scene.add(mesh);
  const pts=[];
  return {mesh,
    push(p){pts.unshift(p.clone());if(pts.length>TRAIL)pts.pop();
      for(let i=0;i<TRAIL;i++){const a=pts[Math.min(i,pts.length-1)],b=pts[Math.min(i+1,pts.length-1)]??a,dx=a.x-b.x,dz=a.z-b.z,l=Math.hypot(dx,dz)||1,w=.035*(1-i/TRAIL);
        pos.set([a.x-dz/l*w,a.y,a.z+dx/l*w,a.x+dz/l*w,a.y,a.z-dx/l*w],i*6);}
      g.attributes.position.needsUpdate=true;mesh.visible=pts.length>2;},
    clear(){pts.length=0;mesh.visible=false;},
    dispose(){mesh.removeFromParent();g.dispose();mat.dispose();}};
}

export function createHeldItems({scene,ids}){
  const parcels=new Map(ids.map(id=>{const g=id.startsWith('toy_')?toy(id):parcel(id);g.visible=false;scene.add(g);return [id,g];}));
  const streaks=new Map(ids.filter(id=>id.startsWith('toy_')).map(id=>[id,trail(scene)]));
  const packs=new Map();
  /** A frame on this cat's back, carried by its torso bone, where parcels stack. */
  function pack(root){
    if(!packs.has(root)){
      const bone=['chest','spine','torso','hips'].map(n=>boneNamed(root,n)).find(Boolean)??root,frame=new T.Group();
      root.updateWorldMatrix(true,true);
      // Behind the torso in the cat's own frame (+z is its front), upright, at life size whatever the bone's scale.
      const up=root.worldToLocal(bone.getWorldPosition(new T.Vector3()));
      frame.position.set(0,up.y+.02,up.z-.27);root.add(frame);frame.updateWorldMatrix(true,false);bone.attach(frame);
      packs.set(root,frame);
    }
    return packs.get(root);
  }
  /** The wagon's load, laid in its bed side by side (wagon-model.js `bed`); stacked two wide at the back while he rides in front. */
  function layIn(list,bed,riding){
    list.forEach((id,i)=>{const g=parcels.get(id),h=g.userData.height;if(g.parent!==bed)bed.add(g);
      if(riding)g.position.set(-.34,h/2+(i>>1)*.17,i%2?.13:-.13);else g.position.set(-.33+(i%3)*.33,h/2,i<3?-.12:.13);g.rotation.set(0,(i*.7)%1.2-.3,0);g.userData.body?.rotation.set(0,0,0);g.visible=true;
      // Icons spread across the wagon, so from behind it each can be seen.
      g.userData.flag.visible=false;if(g.userData.icon){const n=list.filter(x=>parcels.get(x).userData.icon).indexOf(id),k=list.filter(x=>parcels.get(x).userData.icon).length;
        // Above his head height, so riding never hides one behind him.
        g.userData.icon.visible=true;g.userData.icon.position.set(0,h/2+.62,(n-(k-1)/2)*.28-g.position.z);g.userData.icon.scale.setScalar(.2);}});  // the bed is scaled by WAGON_SCALE
  }
  function stack(list,root){
    if(!root)return;const frame=pack(root);let y=0;
    for(const id of list){const g=parcels.get(id),h=g.userData.height;if(g.parent!==frame)frame.add(g);g.position.set(0,y+h/2,0);g.rotation.set(0,0,0);g.userData.body?.rotation.set(0,0,0);g.visible=true;g.userData.flag.visible=false;y+=h+.01;}
  }
  return {parcels,
    /** `items` is items.js state; `waiting` the ids the giver still has. */
    /** `wagon`: the wagon drawn (wagon-model.js), if he has it: then what he carries lies in its bed. */
    update(items,waiting,{player,giver,wagon=null,plain=false}){
      for(const g of parcels.values()){g.visible=false;if(g.userData.icon)g.userData.icon.visible=false;}
      const held=Object.keys(items).filter(id=>items[id].at==='carried').sort();
      if(wagon)layIn(held,wagon.userData.bed,wagon.userData.riding);else stack(held,player);
      stack(waiting,giver);
      for(const [id,i] of Object.entries(items)){
        if(i.at==='carried')continue;const g=parcels.get(id);if(g.parent!==scene)scene.add(g);
        const [x,y,z]=i.xyz_m,roll=i.at==='loose'?(i.travelled_m??0)*3:0;
        g.position.set(x,z+g.userData.height/2,-y);g.rotation.set(id.startsWith('toy_')?0:roll,id.length*.7,0);g.visible=true;
        // A parcel down in the grass shows its icon, high enough to clear the blades; a toy shows its cane.
        // Spilled in the grass: bigger and higher, so it can be found from the wagon.
        if(g.userData.icon){g.userData.flag.visible=false;g.userData.icon.visible=true;g.userData.icon.position.set(0,i.at==='ground'?1.3:.3,0);g.userData.icon.scale.setScalar(i.at==='ground'?.6:.36);}
        else g.userData.flag.visible=i.at==='ground';
        // The propeller spins while it flies, and leaves a faint streak.
        const flying=i.at==='loose'&&!i.stopped;
        if(g.userData.blades)g.userData.blades.rotation.y=flying?performance.now()/1000*25:.6;
        // Down in the grass it lies tipped over, blades toward the sky so it reads as a propeller; the cane stands.
        if(g.userData.blades)g.userData.body.rotation.set(i.at==='ground'?1.15:0,0,0);
        if(flying)streaks.get(id)?.push(g.position);else streaks.get(id)?.clear();
      }
      for(const [id,s] of streaks)if(items[id]?.at!=='loose')s.clear();
      if(plain)for(const g of parcels.values())if(g.userData.icon)g.userData.icon.visible=false;  // a scene has no signs floating in it
    },
    dispose(){for(const s of streaks.values())s.dispose();for(const g of parcels.values()){g.traverse(n=>{if(n.isMesh){n.geometry.dispose();n.material.dispose();}});g.removeFromParent();}}};
}
