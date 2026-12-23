/** The valley's fog as cold air: a shallow layer that runs downhill over the real ground.
 *
 * On a clear, still night every slope cools the air that touches it. That air is heavier, so it drains down the
 * gullies, gathers on the benches, fills the valley floor and spills over any lip on the way: fog pours over the
 * cliffs because cold air does. This solves the layer's thickness on the terrain's own 8 m samples (the block and the
 * ground round it, 8 km across) with the "virtual pipes" form of the shallow water equations and a reduced gravity:
 * unconditionally non-negative, conserves what it moves, and happy on a cliff. Forest slows it. Falling air warms and
 * dries, and the sun burns the layer off, so it settles into a balance instead of filling up.
 *
 * Fog moves a few metres a second, so the grid is stepped a few times a second, not every frame.
 * `display` is what the air march reads (atmosphere-volume.js): r = the fog's floor (scene y, softened so a
 * falling sheet stands off the rock), g = visible thickness (m), ba = velocity (scene x, z, m/s).
 */
import * as T from '../vendor/three.module.min.js';

export const FOG_CELL_M=8,FOG_CELLS=1024,FOG_SPAN_M=FOG_CELL_M*FOG_CELLS;
const COARSE=256,STEP_S=.5;

/** Running-mean blur of a square grid, `r` cells either side. */
export function boxBlur(source,n,r){
  const pass=(from,stride,step)=>{
    const out=new Float32Array(from.length);
    for(let line=0;line<n;line++){
      const base=line*stride;let sum=0;
      for(let k=-r;k<=r;k++)sum+=from[base+Math.min(n-1,Math.max(0,k))*step];
      for(let k=0;k<n;k++){out[base+k*step]=sum/(2*r+1);sum+=from[base+Math.min(n-1,k+r+1)*step]-from[base+Math.max(0,k-r)*step];}
    }
    return out;
  };
  return pass(pass(source,n,1),1,n);
}
/** Where cold, moist air is made (0..1): every slope under the snow line a little, hollows and high basins more, and
 * most of all beside open water and under trees, which give off their own. `dip` is how far the ground lies under its surroundings (m), `wet` the metres to water. */
export function fogSource(height,dip,wet,trees=0){
  const ramp=(a,b,v)=>{const t=Math.min(1,Math.max(0,(v-a)/(b-a)));return t*t*(3-2*t);};
  // The great walls behind the benches shed the most cold air, onto the benches under them.
  return (1-ramp(650,1100,height))*(1+5*ramp(90,200,height))*(.2+.45*ramp(0,60,dip)+.45*(1-ramp(0,90,wet))+.4*trees);
}

