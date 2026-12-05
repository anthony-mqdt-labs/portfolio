/** Festoon lights: a shore crossing, a lit ring in the tree village, bulbs
 *  wrapped round island conifers, and the soft light pools they cast on grass.
 *
 * The core owns the island, the lake level, the village trunks and the trees.
 * This module owns only the rigging: where a person would drive a post, how a
 * cable hangs, and how a small bulb reads at night. It takes ground as a
 * sampler (map x/y, as `main.js` passes to `ground.height`) and never fetches
 * or writes world data. Scene coordinates are x east, y up, z = -map y.
 *
 * The shore route follows the real ground: down the slope from the nearest
 * village trunk, along posts in the shallow band at the lake's edge, then one
 * long crossing to a post on the island's north crown. The channel between
 * them is 5-7 m deep, so no post is put in it. The village ring winds a loose
 * garland up each measured trunk and swags between their outer surfaces, so
 * the atrium they enclose stays open; the island trees carry helixes of C9
 * bulbs linked by low garlands. `selfCheck` proves no bulb hangs in the water,
 * the ground or a trunk before the plan is returned.
 */

import * as T from '../vendor/three.module.min.js';

export const POST_HEIGHT = 3.5;
const POST_RADIUS = 0.06;
const BULB_RADIUS = 0.045;
const BULB_SPACING = 0.62;      // metres between bulbs along a cable
const CLEARANCE = 0.6;          // metres a bulb must keep above ground or water
const MAX_FOOT_DEPTH = 2;       // a post's foot may stand in this much water
const POST_PITCH = 19;          // target spacing of the shore posts
const RING_UP = 5.4;            // legacy plain-anchor attach height (4.5-6 m)
const RING_STANDOFF = 0.9;      // legacy plain-anchor stand-off from the trunk centre
const RING_MIN_CLEAR = 2.5;     // people walk under the festoon
// Measured village boles: clean cylinders of radius ~3.65 m from 5 m up. The
// ring now hangs off their surfaces, not through their centres, and winds once
// round each one before swagging to the next.
const VILLAGE_ATTACH_UP = 7;    // 6-8 m above each trunk's own ground
const VILLAGE_SURFACE = 0.2;    // ring stand-off from the trunk surface
const VILLAGE_WRAP_STANDOFF = 0.15;
const VILLAGE_WRAP_LOW = 5;
const VILLAGE_WRAP_HIGH = 11;
const VILLAGE_WRAP_TURNS = 2.75;
const VILLAGE_WRAP_SPACING = 0.5;
const VILLAGE_SAG_RATIO = 0.06; // 5-7% gentle sag
const VILLAGE_OUTWARD = 0.45;   // rotate an attach direction toward the ring's outside
const VILLAGE_MIN_CLEAR = 3.05; // no village bulb below 3 m above local ground
const ATRIUM_PAD = 6;           // light pool = ring's convex hull + 6 m
const WRAP_START = 1.8;         // reference height for the crown cone
const WRAP_TOP = 0.9;           // last helix bulb as a fraction of tree height
const WRAP_TURNS = 7;
const WRAP_SPACING = 0.5;
const WRAP_MAX_BULBS = 280;
const WRAP_MAX_TREES = 4;
const WRAP_GROUND_CLEAR = 2.0;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fract = v => v - Math.floor(v);
/** Deterministic per-bulb variation; no Math.random anywhere in this file. */
const hash = n => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453);

const mapXY = p => Array.isArray(p)
  ? [p[0], p[1]]
  : [p.position_m?.[0] ?? p.x, p.position_m?.[1] ?? p.y];
const toScene = (x, yUp, mapY) => [x, yUp, -mapY];

/** Classic C9 colours, and the warm incandescent look that preceded them.
 *  `tint` false means instance colours stay neutral grey, as they used to. */
const C9 = ['#ff2418', '#16c83c', '#2a5cff', '#ffa214']; // red, green, blue, amber: no white
export const PALETTES = {
  christmas: { sequence: C9, tint: true, twinkle: true },
  warm: { sequence: ['#ff9b4f'], tint: false, twinkle: false },
};
const HALO_WARM = '#ff9b4f', CORE_WARM = '#fff2d6';
const WARM_TINT = new T.Color(HALO_WARM);
const WHITE = new T.Color('#ffffff');
const GLOW_WARM = [1, 0.55, 0.22]; // the fog tint the warm string always used
const GLOW_CHRISTMAS = (() => {
  const c = [0, 0, 0];
  for (const hex of C9) { const v = new T.Color(hex); c[0] += v.r; c[1] += v.g; c[2] += v.b; }
  return c.map(x => x / C9.length);
})();

/** Solve a*(cosh(L/(2a))-1) = sag for the catenary parameter a.
 *  The left side falls monotonically from +infinity to 0 as a grows, so a
 *  doubling bracket followed by bisection always converges. */
function catenaryParameter(L, sag) {
  const sagAt = a => a * (Math.cosh(L / (2 * a)) - 1);
  let lo = 1e-6, hi = Math.max(0.01, L * L / (8 * sag));
  let guard = 0;
  while (sagAt(hi) > sag && guard++ < 60 && hi < 1e8) hi *= 2;
  for (let i = 0; i < 48; i += 1) {
    const mid = (lo + hi) / 2;
    if (sagAt(mid) > sag) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Scene-space point at fraction t along a sagging span. The ends match a and
 *  b exactly; the middle hangs `sag` below the straight chord. */
export function catenaryAt(span, t) {
  const [ax, ay, az] = span.a, [bx, by, bz] = span.b;
  const L = span.length ?? Math.hypot(bx - ax, by - ay, bz - az);
  if (!span._catenaryA) span._catenaryA = catenaryParameter(L, span.sag);
  const a = span._catenaryA;
  const drop = a * (Math.cosh(L * (t - 0.5) / a) - Math.cosh(L / (2 * a)));
  return [ax + (bx - ax) * t, ay + (by - ay) * t + drop, az + (bz - az) * t];
}

function footAt(mapX, mapY, height, waterLevel, tag) {
  const ground = height(mapX, mapY);
  if (!Number.isFinite(ground)) throw new Error(`rope lights: no ground for ${tag} at (${mapX.toFixed(1)},${mapY.toFixed(1)})`);
  const depth = waterLevel - ground;
  if (depth > MAX_FOOT_DEPTH) throw new Error(`rope lights: ${tag} foot in ${depth.toFixed(2)} m of water`);
  return { ground, depth, foot: toScene(mapX, ground, mapY), top: toScene(mapX, ground + POST_HEIGHT, mapY) };
}

function findShallow(mapX, mapY, height, waterLevel) {
  const direct = height(mapX, mapY);
  if (Number.isFinite(direct) && waterLevel - direct <= 1.6) return mapY;
  for (const offset of [2, -2, 4, -4, 6, -6, 8, -8, 12, -12, 16, -16, 20, -20]) {
    const y = mapY + offset, h = height(mapX, y);
    if (Number.isFinite(h) && waterLevel - h >= -0.3 && waterLevel - h <= 1.6) return y;
  }
  return mapY;
}

function makeSpan(a, b, height, waterLevel) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  if (length < 3 || length > 140) throw new Error(`rope lights: unusable span ${length.toFixed(1)} m`);
  const span = { a, b, length, sag: clamp(length * 0.03, 0.35, 2.1), bulbs: [] };
  // The long crossing sits over deep water; tighten the catenary if any bulb
  // would touch the water, a bank or the island's crown.
  const clear = () => {
    for (let i = 0; i <= 80; i += 1) {
      const [x, y, z] = catenaryAt(span, i / 80);
      const ground = height(x, -z);
      const floor = Math.max(waterLevel, Number.isFinite(ground) ? ground : -Infinity);
      if (y - floor < CLEARANCE) return false;
    }
    return true;
  };
  let tries = 0;
  while (!clear() && tries++ < 14) { span.sag *= 0.85; span._catenaryA = 0; }
  if (!clear()) throw new Error(`rope lights: span ${length.toFixed(1)} m cannot clear the ground and water`);
  const count = Math.max(1, Math.round(length / BULB_SPACING));
  span.bulbSpacing = length / count;
  for (let i = 0; i < count; i += 1) span.bulbs.push(catenaryAt(span, (i + 0.5) / count));
  return span;
}

/** A festoon between two trunks or two trees. Sags ~7% of its span, but is
 *  tightened until every bulb clears walkers by `minClear`. */
function makeFestoon(a, b, height, waterLevel, { sagRatio = 0.07, maxSag = 1.8, minClear = RING_MIN_CLEAR } = {}) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  if (length < 3 || length > 140) throw new Error(`rope lights: unusable festoon ${length.toFixed(1)} m`);
  const span = { a, b, length, sag: clamp(length * sagRatio, 0.35, maxSag), bulbs: [] };
  const lowest = () => {
    let min = Infinity;
    for (let i = 0; i <= 80; i += 1) {
      const [x, y, z] = catenaryAt(span, i / 80);
      const ground = height(x, -z);
      const floor = Math.max(waterLevel, Number.isFinite(ground) ? ground : -Infinity);
      min = Math.min(min, y - floor);
    }
    return min;
  };
  let tries = 0;
  while (lowest() < minClear && tries++ < 16) { span.sag *= 0.82; span._catenaryA = 0; }
  if (lowest() < minClear) {
    // Rising ground between two trunks can beat even a taut chord. Lift both
    // ends together rather than drop a span the player has to duck under.
    const lift = minClear - lowest() + 0.1;
    span.a = [span.a[0], span.a[1] + lift, span.a[2]];
    span.b = [span.b[0], span.b[1] + lift, span.b[2]];
    span._catenaryA = 0;
    if (lowest() < minClear) throw new Error(`rope lights: festoon ${length.toFixed(1)} m hangs below ${minClear} m`);
  }
  const count = Math.max(1, Math.round(length / BULB_SPACING));
  span.bulbSpacing = length / count;
  for (let i = 0; i < count; i += 1) span.bulbs.push(catenaryAt(span, (i + 0.5) / count));
  return span;
}

