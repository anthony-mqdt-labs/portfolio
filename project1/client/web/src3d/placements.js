/** The placement record, turned into instances that draw.
 *
 * 17,283 instances across 13 kinds, and one kind is 17,208 redwoods of 766,000
 * source triangles each — 13.2 **billion** triangles. Drawn the obvious way,
 * one `Group` per instance, that is 68,832 draw calls and nothing renders. So
 * this module groups by named part, merges each part's primitives into one
 * geometry with `mergePrimitives`, and drives each group with a single
 * `InstancedMesh`.
 *
 * The core's transforms and named parts are retained. The forest is spatially
 * batched by forest.js with one source-envelope stylization at every distance.
 * Visibility is ordinary conservative frustum culling, with no radius cutoff.
 *
 * ## The two instances that are not placed
 *
 * The river and the lake are tagged `world_space` and their meshes already
 * stand in the world. They are excluded here and drawn by `terrain.js`, because
 * applying their own `position_m` would float them at twice the surface height.
 */

import { Box3, BoxGeometry, Color, Group, InstancedMesh, Float32BufferAttribute, Matrix4 } from "../vendor/three.module.min.js";
import { mergePrimitives } from "./glb.js";
import { instanceMatrix } from "./world.js";
import {villageBarkMaterial} from "./tree-material.js";
import { toonMaterial } from "./style.js";

/** The instances of `placement.json`, grouped by the asset they name. */
export function groupByAsset(placement) {
  const byAsset = new Map();
  for (const instance of placement.instances ?? []) {
    if (!instance.asset) continue;
    if (!byAsset.has(instance.asset)) byAsset.set(instance.asset, []);
    byAsset.get(instance.asset).push(instance);
  }
  return byAsset;
}

/** An instance the core says already stands in the world, transformed by nothing. */
export const isWorldSpace = (instance) => (instance.tags ?? []).includes("world_space");

/** The named parts an asset carries, each with its own cumulative matrix. */
export function partsOf(asset) {
  const byPart = new Map();
  for (const primitive of asset.primitives) {
    const name = primitive.part ?? "part";
    if (!byPart.has(name)) byPart.set(name, []);
    byPart.get(name).push(primitive);
  }
  for (const [name, primitives] of byPart) {
    // Every primitive of a part shares the part's node, so it shares the node's
    // matrix. Checked rather than assumed: two matrices under one part name
    // would billow the geometry and look like weather.
    const first = primitives[0].local;
    for (const primitive of primitives.slice(1)) {
      for (let i = 0; i < 16; i += 1) {
        if (Math.abs(primitive.local.elements[i] - first.elements[i]) > 1e-6) {
          throw new Error(`${name}: two primitives under one named part carry different local matrices`);
        }
      }
    }
  }
  return byPart;
}

const HEAVY_TRIANGLES = 50000;

/** The matrices that place every instance of one part. */
export function instanceMatrices(instances, local) {
  return instances.map((instance) => instanceMatrix(instance.position_m, instance.yaw_deg, instance.scale, local, isWorldSpace(instance)));
}

/**
 * Every placement, as one instanced mesh per (asset, part, alpha kind).
 *
 * `options.ground` is a `GroundSampler`. It is used only to **check** the
 * core's placement against the core's own terrain, never to move anything: if
 * the published ground height disagrees with the published raster, that is a
 * finding a second client is exactly for, and it is counted rather than
 * smoothed away.
 */
