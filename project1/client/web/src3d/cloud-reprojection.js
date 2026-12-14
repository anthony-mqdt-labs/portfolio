/** Cloud reprojection: march a quarter of the cloud pixels each frame and carry the rest forward (clouds.js).
 * The cloud target is drawn at half the screen's size. In this mode the volumes are marched into a target half that
 * size again, each of its pixels standing in for one pixel of every 2x2 block: which one cycles through ORDER, so
 * each pixel is marched afresh every fourth frame. The projection is shifted so that pixel sees exactly the ray the
 * half-size pixel would, with the same jitter, depth lookup and samples.
 * `resolve` builds the half-size picture: the fresh pixels as marched; the others from last frame's picture, found
 * where the cloud seen through them was then (by the cloud's own distance, written by the march). History is not
 * used where it is off screen or where terrain now stands in front of the cloud it shows. Each pixel keeps the distance
 * to the solid its ray met; history and fresh neighbours are only used from pixels that met the same solid, because a
 * ray cut short by a near object (the wing, a trunk, a ridge) records exactly what clear sky does: no cloud. Mixing
 * those in drew a sky-coloured band along every object in front of the clouds while the view moved (2026-12-13).
 * Where history cannot be used, the matching fresh neighbours are blended instead. While the view moves, history
 * is also held within the range of its fresh neighbours, which stops a cloud's edge from trailing. A still view gets
 * each pixel's own last march back unchanged.
 */
import * as T from '../vendor/three.module.min.js';

// Which pixel of each 2x2 block a frame marches: diagonals first, so two frames already cover both diagonals.
export const REPROJECT_ORDER=[[0,0],[1,1],[1,0],[0,1]];
// A frame whose eye moved farther than this marches every pixel instead (teleports, view switches).
export const REPROJECT_JUMP_M=150;
// Terrain distance for open sky, in both the march's record and the resolve's test (half floats end at 65,504).
export const REPROJECT_SKY_M=60000;

/** The shift (NDC) that makes pixel (i, j) of a w x h target see the centre of pixel (2i+ox, 2j+oy) of a 2w x 2h one. */
export function phaseShift([ox,oy],w,h){return [(.5-ox)/w,(.5-oy)/h];}

/** Copy `source` into `target` with its picture shifted by (dx, dy) in NDC: clip x gains dx times clip w. */
export function shiftProjection(source,target,dx,dy){
  target.copy(source);const e=target.elements;
  for(let c=0;c<4;c++){e[c*4]+=dx*e[c*4+3];e[c*4+1]+=dy*e[c*4+3];}
  return target;
}