/** Radius of the drawn crown at height h above a tree's base. main.js supplies
 *  `height` (top above base) and `radius` (half the narrower crown extent), so
 *  the helix hugs the tree instead of floating round a guessed cone. */
function crownRadius(tree, up) {
  const t = clamp((up - WRAP_START) / (0.95 * tree.height), 0, 1);
  return tree.radius * Math.pow(Math.max(0, 1 - t), 0.9);
}

/** Walk a parametric curve and place bulbs every `spacing` metres of arc.
 *  `extras` are parameter values forced to carry a bulb (the ring's attach
 *  points), so a swag visibly starts on the garland wound round its trunk. */
function sampleBulbs(at, fine, spacing, extras = []) {
  const curve = [], length = [];
  let sum = 0, prev = at(0);
  curve.push(prev); length.push(0);
  for (let i = 1; i <= fine; i += 1) {
    const p = at(i / fine);
    sum += Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]);
    curve.push(p); length.push(sum); prev = p;
  }
  const n = clamp(Math.round(sum / spacing), 8, WRAP_MAX_BULBS);
  const bulbs = [];
  let cursor = 0;
  for (let k = 0; k < n; k += 1) {
    const want = (k + 0.5) * sum / n;
    while (cursor + 1 < length.length - 1 && length[cursor + 1] < want) cursor += 1;
    const f = (want - length[cursor]) / Math.max(1e-6, length[cursor + 1] - length[cursor]);
    const a = curve[cursor], b = curve[cursor + 1];
    bulbs.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
  }
  for (const t of extras) bulbs.push(at(t));
  return { bulbs, curve, length: sum };
}

/** One wrapped island tree: a seven-turn cone of bulbs, spaced by arc length. */
function wrapPoints(tree) {
  const bottom = Math.max(WRAP_START, 0.12 * tree.height);
  const top = tree.height * WRAP_TOP;
  const span = top - bottom;
  const turns = WRAP_TURNS * Math.PI * 2;
  const at = t => {
    const angle = turns * t, up = bottom + span * t, r = crownRadius(tree, up);
    return [tree.xy[0] + r * Math.cos(angle), tree.base + up, -(tree.xy[1] + r * Math.sin(angle))];
  };
  const sampled = sampleBulbs(at, Math.max(200, Math.ceil(span * 12)), WRAP_SPACING);
  return { ...sampled, bottom, top };
}

/** One village trunk: a loose 2.75-turn garland from 5 to 11 m up, with the
 *  two swag attach points on its curve. `theta0` is chosen so the curve passes
 *  through both attach directions while both attach heights stay in 6-8 m. */
function villageWrapPoints(trunk, theta0, tPrev, tNext) {
  const turns = VILLAGE_WRAP_TURNS * Math.PI * 2;
  const radiusAt = t => {
    const bump = Math.min(1, Math.exp(-(((t - tPrev) / 0.04) ** 2)) + Math.exp(-(((t - tNext) / 0.04) ** 2)));
    return trunk.radius + VILLAGE_WRAP_STANDOFF + (VILLAGE_SURFACE - VILLAGE_WRAP_STANDOFF) * bump;
  };
  const at = t => {
    const angle = theta0 + turns * t, r = radiusAt(t);
    const up = VILLAGE_WRAP_LOW + (VILLAGE_WRAP_HIGH - VILLAGE_WRAP_LOW) * t;
    return [trunk.xy[0] + r * Math.cos(angle), trunk.base + up, -(trunk.xy[1] + r * Math.sin(angle))];
  };
  const sampled = sampleBulbs(at, 340, VILLAGE_WRAP_SPACING, [tPrev, tNext]);
  return { xy: trunk.xy, base: trunk.base, radius: trunk.radius, bottom: VILLAGE_WRAP_LOW, top: VILLAGE_WRAP_HIGH,
    ...sampled, pointAt: at, tPrev, tNext };
}

/** Order anchors by angle round their centroid; the last spans closes the loop. */
function ringOrder(anchors) {
  const pts = anchors.map(mapXY).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (pts.length < 3) return [];
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return pts.sort((p, q) => Math.atan2(p[1] - cy, p[0] - cx) - Math.atan2(q[1] - cy, q[0] - cx));
}

/** Convex hull of scene-plane (x,z) points, CCW, monotone chain. */
function convexHull(points) {
  const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  for (let i = pts.length - 1; i >= 0; i -= 1) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop(); upper.pop();
  return lower.concat(upper);
}

/** Minkowski-style offset: move every hull edge out by `pad` and intersect
 *  the shifted lines. Each edge normal is checked against the centre so the
 *  polygon is still correct if the hull came back clockwise. */