export function buildPlacements(placement, assets, options = {}) {
  const group = new Group();
  group.name = "placements";
  const stats = {
    kinds: [],
    instances: 0,
    drawCalls: 0,
    sourceTriangles: 0,
    parts: 0,
    worldSpaceSkipped: 0,
    groundChecked: 0,
    groundMismatched: 0,
    groundMismatch_worst_m: 0,
    groundZDisagrees: 0,
  };
  for (const [assetPath, instances] of [...groupByAsset(placement).entries()].sort()) {
    // Forest instances have their own spatial batches. Drawing them here too
    // would duplicate every tree with full needle geometry.
    if (assetPath.startsWith("redwood/")) continue;
    let asset = assets[assetPath];
    if (!asset) throw new Error(`placement.json names ${assetPath} and no GLB was loaded for it`);
    if(options.crownAssets?.has(assetPath)&&assetPath.startsWith('arboreal/')){
      // Keep buildings in their original toon/glass path. The tree body now
      // shares the current redwood surface and actual scenery-map reception.
      const boles=asset.primitives.filter(p=>p.materialName==='redwood_bark');
      for(const [partName,primitives]of partsOf({primitives:boles})){
        const placed=instances.filter(i=>!isWorldSpace(i)&&(i.parts??[]).some(p=>p.mesh===partName));
        if(!placed.length)continue;
        const merged=mergePrimitives(primitives,'opaque'),geometry=merged.geometry;merged.material.dispose();
        const count=geometry.attributes.position.count;
        if(!geometry.attributes.uv)geometry.setAttribute('uv',new Float32BufferAttribute(new Float32Array(count*2),2));
        geometry.setAttribute('leafKind',new Float32BufferAttribute(new Float32Array(count),1));
        geometry.setAttribute('canopyAO',new Float32BufferAttribute(new Float32Array(count).fill(1),1));
        const mesh=new InstancedMesh(geometry,villageBarkMaterial(),placed.length);mesh.name=`${assetPath}#${partName}:bark`;
        placed.forEach((i,k)=>mesh.setMatrixAt(k,instanceMatrix(i.position_m,i.yaw_deg,i.scale,primitives[0].local)));
        mesh.instanceMatrix.needsUpdate=true;mesh.castShadow=mesh.receiveShadow=true;mesh.matrixAutoUpdate=false;group.add(mesh);
        stats.drawCalls++;stats.sourceTriangles+=merged.triangles*placed.length;
      }
      asset={...asset,primitives:asset.primitives.filter(p=>!/foliage|branch_bark/.test(p.materialName)&&p.materialName!=='redwood_bark')};
    }
    for (const [partName, primitives] of partsOf(asset)) {
      const askedFor = instances.filter((instance) => (instance.parts ?? []).some((part) => part.mesh === partName));
      const placed = askedFor.filter((instance) => !isWorldSpace(instance));
      stats.worldSpaceSkipped += askedFor.length - placed.length;
      if (!placed.length) continue;
      const local = primitives[0].local;
      for (const materialKind of ["opaque", "glass"]) {
        const merged = mergePrimitives(primitives, materialKind);
        if (!merged) continue;
        // `options.tileM`: a heavy part that stands all over the valley (the blimps' hulls, 28k triangles each) is cut into
        // squares the renderer can cull; whole, all of it was drawn in every view. Light parts are not worth the extra draws,
        // and the rotors among them turn, so their bounds, which are taken once, must span them all.
        const squares = options.tileM && materialKind === "opaque" && placed.length > 1 && merged.triangles * placed.length > HEAVY_TRIANGLES
          ? Object.values(Object.groupBy(placed, (i) => i.position_m.slice(0, 2).map((v) => Math.floor(v / options.tileM)).join())) : [placed];
        for (const placed of squares) {
        const mesh = new InstancedMesh(merged.geometry, merged.material, placed.length);
        mesh.name = `${assetPath}#${partName}:${materialKind}`;
        // The instances this mesh draws, in slot order, so a caller that
        // animates one part — a rotor, a turbine blade — can find its own slot
        // without re-deriving this filter, which would drift the moment the
        // order here changed. Placement data is already retained; this is a
        // reference, not a copy.
        mesh.userData.instances = placed;
        for (let i = 0; i < placed.length; i += 1) {
          mesh.setMatrixAt(i, instanceMatrix(placed[i].position_m, placed[i].yaw_deg, placed[i].scale, local));
        }
        mesh.instanceMatrix.needsUpdate = true;
        mesh.castShadow = materialKind === "opaque";
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        group.add(mesh);
        stats.drawCalls += 1;
        stats.sourceTriangles += merged.triangles * placed.length;
        }
      }
      stats.parts += 1;
      stats.instances += placed.length;
      stats.kinds.push({ kind: askedFor[0].kind, asset: assetPath, part: partName, count: placed.length });
      if (options.ground) {
        for (const instance of placed) {
          if (instance.ground_z_m === null || instance.ground_z_m === undefined) continue;
          stats.groundChecked += 1;
          if (Math.abs(instance.ground_z_m - instance.position_m[2]) > 1e-6) stats.groundZDisagrees += 1;
          const ground = options.ground.height(instance.position_m[0], instance.position_m[1]);
          if (ground === null) continue;
          const difference = Math.abs(ground - instance.ground_z_m);
          if (difference > 0.05) {
            stats.groundMismatched += 1;
            stats.groundMismatch_worst_m = Math.max(stats.groundMismatch_worst_m, difference);
          }
        }
      }
    }
  }
  // The plinths meet the ground, so they belong to the world build, the one
  // caller that passes the ground. Bare builds compare dwelling meshes
  // one-for-one and stay as they were.
  if (options.ground) {
    const foundations = buildFoundations(placement, assets);
    if (foundations) {
      group.add(foundations);
      stats.drawCalls += 1;
      stats.foundations = foundations.count;
    }
  }
  group.userData = stats;
  return { group, stats };
}