export function createCloudResolve(){
  const uniforms={uLowColor:{value:null},uLowDepth:{value:null},uHistColor:{value:null},uHistDepth:{value:null},uDepth:{value:null},
    uPhase:{value:new T.Vector2()},uSize:{value:new T.Vector2()},uNearFar:{value:new T.Vector2()},
    uProjectionInverse:{value:new T.Matrix4()},uRotation:{value:new T.Matrix3()},uPrevious:{value:new T.Matrix4()},uMoved:{value:new T.Vector3()},uForward:{value:new T.Vector3()}};
  const material=new T.ShaderMaterial({glslVersion:T.GLSL3,depthTest:false,depthWrite:false,uniforms,
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`precision highp float;
      uniform sampler2D uLowColor,uLowDepth,uHistColor,uHistDepth,uDepth;uniform vec2 uPhase,uSize,uNearFar;
      uniform mat4 uProjectionInverse,uPrevious;uniform mat3 uRotation;uniform vec3 uMoved,uForward;
      layout(location=0) out vec4 outColor;layout(location=1) out vec4 outDepth;
      // Metres along the ray through uv to the opaque world (as the march computes it); open sky is SKY.
      float solidAt(vec2 uv,vec3 ray){
        float d=texture(uDepth,uv).r;if(d>=.9999998)return ${REPROJECT_SKY_M}.;
        float view=uNearFar.x*uNearFar.y/(uNearFar.y-d*(uNearFar.y-uNearFar.x));
        return min(${REPROJECT_SKY_M}.,view/max(.001,dot(ray,uForward)));
      }
      // No translation in any matrix: with a 0.15 m near plane, a world-space unprojection loses tenths of a pixel
      // in float32 and the error compounds as history is carried. The ray comes from the projection and rotation
      // alone (unprojected at the near plane, where nothing cancels).
      vec3 rayAt(vec2 uv){vec4 v=uProjectionInverse*vec4(uv*2.-1.,-1.,1.);return normalize(uRotation*(v.xyz/v.w));}
      // Two rays stopped by the same surface, or both open: a pixel whose ray a nearer solid cut (the wing, a trunk,
      // a ridge) holds no cloud for the pixels beside it, though it reads exactly like clear sky.
      bool sameSolid(float a,float b){return abs(a-b)<.2*max(a,b)+2.;}
      void main(){
        ivec2 p=ivec2(gl_FragCoord.xy),q=p/2,low=textureSize(uLowColor,0),phase=ivec2(uPhase);
        vec2 uv=(vec2(p)+.5)/uSize;vec3 ray=rayAt(uv);float here=solidAt(uv,ray);
        vec4 c=texelFetch(uLowColor,q,0),z=texelFetch(uLowDepth,q,0);
        // Marched this frame. Every pixel also keeps its own solid distance (blue) for the next frame's test.
        if(p-q*2==phase){outColor=c;outDepth=vec4(z.rg,here,z.a);return;}
        // The fresh neighbours (3x3 of the quarter target) whose rays end on the same solid as this one: their range,
        // their cover-weighted cloud distance, and a distance-weighted blend for when history cannot be used.
        vec4 lo=vec4(1e9),hi=vec4(-1e9),blend=vec4(0.),blendZ=vec4(0.);float distance=0.,cover=0.,weight=0.;
        for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
          ivec2 k=clamp(q+ivec2(i,j),ivec2(0),low-1);vec2 at=(vec2(2*k+phase)+.5)/uSize;
          if(!sameSolid(solidAt(at,rayAt(at)),here))continue;
          vec4 s=texelFetch(uLowColor,k,0),d=texelFetch(uLowDepth,k,0);vec2 off=vec2(2*k+phase-p);
          float w=1./(1.+dot(off,off));
          lo=min(lo,s);hi=max(hi,s);distance+=d.r;cover+=d.a;blend+=s*w;blendZ+=d*w;weight+=w;
        }
        // None share this pixel's solid (a sliver between two edges): the plain interpolation, as before.
        vec4 fallC=weight>0.?blend/weight:texture(uLowColor,uv),fallZ=weight>0.?blendZ/weight:texture(uLowDepth,uv);
        if(weight==0.){lo=vec4(0.);hi=vec4(1e9);}
        vec4 near=texture(uHistDepth,uv);
        // Cloud distance along this pixel's ray: the fresh neighbours', else last frame's here, else far sky.
        float along=cover>.01?distance/cover:near.a>.01?near.r/near.a:20000.;
        // Last frame's view takes the eye's own move.
        vec4 then=uPrevious*vec4(ray*along+uMoved,1.);vec2 back=then.xy/then.w*.5+.5;
        bool valid=then.w>0.&&all(greaterThanEqual(back,vec2(0.)))&&all(lessThanEqual(back,vec2(1.)));
        // History, filtered by hand: only last frame's pixels whose rays ended on the same solid as this one's now,
        // so neither a cloud an object has since moved in front of, nor the empty pixels an object covered then, come back.
        vec4 h=vec4(0.),hz=vec4(0.);float hw=0.;
        if(valid){
          ivec2 size=textureSize(uHistColor,0);vec2 f=back*vec2(size)-.5,t=fract(f);ivec2 b0=ivec2(floor(f));
          for(int j=0;j<2;j++)for(int i=0;i<2;i++){
            ivec2 k=clamp(b0+ivec2(i,j),ivec2(0),size-1);vec4 d=texelFetch(uHistDepth,k,0);
            float w=(i==1?t.x:1.-t.x)*(j==1?t.y:1.-t.y);
            if(w<=0.||!sameSolid(d.b,here))continue;
            h+=texelFetch(uHistColor,k,0)*w;hz+=d*w;hw+=w;
          }
          // Most of the footprint must agree, or the edge is better rebuilt from fresh pixels.
          valid=hw>.5;
          if(valid){h/=hw;hz/=hw;if(hz.a>.01&&hz.r/hz.a>here*1.02+30.)valid=false;}
        }
        if(!valid){outColor=fallC;outDepth=vec4(fallZ.rg,here,fallZ.a);return;}
        // Moving: hold history within what the fresh neighbours span, so a cloud's edge cannot trail.
        if(length((back-uv)*uSize)>.25)h=clamp(h,lo,hi);
        outColor=h;outDepth=vec4(hz.rg,here,hz.a);
      }`});
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1),quad=new T.Mesh(new T.PlaneGeometry(2,2),material);
  quad.frustumCulled=false;scene.add(quad);
  return {uniforms,render(renderer,target){renderer.setRenderTarget(target);renderer.render(scene,camera);},
    dispose(){quad.geometry.dispose();material.dispose();}};
}
