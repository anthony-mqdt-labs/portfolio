/** The water's live ripples: a damped wave equation on a 512 x 512 grid, 128 m across (25 cm cells), that
 * follows the camera. Every contact (water-contact.js) presses the surface along the path it moved this frame;
 * rings, V-shaped wakes behind anything faster than the ripples, and their interference come from the
 * equation, not from drawn shapes. A third channel gathers foam where contacts pass and lets it fade over a few
 * seconds, which is the trail you can follow.
 *
 * Texture channels: r = height (m), g = last height, b = foam (0 to 1). The water reads it through
 * `style.ripple` and `style.rippleArea` (x0, z0 scene metres of its corner, size m, on 0/1).
 */
import * as T from '../vendor/three.module.min.js';
import { style } from './style.js';

const SIZE = 512, SPAN_M = 128, CELL_M = SPAN_M / SIZE, MAX = 32;
const RIPPLE_MPS = .8;         // how fast a ring spreads (capillary-gravity ripples run about 0.25 to 1.5 m/s); a paddling duck outruns it into a V
const KEEP_PER_S = .4;          // the share of a ring's height left after a second
const FOAM_PER_S = .58;         // the share of the foam left after a second (half gone in about 1.3 s, a trace in 6)

export function createWaterRipples(renderer) {
  const target = () => new T.WebGLRenderTarget(SIZE, SIZE, { type: T.HalfFloatType, format: T.RGBAFormat, depthBuffer: false,
    minFilter: T.LinearFilter, magFilter: T.LinearFilter, wrapS: T.ClampToEdgeWrapping, wrapT: T.ClampToEdgeWrapping });
  let read = target(), write = target();
  const contactA = Array.from({ length: MAX }, () => new T.Vector4()), contactB = Array.from({ length: MAX }, () => new T.Vector4());
  const material = new T.ShaderMaterial({
    uniforms: { uPrev: { value: read.texture }, uShift: { value: new T.Vector2() }, uC2: { value: .1 }, uKeep: { value: .99 },
      uFoamKeep: { value: .99 }, uCount: { value: 0 }, uA: { value: contactA }, uB: { value: contactB } },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `
      uniform sampler2D uPrev;uniform vec2 uShift;uniform float uC2,uKeep,uFoamKeep;uniform int uCount;uniform vec4 uA[${MAX}],uB[${MAX}];
      varying vec2 vUv;
      const float N=${SIZE}.;
      vec4 at(vec2 uv){vec2 p=uv+uShift/N;return (p.x<0.||p.y<0.||p.x>1.||p.y>1.)?vec4(0.):texture2D(uPrev,p);}
      void main(){
        vec4 c=at(vUv);float e=1./N;
        float lap=at(vUv+vec2(e,0.)).r+at(vUv-vec2(e,0.)).r+at(vUv+vec2(0.,e)).r+at(vUv-vec2(0.,e)).r-4.*c.r;
        float h=c.r+(c.r-c.g)*uKeep+uC2*lap,foam=c.b*uFoamKeep;
        // Each contact presses along the segment it moved this frame (a: from, b: to, in cells; radius in cells).
        vec2 p=vUv*N;
        for(int i=0;i<${MAX};i++){
          if(i>=uCount)break;
          vec2 a=uA[i].xy,b=uB[i].xy,ab=b-a;float t=clamp(dot(p-a,ab)/max(dot(ab,ab),1e-4),0.,1.);
          float d=length(p-a-ab*t)/max(uA[i].z,.5),w=exp(-d*d);
          h-=uA[i].w*w;foam=max(foam,uB[i].z*w);
        }
        // Fade to nothing at the grid's edge, so a ring leaving it does not reflect back.
        vec2 edge=min(vUv,1.-vUv)*N;float rim=smoothstep(0.,24.,min(edge.x,edge.y));
        gl_FragColor=vec4(clamp(h*rim,-.45,.45),c.r*rim,clamp(foam,0.,1.),1.);
      }`,
    depthTest: false, depthWrite: false,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material), scene = new T.Scene(), camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.frustumCulled = false; scene.add(quad);
  let originX = NaN, originZ = NaN, clock = 0;
  style.ripple.value = read.texture; style.rippleArea.value.set(0, 0, SPAN_M, 0);

  /** One frame: `dt` seconds, the camera, and the frame's contacts. */
  function update(dt, viewer, contacts) {
    dt = Math.min(.05, Math.max(1e-3, dt)); clock += dt;
    // The grid's corner, snapped to whole cells, centred on the camera; the content scrolls by whole cells.
    const x0 = Math.round((viewer.position.x - SPAN_M / 2) / CELL_M) * CELL_M, z0 = Math.round((viewer.position.z - SPAN_M / 2) / CELL_M) * CELL_M;
    const shift = Number.isNaN(originX) ? [SIZE, SIZE] : [(x0 - originX) / CELL_M, (z0 - originZ) / CELL_M];
    originX = x0; originZ = z0;
    // Contacts to cells: the strongest 32 near the middle. Uv v runs with scene z here (row 0 at z0).
    const near = contacts.filter(c => c.phase !== 'exit').map(c => {
      const u = (c.x - x0) / CELL_M, v = (-c.y - z0) / CELL_M, size = Math.sqrt(c.r / .05);
      // Metres pressed this frame: a moving point at a rate (m/s) by its speed and size, a break-in or a splash at once.
      // A slow animal still stirs the water: a duck paddles about twice a second (each a little out of step), so its
      // press pulses and radiates rings, and a V once it moves; a steady press only dug a dimple under it.
      const animal = c.kind === 'duck' || c.kind === 'dragonfly';
      const stroke = animal ? Math.max(0, Math.sin(clock * 12.6 + (c.x * 7.3 + c.y * 3.1) % 6.283)) * 2.2 : 1;
      const press = c.phase === 'trace' ? Math.min(.012, (animal ? (.15 + Math.max(.4, c.speed) * stroke) * 2 : c.speed * 1.5) * c.r * dt) : c.kind === 'plunge' ? .5 * (c.strength ?? 1) : Math.min(.015, (c.impact + .4) * c.r * .25 * (c.strength ?? 1));
      const foam = c.phase === 'trace' ? Math.min(.9, (animal ? .22 : .12) + .1 * c.speed) * Math.min(1, size) : Math.min(1, .3 + .3 * (c.impact + (c.strength ?? 0)));
      return { u, v, pu: u - c.vx * dt / CELL_M, pv: v + c.vy * dt / CELL_M, r: Math.max(.6, c.r / CELL_M * 1.4), press, foam };
    }).filter(c => c.u > 0 && c.v > 0 && c.u < SIZE && c.v < SIZE).sort((a, b) => b.press - a.press).slice(0, MAX);
    near.forEach((c, i) => { contactA[i].set(c.pu, c.pv, c.r, c.press); contactB[i].set(c.u, c.v, c.foam, 0); });
    const u = material.uniforms;
    u.uCount.value = near.length;
    const step = RIPPLE_MPS * dt / CELL_M; u.uC2.value = Math.min(.45, step * step);
    u.uKeep.value = Math.pow(KEEP_PER_S, dt); u.uFoamKeep.value = Math.pow(FOAM_PER_S, dt);
    u.uShift.value.set(shift[0], shift[1]); u.uPrev.value = read.texture;
    const before = renderer.getRenderTarget(), autoClear = renderer.autoClear;
    renderer.autoClear = false; renderer.setRenderTarget(write); renderer.render(scene, camera); renderer.setRenderTarget(before); renderer.autoClear = autoClear;
    [read, write] = [write, read];
    style.ripple.value = read.texture; style.rippleArea.value.set(x0, z0, SPAN_M, 1);
  }
  return { update, get texture() { return read.texture; }, get target() { return read; }, dispose() { read.dispose(); write.dispose(); material.dispose(); quad.geometry.dispose(); } };
}