function offsetHull(hull, pad) {
  if (!hull.length) return hull;
  const cx = hull.reduce((s, p) => s + p[0], 0) / hull.length;
  const cz = hull.reduce((s, p) => s + p[1], 0) / hull.length;
  const lines = hull.map((a, i) => {
    const b = hull[(i + 1) % hull.length];
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    let nx = dz / len, nz = -dx / len;
    if ((cx - a[0]) * nx + (cz - a[1]) * nz > 0) { nx = -nx; nz = -nz; }
    return { px: a[0] + nx * pad, pz: a[1] + nz * pad, dx, dz };
  });
  return lines.map((l, i) => {
    const m = lines[(i + 1) % lines.length];
    const den = l.dx * m.dz - l.dz * m.dx;
    if (Math.abs(den) < 1e-9) return [l.px, l.pz];
    const ex = m.px - l.px, ez = m.pz - l.pz;
    const t = (ex * m.dz - ez * m.dx) / den;
    const p = [l.px + l.dx * t, l.pz + l.dz * t];
    return Number.isFinite(p[0]) && Number.isFinite(p[1]) ? p : [l.px, l.pz];
  });
}

/** Precompute the light pool on the grass. Every vertex is draped on
 *  `height` + 8 cm at <= 1.5 m spacing, holds its nearest bulbs, and carries an
 *  edge-fade weight that is exactly 0 on the mesh border so no pool has an
 *  outline. Tree pools are round concentric discs, not rectangles. */
function buildGlowData(patches, bulbs, height) {
  const position = [], index = [], influence = [], weights = [], counts = [], sums = [], edge = [];
  const n = bulbs.length / 3;
  const smooth = t => { const v = clamp(t, 0, 1); return v * v * (3 - 2 * v); };
  function vertex(x, z, fade) {
    const g = height(x, -z);
    position.push(x, (Number.isFinite(g) ? g : 0) + 1.0, z); // above the grass tops: it brightens whatever is seen through it (grass, trunk feet, the cat)
    edge.push(fade);
    const near = [];
    for (let i = 0; i < n; i += 1) {
      // Real distance to the bulb, its height included: a string 5 m up lights the whole clearing softly.
      const dx = bulbs[i * 3] - x, dy = bulbs[i * 3 + 1] - position[position.length - 2], dz = bulbs[i * 3 + 2] - z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 <= 625) near.push([1 / (d2 + 9), i]);
    }
    near.sort((p, q) => q[0] - p[0]);
    const take = near.slice(0, 48);
    let sum = 0;
    for (const [weight] of take) sum += weight;
    sums.push(sum); counts.push(take.length);
    for (const [weight, i] of take) { influence.push(i); weights.push(weight); }
  }
  for (const patch of patches) {
    const base = position.length / 3;
    if (patch.round) {
      const R = patch.radius, rings = Math.max(2, Math.ceil(R / 1.5));
      vertex(patch.x, patch.z, 1); // centre: full brightness
      let prev = base, prevCount = 1;
      for (let ring = 1; ring <= rings; ring += 1) {
        const r = R * ring / rings;
        const seg = Math.max(8, Math.ceil(2 * Math.PI * r / 1.5));
        const first = position.length / 3;
        const fade = smooth((1 - r / R) / 0.3);
        for (let s = 0; s < seg; s += 1) {
          const angle = 2 * Math.PI * s / seg;
          vertex(patch.x + r * Math.cos(angle), patch.z + r * Math.sin(angle), fade);
        }
        if (prevCount === 1) {
          for (let s = 0; s < seg; s += 1) index.push(prev, first + s, first + (s + 1) % seg);
        } else {
          for (let s = 0; s < seg; s += 1) {
            const a = prev + Math.floor(s * prevCount / seg);
            const b = prev + Math.floor((s + 1) % seg * prevCount / seg);
            const c = first + s, d = first + (s + 1) % seg;
            index.push(a, c, d, a, d, b);
          }
        }
        prev = first; prevCount = seg;
      }
    } else if (patch.hull) {
      // The atrium: a convex polygon offset from the ring's bulbs. One centre
      // vertex and concentric scaled copies of the outline draped on the
      // ground, so the floor is lit evenly and the pool fades at the boundary.
      const hull = patch.hull;
      const cx = hull.reduce((s, p) => s + p[0], 0) / hull.length;
      const cz = hull.reduce((s, p) => s + p[1], 0) / hull.length;
      const dense = [];
      for (let i = 0; i < hull.length; i += 1) {
        const a = hull[i], b = hull[(i + 1) % hull.length];
        const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5));
        for (let s = 0; s < steps; s += 1) {
          dense.push([a[0] + (b[0] - a[0]) * s / steps, a[1] + (b[1] - a[1]) * s / steps]);
        }
      }
      const seg = dense.length;
      vertex(cx, cz, 1);
      let prev = base, prevCount = 1;
      for (const scale of [0.25, 0.5, 0.7, 0.85, 0.94, 1]) {
        const first = position.length / 3;
        const fade = smooth((1 - scale) / 0.2);
        for (const [px, pz] of dense) vertex(cx + (px - cx) * scale, cz + (pz - cz) * scale, fade);
        if (prevCount === 1) {
          for (let s = 0; s < seg; s += 1) index.push(prev, first + s, first + (s + 1) % seg);
        } else {
          for (let s = 0; s < seg; s += 1) {
            const a = prev + Math.floor(s * prevCount / seg);
            const b = prev + Math.floor((s + 1) % seg * prevCount / seg);
            index.push(a, first + s, first + (s + 1) % seg, a, first + (s + 1) % seg, b);
          }
        }
        prev = first; prevCount = seg;
      }
    } else {
      const w = patch.maxX - patch.minX, d = patch.maxZ - patch.minZ;
      const nx = clamp(Math.ceil(w / 1.5), 2, 48), ny = clamp(Math.ceil(d / 1.5), 2, 48);
      for (let gy = 0; gy <= ny; gy += 1) for (let gx = 0; gx <= nx; gx += 1) {
        const x = patch.minX + w * gx / nx, z = patch.minZ + d * gy / ny;
        const u = gx / nx, v = gy / ny;
        vertex(x, z, smooth(Math.min(u, 1 - u, v, 1 - v) / 0.3));
      }
      for (let gy = 0; gy < ny; gy += 1) for (let gx = 0; gx < nx; gx += 1) {
        const a = base + gy * (nx + 1) + gx, b = a + 1, c = a + nx + 1, d2 = c + 1;
        index.push(a, c, b, b, c, d2);
      }
    }
  }
  return {
    position: Float32Array.from(position), index: Uint32Array.from(index),
    influence: Uint32Array.from(influence), weights: Float32Array.from(weights),
    counts: Uint16Array.from(counts), sums: Float32Array.from(sums), edge: Float32Array.from(edge),
  };
}

