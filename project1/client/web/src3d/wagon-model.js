/** Ronin's wagon, drawn (docs/superpowers/specs/2026-12-16-wagon-design.md), and the icon that floats over each parcel.
 * Where the wagon is belongs to shared/story/courier.js and shared/play/wagon.js; this only shows it.
 * Scene coordinates: x east, y up, z = -north. The wagon is built along +x (its front, where the tongue is).
 */
import * as T from '../vendor/three.module.min.js';

const mat=(color,extra={})=>new T.MeshStandardMaterial({color,roughness:.8,...extra});
/** Drawn larger than life (visual-review lessons, 2026-12-15): at life size the meadow, knee to hip high on him, swallowed
 * the wagon whole (the critic, 2026-12-16). */
export const WAGON_SCALE=1.6;
/** Between the middles of a pair of wheels, before the scale. */
const TRACK=.68;

/** A small wooden pull wagon: a plank bed with low sides, four spoked wheels, a tongue rising to his hand. `bed` is
 * where the load lies (its top, the wagon's own frame). */
export function buildWagon(){
  const root=new T.Group(),body=new T.Group();root.add(body);root.name='ronin_wagon';
  const add=(geo,m,x,y,z,parent=body)=>{const o=new T.Mesh(geo,m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;};
  const wood=mat('#a8743f'),dark=mat('#6e4a2a'),iron=mat('#3b3b3d',{metalness:.5,roughness:.5}),red=mat('#b5412e',{roughness:.6});
  const L=1,W=.58,H=.36;
  add(new T.BoxGeometry(L,.05,W),wood,0,H,0);
  for(const z of [-W/2,W/2])add(new T.BoxGeometry(L,.16,.04),red,0,H+.08,z);
  for(const x of [-L/2,L/2])add(new T.BoxGeometry(.04,.16,W),red,x,H+.08,0);
  for(let i=-2;i<=2;i++)add(new T.BoxGeometry(.012,.052,W-.02),dark,i*L/5.2,H+.001,0);
  // Axles and wheels: tyre, hub and four spokes.
  for(const x of [-.32,.32]){
    add(new T.CylinderGeometry(.02,.02,W+.12,8),iron,x,.17,0).rotation.x=Math.PI/2;
    for(const z of [-(W/2+.05),W/2+.05]){
      const wheel=new T.Group();wheel.position.set(x,.17,z);body.add(wheel);
      add(new T.TorusGeometry(.15,.025,8,20),iron,0,0,0,wheel);add(new T.CylinderGeometry(.035,.035,.05,10),dark,0,0,0,wheel).rotation.x=Math.PI/2;
      for(let k=0;k<4;k++){const sp=add(new T.BoxGeometry(.28,.016,.016),wood,0,0,0,wheel);sp.rotation.z=k*Math.PI/4;}
      root.userData.wheels=[...(root.userData.wheels??[]),wheel];
    }
  }
  // The tongue: from the front axle up toward his hand, with a T handle.
  const tongue=new T.Group();tongue.position.set(L/2-.05,.22,0);body.add(tongue);
  add(new T.CylinderGeometry(.018,.018,.9,6),dark,.45,0,0,tongue).rotation.z=Math.PI/2;
  add(new T.CylinderGeometry(.02,.02,.22,6),dark,.9,0,0,tongue).rotation.x=Math.PI/2;
  tongue.rotation.z=.55;root.userData.tongue=tongue;
  const bed=new T.Group();bed.position.set(0,H+.03,0);body.add(bed);
  body.scale.setScalar(WAGON_SCALE);
  Object.assign(root.userData,{bed,body,bedY:bed.position.y});return root;
}

/** Put the wagon where the courier says: on the ground, facing `heading` (radians from east), its body pitched to the
 * slope under it; the wheels turn with the distance rolled. `ground(x, y)` is the terrain height. `ride`: the ride's state
 * while he rides it (true where the caller has none), else false; `pose` its wagonPose (shared/play/wagon.js): the tip
 * onto two wheels, the rocking and the rattle of the load. A ride that ends with the wagon out of his hands
 * (`w.towing` false) was a spill: it lies on its side until he has it again. */
export function placeWagon(root,w,ground,ride=false,pose=null){
  const u=root.userData,body=u.body,L=WAGON_SCALE,h=w.heading,fx=Math.cos(h)*L/2,fy=Math.sin(h)*L/2;
  const front=ground(w.x+fx,w.y+fy)??w.z,back=ground(w.x-fx,w.y-fy)??w.z,now=performance.now(),dt=Math.min(.1,(now-(u.at??now))/1000);u.at=now;
  const last=u.last;u.last={x:w.x,y:w.y};
  if(last)for(const wheel of u.wheels){const d=Math.hypot(w.x-last.x,w.y-last.y);wheel.rotation.z-=d/(.15*WAGON_SCALE);}
  if(ride)u.down=0;else if(u.riding&&w.towing===false)u.down=Math.sign(u.roll||1);
  if(w.towing)u.down=0;
  const goal=ride?pose?.roll??0:(u.down??0)*Math.PI/2;u.roll=ride?goal:(u.roll??0)+(goal-(u.roll??0))*(1-Math.exp(-dt*9));
  // Off a lip it is where the ride is, in the air; else on the ground.
  root.position.set(w.x,ride&&ride.grounded===false?ride.z:(front+back)/2,-w.y);root.rotation.set(0,h,0);
  // Tipped about the wheels it still stands on, half a track out: +x is its front, so a positive turn about x rolls it right.
  const a=u.roll,out=Math.sign(a)*TRACK/2*WAGON_SCALE;body.rotation.set(a,0,Math.atan2(front-back,L));
  body.position.set(0,Math.abs(out*Math.sin(a)),out*(1-Math.cos(a)));
  const r=pose?.rattle;u.bed.position.set(0,u.bedY+(r?.up??0),r?.across??0);u.bed.rotation.y=r?.turn??0;
  const running=!!ride?.wagon&&!pose?.seated;
  u.tongue.rotation.z=ride&&!running?1.85:.55;  // riding, he holds the tongue back over the bed to steer
  u.tongue.rotation.y=-(ride?.wagon?.turn??0)*.4;
  u.riding=!!ride;  // and the load is stacked behind him (held-items.js)
  root.visible=true;
}

const ICONS={
  // A fish for tobu, who fishes the river bank.
  parcel_tobu:(c,s)=>{c.beginPath();c.ellipse(s*.46,s*.5,s*.24,s*.13,0,0,7);c.fill();c.beginPath();c.moveTo(s*.68,s*.5);c.lineTo(s*.84,s*.36);c.lineTo(s*.84,s*.64);c.closePath();c.fill();
    c.fillStyle='#24384a';c.beginPath();c.arc(s*.34,s*.47,s*.03,0,7);c.fill();},
  // A blimp for juno, who keeps the generator blimps flying.
  parcel_juno:(c,s)=>{c.beginPath();c.ellipse(s*.5,s*.43,s*.3,s*.14,0,0,7);c.fill();c.fillRect(s*.42,s*.58,s*.16,s*.07);
    c.beginPath();c.moveTo(s*.76,s*.43);c.lineTo(s*.86,s*.3);c.lineTo(s*.86,s*.56);c.closePath();c.fill();},
  // A sprig of herbs for ume, at her herb beds.
  parcel_ume:(c,s)=>{c.strokeStyle='#fff';c.lineWidth=s*.04;c.beginPath();c.moveTo(s*.5,s*.82);c.lineTo(s*.5,s*.26);c.stroke();
    for(const [y,d] of [[.62,-1],[.5,1],[.38,-1],[.28,1]]){c.beginPath();c.ellipse(s*(.5+d*.11),s*y,s*.1,s*.05,d*.6,0,7);c.fill();}},
};

/** The icon over a parcel: its neighbour's mark, white on the parcel's string colour, as a sprite. */
export function parcelIcon(id,colour){
  const size=128,canvas=Object.assign(document.createElement('canvas'),{width:size,height:size}),c=canvas.getContext('2d');
  c.fillStyle='#fffaf0';c.beginPath();c.arc(size/2,size/2,size*.47,0,7);c.fill();
  c.fillStyle=colour;c.beginPath();c.arc(size/2,size/2,size*.42,0,7);c.fill();
  c.fillStyle='#fff';(ICONS[id]??(()=>{}))(c,size);
  const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;
  const sprite=new T.Sprite(new T.SpriteMaterial({map:tex,transparent:true,depthWrite:false}));sprite.scale.setScalar(.36);sprite.renderOrder=2;return sprite;
}
