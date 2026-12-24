/** What Kuri the hedgehog is made of, drawn: fur all over, wool, leather, brass, and an eye with depth. Everything is lit by
 * the renderer's own lights and the world's shadows (style.js), like the Cat Ronin (character-surface.js). The model
 * (shared/geometry/hedgehog) says where his thread, pink felt and singed plush are and how the pile lies; LOOK has the colours.
 * Techniques worth reusing on the cats:
 *   shells   one instanced draw for every layer of fur, cut by a tiling 3D field of hairs: no uv seams and no moire, and
 *            hairs widen with distance so they are never finer than the pixels
 *   masks    a coat is three masks and a palette, so a new colour is a few numbers and not a new model
 *   eye      the iris is a disc inside the ball, found by bending the view ray at the surface */
import * as T from '../vendor/three.module.min.js';
import {sunShadowShader,style} from './style.js';

const HAIR_CELLS=12,HAIR_TEXELS=48,HAIR_SPACING=.0030;  // metres between hairs
let hairs=null;
/** A tiling block of hairs: r how far a point is from the nearest hair's middle (0..1 of a cell), g that hair's own number. */
function hairField(){
  if(hairs)return hairs;
  const n=HAIR_TEXELS,c=HAIR_CELLS,out=new Uint8Array(n*n*n*2),at=new Float32Array(c*c*c*4);let state=77;
  const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<at.length;i++)at[i]=random();
  const wrap=v=>(v+c)%c;let o=0;
  for(let z=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const p=[(x+.5)/n*c,(y+.5)/n*c,(z+.5)/n*c],b=p.map(Math.floor);let best=9,id=0;
    for(let k=-1;k<=1;k++)for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
      const q=(wrap(b[2]+k)*c*c+wrap(b[1]+j)*c+wrap(b[0]+i))*4;
      const d=(b[0]+i+at[q]-p[0])**2+(b[1]+j+at[q+1]-p[1])**2+(b[2]+k+at[q+2]-p[2])**2;
      if(d<best){best=d;id=at[q+3];}
    }
    out[o++]=Math.min(255,Math.sqrt(best)*255);out[o++]=id*255;
  }
  const t=new T.Data3DTexture(out,n,n,n);t.format=T.RGFormat;t.wrapS=t.wrapT=t.wrapR=T.RepeatWrapping;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.generateMipmaps=true;t.unpackAlignment=1;t.needsUpdate=true;
  return hairs=t;
}

/** Linear colour. pile: his plush. soot: where it was singed. pink: hands, feet, ears. iris: rim and glow. */
const LOOK={pile:[.93,.915,.89],soot:[.026,.022,.022],pink:[.88,.44,.43],iris:[.16,.050,.010],glow:[.95,.46,.09],knit:[.72,.150,.030]};
/** Uniforms one hedgehog shares between all his materials. */
export function hedgehogUniforms(){
  return {uSun:style.sun,uTime:style.time,uBristle:{value:0},uSway:{value:new T.Vector3()},uShiver:{value:0},uPupil:{value:0},uBlush:{value:0},uWet:{value:0},uPixel:{value:.0006},uHairs:{value:null},uNeedle:{value:0},
    uLook:{value:Object.values(LOOK).map(c=>new T.Color(...c))}};
}

const NOISE=`float hogHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float hogNoise(vec2 x){vec2 i=floor(x),f=fract(x),u=f*f*(3.-2.*f);return mix(mix(hogHash(i),hogHash(i+vec2(1,0)),u.x),mix(hogHash(i+vec2(0,1)),hogHash(i+1.),u.x),u.y);}
/** A surface with height h (metres), seen by the light: Mikkelsen's bump, faded where a texel covers the pattern. */
vec3 hogBump(vec3 n,vec3 at,float h,float facing){vec3 dx=dFdx(at),dy=dFdy(at),rx=cross(dy,n),ry=cross(n,dx);float d=dot(dx,rx)*facing;return normalize(abs(d)*n-sign(d)*(dFdx(h)*rx+dFdy(h)*ry));}
`;