/** Prove the geometry is safe, not merely that the planner returned. */
export function selfCheck(plan, { height, waterLevel }) {
  let bulbs = 0, minClearance = Infinity;
  for (const post of plan.posts) {
    const ground = height(post.foot[0], -post.foot[2]);
    if (Number.isFinite(ground) && waterLevel - ground > MAX_FOOT_DEPTH + 1e-6) {
      throw new Error(`rope lights: post foot in ${(waterLevel - ground).toFixed(2)} m of water`);
    }
  }
  for (const span of [...plan.spans, ...(plan.ringSpans ?? []), ...(plan.garlands ?? [])]) {
    if (span.bulbSpacing < 0.48 || span.bulbSpacing > 0.78) {
      throw new Error(`rope lights: bulb spacing ${span.bulbSpacing.toFixed(3)} m`);
    }
    bulbs += span.bulbs.length;
    for (const [x, y, z] of span.bulbs) {
      const ground = height(x, -z);
      const floor = Math.max(waterLevel, Number.isFinite(ground) ? ground : -Infinity);
      minClearance = Math.min(minClearance, y - floor);
      if (y - floor < CLEARANCE - 1e-6) {
        throw new Error(`rope lights: bulb at (${x.toFixed(1)},${(-z).toFixed(1)}) clears the surface by only ${(y - floor).toFixed(3)} m`);
      }
    }
  }
  for (const wrap of [...(plan.wraps ?? []), ...(plan.villageWraps ?? [])]) {
    for (const [x, y, z] of wrap.bulbs) {
      const up = y - wrap.base;
      if (up < (wrap.bottom ?? WRAP_START) - 1e-6 || up > (wrap.top ?? wrap.height) + 1e-6) {
        throw new Error(`rope lights: helix bulb ${up.toFixed(2)} m above its base`);
      }
      const ground = height(x, -z);
      if (Number.isFinite(ground)) minClearance = Math.min(minClearance, y - ground);
      bulbs += 1;
    }
  }
  // A garland that hugs the measured trunks: no village bulb may sit inside a
  // bole anywhere in the clean-bark band, even if it belongs to a neighbour's
  // swag.
  if (plan.villageTrunks?.length) {
    const insideBark = ([x, y, z]) => plan.villageTrunks.some(t => {
      const up = y - t.base;
      if (up < 4.5 || up > 14) return false;
      return Math.hypot(x - t.xy[0], z + t.xy[1]) < t.radius + 0.1 - 1e-6;
    });
    for (const span of plan.ringSpans ?? []) {
      for (const bulb of span.bulbs) if (insideBark(bulb)) throw new Error('rope lights: ring bulb runs through a village trunk');
    }
    for (const wrap of plan.villageWraps ?? []) {
      for (const bulb of wrap.bulbs) if (insideBark(bulb)) throw new Error('rope lights: garland bulb runs through a village trunk');
    }
  }
  if (plan.bulbs && bulbs !== plan.bulbs.length / 3) {
    throw new Error(`rope lights: ${bulbs} planned bulbs but ${plan.bulbs.length / 3} in the flat array`);
  }
  if (bulbs > 3000) throw new Error(`rope lights: ${bulbs} bulbs exceeds the 3000 budget`);
  return {
    posts: plan.posts.length, spans: plan.spans.length,
    ringSpans: (plan.ringSpans ?? []).length, wraps: (plan.wraps ?? []).length,
    villageWraps: (plan.villageWraps ?? []).length, bulbs, minClearance,
  };
}

/** Pure planner. `islandXY`, `villageAnchors`, `villageTrunks[].xy` and
 *  `islandTrees[].xy` are map x/y; `height` samples map x/y; the result is in
 *  scene coordinates. With measured `villageTrunks` the ring hangs off their
 *  surfaces and winds round them; plain `villageAnchors` keep the old rig. */
