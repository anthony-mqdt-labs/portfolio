/** Cat fur finished in the frame: the half of locks-at-the-outline (cat-fur.js) that is drawn over the whole picture.
 * Arms, legs, paws, feet and tails are drawn TUMBLER_FRAYED; here hair grows past their outline over whatever lies
 * behind, and inside them the coat gets strands.
 *
 * Taken from world-style.js on the painted-cinema branch without any look. To know where fur is, the main pass writes a
 * one-byte surface code into the opaque target's alpha (nothing else reads it there):
 *    0.00-0.115 a cat's fur and how much light falls on it   0.125-0.24 fur this frays   0.26-0.47 the rest of a cat
 *    0.53-0.97  any other lit surface                         1          light unknown (sky, water, coverage-alpha trees)
 * The code is written only while `begin` holds the fog's far distance at 10,000 km (past 1000 m the game's fog reads only
 * the near distance, so nothing moves); every other pass (lake movers, impostor bakes, probes) sees alpha as coverage. */
import * as T from '../vendor/three.module.min.js';
import {MOVER_ORDER} from './reflections.js';

const CODE=`
#if defined( USE_FOG ) && defined( OPAQUE ) && ! defined( FOG_EXP2 )
  if(fogFar>.5e7){
    float styleLight=clamp(dot(outgoingLight,vec3(.299,.587,.114))/max(dot(diffuseColor.rgb,vec3(.299,.587,.114)),.004)*.5,0.,1.);
    #ifdef TUMBLER_CAT
      #if defined( TUMBLER_FRAYED )
        gl_FragColor.a=.125+styleLight*.115;
      #elif defined( TUMBLER_FUR )
        gl_FragColor.a=styleLight*.115;
      #else
        gl_FragColor.a=.26+styleLight*.21;
      #endif
    #else
      gl_FragColor.a=.53+styleLight*.44;
    #endif
  }
#elif defined( USE_FOG ) && defined( ALPHA_TO_COVERAGE ) && ! defined( TUMBLER_SOFT ) && ! defined( FOG_EXP2 )
  // Here alpha is coverage, and half-covered samples would resolve into the codes above. All or nothing, while fur is drawn.
  if(fogFar>.5e7){if(gl_FragColor.a<.5)discard;gl_FragColor.a=1.;}
#endif
`;
if(!T.ShaderChunk.opaque_fragment.includes('styleLight'))T.ShaderChunk.opaque_fragment+=CODE;

// Whiskers, their glints and ear down are blended, and blending would add their alpha to the code beneath. While the code
// is written they keep their colour blend and leave alpha as they found it.
const soft=new Set();
let coding=false;
function holdCode(on){coding=on;for(const m of soft){
  if(on){m.userData.styleBlending=m.blending;m.blendSrc=T.SrcAlphaFactor;m.blendDst=m.blending===T.AdditiveBlending?T.OneFactor:T.OneMinusSrcAlphaFactor;m.blendSrcAlpha=T.ZeroFactor;m.blendDstAlpha=T.OneFactor;m.blending=T.CustomBlending;}
  else m.blending=m.userData.styleBlending;}}

/** Grass is mostly less than half covered: cut to all or nothing, far blades vanish and near ones turn hard and dark. These
 * materials keep their coverage, and their meshes (keepCode) leave the code beneath them as it is, so cats must be drawn after
 * them (markCat). */
export function keepCoverage(m){(m.defines??={}).TUMBLER_SOFT='';m.needsUpdate=true;}

/** Draw `mesh` without touching the code: coverage is taken from the shader's alpha, then alpha is masked off. Not by a blend that
 * keeps the old alpha: that reads every sample of every blade back, and cost a quarter of the frame in grass (2026-12-21). */
export function keepCode(mesh){
  mesh.onBeforeRender=renderer=>{if(coding)renderer.getContext().colorMask(true,true,true,false);};
  mesh.onAfterRender=renderer=>{if(coding)renderer.getContext().colorMask(true,true,true,true);};
}

/** Every material under `root` is a cat: the surface code says so. Call before the material first compiles. */
export function markCat(root){
  root.traverse(node=>{for(const m of node.isMesh?[node.material].flat():[]){if(m.transparent)soft.add(m);else node.renderOrder=Math.max(node.renderOrder,MOVER_ORDER);if(m.defines?.TUMBLER_CAT===undefined){(m.defines??={}).TUMBLER_CAT='';if(/^fur/.test(m.name))m.defines.TUMBLER_FUR='';m.needsUpdate=true;}}});
}

