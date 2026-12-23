/** What a body does to the water when it goes in fast, and what the water does back.
 *
 * Above: a crown thrown up round the hole, spray that rises and falls back, and a moment later the jet that springs from
 * the middle as the hole closes. Below: the air dragged down with the diver, as a white plume that breaks up into
 * bubbles, each rising at the pace of its size, and a thinner trail for as long as the diver is fast. Everything is thrown
 * once with a place, a time and a velocity; the vertex shader works out the rest, so a thousand of them cost two draws.
 */
import * as T from '../vendor/three.module.min.js';
import {style} from './style.js';

const DROPS=1800,BUBBLES=2400,CROWNS=2,GRAVITY=17;

/** How big a splash is for a speed into the water (m/s): 0 for a step in, 1 for a fall from about 50 m. */
export const plungeSize=mps=>Math.max(0,Math.min(1,(mps-6)/54));

function thrown(count,uniforms,vertexShader,fragmentShader){
  const g=new T.BufferGeometry(),at=new T.BufferAttribute(new Float32Array(count*4).fill(-1e3),4),go=new T.BufferAttribute(new Float32Array(count*4),4);
  g.setAttribute('position',new T.BufferAttribute(new Float32Array(count*3),3));g.setAttribute('at',at);g.setAttribute('go',go);
  const points=new T.Points(g,new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,alphaToCoverage:true}));points.frustumCulled=false;points.visible=false;
  let next=0,until=-1;
  return {points,
    /** One more: a place, the second it starts, a velocity (scene m/s) and a size (m). */
    add(x,y,z,t,vx,vy,vz,size,life){at.setXYZW(next,x,y,z,t);go.setXYZW(next,vx,vy,vz,size);next=(next+1)%count;at.needsUpdate=go.needsUpdate=true;until=Math.max(until,t+life);},
    tick(time){points.visible=time<until;}};
}

