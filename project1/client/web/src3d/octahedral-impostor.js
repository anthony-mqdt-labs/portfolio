import * as T from '../vendor/three.module.min.js';
import {TREE_ATLAS_GLSL,treeAtlasMaxMip} from './tree-atlas.js';
import {treeCaptureRect} from './tree-capture.js';
import {style,sunShadowShader} from './style.js';
import {treeLighting} from './tree-surface.js';
import {updateTreeSunShadow} from './tree-shadows.js';

const VIEWS=7;
const LAST_VIEW=VIEWS-1;
const RESOLUTION=128;
const WORLD_UP=new T.Vector3(0,1,0);
const POLE_UP=new T.Vector3(0,0,-1);

/** Square parameterization of the upper half of an octahedron. The square's
 * perimeter is the horizon, and its centre is the zenith. */
export function hemisphereDirection(u,v){
  const x=(u+v)*.5,z=(v-u)*.5;
  return new T.Vector3(x,Math.max(0,1-Math.abs(x)-Math.abs(z)),z).normalize();
}

export function bakeOctahedralImpostor(renderer,source,captureMaterial,recipe=null,alphaRange=null){
  const bounds=new T.Box3(),point=new T.Vector3();
  const position=source.attributes.position,index=source.index;
  const count=index?.count??position.count;
  for(let i=0;i<count;i++)bounds.expandByPoint(point.fromBufferAttribute(position,index?index.getX(i):i));
  const center=bounds.getCenter(new T.Vector3());
  const extent=bounds.getSize(new T.Vector3()).length()*.53;
  const side=extent*2;
  const boleTop=bounds.min.y+(bounds.max.y-bounds.min.y)*.52-center.y;
  const atlas=new T.WebGLRenderTarget(VIEWS*RESOLUTION,VIEWS*RESOLUTION,{count:recipe?2:1});
  atlas.depthTexture=new T.DepthTexture(atlas.width,atlas.height,T.UnsignedShortType);
  atlas.texture.colorSpace=T.LinearSRGBColorSpace;
  for(const texture of atlas.textures){
    texture.generateMipmaps=false;
    texture.minFilter=T.LinearMipmapLinearFilter;
  }

  const captureScene=new T.Scene();
  captureMaterial.defaultAttributeValues={...captureMaterial.defaultAttributeValues,forestInterval:[0,1]};
  captureScene.add(new T.Mesh(source,captureMaterial));
  const camera=new T.OrthographicCamera(-extent,extent,extent,-extent,.1,side*4);
  const target=renderer.getRenderTarget(),viewport=renderer.getViewport(new T.Vector4()),scissor=renderer.getScissor(new T.Vector4());
  const scissorTest=renderer.getScissorTest(),color=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha(),autoClear=renderer.autoClear;
  let complete=false;
  try{
    renderer.setRenderTarget(atlas);
    renderer.setScissorTest(true);
    renderer.setClearColor(0,0);
    renderer.autoClear=true;
    for(let row=0;row<VIEWS;row++)for(let column=0;column<VIEWS;column++){
      const direction=hemisphereDirection(column/LAST_VIEW*2-1,row/LAST_VIEW*2-1);
      camera.up.copy(direction.y>.999?POLE_UP:WORLD_UP);
      camera.position.copy(center).addScaledVector(direction,side*2);
      camera.lookAt(center);
      treeCaptureRect(renderer,column*RESOLUTION,row*RESOLUTION,RESOLUTION,RESOLUTION);
      if(row===LAST_VIEW&&column===LAST_VIEW)for(const texture of atlas.textures)texture.generateMipmaps=true;
      renderer.render(captureScene,camera);
    }
    complete=true;
  }finally{
    renderer.setRenderTarget(target);
    renderer.setViewport(viewport);
    renderer.setScissor(scissor);
    renderer.setScissorTest(scissorTest);
    renderer.setClearColor(color,alpha);
    renderer.autoClear=autoClear;
    if(!complete)atlas.dispose();
  }

  const geometry=new T.PlaneGeometry(side,side);
  geometry.boundingBox=bounds;
  geometry.boundingSphere=new T.Sphere(center,extent);
  const material=new T.MeshBasicMaterial({map:atlas.texture,alphaTest:.19,alphaToCoverage:true,fog:true});
  const depthUniform={value:atlas.depthTexture},normalUniform=recipe?{value:atlas.textures[1]}:null;
  material.defaultAttributeValues={...material.defaultAttributeValues,forestInterval:[0,1]};
  const screenSamples=renderer.getContextAttributes?.()?.antialias,multisampling={value:0};
  material.onBeforeRender=renderer=>{
    updateTreeSunShadow();
    const target=renderer.getRenderTarget();
    multisampling.value=Number(target?target.samples>1:Boolean(screenSamples));
  };
  material.onBeforeCompile=shader=>{
    sunShadowShader(shader);
    shader.uniforms.uOctCenter={value:center};
    shader.uniforms.uOctDepth=depthUniform;
    shader.uniforms.uOctMultisampling=multisampling;
    shader.uniforms.uOctSun=style.sun;
    if(recipe)Object.assign(shader.uniforms,{
      uOctNormal:normalUniform,uOctSunTint:treeLighting.sun,uOctSkyTint:treeLighting.fill,uOctGroundTint:treeLighting.ground,
      uOctBands:{value:recipe.toonBands},uOctRim:{value:recipe.rimStrength},
      uOctTransmission:{value:recipe.transmission*Math.exp((.4-recipe.leafThickness)*1.4)},
    });
    const normalVaryings=recipe?'varying vec3 vOctNormalX,vOctNormalY,vOctNormalZ;':'';

    shader.vertexShader=`${normalVaryings}
      uniform vec3 uOctCenter;
      attribute vec2 forestInterval;
      varying vec2 vOctInterval;
      varying vec2 vOctGrid;
      varying vec3 vOctOffset;
      varying vec3 vOctRay;
      varying vec3 vOctWorld;
    `+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
      mat4 treeWorld=modelMatrix;
      #ifdef USE_INSTANCING
        treeWorld*=instanceMatrix;
      #endif
      vec3 center=(treeWorld*vec4(uOctCenter,1.)).xyz;
      mat3 basis=mat3(treeWorld);
      ${recipe?`vOctNormalX=cross(basis[1],basis[2]);
      vOctNormalY=cross(basis[2],basis[0]);
      vOctNormalZ=cross(basis[0],basis[1]);`:''}
      vec3 squaredScale=vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
      vec3 cameraUp=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
      vec3 eyeWorld=isOrthographic?vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]):normalize(cameraPosition-center);
      vec3 eye=normalize((eyeWorld*basis)/squaredScale);
      vOctRay=eye;
      eye.y=max(eye.y,0.);
      vec3 oct=eye/max(dot(abs(eye),vec3(1.)),.0001);
      vOctGrid=(vec2(oct.x-oct.z,oct.x+oct.z)*.5+.5)*${LAST_VIEW.toFixed(1)};
      vec3 right=normalize(cross(cameraUp,eyeWorld));
      vec3 up=cross(eyeWorld,right);
      vec3 offset=(right*position.x+up*position.y)*sqrt(max(squaredScale.x,max(squaredScale.y,squaredScale.z)));
      vOctOffset=(offset*basis)/squaredScale;
      vOctWorld=center+offset;
      vOctInterval=forestInterval;
      vec4 mvPosition=viewMatrix*vec4(vOctWorld,1.);
      gl_Position=projectionMatrix*mvPosition;
    `);
    shader.fragmentShader=TREE_ATLAS_GLSL+`
      uniform sampler2D uOctDepth;
      uniform float uOctMultisampling;
      ${normalVaryings}
      ${recipe?`uniform sampler2D uOctNormal;
      uniform vec3 uOctSunTint,uOctSkyTint,uOctGroundTint;
      uniform float uOctBands,uOctRim,uOctTransmission;
      vec4 octSurface=vec4(0.);`:''}
      uniform vec3 uOctSun;
      varying vec2 vOctInterval;
      varying vec2 vOctGrid;
      varying vec3 vOctOffset;
      varying vec3 vOctRay;
      varying vec3 vOctWorld;
      vec4 octSample(sampler2D atlasMap,vec2 tile,float weight){
        vec2 oct=tile*(2./${LAST_VIEW.toFixed(1)})-1.;
        vec2 xz=vec2(oct.x+oct.y,oct.y-oct.x)*.5;
        vec3 viewDir=normalize(vec3(xz.x,max(0.,1.-abs(xz.x)-abs(xz.y)),xz.y));
        vec3 reference=viewDir.y>.999?vec3(0.,0.,-1.):vec3(0.,1.,0.);
        vec3 right=normalize(cross(reference,viewDir));
        vec3 up=cross(viewDir,right);
        // Reproject through the current orthographic ray onto this bake plane.
        // For a near-grazing ray below the baked hemisphere, use projection
        // along the capture normal to keep the fallback bounded.
        float alignment=dot(vOctRay,viewDir);
        vec3 samplePoint=vOctOffset;
        if(alignment>.25)samplePoint-=vOctRay*(dot(vOctOffset,viewDir)/alignment);
        vec2 uv=vec2(dot(samplePoint,right),dot(samplePoint,up))/${side.toFixed(8)}+.5;
        if(alignment>.25){
          // Captured orthographic depth moves the sample from the shared
          // centre plane towards the surface along the current view ray.
          vec2 parallax=vec2(dot(vOctRay,right),dot(vOctRay,up))/(alignment*${side.toFixed(8)});
          vec2 projected=uv;
          for(int iteration=0;iteration<2;iteration++){
            vec2 within=clamp(projected,vec2(.5/${RESOLUTION.toFixed(1)}),vec2(1.-.5/${RESOLUTION.toFixed(1)}));
            float depth=texture2D(uOctDepth,(tile+within)/${VIEWS.toFixed(1)}).r;
            if(depth>=.9999)break;
            projected=uv+parallax*(${(side*2-.1).toFixed(8)}-depth*${(side*4-.1).toFixed(8)});
          }
          uv=projected;
        }
        // Use the planted vertical axis at the bole, where angular parallax
        // otherwise shifts a single trunk into several adjacent silhouettes.
        float horizontal=dot(vOctRay.xz,vOctRay.xz);
        vec2 axisOffset=vec2(${(-center.x).toFixed(8)},${(-center.z).toFixed(8)});
        float along=dot(axisOffset-vOctOffset.xz,vOctRay.xz)/max(horizontal,.001);
        vec3 rooted=vOctOffset+vOctRay*along;
        float rootWeight=smoothstep(.02,.18,horizontal)*(1.-smoothstep(${(boleTop-side*.04).toFixed(8)},${(boleTop+side*.04).toFixed(8)},rooted.y));
        vec2 rootedUV=vec2(dot(rooted,right),dot(rooted,up))/${side.toFixed(8)}+.5;
        uv=mix(uv,rootedUV,rootWeight);
        float mip=treeAtlasLod(uv,${RESOLUTION.toFixed(1)},${(treeAtlasMaxMip(RESOLUTION)-3).toFixed(1)});
        float inside=step(0.,min(uv.x,uv.y))*step(max(uv.x,uv.y),1.);
        ${recipe?`octSurface+=treeAtlasSample(uOctNormal,tile,uv,vec2(${VIEWS.toFixed(1)}),${RESOLUTION.toFixed(1)},mip)*inside*weight;`:''}
        return treeAtlasSample(atlasMap,tile,uv,vec2(${VIEWS.toFixed(1)}),${RESOLUTION.toFixed(1)},mip)*inside*weight;
      }
    `+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      vec2 grid=clamp(vOctGrid,vec2(0.),vec2(${LAST_VIEW.toFixed(1)}));
      vec2 base=min(floor(grid),vec2(${(LAST_VIEW-1).toFixed(1)}));
      vec2 fraction=grid-base;
      float across=fraction.x+fraction.y-1.;
      float upper=step(0.,across);
      vec4 color=octSample(map,base+upper,abs(across));
      color+=octSample(map,base+vec2(1.,0.),mix(fraction.x,1.-fraction.y,upper));
      color+=octSample(map,base+vec2(0.,1.),mix(fraction.y,1.-fraction.x,upper));
      ${recipe?'octSurface/=max(color.a,.001);':''}
      color.rgb/=max(color.a,.001);
      diffuseColor*=color;
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',`
      ${alphaRange?`// Thin sprays average to little alpha at this size. Fill them as the sliced stage before this one does.
      if(uOctMultisampling>.5){
        diffuseColor.a=smoothstep(${alphaRange.map(v=>v.toFixed(4)).join(',')},diffuseColor.a);
        if(diffuseColor.a<=0.)discard;
      }else{
        #include <alphatest_fragment>
      }`:'#include <alphatest_fragment>'}
      float threshold=fract(dot(floor(gl_FragCoord.xy),vec2(.754877666,.569840296)));
      if(threshold<vOctInterval.x||threshold>=vOctInterval.y)discard;
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      ${recipe?`vec3 local=octSurface.rgb*2.-1.;
        vec3 transformed=mat3(vOctNormalX,vOctNormalY,vOctNormalZ)*local;
        vec3 N=normalize(transformed+vec3(0.,1e-7,0.)),L=normalize(uOctSun);
        vec3 V=isOrthographic?vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]):normalize(cameraPosition-vOctWorld);
        // The bake codes wood as 0-.49 and leaf as .5-1, both rising with openness. A small mip averages the two, so split
        // the value smoothly: a hard cut at .5 read every even mix of twig and needle as a fully shaded leaf, near black.
        float nl=dot(N,L),coded=octSurface.a*2.,leaf=clamp(coded-.75,0.,1.),ao=clamp(coded-leaf,0.,1.);
        vec3 fill=mix(uOctGroundTint,uOctSkyTint,N.y*.5+.5);
        float sunlight=cloudObjectLight(vOctWorld,L)*actorSunLight(vOctWorld)*scenerySunLight(vOctWorld,N*sign(nl));
        float diffuse=nl*.5+.5,scaled=diffuse*(uOctBands-1.);
        float bands=(floor(scaled)+smoothstep(.36,.64,fract(scaled)))/(uOctBands-1.);
        float transmission=pow(max(0.,dot(-V,L)),5.)*(.3+.7*abs(nl))*mix(.35,1.,ao);
        float rim=pow(1.-abs(dot(N,V)),2.5)*smoothstep(-.1,.65,nl);
        vec3 leafLight=(fill*vec3(.25,.32,.34)*ao+uOctSunTint*(.10+.95*mix(diffuse,bands,.18))*ao
          +uOctSunTint*vec3(1.08,1.18,.65)*uOctTransmission*transmission*.85+rim*uOctRim*.08*uOctSunTint)*mix(.60,1.,sunlight);
        vec3 woodLight=fill*vec3(.34,.40,.42)*ao+uOctSunTint*max(0.,nl)*.9*sunlight;
        outgoingLight*=mix(woodLight,leafLight,leaf);`:`outgoingLight*=mix(.60,1.,cloudObjectLight(vOctWorld,uOctSun)*actorSunLight(vOctWorld)*scenerySunLight(vOctWorld,normalize(uOctSun)));`}
      #include <opaque_fragment>
    `);
  };
  // These fit constants are embedded in GLSL and vary by source.
  const fitKey=[side,boleTop,center.x,center.z].map(value=>value.toFixed(8)).join(':');
  material.customProgramCacheKey=()=> 'octahedral-hemisphere-depth-'+Boolean(recipe)+'-'+(alphaRange??'')+'-'+fitKey;
  return {geometry,material,target:atlas,depthUniform,normalUniform,textureBytes:atlas.width*atlas.height*(4*4/3*atlas.textures.length+2),
    detail:{views:VIEWS*VIEWS,resolution:RESOLUTION,triangles:2,depth:true,normals:!!recipe}};
}
