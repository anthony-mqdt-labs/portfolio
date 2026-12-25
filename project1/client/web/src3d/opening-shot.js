/** The opening: a flight down the valley with Juno on her kite, authored in world metres (east, north, up).
 *
 * From the waterfall, low over the lake and up the shore. There she peels off west around the giants while the camera
 * goes straight through the village between its bridges, and comes down behind Ronin as she banks round the meadow and
 * lands in front of him. Each key is [seconds, x, y, z]: camera and kite share one clock, so they stay together. The
 * line is fitted to the trees and the bridges: recheck it in the game when either moves.
 */
export const openingShot = {
  ronin: {x: -709.62296, y: 493.78108, heading: 1.614},
  fov: 62,
  seconds: 17,
  settle: 13.4,  // from here the camera eases from its path onto the live chase view
  camera: [
    [0, -440, 130, 120], [2.5, -500, 215, 92], [5, -570, 295, 62], [7.5, -648, 352, 64], [9.5, -703, 396, 84],
    [11.5, -706, 432, 85.5], [13.4, -707, 462, 82], [17, -709.5, 487, 73],
  ],
  juno: [
    [0, -455, 152, 112], [2.5, -517, 236, 82], [5, -592, 312, 52], [7.5, -683, 362, 61], [9, -731, 395, 78], [10.5, -737, 432, 84],
    [12, -737, 470, 83], [13.5, -733, 504, 79.5], [14.7, -722, 526, 76.5], [15.7, -710, 527, 74], [16.6, -705.5, 518, 71.8], [17.6, -708, 507, 69.6],
  ],
  // What the camera looks at: the falls and the lake, then her, then the village, then him.
  look: [
    [0, -540, 400, 78], [2.5, -590, 380, 66], [5, -680, 405, 68], [7.5, -712, 440, 80], [9.5, -709, 480, 77], [11.5, -711, 500, 73],
    [13.4, -711, 512, 71], [17, -710, 515, 70],
  ],
  // Where she stands once she is down, facing him.
  landing: {x: -712.5, y: 503.5},
  call: 'Ronin! Stay right there, I’m coming down!', call_s: 9.6,
  greeting: 'What a morning! Come here, I want to show you something.',
};

/** The point at time t on timed keys, through every key at a steady change of speed (cubic Hermite). */
export function along(keys,t){
  const n=keys.length-1;t=Math.max(keys[0][0],Math.min(keys[n][0],t));
  let i=0;while(i<n-1&&t>keys[i+1][0])i++;
  const slope=(j,a)=>{const l=keys[Math.max(0,j-1)],r=keys[Math.min(n,j+1)];return (r[a]-l[a])/(r[0]-l[0]);};
  const p=keys[i],q=keys[i+1],h=q[0]-p[0],u=(t-p[0])/h,u2=u*u,u3=u2*u;
  return [1,2,3].map(a=>(2*u3-3*u2+1)*p[a]+(u3-2*u2+u)*h*slope(i,a)+(3*u2-2*u3)*q[a]+(u3-u2)*h*slope(i+1,a));
}

/** Juno's kite at time t, over `pose` (a launched parakite state): along her line, banked into the turn. */
export function kiteAt(pose,t){
  const e=.12,[x,y,z]=along(openingShot.juno,t),a=along(openingShot.juno,t-e),b=along(openingShot.juno,t+e);
  const end=openingShot.juno.at(-1)[0],h=Math.min(t+e,end)-Math.max(0,t-e),vx=(b[0]-a[0])/h,vy=(b[1]-a[1])/h,vz=(b[2]-a[2])/h;
  const p=along(openingShot.juno,t-3*e),q=along(openingShot.juno,t+3*e),h1=Math.atan2(y-p[1],x-p[0]),h2=Math.atan2(q[1]-y,q[0]-x);
  const turn=Math.atan2(Math.sin(h2-h1),Math.cos(h2-h1))/(3*e),speed=Math.hypot(vx,vy);
  // Heading grows to the left; a positive bank leans right.
  const bank=Math.max(-.95,Math.min(.95,-Math.atan(speed*turn/9.81)));
  return {...pose,x,y,z,heading:Math.atan2(vy,vx),speed,groundSpeed:speed,vertical:vz,bank,pitch:Math.max(-.5,Math.min(.35,Math.atan2(vz,speed)*.6)),grounded:false};
}

/** Her part of the opening, on its own clock: it goes on to the landing whatever the camera does.
 * `launch()`: a parakite state to fly; `stage(pose, airborne)`: put her there; `say(text)`; `onLanded()`. */
export function createOpeningFlight({launch,stage,say,onLanded}){
  let t=-1,pose=null,called=false;
  const end=openingShot.juno.at(-1)[0];
  return {
    begin(){pose=launch();t=0;called=false;stage(kiteAt(pose,0),true);},
    get flying(){return t>=0;},
    update(dt){
      if(t<0)return;
      t+=dt;
      if(!called&&t>=openingShot.call_s){called=true;say(openingShot.call);}
      if(t<end){stage(kiteAt(pose,t),true);return;}
      t=-1;onLanded();
    },
  };
}