export function createPlungeFx(scene,{random=Math.random}={}){
  const group=new T.Group();group.name='plunge_fx';scene.add(group);
  const clock={value:0},uniforms={uNow:clock,uScale:{value:900},uSurface:{value:30},uLight:style.waterLight};
  const light=`uniform vec3 uLight;varying float vA;varying vec3 vTint;`;
  const drops=thrown(DROPS,uniforms,`attribute vec4 at,go;uniform float uNow,uScale,uSurface;varying float vA;varying vec3 vTint;
    void main(){float t=uNow-at.w;vec3 p=at.xyz+vec3(go.xz*(1.-exp(-1.1*t))/1.1,0.).xzy+vec3(0.,go.y*t-${(GRAVITY/2).toFixed(1)}*t*t,0.);
      vec4 v=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;float px=uScale*go.w/max(.2,-v.z);
      vA=t<0.||p.y<uSurface-.05?0.:min(1.,px*.7)*smoothstep(0.,.03,t);vTint=mix(vec3(.62,.8,.82),vec3(1.),fract(at.w*91.+go.x*7.));
      gl_PointSize=vA>0.?clamp(px,1.5,64.):0.;}`,
    `${light}void main(){vec2 c=gl_PointCoord-.5;float r=length(c)*2.;float a=vA*(1.-smoothstep(.7,1.,r));if(a<.04)discard;
      // A drop: clear in the middle, the sky in its rim, the sun on its shoulder.
      gl_FragColor=vec4(uLight*vTint*(.62+.35*r*r+.7*smoothstep(.35,.0,length(c-vec2(-.14,-.17)))),a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`);
  const bubbles=thrown(BUBBLES,uniforms,`attribute vec4 at,go;uniform float uNow,uScale,uSurface;varying float vA;varying vec3 vTint;
    void main(){float t=max(0.,uNow-at.w),rise=.35+min(1.,go.w*9.)*1.1,s=fract(at.x*13.7+at.w*7.1)*6.28;
      vec3 p=at.xyz+go.xyz*(1.-exp(-3.6*t))/3.6+vec3(0.,rise*max(0.,t-.28*(1.-exp(-t/.28))),0.);
      // They grow as the weight of water over them lessens, and wander as they climb.
      p.xz+=vec2(sin(t*(5.+s)+s),cos(t*(4.3+s)+s*2.))*(.03+go.w*.5)*min(1.,t);
      float size=go.w*(1.+.35*min(1.,t*.25));
      vec4 v=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;float px=uScale*size/max(.15,-v.z);
      vA=uNow<at.w||p.y>uSurface-.03||t>14.?0.:min(1.,px*.8);vTint=vec3(px);gl_PointSize=vA>0.?clamp(px,1.5,150.):0.;}`,
    `${light}void main(){vec2 c=gl_PointCoord*2.-1.;float r=length(c);float a=1.-smoothstep(.86,1.,r);if(a*vA<.04)discard;
      // A bubble is a mirror near its rim and nearly nothing in its middle; the sky stands in its upper half.
      float rim=smoothstep(.45,.95,r),sky=smoothstep(.35,-.7,c.y)*smoothstep(1.,.55,r),glint=smoothstep(.26,.05,length(c-vec2(-.34,-.42)));
      float small=1.-smoothstep(4.,16.,vTint.x);
      gl_FragColor=vec4(uLight*vec3(.86,1.,1.)*(.28+.75*rim+.5*sky+1.6*glint+.35*small),a*vA*mix(clamp(.16+.8*rim+.35*sky+glint,0.,1.),.9,small));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`);
  group.add(drops.points,bubbles.points);
  // The crown: a skirt of water that opens and falls back, torn along its lip.
  const skirt=new T.CylinderGeometry(1,1,1,72,8,true);skirt.translate(0,.5,0);
  const crowns=Array.from({length:CROWNS},()=>{const u={uAge:{value:9},uSize:{value:1},uSeed:{value:0},uLight:style.waterLight};
    const m=new T.Mesh(skirt,new T.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,side:T.DoubleSide,
      vertexShader:`uniform float uAge,uSize,uSeed;varying vec2 vAt;varying vec3 vN,vV;
        void main(){float h=position.y,a=atan(position.z,position.x);vAt=vec2(a,h);
          float life=.75+.45*uSize,u=clamp(uAge/life,0.,1.);
          float jag=.74+.2*sin(a*5.+uSeed)+.16*sin(a*13.-uSeed*2.)+.13*sin(a*29.+uSeed*3.)+.1*sin(a*47.-uSeed);
          float tall=(.7+3.4*uSize)*4.*u*(1.-u)*jag,wide=(.35+.5*uSize)+(1.2+2.2*uSize)*(1.-exp(-2.6*u));
          float r=wide*(1.+.42*h*h*(.4+u));vec3 p=vec3(cos(a)*r,tall*h-.12,sin(a)*r);
          vN=normalize(vec3(cos(a),.35,sin(a)));vec4 w=modelMatrix*vec4(p,1.);vV=cameraPosition-w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader:`uniform float uAge,uSize,uSeed;uniform vec3 uLight;varying vec2 vAt;varying vec3 vN,vV;
        float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
        float vnoise(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
        void main(){float u=uAge/(.75+.45*uSize);if(u>=1.)discard;
          // Thin water drawn upward: streaks along the rise, breaking into strings and beads toward the lip.
          vec2 q=vec2(cos(vAt.x),sin(vAt.x))*4.;float n=vnoise(q*2.6+vec2(uSeed,vAt.y*1.1-uAge*2.))*.42+vnoise(q*9.+vec2(vAt.y*1.7-uAge*3.,uSeed))*.36+vnoise(q*23.+vec2(vAt.y*5.-uAge*7.,uSeed))*.22;
          float hole=smoothstep(.0,.13,n-(vAt.y*.42+u*.42+.04));
          float edge=1.-abs(dot(normalize(vN),normalize(vV)));
          float a=hole*(.16+.42*edge*edge+.5*smoothstep(.45,.8,n)+.2*vAt.y)*(1.-smoothstep(.6,1.,u));if(a<.01)discard;
          gl_FragColor=vec4(uLight*mix(vec3(.34,.62,.64),vec3(.95),clamp(smoothstep(.35,.8,n)+vAt.y*.3,0.,1.)),min(.94,a));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`}));
    m.frustumCulled=false;m.visible=false;m.renderOrder=12;group.add(m);return m;});
  let nextCrown=0,owed=0;const r2=()=>random()*2-1;
  const api={group,
    /** Into the water at scene (x, z), `speed` m/s, travelling along `v` (scene m/s). */
    enter(x,y,z,speed,v){
      const now=clock.value,s=plungeSize(speed),n=s**.6;uniforms.uSurface.value=y;
      const m=crowns[nextCrown++%CROWNS],u=m.material.uniforms;m.position.set(x,y,z);u.uAge.value=0;u.uSize.value=s;u.uSeed.value=random()*40;m.visible=true;
      for(let i=0;i<140+900*n;i++){
        const a=random()*6.283,out=(1+4.5*n)*(.25+random()*.9),up=(2.5+10*n)*(.25+.85*random()**.8),r=.25+.5*n*random();
        drops.add(x+Math.cos(a)*r,y,z+Math.sin(a)*r,now+random()*.07,Math.cos(a)*out+v.x*.08,up,Math.sin(a)*out+v.z*.08,.012+.06*random()**4*(1+n),2);}
      // The hole closes and throws a jet straight up.
      if(s>.12)for(let i=0;i<140*n;i++){const u=random();drops.add(x+r2()*.14,y,z+r2()*.14,now+.34+.12*n+u*.16,r2()*.7,(6+9*n)*(1-u*.75),r2()*.7,.035+.09*random()**2,2.5);}
      const len=Math.hypot(v.x,v.y,v.z)||1;
      for(let i=0;i<120+520*n;i++){const u=random(),k=(2+13*n)*u,spread=.8+2.2*(1-u);
        bubbles.add(x+r2()*.4,y-.1-random()*.4,z+r2()*.4,now+u*.12,v.x/len*k+r2()*spread,v.y/len*k+r2()*spread,v.z/len*k+r2()*spread,.012+.1*random()**4*(1+n),12);}
      owed=0;
    },
    /** A body moving through the water at scene `p` with velocity `v`: air still leaving its coat while it is fast. */
    trail(p,v,dt,surface){
      const speed=Math.hypot(v.x,v.y,v.z);uniforms.uSurface.value=surface;if(speed<5)return;
      for(owed+=dt*Math.min(900,(speed-5)*45);owed>1;owed--){const back=random()*dt;
        bubbles.add(p.x-v.x*back+r2()*.22,p.y+.5-v.y*back+r2()*.3,p.z-v.z*back+r2()*.22,clock.value-back,v.x*.22+r2()*.5,v.y*.22+r2()*.5,v.z*.22+r2()*.5,.008+.045*random()**3,12);}
    },
    /** A breath let go under water. */
    breath(x,y,z,surface){uniforms.uSurface.value=surface;for(let i=0;i<7;i++)bubbles.add(x+r2()*.05,y+r2()*.05,z+r2()*.05,clock.value+i*.05+random()*.04,r2()*.3,.2,r2()*.3,.015+.045*random()**2,14);},
    update(dt,camera,viewportHeight){
      clock.value+=dt;uniforms.uScale.value=viewportHeight/(2*Math.tan(camera.fov*Math.PI/360));drops.tick(clock.value);bubbles.tick(clock.value);
      for(const m of crowns)if(m.visible){const u=m.material.uniforms;u.uAge.value+=dt;m.visible=u.uAge.value<.75+.45*u.uSize.value;}
      // Looking up, the surface's own window shows what stands over it; these would be drawn straight through it.
      const below=camera.position.y<uniforms.uSurface.value&&bubbles.points.visible;if(below)drops.points.visible=false;for(const m of crowns)m.layers.mask=below?0:1;
    },
    dispose(){for(const o of [drops.points,bubbles.points,...crowns]){o.geometry.dispose();o.material.dispose();}scene.remove(group);},
  };
  return api;
}
