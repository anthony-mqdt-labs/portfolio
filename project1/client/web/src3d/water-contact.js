/** Everything that touches the water, once per frame, for whoever draws or voices it.
 *
 * Sources report points (a paw, a wingtip, a duck's breast) and one-off splashes (a frog plopping in, a fish
 * leaping). Each point is followed by id across frames, so the collector says what is happening to it:
 *   entry  it has just broken the surface; `impact` is its speed into the water (m/s)
 *   trace  it is moving through the surface; `speed` is its speed along it (m/s)
 *   exit   it has just left
 *   splash a one-off disturbance with a `strength` (0 to 1)
 * Positions are world metres (x east, y north, z up), as `waterAt(x, y)` takes them; each contact sits on the
 * water's surface at (x, y). Nothing here draws or plays anything.
 */
import * as T from '../vendor/three.module.min.js';

export function createWaterContacts(waterAt) {
  const tracked = new Map(), seen = new Set();
  let contacts = [], dt = 1 / 60;
  return {
    /** Start a frame: `step` seconds since the last. */
    begin(step) { dt = Math.max(1e-3, step); contacts = []; seen.clear(); },
    /** A point that may touch the water: world metres, its radius, how deep it can be and still cut the surface
     * (a paw's leg, a wing's cell), and a kind for whoever voices it. */
    point(id, x, y, z, { radius = .05, reach = .6, kind = 'paw', weight = 1 } = {}) {
      seen.add(id);
      const was = tracked.get(id), water = waterAt(x, y);
      const vx = was ? (x - was.x) / dt : 0, vy = was ? (y - was.y) / dt : 0, vz = was ? (z - was.z) / dt : 0;
      const wet = !!water && z - radius < water.surface_z && z > water.surface_z - reach;
      tracked.set(id, { x, y, z, wet, kind });
      if (wet) {
        const speed = Math.hypot(vx, vy);
        contacts.push({ id, kind, phase: was?.wet ? 'trace' : 'entry', x, y, z: water.surface_z, r: radius, vx, vy, speed,
          impact: was?.wet ? 0 : Math.max(0, -vz), weight });
      } else if (was?.wet) {
        contacts.push({ id, kind, phase: 'exit', x, y, z: water?.surface_z ?? z, r: radius, vx, vy, speed: Math.hypot(vx, vy), impact: Math.max(0, vz), weight });
      }
    },
    /** A one-off disturbance: a plop, a leap, a dabble. */
    splash(x, y, z, { radius = .3, strength = .5, kind = 'splash' } = {}) {
      contacts.push({ id: null, kind, phase: 'splash', x, y, z, r: radius, vx: 0, vy: 0, speed: 0, impact: strength * 3, strength, weight: 1 });
    },
    /** End a frame: points not reported this frame have left the water (or the world). */
    end() {
      for (const [id, was] of tracked) if (!seen.has(id)) {
        if (was.wet) contacts.push({ id, kind: was.kind, phase: 'exit', x: was.x, y: was.y, z: was.z, r: .05, vx: 0, vy: 0, speed: 0, impact: 0, weight: 1 });
        tracked.delete(id);
      }
      return contacts;
    },
    get contacts() { return contacts; },
  };
}

/** The cat's four paws: the tips of the forearms and the heels. Reports them while `active`. */
export function pawSource(model) {
  const bone = name => model.getObjectByName(name);
  const paws = ['L', 'R'].flatMap(side => [
    { id: 'paw.front.' + side, bone: bone('forearm.' + side), along: true },
    { id: 'paw.hind.' + side, bone: bone('heel.' + side), along: false },
  ]).filter(p => p.bone);
  const at = new T.Vector3();
  return {
    report(contacts, scale = 1) {
      model.updateWorldMatrix(true, true);
      for (const p of paws) {
        at.set(0, p.along ? p.bone.position.length() : 0, 0).applyMatrix4(p.bone.matrixWorld);
        contacts.point(p.id, at.x, -at.z, at.y, { radius: .05 * scale, reach: .7 * scale, kind: 'paw' });
      }
    },
  };
}

/** A wing (or any mesh) as a few of its own vertices: `count` spread tip to tip along its lowest edge, found once
 * from the rest pose and read back from the live (cloth-deformed) positions each frame. */
export function meshSource(mesh, id, { count = 9, radius = .12, reach = 1.2, kind = 'wing' } = {}) {
  const position = mesh.geometry.attributes.position, box = new T.Box3().setFromBufferAttribute(position);
  const picks = [];
  for (let k = 0; k < count; k++) {
    const want = box.min.x + (box.max.x - box.min.x) * (k / (count - 1));
    let best = -1, score = Infinity;
    for (let i = 0; i < position.count; i++) {
      const s = Math.abs(position.getX(i) - want) * 4 + (position.getY(i) - box.min.y);
      if (s < score) { score = s; best = i; }
    }
    picks.push(best);
  }
  const at = new T.Vector3();
  return {
    report(contacts) {
      for (let o = mesh; o; o = o.parent) if (!o.visible) return;  // hidden here or by any parent (a parked rig)
      if (!mesh.parent) return;
      mesh.updateWorldMatrix(true, false);
      picks.forEach((i, k) => {
        at.fromBufferAttribute(mesh.geometry.attributes.position, i).applyMatrix4(mesh.matrixWorld);
        contacts.point(`${id}.${k}`, at.x, -at.z, at.y, { radius, reach, kind });
      });
    },
  };
}