const PRELUDE=`
precision highp float;precision highp sampler2D;
uniform sampler2D uHdr,uWorld,uDepth,uOver;uniform float uOverOn;uniform vec2 uRange,uRes;uniform mat4 uInvProj,uCam;
uniform vec3 uEye,uSubject;uniform float uPixelAngle,uExposure;
vec3 toSrgb(vec3 c){c=max(c,0.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
// The game's own tone curve (three's ACES fit).
vec3 filmic(vec3 c){c*=uExposure/.6;
  c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*c;
  c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081);
  return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.);}
float rawDepth(vec2 uv){return texture(uDepth,uv).r;}
bool isSky(float d){return d>=.9999999;}
vec3 viewRay(vec2 uv){vec4 v=uInvProj*vec4(uv*2.-1.,1.,1.);return mat3(uCam)*(v.xyz/v.w/-(v.z/v.w));}
float metresZ(float d){return uRange.x*uRange.y/(uRange.x+(1.-d)*(uRange.y-uRange.x));}
vec3 worldAt(vec2 uv){float d=rawDepth(uv);return uEye+viewRay(uv)*(isSky(d)?30000.:metresZ(d));}
vec3 normalAt(vec2 uv,vec3 p,float z){
  vec2 s=(1.+floor(clamp(z/900.,0.,3.)))/uRes;
  vec3 l=p-worldAt(uv-vec2(s.x,0.)),r=worldAt(uv+vec2(s.x,0.))-p,d=p-worldAt(uv-vec2(0.,s.y)),u=worldAt(uv+vec2(0.,s.y))-p;
  bvec2 lo=lessThan(uv,s*1.5),hi=greaterThan(uv,1.-s*1.5);
  vec3 a=!lo.x&&(hi.x||dot(l,l)<dot(r,r))?l:r,b=!lo.y&&(hi.y||dot(d,d)<dot(u,u))?d:u;
  return normalize(cross(a,b));}
float hash1(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float noise3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
  return mix(mix(mix(hash1(i),hash1(i+vec3(1,0,0)),f.x),mix(hash1(i+vec3(0,1,0)),hash1(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash1(i+vec3(0,0,1)),hash1(i+vec3(1,0,1)),f.x),mix(hash1(i+vec3(0,1,1)),hash1(i+vec3(1,1,1)),f.x),f.y),f.z);}
`;

/** Inside the fur: strands, a noise squashed along the lie of the hair. Outside it: hair grown over the background from the
 * nearest bit of fur, so the hard mesh outline frays.
 * ponytail: strands are anchored to the played cat, so they slide a little on others as they walk; a per-cat id would fix it. */
const SCREEN_FUR=`
  bool furred(float a){return a>=.12&&a<.245;}
  vec3 lie(vec3 p,vec3 n){vec3 g=vec3(0.,-1.,0.)-n*dot(vec3(0.,-1.,0.),n);return dot(g,g)>1e-4?normalize(g):vec3(1.,0.,0.);}
  float strand(vec3 q,vec3 g,float size){return noise3((q-g*dot(q,g)*.93)/size);}
  void main(){
    vec4 base=texture(uHdr,vUv);float a=texture(uWorld,vUv).a,d=rawDepth(vUv),z=isSky(d)?60000.:metresZ(d);fragColor=vec4(base.rgb,a);
    // Boltzman in front of a cat (the over layer, clouds.js): no hair is drawn on his glass or smoke.
    if(uOverOn>.5&&texture(uOver,vUv).a>.1){OUT;return;}
    if(furred(a)){
      vec3 p=worldAt(vUv),n=normalAt(vUv,p,z),q=p-uSubject,g=lie(p,n);float px=z*uPixelAngle,fine=1.-smoothstep(.0012,.006,px);
      float s=strand(q,g,max(.0045,px*2.2))*.65+strand(q+3.,g,.016)*.35;
      fragColor.rgb*=1.+(s-.5)*mix(.3,.85,fine);OUT;return;}
    // Not over a cat's eyes, hat, coat or other fur, except the outline itself: there multisampling mixed fur with what lies behind
    // into a code that reads as neither, and left alone it shows as a pale dashed line between the fur and the hair grown past it.
    if(a<.5){bool fur=false,behind=false;for(int i=0;i<4;i++){float b=texture(uWorld,vUv+vec2(i<2?float(i*2-1):0.,i<2?0.:float(i*2-5))/uRes).a;fur=fur||furred(b);behind=behind||b>=.5;}if(!(fur&&behind)){OUT;return;}}
    float best=1e9;vec2 from=vec2(0.);
    for(int i=0;i<40;i++){float r=1.+float(i)*.36,t=float(i)*2.3999632;vec2 u=vUv+vec2(cos(t),sin(t))*r/uRes;if(r<best&&furred(texture(uWorld,u).a)){best=r;from=u;}}
    if(best>1e8){OUT;return;}
    float fz=metresZ(rawDepth(from));if(z<fz-.04){OUT;return;}
    vec3 p=worldAt(from),n=normalAt(from,p,fz),q=p-uSubject,g=lie(p,n);
    float reach=.020/(fz*uPixelAngle),lock=strand(q,g,.011),hair=strand(q+9.,g,.0042),len=min(15.,reach*(.15+1.05*lock*lock+.45*hair));
    float cover=smoothstep(len+.8,len-.8,best);
    // Its colour from a little inside the fur: the outline pixel itself is half background and all rim light.
    vec2 root=from+normalize(from-vUv)*3./uRes;if(!furred(texture(uWorld,root).a))root=from;
    fragColor=mix(fragColor,vec4(texture(uHdr,root).rgb*(.95+.25*hair),1.),cover);OUT;}`;