/** A standard material wearing the world's shadows. `vertex` and `fragment` are lists of [chunk, code laid after it];
 * `light` is code run after the lights, with `directSun` (0 in shade) and `sunView` to hand. */
function lit(u,key,params,{head='',vhead='',vertex=[],fragment=[],light=''}={}){
  const m=new T.MeshStandardMaterial(params);
  m.onBeforeCompile=shader=>{
    sunShadowShader(shader);Object.assign(shader.uniforms,u);
    shader.vertexShader=`varying vec3 vSunPlace;\n${vhead}\n`+shader.vertexShader.replace('#include <project_vertex>','vSunPlace=(modelMatrix*vec4(transformed,1.)).xyz;\n#include <project_vertex>');
    for(const [chunk,code] of vertex)shader.vertexShader=shader.vertexShader.replace(`#include <${chunk}>`,`#include <${chunk}>\n${code}`);
    shader.fragmentShader=`uniform vec3 uSun;varying vec3 vSunPlace;\n${NOISE}${head}\n`+shader.fragmentShader;
    for(const [chunk,code] of fragment)shader.fragmentShader=shader.fragmentShader.replace(`#include <${chunk}>`,`#include <${chunk}>\n${code}`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
      float sunlight=actorSunLight(vSunPlace)*cloudObjectLight(vSunPlace,uSun);reflectedLight.directDiffuse*=sunlight;reflectedLight.directSpecular*=sunlight;
      vec3 sunView=normalize((viewMatrix*vec4(uSun,0.)).xyz),eyeView=normalize(vViewPosition);
      float directSun=sunlight*scenerySunLight(vSunPlace,normalize((vec4(normal,0.)*viewMatrix).xyz));
      ${light}`);
  };
  m.customProgramCacheKey=()=>`hedgehog-v1:${key}`;m.name=key;return m;
}

/** Fur on his skin. Layer 0 is the skin itself; the shells are one instanced draw with `aLayer` 0..1. Vertex colour is
 * (thread, pink, singed, openness). */
function skinMaterial(u,shells){
  return lit(u,shells?'fur':'skin',{vertexColors:true,roughness:.88,alphaToCoverage:shells,
    // Coverage is the alpha a hair writes; the picture's own alpha must stay 1, or half-covered pixels come out blown white.
    ...(shells&&{blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.ZeroFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor})},{
    vhead:`attribute vec4 fur;varying vec4 vFur;varying vec3 vRest;varying float vLayer;${shells?'attribute float aLayer;uniform vec3 uSway;uniform float uBristle,uShiver,uTime;':''}`,
    vertex:[['begin_vertex',`vRest=position;vFur=fur;vLayer=${shells?'aLayer':'0.'};
      ${shells?`float rise=fur.w*aLayer,lie=smoothstep(.014,.045,fur.w)*(1.-.8*clamp(uBristle,0.,1.));
      // Long hair is combed flat and falls; short hair stands. Bristling lifts all of it.
      transformed+=objectNormal*rise*mix(.82,.46,lie)*(1.+.55*uBristle)+fur.xyz*rise*aLayer*mix(.85,1.25,lie)*(1.-.6*clamp(uBristle,0.,1.))+(uSway*.5-vec3(0.,.16,0.)*lie)*rise*aLayer;
      transformed+=vec3(sin(uTime*58.+position.y*60.),0.,cos(uTime*63.+position.x*60.))*uShiver*rise*.10;`:''}`]],
    head:'varying vec4 vFur;varying vec3 vRest;varying float vLayer;uniform sampler3D uHairs;uniform float uBlush,uWet,uPixel;uniform vec3 uLook[6];',
    fragment:[['color_fragment',`
      float ao=vColor.a,bare=vColor.g,singe=vColor.b;diffuseColor.a=1.;
      float hairy=smoothstep(.0014,.007,vFur.w);
      // A hair is where it is rooted: follow it back down along its lie to the skin.
      vec3 root=vRest-vFur.xyz*vFur.w*vLayer*.95;
      // Hairs never finer than a few pixels: farther off he is drawn with fewer, broader ones, one octave blending into the next.
      const float BLOCK=${(HAIR_CELLS*HAIR_SPACING).toFixed(5)};
      float octave=max(0.,log2(length(vViewPosition)*uPixel*4.2/${HAIR_SPACING})),near=exp2(floor(octave)),far=near*2.,part=smoothstep(.25,.75,fract(octave));
      vec2 fine=texture(uHairs,root/(BLOCK*near)).rg,broad=texture(uHairs,root/(BLOCK*far)+.37).rg,hair=mix(fine,broad,part);
      vec2 lock=texture(uHairs,root/(BLOCK*8.5)+vec3(.21,.4,.1)).rg;   // hairs gather in locks: each lock one length, its edges parted
      float frizz=singe*(texture(uHairs,root/(BLOCK*3.)).g-.5);
      ${shells?`float tall=(.72+.28*hair.g)*(.86+.14*lock.g)+frizz*.2,width=mix(.76,.20,vLayer/max(tall,.05));
        float cover=(1.-smoothstep(width-.10,width+.10,hair.r))*step(vLayer,tall)*step(.0015,vFur.w);
        diffuseColor.a=cover;if(cover<.12)discard;`:''}
      float calm=clamp(octave*.35,0.,.6),up=${shells?'vLayer':'mix(1.,.10,hairy)'},each=mix(hair.g,.5,calm*.7);
      vec3 c=uLook[0];
      // Singed: every end gets the same touch of smoke, most on the outermost hair. Black hairs scattered over white read as spots, so char keeps to whole ends.
      float burn=singe*mix(.55,1.1,up)*(.45+1.1*each);c=mix(c,vec3(.20,.172,.152),min(burn,1.));
      c=mix(c,uLook[1]*1.6,smoothstep(.80,1.,singe)*mix(.45,.95,each));   // char, on his head alone
      c=mix(c,uLook[2],bare);
      vec3 cheek=(vec3(abs(vRest.x),vRest.yz)-vec3(.205,1.172,.235))*vec3(17.,21.,9.);c=mix(c,c*vec3(1.02,.46,.46),uBlush*exp(-dot(cheek,cheek)));
      // The seam that joins the two halves of his head, from the nose over the top and down behind.
      float seam=exp(-pow(vRest.x/.0040,2.))*step(1.251,vRest.y+step(vRest.z,0.)*.2)*step(1.13,vRest.y);
      // His mouth is thread: a line along the lips and one stitch up to the nose.
      vec2 lip=vec2(abs(vRest.x),vRest.y-1.1496)/1.18;float arc=min(lip.x/.044,1.),smile=lip.y-.0085*(arc*arc-sin(3.14159*arc));
      float front=step(.15,vRest.z),wide=fwidth(lip.y)*.7+.0003,thread=(1.-smoothstep(.0024-wide,.0024+wide,abs(smile)))*(1.-smoothstep(.0435,.0455,lip.x));
      thread=front*max(thread,(1.-smoothstep(.0017-wide,.0017+wide,lip.x))*step(-.003,lip.y)*step(lip.y,0.0500));
      // White hair shows by its shade alone: dim at the root, darker at its sides, no two alike. Fades with distance, so he stays white.
      float deep=mix(${shells?'mix(.66,1.22,sqrt(vLayer))*(1.-.24*smoothstep(.12,.60,hair.r))*(.90+.20*each)':'mix(.90,.72,hairy)'},1.,clamp(calm*1.5,0.,1.));
      diffuseColor.rgb=c*deep*(.94+.10*each)*(.95+.09*lock.g)*mix(.72,1.,ao)*mix(1.,.86,uWet)*(1.-.09*seam);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.115,.070,.072)*(.8+.4*step(.5,fract(lip.x*230.+lip.y*90.))),max(thread,smoothstep(.35,.65,vColor.r)));`],
      ['roughnessmap_fragment','roughnessFactor=mix(.95,.6,uWet);']],
    light:`// Fur passes light on: it glows round its edge, most where the sun is behind it.
      float edge=1.-clamp(dot(normal,eyeView),0.,1.),behind=pow(clamp(-dot(eyeView,sunView),0.,1.),2.);
      float wrap=clamp((dot(normal,sunView)+.45)/1.45,0.,1.)-clamp(dot(normal,sunView),0.,1.);
      vec3 through=mix(diffuseColor.rgb,sqrt(diffuseColor.rgb)*.8,.35)*vec3(1.,.90,.80);
      reflectedLight.directDiffuse+=through*directSun*(wrap*.42+edge*edge*(.12+.6*behind))*mix(.6,1.,hairy);
      reflectedLight.indirectDiffuse*=mix(.72,1.,ao);reflectedLight.indirectDiffuse+=through*pow(edge,3.)*.12;`});
}

function eyeMaterial(u){
  return lit(u,'eye',{roughness:.06},{
    vhead:'varying vec3 vEyeAt,vEyeView;',
    vertex:[['project_vertex',`vEyeAt=normalize(normal);
      { mat3 turn=mat3(modelViewMatrix)*mat3(bindMatrixInverse)*mat3(skinMatrix)*mat3(bindMatrix);vEyeView=normalize(-mvPosition.xyz*turn); }`]],
    head:'varying vec3 vEyeAt,vEyeView;uniform float uPupil,uTime;uniform vec3 uLook[6];',
    fragment:[['color_fragment',`
      vec3 p=normalize(vEyeAt),into=refract(-normalize(vEyeView),p,.74);
      const float DEEP=.70;float go=(DEEP-p.z)/min(into.z,-.12);
      vec2 iris=(p.xy+into.xy*max(0.,go))/.90;float r=length(iris),a=atan(iris.y,iris.x);
      float fibre=hogNoise(vec2(a*9.5+3.,r*2.4))*.55+hogNoise(vec2(a*26.,r*5.))*.45;
      float pupil=clamp(.68+.16*uPupil,.42,.86),open=smoothstep(pupil-.04,pupil+.05,r+.03*(fibre-.5));
      vec3 rim=uLook[3],glow=uLook[4],deep=rim*.10;
      vec3 c=mix(rim,mix(rim,glow,.55),smoothstep(pupil,.88,r)*(.45+.75*fibre));
      c=mix(c,glow,smoothstep(.10,-.75,iris.y)*(1.-smoothstep(.74,.97,r))*.85);        // light pooled in the lower iris
      c=mix(deep+rim*.25*(1.-r),c,open);
      c=mix(c,rim*.22,smoothstep(.82,.97,r));                                         // the dark ring at its edge
      c=mix(c,vec3(.42,.33,.27),smoothstep(1.0,1.10,r));
      diffuseColor.rgb=c;`]],
    light:`reflectedLight.indirectDiffuse*=1.15;
      // The wet surface: sky above, ground below, and two lights that never leave it.
      vec3 bounce=reflect(-eyeView,normal);float fres=.03+.55*pow(1.-clamp(dot(normal,eyeView),0.,1.),4.);
      float upward=(vec4(bounce,0.)*viewMatrix).y;
      reflectedLight.indirectSpecular+=mix(vec3(.22,.24,.16),vec3(.62,.76,.92),smoothstep(-.1,.5,upward))*fres;
      vec2 s=normal.xy-eyeView.xy*.35;
      float key=1.-smoothstep(.115,.150,length((s-vec2(-.22,.38))*vec2(1.,.86))),small=1.-smoothstep(.045,.070,length(s-vec2(.26,-.26)));
      reflectedLight.directSpecular=reflectedLight.directSpecular*.5+vec3(1.,.985,.96)*key*1.05+vec3(1.,.90,.76)*small*.42;`});
}

/** Pads, ears, nose: thin skin with blood behind it. */
const fleshMaterial=(u,key,params,{thin=.25,colours=true}={})=>lit(u,key,{vertexColors:colours,...params},{
  head:'uniform float uWet;',
  fragment:key==='hog_nose'?[['normal_fragment_maps','normal=hogBump(normal,-vViewPosition,.00035*hogNoise(vSunPlace.xy*0.+gl_FragCoord.xy*0.)*1.,faceDirection);']]:[],
  light:`float back=pow(clamp(dot(-eyeView,sunView),0.,1.),2.),turn=dot(normal,sunView);
    reflectedLight.directDiffuse+=vec3(1.,.30,.22)*directSun*(${thin.toFixed(2)}*back+.13*exp(-pow((turn+.05)/.28,2.)))*diffuseColor.r;
    float edge=1.-clamp(dot(normal,eyeView),0.,1.);reflectedLight.indirectDiffuse+=diffuseColor.rgb*edge*edge*.12;`});

/** Indigo cotton: a woven face, a hem sewn in white, and on the pocket a stitched pattern of waves (seigaiha). */
const cottonMaterial=(u,key,colour)=>lit(u,key,{color:colour,roughness:.94,side:T.DoubleSide},{
  vhead:'attribute vec4 cloth;varying vec4 vCloth;varying vec2 vAt;',vertex:[['begin_vertex','vCloth=cloth;vAt=uv;']],
  head:`varying vec4 vCloth;varying vec2 vAt;
    /** One row of running stitches: d metres off the line, s metres along it. */
    float stitch(float d,float s,float w){float dash=abs(fract(s/.0082)-.5)*.0082,aa=length(fwidth(vAt))*.6+1e-5;return (1.-smoothstep(w-aa,w+aa,abs(d)))*(1.-smoothstep(.0026-aa,.0026+aa,dash));}
    float waves(vec2 p){const float R=.036;float best=0.,seen=0.;
      for(int j=2;j>=0;j--){float row=floor(p.y/(R*.5))-float(j);vec2 q=p-vec2((floor(p.x/(2.*R)+.5*mod(row,2.))+.5-.5*mod(row,2.))*2.*R,row*R*.5);
        float d=length(q);if(d<R&&seen<.5){seen=1.;for(int k=0;k<3;k++){float ring=R*(.93-.31*float(k));best=max(best,stitch(d-ring,atan(q.y,q.x)*ring,.00085));}}}
      return best;}`,
  fragment:[['color_fragment',`
      float faded=hogNoise(vAt*70.)*.6+hogNoise(vAt*260.)*.4,worn=1.-smoothstep(.0,.0045,vCloth.x);
      diffuseColor.rgb*=.78+.5*faded;diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.9+vec3(.012,.016,.03),worn*.55);
      float sewn=stitch(vCloth.x-.0072,vAt.x+vAt.y,.0009);
      if(vCloth.y>.5&&vCloth.x>.0125)sewn=max(sewn,waves(vAt));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.78,.71),sewn);`],
    ['normal_fragment_maps',`float near=1.-smoothstep(.25,.9,length(fwidth(vAt*vec2(1500.,1500.)))/3.1);
      float twill=sin(vAt.x*3400.+vAt.y*3400.)*.5+sin(vAt.y*5200.)*.25;
      normal=hogBump(normal,-vViewPosition,.00010*twill*near+.0007*sewn-.0010*exp(-pow((vCloth.x-.0100)/.0016,2.)),faceDirection);`]],
  light:'float edge=1.-clamp(dot(normal,eyeView),0.,1.);reflectedLight.indirectDiffuse+=vec3(.10,.14,.26)*edge*edge*edge*.35;'});

/** Hand-knitted wool: every stitch a pair of leaning loops standing off the cloth, with fuzz at the edge. */
const knitMaterial=u=>lit(u,'hog_knit',{roughness:.97},{
  vhead:'varying vec2 vAt;varying vec3 vRest;',vertex:[['begin_vertex','vAt=uv;vRest=position;']],
  head:`varying vec2 vAt;varying vec3 vRest;uniform vec3 uLook[6];
    vec2 loops(vec2 p){p/=vec2(.0092,.0118);float col=fract(p.y)-.5,arm=abs(col);p.x+=arm*1.15;float along=fract(p.x)-.5;
      float across=1.-pow(clamp(abs(arm-.25)/.25,0.,1.),2.2),body=1.-pow(abs(along)*2.,3.);
      return vec2(sqrt(max(0.,across))*(.55+.45*body),arm);}`,
  fragment:[['color_fragment',`vec2 loop=loops(vAt);float fine=1.-smoothstep(.5,1.6,length(fwidth(vAt/vec2(.0092,.0118)))*2.);
      float ply=.5+.5*sin((vAt.x*1.0+loop.y*.018)*2600.);
      diffuseColor.rgb=uLook[5]*mix(.80,.42+.62*loop.x+.07*ply,fine)*(.90+.2*hogNoise(vAt*55.));
      // Its long end was in the fire too.
      float burnt=smoothstep(.80,.62,vRest.y+.05*(hogNoise(vRest.xy*60.)-.5)+.05*(hogNoise(vRest.xy*21.)-.5))*step(vRest.z,-.2);diffuseColor.rgb=mix(diffuseColor.rgb,uLook[1]*.35*(1.+loop.x),burnt*.92);`],
    ['normal_fragment_maps','normal=hogBump(normal,-vViewPosition,(.0030*loop.x+.00012*ply)*fine,faceDirection);']],
  light:`float edge=1.-clamp(dot(normal,eyeView),0.,1.);reflectedLight.directDiffuse+=diffuseColor.rgb*edge*edge*directSun*.30;
    reflectedLight.indirectDiffuse+=diffuseColor.rgb*edge*edge*.22;`});

/** The compass's face: a rose, a rim of ticks, and a needle that keeps north. */
const dialMaterial=u=>lit(u,'hog_dial',{roughness:.16},{
  vhead:'varying vec2 vAt;',vertex:[['begin_vertex','vAt=uv;']],head:'varying vec2 vAt;uniform float uNeedle;',
  fragment:[['color_fragment',`float r=length(vAt),a=atan(vAt.x,vAt.y),aa=fwidth(r)+.004;
      vec3 c=vec3(.84,.77,.60)*(.92+.1*hogNoise(vAt*9.));
      float tick=step(.80,r)*step(r,.93)*(1.-smoothstep(.0,.12,abs(sin(a*8.))));c=mix(c,vec3(.13,.09,.06),tick*.8);
      float star=abs(cos(a*2.));float rose=1.-smoothstep(-aa,aa,r-.62*pow(star,9.)-.16);c=mix(c,vec3(.42,.27,.15),rose*.55);
      vec2 n=mat2(cos(uNeedle),sin(uNeedle),-sin(uNeedle),cos(uNeedle))*vAt;float blade=abs(n.x)-.10*(1.-abs(n.y)/.74);
      if(blade<0.&&abs(n.y)<.74)c=n.y>0.?vec3(.62,.05,.05):vec3(.10,.12,.17);
      c=mix(c,vec3(.52,.35,.12),1.-smoothstep(.07-aa,.07+aa,r));diffuseColor.rgb=c;`]],
  light:'float fres=.04+.5*pow(1.-clamp(dot(normal,eyeView),0.,1.),4.);reflectedLight.indirectSpecular+=vec3(.6,.74,.9)*fres;'});

/** Dress the meshes of a parsed hedgehog (glb.js buildAssetMeshes has run). Returns what the puppet drives. */
export function dressHedgehog(root,asset,{shells=9}={}){
  const u=hedgehogUniforms();u.uHairs.value=hairField();
  const made=[],own=[],by={},faces=[],put=m=>(made.push(m),m);
  root.traverse(n=>{if(n.isMesh)by[n.parent.name]=n;});
  const names=Object.fromEntries(asset.primitives.filter(p=>p.morphNames).map(p=>[p.part,p.morphNames]));
  const skin=put(skinMaterial(u,false)),fur=put(skinMaterial(u,true)),kinds={
    hog_mouth:()=>lit(u,'hog_mouth',{vertexColors:true,roughness:.9,side:T.DoubleSide}),
    hog_nose:()=>fleshMaterial(u,'hog_nose',{roughness:.34}),
    hog_eye:()=>eyeMaterial(u),
    hog_indigo:()=>cottonMaterial(u,'hog_indigo',new T.Color(.045,.070,.165)),hog_sashiko:()=>cottonMaterial(u,'hog_sashiko',new T.Color(.060,.092,.215)),
    hog_knit:()=>knitMaterial(u),hog_brass:()=>lit(u,'hog_brass',{color:new T.Color(.70,.46,.16),roughness:.27,metalness:.62}),
    hog_dial:()=>dialMaterial(u),hog_leather:()=>lit(u,'hog_leather',{color:new T.Color(.20,.082,.034),roughness:.55}),hog_paper:()=>lit(u,'hog_paper',{color:new T.Color(.78,.70,.54),roughness:.9}),
    hog_fruit:()=>fleshMaterial(u,'hog_fruit',{color:new T.Color(.80,.20,.025),roughness:.28},{colours:false}),hog_leaf:()=>lit(u,'hog_leaf',{color:new T.Color(.10,.17,.05),roughness:.8,side:T.DoubleSide}),hog_wood:()=>lit(u,'hog_wood',{color:new T.Color(.55,.22,.05),roughness:.6})};
  const cache={};
  for(const [name,mesh] of Object.entries(by)){
    const kind=mesh.material.name;mesh.material.dispose();mesh.castShadow=false;mesh.receiveShadow=true;mesh.frustumCulled=false;mesh.userData.actorShadow=['skin','face','overalls','scarf','ball_fur'].includes(name);
    if(names[name]){mesh.morphTargetDictionary=Object.fromEntries(names[name].map((n,i)=>[n,i]));mesh.morphTargetInfluences=names[name].map(()=>0);faces.push(mesh);}
    if(kind==='hog_skin'){
      mesh.material=skin;
      const g=mesh.geometry,hair=g.attributes.fur,ix=g.index.array,keep=[];
      for(let i=0;i<ix.length;i+=3)if(Math.max(hair.getW(ix[i]),hair.getW(ix[i+1]),hair.getW(ix[i+2]))>.0026)keep.push(ix[i],ix[i+1],ix[i+2]);
      const coat=new T.InstancedBufferGeometry();for(const [k,a] of Object.entries(g.attributes))coat.setAttribute(k,a);
      coat.morphAttributes=g.morphAttributes;coat.morphTargetsRelative=true;coat.setIndex(keep);coat.instanceCount=shells;
      coat.setAttribute('aLayer',new T.InstancedBufferAttribute(Float32Array.from({length:shells},(_,i)=>(i+1)/shells),1));
      const layer=new T.SkinnedMesh(coat,fur);layer.name=name+'.fur';layer.userData.actorShadow=false;layer.bind(mesh.skeleton,mesh.bindMatrix);layer.frustumCulled=false;layer.receiveShadow=true;own.push(coat);
      if(mesh.morphTargetInfluences){layer.morphTargetInfluences=mesh.morphTargetInfluences;layer.morphTargetDictionary=mesh.morphTargetDictionary;}
      mesh.parent.add(layer);by[layer.name]=layer;
    }else{if(!kinds[kind])throw new Error(`Hedgehog material ${kind} is unknown`);mesh.material=cache[kind]??=put(kinds[kind]());}
  }
  for(const n of ['ball_fur','ball_fur.fur','berry_fruit','berry_leaf','pencil_wood'])by[n].visible=false;
  return {uniforms:u,parts:by,faces,shells,
    /** Channel by name on every mesh of the face. */
    setFace(name,v){for(const m of faces){const i=m.morphTargetDictionary[name];if(i!==undefined)m.morphTargetInfluences[i]=v;}},
    /** Fewer layers of fur when he is small on screen. */
    detail(k){const most=Math.max(3,Math.round(shells*k));
      for(const n in by){if(!n.endsWith('.fur'))continue;const g=by[n].geometry,layers=n==='locks.fur'?Math.max(2,Math.round(most*.6)):most;  // his long fur has its own shape and needs fewer
       if(g.instanceCount===layers)continue;
        g.instanceCount=layers;const a=g.attributes.aLayer;for(let i=0;i<layers;i++)a.setX(i,(i+1)/layers);a.needsUpdate=true;}},
    dispose(){for(const m of made)m.dispose();for(const g of own)g.dispose();}};
}
