/** Thin dyed fabric lighting. Independent of the wing's geometry/deformation. */
import {style} from './style.js';

// The wing's shadow on itself. Cloth turned from the sun goes dark by its own angle, so the shadow map only has to say
// what else stands in the way. Reading it a little off the cloth keeps a panel from shading itself in stripes.
// Thin cloth lets light through: shade never falls below WING_SHADE of the direct sun.
export const WING_SUN_GLSL=`const float WING_SHADE=.3;
float wingSunLight(vec3 world,vec3 normal){
 if(uActorShadowReady<.5)return 1.;
 float facing=smoothstep(0.,.35,dot(normal,uSun));
 return facing<=0.?WING_SHADE:mix(WING_SHADE,1.,facing*actorSunLight(world+normal*.22));
}
`;
export function applyCanopyLighting(material) {
  const previous=material.onBeforeCompile;
  const previousKey=material.customProgramCacheKey();
  material.onBeforeCompile=shader=>{
    previous(shader);
    shader.fragmentShader=shader.fragmentShader.replace('actorSunLight(vPlace)','wingSunLight(vPlace,inverseTransformDirection(normal,viewMatrix))')
      .replace('void main() {',WING_SUN_GLSL+'void main() {');
    shader.uniforms.uCanopyEffects=style.sunEffects;
    shader.uniforms.uCanopyWarmth=style.warmth;
    shader.vertexShader='varying vec3 vCloth;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCloth=position;');
    shader.fragmentShader='varying vec3 vCloth; uniform float uCanopyEffects,uCanopyWarmth;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>', `
      float sail=smoothstep(2.6,3.1,vCloth.y);
      float detail=1.-smoothstep(.008,.035,max(length(dFdx(vCloth)),length(dFdy(vCloth))));
      float weave=sin(vCloth.x*240.)*sin(vCloth.z*240.)*.025;
      outgoingLight*=1.+weave*detail*sail;
      // normal faces the viewer on either side of the double-sided cloth.
      // Light must enter its opposite side, and continue toward the viewer.
      vec3 clothNormal=inverseTransformDirection(normal,viewMatrix);
      vec3 throughRay=normalize(vPlace-cameraPosition);
      float alignment=smoothstep(.35,.94,dot(throughRay,uSun));
      float incidence=smoothstep(.04,.65,-dot(clothNormal,uSun));
      // Dark reinforcement absorbs instead of turning into a luminous stripe.
      float dye=smoothstep(.08,.42,max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)));
      vec3 transmitted=mix(vec3(1.,.83,.52),vec3(1.22,.65,.22),uCanopyWarmth);
      outgoingLight+=diffuseColor.rgb*transmitted*alignment*incidence*.85*sail*dye*uCanopyEffects;
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=>`${previousKey}:canopy-light-v3`;
  return material;
}