const VERTEX='out vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';

/** `begin()` returns the target to draw the world into; `render(subject, target, linear)` draws the frayed picture to
 * `target` (null: the screen), tone-mapped unless `linear` (for a pass that tone-maps after, such as para-pass.js). */
export function createFurFrame(renderer,scene,camera,opaque,over={texture:null,on:{value:0}}){
  const supported=renderer.extensions.has('EXT_color_buffer_float');
  const hdr=new T.WebGLRenderTarget(1,1,{depthBuffer:false,type:T.HalfFloatType});hdr.texture.colorSpace=T.LinearSRGBColorSpace;
  const quad=new T.Scene(),quadCamera=new T.OrthographicCamera(-1,1,1,-1,0,1),geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));geometry.setAttribute('uv',new T.Float32BufferAttribute([0,0,2,0,0,2],2));
  const mesh=new T.Mesh(geometry);mesh.frustumCulled=false;quad.add(mesh);
  const size=new T.Vector2(),uniforms={uHdr:{value:hdr.texture},uWorld:{value:opaque.texture},uDepth:{value:opaque.depthTexture},uOver:{value:over.texture},uOverOn:over.on,uRange:{value:new T.Vector2()},uRes:{value:new T.Vector2(1,1)},
    uInvProj:{value:new T.Matrix4()},uCam:{value:new T.Matrix4()},uEye:{value:new T.Vector3()},uSubject:{value:new T.Vector3()},uPixelAngle:{value:.001},uExposure:{value:1}};
  const make=out=>new T.ShaderMaterial({glslVersion:T.GLSL3,depthTest:false,depthWrite:false,toneMapped:false,uniforms,vertexShader:VERTEX,
    fragmentShader:`${PRELUDE}\nin vec2 vUv;out vec4 fragColor;\n#define OUT ${out}\n${SCREEN_FUR}`});
  const toScreen=make('fragColor=vec4(toSrgb(filmic(fragColor.rgb)),1.)'),toLinear=make('fragColor.a=1.');
  let fogFar=0;
  return {supported,
    begin(){holdCode(true);fogFar=scene.fog.far;scene.fog.far=1e7;
      renderer.getDrawingBufferSize(size);if(hdr.width!==size.x||hdr.height!==size.y)hdr.setSize(size.x,size.y);return hdr;},
    end(){holdCode(false);scene.fog.far=fogFar;},
    render(subject,target=null,linear=false){
      camera.updateMatrixWorld();
      uniforms.uRange.value.set(camera.near,camera.far);uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);uniforms.uCam.value.copy(camera.matrixWorld);
      uniforms.uEye.value.setFromMatrixPosition(camera.matrixWorld);uniforms.uRes.value.copy(size);
      uniforms.uPixelAngle.value=2*Math.tan(camera.fov*Math.PI/360)/size.y;uniforms.uExposure.value=renderer.toneMappingExposure;
      if(subject)uniforms.uSubject.value.copy(subject);
      mesh.material=linear?toLinear:toScreen;renderer.setRenderTarget(target);renderer.render(quad,quadCamera);renderer.setRenderTarget(null);
    },
    dispose(){hdr.dispose();geometry.dispose();toScreen.dispose();toLinear.dispose();},
  };
}