const FULLSCREEN='void main(){gl_Position=vec4(position.xy,0.,1.);}';
export function createFogFlow(renderer,{height,water=()=>null,forest=()=>0}){
  // The ground as the fog feels it, built on first use: heights (water surfaces stand in for beds), sources, drag.
  let ground=null,coarseGround=null;
  function* groundRows(){
    const n=FOG_CELLS,h=new Float32Array(n*n),wet=new Float32Array(n*n).fill(1e4),half=FOG_SPAN_M/2;
    for(let r=0;r<n;r++)for(let c=0;c<n;c++){
      const x=(c+.5)*FOG_CELL_M-half,y=half-(r+.5)*FOG_CELL_M,i=r*n+c;let z=height(x,y)??0;
      const w=water(x,y);if(w){wet[i]=w.distance;if(w.distance<4)z=Math.max(z,w.level);}
      h[i]=z;if(c===n-1)yield;
    }
    const near=boxBlur(h,n,2);yield;const once=boxBlur(h,n,24);yield;const wide=boxBlur(once,n,24),data=new Float32Array(n*n*4);yield;
    for(let r=0;r<n;r++)for(let c=0;c<n;c++){
      const i=r*n+c,x=(c+.5)*FOG_CELL_M-half,y=half-(r+.5)*FOG_CELL_M;
      data[i*4]=h[i];data[i*4+1]=fogSource(h[i],wide[i]-h[i],wet[i],forest(x,y)??0);data[i*4+2]=forest(x,y)??0;data[i*4+3]=near[i];if(c===n-1)yield;
    }
    const make=(d,size)=>{const t=new T.DataTexture(d,size,size,T.RGBAFormat,T.FloatType);t.needsUpdate=true;return t;};
    ground=make(data,n);
    const k=n/COARSE,small=new Float32Array(COARSE*COARSE*4);
    for(let r=0;r<COARSE;r++)for(let c=0;c<COARSE;c++)for(let ch=0;ch<4;ch++){
      let s=0;for(let a=0;a<k;a++)for(let b=0;b<k;b++)s+=data[((r*k+a)*n+c*k+b)*4+ch];small[(r*COARSE+c)*4+ch]=s/(k*k);
    }
    coarseGround=make(small,COARSE);
  }
  const target=(size,filter=T.NearestFilter)=>new T.WebGLRenderTarget(size,size,{type:T.HalfFloatType,format:T.RGBAFormat,depthBuffer:false,minFilter:filter,magFilter:filter});
  let fine=null,coarse=null;
  const display=target(FOG_CELLS,T.LinearFilter),sunHeight=target(FOG_CELLS/2,T.LinearFilter);
  const shared={uGround:{value:null},uState:{value:null},uFlux:{value:null},uN:{value:FOG_CELLS},uCell:{value:FOG_CELL_M},uDt:{value:STEP_S},
    // Source (m/s at full strength), how long the layer lasts (s), reduced gravity (m/s2), ground drag (1/s).
    uMake:{value:.03},uLast:{value:1500},uGravity:{value:.2},uDrag:{value:.06},uWind:{value:new T.Vector2()}};
  const pass=(uniforms,body)=>new T.RawShaderMaterial({glslVersion:T.GLSL3,depthTest:false,depthWrite:false,uniforms,vertexShader:'in vec3 position;'+FULLSCREEN,
    fragmentShader:`precision highp float;precision highp int;out vec4 o;uniform sampler2D uGround,uState,uFlux;uniform float uN,uCell,uDt,uMake,uLast,uGravity,uDrag;uniform vec2 uWind;
      vec4 G(ivec2 p){return texelFetch(uGround,clamp(p,ivec2(0),ivec2(uN)-1),0);}
      vec4 S(ivec2 p){return texelFetch(uState,clamp(p,ivec2(0),ivec2(uN)-1),0);}
      ${body}`});
  // Flow out of each cell to its four neighbours (-x, +x, -z, +z), m2/s for each metre of edge.
  const flux=pass(shared,`void main(){
      ivec2 p=ivec2(gl_FragCoord.xy);float h=S(p).r;vec4 g=G(p),was=texelFetch(uFlux,p,0);float top=g.r+h;
      vec4 tops=vec4(G(p+ivec2(-1,0)).r+S(p+ivec2(-1,0)).r,G(p+ivec2(1,0)).r+S(p+ivec2(1,0)).r,G(p+ivec2(0,-1)).r+S(p+ivec2(0,-1)).r,G(p+ivec2(0,1)).r+S(p+ivec2(0,1)).r);
      // A breeze leans on the layer as a small extra slope; crowns and trunks hold it back.
      vec4 slope=(top-tops)/uCell+vec4(-uWind.x,uWind.x,-uWind.y,uWind.y);
      vec4 f=(was+uDt*uGravity*h*min(slope,vec4(3.)))/(1.+uDt*uDrag*(1.+3.*g.b));
      f=clamp(f,vec4(0.),vec4(h*7.));
      // Never more than the cell holds.
      float leaving=(f.x+f.y+f.z+f.w)*uDt/uCell;f*=min(1.,h*.9/max(leaving,1e-5));
      o=f;}`);
  const move=pass(shared,`vec4 F(ivec2 p){return (any(lessThan(p,ivec2(0)))||any(greaterThanEqual(p,ivec2(uN))))?vec4(0.):texelFetch(uFlux,p,0);}
    void main(){
      ivec2 p=ivec2(gl_FragCoord.xy);vec4 g=G(p),f=F(p);float h=S(p).r;
      float fromL=F(p+ivec2(-1,0)).y,fromR=F(p+ivec2(1,0)).x,fromD=F(p+ivec2(0,-1)).w,fromU=F(p+ivec2(0,1)).z;
      h+=uDt/uCell*(fromL+fromR+fromD+fromU-f.x-f.y-f.z-f.w);
      vec2 v=.5*vec2(fromL-f.x+f.y-fromR,fromD-f.z+f.w-fromU)/max(h,.6);
      float speed=length(v);if(speed>7.)v*=7./speed;
      // Air that falls warms and dries: a sheet thins on its way down a face.
      float falls=max(0.,dot(v,-vec2(G(p+ivec2(1,0)).r-G(p-ivec2(1,0)).r,G(p+ivec2(0,1)).r-G(p-ivec2(0,1)).r)/(2.*uCell)));
      // Deep fog is worn down: from above by the dry wind, and over the valley floor from below too, by water and
      // meadow still warm from the day. The shaded benches under the walls keep theirs, until it tops their rims.
      float keep=mix(17.,85.,smoothstep(80.,190.,g.r));
      h+=uDt*(uMake*g.g-h*((1.+2.*h*h/(keep*keep))/uLast+.0008*falls));
      vec2 edge=min(vec2(p),uN-1.-vec2(p));h*=smoothstep(0.,6.,min(edge.x,edge.y));
      o=vec4(clamp(h,0.,220.),v,0.);}`);
  const show=pass(shared,`void main(){
      ivec2 p=ivec2(gl_FragCoord.xy);vec4 g=G(p);
      // One soft pass over the layer; the rock's own steps stay out of its surface.
      vec4 s=S(p)*.25;for(int i=0;i<4;i++){ivec2 d=ivec2(i==0?1:i==1?-1:0,i==2?1:i==3?-1:0);s+=S(p+d)*.125+S(p+ivec2(d.x-d.y,d.x+d.y))*.0625;}
      float speed=length(s.gb);
      // Fast air drags still air in with it: a pouring sheet is deeper than the cold it carries, and thinner in it.
      float h=s.r*(1.+.55*speed);
      // Under a lip the sheet tumbles, billows out from the rock and frays as it falls: look up the face for the fog
      // that came over it, and let it hang below in proportion to what spills.
      vec2 rise=vec2(G(p+ivec2(2,0)).a-G(p-ivec2(2,0)).a,G(p+ivec2(0,2)).a-G(p-ivec2(0,2)).a)/(4.*uCell);float steep=length(rise);
      vec2 v=s.gb;float plume=0.;
      if(steep>.25){vec2 up=rise/steep;
        for(int k=1;k<=9;k++){ivec2 q=p+ivec2(round(up*float(k)));float drop=G(q).r-g.r;vec4 above=S(q);
          float over=smoothstep(.4,7.,above.r)*exp(-max(0.,drop)/110.)*smoothstep(6.,22.,drop);
          plume=max(plume,over*22.);}
        v=mix(v,-up*5.,smoothstep(1.,8.,plume));h=max(h,plume*smoothstep(.25,.8,steep));}
      vec2 edge=min(vec2(p),uN-1.-vec2(p));h*=smoothstep(8.,60.,min(edge.x,edge.y));
      o=vec4(max(g.r,g.a),h,v);}`);
  const upsample=pass(shared,`void main(){o=texture(uState,gl_FragCoord.xy/${FOG_CELLS}.);}`);
  const clear=pass(shared,'void main(){o=vec4(0.);}');
  // How high the mountains' shade reaches over each place: air above it is in the sun. The shadow map only covers
  // the ground near the player; this covers the whole valley, once for each light.
  const shadeUniforms={...shared,uSun:{value:new T.Vector3()}};
  const shade=pass(shadeUniforms,`uniform vec3 uSun;void main(){
      vec2 at=gl_FragCoord.xy/${FOG_CELLS/2}.*uN;vec2 way=uSun.xz/max(1e-4,length(uSun.xz));float rise=uSun.y/max(1e-4,length(uSun.xz)),top=0.;
      if(rise>0.)for(int i=1;i<220;i++){float t=float(i)*(1.6+float(i)*.012);vec2 q=at+way*t;if(any(lessThan(q,vec2(0.)))||any(greaterThan(q,vec2(uN))))break;
        top=max(top,texelFetch(uGround,ivec2(q),0).r-t*uCell*rise);}
      o=vec4(top,0.,0.,1.);}`);
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1),quad=new T.Mesh(new T.PlaneGeometry(2,2));quad.frustumCulled=false;scene.add(quad);
  function draw(material,to){quad.material=material;renderer.setRenderTarget(to);renderer.render(scene,camera);}
  function withRenderer(fn){const before=renderer.getRenderTarget(),auto=renderer.autoClear;renderer.autoClear=false;try{fn();}finally{renderer.setRenderTarget(before);renderer.autoClear=auto;}}
  const grid=(size,filter)=>({state:[target(size,filter),target(size,filter)],flux:[target(size),target(size)],size});
  function step(g,dt){
    const u=shared;u.uN.value=g.size;u.uCell.value=FOG_SPAN_M/g.size;u.uDt.value=dt;u.uGround.value=g.size===COARSE?coarseGround:ground;
    u.uState.value=g.state[0].texture;u.uFlux.value=g.flux[0].texture;draw(flux,g.flux[1]);g.flux.reverse();
    u.uFlux.value=g.flux[0].texture;draw(move,g.state[1]);g.state.reverse();
  }
  function present(){shared.uN.value=FOG_CELLS;shared.uCell.value=FOG_CELL_M;shared.uGround.value=ground;shared.uState.value=fine.state[0].texture;draw(show,display);}
  let ready=false,owed=0;
  function* night({age_s=2400,make=.03,last_s=1500}){
    if(!coarseGround)yield* groundRows();
    fine??=grid(FOG_CELLS);coarse??=grid(COARSE,T.LinearFilter);shared.uMake.value=make;shared.uLast.value=last_s;
    for(const t of [...coarse.state,...coarse.flux,...fine.flux])draw(clear,t);
    for(let s=0;s<age_s;s+=3){step(coarse,3);yield;}
    shared.uState.value=coarse.state[0].texture;draw(upsample,fine.state[0]);
    // The fine ground's own lips and gullies take over.
    for(let i=0;i<160;i++){step(fine,1);yield;}
    present();ready=true;owed=0;
  }
  let work=null,worked='';
  function advance(a,budget_ms=Infinity){
    const key=[a.age_s,a.make,a.last_s].join();if(key!==worked){work=night(a);worked=key;ready=false;}
    const until=performance.now()+budget_ms;withRenderer(()=>{while(!work.next().done)if(performance.now()>=until)return;});
  }
  const api={
    display,sunHeight,uniforms:shared,span:FOG_SPAN_M,
    get ready(){return ready;},
    /** Build every shader now, behind the loading screen. */
    prepare(){withRenderer(()=>{for(const m of [flux,move,show,upsample,shade,clear])draw(m,sunHeight);});},
    /** Start a night's fog: `age_s` seconds of drainage worked out on a coarse grid, then handed to the fine one. All that
     * `warm` has not done yet is done at once. */
    begin(night){advance(night);},
    /** Call every frame before the first fog, with the same night: a little of the work each time, so that the hour does not stall. */
    warm(night){if(!ready)advance(night,.5);},
    /** The shade the mountains cast, for this sun. */
    setSun(sun){if(!ground)return;shadeUniforms.uSun.value.copy(sun).normalize();withRenderer(()=>{shared.uN.value=FOG_CELLS;shared.uCell.value=FOG_CELL_M;shared.uGround.value=ground;draw(shade,sunHeight);});},
    /** One frame: `wind` in m/s (scene x, z). The layer runs at `rate` times the clock. */
    update(dt,wind,rate=2){
      if(!ready)return;
      shared.uWind.value.set(wind.x,wind.z).multiplyScalar(.004);owed+=dt*rate;
      if(owed<STEP_S)return;owed=Math.min(owed-STEP_S,STEP_S);
      withRenderer(()=>{step(fine,STEP_S);present();});
    },
    dispose(){for(const t of [display,sunHeight,...(fine?[...fine.state,...fine.flux]:[]),...(coarse?[...coarse.state,...coarse.flux]:[])])t.dispose();
      for(const m of [flux,move,show,upsample,clear,shade])m.dispose();ground?.dispose();coarseGround?.dispose();quad.geometry.dispose();},
  };
  return api;
}