/* The foundation under every raised home, so no house floats on a slope.
 *
 * The core (`shared/placement/derive.py` `_level_homes`) seats each homestead
 * and dome on a level floor at the highest of five footprint ground samples,
 * and writes the drop to the lowest as `foundation_m`. This draws one stone
 * plinth per such instance: the model's own x/z bounds turned by its yaw, top
 * 2 cm under the floor, bottom `foundation_m + 0.4` m under it so it is buried
 * on the downhill side. All plinths are one `InstancedMesh`: one draw call.
 */

export const PLINTH_TOP_M = 0.02;
export const PLINTH_BURY_M = 0.4;
// The houses' own `village_stone` / `homestead_stone` base colour, so the GLB's
// shallow plinth and this one read as a single block.
const STONE = [0.27, 0.25, 0.202];

/** An asset's x/z footprint in model space, over every primitive at its node. */
export function footprintOf(asset) {
  const box = new Box3();
  for (const p of asset.primitives) {
    if (!p.geometry.boundingBox) p.geometry.computeBoundingBox();
    box.union(p.geometry.boundingBox.clone().applyMatrix4(p.local));
  }
  return box;
}

/** The plinth's local matrix: a unit box stretched to the footprint and depth. */
export function plinthLocal(box, foundationM, verticalScale = 1) {
  const top = -PLINTH_TOP_M / verticalScale, bottom = -(foundationM + PLINTH_BURY_M) / verticalScale;
  return new Matrix4()
    .makeTranslation((box.min.x + box.max.x) / 2, (top + bottom) / 2, (box.min.z + box.max.z) / 2)
    .scale({ x: box.max.x - box.min.x, y: top - bottom, z: box.max.z - box.min.z });
}

/** One instanced mesh of plinths for every raised instance, or null if none is raised. */
export function buildFoundations(placement, assets) {
  const raised = (placement.instances ?? []).filter((i) => i.foundation_m && assets[i.asset]);
  if (!raised.length) return null;
  const boxes = new Map();
  const material = toonMaterial({ name: "foundation_stone", color: new Color(...STONE) });
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), material, raised.length);
  mesh.name = "foundations";
  mesh.userData.instances = raised;
  raised.forEach((i, k) => {
    if (!boxes.has(i.asset)) boxes.set(i.asset, footprintOf(assets[i.asset]));
    const local = plinthLocal(boxes.get(i.asset), i.foundation_m, i.scale?.[2] ?? 1);
    mesh.setMatrixAt(k, instanceMatrix(i.position_m, i.yaw_deg, i.scale, local));
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

export { buildStylizedForest as buildForest } from "./forest.js";
