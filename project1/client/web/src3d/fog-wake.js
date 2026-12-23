/** The air a moving body stirs in the fog. A small incompressible flow on a 256 x 256 grid (40 cm cells) follows
 * the player: whoever moves through it (the cat, his friends, a wing) pushes air along, the push curls up into
 * eddies behind them, and the eddies carry the fog's own detail with them.
 *
 * `carried` is read by the air march: rg = how far the air here has been carried (m, scene x and z), so the fog's
 * pattern is looked up where the air came from and visibly swirls; b = how much of the fog is torn open (0..1);
 * a = the height the stir happened at (m over `area.w`). Everything settles back in twenty seconds or so.
 */
import * as T from '../vendor/three.module.min.js';
const SIZE=256,SPAN_M=102.4,CELL=SPAN_M/SIZE,BODIES=8,PRESSURE_PASSES=14;

export function createFogWake(renderer){
  const target=()=>new T.WebGLRenderTarget(SIZE,SIZE,{type:T.HalfFloatType,format:T.RGBAFormat,depthBuffer:false,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
  const velocity=[target(),target()],carried=[target(),target()],pressure=[target(),target()];
  const u={uVel:{value:null},uCarried:{value:null},uPressure:{value:null},uShift:{value:new T.Vector2()},uDt:{value:.016},uCount:{value:0},
    uFrom:{value:Array.from({length:BODIES},()=>new T.Vector4())},uTo:{value:Array.from({length:BODIES},()=>new T.Vector4())}};
  const pass=body=>new T.RawShaderMaterial({glslVersion:T.GLSL3,depthTest:false,depthWrite:false,uniforms:u,vertexShader:'in vec3 position;void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`precision highp float;out vec4 o;uniform sampler2D uVel,uCarried,uPressure;uniform vec2 uShift;uniform float uDt;uniform int uCount;uniform vec4 uFrom[${BODIES}],uTo[${BODIES}];
      const float N=${SIZE}.,CELL=${CELL};
      vec4 at(sampler2D t,vec2 cell){vec2 q=cell/N;return any(lessThan(q,vec2(0.)))||any(greaterThan(q,vec2(1.)))?vec4(0.):texture(t,q);}
      // How close this cell is to the path a body took this frame (1 on it), and that body's push.
      float near(int i,vec2 p){vec2 a=uFrom[i].xy,b=uTo[i].xy,ab=b-a;float t=clamp(dot(p-a,ab)/max(dot(ab,ab),1e-4),0.,1.),d=length(p-a-ab*t)/uFrom[i].z;return exp(-d*d);}
      ${body}`});
  const advect=pass(`void main(){vec2 p=gl_FragCoord.xy+uShift;vec2 v=at(uVel,p).xy;v=at(uVel,p-v*uDt/CELL).xy;
      float curl=0.;vec2 e=vec2(1.,0.);
      // Vorticity confinement: the grid would smear small eddies out, this keeps them turning.
      #define W(q) (at(uVel,(q)+e.xy).y-at(uVel,(q)-e.xy).y-at(uVel,(q)+e.yx).x+at(uVel,(q)-e.yx).x)
      curl=W(p);vec2 g=vec2(abs(W(p+e.xy))-abs(W(p-e.xy)),abs(W(p+e.yx))-abs(W(p-e.yx)));g/=length(g)+1e-3;
      v+=vec2(g.y,-g.x)*curl*uDt*2.2;v*=exp(-uDt*.22);
      vec2 cell=gl_FragCoord.xy;
      for(int i=0;i<${BODIES};i++){if(i>=uCount)break;float w=near(i,cell);v=mix(v,uTo[i].zw,w*min(1.,uDt*11.));}
      vec2 edge=min(cell,N-cell);v*=smoothstep(0.,16.,min(edge.x,edge.y));float s=length(v);if(s>9.)v*=9./s;o=vec4(v,0.,0.);}`);
  const divergence=pass(`void main(){vec2 p=gl_FragCoord.xy,e=vec2(1.,0.);o=vec4(0.,.5*(at(uVel,p+e.xy).x-at(uVel,p-e.xy).x+at(uVel,p+e.yx).y-at(uVel,p-e.yx).y),0.,0.);}`);
  const relax=pass(`void main(){vec2 p=gl_FragCoord.xy,e=vec2(1.,0.);vec4 c=at(uPressure,p);o=vec4(.25*(at(uPressure,p+e.xy).x+at(uPressure,p-e.xy).x+at(uPressure,p+e.yx).x+at(uPressure,p-e.yx).x-c.y),c.y,0.,0.);}`);
  const project=pass(`void main(){vec2 p=gl_FragCoord.xy,e=vec2(1.,0.);o=vec4(at(uVel,p).xy-.5*vec2(at(uPressure,p+e.xy).x-at(uPressure,p-e.xy).x,at(uPressure,p+e.yx).x-at(uPressure,p-e.yx).x),0.,0.);}`);
  const carry=pass(`void main(){vec2 cell=gl_FragCoord.xy,v=at(uVel,cell).xy;vec2 from=cell+uShift-v*uDt/CELL,e=vec2(1.5,0.);vec4 c=at(uCarried,from);
      // The opening widens and softens as it ages, as a wake does.
      float widened=.25*(at(uCarried,from+e.xy).z+at(uCarried,from-e.xy).z+at(uCarried,from+e.yx).z+at(uCarried,from-e.yx).z);c.z=mix(c.z,widened,min(1.,uDt*5.));
      c.xy=(c.xy+v*uDt)*exp(-uDt/5.);float l=length(c.xy);if(l>9.)c.xy*=9./l;c.z*=exp(-uDt/9.);
      for(int i=0;i<${BODIES};i++){if(i>=uCount)break;float w=near(i,cell);float pace=min(1.,length(uTo[i].zw)/3.);c.z=max(c.z,w*.96*pace);c.w=mix(c.w,uFrom[i].w,min(1.,w*3.)*pace);}
      o=c;}`);
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1),quad=new T.Mesh(new T.PlaneGeometry(2,2));quad.frustumCulled=false;scene.add(quad);
  const area={value:new T.Vector4(0,0,SPAN_M,0)};let x0=NaN,z0=NaN,still=0;
  const draw=(m,to)=>{quad.material=m;renderer.setRenderTarget(to);renderer.render(scene,camera);};
  return {
    area,get carried(){return carried[0].texture;},target:()=>carried[0],
    /** The heights in `carried.a` are over this scene y. */
    base:{value:0},
    /** `centre` {x,z}; `bodies` [{x,y,z,vx,vz,r}] in scene metres and m/s. Rests, costing nothing, once the air has settled. */
    update(dt,centre,bodies){
      dt=Math.min(.05,Math.max(1e-3,dt));
      const moving=bodies.filter(b=>Math.hypot(b.vx,b.vz)>.15).slice(0,BODIES);
      still=moving.length?0:still+dt;if(still>24){area.value.w=0;return;}
      const nx=Math.round((centre.x-SPAN_M/2)/CELL)*CELL,nz=Math.round((centre.z-SPAN_M/2)/CELL)*CELL;
      const fresh=!(area.value.w>0)||Math.hypot(nx-x0,nz-z0)>SPAN_M;
      if(fresh)this.base.value=Math.round(centre.y??0);
      u.uShift.value.set(fresh?1e5:(nx-x0)/CELL,fresh?1e5:(nz-z0)/CELL);x0=nx;z0=nz;u.uDt.value=dt;u.uCount.value=moving.length;
      moving.forEach((b,i)=>{const cx=(b.x-x0)/CELL,cz=(b.z-z0)/CELL;
        u.uFrom.value[i].set(cx-b.vx*dt/CELL,cz-b.vz*dt/CELL,Math.max(3.2,1.8*b.r/CELL),b.y-this.base.value);u.uTo.value[i].set(cx,cz,b.vx*.8,b.vz*.8);});
      const before=renderer.getRenderTarget(),auto=renderer.autoClear;renderer.autoClear=false;
      try{
        u.uVel.value=velocity[0].texture;draw(advect,velocity[1]);velocity.reverse();
        u.uVel.value=velocity[0].texture;draw(divergence,pressure[0]);
        for(let i=0;i<PRESSURE_PASSES;i++){u.uPressure.value=pressure[0].texture;draw(relax,pressure[1]);pressure.reverse();}
        u.uPressure.value=pressure[0].texture;draw(project,velocity[1]);velocity.reverse();
        u.uVel.value=velocity[0].texture;u.uCarried.value=carried[0].texture;draw(carry,carried[1]);carried.reverse();
      }finally{renderer.setRenderTarget(before);renderer.autoClear=auto;}
      area.value.set(x0,z0,SPAN_M,1);
    },
    dispose(){for(const t of [...velocity,...carried,...pressure])t.dispose();for(const m of [advect,divergence,relax,project,carry])m.dispose();quad.geometry.dispose();},
  };
}
