/** Far rock detail, baked once (performance pass, 2026-12-17: the human chose "bake"). The varnish streaks, iron
 * stain and crustose lichen on the mountain faces are three noise patterns evaluated on every rock pixel; from height
 * they cost about 8% of the frame. The terrain is a heightfield, so on its surface each pattern is a function of
 * east and north alone: render them once into a texture over the mountains round the valley and read that past
 * about a kilometre (style.js). Nearer, the shader still computes them, finest octave included.
 */
import * as T from '../vendor/three.module.min.js';
import {GRANITE_GLSL} from './granite-shading.js';
import {GROUND_GLSL,style} from './style.js';

/** `ground`: the GroundSampler (block grid over the far field). Covers ±`half` m round the origin at `size` texels. */
export function bakeRockDetail(renderer,ground,{half=6000,size=2048}={}){
  const far=ground.farField,block=ground.block,q=far.quad;
  const c0=Math.round((-half-far.offsetX)/q),r0=Math.round((-half-far.offsetY)/q),n=Math.round(2*half/q)+1;
  const x0=far.offsetX+c0*q,y0=far.offsetY+r0*q,span=(n-1)*q,heights=new Float32Array(n*n);
  const inBlock=(x,y)=>x>=block.offsetX&&y>=block.offsetY&&x<=block.offsetX+block.quad*(block.resolution-1)&&y<=block.offsetY+block.quad*(block.resolution-1);
  for(let r=0;r<n;r++){const y=y0+r*q;for(let c=0;c<n;c++){const x=x0+c*q;
    heights[r*n+c]=(inBlock(x,y)?block.sample(x,y):null)??far.values[(r0+r)*far.resolution+c0+c];}}
  const source=new T.DataTexture(heights,n,n,T.RedFormat,T.FloatType);source.needsUpdate=true;
  const target=new T.WebGLRenderTarget(size,size,{minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,generateMipmaps:true,depthBuffer:false});
  const material=new T.ShaderMaterial({uniforms:{uHeights:{value:source},uArea:{value:new T.Vector4(x0,y0,span,n)}},
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`precision highp float;varying vec2 vUv;uniform sampler2D uHeights;uniform vec4 uArea;
${GRANITE_GLSL}${GROUND_GLSL}
float heightAt(vec2 g){vec2 f=g*(uArea.w-1.),i=floor(f),t=f-i;ivec2 a=ivec2(i);int last=int(uArea.w)-1;
  ivec2 b=min(a+1,ivec2(last));
  return mix(mix(texelFetch(uHeights,a,0).r,texelFetch(uHeights,ivec2(b.x,a.y),0).r,t.x),mix(texelFetch(uHeights,ivec2(a.x,b.y),0).r,texelFetch(uHeights,b,0).r,t.x),t.y);}
void main(){vec2 en=uArea.xy+vUv*uArea.z;vec3 p=vec3(en.x,heightAt(vUv),-en.y);
  gl_FragColor=vec4(graniteNoise(vec3(p.x*.045,p.y*.0035,p.z*.045)+17.),graniteNoise(vec3(p.x*.028,p.y*.006,p.z*.028)+41.),fbm(en*.012+9.1),1.);}`});
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),material),scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
  quad.frustumCulled=false;scene.add(quad);
  const previous=renderer.getRenderTarget();renderer.setRenderTarget(target);renderer.render(scene,camera);renderer.setRenderTarget(previous);
  quad.geometry.dispose();material.dispose();source.dispose();
  style.rockBake.value=target.texture;style.rockBakeArea.value.set(x0,y0,span,1);
  return {target,area:[x0,y0,span],texels:size,bytes:size*size*4*4/3};
}