export function planRopeLights({ islandXY, villageAnchors, villageTrunks, height, waterLevel, islandTrees = [] }) {
  const trunks = Array.isArray(villageTrunks) ? villageTrunks.map(t => {
    const [x, y] = mapXY(t.xy ?? t);
    const g = height(x, y);
    return { xy: [x, y], base: Number.isFinite(t.base) ? t.base : g, radius: Number.isFinite(t.radius) ? t.radius : 0 };
  }).filter(t => Number.isFinite(t.xy[0]) && Number.isFinite(t.xy[1])) : null;
  const anchors = trunks ? trunks.map(t => t.xy) : villageAnchors;
  if (!islandXY || !anchors?.length || typeof height !== 'function' || !Number.isFinite(waterLevel)) {
    throw new Error('rope lights: planRopeLights needs islandXY, village anchors or trunks, height and waterLevel');
  }
  const [ix, iy] = mapXY(islandXY);
  let nearest = null, best = Infinity;
  for (const anchor of anchors) {
    const [ax, ay] = mapXY(anchor);
    if (!Number.isFinite(ax) || !Number.isFinite(ay)) continue;
    const d = Math.hypot(ax - ix, ay - iy);
    if (d < best) { best = d; nearest = { ax, ay, anchor }; }
  }
  if (!nearest) throw new Error('rope lights: no usable village anchor');
  const { ax, ay, anchor } = nearest;
  const ux = (ix - ax) / best, uy = (iy - ay) / best;

  const nearestTrunk = trunks?.find(t => t.xy[0] === ax && t.xy[1] === ay);
  const anchorGround = nearestTrunk ? nearestTrunk.base : height(ax, ay);
  if (!Number.isFinite(anchorGround)) throw new Error('rope lights: no ground under the village anchor');
  const anchorZ = Number.isFinite(anchor.position_m?.[2]) ? anchor.position_m[2] : anchorGround;
  const attach = nearestTrunk ? anchorGround + VILLAGE_ATTACH_UP : Math.max(anchorGround, anchorZ) + 4.2;
  const anchorPoint = nearestTrunk
    ? toScene(ax + (nearestTrunk.radius + VILLAGE_SURFACE) * ux, attach, ay + (nearestTrunk.radius + VILLAGE_SURFACE) * uy)
    : toScene(ax, attach, ay);

  // Island post: on the dry crown, a little way toward the village so the
  // crossing is as short as the island's own shore allows.
  let islandPost = null;
  for (const d of [24, 20, 16, 12, 8, 4, 0]) {
    const x = ix - ux * d, y = iy - uy * d, h = height(x, y);
    if (Number.isFinite(h) && h > waterLevel + 1) { islandPost = { x, y, h }; break; }
  }
  if (!islandPost) {
    const h = height(ix, iy);
    if (!Number.isFinite(h)) throw new Error('rope lights: island crown has no ground');
    islandPost = { x: ix, y: iy, h };
  }

  // Shore entry: walk from the trunk toward the island until the ground is
  // about a metre under water. Posts before here stand on the slope; posts
  // after it stand in the shallow band, not in the channel.
  let entry = null;
  for (let d = 6; d <= best - 30; d += 6) {
    const x = ax + ux * d, y = ay + uy * d, h = height(x, y);
    if (Number.isFinite(h) && waterLevel - h >= 0.9) { entry = { x, y }; break; }
  }
  if (!entry) throw new Error('rope lights: no shallow shore between the village and the island');

  const posts = [];
  const dist = Math.hypot(entry.x - ax, entry.y - ay);
  const n = Math.max(1, Math.ceil(dist / POST_PITCH));
  for (let i = 1; i <= n; i += 1) {
    const t = i / n;
    posts.push(footAt(ax + (entry.x - ax) * t, ay + (entry.y - ay) * t, height, waterLevel, 'shore post'));
  }
  // Turn west along the shallow band to a point below the island post.
  const turnY = findShallow(islandPost.x, entry.y, height, waterLevel);
  const turnX = islandPost.x;
  if (Math.hypot(turnX - entry.x, turnY - entry.y) > 8) {
    posts.push(footAt(turnX, turnY, height, waterLevel, 'shore post'));
  }
  posts.push(footAt(islandPost.x, islandPost.y, height, waterLevel, 'island post'));

  const supports = [{ top: anchorPoint, foot: null }];
  for (const post of posts) supports.push({ top: post.top, foot: post.foot });
  const spans = [];
  for (let i = 0; i + 1 < supports.length; i += 1) {
    spans.push(makeSpan(supports[i].top, supports[i + 1].top, height, waterLevel));
  }

  // The village ring: trunks ordered round their centroid. Measured trunks get
  // a garland spiralling up each bole; a swag leaves one trunk's spiral and
  // lands on the next's, on the outward side so the atrium stays open. Plain
  // anchors keep the old light rig (including its stand-off) unchanged.
  const ringSpans = [], villageWraps = [];
  const ordered = ringOrder(anchors);
  if (trunks && ordered.length >= 3) {
    const trunkAt = new Map(trunks.map(t => [`${t.xy[0]},${t.xy[1]}`, t]));
    const ring = ordered.map(p => trunkAt.get(`${p[0]},${p[1]}`));
    if (ring.every(Boolean)) {
      const cx = ring.reduce((s, t) => s + t.xy[0], 0) / ring.length;
      const cy = ring.reduce((s, t) => s + t.xy[1], 0) / ring.length;
      const attaches = ring.map((t, i) => {
        const before = ring[(i - 1 + ring.length) % ring.length];
        const after = ring[(i + 1) % ring.length];
        const ox = t.xy[0] - cx, oy = t.xy[1] - cy, olen = Math.hypot(ox, oy) || 1;
        const toward = nb => {
          const dx = nb.xy[0] - t.xy[0], dy = nb.xy[1] - t.xy[1], len = Math.hypot(dx, dy) || 1;
          const vx = dx / len + VILLAGE_OUTWARD * ox / olen, vy = dy / len + VILLAGE_OUTWARD * oy / olen;
          const vl = Math.hypot(vx, vy) || 1;
          return Math.atan2(vy / vl, vx / vl);
        };
        const aPrev = toward(before), aNext = toward(after);
        let d = aNext - aPrev;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        const dt = d / (2 * Math.PI * VILLAGE_WRAP_TURNS);
        const tPrev = 1 / 3 - dt / 2, tNext = 1 / 3 + dt / 2; // 6-8 m up
        const theta0 = aPrev - 2 * Math.PI * VILLAGE_WRAP_TURNS * tPrev;
        const wrap = villageWrapPoints(t, theta0, tPrev, tNext);
        villageWraps.push(wrap);
        return { wrap, tPrev, tNext };
      });
      for (let i = 0; i < attaches.length; i += 1) {
        const from = attaches[i], to = attaches[(i + 1) % attaches.length];
        const a = from.wrap.pointAt(from.tNext), b = to.wrap.pointAt(to.tPrev);
        const span = makeFestoon(a, b, height, waterLevel, {
          sagRatio: VILLAGE_SAG_RATIO, maxSag: 1.8, minClear: VILLAGE_MIN_CLEAR,
        });
        span.fromXY = ring[i].xy; span.toXY = ring[(i + 1) % ring.length].xy;
        span.fromT = from.tNext; span.toT = to.tPrev;
        ringSpans.push(span);
      }
    }
  } else if (ordered.length) {
    const tops = ordered.map(([x, y], i) => {
      const [nx, ny] = ordered[(i + 1) % ordered.length];
      const len = Math.hypot(nx - x, ny - y) || 1;
      const g = height(x, y);
      return toScene(x + RING_STANDOFF * (nx - x) / len, (Number.isFinite(g) ? g : 0) + RING_UP, y + RING_STANDOFF * (ny - y) / len);
    });
    for (let i = 0; i < tops.length; i += 1) {
      ringSpans.push(makeFestoon(tops[i], tops[(i + 1) % tops.length], height, waterLevel));
    }
  }

  // Wrapped island trees: up to four dry trees nearest the island post.
  const wraps = [];
  const candidates = (Array.isArray(islandTrees) ? islandTrees : [])
    .map(t => {
      const [x, y] = mapXY(t.xy);
      const g = height(x, y);
      const base = Number.isFinite(t.base) ? t.base : g;
      return { tree: { xy: [x, y], base, height: t.height, radius: t.radius }, dist: Math.hypot(x - islandPost.x, y - islandPost.y), dry: Number.isFinite(g) && g > waterLevel + 0.5 };
    })
    .filter(c => c.dry && c.tree.height > 4 && c.tree.radius > 0.3 && Number.isFinite(c.tree.base))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, WRAP_MAX_TREES);
  for (const { tree } of candidates) {
    const w = wrapPoints(tree);
    wraps.push({ xy: tree.xy, base: tree.base, height: tree.height, radius: tree.radius, bottom: w.bottom, top: w.top, bulbs: w.bulbs, curve: w.curve, curveLength: w.length });
  }

  // Low garlands: island post to the first helix, then tree to tree.
  const garlands = [];
  if (wraps.length) {
    const first = wraps[0];
    const from = toScene(islandPost.x, islandPost.h + POST_HEIGHT, islandPost.y);
    const to = toScene(first.xy[0], first.base + first.bottom + 0.8, first.xy[1]);
    if (Math.hypot(to[0] - from[0], to[2] - from[2]) >= 3) {
      garlands.push(makeFestoon(from, to, height, waterLevel, { sagRatio: 0.035, maxSag: 1, minClear: WRAP_GROUND_CLEAR }));
    }
    for (let i = 1; i < wraps.length; i += 1) {
      const a = wraps[i - 1], b = wraps[i];
      if (Math.hypot(b.xy[0] - a.xy[0], b.xy[1] - a.xy[1]) < 3) continue;
      const p = toScene(a.xy[0], a.base + a.bottom + 1.4, a.xy[1]);
      const q = toScene(b.xy[0], b.base + b.bottom + 1.4, b.xy[1]);
      garlands.push(makeFestoon(p, q, height, waterLevel, { sagRatio: 0.035, maxSag: 1, minClear: WRAP_GROUND_CLEAR }));
    }
  }

  // One flat bulb list, with the C9 slot and a reflection anchor for each.
  // Shore comes first so the original contract (bulbs[0] is the first shore
  // bulb) is kept; runs carry their own sequence offset so neighbours differ.
  const bulbs = [], slots = [], runs = [], reflections = [];
  let runNo = 0;
  function addRun(points, reflect = false) {
    const first = bulbs.length / 3, offset = (runNo++ * 2) % C9.length;
    for (let i = 0; i < points.length; i += 1) {
      const p = points[i], index = bulbs.length / 3;
      bulbs.push(p[0], p[1], p[2]);
      slots.push((i + offset) % C9.length);
      if (reflect) {
        const ground = height(p[0], -p[2]);
        if (Number.isFinite(ground) && ground < waterLevel) {
          reflections.push({ position: [p[0], waterLevel, p[2]], height: p[1] - waterLevel, bulb: index });
        }
      }
    }
    runs.push({ first, count: points.length, offset });
  }
  for (const span of spans) addRun(span.bulbs, true);
  for (const span of ringSpans) addRun(span.bulbs);
  for (const wrap of villageWraps) addRun(wrap.bulbs);
  for (const wrap of wraps) addRun(wrap.bulbs);
  for (const span of garlands) addRun(span.bulbs);

  // Light pools: the atrium is the ring's convex hull offset by 6 m, so the
  // whole floor inside the trunks is lit and the corners outside stay dark.
  const patches = [];
  let atriumHull = null;
  if (ringSpans.length) {
    const pts = [];
    for (const span of ringSpans) for (const [x, , z] of span.bulbs) pts.push([x, z]);
    const hull = convexHull(pts);
    if (hull.length >= 3) {
      atriumHull = offsetHull(hull, ATRIUM_PAD);
      patches.push({ hull: atriumHull });
    } else {
      const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]);
      atriumHull = [[Math.min(...xs) - ATRIUM_PAD, Math.min(...zs) - ATRIUM_PAD],
        [Math.max(...xs) + ATRIUM_PAD, Math.min(...zs) - ATRIUM_PAD],
        [Math.max(...xs) + ATRIUM_PAD, Math.max(...zs) + ATRIUM_PAD],
        [Math.min(...xs) - ATRIUM_PAD, Math.max(...zs) + ATRIUM_PAD]];
      patches.push({ minX: atriumHull[0][0], maxX: atriumHull[1][0], minZ: atriumHull[0][1], maxZ: atriumHull[2][1] });
    }
  }
  for (const wrap of wraps) {
    patches.push({ round: true, x: wrap.xy[0], z: -wrap.xy[1], radius: Math.min(wrap.radius + 3, 12) });
  }
  const glow = buildGlowData(patches, bulbs, height);

  const plan = {
    posts: posts.map(p => ({ foot: p.foot, top: p.top, depth: p.depth })),
    spans, ringSpans, garlands, wraps, villageWraps, reflections, villageTrunks: trunks, atriumHull,
    anchor: anchorPoint,
    island: toScene(islandPost.x, islandPost.h + POST_HEIGHT, islandPost.y),
    bulbs: Float32Array.from(bulbs),
    bulbSlots: Uint8Array.from(slots),
    bulbRuns: runs,
    glow,
  };
  plan.stats = selfCheck(plan, { height, waterLevel });
  plan.stats.waterBulbs = reflections.length;
  plan.stats.parts = {
    shore: spans.reduce((n, s) => n + s.bulbs.length, 0),
    ring: ringSpans.reduce((n, s) => n + s.bulbs.length, 0),
    villageWraps: villageWraps.reduce((n, w) => n + w.bulbs.length, 0),
    wraps: wraps.reduce((n, w) => n + w.bulbs.length, 0),
    garlands: garlands.reduce((n, s) => n + s.bulbs.length, 0),
  };
  return plan;
}

/** The browser drawing of a plan. Six draws: posts, cable, bulbs, halos,
 *  water reflections and the ground light pools (ring + wrapped trees share
 *  one mesh). Every bulb colour comes from an instance/vertex attribute so
 *  `setPalette` can recolour without rebuilding geometry. */
export function buildRopeLights(plan, { style, palette = 'christmas' } = {}) {
  const group = new T.Group();
  group.name = 'rope_lights';
  const uTime = { value: 0 }, uWind = { value: new T.Vector2(0, 0) }, uLevel = { value: 1 };
  const uTwinkle = { value: 0 };
  const count = plan.bulbs.length / 3;

  // Weathered wooden posts, one instanced draw.
  const postGeo = new T.CylinderGeometry(POST_RADIUS, POST_RADIUS * 1.15, POST_HEIGHT, 5);
  const postMat = new T.MeshBasicMaterial({ color: '#3a3329', fog: true });
  const postMesh = new T.InstancedMesh(postGeo, postMat, Math.max(1, plan.posts.length));
  postMesh.name = 'rope_light_posts';
  postMesh.count = plan.posts.length;
  postMesh.frustumCulled = false;
  const matrix = new T.Matrix4();
  plan.posts.forEach((post, i) => {
    const [x, z, mapNegY] = post.foot;
    matrix.makeTranslation(x, z + POST_HEIGHT / 2, mapNegY);
    postMesh.setMatrixAt(i, matrix);
  });
  postMesh.instanceMatrix.needsUpdate = true;
  group.add(postMesh);

  // Cable: every span sampled from the same catenary the bulbs sit on, plus
  // the helix curves. All of it is one LineSegments draw with one material.
  const cable = [];
  const addLine = (a, b) => cable.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  for (const span of plan.spans) {
    const steps = Math.max(2, Math.ceil(span.length / 2.5));
    for (let i = 0; i < steps; i += 1) addLine(catenaryAt(span, i / steps), catenaryAt(span, (i + 1) / steps));
  }
  for (const span of [...(plan.ringSpans ?? []), ...(plan.garlands ?? [])]) {
    const steps = Math.max(2, Math.ceil(span.length / 1.25));
    for (let i = 0; i < steps; i += 1) addLine(catenaryAt(span, i / steps), catenaryAt(span, (i + 1) / steps));
  }
  for (const wrap of [...(plan.villageWraps ?? []), ...(plan.wraps ?? [])]) {
    for (let i = 0; i + 1 < wrap.curve.length; i += 1) addLine(wrap.curve[i], wrap.curve[i + 1]);
  }
  const cableGeo = new T.BufferGeometry();
  cableGeo.setAttribute('position', new T.Float32BufferAttribute(cable, 3));
  const cableMat = new T.LineBasicMaterial({ color: '#211c17', fog: true });
  const cableLines = new T.LineSegments(cableGeo, cableMat);
  cableLines.name = 'rope_light_cable';
  group.add(cableLines);

  // Bulbs: one instanced sphere with a deterministic sway, twinkle and
  // per-instance colour. The material stays the same warm glass; the instance
  // colour carries either neutral brightness (warm) or a C9 tint.
  const seeds = new Float32Array(count), bright = new Float32Array(count);
  const twinklePhase = new Float32Array(count), twinkleRate = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    seeds[i] = hash(i + 1) * Math.PI * 2;
    bright[i] = 0.85 + 0.4 * hash(i + 9137);
    twinklePhase[i] = hash(i + 3121) * Math.PI * 2;
    twinkleRate[i] = Math.PI * 2 / (3 + 6 * hash(i + 5417)); // 3-9 s periods
  }
  const bulbGeo = new T.SphereGeometry(BULB_RADIUS, 6, 4);
  bulbGeo.setAttribute('aSway', new T.InstancedBufferAttribute(seeds, 1));
  bulbGeo.setAttribute('aTwinklePhase', new T.InstancedBufferAttribute(twinklePhase, 1));
  bulbGeo.setAttribute('aTwinkleRate', new T.InstancedBufferAttribute(twinkleRate, 1));
  const bulbMat = new T.MeshBasicMaterial({
    color: new T.Color('#fff0d8').multiplyScalar(14), fog: false, transparent: true, opacity: 1, depthWrite: false,
  });
  bulbMat.onBeforeCompile = shader => {
    shader.uniforms.uTime = uTime;
    shader.uniforms.uTwinkle = uTwinkle;
    shader.vertexShader = 'uniform float uTime, uTwinkle;uniform vec2 uWind;attribute float aSway, aTwinklePhase, aTwinkleRate;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
      #ifdef USE_INSTANCING_COLOR
        vColor.rgb *= 1.0 + uTwinkle * 0.12 * sin(uTime * aTwinkleRate + aTwinklePhase);
      #endif
    `);
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.x += uWind.x * sin(uTime * 1.25 + aSway) * 0.03;
      transformed.z += uWind.y * sin(uTime * 0.97 + aSway * 1.7) * 0.03;
    `);
  };
  const bulbMesh = new T.InstancedMesh(bulbGeo, bulbMat, Math.max(1, count));
  bulbMesh.name = 'rope_light_bulbs';
  bulbMesh.count = count;
  bulbMesh.frustumCulled = false;
  for (let i = 0; i < count; i += 1) {
    matrix.makeTranslation(plan.bulbs[i * 3], plan.bulbs[i * 3 + 1], plan.bulbs[i * 3 + 2]);
    bulbMesh.setMatrixAt(i, matrix);
    bulbMesh.setColorAt(i, WHITE);
  }
  bulbMesh.instanceMatrix.needsUpdate = true;
  group.add(bulbMesh);

  // Halos: a ~0.5 m additive soft disc per bulb, sized in screen space.
  const haloGeo = new T.BufferGeometry();
  haloGeo.setAttribute('position', new T.BufferAttribute(plan.bulbs, 3));
  haloGeo.setAttribute('aSway', new T.BufferAttribute(seeds, 1));
  haloGeo.setAttribute('aBright', new T.BufferAttribute(bright, 1));
  haloGeo.setAttribute('aTwinklePhase', new T.BufferAttribute(twinklePhase, 1));
  haloGeo.setAttribute('aTwinkleRate', new T.BufferAttribute(twinkleRate, 1));
  haloGeo.setAttribute('aColor', new T.BufferAttribute(new Float32Array(count * 3), 3));
  haloGeo.setAttribute('aCore', new T.BufferAttribute(new Float32Array(count * 3), 3));
  const haloMat = new T.ShaderMaterial({
    name: 'rope_light_halo',
    uniforms: {
      uTime, uWind, uLevel, uTwinkle,
      uSize: { value: 0.5 }, uPixelScale: { value: 800 },
    },
    vertexShader: `
      uniform float uTime, uLevel, uSize, uPixelScale, uTwinkle;
      uniform vec2 uWind;
      attribute float aSway, aBright, aTwinklePhase, aTwinkleRate;
      attribute vec3 aColor, aCore;
      varying float vGlow;
      varying vec3 vColor, vCore;
      void main() {
        vec3 p = position;
        p.x += uWind.x * sin(uTime * 1.25 + aSway) * 0.03;
        p.z += uWind.y * sin(uTime * 0.97 + aSway * 1.7) * 0.03;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uSize * uPixelScale / max(1.0, -mv.z) * (0.8 + 0.2 * aBright), 3.0, 40.0);
        float tw = 1.0 + uTwinkle * 0.12 * sin(uTime * aTwinkleRate + aTwinklePhase);
        vGlow = aBright * uLevel * tw;
        vColor = aColor; vCore = aCore;
      }
    `,
    // Additive blending already multiplies by alpha; putting the falloff in
    // rgb as well squared it and left the halos almost invisible.
    fragmentShader: `
      varying float vGlow;
      varying vec3 vColor, vCore;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float falloff = pow(max(0.0, 1.0 - r), 1.6);
        float core = pow(max(0.0, 1.0 - r), 4.0);
        float a = falloff * vGlow;
        if (a <= 0.001) discard;
        vec3 col = mix(vColor, vCore, core) * (1.0 + 0.6 * core);
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false,
  });
  const halos = new T.Points(haloGeo, haloMat);
  halos.name = 'rope_light_halos';
  halos.frustumCulled = false;
  group.add(halos);

  // Reflections: one mesh of four-vertex quads, one per water bulb, each
  // carrying the colour of the bulb it mirrors.
  const reflCount = plan.reflections?.length ?? 0;
  const reflPos = new Float32Array(reflCount * 4 * 3);
  const reflCorner = new Float32Array(reflCount * 4 * 2);
  const reflSeed = new Float32Array(reflCount * 4);
  const reflBright = new Float32Array(reflCount * 4);
  const reflHeight = new Float32Array(reflCount * 4);
  const reflColor = new Float32Array(reflCount * 4 * 3);
  const reflTwinklePhase = new Float32Array(reflCount * 4);
  const reflTwinkleRate = new Float32Array(reflCount * 4);
  const reflIndex = new Uint32Array(reflCount * 6);
  const corners = [[-0.5, 0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, -0.5]];
  for (let i = 0; i < reflCount; i += 1) {
    const r = plan.reflections[i], seed = hash(i + 4271) * Math.PI * 2, bright = 0.8 + 0.4 * hash(i + 7723);
    const bi = r.bulb ?? 0;
    for (let c = 0; c < 4; c += 1) {
      const v = i * 4 + c;
      reflPos.set(r.position, v * 3);
      reflCorner.set(corners[c], v * 2);
      reflSeed[v] = seed;
      reflBright[v] = bright;
      reflHeight[v] = r.height;
      reflTwinklePhase[v] = twinklePhase[bi];
      reflTwinkleRate[v] = twinkleRate[bi];
    }
    const o = i * 4, k = i * 6;
    reflIndex.set([o, o + 2, o + 1, o + 1, o + 2, o + 3], k);
  }
  const reflGeo = new T.BufferGeometry();
  reflGeo.setAttribute('position', new T.BufferAttribute(reflPos, 3));
  reflGeo.setAttribute('aCorner', new T.BufferAttribute(reflCorner, 2));
  reflGeo.setAttribute('aSeed', new T.BufferAttribute(reflSeed, 1));
  reflGeo.setAttribute('aBright', new T.BufferAttribute(reflBright, 1));
  reflGeo.setAttribute('aHeight', new T.BufferAttribute(reflHeight, 1));
  reflGeo.setAttribute('aColor', new T.BufferAttribute(reflColor, 3));
  reflGeo.setAttribute('aTwinklePhase', new T.BufferAttribute(reflTwinklePhase, 1));
  reflGeo.setAttribute('aTwinkleRate', new T.BufferAttribute(reflTwinkleRate, 1));
  reflGeo.setIndex(new T.BufferAttribute(reflIndex, 1));
  const reflMat = new T.ShaderMaterial({
    name: 'rope_light_reflections',
    uniforms: { uTime, uWind, uLevel, uTwinkle },
    vertexShader: `
      uniform float uTime, uLevel, uTwinkle;
      uniform vec2 uWind;
      attribute vec2 aCorner;
      attribute float aSeed, aBright, aHeight, aTwinklePhase, aTwinkleRate;
      attribute vec3 aColor;
      varying vec2 vCorner;
      varying float vGlow;
      varying vec3 vColor;
      void main() {
        vec3 p = position;
        p.y += 0.03; // a hair above the mean surface so the depth test keeps it
        p.x += uWind.x * sin(uTime * 1.25 + aSeed) * 0.03;
        p.z += uWind.y * sin(uTime * 0.97 + aSeed * 1.7) * 0.03;
        vec3 toEye = normalize(cameraPosition - p);
        float slope = clamp(abs(toEye.y), 0.06, 1.0);
        float graze = 1.0 - slope;
        float spread = clamp(1.0 / slope, 1.0, 8.0);
        float shimmer = 0.9 + 0.1 * sin(uTime * 2.1 + aSeed * 1.3);
        float len = (0.3 + 0.4 * clamp(aHeight, 0.0, 3.0)) * spread * shimmer;
        float wid = 0.1 + 0.04 * sin(uTime * 1.6 + aSeed);
        vec2 delta = cameraPosition.xz - p.xz;
        vec2 toward = delta / max(length(delta), 0.001);
        vec2 side = vec2(-toward.y, toward.x);
        float down = 0.5 - aCorner.y;
        p.xz += toward * (down * len);
        p.xz += side * (aCorner.x * wid * (0.7 + 0.6 * down));
        p.xz += side * (sin(uTime * 1.8 + aSeed + down * 3.5) * 0.02 * down);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        vCorner = aCorner;
        vColor = aColor;
        float tw = 1.0 + uTwinkle * 0.12 * sin(uTime * aTwinkleRate + aTwinklePhase);
        vGlow = aBright * uLevel * tw * (0.6 + 0.4 * graze);
      }
    `,
    fragmentShader: `
      varying vec2 vCorner;
      varying float vGlow;
      varying vec3 vColor;
      void main() {
        float down = 0.5 - vCorner.y;
        float across = abs(vCorner.x) * 2.0;
        float a = pow(max(0.0, 1.0 - across), 2.0) * pow(max(0.0, 1.0 - down), 1.6) * vGlow;
        if (a <= 0.001) discard;
        vec3 col = mix(mix(vColor, vec3(1.0), 0.3), vColor, clamp(down * 1.3, 0.0, 1.0)); // the bulb's own colour, a little paler where it meets the bulb
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true, depthWrite: false, depthTest: true, blending: T.AdditiveBlending, fog: false, side: T.DoubleSide,
  });
  const reflections = new T.Mesh(reflGeo, reflMat);
  reflections.name = 'rope_light_reflections';
  reflections.frustumCulled = false;
  reflections.renderOrder = 2; // after the water surface it lies on
  group.add(reflections);

  // One additive light pool for both the village ring and the wrapped trees.
  // Each vertex's colour is the weighted mean of the bulbs that light it; the
  // weights and the falloff are precomputed in the plan so palette changes are
  // a cheap CPU recolour, not a rebuild.
  const glowData = plan.glow ?? { position: new Float32Array(0), index: new Uint32Array(0), influence: new Uint32Array(0), weights: new Float32Array(0), counts: new Uint16Array(0), sums: new Float32Array(0), edge: new Float32Array(0) };
  const glowVerts = glowData.position.length / 3;
  const glowColor = new Float32Array(glowVerts * 3);
  const glowGeo = new T.BufferGeometry();
  glowGeo.setAttribute('position', new T.BufferAttribute(glowData.position, 3));
  glowGeo.setAttribute('aGlowColor', new T.BufferAttribute(glowColor, 3));
  glowGeo.setIndex(new T.BufferAttribute(glowData.index, 1));
  const glowMat = new T.ShaderMaterial({
    name: 'rope_light_ground_glow',
    uniforms: { uLevel },
    vertexShader: `
      attribute vec3 aGlowColor;
      varying vec3 vColor;
      void main() { vColor = aGlowColor; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
      uniform float uLevel;
      varying vec3 vColor;
      // Light falls on the ground: dst * (1 + light), so grass stays grass and is only brightened and tinted.
      void main() { gl_FragColor = vec4(vColor * uLevel * 13.0, 1.0); }
    `,
    transparent: true, depthWrite: false, depthTest: true, blending: T.CustomBlending, blendEquation: T.AddEquation,
    blendSrc: T.DstColorFactor, blendDst: T.OneFactor, fog: false,
    side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const glow = new T.Mesh(glowGeo, glowMat);
  glow.name = 'rope_light_ground_glow';
  glow.frustumCulled = false;
  glow.renderOrder = 1;
  group.add(glow);

  // Palette state. `bulbColours` holds the current tint per bulb in linear RGB
  // and is the single source for halos, reflections and the ground pool.
  const bulbColours = new Float32Array(count * 3);
  const tmp = new T.Color();
  let paletteName = 'christmas';

  function recomputeGlow() {
    const array = glowGeo.attributes.aGlowColor.array;
    // At most ~30% of a bulb's colour even under the densest bulbs; a quarter
    // warm keeps a C9 mix from averaging to white. The edge weight is exactly
    // zero on the mesh border, so a pool fades out instead of ending in a line.
    const warmMix = paletteName === 'christmas' ? 0.25 : 0;
    let off = 0;
    for (let v = 0; v < glowVerts; v += 1) {
      const countV = glowData.counts[v], sum = glowData.sums[v], edge = glowData.edge[v];
      if (sum > 0 && edge > 0) {
        let r = 0, g = 0, b = 0;
        for (let k = 0; k < countV; k += 1, off += 1) {
          const i = glowData.influence[off], w = glowData.weights[off];
          r += w * bulbColours[i * 3]; g += w * bulbColours[i * 3 + 1]; b += w * bulbColours[i * 3 + 2];
        }
        const level = 0.3 * Math.pow(clamp(sum / 0.6, 0, 1), 0.6) * edge;
        array[v * 3] = ((r / sum) * (1 - warmMix) + WARM_TINT.r * warmMix) * level;
        array[v * 3 + 1] = ((g / sum) * (1 - warmMix) + WARM_TINT.g * warmMix) * level;
        array[v * 3 + 2] = ((b / sum) * (1 - warmMix) + WARM_TINT.b * warmMix) * level;
      } else {
        off += countV;
        array[v * 3] = array[v * 3 + 1] = array[v * 3 + 2] = 0;
      }
    }
    glowGeo.attributes.aGlowColor.needsUpdate = true;
  }

  function setPalette(name) {
    paletteName = PALETTES[name] ? name : 'christmas';
    const pal = PALETTES[paletteName];
    const seq = pal.sequence.map(hex => new T.Color(hex));
    const base = new T.Color(pal.sequence[0]);
    const haloWarm = new T.Color(HALO_WARM), coreWarm = new T.Color(CORE_WARM);
    uTwinkle.value = pal.twinkle ? 1 : 0;
    const hc = haloGeo.attributes.aColor.array, hcore = haloGeo.attributes.aCore.array;
    for (let i = 0; i < count; i += 1) {
      const tint = pal.tint ? seq[plan.bulbSlots?.[i] ?? 0] : WHITE;
      tmp.copy(tint).multiplyScalar(bright[i]);
      bulbMesh.setColorAt(i, tmp);
      const glowTint = pal.tint ? tint : haloWarm;
      bulbColours[i * 3] = glowTint.r; bulbColours[i * 3 + 1] = glowTint.g; bulbColours[i * 3 + 2] = glowTint.b;
      const coreTint = pal.tint ? tint.clone().lerp(WHITE, 0.3) : coreWarm; // a lit colour, not a white centre
      hc[i * 3] = glowTint.r; hc[i * 3 + 1] = glowTint.g; hc[i * 3 + 2] = glowTint.b;
      hcore[i * 3] = coreTint.r; hcore[i * 3 + 1] = coreTint.g; hcore[i * 3 + 2] = coreTint.b;
    }
    if (bulbMesh.instanceColor) bulbMesh.instanceColor.needsUpdate = true;
    haloGeo.attributes.aColor.needsUpdate = true;
    haloGeo.attributes.aCore.needsUpdate = true;
    for (let i = 0; i < reflCount; i += 1) {
      const tint = pal.tint ? (() => { const bi = plan.reflections[i].bulb ?? 0; const s = seq[plan.bulbSlots?.[bi] ?? 0]; return s; })() : base;
      for (let c = 0; c < 4; c += 1) {
        const v = (i * 4 + c) * 3;
        reflColor[v] = tint.r; reflColor[v + 1] = tint.g; reflColor[v + 2] = tint.b;
      }
    }
    reflGeo.attributes.aColor.needsUpdate = true;
    recomputeGlow();
  }

  function glowColour() { return (paletteName === 'warm' ? GLOW_WARM : GLOW_CHRISTMAS).slice(); }

  function setLevel(v) {
    const level = clamp(Number.isFinite(v) ? v : 0, 0, 1);
    group.visible = level > 0;
    glow.visible = level > 0;
    uLevel.value = level;
    bulbMat.opacity = level;
  }
  function update(timeSeconds, windVec2) {
    const t = Number.isFinite(timeSeconds) ? timeSeconds : (style?.time?.value ?? 0);
    let wx = 0, wy = 0;
    if (Array.isArray(windVec2)) { wx = windVec2[0] ?? 0; wy = windVec2[1] ?? 0; }
    else if (windVec2 && typeof windVec2 === 'object') { wx = windVec2.x ?? 0; wy = windVec2.y ?? windVec2.z ?? 0; }
    else { const w = style?.wind?.value; wx = w?.x ?? 0; wy = w?.y ?? 0; }
    uTime.value = t;
    uWind.value.set(clamp(wx, -2, 2), clamp(wy, -2, 2));
  }
  function dispose() {
    group.removeFromParent();
    postGeo.dispose(); postMat.dispose();
    cableGeo.dispose(); cableMat.dispose();
    bulbGeo.dispose(); bulbMat.dispose();
    haloGeo.dispose(); haloMat.dispose();
    reflGeo.dispose(); reflMat.dispose();
    glowGeo.dispose(); glowMat.dispose();
  }
  setPalette(palette);
  setLevel(1);
  return {
    group, setLevel, update, dispose, setPalette, glowColour,
    get palette() { return paletteName; },
    bulbs: plan.bulbs,
    stats: { ...plan.stats, drawCalls: 6 },
    cable: cableLines, postMesh, bulbMesh, halos, reflections, glow,
  };
}
