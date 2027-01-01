import {bakeRockDetail} from './rock-bake.js';
import {createFirstPersonFlight} from './first-person-flight.js';
import {forestSpacing} from '../../../shared/activities/forest-spacing.js';
import {createParaGuide} from './para-guide.js';
import {createParakitePractice} from './parakite-practice.js';
import {createParakiteTour} from './parakite-tour.js';
import {createParaSignals} from './para-signals.js';
import {createParaPass} from './para-pass.js';
import {createParaStreaks} from './para-streaks.js';
import {treePlayFocus} from './tree-surface.js';
import {createPlayerVisibility} from './player-visibility.js';
import {gamePad,menuPad,pausePad} from './pad.js';
import {pausePlay,playNow} from './play-clock.js';
import {createCaptions} from './captions.js';
import {createSettings,motionOf,still} from './settings.js';
import {stepScenicCourse} from '../../../shared/activities/scenic-course.js';
import {createRiverGranite} from '../../../shared/activities/river-surface.js';
import {buildRiverGranite} from './river-granite.js';
import {createAirCues,createMeadowAir} from './air-cues.js';
import {createWindVision} from './wind-vision.js';
import {packMeadowStands,meadowDrynessAt,waterFieldSampler} from './meadow-shading.js';
import {chooseStoneSites,stoneSite,stoneClearing,seepScore,seepSite,deadfallSite,screeScore,screeFan,outcropScore,outcropSite,logClearing,talusAt,talusApron} from './moraine.js';
import {traceRill,rillClearing,rillBanks,rillWaterAt,buildRills} from './rills.js';
import {chooseRoutes,routeHolds,routeStones,holdFinder,boulderRun,rockTops,LINKED_ROUTES,linkStones} from './climb-routes.js';
import {ledgePlants,logFerns,buildMountainPlants} from './mountain-plants.js';
/** Browser composition only: the core remains the source of the world. */
import * as T from '../vendor/three.module.min.js';
import { createOrbitControls } from './controls.js';
import {buildStreamingTerrain,buildBlockTerrain} from './terrain-lod.js';
import {buildGeology} from './geology.js';
import {setMountainMap,mountainMapStats} from './granite-shading.js';
import {createGeologySampler,applyGeologyTerrain} from '../../../shared/geometry/granite/surface.js';
import { buildHorizonRange, buildWater } from './terrain.js';
import { buildPlacements, buildForest } from './placements.js';
import {buildFalls} from './falls.js';
import {createMirror} from './mirror.js';
import {createReflections,createMovers,loadProbes,PROBE_FILE,MOVERS_LAYER,DEPTH_LAYER} from './reflections.js';
import {createUnderwater} from './underwater.js';
import { buildTreeGroundShadows } from './forest.js';
import {instanceMatrix,toScene} from './world.js';
import {openingShot,along,createOpeningFlight} from './opening-shot.js';
import {launchFlight} from '../../../shared/activities/flight.js';
import {setTreeLighting} from './tree-surface.js';
import {createDistantTreeShadows,updateTreeSunShadow,bindTreeSunShadow,setTreeShadowFocus,setNearTreeShadows,SCENERY_SHADOW_SPAN,SCENERY_SHADOW_RESOLUTION} from './tree-shadows.js';
import {createRidgeCull} from './ridge-cull.js';
import {buildForestField,forestField} from './forest-field.js';
import {buildForestFloor} from './forest-floor.js';
import {buildAdoptedRedwoods,releaseCrownSources} from './redwood-rendering.js';
import { GroundSampler, HeightGrid, decodeGroundCover,mergeGroundCover,coverAmount,landscapeHeightGrid } from './heights.js';
import { buildCloseMeadow, meadowViewFocus } from './groundcover.js';
import { buildCornLilies } from './wet-meadow.js';
import {buildGrassCanopy} from './grass-canopy.js';
import {buildRopeSwings,gorgeCrossing,createRopeCues} from './rope-swings.js';
import { parseGLB, applyImageBytes, mergePrimitives } from './glb.js';
import { makeSky, style } from './style.js';
import { createCloudPass } from './clouds.js';
import { createCloudOrb } from './cloud-orb.js';
import {createActorShadows,snappedShadowAnchor} from './actor-shadow.js';
import { createResolutionGovernor, createQualityGate } from './flight-quality.js';
import {createFramePacer,WEB_FPS,WEB_FRAME_MS} from './frame-pacing.js';
import { createFlightRig } from './flight-rig.js';
import { createNavigation } from './navigation.js';
import {createSalvageLayer} from './salvage.js';
import { createCharacter } from './character.js';
import { createFolkLayer } from './folk.js';
import { createBuddyLayer } from './buddy.js';
import { createGhostRace, loadRace } from './ghost-race.js';
import { createNeighbours } from './neighbours.js';
import { festivalOpen } from '../../../shared/story/festival.js';
import { storyFacts } from '../../../shared/story/state.js';
import { createToyEffects } from './toy-effects.js';
import { createRunLog, watchPage } from './run-log.js';
import { createTalkScene } from './talk-scene.js';
import { meowSpan } from './acting.js';
import { createTagPresentation } from './tag-presentation.js';
import { act, place } from './tag-moves.js';
import { createOrganoid } from './organoid-material.js';
import { stageOrganoid } from './organoid-encounter.js';
import { stageOrganoidTutor } from './organoid-tutor.js';
import { createBoltzmanGuide } from './boltzman-guide.js';
import { createGondolaLayer } from './gondola.js';
import { createPlayerUI } from './player-ui.js';
import { buildGondola, deckFloor } from '../../../shared/activities/gondola.js';
import { buildEcology } from './ecology.js';
import { createVisitorWatch } from './insect-visits.js';
import { createPlayProps } from './play-props.js';
import { buildTethers, buildTrails, TRAIL_SURFACE_LIFT } from './details.js';
import { buildGenerators } from './generators.js';
import { createSoundscape, treeSpots } from './audio.js';
import {createFoleyEvents} from './character-foley.js';
import { buildWorldCollision } from './collision.js';
import { sha256, verifyFetched, checkVersion, WORLDMAP_VERSION } from './provenance.js';
import {fetchAssetBytes} from './asset-bytes.js';
import {VERSION} from './version.js';
import { applyTrailRefit, createPathZone, createSnowSampler, createTrailSampler, createSurfaceSampler, createRideHeight } from '../../../shared/activities/ride.js';
import { createTraction, createGrindIndex } from '../../../shared/activities/freeride.js';
import { createFreerideRig } from './freeride-rig.js';
import { createWalkHeight, walkSpawn } from '../../../shared/activities/walk.js';
import { createWaterContacts, pawSource, meshSource } from './water-contact.js';
import { createWaterRipples } from './water-ripples.js';
import { createWaterWaves } from './water-waves.js';
import { createPlungeFx, plungeSize } from './plunge-fx.js';
import { setController, stageFlightGuide, stageOnFoot, command, skipAhead } from '../../../shared/npc/folk.js';
import { wagonDiscs } from '../../../shared/play/contact.js';
import { metGiver } from '../../../shared/story/director.js';
import { savedPlace } from '../../../shared/story/save.js';
import { KEY as SAVE_KEY } from './save.js';
import {createLoadingScreen,warmScene,finishGpu,nextPaint} from './loading.js';
import {buildFrozenFalls} from './frozen-falls.js';
import {createWinter,loadWinter,markSnowCaps,winterLight,GROUND_BOUNCE} from './winter.js';
import {buildIce} from './ice.js';
import {createSkates} from './skates.js';
import {buildFestival} from './festival-decor.js';
import {createFogFlow} from './fog-flow.js';
import {createFogWake} from './fog-wake.js';
import {planRopeLights,buildRopeLights} from './rope-lights.js';
import {JOURNEY,nextHour,courseHour} from './journey-hours.js';
import {createCoursePoints} from './course-points.js';
import {createCatFur} from './cat-fur.js';
import {createFurFrame,keepCode,keepCoverage,markCat} from './cat-fur-frame.js';
import {createFestivalArena} from './festival-arena.js';
import {createFestivalEnding,buildDoorFlowers} from './festival-ending.js';
import {createJournal,showLoadingPage} from './journal.js';
import {readSave} from '../../../shared/story/save.js';

const root = new URL('../../../', import.meta.url);
const observed=new Map();
// Source GLB -> its meshopt-packed copy (viewer.json's `packed`, from tools/pack_meshopt.py).
let packed={};
async function fetchData(path, json = true) {
  path=packed[path]??path;
  const bytes=await fetchAssetBytes(path,root);observed.set(path,sha256(bytes));
  return json ? JSON.parse(new TextDecoder().decode(bytes)) : bytes;
}

export async function main() {
  // The runtime log, kept in this browser (run-log.js): a week of structured events, exported from the save panel.
  const runLog=createRunLog();watchPage(runLog);const settings=createSettings({log:runLog});
  // What the page's own style goes by (scene.html).
  const page=document.documentElement,pageMotion=()=>{page.dataset.motion=motionOf(settings);};settings.drive({motion:pageMotion,reducedMotion:pageMotion,contrast:v=>{page.dataset.contrast=v;},textSize:v=>page.style.setProperty('--text',v/100)});
  // The journal and the title panel both say which release this is, from the first paint.
  for(const id of ['loading-version','version']){const label=document.getElementById(id);if(label)label.textContent=`v${VERSION}`;}
  const loading=createLoadingScreen();
  // Ahead of every scene's own listener: while the menu is open the keys are the menu's.
  let menuKey=null;window.addEventListener('keydown',e=>menuKey?.(e),true);
  // Let the journal paint before any synchronous geometry/renderer work.
  await nextPaint();await nextPaint();
  await document.getElementById('journal-art-image').decode();
  const canvas = document.getElementById('canvas');
  const status = document.getElementById('status');
  const stamp = document.getElementById('stamp');
  let creationError = '';
  canvas.addEventListener('webglcontextcreationerror', e => { creationError = e.statusMessage; });
  let renderer;
  try {
    // No canvas antialias: the scene is drawn into the cloud pass's own multisampled target, and only a full-screen
    // composite reaches the canvas, so a multisampled canvas only cost memory and a resolve.
    renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  } catch (error) {
    throw new Error(`WebGL unavailable: ${creationError || error.message}. Restart the browser and reopen this scene.`);
  }
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.debug.onShaderError=(gl,program,vertex,fragment)=>{console.error('shader compile',gl.getShaderInfoLog(vertex)||'',gl.getShaderInfoLog(fragment)||'',gl.getProgramInfoLog(program)||'');throw new Error('The light could not be prepared on this graphics device. Please try again.');};
  const scene = new T.Scene();
  scene.background = new T.Color('#dcdcc1');
  scene.fog = new T.Fog('#dcdcc1', 2500, 11500);
  const camera = new T.PerspectiveCamera(62, 1, .15, 60000);
  camera.position.set(-1600, 200, -780);
  const controls = createOrbitControls(camera, canvas);
  const renderTargets=[[640,400],[800,500],[960,600],[1024,640],[1152,720],[1280,720],[1280,800],[1366,768],[1440,900],[1680,1050],[1920,1200],[2560,1600]];
  const renderTarget=document.getElementById('render-target'),renderTargetLabel=document.getElementById('render-target-label');
  let pixelRatio = 1,qualityScale=1;
  // Let healthy views refresh up to 60 Hz. Keep the existing visual-quality
  // threshold: missing 60 alone is not a reason to soften the whole scene.
  const resolutionGovernor=createResolutionGovernor({frameBudgetMs:Math.max(WEB_FRAME_MS,1000/30)});
  const qualityGate=createQualityGate(resolutionGovernor);
  const framePacer=createFramePacer();
  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    const [targetWidth,targetHeight]=renderTargets[Number(renderTarget.value)]??renderTargets[8];
    pixelRatio=Math.min(targetWidth/Math.max(1,width),targetHeight/Math.max(1,height));
    renderTargetLabel.value=`${targetWidth} × ${targetHeight}`;
    renderTargetLabel.textContent=renderTargetLabel.value;
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
  }
  window.addEventListener('resize', resize); resize();

  status.textContent = 'Finding our place…';
  loading.phase('Finding our place in the mountains…',0);
  let [manifest, placement, stampData, blockBytes, farBytes, worldmap, habitats] = await Promise.all([
    fetchData('client/web/data/viewer.json'), fetchData('shared/world/out/placement.json'),
    fetchData('shared/world/out/ground_cover.json'), fetchData('client/web/data/heightmap.f32', false),
    fetchData('client/web/data/farfield.f32', false), Promise.all([fetchData('shared/world/worldmap.json'),fetchData('shared/world/trail_refit.json')]).then(([map,refit])=>applyTrailRefit(map,refit)),
    fetchData('shared/ecology/habitats.json'),
  ]);
  observed.delete('client/web/data/viewer.json');  // the manifest cannot list its own hash
  packed=manifest.packed??{};
  const transition=await fetchData('shared/world/out/landscape_transition.json');checkVersion(transition,1,'landscape transition');
  // Life in the water (phase 11): its own file, built after the granite so it never moves the rocks.
  const aquatic=await fetchData('shared/ecology/aquatic.json');checkVersion(aquatic,1,'water life');
  const geologyData=worldmap.mountains.geology?await fetchData(worldmap.mountains.geology):null;
  if(geologyData)checkVersion(geologyData,1,'mountain geology');
  const speedflying=worldmap.activities.speedflying?await fetchData(worldmap.activities.speedflying):null;
  if(speedflying)checkVersion(speedflying,1,'scenic flight courses');
  // Guided parakite courses (S3): Boltzman leads them; each has its own launch in the parakite's site list.
  const guided=await fetchData('shared/activities/guided-courses.json');checkVersion(guided,1,'guided courses');
  placement={...placement,instances:[...placement.instances,...transition.instances]};
  checkVersion(manifest,1,'viewer manifest');checkVersion(worldmap,WORLDMAP_VERSION,'world map');
  const [meadowData,flightConfig,rideConfig,freerideConfig]=await Promise.all([fetchData(worldmap.activities.meadow_life),fetchData(worldmap.activities.flight),fetchData(worldmap.activities.ride),fetchData('shared/activities/freeride.json')]);
  const generatorsConfig=await fetchData(worldmap.activities.generators);checkVersion(generatorsConfig,1,'generator rotors');
  const characterConfig=await fetchData(worldmap.activities.character);
  const cameraPolicy=await fetchData(worldmap.activities.camera??'shared/activities/camera.json');checkVersion(cameraPolicy,1,'camera policy');
  const needsSpacing=Object.values(cameraPolicy.profiles).some(p=>p.follow_spacing_fraction>0)||cameraPolicy.areas.some(a=>a.settings.follow_spacing_fraction>0);
  const cameraSpacing=needsSpacing?forestSpacing(placement.instances):{meanNearestM:0};
  const chargeBytes=await fetchData('client/web/assets/audio/character/charge.wav',false);
  const branchData=await fetchData('shared/geometry/tree-design/branch-graphs.json');checkVersion(branchData,1,'tree branch graph');
  const treePlan=await fetchData('shared/geometry/tree-design/adopted-redwoods.json');checkVersion(treePlan,2,'forest rendering plan');
  checkVersion(characterConfig,1,'playable character');
  const forestCover=await fetchData('shared/world/out/forest_floor.json');checkVersion(forestCover,1,'forest ground cover');
  const litterBytes=await fetchData('client/web/textures/forest-litter-v1.png',false);
  const litterBitmap=await createImageBitmap(new Blob([litterBytes],{type:'image/png'}));
  const forestLitterTexture=new T.Texture(litterBitmap);forestLitterTexture.colorSpace=T.SRGBColorSpace;
  forestLitterTexture.wrapS=forestLitterTexture.wrapT=T.RepeatWrapping;forestLitterTexture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());forestLitterTexture.needsUpdate=true;forestField.litter.value=forestLitterTexture;
  const snowStamp=await fetchData(rideConfig.snow_cover);
  for(const [value,known,label] of [[worldmap,WORLDMAP_VERSION,'world map'],[placement,3,'placements'],[stampData,1,'grass stamp'],[habitats,1,'water habitats'],[meadowData,1,'meadow life'],[flightConfig,3,'flight'],[rideConfig,1,'ski rules'],[freerideConfig,1,'freeride rules'],[snowStamp,1,'snow cover']])checkVersion(value,known,label);
  const sourceBlockGrid = new HeightGrid({ values: new Float32Array(blockBytes), ...manifest.height_grids.block, kind: 'block source' });
  const sourceFarGrid = new HeightGrid({ values: new Float32Array(farBytes), ...manifest.height_grids.far_field, kind: 'far field source' });
  const blockGrid = new HeightGrid({ values: applyGeologyTerrain(sourceBlockGrid.values,manifest.height_grids.block,geologyData?.terrain?.block), ...manifest.height_grids.block, kind: 'block' });
  const farGrid = new HeightGrid({ values: sourceFarGrid.values, ...manifest.height_grids.far_field, kind: 'far field' });
  const geologyHeight=geologyData?createGeologySampler(geologyData):null;
  const riverData=await fetchData('shared/world/out/river_granite.json');
  const riverSurface=createRiverGranite(riverData);
  // The cascade's granite gorge at 2 m (shared/geometry/gorge-granite): the same format, sampler and renderer.
  const gorgeData=await fetchData('shared/world/out/gorge_granite.json');
  const gorgeSurface=createRiverGranite(gorgeData);
  // Each detailed bed replaces the raster where it lies; they do not overlap.
  const detail={height:(x,y)=>riverSurface.height(x,y)??gorgeSurface.height(x,y),granite:(x,y)=>riverSurface.granite(x,y)??gorgeSurface.granite(x,y)};
  const ground = new GroundSampler(blockGrid, farGrid, detail.height, geologyHeight);
  // Far rock detail baked once (rock-bake.js); without it the shader keeps computing the patterns live.
  let rockBake=null;try{const t=performance.now();rockBake=bakeRockDetail(renderer,ground);rockBake.ms=performance.now()-t;}catch(error){console.warn('rock bake skipped:',error.message);}
  status.textContent = 'Opening the meadow…';
  loading.phase('Unpacking the meadow, homes and trees…',1);
  // Bounded parallel loading avoids a serial network waterfall and limits peak
  // parsing memory. Source bytes fall out of scope as each asset is decoded.
  const paths = [...new Set([...placement.instances.map(i => i.asset),...habitats.plantings.map(i=>i.asset),...aquatic.plantings.map(i=>i.asset),'waterside/duck.glb',...meadowData.species.map(i=>i.asset),'waterside/frog.glb','waterside/dragonfly_wings.glb',flightConfig.wing_asset,flightConfig.motor_asset,...Object.values(flightConfig.modes).map(m=>m.wing_asset).filter(Boolean),...Object.values(rideConfig.modes).map(m=>m.asset),freerideConfig.unicycle.asset,freerideConfig.wing.asset])];
  const buddyConfig=await fetchData('shared/npc/buddy.json');checkVersion(buddyConfig,1,'buddy');
  const [buddyBible,buddyStory]=await Promise.all([fetchData(buddyConfig.bible),fetchData(buddyConfig.story)]);checkVersion(buddyBible,1,'kuri bible');checkVersion(buddyStory,1,'kuri story');
  // Kuri's journal: the page on the loading screen is as far as the saved story has come.
  const [journalPages,journalIntro]=await Promise.all([fetchData('shared/story/journal.json'),fetchData('shared/story/intro.json')]);checkVersion(journalPages,1,'journal');
  {const kept=readSave((()=>{try{return localStorage.getItem(SAVE_KEY);}catch{return null;}})(),journalIntro);if(kept.ok)showLoadingPage(journalPages,storyFacts(kept.save.story,'kuri',0));}
  const kuriPages=createJournal(journalPages);
  for(const path of [characterConfig.asset,buddyConfig.asset,...treePlan.stages.map(stage=>stage.asset),...Object.values(treePlan.profiles??{}).flatMap(p=>p.stages.map(s=>s.asset))])if(!paths.includes(path))paths.push(path);
  // Stone sites (moraine.js) place these after loading, so they must be fetched up front.
  for(const path of ['waterside/river_rock.glb','waterside/sedge.glb','waterside/gravel.glb','waterside/reeds.glb','waterside/split_rock.glb','climb/hold.glb','deadfall/fallen_redwood.glb','deadfall/fallen_limb.glb','meadow/flower_cluster_white.glb','meadow/flower_cluster_violet.glb','meadow/flower_cluster_red.glb','meadow/flower_cluster_orange.glb'])if(!paths.includes(path))paths.push(path);
  paths.push(riverData.geometry,gorgeData.geometry);
  const assets = {};
  for(const path of geologyData?.meshes??[])if(!paths.includes(path))paths.push(path);
  const decodedImages=new Map();
  let next = 0,loaded=0;
  const decodeImage=async (bytes, mimeType) => {
    const imageKey=await sha256(bytes);
    if(decodedImages.has(imageKey))return decodedImages.get(imageKey);
    const pending=(async()=>{
      const bitmap = await createImageBitmap(new Blob([bytes], { type: mimeType }), { imageOrientation: 'none' });
      const texture = new T.Texture(bitmap);
      texture.colorSpace = T.SRGBColorSpace; texture.flipY = false; texture.needsUpdate = true;
      texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      return texture;
    })();decodedImages.set(imageKey,pending);return pending;
  };
  async function loadAsset() {
    while (next < paths.length) {
      const path = paths[next++];
      const asset = parseGLB(await fetchData(`shared/geometry/${path}`, false));
      await applyImageBytes(asset, decodeImage);
      assets[path] = asset;
      loading.phase(`Unpacking the meadow, homes and trees… ${++loaded} / ${paths.length}`,1+loaded/paths.length);
    }
  }
  await Promise.all([loadAsset(), loadAsset(), loadAsset()]);
  loading.phase('Checking every page of the world…',2);
  loading.phase('Sketches into sunlight. Growing the world…',3);
  await nextPaint();await nextPaint();
  const landscapeGrid=landscapeHeightGrid(blockGrid,farGrid);
  const mountainMap=setMountainMap(landscapeGrid);  // baked in a worker; the first view waits for it
  const horizonData=await fetchData('shared/world/out/horizon_range.json');
  const horizonMap=new T.CanvasTexture(await createImageBitmap(new Blob([await fetchData(horizonData.map.file,false)],{type:'image/png'}),{imageOrientation:'none',colorSpaceConversion:'none'}));
  horizonMap.flipY=false;horizonMap.colorSpace=T.SRGBColorSpace;horizonMap.anisotropy=8;
  const horizonRange=buildHorizonRange(horizonData,horizonMap);scene.add(horizonRange);
  // Per-block projected-error LOD (same 1.5 px bound, finer granularity); `?terrainLod=tile` is the
  // original per-tile control for paired timings and matched captures.
  const terrain=new URLSearchParams(location.search).get('terrainLod')==='tile'?buildStreamingTerrain(landscapeGrid):buildBlockTerrain(landscapeGrid);
  // Terrain shading is the frame's largest per-pixel cost. Drawn after the other opaque scenery (and still
  // before the reflection snapshot at SNAPSHOT_ORDER), its pixels behind grass, trees and rocks fail the depth
  // test before they are shaded. Trails and river granite keep their polygon offset; water is transparent.
  // `?terrainOrder=early` restores the sorted order for paired timings.
  if(new URLSearchParams(location.search).get('terrainOrder')!=='early')for(const tile of terrain.group.children)tile.renderOrder=1;
  scene.add(terrain.group);
  const geology=geologyData?buildGeology(geologyData,assets):null;
  if(geology)scene.add(geology.group);
  const riverGranite=buildRiverGranite(riverSurface,assets[riverData.geometry],terrain,assets,landscapeGrid);scene.add(riverGranite.group);
  const gorgeGranite=buildRiverGranite(gorgeSurface,assets[gorgeData.geometry],terrain,assets,landscapeGrid,{name:'cascade_gorge'});scene.add(gorgeGranite.group);
  const water = buildWater(placement.instances.filter(i => i.kind === 'river' || i.kind === 'lake'), assets, blockGrid,worldmap,{bedGrid:landscapeGrid,riverSurface});
  scene.add(water);
  const fallsWidth=+new URLSearchParams(location.search).get('falls_width');
  // The two other water looks, for the final comparison (phase 14): ?water_look=clear or ?water_look=deep.
  style.waterLook.value={clear:1,deep:2}[new URLSearchParams(location.search).get('water_look')]??0;
  const falls=worldmap.water.form?buildFalls(worldmap,ground,fallsWidth>0?{width:fallsWidth}:{}):null;if(falls)scene.add(falls.group);
  const placements = buildPlacements(placement, assets, { ground,crownAssets:new Set(Object.keys(treePlan.targets)) }); scene.add(placements.group);
  // Set the initial sun before expensive atlas bakes; the first preset then
  // reuses them instead of immediately paying for a second bake.
  const lightPresets = {
      golden: { direction: [-.64,.48,-.55], color: '#ffdda2', fill: '#a8cbdc', intensity: 2.0, ambient: 1.8, exposure: 1.1, warmth: 1, fog: '#d3d8d0', windPhase: 'afternoon' },
      day: { direction: [-.35,.84,-.42], color: '#fff3d6', fill: '#b7ddef', intensity: 2.0, ambient: 1.75, exposure: 1.05, warmth: .15, fog: '#c8dcd6', windPhase: 'afternoon' },
      // Twilight (key `dusk`, ~7°, the sun in the west as in the hours either side): long rose light, the sky cooling
      // overhead. It borrows the golden hour's lake probes, which were baked with the sun on this side, and takes the air.
      dusk: { direction: [-.64,.12,-.75], color: '#ff946a', fill: '#9aa3c8', intensity: 1.6, ambient: 1.05, exposure: 1.2, warmth: .9, fog: '#d8a399', windPhase: 'evening',
        probes: 'golden', probeGain: .6, cloudTint: [1.1,.78,.68], waterLight: [.9,.72,.66], rays: 1.2, rayTint: [1,.72,.6],
        air: { haze: .00042, scale: 200, g: .8, sun: .85, ambient: .32, mist: .005 } },
      // The light of the Sierra's own hours (docs/reviews/atmospherics-2026-12-03). Each borrows an existing cloud
      // set and lake probes (`sky`, `probes`, dimmed by `probeGain`) and adds the air you can see (`air`): haze
      // density per metre at the lake, its scale height, forward scattering; a fog bank's density, top above the
      // lake, heave and edge; `rays`, the screen-space shaft gain. Below the horizon `skySun` is the real sun for
      // the sky's glow, and the key light (`direction`) is the sky or the moon.
      // Golden hour (key `amber`, ~14°): the deep gold, a step above where it stood as the old sunset.
      amber: { direction: [-.68,.24,-.69], color: '#ffb25e', fill: '#9fb0c8', intensity: 2.3, ambient: 1.35, exposure: 1.1, warmth: 1, fog: '#e6bd88', windPhase: 'evening',
        sky: 'golden', probes: 'golden', probeGain: .9, cloudTint: [1.06,.9,.7], waterLight: [.95,.84,.68], rays: 1.3, rayTint: [1,.85,.6],
        air: { haze: .0004, scale: 190, g: .8, sun: .9, ambient: .28, mist: .005 } },
      bluehour: { direction: [-.42,.78,-.46], color: '#9db0e4', fill: '#5a74b6', intensity: .5, ambient: 1.05, exposure: 1.5, warmth: 0, fog: '#56648c', windPhase: 'night',
        skySun: [-.68,-.09,-.73], twilight: [.35,.03,0,1], sky: 'dusk', probes: 'dusk', probeGain: .32, cloudTint: [.16,.14,.22], waterLight: [.17,.21,.37], selfLight: .35, rays: 0, ropeLights: .5,
        air: { haze: .00022, scale: 600, g: .3, sun: .3, ambient: .45, mist: .002 } },
      twilight: { direction: [-.38,.82,-.42], color: '#7581b6', fill: '#33437c', intensity: .28, ambient: .78, exposure: 1.85, warmth: 0, fog: '#283152', windPhase: 'night',
        skySun: [-.67,-.15,-.72], twilight: [.62,.55,0,1], sky: 'dusk', probes: 'dusk', probeGain: .14, cloudTint: [.05,.05,.085], waterLight: [.10,.12,.22], selfLight: .2, rays: 0, ropeLights: 1,
        air: { haze: .00018, scale: 600, g: .3, sun: .2, ambient: .4, mist: .002 } },
      moon: { direction: [.60,.58,-.55], color: '#b6c6ec', fill: '#2a3962', intensity: .5, ambient: .42, exposure: 1.45, warmth: 0, fog: '#121a2e', windPhase: 'night',
        skySun: [-.55,-.5,.67], twilight: [1,.32,1,1], sky: 'dusk', probes: 'dusk', probeGain: .06, cloudTint: [.05,.055,.08], waterLight: [.07,.09,.15], selfLight: .12, rays: .5, rayTint: [.55,.68,1],
        ropeLights: true, air: { haze: .00016, scale: 600, g: .75, sun: .9, ambient: .25, mist: .004 } },
      fog: { direction: [.72,.26,.64], color: '#ffd29a', fill: '#a9c0d6', intensity: 2.0, ambient: 1.2, exposure: 1.1, warmth: .7, fog: '#cdd6da', windPhase: 'night',
        sky: 'golden', probes: 'day', probeGain: .85, cloudTint: [1,.96,.9], rays: 1.4, rayTint: [1,.93,.8],
        air: { haze: .00012, scale: 380, g: .78, sun: 1.5, ambient: .5, mist: .006, fog: .025, age_s: 3600, make: .04, last_s: 1500 } },
    };
  setTreeLighting({...lightPresets.golden,sun:lightPresets.golden.color,ground:'#7a8452'});
  style.sun.value.set(-.64,.48,-.55).normalize();
  const forestSoil=buildForestField(placement,assets,forestCover.habitat,{stamp:forestCover,span:farGrid.maxX*2,resolution:2048});
  const legacyForest=buildForest(placement,assets,renderer,{filter:i=>i.asset.startsWith('redwood/')&&!treePlan.targets[i.asset]});
  let walkingForest=()=>false,groundForest=()=>false,climbingTrunk=()=>null;
  const adoptedForest=buildAdoptedRedwoods(placement,assets,renderer,treePlan,{climbOnly:true,detachEmpty:true,ridge:{...createRidgeCull(farGrid,blockGrid),walking:()=>walkingForest(),aggressive:()=>groundForest()}});
  adoptedForest.stats.releasedSourceBytes=releaseCrownSources(assets,treePlan);
  // The pan down after fast travel moves too fast to read a tree's detail (the user, 2026-12-14): away from the
  // destination trees count at PAN_TREE_SCALE of their size on screen, then grow back over the pan's last 30%.
  // `?panTrees=off` keeps every tree at its own size through the pan, for before/after review.
  const PAN_TREE_SCALE=new URLSearchParams(location.search).get('panTrees')==='off'?1:.3;
  // Only the pan down after fast travel (glideFrom): the opening's intro shot flies past the village, and must not hold.
  // The fast part of the pan (before the scale ramp) is too quick to read trees and its path is fixed by the map:
  // the forest keeps the choice it made at the top, where every tree is a far card, and chooses again for the ramp.
  // Its first frame keeps the open map's last choice when the camera has not moved from it (within 1% of its height).
  let panHeld=false;const chosenFrom=new T.Vector3(Infinity,0,0);
  const travelPan=()=>{const s=navigation.shot;return s?.seconds&&!s.intro?s:null;};
  const panHolding=()=>{const s=travelPan(),hold=PAN_TREE_SCALE<1&&!!s&&s.t/s.seconds<.7;const was=panHeld;panHeld=hold;
    return hold&&(was||chosenFrom.distanceTo(camera.position)<.01*Math.abs(camera.position.y));};
  const panTreeScale=()=>{const s=travelPan();if(!s)return 1;const u=Math.min(1,s.t/s.seconds),k=Math.max(0,(u-.7)/.3);
    return PAN_TREE_SCALE+(1-PAN_TREE_SCALE)*k*k*(3-2*k);};
  const forest={group:new T.Group(),stats:{},update(camera,anchor){if(panHolding())return;chosenFrom.copy(camera.position);legacyForest.update(camera,anchor);adoptedForest.setPanScale(panTreeScale());adoptedForest.update(camera,controls.target,climbingTrunk());this.refreshStats();},
    refreshStats(){for(const key of ['trees','near','mid','far','tiles','shadowProxies','shadowRevision'])this.stats[key]=(legacyForest.stats[key]??0)+(adoptedForest.stats[key]??0);this.stats.adopted=adoptedForest.stats;},
    setRidgeCulling(on){adoptedForest.setRidgeCulling(on);},
    invalidateShadows(){legacyForest.invalidateShadows();adoptedForest.invalidateShadows();this.refreshStats();},
    bakeAhead(underLight){return adoptedForest.bakeAhead(underLight);},
    rebuildImpostors(direction){legacyForest.rebuildImpostors(direction);adoptedForest.rebuildImpostors(direction);this.refreshStats();},
    dispose(){legacyForest.dispose();adoptedForest.dispose();}};
  forest.group.add(legacyForest.group,adoptedForest.group);forest.refreshStats();scene.add(forest.group);
  const treeShadows=buildTreeGroundShadows(placement,assets,ground,renderer,adoptedForest.shadowCrowns);scene.add(treeShadows.group);
  const blockCover=decodeGroundCover(stampData),cover=mergeGroundCover(blockCover,decodeGroundCover(transition.grass));
  // Snow depths are vertex samples (y = offset + row * quad), so a texel's centre sits on its vertex.
  const snowQuad=snowStamp.grid.quad_size_m;
  style.snowGrid.value.set(snowStamp.grid.offset_xy_m[0]-snowQuad/2,snowStamp.grid.offset_xy_m[1]-snowQuad/2,snowQuad,snowStamp.grid.resolution);
  const snowAt=createSnowSampler(snowStamp);
  const trail=createTrailSampler(worldmap),surfaceAt=createSurfaceSampler(rideConfig,snowAt,trail),onPath=createPathZone(worldmap,trail);
  // A stone keeps its whole girth off a trail, not only its middle (a boulder is about 1.3 m across per unit of scale).
  const trailRoom=createTrailSampler({tracks:worldmap.tracks.map(t=>t.profile_z_m?{...t,grading:{...t.grading,shoulder_m:t.grading.shoulder_m+6}}:t)},16);
  const offTrail=r=>{const t=trailRoom(r.position_m[0],r.position_m[1]);return !t||t.beyond>(r.scale?.[0]??1)*1.3+.3;};
  const snowTexture=new T.DataTexture(Uint8Array.from(snowAt.depth,d=>Math.round(Math.min(1,d/snowStamp.model.max_depth_m)*255)),snowAt.resolution,snowAt.resolution,T.RedFormat);
  snowTexture.minFilter=snowTexture.magFilter=T.LinearFilter;snowTexture.needsUpdate=true;style.snow.value=snowTexture;
  // Deadfall glades (placed below) bring ferns and litter out round their fallen trees: within 9 m of one the floor
  // reads as forest. The list fills before the floor's first update.
  const deadfallFerns=[],fernBoost=(x,y,v)=>{for(let i=0;i<deadfallFerns.length;i++){const dx=x-deadfallFerns[i][0],dy=y-deadfallFerns[i][1];if(Math.abs(dx)>=9||Math.abs(dy)>=9)continue;const d=Math.hypot(dx,dy);if(d<9)v=Math.max(v??0,.9*(1-d/9)**.7);}return v;};
  const floorField={sample:(x,y)=>fernBoost(x,y,forestSoil.sample(x,y)),sampleCover:forestSoil.sampleCover?(x,y)=>fernBoost(x,y,forestSoil.sampleCover(x,y)):undefined};
  let underLog=()=>false;  // set once the deadfall logs are placed, before the floor's first update
  const forestFloor=buildForestFloor(forestCover,floorField,ground,snowAt,(x,y)=>surfaceAt(x,y)==='trail'||underLog(x,y));scene.add(forestFloor.group);
  // ONE reading of the shared grass stamp: how much sunlit sward each cell carries, 0..255.
  // The terrain's sward tint, the blades, balance and footsteps all read it, so no ground is
  // painted green without grass or grows grass the terrain does not paint (ground-seams
  // review, findings 2/3/5/11/12). Every test is a ramp matched to the shader's own ramp for
  // the same material, not a cut, so sward and blades fade out together. Read at the cell's
  // own sample point on the rendered ground. ponytail: this is this client's interpretation
  // of the stamp; publish it from the core once a second client needs the same answer.
  const ramp=(a,b,v)=>{const t=Math.min(1,Math.max(0,(v-a)/(b-a)));return t*t*(3-2*t);};
  const grassCover={resolution:cover.resolution,quad:cover.quad,offsetX:cover.offsetX,offsetY:cover.offsetY,covered:new Uint8Array(cover.covered.length),amount:new Uint8Array(cover.covered.length)};
  for(let row=0;row<cover.resolution;row++)for(let col=0;col<cover.resolution;col++){
    const i=row*cover.resolution+col,stamped=cover.amount?cover.amount[i]/255:cover.covered[i];if(!stamped)continue;
    const x=cover.offsetX+(col+.5)*cover.quad,y=cover.offsetY+(row+.5)*cover.quad,h=ground.height(x,y);
    if(h===null||surfaceAt(x,y)==='trail')continue;
    const baseHeight=blockGrid.sample(x,y)??farGrid.sample(x,y),rockHeight=geologyHeight?.(x,y);
    if(rockHeight!=null&&rockHeight>baseHeight)continue;  // a granite roof over the soil
    // Slope of the drawn terrain lattice itself (the soil's surface; rock roofs are tested above).
    const soil=(sx,sy)=>landscapeGrid.sample(sx,sy)??h,pitch=4,slope=Math.hypot(soil(x+pitch,y)-soil(x-pitch,y),soil(x,y+pitch)-soil(x,y-pitch))/(2*pitch);
    const grass=stamped*ramp(22,24,h)                       // style.js: sward smoothstep(22,24) over the shore
      *(1-ramp(.03,.14,snowAt(x,y)))                        // style.js: coreSnow smoothstep(.03,.14)
      *(1-ramp(.12,.32,detail.granite(x,y)??0))             // the river's granite banks and the cascade's gorge
      *(1-ramp(.55,.85,slope))                              // style.js: slopeMask smoothstep(.5,.78) plus its noise
      *(1-ramp(.4,.56,forestSoil.sample(x,y)));             // crown shade hands the ground to litter
    grassCover.amount[i]=Math.round(grass*255);grassCover.covered[i]=+(grassCover.amount[i]>0);
  }
  // Red is the grass amount; green, blue and alpha carry the meadow's stands (meadow-shading.js).
  const packStart=performance.now(),waterField=waterFieldSampler(style.waterLevel.value,style.waterLevelGrid.value,T.DataUtils.fromHalfFloat);
  const coverBytes=packMeadowStands(grassCover.amount,cover,{dryness:(east,north,moisture)=>{const w=waterField(east,north);return meadowDrynessAt(w.distance,(ground.height(east,north)??w.level)-w.level,moisture);}});
  const coverTexture=new T.DataTexture(coverBytes,cover.resolution,cover.resolution,T.RGBAFormat);coverTexture.userData.packMs=performance.now()-packStart;
  coverTexture.minFilter=coverTexture.magFilter=T.LinearFilter;coverTexture.needsUpdate=true;
  style.cover.value=coverTexture;style.coverGrid.value.set(cover.offsetX,cover.offsetY,cover.quad,cover.resolution);
  // The scene is drawn into the cloud pass's 4-sample target, not the canvas (which has no antialias of its own), so
  // the grass's alpha-to-coverage keys off that target's samples. Reading the canvas's SAMPLES (0) fell back to
  // alpha hash, whose dither crawls across the meadow (the user, 2026-12-14).
  // Focused stone sites (moraine.js): rockfall toes and perched erratics on open meadow, clear of
  // water, trails and anything placed. The sward is untouched except exactly under each stone.
  const siteStart=performance.now(),placedNear=new Set();
  for(const p of placement.instances){const [px,py]=p.position_m??[];if(px==null)continue;for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)placedNear.add(`${Math.floor(px/16)+dx},${Math.floor(py/16)+dy}`);}
  const siteSoil=(x,y)=>landscapeGrid.sample(x,y)??ground.height(x,y)??0,candidates=[];
  for(let x=-2000;x<2000;x+=32)for(let y=-2000;y<2000;y+=32){
    if(coverAmount(grassCover,x,y)<.75||placedNear.has(`${Math.floor(x/16)},${Math.floor(y/16)}`)||waterField(x,y).distance<14)continue;
    if([[0,0],[12,0],[-12,0],[0,12],[0,-12]].some(([dx,dy])=>surfaceAt(x+dx,y+dy)==='trail'))continue;
    candidates.push([x,y]);
  }
  const stones=[],sitePlants=[],sites=chooseStoneSites(candidates,siteSoil);
  for(const site of sites){
    const gx=siteSoil(site.x+4,site.y)-siteSoil(site.x-4,site.y),gy=siteSoil(site.x,site.y+4)-siteSoil(site.x,site.y-4),g=Math.hypot(gx,gy)||1;
    const made=stoneSite(site,(x,y)=>ground.height(x,y),[-gx/g,-gy/g]);
    stones.push(...made.stones.filter(offTrail));sitePlants.push(...made.plants);
  }
  // Spring seeps (moraine.js): hollows where water gathers on gentle ground, away from the stone sites.
  const seeps=chooseStoneSites(candidates,siteSoil,{score:seepScore,spacing:220,max:24,threshold:.5,avoid:sites});
  for(const site of seeps)sitePlants.push(...seepSite(site,(x,y)=>ground.height(x,y)).plants);
  // Scree fans (moraine.js) under the steepest faces, and deadfall glades at forest edges on gentle ground.
  // Deadfall wants the forest's edge, which the stone sites' candidates keep well away from (trees are placed
  // things): its own candidates are on grass near forest, with no placed thing within about 8 m.
  const nearTree=new Set();for(const p of placement.instances){const [px,py]=p.position_m??[];if(px==null)continue;for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)nearTree.add(`${Math.floor(px/5)+dx},${Math.floor(py/5)+dy}`);}
  // Scree lies at cliff toes, where the sward thins and the stone sites' candidates seldom reach.
  const toeCandidates=[];
  for(let x=-2000;x<2000;x+=16)for(let y=-2000;y<2000;y+=16){
    if(coverAmount(grassCover,x,y)<.25||nearTree.has(`${Math.floor(x/5)},${Math.floor(y/5)}`)||waterField(x,y).distance<10||surfaceAt(x,y)==='trail')continue;
    toeCandidates.push([x,y]);
  }
  const screes=chooseStoneSites(toeCandidates,siteSoil,{score:screeScore,spacing:180,max:20,threshold:.4,avoid:[...sites,...seeps]});
  for(const site of screes){
    // Downhill is away from the face: the steepest rise of the twelve directions screeScore looked in, reversed.
    let best=0,dir=[0,-1];for(let k=0;k<12;k++){const a=k*Math.PI/6,r=siteSoil(site.x+Math.cos(a)*30,site.y+Math.sin(a)*30);if(r>best){best=r;dir=[-Math.cos(a),-Math.sin(a)];}}
    const made=screeFan(site,(x,y)=>ground.height(x,y),dir);
    stones.push(...made.stones.filter(offTrail));sitePlants.push(...made.plants);
  }
  const edgeSoil=(x,y)=>{const f=forestSoil.sample(x,y)??0,slope=Math.hypot(siteSoil(x+4,y)-siteSoil(x-4,y),siteSoil(x,y+4)-siteSoil(x,y-4))/8;return (f>.04&&f<.5?1:0)*(1-Math.min(1,slope/.2))*(.6+.4*Math.min(1,(f-.04)/.12));};
  const edgeCandidates=[];
  for(let x=-2000;x<2000;x+=16)for(let y=-2000;y<2000;y+=16){
    const f=forestSoil.sample(x,y)??0;if(f<.04||f>.5||coverAmount(grassCover,x,y)<.5||nearTree.has(`${Math.floor(x/5)},${Math.floor(y/5)}`)||waterField(x,y).distance<14)continue;
    if([[0,0],[6,0],[-6,0],[0,6],[0,-6]].some(([dx,dy])=>surfaceAt(x+dx,y+dy)==='trail'))continue;
    edgeCandidates.push([x,y]);
  }
  const atTree=new Set();for(const p of placement.instances){const [px,py]=p.position_m??[];if(px==null)continue;for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)atTree.add(`${Math.floor(px/2.5)+dx},${Math.floor(py/2.5)+dy}`);}
  const clearOfTrees=(x,y)=>!atTree.has(`${Math.floor(x/2.5)},${Math.floor(y/2.5)}`);
  const deadfalls=chooseStoneSites(edgeCandidates,siteSoil,{score:edgeSoil,spacing:220,max:18,threshold:.5,avoid:[...sites,...seeps,...screes]}),logs=[];
  for(const site of deadfalls){const made=deadfallSite(site,(x,y)=>ground.height(x,y),clearOfTrees);logs.push(...made.logs);sitePlants.push(...made.plants);deadfallFerns.push([site.x,site.y]);}
  const gorge=gorgeCrossing((x,y)=>ground.height(x,y));logs.push(...gorge.logs);
  stones.push(...logs);
  // Granite outcrops (moraine.js) on knoll crowns: bedrock breaking through, solid and climbable.
  let runs=[];
  const outcrops=chooseStoneSites(toeCandidates,siteSoil,{score:outcropScore,spacing:200,max:16,threshold:.5,avoid:[...sites,...seeps,...screes,...deadfalls]});
  for(const site of outcrops){const made=outcropSite(site,(x,y)=>ground.height(x,y));stones.push(...made.stones.filter(offTrail));sitePlants.push(...made.plants);}
  // The mountains: talus aprons (moraine.js) at the feet of the faces, junipers and wind-shorn pines
  // (mountain-plants.js) on their ledges. Never on a trail, in snow or water, or through a tree.
  const groundAt=(x,y)=>ground.height(x,y),clearOf=(x,y)=>clearOfTrees(x,y)&&surfaceAt(x,y)!=='trail'&&snowAt(x,y)<.05&&waterField(x,y).distance>6;
  const talusCandidates=[],talusDown=new Map();
  for(let x=-2400;x<2400;x+=20)for(let y=-2400;y<2800;y+=20){
    const t=talusAt(x,y,groundAt);if(t.score>.3&&groundAt(x,y)<1000&&clearOf(x,y)){talusCandidates.push([x,y]);talusDown.set(`${x},${y}`,t);}
  }
  const taluses=chooseStoneSites(talusCandidates,groundAt,{score:(x,y)=>talusDown.get(`${x},${y}`).score,spacing:30,max:70,threshold:.4});
  for(const site of taluses)stones.push(...talusApron(site,groundAt,talusDown.get(`${site.x},${site.y}`).down).filter(r=>clearOf(r.position_m[0],r.position_m[1])));
  // Lines of stones to run and jump along (climb-routes.js), each leading up to an outcrop from the open ground beside it.
  runs=outcrops.filter(site=>groundAt(site.x,site.y)<320).map(site=>boulderRun(site,groundAt,(x,y)=>clearOf(x,y)&&!stones.some(r=>r.scale[0]>.9&&Math.hypot(r.position_m[0]-x,r.position_m[1]-y)<2.2+r.scale[0]*.7&&Math.hypot(r.position_m[0]-site.x,r.position_m[1]-site.y)>11))).filter(Boolean).slice(0,8);
  stones.push(...runs.flat());
  // Climbing routes (climb-routes.js) up the cliffs he can walk to and stand on top of; nothing grows across them.
  const routes=chooseRoutes([-2000,-2000,2000,2200],groundAt,clearOf).map(route=>({...route,holds:routeHolds(route,groundAt)})).filter(r=>r.holds.length>=5);
  for(const route of routes)stones.push(...routeStones(route,route.holds,groundAt));
  const linked=[];
  // The linked routes (climb-routes.js): boulders and a trunk or two on the open ground between things to climb, run over and swing on.
  for(const leg of LINKED_ROUTES.flatMap(r=>r.legs)){
    const near=stones.filter(r=>r.scale[0]>.9&&Math.hypot(r.position_m[0]-leg[0][0],r.position_m[1]-leg[0][1])<260);
    const made=linkStones(leg,groundAt,(x,y)=>clearOf(x,y)&&!near.some(r=>Math.hypot(r.position_m[0]-x,r.position_m[1]-y)<2+r.scale[0]*.8));stones.push(...made.stones,...made.logs);logs.push(...made.logs);linked.push(made);
  }
  const findHolds=holdFinder(routes.flatMap(r=>r.holds));
  // Grass steps aside under each stone and along each fallen trunk; the forest floor's ferns too (underLog below).
  const underStoneOnly=stoneClearing(stones.filter(r=>!r.deadfall));underLog=logClearing(logs);
  // Each spring's water runs downhill from it (rills.js), round stones, trunks and trees, to open water or a low spot.
  const rills=seeps.map(site=>traceRill(site,groundAt,{open:(x,y)=>clearOfTrees(x,y)&&!underStoneOnly(x,y)&&!underLog(x,y),isWater:(x,y)=>{const w=waterField(x,y);return w.distance<1&&groundAt(x,y)<w.level+.1;}})).filter(Boolean);
  const rillStones=[],rillFerns=[];
  for(const line of rills){const made=rillBanks(line,groundAt);rillStones.push(...made.stones.filter(offTrail));rillFerns.push(...made.ferns.filter(f=>surfaceAt(f[0],f[1])!=='trail'));sitePlants.push(...made.plants.filter(p=>surfaceAt(p.position_m[0],p.position_m[1])!=='trail'));}
  stones.push(...rillStones);
  const rillWater=buildRills(rills,groundAt,rillStones),rillAt=rillWaterAt(rills,groundAt),inRill=rillClearing(rills),underLogOnly=underLog;scene.add(rillWater.group);
  underLog=(x,y)=>underLogOnly(x,y)||inRill(x,y);
  const mountainPlants=buildMountainPlants([...ledgePlants([-3000,-3000,3000,4000],groundAt,(x,y)=>coverAmount(grassCover,x,y)<.15&&clearOf(x,y)&&!findHolds(x,y,groundAt(x,y),5).length),...logs.filter(l=>l.asset.endsWith('fallen_redwood.glb')&&!l.pitch_deg).flatMap(logFerns),...rillFerns]);
  scene.add(mountainPlants.group);
  // Nor does grass grow up through a trail's tread: the cover's cells are far coarser than a path.
  ground.underStone=(x,y)=>underStoneOnly(x,y)||underLog(x,y)||(trail(x,y)?.beyond??1)<.2;
  style.cover.value.userData.stoneSites={linked:linked.map(l=>({stones:l.stones.map(r=>[...r.position_m.map(v=>+v.toFixed(1)),+r.scale[0].toFixed(2)]),logs:l.logs.map(r=>[...r.position_m.map(v=>+v.toFixed(1)),+r.yaw_deg.toFixed(0)])})),sites:sites.map(s=>[s.x,s.y,+s.score.toFixed(2)]),seeps:seeps.map(s=>[s.x,s.y,+s.score.toFixed(2)]),screes:screes.map(s=>[s.x,s.y]),deadfalls:deadfalls.map(s=>[s.x,s.y]),solids:stones.filter(r=>!r.scree&&!r.hold).map(r=>({kind:r.deadfall?'log':'boulder',at:r.position_m.slice(0,2),yaw_deg:r.yaw_deg})),deadfallLogs:logs.filter(l=>l.asset.endsWith('fallen_redwood.glb')).map(l=>[...l.position_m.map(v=>+v.toFixed(2)),+l.yaw_deg.toFixed(1),+l.scale[0].toFixed(2)]),outcrops:outcrops.map(s=>[s.x,s.y]),taluses:taluses.map(s=>[s.x,s.y]),mountainPlants:mountainPlants.stats,runs:runs.map(r=>r.map(b=>[...b.position_m.map(v=>+v.toFixed(1)),+b.scale[0].toFixed(2)])),routes:routes.map(r=>({foot:r.path[0].map(v=>+v.toFixed(1)),top:r.path.at(-1).map(v=>+v.toFixed(1)),rise:+r.rise.toFixed(0),holds:r.holds.map(h=>[+h.x.toFixed(2),+h.y.toFixed(2),+h.z.toFixed(2)])})),rills:rills.map(l=>l.filter((_,i)=>i%6===0||i===l.length-1).map(p=>[+p.x.toFixed(1),+p.y.toFixed(1),+p.z.toFixed(2)])),stones:stones.length,plants:sitePlants.length,ms:performance.now()-siteStart};
  const meadow = buildGrassCanopy(grassCover,ground,{samples:Math.min(4,renderer.capabilities.maxSamples),batchTiles:6,dress:keepCode});
  scene.add(meadow.group);
  const closeMeadow = buildCloseMeadow(grassCover,ground,{flowerMix:stampData.density.flower_colour_mix});scene.add(closeMeadow.mesh);
  // Corn lilies stand over the grass in the wet ground by the water (wet-meadow.js).
  const cornLilies=buildCornLilies(grassCover,ground);scene.add(cornLilies.mesh);
  const ecology=buildEcology({...habitats,plantings:[...habitats.plantings,...aquatic.plantings,...stones,...sitePlants],deep_schools:aquatic.deep_schools,shoals:aquatic.shoals,rafts:aquatic.rafts},meadowData,assets,ground,closeMeadow,renderer,(x,y,z)=>navigation.sampleEnvironment(x,y,z));scene.add(ecology.group);
  ecology.group.getObjectByName('water_rings').visible=false;  // the live ripples draw the rings now
  // A footbridge's length is its asset's extent along its own +Z (shared/geometry/footbridge/build.py).
  const spans=placement.instances.filter(i=>i.kind==='footbridge').map(i=>{
    const box=new T.Box3();for(const p of assets[i.asset].primitives){p.geometry.computeBoundingBox();box.union(p.geometry.boundingBox.clone().applyMatrix4(p.local));}
    const yaw=i.yaw_deg*Math.PI/180;return {x:i.position_m[0],y:i.position_m[1],ux:Math.sin(yaw),uy:-Math.cos(yaw),half:(box.max.z-box.min.z)/2-1.2};
  });
  const tethers=buildTethers(placement,assets),tetherColour=tethers.material.color.clone();
  const trails=buildTrails(worldmap,ground,spans);scene.add(tethers,trails);
  terrain.protect?.(trails.geometry.attributes.position.array);
  const flightRig=createFlightRig(assets,flightConfig),rig=flightRig.group;
  scene.add(rig);
  const rideRig=new T.Group();rideRig.name='player_ride';rideRig.rotation.order='YXZ';rideRig.visible=false;
  // Ronin's wagon (shared/play/wagon.json) rides by the ride rules as mode 'wagon'. It has no model file: the wagon drawn
  // behind him (wagon-model.js, neighbours.js) goes with him into the ride, so its ride mesh is empty.
  const wagonRules=await fetchData('shared/play/wagon.json');rideConfig.modes.wagon=wagonRules.mode;
  const rideMeshes=Object.fromEntries(Object.entries(rideConfig.modes).map(([name,m])=>{if(m.asset==='procedural'){const g=new T.Group();g.visible=false;rideRig.add(g);return [name,g];}const merged=mergePrimitives(assets[m.asset].primitives,'opaque');const mesh=new T.Mesh(merged.geometry,merged.material);mesh.castShadow=true;mesh.visible=false;if(m.length_scale){merged.geometry.computeBoundingBox();const size=merged.geometry.boundingBox.getSize(new T.Vector3());mesh.scale[size.x>size.z?'x':'z']=m.length_scale;}rideRig.add(mesh);return [name,mesh];}));
  scene.add(rideRig);
  const rideHeight=createRideHeight((x,y)=>ground.height(x,y)??0,trail,(x,y)=>walkHeight.iceAt(x,y));
  const stairData=await fetchData('shared/geometry/arboreal/village_stairs.json');checkVersion(stairData,1,'village stairs');
  // Site boulders are solid and walkable: stood on, run up and mantled (wall.js ledge grab).
  const hitTest=buildWorldCollision({...placement,instances:[...placement.instances,...stones.filter(r=>!r.scree&&!r.hold&&(r.deadfall||r.scale[0]>=(r.talus?.9:.6))).map((b,k)=>({...b,id:`${b.deadfall?'log':'boulder'}_${k}`,kind:b.deadfall?'log':'boulder'}))]},assets,treePlan,branchData,stairData,freerideConfig);
  const character=createCharacter(assets[characterConfig.asset],characterConfig);scene.add(character.object);
  const firstPerson=createFirstPersonFlight(characterConfig,{compile:root=>{const target=renderer.getRenderTarget();try{renderer.setRenderTarget(cloudPass.opaque);return renderer.compileAsync(root,camera,scene);}finally{renderer.setRenderTarget(target);}}}),leftGrip=new T.Vector3(),rightGrip=new T.Vector3();scene.add(firstPerson.group);
  // The gondola's stations are floors to walk on: their decks and the ramps up to them.
  const gondolaLine=buildGondola(await fetchData('shared/activities/gondola.json'),(x,y)=>ground.height(x,y),hitTest);
  const paraSignals=createParaSignals({height:(x,y)=>walkHeight.floorHeight(x,y),hitTest,gondola:gondolaLine,clock:()=>folk?.api.world.time??0});
  const paraPass=createParaPass(renderer,camera);
  const paraStreaks=createParaStreaks();scene.add(paraStreaks.mesh);
  // The frozen lake (skate.json): the winter switch below turns `ice.on`, and the walk rules take its surface as floor.
  const skateRules=await fetchData('shared/activities/skate.json');checkVersion(skateRules,1,'skating rules');
  const ice={on:false,bodies:skateRules.frozen_bodies};
  const festivalRules=await fetchData('shared/play/festival.json');checkVersion(festivalRules,1,'festival');
  // Skis and short skis feel the winter's snow everywhere (ride.js); the world's own surfaceAt keeps its trails.
  const rideSurfaceAt=createSurfaceSampler(rideConfig,snowAt,trail,()=>ice.on);
  const walkHeight=createWalkHeight(worldmap,(x,y)=>{const z=ground.height(x,y),deck=deckFloor(gondolaLine,x,y);return deck===null||!Number.isFinite(z)?z:Math.max(z,deck);},ice);
  // Match the existing presentation lift of the rendered tread. Its authored
  // profile remains the shared physical floor; this offset only clears pixels.
  const characterHeight=(x,y)=>{const z=walkHeight.floorHeight(x,y),t=walkHeight.trailAt(x,y);return z===null?null:t?.beyond===0?Math.max(z,t.z+TRAIL_SURFACE_LIFT):z;};
  // Balance (shared/activities/balance.js) reads the ground he stands on as the client draws
  // it (groundSurface, below): snow, grass, litter or trail are soft; the rest is granite.
  const balanceConfig=await fetchData('shared/activities/balance.json');checkVersion(balanceConfig,1,'balance rules');
  const [tumbleHill,reactionTable,places]=await Promise.all([fetchData('shared/play/tumble-hill.json'),fetchData('shared/play/reactions.json'),fetchData('shared/play/places.json')]);
  checkVersion(places,1,'named places');
  // What is underfoot, as this client draws it: one answer for balance and for footsteps.
  // Snow keeps the riders' own .03 m (shared/activities/ride.js); grass is the field above.
  const groundSurface=(x,y)=>{
    if(onPath(x,y))return 'trail';   // before the snow: a path through it is trodden
    if(snowAt(x,y)>.03)return 'snow';
    const base=blockGrid.sample(x,y)??farGrid.sample(x,y),rock=geologyHeight?.(x,y);
    if((detail.granite(x,y)??0)>.22||rock!=null&&rock>base)return 'stone';
    if(coverAmount(grassCover,x,y)>=.5)return 'grass';
    return forestSoil.sample(x,y)>.48?'litter':'bare';
  };
  // In the winter world open ground is snow underfoot (the human, 2026-12-06). Trails are trodden and keep their footing:
  // on loose snow the marked trail past the falls threw the walker off it (dev puppet, t6_cascade-east). Ice is the walk rules' own.
  const balanceSurface=(x,y)=>ice.on&&!onPath(x,y)?'snow':({snow:'snow',trail:'trail',grass:'grass',litter:'grass'})[groundSurface(x,y)]??'granite';
  // Freeride traction (shared/activities/freeride.js) reads the same ground, plus 'waterside':
  // soft banks within 6 m of a river or lake, sampled once per 2 m cell.
  const watersideCells=new Map();
  const waterside=(x,y)=>{
    const key=Math.floor(x/2)*65536+Math.floor(y/2);let near=watersideCells.get(key);
    if(near===undefined){if(watersideCells.size>40000)watersideCells.clear();near=[[6,0],[-6,0],[0,6],[0,-6],[4,4],[-4,-4]].some(([dx,dy])=>walkHeight.waterAt(x+dx,y+dy));watersideCells.set(key,near);}
    return near;
  };
  const freeTraction=createTraction(freerideConfig,(x,y)=>{const g=groundSurface(x,y);return g==='stone'?'stone':g!=='snow'&&g!=='trail'&&waterside(x,y)?'waterside':g;});
  // Rails: every structure's top edges (collision.js), both gondola cables, and branches live.
  const cableLines=[-1,1].map(side=>{const r=gondolaLine.config.track_m/2,points=[];
    for(let d=0;d<=gondolaLine.length;d+=freerideConfig.grind.wire_step_m){const [x,y]=gondolaLine.at(Math.min(d,gondolaLine.length));points.push([x+gondolaLine.n[0]*side*r,y+gondolaLine.n[1]*side*r,gondolaLine.z(Math.min(d,gondolaLine.length))]);}
    return {kind:'wire',id:`cable${side}`,points};});
  // The Ghost Run: its boards, bales and rails stand from the start; the race itself is made once the folk are up.
  const raceCourse=await loadRace(fetchData,worldmap,rideHeight,walkHeight,hitTest.trunks);scene.add(raceCourse.course.group);let ghostRace=null;
  const grind=createGrindIndex([...hitTest.grindLines,...cableLines,...raceCourse.course.rails],freerideConfig,hitTest.branchesNear);
  const freerideRig=createFreerideRig(assets[freerideConfig.unicycle.asset],assets[freerideConfig.wing.asset],freerideConfig,characterConfig.flight_attachment?.position_m);scene.add(freerideRig.group);
  const localHost=/^(localhost|127\.0\.0\.1|\[::1\]|.+\.localhost)$/.test(location.hostname);
  if(localHost&&new URLSearchParams(location.search).get('review')==='tree-lineup')forest.makeReviewTree=adoptedForest.makeReviewTree;
  const experimentalParakite=localHost&&new URLSearchParams(location.search).has('rotational-parakite');
  // Parakite-only sites sit after the shared launches, so a launch index means the same thing in every mode.
  const practiceLaunch=experimentalParakite?flightConfig.parakite_practice_launch:null;
  const guidedSites=guided.courses.map(c=>({id:`course-${c.id}`,label:`Course · ${c.label}`,...c.launch,terrain_protection:false}));
  const parakiteSites=[...flightConfig.parakite_launches??[],...guidedSites,...practiceLaunch?[practiceLaunch]:[]];
  let boltzman=null;
  const practiceSite=practiceLaunch?flightConfig.launches.length+parakiteSites.length-1:-1;
  const playerFlight={...flightConfig,experimentalParakite,launches:[...flightConfig.launches,...parakiteSites]};
  // The maintenance yard prototype stays dormant until it is ready for players.
  const maintenanceYardEnabled=false;
  const yardPanel=document.getElementById('maintenance-yard');
  const salvage=maintenanceYardEnabled?createSalvageLayer({
    scene,panel:yardPanel,config:await fetchData('shared/activities/salvage.json'),height:walkHeight,hitTest,
  }):null;
  // The cat playing tag with him, for the camera's two-shot: set once the folk are up (below).
  let tagPartner=()=>null;
  // The neighbours (neighbours.js), set once the rest of play is up: what E does beside a cat or a parcel.
  let neighbours=null,talkScene=null,toyEffects=null,folkUp=null;
  let arena=null,ending=null,homePost=null,enterFestival=()=>{},leaveFestival=()=>{},festivalGate=-1;  // the festival's evening as a place (festival-arena.js)
  const ropeSwings=buildRopeSwings(groundAt,hitTest,gorge.ropes);scene.add(ropeSwings.group);
  const navigation=createNavigation(camera,canvas,controls,ground,playerFlight,worldmap,rig,hitTest,{config:rideConfig,surfaceAt:rideSurfaceAt,snowAt,height:rideHeight,rig:rideRig,meshes:rideMeshes},character,characterConfig,{huntPull:(p,dir)=>ecology.hunt.nearest(p,dir)?.pull,tagPartner:()=>tagPartner(),holds:findHolds,ropes:ropeSwings.near,tops:rockTops(stones.filter(r=>!r.scree&&!r.hold&&(r.deadfall?false:r.scale[0]>=1.1)),hitTest,groundAt),wagon:wagonRules,solids:s=>playerSolids(s),onRideCrash:e=>neighbours?.courier.spill(e.at,e.v),claimInteract:()=>!!(festivalGate>=0&&(leaveFestival(),true)||ghostRace?.near&&ghostRace.press()||navigation.mode==='walk'&&neighbours?.press()),freeride:{config:freerideConfig,rig:freerideRig,world:{height:rideHeight,traction:freeTraction,grind,hitTest,balance:balanceConfig,flight:flightConfig}},cameraPolicy,combatStun:()=>salvage?.state.stun>0,interact:player=>salvage?.interact(player),forestSpacingM:cameraSpacing.meanNearestM,walkHeight,floorHeight:walkHeight.floorHeight,characterHeight,balance:{config:balanceConfig,surfaceAt:balanceSurface},skate:skateRules.skate,skateRig:createSkates(character),firstPersonEye:()=>firstPerson.eye,firstPersonCollar:()=>firstPerson.collarBounds,firstPersonBody:body=>firstPerson.update({...body,grips:[flightRig.getGripWorld(1,leftGrip),flightRig.getGripWorld(-1,rightGrip)],air:navigation.sampleEnvironment(body.state.x,body.state.y,body.state.z)}),onFlightChange:syncFlightUI,flightPresentation:(pose,view,dt,effects)=>{const sample=paraSignals.update(pose,navigation.sampleEnvironment(pose.x,pose.y,pose.z),dt,effects,view);paraStreaks.update(sample,camera,view,effects);return sample;},haptics:()=>settings.get('vibration')});
  const yardPlayer=()=>{
    const s=navigation.state;
    return navigation.mode==='walk'&&(!s?.mode||s.mode==='ground')?s:null;
  };
  if(salvage){
    character.onStrike=charged=>salvage.strike(yardPlayer(),charged);
    yardPanel.querySelector('button').addEventListener('click',()=>salvage.interact(yardPlayer()));
    salvage.update(0,null);
  }
  walkingForest=()=>navigation.mode==='walk'&&(navigation.state?.mode??'ground')==='ground'&&navigation.state?.grounded===true;
  const groundModes=new Set(['walk','ski','unicycle']);
  groundForest=()=>groundModes.has(navigation.mode);
  climbingTrunk=()=>{
    if(navigation.mode!=='walk')return null;
    const state=navigation.state;
    if(state?.mode==='branch')return state.branch?.trunkBox?.id??null;
    return state?.mode==='climb'&&state.climbPhase!=='dismount'?state.trunkBox?.id??null:null;
  };
  // The world's generators turn in the same air the wing does. They are not
  // decoration on a timer: calm air slows them and the afternoon's up-valley
  // breeze slows them again, because both come from the shared field through
  // `sampleEnvironment`.
  const generators=buildGenerators({placement,assets,placements,config:generatorsConfig,air:(x,y,z)=>navigation.sampleEnvironment(x,y,z)});
  /** What he cannot walk through that moves: cats on foot beside him (but for a tag being acted out), and his wagon parked. */
  function playerSolids(s){
    const out=[],w=neighbours?.courier.wagon;if(!folkUp)return out;
    if(!folkUp.api.world.tag?.move)for(const c of folkUp.api.world.cats){const b=c.body.state;if(c.body.mode==='walk'&&Math.abs(b.x-s.x)<2&&Math.abs(b.y-s.y)<2&&Math.abs(b.z-s.z)<1.2)out.push({x:b.x,y:b.y,r:.28});}
    if(w&&!w.towing)out.push(...wagonDiscs(w));
    return out;
  }
  const folk=await createFolkLayer({fetchData,worldmap,placement,flightConfig,walkConfig:characterConfig.walk,height:walkHeight,ground:(x,y)=>ground.height(x,y),hitTest,gondola:gondolaLine,balance:{config:balanceConfig,surfaceAt:balanceSurface},assets,scene,camera,canvas,decodeImage});
  folk.api.world.surfaceAt=rideSurfaceAt;  // what the wagon's offer reads (shared/play/wagon.js)
  // The game of tag (shared/npc/tag.js): the session and its cats, the cats on their way, and who the camera watches
  // (the cat that is it, else the nearest one); null when there is no game and none coming.
  const tagView=()=>{
    // A game he has left (tag.js leave) goes on as the cats' own, unshown.
    const w=folk.api.world,t=w.tag?.out?null:w.tag,p=navigation.state;if(!p)return null;
    // Where it is drawn: in a tag move, where the move has it (up on someone's head, rolling on).
    const view=c=>{const m=t?.move&&act(t.move,c.id,folk.api.moveInfo,walkHeight),s=c.body.state;
      return {id:c.id,name:c.name,x:m?m.x:s.x,y:m?m.y:s.y,z:m?m.z:s.z,height:c.height_m??1.4};};
    const near=list=>list.slice().sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y));
    const coming=near(w.cats.filter(c=>c.body.mode==='walk'&&c.activity==='chase'&&c.step?.kind==='go'&&c.step.to==='player').map(view));
    const ended=w.tagLast&&!w.tagLast.out&&w.time-w.tagLast.ended<1?w.tagLast:null;
    if(!t)return coming.length||ended?{session:null,ended,it:null,cats:[],coming,partner:coming[0]??null,left:null,tags:0,count:null}:null;
    const cats=t.cats.map(id=>view(w.cats.find(c=>c.id===id)));
    // Who is it changes when the move has played out, as the rules flip it (the user's call, 2026-12-05).
    return {session:t,it:t.it,cats,coming,partner:cats.find(c=>c.id===t.it)??near(cats)[0]??null,left:Math.max(0,t.until-w.time),tags:t.tags,
      count:t.count&&w.time<t.count.until?t.count.id:null};
  };
  // The camera's two-shot only takes a cat within TAG_SHOT_M of him. After fast travel the game goes on in the
  // village, and every frame its sight tests ran a ray kilometres long through every trunk and dwelling there.
  const TAG_SHOT_M=60;
  tagPartner=()=>{const c=tagView()?.partner,s=navigation.state;return c&&s&&Math.hypot(c.x-s.x,c.y-s.y)<=TAG_SHOT_M?c:null;};
  folkUp=folk;
  // Kuri, who goes where Ronin goes (shared/npc/buddy.js). Up a tree, on a ride or in the air Ronin is `away`: Kuri waits, and finds him again.
  const buddy=createBuddyLayer({config:buddyConfig,bible:buddyBible,story:buddyStory,home:placement.instances.find(i=>i.tags?.includes(buddyConfig.home.tag)).position_m.slice(0,2),asset:assets[buddyConfig.asset],walk:characterConfig.walk,height:walkHeight,drawnHeight:characterHeight,hitTest,scene,camera,canvas,log:runLog});
  folk.api.world.buddy=buddy.buddy;  // his needs and memories are saved with the cats' (memory.js)
  // What is true for him now: the story's facts, and the hour.
  const buddyFacts=()=>[...storyFacts(neighbours.courier.story,'kuri',0),...(['dusk','twilight','bluehour','moon'].includes(lightName)?['night']:[]),...(lightName==='fog'?['fog']:[])];
  const buddyPlayer=()=>{const s=navigation.state;if(!s||arena?.busy||openingFlight.flying)return null;  // he comes, and says his first hello, once the opening is over
    return {...s,speed:s.speed??0,heading:s.heading??0,mode:navigation.mode==='walk'&&['ground','swim','stair','wall'].includes(s.mode??'ground')?'ground':'away',flying:!!flightConfig.modes[navigation.mode]&&s.grounded===false};};
  // Cabins run on the folk world's clock, so the cats ride in the cabins drawn.
  const gondola=createGondolaLayer({line:gondolaLine,scene,navigation,clock:()=>folk.api.world.time,panel:document.getElementById('gondola-panel')});
  const [organoidConfig,organoidMaterial,organoidMesh,organoidLow,organoidHigh,organoidCues,organoidVoice]=await Promise.all([
    fetchData('shared/npc/organoid.json'),
    fetchData('shared/geometry/organoid/material.json'),
    fetchData('shared/geometry/organoid/shell.glb',false),
    fetchData('shared/geometry/organoid/density-38.r8.gz',false),
    fetchData('shared/geometry/organoid/field-76.r8.gz',false),
    fetchData('client/web/assets/audio/organoid/cues.json'),
    fetchData('client/web/assets/audio/organoid/dialogue.mp3',false),
  ]);
  checkVersion(organoidConfig,1,'Organoid encounter');
  checkVersion(organoidMaterial,1,'Organoid material');
  const organoidActor=await createOrganoid(organoidMaterial,parseGLB(organoidMesh).primitives[0].geometry,organoidLow,organoidHigh);
  // The lake's baked reflection probes (reflections.js); a bake older than the world it shows is not used.
  const probeManifest=await fetchData(PROBE_FILE).catch(()=>null);
  const probeData=probeManifest?await loadProbes(probeManifest,path=>fetchData(path,false),new Map(manifest.fetched.map(e=>[e.path,e.sha256]))):null;
  if(probeData?.stale.length)console.warn(`Lake reflection probes are stale (${probeData.stale.join(', ')}); rerun client/web/tools/bake-reflections.cjs`);
  // After the last fetchData, so each loaded file is checked against the bytes used.
  status.textContent='Checking world bytes…';
  const verifiedFiles=await verifyFetched(manifest.fetched,observed);
  // Full/half Cat Ronin (button, C, or ?cat=half): presentation and camera only;
  // speeds, jumps and collision stay full size. A start for a shrink/grow mechanic.
  const catSize=document.getElementById('cat-size'),HALF_CAT=.52;
  const toggleCatSize=()=>{characterConfig.scale=characterConfig.scale===1?HALF_CAT:1;character.setScale(characterConfig.scale);const half=characterConfig.scale!==1;catSize.textContent=half?'Cat: half size':'Cat: full size';catSize.setAttribute('aria-pressed',String(half));};
  catSize.addEventListener('click',toggleCatSize);
  window.addEventListener('keydown',e=>{if(e.code==='KeyC'&&document.body.dataset.uiMode!=='player'&&!e.repeat&&!e.metaKey&&!e.ctrlKey&&!/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))toggleCatSize();});
  if(new URLSearchParams(location.search).get('cat')==='half')toggleCatSize();
  const clothAir=new T.Vector3(),clothFloor=new T.Vector3(),clothUp=new T.Vector3(),clothInverse=new T.Quaternion();
  rig.userData.flightUpdate=(dt,state,presentation={})=>{
    if(!(presentation.grounded??state.grounded)){flightRig.update(dt,state,presentation);return;}
    rig.updateMatrixWorld(true);clothInverse.copy(rig.quaternion).invert();
    const air=navigation.sampleEnvironment(state.x,state.y,state.z+2);
    clothAir.set(air.wx,air.lift,-air.wy).applyQuaternion(clothInverse);
    clothUp.set(0,1,0).applyQuaternion(rig.quaternion);
    flightRig.update(dt,state,{...presentation,localAir:presentation.localAir??clothAir,groundAt:presentation.groundAt??((x,z)=>{
      let y=0;
      for(let i=0;i<3;i++){
        clothFloor.set(x,y,z).applyMatrix4(rig.matrixWorld);
        y+=((characterHeight(clothFloor.x,-clothFloor.z)??0)-clothFloor.y)/Math.max(.2,clothUp.y);
      }
      return y;
    })});
  };
  // Everything touching the water this frame (water-contact.js): the cat's paws, every wing, the animals.
  const waterContacts=createWaterContacts((x,y)=>walkHeight.waterAt(x,y)??rillAt(x,y)),pawContacts=pawSource(character.object);
  const wingContacts=[...Object.entries(flightRig.wings).map(([name,w])=>meshSource(w.mesh,'wing.'+name)),
    ...freerideRig.wing.children.filter(c=>c.isMesh).map(m=>meshSource(m,'wing.speed',{radius:.1}))];
  // The contacts' live ripples and trails (water-ripples.js); they replace the ecology's drawn rings.
  const waterRipples=createWaterRipples(renderer),waterWaves=createWaterWaves(renderer),plungeFx=createPlungeFx(scene);let wasPlunging=false,breathIn=3;
  // The catch: a puff of bubbles where it is taken, and the water breaking as he brings it up.
  ecology.hunt.onEvent=e=>{const s=navigation.state;if(e.event==='fish_caught')plungeFx.breath(e.at[0],e.at[2],-e.at[1],style.waterSurface.value);else if(e.event==='fish_surfaced')waterContacts.splash(s.x,s.y,style.waterSurface.value,{radius:.35,strength:e.big?.8:.5,kind:'fish'});};
  const soundscape=createSoundscape(habitats,treeSpots(placement.instances),chargeBytes,organoidVoice,{worldmap,rafts:aquatic.rafts,rills,riverSurface,contacts:waterContacts}),cameraShake=new T.Vector3();
  // Tumble Hill: its props answer a katana blow (on the blade's swish) and a body running,
  // tumbling or rolling into them (shared/play/reactions.json).
  const play=createPlayProps({hill:tumbleHill,table:reactionTable,height:characterHeight,scene,cue:name=>soundscape.cue(name)});
  const organoid=stageOrganoid({config:organoidConfig,clips:organoidCues,actor:organoidActor,scene,camera,canvas,
    navigation,character,characterScale:()=>characterConfig.scale,height:characterHeight,hit:hitTest,waterAt:walkHeight.waterAt,
    instances:placement.instances,hill:tumbleHill.fall_line_xy_m,playProps:play.props,sun:style.sun.value,soundscape,panel:document.getElementById('organoid-scene')});
  // The Organoid as guide: tips about the thing the player is standing near, on the ground only.
  const tutor=stageOrganoidTutor({config:organoidConfig,organoid,soundscape,clip:organoidCues[organoidConfig.tutor.call.clip],
    panel:document.getElementById('organoid-tip'),navigation,characterScale:()=>characterConfig.scale,
    anchors:{get tag(){const g=tagView(),p=navigation.state;return g&&!g.ended?[[p.x,p.y]]:[];},  // wherever he is, while a cat plays or comes to play
      'tumble-hill':tumbleHill.fall_line_xy_m,gondola:gondolaLine.stations.map(s=>s.xy_m)}});
  boltzman=createBoltzmanGuide({scene,organoid,soundscape,onFinish:()=>neighbours?.courier.did({event:'course_flown'}),points:createCoursePoints(),env:{ground:(x,y)=>navigation.sampleFloor(x,y),
    clear:(x,y,z,r=3)=>!hitTest([x,y,z],[x,y,z],r)&&!hitTest.soft?.([x,y,z],r).length}});
  // A failed run on a course is over at once: no fall to sit through. One soft blink hides the cut.
  const respawnVeil=Object.assign(document.createElement('div'),{className:'respawn-veil'});document.body.append(respawnVeil);
  function retryCourse(){navigation.resumeFlight(boltzman.respawn());respawnVeil.getAnimations().forEach(a=>a.cancel());if(!still())respawnVeil.animate([{opacity:.85},{opacity:0}],{duration:420,easing:'ease-out'});}
  const visitors=createVisitorWatch({ecology,character,navigation,camera,focusEl:document.getElementById('focus'),coverAt:forestFloor.coverAt,coverEl:document.getElementById('cover')});
  character.onCue=name=>{soundscape.cue(name);if(['swish','swish_heavy','spin','impact'].includes(name)&&navigation.mode==='walk'){
    const s=navigation.state,from=[s.x,s.y],heading=s.heading??0,hits=play.swing(from,heading);let plant=false;
    // Grass, fern and petal clippings along the blade's arc: decoration only, the plants are untouched.
    if(name!=='impact'){const ahead=[s.x+Math.cos(heading),s.y+Math.sin(heading)];
      plant=play.clippings(from,heading,{grass:coverAmount(grassCover,...ahead),fern:forestFloor.coverAt(ahead[0],ahead[1],s.z)},name!=='swish')>0;}
    neighbours?.whacked({kinds:hits.map(id=>play.props.find(p=>p.live.id===id)?.live.kind),plant});}};
  const ropeCues=createRopeCues(),caption=createCaptions({camera,on:()=>settings.get('captions')});
  {const play=soundscape.cue;soundscape.cue=(name,step)=>{if(name==='orb_call')caption('Boltzman calls');play(name,step);};}
  const foleyEvents=createFoleyEvents(name=>soundscape.cue(name));
  // Tag, voiced: the cat's own call (the accepted Meow Cat #2 recording, varied per moment), his breath, and a soft signal.
  // The spotlight's second opening, to the cat playing tag.
  let tagSight=null;const tagSightAt=new T.Vector3();
  // A cat that is heard is seen to do it: its mouth goes with every meow (acting.js).
  const mouthMeow=(at,voice)=>{const {delay,seconds}=meowSpan(voice);if(at===navigation.state)character.meow(seconds,delay);else folk.api.meow(at,seconds,delay);};
  {const play=soundscape.meow;soundscape.meow=(at,voice)=>{const heard=play(at,voice);if(heard)mouthMeow(at,voice);return heard;};}
  // Tag voices: every one is the accepted Meow Cat #2 recording, sliced, bent and warbled (audio.js meow), and Ronin's
  // own effort cues. The scuffles are played for comedy. Not yet reviewed by ear: docs/design/CHARACTER-AUDIO.md.
  // Etiquette (shared/npc/etiquette.js): run straight at a cat and it gives the startled call as it hops back.
  folk.api.listen(e=>{if(e.event==='tag_left'&&e.how==='called')tagShow.called();if(e.event==='startled'){const c=folk.api.world.cats.find(c=>c.id===e.cat);if(c)caption(`${c.name} yelps`,c.body.state);if(c)soundscape.meow(c.body.state,e.hop?true:{rate:1.15,length:.25,gain:.5});}});
  const tagShow=createTagPresentation({scene,camera,parent:canvas.parentElement,sound(kind,at,detail){
    const m=(o)=>soundscape.meow(at,o),chirp=(o={})=>m({offset:0,length:.18,rate:1.45,gain:.55,...o});
    if(kind==='coming')m({rate:1.04,gain:.6});
    else if(kind==='start')m({rate:1.08,gain:.7});
    else if(kind==='joining')chirp({gain:.4});
    else if(kind==='join'){chirp();chirp({delay:.16,rate:1.6,gain:.45});}
    else if(kind==='taunt'){m({rate:1.12,gain:.45});caption('A taunt',at);}
    else if(kind==='you_it'){soundscape.cue('tag_it');}
    else if(kind==='them_it'){soundscape.cue('tag_free');}
    else if(kind==='quit')m({rate:.78,gain:.5,bend:[.82,.74,.6]});  // a long, deflating sigh
    else if(kind==='end')m({rate:.9,gain:.6});
    // Leaving the game, by how it went (tag.js leave).
    else if(kind==='time_out')m({rate:.86,gain:.6,bend:[1.05,.78]});  // a huff as it stops short
    else if(kind==='handed'){soundscape.cue('tag_free');chirp({delay:.2});}
    else if(kind==='bye'){chirp({rate:1.3});chirp({delay:.18,rate:1.55,gain:.4});}
    else if(kind==='far')m({rate:1.05,gain:.45});  // a call from where it is, faint with distance
    else if(kind==='waved_off')m({rate:.8,gain:.5,bend:[.92,.72]});
    else if(kind==='tag'){
      const {move,player,victim}=detail,ronin=detail.tagged==='player';
      if(move==='tap'){chirp({rate:1.3,length:.28});if(ronin)soundscape.cue('grunt1');}
      else if(move==='bump')m({offset:.05,length:.3,bend:[.95,1.25],gain:.6});
      else if(move==='pounce'){m({length:.45,bend:[1,1.5],gain:.7});if(ronin)soundscape.cue('grunt2');}
      else if(move==='tumble'){
        // A scrap: chopped mrr-mrr-mrrs at all pitches, then one long, wobbling yowl as they roll.
        [1.6,.85,1.45,.8,1.7,.95].forEach((rate,i)=>m({offset:.06*i,length:.1,rate,gain:.6,delay:.07*i}));
        soundscape.meow(victim,{rate:.62,bend:[.62,.5,.88],vibrato:{hz:7,depth:.08},gain:.7,delay:.5});
        if(player)['grunt1','grunt2','grunt1'].forEach((c,i)=>setTimeout(()=>soundscape.cue(c),300+i*380));
      }else if(move==='head_bite'){
        // The kitten's nom-nom-nom on top, and below a yowl that flaps along with the arms.
        [0,.17,.34,.9,1.07].forEach(d=>m({offset:.02,length:.08,rate:1.9,gain:.5,delay:.55+d}));
        if(ronin)['grunt2','grunt1','grunt2','grunt1'].forEach((c,i)=>setTimeout(()=>soundscape.cue(c),600+i*330));
        else soundscape.meow(victim,{rate:.75,bend:[.8,.6,.9,.55],vibrato:{hz:9,depth:.13},gain:.7,delay:.6});
      }
    }
  }});
  // Leaving tag (tag.js leave: N, the D-pad's down, or fast travel): the rules say who minds and how; the presentation
  // says it to him, and Ronin waves, or throws a paw up at the one chasing him (the insect shoo's raise, held).
  let leaveGesture=null,padLeave=false,padToy=false;
  function leaveTag(how){
    const w=folk.api.world,left=folk.api.tag.leave(w,how);if(!left)return false;
    const c=w.cats.find(c=>c.id===left.cat),s=navigation.state;
    tagShow.left({...left,name:c?.name,seekName:w.cats.find(o=>o.id===left.seek)?.name,at:c&&{x:c.body.state.x,y:c.body.state.y,z:c.body.state.z}},s);
    if(how==='quit'){
      const halt=['chased','it'].includes(left.situation);leaveGesture={kind:halt?'up':'wave',t:0};
      if(halt&&s){s.vx=0;s.vy=0;s.speed=0;}
    }
    return true;
  }
  const canLeave=()=>navigation.mode==='walk'&&!navigation.suspended&&!talkScene?.cinematic&&!ending?.cinematic;
  window.addEventListener('keydown',e=>{if(e.code==='KeyN'&&!e.repeat&&!e.metaKey&&!e.ctrlKey&&!/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)&&canLeave())leaveTag('quit');});
  function stepLeave(dt){
    const pad=gamePad(),down=!!pad?.buttons[13]?.pressed,toy=!!pad?.buttons[12]?.pressed;
    if(down&&!padLeave&&canLeave())leaveTag('quit');padLeave=down;
    if(toy&&!padToy){if(flightConfig.modes[navigation.mode])seeWind();else neighbours?.useToy();}padToy=toy;  // A7: D-pad up uses the toy in his hands (left is the unicycle)
    if(!leaveGesture)return;
    const g=leaveGesture,span=g.kind==='up'?1.2:1.7;g.t+=dt;
    if(g.t>=span){leaveGesture=null;character.gesture.shoo=0;character.gesture.wave=0;return;}
    // In over a quarter second, out over the last third; the wave's flick (character.js) swings three times a second.
    const w=Math.min(1,g.t/.25,(span-g.t)/.35);
    character.gesture.shoo=Math.max(character.gesture.shoo,w);character.gesture.wave=g.kind==='wave'?.42+1.885*g.t:0;
  }
  // A tag move with the player in it: he is held still while it is acted out (tag-moves.js), then left where it ends.
  let tagHold=null;
  // Interpret existing physical/stamped facts; never infer a material from color.
  // Unclassified bare ground uses a restrained earth/grit texture, not a new world tag.
  function footstepSurface(s){
    if(s.mode==='branch')return 'wood';
    if(ice.on)return walkHeight.iceAt(s.x,s.y)!=null?'stone':'snow';
    return ({snow:'snow',stone:'stone',trail:'gravel',grass:'grass',litter:'grass'})[groundSurface(s.x,s.y)]??'gravel';
  }
  let foleySpeed=0;
  function updateFoley(dt){
    const s=navigation.state;for(const name of ropeCues(navigation.mode==='walk'?s:null))soundscape.cue(name);if(organoid.active||!s||navigation.mode==='orbit'){foleyEvents.reset();foleySpeed=0;return;}
    const action=character.bodyAction,clip=action?.getClip();
    foleyEvents.update({mode:navigation.mode,activity:s.mode,x:s.x,y:s.y,z:s.z,speed:s.speed??0,
      grounded:!!s.grounded,swimPhase:s.swimPhase,turnRate:s.turnRate,accel:dt>0?((s.speed??0)-foleySpeed)/dt:0,
      feet:character.footContacts,bark:character.contacts.filter(c=>c.target==='bark').map(c=>c.bone),
      clip:clip?.name,cycle:clip?Math.floor(action.time/clip.duration*2):0,surface:footstepSurface(s)},dt);
    foleySpeed=s.speed??0;
  }
  const soundButton=document.getElementById('sound');
  const windWaterToggle=document.getElementById('wind-water-audio');
  soundscape.setWindWaterEnabled(windWaterToggle.checked);
  windWaterToggle.addEventListener('change',()=>soundscape.setWindWaterEnabled(windWaterToggle.checked));
  const journal=document.getElementById('loading-screen');
  const unlockSound=event=>{
    // Entry resumes audio directly, and touches on the loading journal leave it quiet.
    if(event&&(!event.isTrusted||!journal.hidden||event.target.id==='loading-begin'))return;
    soundscape.unlock().catch(error=>console.warn('Tumbler could not start audio',error));
  };
  window.addEventListener('click',unlockSound);window.addEventListener('keydown',unlockSound);
  soundButton.addEventListener('click',async e=>{const enabled=await soundscape.toggle();e.target.textContent=enabled?'Sound on':'Sound off';e.target.setAttribute('aria-pressed',String(enabled));});
  const modeSelect=document.getElementById('activity'),siteSelect=document.getElementById('launch-site');
  const rideModes=Object.keys(rideConfig.modes);
  let scenicCourse=null,scenicProgress=null;
  const paraGuide=createParaGuide(document.getElementById('para-guide'),camera);
  const courseRetry=document.getElementById('course-retry');
  const onPracticeFlight=()=>practiceSite>=0&&navigation.mode==='parakite'&&siteSelect.value===String(practiceSite);
  courseRetry.addEventListener('click',()=>{if(onPracticeFlight()||(scenicCourse||boltzman?.course)&&flightConfig.modes[navigation.mode])setActivity(navigation.mode);});
  function showStarts(mode){
    const list=mode==='unicycle'?freerideConfig.starts.map(s=>[s.id,s.label]):rideModes.includes(mode)?rideConfig.starts.filter(s=>s.mode===mode).map(s=>[s.id,s.label]):flightConfig.launches.map((l,i)=>[String(i),l.label]);
    if(mode==='parakite')list.push(...parakiteSites.map((l,i)=>[String(flightConfig.launches.length+i),l.label]));
    const key=list.map(([id])=>id).join();if(siteSelect.dataset.key===key)return;
    siteSelect.replaceChildren(...list.map(([id,label])=>new Option(label,id)));siteSelect.dataset.key=key;
  }
  const helps={orbit:'Drag to orbit · Right-drag to pan · Wheel to approach',fly:'WASD: fly · Mouse: look (click to capture, Esc to release) · R: up · F: down · Hold Shift: slow',walk:'WASD: run · stick: walk, push fully to run ·Space / A: jump or wall push · Shift / LB: tuck and roll down a slope · Shift in water: dive toggle · F / Y: katana · Click / Q / pad B: slash · Hold R / RT: charge, release to cleave · Ctrl / R3: dodge or slide · Jump out of a slide to bound · Shift + Ctrl / LB + R3: dodge while running · I / RB: work on equipment · E / X: reharness · B: unicycle · P: speed wing · walk into a trunk to climb it · Drag / right stick: look',
    parakite:'A/D steer · W dive / S flare · Drag to look · Launch to restart',
    ski:'A/D carve · W pole · S snowplough · Shift tuck ·Space hop · V view · Pad: stick, RT/LT, A hop, B tuck, Y view',
    unicycle:'A/D steer · W pedal · S brake / back-pedal · X dig in (grip) · Space hop (dig first: higher) · hop onto rails, edges, cables, branches and steer to balance · B unicycle · P speed wing (in the air: W bar, S flare) · Shift tuck · V view · Pad: stick, RT/LT, LB dig, A hop, D-pad ◀ unicycle ▶ wing'};
  function syncFlightUI(mode,site,weather){
    scenicCourse=flightConfig.modes[mode]&&site!=='here'?speedflying?.courses.find(c=>c.launch_id===flightConfig.launches[site]?.id)??null:null;
    scenicProgress=null;
    boltzman?.start(mode==='parakite'&&site!=='here'?guided.courses.find(c=>`course-${c.id}`===playerFlight.launches[site]?.id)??null:null);
    modeSelect.value=mode;document.body.dataset.flying=String(!!flightConfig.modes[mode]);
    // A wing hooked in where he stands, or launched from a tree, started at no named site: say so.
    if(flightConfig.modes[mode]){showStarts(mode);if(site==='here'){if(!siteSelect.querySelector('option[value="here"]'))siteSelect.append(new Option('Where you stand','here'));siteSelect.value='here';}else siteSelect.value=String(site);}
    document.getElementById('weather').value=weather;updateHelp(mode);
  }
  function updateHelp(mode){
    const rotating=mode==='parakite';
    document.body.dataset.rotationalFlight=String(rotating);
    const travel=mode==='parakite'?'forward: raise handles / dive · back: pull / flare':'forward: speedbar · back: brakes';
    const power=mode==='paramotor'?' · LB/RB: motor':'';
    const flightHelp=`Stick ${travel} · LT/RT: independent handles${flightConfig.modes[mode]?.solver==='rotational'?'':' · B + steer: wingovers'}${power} · Y: view · Land then X: unhook · A: launch / air retry · D-pad: wing / ridge · Menu: weather`;
    const pad=!!menuPad();
    const keyboardFlight=`A/D: ${mode==='parakite'?'weight shift + outside release':'weight shift + inside brake'} · W/S: ${mode==='parakite'?'raise handles / pull to flare':'speedbar / brakes'} · J/K: independent handles${flightConfig.modes[mode]?.solver==='rotational'?'':' · Shift + steer: wingovers'}${mode==='paramotor'?' · R/F: motor':''} · V: view · E: unhook on safe ground · Space: ground launch · Launch: restart`;
    const parakiteHelp=pad?'Left stick to fly · Y changes view · A retries in the air':'A/D steer · W dive · S pull · V changes view';
    document.getElementById('help').textContent=rotating?parakiteHelp:flightConfig.modes[mode]?(pad?flightHelp:keyboardFlight):pad&&mode==='orbit'?'A: take flight · D-pad: wing / ridge · Menu: weather':(helps[mode]??helps.orbit);
  }
  /** Freeride HUD: what he is on, speed, the ground's grip, poise, and the rail or tumble. */
  function freerideReadout(s){
    const kit=`${s.mount==='unicycle'?'Unicycle':'On foot'}${s.wing?' + speed wing':''}`,speed=Math.hypot(s.vx,s.vy,s.vz)*3.6;
    const bar=(v,n=10)=>'▮'.repeat(Math.round(Math.max(0,Math.min(1,v))*n))+'▯'.repeat(n-Math.round(Math.max(0,Math.min(1,v))*n));
    const head=`${kit} · ${speed.toFixed(0)} km/h · ${Math.round(s.startZ-s.z)} m down · ${(s.distance/1000).toFixed(2)} km`;
    if(s.tumble){const b=s.tumble.balance;return `${head}\nDown (${b.phase}) · recovery ${bar(s.tumble.recover)}${s.tumble.recover>=freerideConfig.tumble.pop_ready?' · JUMP!':''}\n${navigation.message}`;}
    if(s.grind){const lean=s.grind.phi/freerideConfig.grind.fall_rad,n=9,i=Math.round((lean+1)/2*(n-1));
      return `${head}\nGrinding ${s.grind.kind} · ${s.grindDistance.toFixed(1)} m · balance ${[...Array(n)].map((_,k)=>k===i?'●':k===(n-1)/2?'|':'·').join('')}`;}
    const ground=s.grounded?`${freerideConfig.surfaces[s.surface]?.label??s.surface} · grip ${s.mu.toFixed(2)}${s.dig>.5?' (dug in)':''}${s.slip>.05?` · sliding ${Math.round(s.slip*100)}%`:''}`:'airborne';
    return `${head}\n${ground} · poise ${bar(s.poise)}${navigation.message?`\n${navigation.message}`:''}`;
  }
  function setActivity(mode,{shadow=true}={}){
    if(organoid.active)return;
    if(mode==='gondola'){gondola.goTo(gondolaLine.stations[0].id);modeSelect.value='walk';updateHelp('walk');canvas.focus();updateShadow(true);return;}
    // A fresh choice starts at a named site; "where you stand" only describes a wing already hooked in.
    if(siteSelect.value==='here'){siteSelect.querySelector('option[value="here"]').remove();siteSelect.selectedIndex=0;}
    showStarts(mode);navigation.select(mode,siteSelect.value);mode=navigation.mode;modeSelect.value=mode;document.body.dataset.flying=String(!!flightConfig.modes[mode]);
    updateHelp(mode);
    document.getElementById('launch').textContent=mode==='ski'?'Drop in ↘':mode==='unicycle'?'Ride ↘':'Launch ↗';
    canvas.focus();if(shadow)updateShadow(true);}
  window.addEventListener('gamepadconnected',()=>updateHelp(navigation.mode));
  window.addEventListener('gamepaddisconnected',()=>updateHelp(navigation.mode));
  modeSelect.addEventListener('change',e=>setActivity(e.target.value));
  siteSelect.addEventListener('change',()=>{if(siteSelect.value==='here')return;siteSelect.querySelector('option[value="here"]')?.remove();if(rideModes.includes(navigation.mode)||navigation.mode==='unicycle'||flightConfig.modes[navigation.mode])setActivity(navigation.mode);});
  document.getElementById('launch').addEventListener('click',()=>{if(flightConfig.modes[navigation.mode]&&navigation.state.grounded){navigation.launchHere();return;}setActivity(['orbit','fly','walk'].includes(modeSelect.value)?'paraglider':modeSelect.value);if(flightConfig.modes[navigation.mode]&&navigation.state.grounded)navigation.launchHere();});
  // The bearing is where the wind comes from; it blows toward the opposite one, and north is scene -z.
  // Wind vision: G in flight. Once a visit it comes by itself, a few seconds after the first launch.
  const windVision=createWindVision(renderer,camera,{air:(x,y,z)=>navigation.sampleEnvironment(x,y,z),floor:(x,y)=>ground.height(x,y)??0});
  let windShown=false,windAloft=0;
  const seeWind=()=>{const s=navigation.state;if(flightConfig.modes[navigation.mode]&&s&&windVision.look(new T.Vector3(s.x,s.z,-s.y)))windShown=true;};
  window.addEventListener('keydown',e=>{if(e.code==='KeyG'&&!e.repeat&&!e.metaKey&&!e.ctrlKey&&!document.body.dataset.menu&&!/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))seeWind();});
  const airCues=createAirCues((x,y,z)=>navigation.sampleEnvironment(x,y,z),ground,{renderer});
  const meadowWind=navigation.fixedEnvironmentSampler({horizontalOnly:true});
  const cloudOrb=createCloudOrb({atmosphere:worldmap.atmosphere,style,floor:(x,y)=>ground.height(x,y)??0});scene.add(cloudOrb.mesh);
  const meadowAir=createMeadowAir(meadowWind.sample,ground,{
    x:cover.offsetX,z:-(cover.offsetY+cover.quad*cover.resolution),span:cover.quad*cover.resolution,
  });
  meadowAir.update(0);
  const windFrom = worldmap.wind.direction_deg * Math.PI / 180; style.wind.value.set(-Math.sin(windFrom), Math.cos(windFrom));style.cloudWind.value.copy(style.wind.value);
  const sky = makeSky(); scene.add(sky);
  const weatherSelect=document.getElementById('weather');
  weatherSelect.replaceChildren(...Object.entries(flightConfig.weather).map(([id,w])=>new Option(w.label,id)));weatherSelect.value=navigation.weather;
  weatherSelect.addEventListener('change',()=>navigation.setWeather(weatherSelect.value));
  const challengeSelect=document.getElementById('flight-challenge');
  challengeSelect.replaceChildren(new Option('Free flight',''),...Object.entries(flightConfig.challenges??{}).map(([id,c])=>new Option(c.label,id)));
  challengeSelect.addEventListener('change',()=>navigation.setChallenge(challengeSelect.value));
  const parakitePractice=createParakitePractice({navigation,canvas,challenge:challengeSelect,
    panel:document.getElementById('para-practice'),open:document.querySelector('[data-practice-open]')});
  const motionSelect=document.getElementById('motion');
  // The development panel shows and sets the player's own motion and vibration.
  const hapticsToggle=document.getElementById('haptics'),MOTION={full:'1',subtle:'.35',reduced:'0'};
  motionSelect.addEventListener('change',()=>{
    const motion=Object.keys(MOTION).find(k=>MOTION[k]===motionSelect.value);settings.set('reducedMotion',motion==='reduced');if(motion!=='reduced')settings.set('motion',motion);});
  const applyMotion=()=>{const v=MOTION[motionOf(settings)];motionSelect.value=v;navigation.setEffects(Number(v));};
  hapticsToggle.addEventListener('change',()=>settings.set('vibration',hapticsToggle.checked));
  settings.drive({
    motion:applyMotion,reducedMotion:applyMotion,
    vibration:v=>{hapticsToggle.checked=v;},
    volume:v=>soundscape.setMix({volume:v/100}),music:v=>soundscape.setMix({music:v/100}),windWater:v=>soundscape.setMix({windWater:v/100}),bothEars:v=>soundscape.setMix({bothEars:v}),
    lookSpeed:v=>navigation.setLook({speed:v/100}),invertLook:v=>navigation.setLook({invert:v}),hold:v=>navigation.setHold(v==='once'),
  });
  const pilotPostureSelect=document.getElementById('pilot-posture');
  pilotPostureSelect.addEventListener('change',()=>navigation.setPilotMotion(pilotPostureSelect.value));
  // Clouds march a quarter of their pixels a frame and reproject the rest; `?cloudMarch=full` marches every pixel, as before.
  // Edge smoothing is 4 samples everywhere (the user's verdict, 2026-12-14): grass suffers without it.
  const cloudPass=createCloudPass(renderer,scene,camera,worldmap.atmosphere,ground,{march:new URLSearchParams(location.search).get('cloudMarch')==='full'?'full':'reproject',samples:4});
  // Boltzman's glass, smoke and rings go on after the clouds, which would otherwise be drawn over them.
  cloudPass.over.objects=[organoidActor.mesh,boltzman.fx.group];
  // Cat fur (cat-fur.js): a combed nap and locks that stand at the outline, on every cat; arms, legs, paws, feet and tails fray
  // in the finished frame instead (cat-fur-frame.js). '' is the old fur (four shells on the Ronin), kept for comparison.
  markCat(character.object);markCat(scene.getObjectByName('cat_folk'));for(const layer of meadow.layers)keepCoverage(layer.material);
  const furFrame=createFurFrame(renderer,scene,camera,cloudPass.opaque,cloudPass.over),furSubject=new T.Vector3();
  const catFur=createCatFur([character.object,...scene.getObjectByName('cat_folk').children],{ronin:character.object});
  const setFur=kind=>{catFur.set(kind);folk.api.refreshDetail();};setFur('fins');
  // Strands are fixed to the cat being played, or to where the orbit camera looks.
  const furFocus=()=>{const s=navigation.state;return navigation.mode==='orbit'||navigation.mode==='fly'||!s?furSubject.copy(controls.target):furSubject.set(s.x,s.z+.7,-s.y);};
  /** The world, with the fur's frayed outline when the cats wear it. A `target` (para-pass.js) takes the picture before tone mapping. */
  function renderWorld(options){
    if(catFur.kind!=='fins'||!furFrame.supported||options.submerged){cloudPass.render(options);return;}
    const hdr=furFrame.begin();try{cloudPass.render({...options,target:hdr});}finally{furFrame.end();}
    furFrame.render(furFocus(),options.target,!!options.target);
  }
  // The lake mirrors what stands around it. Field notes chooses how: off (the painted
  // reflection), Mirror (the world redrawn upside down, mirror.js) or Layered (reflections.js).
  const lakeMesh=water.getObjectByName('lake'),lakeLevel=worldmap.water.bodies.find(b=>b.kind==='lake')?.surface_z_m;
  const reflectionSelect=document.getElementById('lake-reflections');
  const mirrorKeep=[horizonRange,terrain.group,geology?.group,riverGranite.group,gorgeGranite.group,falls?.group,placements.group,forest.group];
  const mirror=lakeMesh&&lakeLevel!=null?createMirror(renderer,{level:lakeLevel,lake:lakeMesh,sky,clouds:cloudPass.volumes,trees:forest.group,keep:mirrorKeep}):null;
  // Movers reflect as stand-ins in a small live pass; everything else static comes from the screen and the probes.
  const folkGroup=scene.getObjectByName('cat_folk'),cabins=scene.getObjectByName('gondola_cabins');
  const insects=ecology.group.children.filter(m=>m.isInstancedMesh&&!/river_fish|fish_tail|frog/.test(m.name));
  // Glass (domes, skybridges) is drawn after the snapshot and left out of the bake: the live pass draws it.
  const glass=[];placements.group.traverse(o=>{if(o.isMesh&&o.material.transparent)glass.push(o);});
  const wingsOf=root=>{const found=[];root?.traverse(o=>{if(o.isMesh&&/_fabric$/.test(o.name))found.push(o);});return found;};
  const movers=createMovers({
    figures:()=>[character.object,buddy.object,...(folkGroup?.children.filter(o=>o.name!=='player_parafoil')??[])],
    wings:()=>[...wingsOf(flightRig.group),...wingsOf(folkGroup)],
    instanced:()=>insects.filter(m=>m.name==='flight/bee.glb'),
    live:[cabins,rideRig,freerideRig.group,falls?.group,...glass,...insects.filter(m=>m.name!=='flight/bee.glb'&&!(m.name===''&&!m.material.transparent))],
    roots:()=>[character.object,buddy.object,flightRig.group,rideRig,freerideRig.group,folkGroup,cabins,...insects],
  });
  const layered=lakeMesh&&lakeLevel!=null?createReflections(renderer,{level:lakeLevel,lake:lakeMesh,sky,clouds:cloudPass.volumes,opaque:cloudPass.opaque,movers}):null;
  if(layered){scene.add(layered.snapshot.marker);layered.setProbes(probeData&&!probeData.stale.length?probeData:null);}
  const renderMirror=()=>{
    // Frozen, the lake reflects nothing: its passes are skipped (winter.js, ice.js).
    const mode=underwater.active||ice.on?'off':reflectionSelect.value;
    mirror?.update(scene,camera,mode==='mirror');layered?.update(scene,camera,mode==='layered');
  };
  document.getElementById('save-view').addEventListener('click',()=>{
    const presentation=paraSignals.sample,para=paraPass.supported&&presentation.active&&Number(motionSelect.value)>0&&(presentation.smear>.001||presentation.lens>.001);
    if(para)paraPass.prepare();
    renderWorld({strength:Number(motionSelect.value),submerged:underwater.active,sun,target:para?paraPass.target:null});
    if(para)paraPass.render(cloudPass.opaque.depthTexture,presentation);
    canvas.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`tumbler-${navigation.mode}.png`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);},'image/png');
  });
  renderer.info.autoReset=false;

  const sun = new T.DirectionalLight('#ffe3a3', 2.1);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -SCENERY_SHADOW_SPAN/2, right: SCENERY_SHADOW_SPAN/2, top: SCENERY_SHADOW_SPAN/2, bottom: -SCENERY_SHADOW_SPAN/2, near: 1, far: 1800 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(SCENERY_SHADOW_RESOLUTION, SCENERY_SHADOW_RESOLUTION);
  sun.shadow.bias = -.00015; sun.shadow.normalBias = .7;
  scene.add(sun, sun.target);bindTreeSunShadow(sun);sun.layers.enable(MOVERS_LAYER);sun.layers.enable(DEPTH_LAYER);
  const distantTreeShadows=createDistantTreeShadows(renderer,adoptedForest.distantShadowGroup,adoptedForest.distantShadowBounds);
  treeShadows.group.visible=false;
  const hemisphere = new T.HemisphereLight('#afd7e3', '#7a8452', 2.0); scene.add(hemisphere);hemisphere.layers.enable(MOVERS_LAYER);hemisphere.layers.enable(DEPTH_LAYER);
  const actorShadows=createActorShadows(renderer,[rig,character.object,rideRig,freerideRig.group,buddy.object],style);
  const actorFocus=new T.Vector3();
  const shadowCentre = new T.Vector3(Infinity, Infinity, Infinity);
  let shadowRevision=-1,lastShadowTime=0,guidedShadowLead=null;
  const shadowFocus=new T.Vector3(Infinity,Infinity,Infinity),groundShadowFocus=new T.Vector3(),shadowAim=new T.Vector3();
  // The sharp sun map round the player is for walking, and for flight or the free camera only below the average
  // tree's height (2026-11-23, the human). Above that the static world map carries every shadow and the near map
  // is not redrawn.
  let nearShadows=true;
  function nearShadowsWanted(){
    if(groundForest())return true;
    const p=camera.position,g=ground.height(p.x,-p.z);
    return g!==null&&p.y-g<adoptedForest.stats.meanTreeHeightM;
  }
  function updateShadow(force = false,forestSelected = false) {
    const near=nearShadowsWanted();
    if(near!==nearShadows){nearShadows=near;setNearTreeShadows(near);force=true;}
    if(!near&&!force){if(forestSelected){legacyForest.update(camera,shadowCentre);forest.refreshStats();}return;}
    const aim=controls.target;
    // Keep the scenery footprint on the landscape through aerial descents.
    const target=groundShadowFocus.set(aim.x,ground.height(aim.x,-aim.z)??aim.y,aim.z);
    setTreeShadowFocus(target);
    const now=performance.now();
    if(!force){
      if(guidedShadowLead){
        // The 520 m view footprint has 60 m of margin inside the 640 m map.
        // Keep 12 m in reserve for snapping and the shadow filter.
        if(shadowRevision===forest.stats.shadowRevision&&target.distanceToSquared(shadowCentre)<48*48)return;
      }else if(target.distanceToSquared(shadowCentre)<40*40&&
        ((shadowRevision===forest.stats.shadowRevision&&target.distanceToSquared(shadowFocus)<4*4)||now-lastShadowTime<350))return;
    }
    shadowAim.copy(target);
    if(guidedShadowLead){
      shadowAim.set(guidedShadowLead.x-target.x,0,-guidedShadowLead.y-target.z).clampLength(0,20).add(target);
    }
    lastShadowTime=now;shadowFocus.copy(target);
    // Static world shadows retain their light-space texel phase on recenter.
    // A forty-metre world-axis step changes that phase and makes edges jump.
    shadowCentre.copy(snappedShadowAnchor(shadowAim,style.sun.value,SCENERY_SHADOW_SPAN,SCENERY_SHADOW_RESOLUTION));
    sun.target.position.copy(shadowCentre);
    sun.position.copy(shadowCentre).addScaledVector(style.sun.value, 900);
    sun.updateMatrixWorld();
    sun.target.updateMatrixWorld();
    sun.shadow.updateMatrices(sun);
    updateTreeSunShadow();
    adoptedForest.updateShadowCasters?.(sun.shadow.getFrustum());
    if(forestSelected){
      // Adopted tree visibility uses the camera target and is already current.
      legacyForest.update(camera,shadowCentre);
      forest.refreshStats();
    }else forest.update(camera,shadowCentre);
    shadowRevision=forest.stats.shadowRevision;
    renderer.shadowMap.needsUpdate = true;
  }
  // Under the water's surface (underwater.js): fog by depth and light, shafts, motes, the bed's caustics.
  let lightName=JOURNEY[0];
  // The air you can see (atmosphere-volume.js) and what lives in it at night: the rope lights from the lake's
  // island to the tree village, the cold air that carries the fog down the valley (fog-flow.js)
  // and what bodies stir in it (fog-wake.js).
  const airUniforms=cloudPass.air.uniforms,fogWake=createFogWake(renderer);airUniforms.uWakeArea.value=fogWake.area.value;
  const fogFlow=createFogFlow(renderer,{height:(x,y)=>ground.height(x,y),water:(x,y)=>Math.abs(x)<2040&&Math.abs(y)<2040?waterField(x,y):null,forest:(x,y)=>forestSoil.sample(x,y)});
  airUniforms.uFlow.value=fogFlow.display.texture;airUniforms.uSunHeight.value=fogFlow.sunHeight.texture;
  let fogAge=0,ropeLights=null;
  try{
    // The island's conifers, wrapped like Christmas trees: each one's height and lower crown radius from its model.
    const islandXY=worldmap.water.form.island_xy_m,islandTrees=placement.instances
      .filter(i=>i.kind==='forest_tree'&&Math.hypot(i.position_m[0]-islandXY[0],i.position_m[1]-islandXY[1])<45)
      .map(i=>{
        // Fit to the tree as the forest draws it (its adopted design), not the source model's size.
        const [x,y]=i.position_m,off=b=>Math.hypot((b.min.x+b.max.x)/2-x,-(b.min.z+b.max.z)/2-y),
          box=adoptedForest.treeBoxes().reduce((best,b)=>off(b)<4&&(!best||off(b)<off(best))?b:best,null);
        if(!box)return null;const base=ground.height(x,y);
        return {xy:[x,y],base,height:box.max.y-base,radius:Math.min(box.max.x-box.min.x,box.max.z-box.min.z)*.5*.82};})
      .filter(t=>t&&t.height>4&&Number.isFinite(t.base));
    // The village trunks are clean bark cylinders of ~3.65 m radius from 5 m up (measured by raycasts, 2026-12-04).
    const villageTrunks=placement.instances.filter(i=>i.kind==='arboreal_tree').map(i=>({xy:[i.position_m[0],i.position_m[1]],base:ground.height(i.position_m[0],i.position_m[1]),radius:3.65}));
    const plan=planRopeLights({islandXY,villageAnchors:villageTrunks.map(t=>t.xy),villageTrunks,islandTrees,
      height:(x,y)=>ground.height(x,y),waterLevel:lakeLevel??30});
    ropeLights=buildRopeLights(plan,{style,palette:document.getElementById('rope-palette')?.value??'christmas'});ropeLights.setLevel(0);scene.add(ropeLights.group);
    // Sixteen glows stand for the bulbs in the fog: each the mean of a run of bulbs, weighted by its count.
    const b=ropeLights.bulbs,n=b.length/3,per=Math.ceil(n/16);
    for(let k=0;k*per<n&&k<16;k++){const v=airUniforms.uGlows.value[k].set(0,0,0,0);let c=0;
      for(let i=k*per;i<Math.min(n,(k+1)*per);i++,c++){v.x+=b[i*3];v.y+=b[i*3+1];v.z+=b[i*3+2];}
      v.x/=c;v.y/=c;v.z/=c;v.w=c*.0016;airUniforms.uGlowCount.value=k+1;}
    const glows=airUniforms.uGlows.value.slice(0,airUniforms.uGlowCount.value),mid=glows.reduce((m,g)=>m.add(new T.Vector3(g.x,g.y,g.z)),new T.Vector3()).divideScalar(glows.length);
    airUniforms.uGlowBound.value.set(mid.x,mid.y,mid.z,Math.max(...glows.map(g=>Math.hypot(g.x-mid.x,g.y-mid.y,g.z-mid.z))));
  }catch(error){console.warn('rope lights not built',error);}
  function setAir(p){
    const a=p.air;cloudPass.air.amount.value=a?1:0;if(!a)return;
    const lake=lakeLevel??30,c=new T.Color(p.color),f=new T.Color(p.fill),fc=new T.Color(p.fog);
    airUniforms.uHaze.value.set(a.haze,lake,a.scale,a.g);
    // The night's fog: how long the slopes have been draining cold air (`age_s`), how much they make, how long it lasts.
    airUniforms.uFog.value.x=a.fog??0;airUniforms.uFlowSpan.value=a.fog?fogFlow.span:0;
    if(a.fog){const key=`${a.age_s},${a.make},${a.last_s}`;if(fogAge!==key){fogAge=key;fogFlow.begin(a);}fogFlow.setSun(style.sun.value);}
    airUniforms.uSunColour.value.set(c.r,c.g,c.b).multiplyScalar(p.intensity*a.sun);
    airUniforms.uAmbient.value.set(f.r,f.g,f.b).multiplyScalar(p.ambient*a.ambient);
    airUniforms.uFogColour.value.set(fc.r,fc.g,fc.b);airUniforms.uMist.value=a.mist??0;
    // The bulbs' light scattered in the air takes the palette's mean colour.
    airUniforms.uGlowColour.value.fromArray(ropeLights?.glowColour?.()??[1,.55,.22]).multiplyScalar(Number(p.ropeLights)||0);
  }
  const fogWind={x:0,z:0},fogBodies=[];
  // How much of the key light's disc stands above the skyline from the eye (0 hidden, 1 clear). The far ranges
  // write no depth and lie beyond the shadow map, so the haze would otherwise glow with a sun set behind a ridge.
  // Marches the terrain toward the light; the sun's disc (~0.5°) gives a soft edge rather than a switch.
  function sunSeen(){
    // Under water it is the surface the sun must reach, not the eye down in the basin.
    const d=style.sun.value,at=camera.position,e={x:at.x,y:underwater.active?Math.max(at.y,style.waterSurface.value+1):at.y,z:at.z};let seen=1;
    if(d.y<=-.02)return 0;
    for(let t=30;t<30000;t*=1.06){
      const x=e.x+d.x*t,z=e.z+d.z*t,h=ground.height(x,-z);
      if(h==null||!Number.isFinite(h))continue;
      seen=Math.min(seen,T.MathUtils.clamp(((e.y+d.y*t)-h)/(t*.009)+.5,0,1));if(!seen)break;
    }
    return seen;
  }
  function updateAir(dt){
    ecology.fishFlash.value=airUniforms.uFog.value.x&&cloudPass.air.amount.value?.08:1;
    if(!cloudPass.air.amount.value)return;
    // The screen-space shafts also take open sky from depth, which the painted ranges do not write: a sun set
    // behind them would still shine. The new hours (all with air) dim them with the skyline test; the originals keep theirs.
    const seen=sunSeen();airUniforms.uSunSeen.value=seen;style.rayGain.value=(lightPresets[lightName].rays??1)*seen;
    if(!airUniforms.uFog.value.x)return;
    fogWind.x=style.wind.value.x*1.6;fogWind.z=style.wind.value.y*1.6;airUniforms.uFogWind.value.set(fogWind.x,fogWind.z);
    fogFlow.update(dt,fogWind);
    // Orbit and free flight have no body in the air; everyone else stirs it, and so does a friend close by.
    const s=navigation.state,onFoot=navigation.mode!=='orbit'&&navigation.mode!=='fly'&&s;fogBodies.length=0;
    if(onFoot){fogBodies.push({x:s.x,y:s.z+.8,z:-s.y,vx:s.vx??0,vz:-(s.vy??0),r:navigation.mode==='walk'?.9:2.2});
      for(const cat of folk.api.world.cats??[]){const c=cat.body?.state;if(c&&Math.hypot(c.x-s.x,c.y-s.y)<45)fogBodies.push({x:c.x,y:(c.z??s.z)+.8,z:-c.y,vx:c.vx??0,vz:-(c.vy??0),r:.9});}}
    fogWake.update(dt,onFoot?{x:s.x,y:s.z,z:-s.y}:{x:camera.position.x,y:camera.position.y,z:camera.position.z},fogBodies);
    airUniforms.uWake.value=fogWake.carried;airUniforms.uWakeBase.value=fogWake.base.value;
  }
  const underwater=createUnderwater({scene,camera,waterAt:walkHeight.waterAt,sky});
  // What the tree pictures are baked under (redwood-rendering lightKey): the tree colours and the sun's direction.
  function treeLight(p){setTreeLighting({...p,sun:p.color,ground:GROUND_BOUNCE[winter?.on?'winter':'summer']});style.sun.value.fromArray(p.direction).normalize();}
  // The next hour's tree pictures, baked ahead (forest.bakeAhead) so the map opens on them without a stall.
  let aheadFor=null;
  const underNextLight=fn=>{const next=nextHour(timeOfDay);treeLight(winterLight(lightPresets[next],next,winter?.on));try{return fn();}finally{treeLight(winterLight(lightPresets[lightName],lightName,winter?.on));}};
  function setLight(name) {
    const p = winterLight(lightPresets[name],name,winter?.on);lightName=name;
    folk.api.world.hour=name;  // the hours cats keep (folk.json routines)
    // The light preset also says which phase of the day it depicts, and the
    // core's own diurnal table turns that into the valley's breeze. The client
    // names the phase; it never decides what the wind does with it.
    navigation.setTimeOfDay(p.windPhase);
    // The ground's bounce follows the season (winter.js): snow lights the trees from below.
    treeLight(p);hemisphere.groundColor.set(GROUND_BOUNCE[winter?.on?'winter':'summer']);style.warmth.value = p.warmth;
    // Each time of day carries its own clouds (worldmap atmosphere.times).
    cloudPass.setSky(p.sky??name);layered?.setTime(p.probes??name,p.probeGain??1);
    style.skySun.value.fromArray(p.skySun??p.direction).normalize();style.twilight.value.fromArray(p.twilight??[0,0,0,0]);
    style.cloudTint.value.fromArray(p.cloudTint??[1,1,1]);style.waterLight.value.fromArray(p.waterLight??[1,1,1]);style.rayTint.value.fromArray(p.rayTint??[1,1,1]);style.rayGain.value=p.rays??1;
    style.selfLight.value=p.selfLight??1;tethers.material.color.copy(tetherColour).multiplyScalar(p.selfLight??1);style.dither.value=p.air?1:0;
    setAir(p);ropeLights?.setLevel(Number(p.ropeLights)||0);
    sun.color.set(p.color); sun.intensity = p.intensity; sun.shadow.intensity = 1;
    hemisphere.color.set(p.fill); hemisphere.intensity = p.ambient;
    scene.fog.color.set(p.fog); scene.background.copy(scene.fog.color);
    renderer.toneMappingExposure = p.exposure;
    forest.rebuildImpostors(style.sun.value);distantTreeShadows.update(style.sun.value,true);
    updateShadow(true);
  }
  document.getElementById('light').addEventListener('change', e => setLight(e.target.value));
  // The winter world (winter.js, S2 D1): grass lies under the snow; scenery takes a snow cap.
  // The festival (S2 D3) is drawn in winter only; its posts take snow like the rest.
  const [festX,festY]=festivalRules.spot_xy_m,festivalTrees=placement.instances
    .filter(i=>i.kind==='forest_tree'&&Math.hypot(i.position_m[0]-festX,i.position_m[1]-festY)<festivalRules.trees.reach_m)
    .map(i=>({branches:hitTest.branchesNear(i.position_m,60).filter(b=>Math.hypot(b.trunkBox.trunk.x-i.position_m[0],b.trunkBox.trunk.y-i.position_m[1])<.1)}));
  const festival=buildFestival(festivalRules,(x,y)=>ground.height(x,y),festivalTrees);scene.add(festival.group);festival.voice(soundscape);
  festival.plan.solids.forEach(hitTest.add);  // solid only while the festival stands (its setVisible)
  markSnowCaps([placements.group,geology?.group,riverGranite.group,gorgeGranite.group,ecology.rocks.group,...festival.snowy]);
  // Summer life that winter puts away: insects, frogs, ducks on the frozen lake, petals, bank sedge,
  // and the forest floor, ferns too (fresh green fronds stood out of the snow: the human, 2026-12-06). River fish and rocks stay.
  const summerLife=[...forestFloor.group.children,...ecology.group.children.filter(c=>c.visible&&c!==ecology.rocks.group&&!/river_fish|fish_tail/.test(c.name))];
  // The lake freezes with it (ice.js draws the sheet; `ice.on` makes it floor); the water hides by material,
  // since its near grid sets its own visibility every frame.
  const iceSheet=buildIce(lakeMesh);if(iceSheet)water.add(iceSheet);
  const lakeWater=[lakeMesh,water.getObjectByName('lake_near')].filter(Boolean).map(m=>m.material);
  const frozenFalls=falls?buildFrozenFalls(falls):null;
  const winter=createWinter({style,hidden:[meadow.group,closeMeadow.mesh,cornLilies.mesh,mountainPlants.group,...summerLife],initial:loadWinter(location.search).on,log:runLog,onChange:(on,source)=>{
    ice.on=on;if(iceSheet)iceSheet.visible=on;festival.setVisible(on);frozenFalls?.set(on);soundscape.setFrozen(on);for(const m of lakeWater)m.visible=!on;
    // A full rebake: the relit tree impostors keep their baked albedo across light changes otherwise.
    if(source!=='load'){setLight(lightName);forest.rebuildImpostors();}
  }});
  const updateMeadows=focus=>{if(winter.on)return;meadow.update(camera,focus);closeMeadow.update(camera,focus);cornLilies.update(camera,focus);};
  document.getElementById('rope-palette')?.addEventListener('change',e=>{ropeLights?.setPalette?.(e.target.value);setAir(winterLight(lightPresets[lightName],lightName,winter.on));});
  renderTarget.addEventListener('input',resize);
  const home = placement.instances.find(i => i.kind === 'homestead');
  const [hx,hy,hz] = home.position_m;
  // These are camera bookmarks, never placement decisions.
  const homePoses=Array.from({length:16},(_,i)=>{const a=i*Math.PI/8;return [hx+Math.cos(a)*38,hz+10,-hy+Math.sin(a)*38];});
  const nearby=placement.instances.filter(i=>i.asset.startsWith('redwood/')&&Math.hypot(i.position_m[0]-hx,i.position_m[1]-hy)<100);
  const masts=placement.instances.filter(i=>i.kind==='mooring_mast'&&Math.hypot(i.position_m[0]-hx,i.position_m[1]-hy)<80);
  const homeCamera=homePoses.sort((a,b)=>{
    const clearance=p=>Math.min(...[...nearby,...masts].map(t=>{const x=t.position_m[0],z=-t.position_m[1],dx=p[0]-hx,dz=p[2]+hy;const along=Math.max(.05,Math.min(1,((x-hx)*dx+(z+hy)*dz)/(dx*dx+dz*dz)));return Math.hypot(x-hx-dx*along,z+hy-dz*along)-(t.kind==='mooring_mast'?3:4);}));
    return clearance(b)-clearance(a);
  })[0];
  // A camera bookmark derived from an existing individual, never a new tree
  // or a launch-site/world edit. Inspect actual LOD 0 among the live stand.
  const heroTree=placement.instances.filter(t=>t.asset==='redwood/giant_redwood.glb').sort((a,b)=>Math.hypot(a.position_m[0]+710,a.position_m[1]-450)-Math.hypot(b.position_m[0]+710,b.position_m[1]-450))[0];
  const heroCrown=new T.Box3();for(const p of assets[heroTree.asset].primitives)if(/foliage/.test(p.materialName))heroCrown.union(p.geometry.boundingBox.clone().applyMatrix4(instanceMatrix(heroTree.position_m,heroTree.yaw_deg,heroTree.scale,p.local)));
  const heroCentre=heroCrown.getCenter(new T.Vector3()),heroRadius=heroCrown.getSize(new T.Vector3()).x*.5;
  // Viewpoints are the named places (shared/play/places.json): the development UI frames each from
  // behind and above, the player map arrives at it on foot. One list, so the two cannot drift apart.
  const placeById=Object.fromEntries(places.places.map(p=>[p.id,p]));
  const bearing=deg=>[Math.sin(deg*Math.PI/180),Math.cos(deg*Math.PI/180)];
  // Walkable ground nearest (x, y), 10 m clear of the village's trunks and 5 m of every other tree: where anyone is
  // set down when a place is selected or a terrain rebuild obstructs the authored opening spawn.
  const standClear=placement.instances.filter(i=>i.kind==='arboreal_tree'||i.kind==='redwood'||i.kind==='forest_tree')
    .map(i=>[i.position_m[0],i.position_m[1],i.kind==='arboreal_tree'?10:5]);
  function clearSpot(ax,ay){
    for(let r=0;r<=120;r+=6)for(let k=0,n=Math.max(1,Math.round(r/3));k<n;k++){
      const a=k/n*2*Math.PI,x=ax+Math.cos(a)*r,y=ay+Math.sin(a)*r;
      if(standClear.every(([tx,ty,c])=>Math.hypot(x-tx,y-ty)>=c)&&walkSpawn(x,y,characterConfig.walk,walkHeight,hitTest,0))return [x,y];
    }
    return [ax,ay];
  }
  const {x:openingX,y:openingY,heading:openingHeading}=openingShot.ronin;
  const [startX,startY]=walkSpawn(openingX,openingY,characterConfig.walk,walkHeight,hitTest,0)
    ??clearSpot(...placeById['tree-village'].arrive_xy_m);
  // Seen from behind, the village at his back and the open meadow ahead, where Juno lands.
  let OPENING_ARRIVAL={x:startX,y:startY,heading:openingHeading,yaw:openingHeading-Math.PI/2,pitch:-.16};
  // A saved game goes on where he last stood (story/save.js), seen from behind, if that is away from the opening and
  // the ground there still holds him, or some within a few steps: up against a stall or a trunk the spot itself is too tight.
  const RESUME_M=24,left=savedPlace((()=>{try{return localStorage.getItem(SAVE_KEY);}catch{return null;}})()),resumeAt=left&&Math.hypot(left.x-startX,left.y-startY)>60?walkSpawn(left.x,left.y,characterConfig.walk,walkHeight,hitTest,RESUME_M):null;
  if(resumeAt)OPENING_ARRIVAL={x:resumeAt[0],y:resumeAt[1],heading:left.heading,yaw:left.heading-Math.PI/2,pitch:-.24};
  // Juno waits on open ground a few metres ahead of him on load, in the first view, so the parakite lessons are
  // easy to find ("Make sure Juno is well placed on-load"). She is a pilot who started in the air; she lands
  // here, then her own brain takes her on after a wait. The tour's first-visit offer stages her beside him again.
  /** Stand a cat on the first open spot of `spots` ([distance m, angle off straight ahead]) in the opening view,
   * facing the player, waiting there on its own brain. */
  function stageAtOpening(id,spots,stage){
    const world=folk.api.world,cat=world.cats.find(c=>c.id===id);
    if(!cat)return;
    for(const [d,side] of spots){
      const a=OPENING_ARRIVAL.heading+side,x=OPENING_ARRIVAL.x+Math.cos(a)*d,y=OPENING_ARRIVAL.y+Math.sin(a)*d;
      const z=walkSpawn(x,y,characterConfig.walk,walkHeight,hitTest,0);
      if(!z)continue;
      stage(world,cat,{x,y,z:z[2],heading:Math.atan2(OPENING_ARRIVAL.y-y,OPENING_ARRIVAL.x-x)});
      setController(world,cat,'auto');command(world,cat,{verb:'wait',seconds:600});
      return;
    }
  }
  if(resumeAt)stageAtOpening('juno',[[9,.5],[9,-.5],[12,.4],[12,-.4],[7,.8],[7,-.8],[15,.3],[15,-.3]],(world,cat,pose)=>{setController(world,cat,'agent');stageFlightGuide(world,cat,pose);});
  const openingCamera=(t,position,look)=>{position.copy(toScene(along(openingShot.camera,t)));look.copy(toScene(along(openingShot.look,t)));};
  // Juno flies the opening with the camera, lands in front of him and calls him over (parakite-tour.js).
  const openingJuno=folk.api.world.cats.find(c=>c.id==='juno'),openingFlight=createOpeningFlight({
    launch:()=>{setController(folk.api.world,openingJuno,'agent');return launchFlight(playerFlight,'parakite',{xy_m:openingShot.juno[0].slice(1,3),heading_deg:0},()=>0,'calm');},
    stage:(pose,airborne)=>stageFlightGuide(folk.api.world,openingJuno,pose,airborne),
    say:text=>{folk.api.speaker='juno';command(folk.api.world,openingJuno,{verb:'say',text});},
    onLanded(){
      const {x,y}=openingShot.landing,z=walkHeight(x,y),spot={x,y,z,heading:Math.atan2(startY-y,startX-x)};
      stageFlightGuide(folk.api.world,openingJuno,spot);
      folk.api.speaker=null;
      if(parakiteTour.offer({spot}))command(folk.api.world,openingJuno,{verb:'say',text:openingShot.greeting});
      else setController(folk.api.world,openingJuno,'auto');
    }});
  function placeView(place){
    // Framed by hand in the game on 2026-11-19 (Fly camera; target 60 m along its look).
    if(place.id==='tree-village')return {position:[-723.2534,99.2090,-543.9767],target:[-704.3150,93.8070,-487.3008]};
    if(place.id==='homestead')return {position:homeCamera,target:[hx,hz+3,-hy]};
    // The first framing, from behind and above, that sees the place: nothing within 14 m of the eye, no crown across
    // the first 120 m of the line of sight, and the line clear of the ground (2026-11-22: the views had drifted into
    // trees and slopes as the world moved: "the different look-around views were disturbed into non-aesthetic views").
    const [x,y]=place.arrive_xy_m,base=place.facing_deg;
    const near=viewTrees.filter(([tx,ty])=>Math.hypot(tx-x,ty-y)<320);
    let room=14;  // how far the nearest trunk must stand from the eye; relaxed when no framing allows it
    const line=(ex,ey,ez,tx,ty,tz,reach)=>{
      const lx=tx-ex,ly=ty-ey,lz=tz-ez,l=Math.hypot(lx,ly)||1;
      for(let s=.05;s<=Math.min(1,reach/l);s+=.05){const px=ex+lx*s,py=ey+ly*s;if(ez+lz*s<ground.height(px,py)+2)return false;}
      for(const [tx_,ty_,top] of near){
        const s=Math.max(0,Math.min(Math.min(1,120/l),((tx_-ex)*lx+(ty_-ey)*ly)/(l*l))),d=Math.hypot(ex+lx*s-tx_,ey+ly*s-ty_);
        if(Math.hypot(tx_-ex,ty_-ey)<room||(d<6&&ez+lz*s<top))return false;
      }
      return true;
    };
    // The frame, not only its centre: three lines across it, each clear of trees and masts for 120 m, and the
    // centre clear of rising ground for 200 m toward where the view looks.
    const sees=(ex,ey,ez,tx,ty,tz)=>{
      const a=Math.atan2(ty-ey,tx-ex),l=Math.hypot(tx-ex,ty-ey);
      return [0,.35,-.35].every(o=>line(ex,ey,ez,ex+Math.cos(a+o)*l,ey+Math.sin(a+o)*l,tz,120));
    };
    // The place's own facing matters more than a perfect frame: small turns first, strict then relaxed, and only
    // then a wide turn (one pass turned the falls view 90 degrees off the falls for a stricter frame).
    for(const [turns,space] of [[[0,15,-15,30,-30],14],[[0,15,-15,30,-30],8],[[50,-50,70,-70,90,-90],8]]){
      room=space;
      for(const turn of turns)for(const back of [40,60,85,30])for(const lift of [14,24,36]){
        const [dx,dy]=bearing(base+turn),ex=x-dx*back,ey=y-dy*back,tx=x+dx*260,ty=y+dy*260;
        const eye=Math.max(ground.height(ex,ey),ground.height(x,y))+lift,aim=Math.max(ground.height(tx,ty)+10,eye-60);
        if(sees(ex,ey,eye,x,y,ground.height(x,y)+2)&&line(ex,ey,eye,tx,ty,aim,200))return {position:[ex,eye,-ey],target:[tx,aim,-ty]};
      }
    }
    const [dx,dy]=bearing(base),ex=x-dx*40,ey=y-dy*40,tx=x+dx*260,ty=y+dy*260;
    const eye=Math.max(ground.height(ex,ey),ground.height(x,y))+14;
    return {position:[ex,eye,-ey],target:[tx,Math.max(ground.height(tx,ty)+10,eye-60),-ty]};
  }
  // Trees a Look around view must see past: [east, north, crown top].
  var viewTrees=placement.instances.filter(i=>['arboreal_tree','redwood','forest_tree','mooring_mast','turbine'].includes(i.kind))
    .map(i=>{const sc=Array.isArray(i.scale)?i.scale[1]:i.scale??1;return [i.position_m[0],i.position_m[1],i.position_m[2]+({forest_tree:28,mooring_mast:60,turbine:40}[i.kind]??45)*sc];});
  const views=Object.fromEntries(places.places.map(p=>[p.id,placeView(p)]));
  // Not a place anyone travels to: the close framing the tree reviews open with (?view=redwood-canopy).
  views['redwood-canopy']={position:heroCentre.clone().add(new T.Vector3(heroRadius*2.1,8,heroRadius*2.3)).toArray(),target:heroCentre.toArray()};
  const placeNav=document.querySelector('nav[aria-label="Places to pause"]');
  placeNav.replaceChildren(...places.places.map(p=>{const b=document.createElement('button');b.dataset.view=p.id;b.setAttribute('aria-pressed','false');b.textContent=p.label;return b;}));
  function setView(name) {
    if(organoid.active)return;
    if(navigation.mode!=='orbit'){setActivity('orbit');}
    const v = views[name];
    document.body.dataset.view = name;
    camera.position.fromArray(v.position); controls.setTarget(...v.target); controls.update();
    document.querySelectorAll('button[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === name)));
    updateShadow(true);
  }
  document.querySelectorAll('button[data-view]').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
  // Time moves on with every journey: the fog of early morning, where the game starts, late afternoon (~30° up), golden hour
  // (~14°), twilight (~7°), blue hour, dusk, the full moon, and round again (journey-hours.js). Clear morning is a dev-menu light only.
  let timeOfDay=JOURNEY[0];
  // The open map already shows the next hour's light (player-ui.js syncLight): travelling into it must not rebuild the
  // tree pictures and redraw the distant tree shadows a second time, at the first frame of the pan.
  // The village lives the hour too (folk.json skip): any game of tag ended long ago, and every cat has moved on.
  function passTime(to=nextHour(timeOfDay)){timeOfDay=to;if(lightName!==timeOfDay)setLight(timeOfDay);document.getElementById('light').value=timeOfDay;
    skipAhead(folk.api.world,folk.api.world.config.skip.journey_hour_min);return timeOfDay;}
  // On foot at a place, facing as it says. The walk-in shot starts at the place, not wherever the
  // camera was: across a mountain the glide cuts through rock.
  // pan: the map's pan down follows (player-ui travel). It starts from the map's eye and keeps the forest the map
  // chose (panHolding), so a choice for the ground view here would be thrown away. Shadows are set once, at the end.
  function arriveAt(place,{passesTime=true,pan=false}={}){
    if(organoid.active)return;
    if(arena?.inside){playerUI.notice('Leave the festival first: Exit festival, on this map.');return;}
    // Gone across the valley with no time passing: any game of tag he was in plays on without him. A hop within
    // the game's reach (play.near_m) keeps him in it; a trip that passes time ends it long ago (passTime).
    const was=navigation.state,[ax,ay]=place.arrive_xy_m;
    if(!passesTime&&(!was||Math.hypot(ax-was.x,ay-was.y)>folk.api.world.config.play.near_m))leaveTag('travel');
    if(navigation.mode!=='orbit')setActivity('orbit',{shadow:false});
    const [x,y]=clearSpot(...place.arrive_xy_m),[dx,dy]=bearing(place.facing_deg),bx=x-dx*24,by=y-dy*24;
    camera.position.set(bx,ground.height(bx,by)+12,-by);camera.lookAt(x,ground.height(x,y)+1,-y);camera.updateMatrixWorld();setActivity('walk',{shadow:false});
    // facing_deg is a compass bearing (clockwise from north); the walker's heading is a math angle (from east,
    // anticlockwise), so the two are converted through the bearing's map direction, never by a bare unit change.
    navigation.placeOnFoot(x,y,Math.atan2(dy,dx));
    document.querySelectorAll('button[data-view]').forEach(b=>b.setAttribute('aria-pressed','false'));canvas.focus();updateShadow(true,pan);
    if(passesTime)passTime();
  }
  const toTumbleHill=()=>arriveAt(placeById['tumble-hill'],{passesTime:false});
  window.addEventListener('keydown', e => {
    if (organoid.active||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)||document.body.dataset.uiMode==='player') return;
    if ((e.code==='KeyH'||e.key==='Escape')&&!e.repeat&&!e.metaKey&&!e.ctrlKey) document.body.dataset.ui = document.body.dataset.ui==='hidden' ? '' : 'hidden';
    if (['1','2','3'].includes(e.key)) setView(places.places[Number(e.key)-1].id);
    if (e.key==='4') toTumbleHill();
    if (e.code==='KeyT'&&navigation.mode!=='gondola'&&!e.repeat&&!e.metaKey&&!e.ctrlKey) setTumbleMode(character.spike.mode==='s0'?'s1':'s0');
  });
  // S0 spike (docs/design/S0-TUMBLE-SPIKE.md): T switches how a body looks while it is down, S0's
  // spring body (the default) or S1's scrubbed clips, for him and the cats alike. Development only.
  const tumbleLabel=document.createElement('div');tumbleLabel.className='tumble-label';
  Object.assign(tumbleLabel.style,{position:'fixed',left:'50%',top:'8px',transform:'translateX(-50%)',font:'12px/1.4 system-ui,sans-serif',color:'#fff',background:'#0008',padding:'2px 8px',borderRadius:'4px',zIndex:20,pointerEvents:'none'});
  document.body.append(tumbleLabel);
  function setTumbleMode(mode){character.spike.mode=mode;folk.api.tumbleMode=mode;tumbleLabel.textContent=`Tumble: ${mode==='s0'?'S0 spring body':'S1 scrubbed clips'} · T switches`;}
  setTumbleMode(character.spike.mode);
  // Taking to the air as a player: the parakite leaves a named site, Tumble Hill or a guided course (North Wall,
  // the scenic route's launch, if none is named: capture tools use that); the paramotor unfolds wherever he stands, if the ground there will take it.
  const parakiteSite=String(flightConfig.launches.findIndex(l=>l.id===speedflying.courses[0].launch_id));
  function startParakite(id){
    if(arena?.inside){playerUI.notice('Leave the festival first: Exit festival, on this map.');return;}
    const site=id?String(playerFlight.launches.findIndex(l=>l.id===id)):parakiteSite;if(site==='-1')throw new Error(`Unknown parakite launch ${id}`);
    if(navigation.mode!=='orbit')setActivity('orbit');showStarts('parakite');siteSelect.value=site;setActivity('parakite');if(navigation.mode!=='parakite')return false;
    passTime(id?.startsWith('course-')?courseHour(timeOfDay):undefined);return true;}
  // Why the paramotor cannot unfold right now, in a player's words, or null when it can.
  function paramotorRefusal(){const s=navigation.state;
    if(navigation.mode!=='walk')return navigation.mode==='gondola'?'Get off the gondola first':'Land and unhook first';
    if(s?.mode==='swim')return 'Get out of the water first';if(['climb','branch'].includes(s?.mode))return 'Climb down first';if(s?.mode==='swing')return 'Let go of the rope first';
    if(!s?.grounded)return 'Land on your feet first';if(/tumble|roll|slide|trip|stumble/.test(s?.balance?.phase??''))return 'Find your feet first';return null;}
  const canStartParamotor=()=>paramotorRefusal()===null;
  // The wing still needs room to spread; if the ground refuses it, say what the game said.
  function startParamotor(){if(!canStartParamotor())return paramotorRefusal();setActivity('paramotor');return navigation.mode==='paramotor'?null:(navigation.message||'No room to spread the wing here');}
  // How juno's lesson ended, for the story director (shared/story/director.js): 'landed' by hollis, or 'declined'.
  let lessonEnd='idle';
  /** What scene-shots.js needs of the world, for every scene. */
  const filming={sun:()=>[style.sun.value.x,-style.sun.value.z],cover:(x,y,z)=>winter.on?0:forestFloor.coverAt(x,y,z),playerHeight:1.25*characterConfig.scale};
  const parakiteTour=createParakiteTour({...filming,panel:document.getElementById('parakite-tour'),camera,canvas,navigation,practice:parakitePractice,onFinish:({complete})=>{lessonEnd=complete?'landed':'declined';},askForParcel:()=>!!neighbours&&!metGiver(neighbours.courier.story),
    world:folk.api.world,soundscape,onCall:at=>caption('Juno calls',at),isAvailable:()=>document.body.dataset.uiMode==='player'&&!organoid.active,
    onFootMode:pose=>{
      const spawn=walkSpawn(pose.x,pose.y,characterConfig.walk,walkHeight,hitTest);
      if(navigation.mode!=='walk')navigation.select('orbit');
      if(spawn)navigation.placeOnFoot(spawn[0],spawn[1],pose.heading);else navigation.select('walk');
      navigation.cancelShot();syncFlightUI('walk','here',navigation.weather);
    }});
  // The festival's evening falls once, as he walks in (S6): a slow blink, and the lights come into their own. Only the
  // light changes: passTime would send every cat home. A load part-way through the evening starts in it.
  const EVENING='dusk',NIGHT='#161b2b',evening=()=>{timeOfDay=EVENING;setLight(EVENING);document.getElementById('light').value=EVENING;};
  const eveningFalls=()=>{
    if(['twilight','bluehour','dusk','moon'].includes(lightName))return;
    respawnVeil.getAnimations().forEach(a=>a.cancel());
    const shut=respawnVeil.animate([{opacity:0,background:NIGHT},{opacity:1,background:NIGHT}],{duration:700,easing:'ease-in',fill:'forwards'});
    shut.finished.then(()=>{evening();respawnVeil.animate([{opacity:1,background:NIGHT},{opacity:0,background:NIGHT}],{duration:1600,easing:'ease-out'});shut.cancel();},()=>{});
  };
  toyEffects=createToyEffects({scene,ground:(x,y)=>ground.height(x,y),butterfly:ecology.butterfly});
  const ROUND_SHOT={seconds:8,settle:5.6,rise_m:110,fov:62};
  neighbours=await createNeighbours({fetchData,folk,placement,scene,playerRoot:character.object,festival:festivalRules,onFestival:eveningFalls,sky:()=>lightName==='day'?['morning']:[],
    // Juno's lesson has its own E and its own scenes; so has the Organoid.
    available:()=>!ghostRace?.near&&!ending?.offering&&!navigation.suspended&&!organoid.active&&(parakiteTour.phase==='idle'||parakiteTour.phase==='offering'&&document.querySelector('[data-tour-talk]').hidden),
    // The snow comes down behind a page of Kuri's journal, once what Ume said has been put away.
    onWinter:async()=>{
      while(document.querySelector('.scene-summary:not([hidden])'))await new Promise(requestAnimationFrame);
      navigation.suspend(true);await kuriPages.show('snow');winter.set(true,{source:'story'});await kuriPages.turned();await kuriPages.hide();navigation.suspend(false);canvas.focus({preventScroll:true});
    },onNotice:text=>playerUI.notice(text),log:runLog,
    // A7: a toy used. Its sound comes from his hands; the seeds and butterflies are drawn where they fall.
    // The wagon: E on a slope gets him in (shared/play/wagon.js canRide); the ride rules take it from there.
    onRide:()=>{navigation.select('wagon','here');document.body.dataset.flying='false';},
    // Round the lake with pip: he is there at once, and the camera flies over the water after him.
    onRound:({to})=>{
      const from=camera.position.clone(),ahead=camera.getWorldDirection(new T.Vector3()).multiplyScalar(30).add(from);
      navigation.placeOnFoot(to.x,to.y,to.heading);
      const z=ground.height(to.x,to.y),him=new T.Vector3(to.x,z+1,-to.y),end=new T.Vector3(to.x-Math.cos(to.heading)*45,z+22,-to.y+Math.sin(to.heading)*45);
      navigation.introShot((t,position,look)=>{
        const u=T.MathUtils.smootherstep(t,0,ROUND_SHOT.settle+.6);
        position.lerpVectors(from,end,u);position.y+=ROUND_SHOT.rise_m*Math.sin(Math.PI*u);
        look.lerpVectors(ahead,him,T.MathUtils.smootherstep(t,0,2.2));
      },ROUND_SHOT);
      updateShadow(true);
    },
    onToy:e=>{const s=navigation.state;if(s){soundscape.toy(e.sound,{x:s.x,y:s.y,z:s.z});toyEffects?.show({...e,hand:[s.x,s.y,s.z]});}leaveGesture={kind:'up',t:0};}});  // a paw up as he uses it
  window.addEventListener('keydown',e=>{if(e.code==='KeyU'&&!e.repeat&&!e.metaKey&&!e.ctrlKey&&!/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))neighbours.useToy();});
  ghostRace=createGhostRace({race:raceCourse,fetchData,assets,characterConfig,freeride:freerideConfig,scene,navigation,folk,sound:soundscape,notice:text=>playerUI.notice(text),log:runLog,
    onFinish:({won})=>neighbours.courier.did({event:'ghost_run',won}),
    busy:()=>navigation.suspended||organoid.active||parakiteTour.phase!=='idle'&&parakiteTour.phase!=='offering'||!!talkScene?.cinematic||!!document.body.dataset.menu});
  // What he did before the story kept count of it.
  if(ghostRace.best)neighbours.courier.did({event:'ghost_run',won:false});
  if(boltzman.finished)neighbours.courier.did({event:'course_flown'});
  // Pip plays near the opening until someone has brought the player to hollis; it leads one who skips the lesson there.
  talkScene=createTalkScene({camera,canvas,navigation,world:folk.api.world,courier:neighbours.courier,press:()=>neighbours.press(),soundscape,listener:character,meow:(at,voice)=>{if(!soundscape.meow(at,voice))mouthMeow(at,voice);},...filming,figure:id=>folk.group.getObjectByName(`folk_${id}`)});
  if(!metGiver(neighbours.courier.story))stageAtOpening('pip',[[20,1.1],[20,-1.1],[24,.9],[24,-.9],[16,1.4],[16,-1.4]],stageOnFoot);
  // A saved game already in winter; `?winter=` still decides for a page that asks.
  if(neighbours.courier.winter&&!winter.on&&!new URLSearchParams(location.search).has('winter'))winter.set(true,{source:'story'});
  // The menu is the pause: drawFrame steps nothing while it is open, and these stop with it.
  let pausedAt=0;
  function onPause(on,reason){
    pausePad(on);pausePlay(on);soundscape.pause(on).catch(error=>runLog.warn({component:'pause',event:'sound_pause_failed',message:error.message}));
    if(on)pausedAt=performance.now();
    runLog.info({component:'pause',event:on?'paused':'resumed',...(on?{reason}:{seconds:+((performance.now()-pausedAt)/1000).toFixed(1)})});
  }
  const playerUI=createPlayerUI({onPause,covered:()=>!!arena?.busy||kuriPages.open,armed:()=>['drawn','run','attack'].includes(character.katana),festivalExit:()=>arena?.inside&&!arena.busy?{label:'Exit festival',about:'The fire will still be burning when you come back.',go:()=>leaveFestival()}:null,settings,savedGame:neighbours.panel,places:places.places,arriveAt,startParakite,navigation,ground,snowAt,
    learnParakite:()=>parakiteTour.offer({force:true}),leaveLesson:()=>['idle','offering'].includes(parakiteTour.phase)?null:()=>parakiteTour.finish(),
    flightStatsDock:()=>parakitePractice.statsDock??parakiteTour.statsDock,
    trees:placement.instances.filter(i=>i.asset.startsWith('redwood/')).map(i=>i.position_m),worldmap,courses:guided.courses,
    timeOfDay:()=>timeOfDay,nextTimeOfDay:course=>(course?courseHour:nextHour)(timeOfDay),showLight:setLight,canvas,camera,fog:scene.fog,clouds:cloudPass});
  menuKey=playerUI.key;
  // Two interfaces: the development panels, served locally, and the player's. Players always get theirs;
  // on a local server a switch (or the ` key) chooses, and remembers the choice.
  const storedMode=(()=>{try{return localStorage.getItem('tumbler.ui-mode');}catch{return null;}})();
  function setUiMode(mode,remember=true){
    document.body.dataset.uiMode=mode;navigation.setPlayerMode(mode==='player');if(mode!=='player')playerUI.close();
    if(uiSwitch)uiSwitch.textContent=mode==='player'?'Player UI · switch to dev (`)':'Dev UI · switch to player (`)';
    if(remember)try{localStorage.setItem('tumbler.ui-mode',mode);}catch{}
  }
  const uiSwitch=localHost?Object.assign(document.createElement('button'),{className:'ui-switch',type:'button'}):null;
  if(uiSwitch){document.body.append(uiSwitch);uiSwitch.addEventListener('click',()=>setUiMode(document.body.dataset.uiMode==='player'?'dev':'player'));
    window.addEventListener('keydown',e=>{if(e.code==='Backquote'&&!e.repeat&&!/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))setUiMode(document.body.dataset.uiMode==='player'?'dev':'player');});}
  const previewPlayer=new URLSearchParams(location.search).get('ui')==='player';
  setUiMode(!localHost||previewPlayer||storedMode==='player'?'player':'dev',!previewPlayer);
  // Cat links: Cat Ronin drops you into walk mode; the folk get an orbit look-in.
  const catNav=document.getElementById('cats');
  for(const cat of folk.api.list()){const b=document.createElement('button');b.dataset.cat=cat.id;b.textContent=cat.name;catNav.append(b);}
  catNav.addEventListener('click',e=>{
    const id=e.target.closest('button')?.dataset.cat;if(!id)return;
    if(id==='ronin'){if(navigation.mode!=='walk')setActivity('walk');canvas.focus();return;}
    setActivity('orbit');const p=folk.api.focus(id);controls.setTarget(p[0],p[1]+.8,p[2]);controls.update();updateShadow(true);
  });
  const viewParam=new URLSearchParams(location.search).get('view');
  setView(viewParam in views ? viewParam : 'tree-village');
  const requestedOrganoid=localHost&&new URLSearchParams(location.search).get('encounter')==='organoid';
  const requestedCourse=speedflying?.courses.find(c=>c.id===new URLSearchParams(location.search).get('course'));
  const requestedPractice=!!practiceLaunch&&!requestedCourse&&!requestedOrganoid;
  if(requestedPractice){
    setUiMode('dev',false);showStarts('parakite');siteSelect.value=String(practiceSite);navigation.setWeather('calm');setActivity('parakite');document.body.dataset.ui='';
    const lesson=new URLSearchParams(location.search).get('lesson');
    if(lesson)parakitePractice.prepare(lesson);
  }else if(requestedCourse){
    const requestedMode=new URLSearchParams(location.search).get('mode');
    const mode=flightConfig.modes[requestedMode]?requestedMode:'parakite';
    const site=flightConfig.launches.findIndex(l=>l.id===requestedCourse.launch_id);
    if(site>=0){showStarts(mode);siteSelect.value=String(site);navigation.setWeather('calm');setActivity(mode);document.body.dataset.ui='';}
  }
  setLight(JOURNEY[0]);document.getElementById('light').value=JOURNEY[0];
  {const s=neighbours.courier.story;if(resumeAt&&s.festival_t!==null&&festivalOpen(s)&&Math.hypot(resumeAt[0]-festX,resumeAt[1]-festY)<festivalRules.guests.ground_m)evening();}
  // The evening as a place of its own (festival-arena.js): a Christmas card as he walks in, a lean world behind it, a wall, and
  // the camera's look round. Leaving by a gate or the map puts him outside the first gate in the light he came in, and it all waits for him.
  // It ends by the fire (festival-ending.js): then it is morning, at his and Kuri's own door.
  arena=createFestivalArena({rules:festivalRules,renderer,scene,camera,cloudPass,ground:(x,y)=>ground.height(x,y),hitTest,navigation,soundscape,hide:[sky,horizonRange],cats:()=>folk.api.world.cats.map(c=>({id:c.id,x:c.body.state.x,y:c.body.state.y,z:c.body.state.z,speed:c.body.state.speed})),flourish:(...a)=>folk.api.flourish(...a),
    face:(id,at,seconds)=>folk.api.command(id,{verb:'face',at,seconds}),log:runLog});
  let lightBefore=null;
  enterFestival=()=>arena.enter(async stand=>{
    lightBefore=lightName;leaveTag('travel');
    navigation.placeOnFoot(stand.x,stand.y,stand.heading);evening();updateShadow(true);
  });
  leaveFestival=()=>arena.leave(async out=>{
    if(lightBefore&&lightBefore!==lightName){setLight(lightBefore);document.getElementById('light').value=lightBefore;timeOfDay=lightBefore;}
    navigation.placeOnFoot(out.x,out.y,out.heading);updateShadow(true);
  });
  // Their own door, for the morning: a few metres out from it toward the lake, looking home, with Kuri on the step side.
  const homeAt=placement.instances.find(i=>i.tags?.includes(buddyConfig.home.tag)).position_m,doorSpot=(()=>{
    const a=Math.atan2(festY-homeAt[1],festX-homeAt[0]),place=(r,side)=>walkSpawn(homeAt[0]+Math.cos(a)*r-Math.sin(a)*side,homeAt[1]+Math.sin(a)*r+Math.cos(a)*side,characterConfig.walk,walkHeight,hitTest,6);
    const him=place(11,0),kuri=place(8.5,1.6);return {him,kuri,heading:Math.atan2(homeAt[1]-him[1],homeAt[0]-him[0])};
  })();
  const doorFlowers=buildDoorFlowers({at:doorSpot.kuri,ground:(x,y)=>ground.height(x,y),clear:(x,y)=>!!walkSpawn(x,y,characterConfig.walk,walkHeight,hitTest,0)});scene.add(doorFlowers);
  const over=()=>neighbours.courier.story.festival_over_t!==null;doorFlowers.visible=over();
  ending=createFestivalEnding({script:await fetchData('shared/story/ending.json'),rules:festivalRules,scene,camera,canvas,navigation,character,folk:folk.api,buddy,festival,arena,soundscape,ground:(x,y)=>ground.height(x,y),log:runLog,
    // Night has come by the time the bell is rung, so the lights go out under the stars.
    // The fire's light on a face: the one key light, warm, coming from the fire to whoever the camera is on.
    // A light of its own would recompile every lit material in the valley. The scenery's shadows are the moon's, so
    // they rest; the characters' own turn with style.sun. setLight puts it all back.
    firelight:(from,gain)=>{style.sun.value.copy(from);sun.color.set('#ff9d52');sun.intensity=gain;sun.shadow.intensity=0;sun.position.copy(sun.target.position).addScaledVector(from,900);hemisphere.color.set('#6a6078');hemisphere.intensity=.62;},
    nightfall:()=>arena.relight(()=>{setLight('moon');updateShadow(true);}),
    onOver:async clear=>{
      await kuriPages.show('morning');clear();navigation.suspend(true);
      await arena.leave(async()=>{
        neighbours.courier.did({event:'festival_over'});doorFlowers.visible=over();
        setLight('day');document.getElementById('light').value=timeOfDay='day';
        const {him:[x,y],kuri:[kx,ky],heading}=doorSpot;navigation.placeOnFoot(x,y,heading);navigation.suspend(true);
        homePost={x:kx,y:ky,heading:Math.atan2(y-ky,x-kx),clip:'sit',cut:true,from:[x,y]};updateShadow(true);
      },{covered:true});
      await kuriPages.turned();await kuriPages.hide();navigation.suspend(false);canvas.focus({preventScroll:true});
    }});
  addEventListener('keydown',e=>{if(e.code==='KeyE'&&festivalGate>=0&&!e.repeat){e.preventDefault();e.stopImmediatePropagation();leaveFestival();}},true);

  const player=()=>navigation.mode==='orbit'?null:navigation.mode==='fly'?{x:camera.position.x,y:-camera.position.z,z:camera.position.y}:navigation.state;
  // Grass pressed aside by the player and springing back behind them (MEADOW_PUSH_GLSL): where they
  // stand, then three earlier footholds that fade over 2.5 s. A pilot aloft is too high to touch it.
  const pressed=[];let pressClock=0;
  const pressMeadow=(who,dt)=>{
    pressClock+=dt;const slots=style.meadowPush.value;
    if(who&&(!pressed.length||Math.hypot(who.x-pressed[0].x,who.y-pressed[0].y)>.45)){pressed.unshift({x:who.x,y:who.y,z:who.z,at:pressClock});pressed.length=Math.min(pressed.length,3);}
    slots[0].set(who?.x??0,who?.z??-1e4,-(who?.y??0),who?1:0);
    for(let i=0;i<3;i++){const p=pressed[i];slots[i+1].set(p?.x??0,p?.z??-1e4,-(p?.y??0),p?Math.max(0,1-(pressClock-p.at)/2.5)*.8:0);}
    // A tumble's dust puff stirs the grass where it rolls (tag-presentation.js gust()), in the oldest foothold's slot.
    const puff=tagShow.gust();if(puff)slots[3].set(puff.x,puff.z,-puff.y,puff.w*1.2);
  };
  const meadowFocus=meadowViewFocus(camera,ground,undefined,player());updateMeadows(meadowFocus);

  let frame = 0, contextLost = false, stopped = false, lastFrame = 0, lastStamp = 0;
  let presenting=false,presentedOnce=false,openingFrame=null,audioPrepared=false;
  let elapsed = 0,lastReadout=0;
  const samples = [];
  const metrics = { frame: 0, framesMs: samples, cpuMs: 0, render: {}, get view() { return document.body.dataset.view; } };
  const fpsReadout=document.getElementById('fps-readout');
  let fpsSince=null,fpsFrame=0;
  function updateFps(time){
    if(fpsReadout.hidden)return;
    if(fpsSince===null){fpsSince=time;fpsFrame=metrics.frame;return;}
    const interval=time-fpsSince;
    if(interval<500)return;
    const label=`${Math.round(1000*(metrics.frame-fpsFrame)/interval)} FPS`;
    if(fpsReadout.textContent!==label)fpsReadout.textContent=label;
    fpsSince=time;fpsFrame=metrics.frame;
  }
  if(navigator.platform.startsWith('Mac')){
    const heldCommands=new Set();
    let commandTap=false;
    function clearCommand(){heldCommands.clear();commandTap=false;}
    window.addEventListener('keydown',event=>{
      if(event.key!=='Meta'){commandTap=false;return;}
      if(event.repeat)return;
      commandTap=presenting&&!heldCommands.size&&!event.altKey&&!event.ctrlKey&&!event.shiftKey;
      heldCommands.add(event.code);
    },true);
    window.addEventListener('keyup',event=>{
      if(event.key!=='Meta'||!heldCommands.delete(event.code))return;
      if(commandTap&&presenting){
        fpsReadout.hidden=!fpsReadout.hidden;
        fpsReadout.textContent='— FPS';
        fpsSince=null;
      }
      commandTap=false;
    },true);
    window.addEventListener('blur',clearCommand);
    document.addEventListener('visibilitychange',clearCommand);
  }
  const startup={ready:false,frames:0};
  // Read-only inspection hook used for repeatable visual/performance checks.
  const visibilityToggle=document.getElementById('visibility-spotlight'),adaptiveToggle=document.getElementById('adaptive');
  const playerVisibility=createPlayerVisibility(camera,renderer,[placements.group,forest.group,geology?.group,riverGranite.group,gorgeGranite.group,gondola.group].filter(Boolean),[placements.group,gondola.group]);
  window.tumbler = { cloudOrb, windVision, waterWaves, underwater, get arena(){return arena;},get ending(){return ending;},kuriPages, catFur, setFur, ghostRace, raceCourse, ropeSwings, rockBake, neighbours, talkScene, folkLayer:folk, buddy, winter, festival, fogFlow, fogWake, ropeLights, hitTest, sunSeen, lightPresets, underwater, waterContacts, waterRipples, mirror:{get enabled(){return reflectionSelect.value!=='off';},set enabled(on){reflectionSelect.value=on?'layered':'off';},
    get mode(){return reflectionSelect.value;},set mode(v){if(['off','mirror','layered'].includes(v))reflectionSelect.value=v;},layered,movers,probes:probeData,keep:mirrorKeep,get stats(){return reflectionSelect.value==='layered'?layered?.stats:mirror?.stats;},get target(){return mirror?.target;},get scale(){return mirror?.scale;},set scale(v){if(mirror)mirror.scale=v;},get reach(){return mirror?.reach;},set reach(v){if(mirror)mirror.reach=v;}},falls,organoid,tutor,boltzman,guided,parakiteTour,playerUI,setUiMode,arriveAt,places,startParakite,startParamotor,passTime,mountainMapStats,play,toTumbleHill,setTumbleMode, folk:folk.api,gondola,airCues,riverGranite,gorgeGranite,walkHeight,meadowAir,meadowWind,generators,startup,begin:beginGame,flightRig, distantTreeShadows, scene, camera, renderer, controls, navigation, character, firstPerson, paraSignals, paraPass, paraStreaks, soundscape, salvage, ride: { config: rideConfig, snowAt, surfaceAt, height: rideHeight, hitTest, worldmap, setActivity }, freeride: { config: freerideConfig, rig: freerideRig, grind, traction: freeTraction }, forest, treeShadows, cloudPass, actorShadows, ground, terrain, geology, speedflying, transition, forestFloor, forestSoil, ecology, closeMeadow, cornLilies, meadow, metrics, views, setView, setLight, provenance: {files:verifiedFiles}, stats: { terrain:terrain.stats,forest: forest.stats, meadow: meadow.stats, placements: placements.stats } };
  async function prepareFirstView(){
    presenting=false;startup.ready=false;startup.rendered=false;startup.playing=false;
    loading.show();status.textContent='Letting the light settle…';
    paraPass.warm();windVision.warm();
    await mountainMap;
    loading.meter(.63,'Waking the light…');
    await firstPerson.prewarm();
    loading.meter(.66,'Finding Cat Ronin…');
    // Everything the first walk frame needs is warmed behind the journal: the
    // village view, then the walk view the player will actually open on. The
    // journal is opaque and the arrival is warmed through the real select('walk')
    // state, so the entry is a cut to a frame that already exists rather than a
    // camera move interpolating between two scenes.
    const warmOptions={
      prepare(){
        terrain.update(camera,canvas.height);water.userData.update?.(camera);riverGranite.update(camera,canvas.height);gorgeGranite.update(camera,canvas.height);forest.update(camera,shadowCentre);forestFloor.update(camera);mountainPlants.update(camera);updateShadow();
        meadowViewFocus(camera,ground,meadowFocus,player());updateMeadows(meadowFocus);
        airCues.update(camera,0);ecology.update(camera,elapsed);sky.position.copy(camera.position);
        const wind=navigation.sampleEnvironment(camera.position.x,-camera.position.z,camera.position.y);
        style.wind.value.set(wind.wx/Math.max(1,flightConfig.wind.speed_mps),-wind.wy/Math.max(1,flightConfig.wind.speed_mps));
      },
      compile:()=>renderer.compileAsync(scene,camera),
      render(){
        renderer.info.reset();
        const pilot=navigation.state;
        actorFocus.set(pilot?.x??camera.position.x,pilot?.z??camera.position.y,-(pilot?.y??-camera.position.z));
        actorShadows.update(actorFocus,style.sun.value);
        renderMirror();
        renderWorld({strength:Number(motionSelect.value),submerged:underwater.active,sun,target:paraPass.supported?paraPass.target:null});
        if(paraPass.supported)paraPass.render(cloudPass.opaque.depthTexture,{smear:0,lens:0,velocity:[0,0,0]});
      },
      signature:()=>JSON.stringify([renderer.info.memory,renderer.info.programs.length,forest.stats.adopted.lodCounts,meadow.stats.tiles,forestFloor.stats.plants]),
      pending:()=>forest.stats.adopted.transitioning>0,
      finish:()=>finishGpu(renderer.getContext()),
    };
    // Progress is the work: completed draws plus the consecutive stable ones
    // that the completion rule actually requires. It is not a time estimate.
    const share=p=>Math.min(1,.45*Math.min(1,p.frames/16)+.55*(p.stable/p.stableFrames));
    const warmView=onProgress=>warmScene({...warmOptions,onProgress});
    // The first load warms the opening framing the glide starts from, not the Look around viewpoint.
    if(!viewParam&&!requestedCourse&&!requestedPractice&&!requestedOrganoid&&!presentedOnce){
      openingCamera(0,camera.position,controls.target);controls.update();
      camera.fov=openingShot.fov;camera.updateProjectionMatrix();
    }
    // Build the shaders the map's view needs (falls, far terrain, river rock) and the next hour's tree pictures now,
    // so opening the map does not stall. The camera goes back before the view below is warmed.
    {
      const pose={position:camera.position.clone(),quaternion:camera.quaternion.clone(),fov:camera.fov};
      playerUI.prepare();playerUI.mapPose(camera);warmOptions.prepare();cloudPass.air.prepare();fogFlow.prepare();await renderer.compileAsync(scene,camera);
      camera.position.copy(pose.position);camera.quaternion.copy(pose.quaternion);camera.fov=pose.fov;camera.updateProjectionMatrix();camera.updateMatrixWorld();
      if(contextLost||stopped)return;
      while(!forest.bakeAhead(underNextLight));aheadFor=timeOfDay;
    }
    const result=await warmView(p=>loading.meter(.66+.16*share(p),'Rendering the village…'));
    // A ?view=, ?course= or ?encounter= link is a developer shortcut that starts
    // where it is told, so it keeps the cheaper single-view startup.
    const intro=!viewParam&&!requestedCourse&&!requestedPractice&&!requestedOrganoid;
    // The gate is the first entry only. A context recovery must return the
    // player to the activity they were in, not dump them on foot.
    const gate=intro&&!presentedOnce;
    let arrival=null;
    if(gate){
      loading.meter(.82,'Finding the meadow…');
      arrival=await navigation.warmArrival(()=>warmView(p=>loading.meter(.82+.12*share(p),'Rendering the meadow…')),{restore:false,arrival:OPENING_ARRIVAL});
      // The journal covers the world, and the warm leaves the camera, walk
      // state, orbit target and scenery-shadow focus exactly where the entry
      // needs them. Keeping them is what makes the entry cut cheap: the first
      // live frame reuses the warmed shadow map instead of rebuilding it.
      navigation.suspend(true);
      modeSelect.value='walk';document.body.dataset.flying='false';updateHelp('walk');
      document.body.dataset.ui='hidden';
    }
    // Direct links also prepare audio before handing over input. Otherwise
    // the first movement or look can pay for device and graph initialization.
    if(!audioPrepared){
      loading.meter(.96,'Preparing sound…');
      await nextPaint();
      if(contextLost||stopped)return;
      try {
        await soundscape.prepare();
        audioPrepared=true;
      } catch(error) {
        audioPrepared=false;
        console.warn('Tumbler could not prepare audio',error);
      }
    }
    firstPerson.finishWarm();
    if(contextLost||stopped)return;
    if(gate){
      loading.meter(.98,'Drawing the meadow…');
      // He is already standing at OPENING_ARRIVAL in walk mode; the camera opens on the tour's first
      // point and, once the player enters, flies it round to him until they take over.
      if(!resumeAt){navigation.introShot(openingCamera,openingShot);openingFlight.begin();}
      const time=await nextPaint();
      if(contextLost||stopped)return;
      drawFrame(time,0);
      if(contextLost||stopped)return;
      retainOpeningFrame();
      await finishGpu(renderer.getContext());
      if(contextLost||stopped)return;
    }
    Object.assign(startup,result,{warm:{orbit:result.frames,arrival:arrival?.frames??0}});
    // Warm-up costs must not enter play's clock or adaptive-quality samples.
    samples.length=0;lastFrame=0;qualityGate.reset(performance.now());
    status.textContent='Ready for the mountains.';updateStamp();
    if(gate){
      // The world is drawn and fenced; the journal now waits for the player's
      // gesture. That gesture is also what lets the browser start audio, so the
      // game never claims sound is on while the context is still suspended.
      startup.rendered=true;
      loading.ready('The valley is ready.',beginGame);
      // Automated runs have no gesture to give; they enter through the same
      // door rather than hanging on a button, and say so in `startup`.
      if(navigator.webdriver)beginGame({auto:true});
      return;
    }
    Object.assign(startup,{ready:true,rendered:true,playing:true});
    presentedOnce=true;presenting=true;loading.reveal();resume();
  }
  function retainOpeningFrame(){
    // WebGL may clear its drawing buffer after compositing. Keep just the
    // opening frame until play can replace it, without changing WebGL buffering.
    const copy=document.createElement('canvas');
    copy.className='opening-frame';
    copy.setAttribute('aria-hidden','true');
    copy.width=canvas.width;copy.height=canvas.height;
    copy.getContext('2d',{alpha:false}).drawImage(canvas,0,0);
    canvas.after(copy);
    openingFrame=copy;
  }
  function clearOpeningFrame(){
    openingFrame?.remove();
    openingFrame=null;
  }
  function beginGame({auto=false}={}){
    if(!startup.rendered||presenting||startup.playing||stopped||contextLost)return;
    loading.reveal();
    navigation.suspend(false);
    canvas.focus({preventScroll:true});
    if(resumeAt&&!metGiver(neighbours.courier.story))parakiteTour.offer();
    status.textContent='Walk the meadow.';
    presenting=true;presentedOnce=true;
    startup.ready=true;startup.playing=true;if(auto)startup.autoStarted=true;
    if(!auto&&audioPrepared){
      unlockSound();
      // A browser may not take a controller's press as leave to make sound: then it waits for a key or a click.
      setTimeout(()=>{if(!soundscape.running&&!playerUI.isOpen)playerUI.notice('Press any key, or click, for sound');},1500);
    }
    // Let the prepared view reach the screen before the next render begins.
    requestAnimationFrame(()=>requestAnimationFrame(resume));
  }
  function updateStamp() {
    const ordered = [...samples].sort((a,b) => a-b);
    const percentile = p => ordered[Math.floor((ordered.length - 1) * p)] ?? 0;
    stamp.textContent = [
      `Render cap ${WEB_FPS} FPS · scale ${pixelRatio.toFixed(2)}× · canopy budget 30 Hz`,
      `${renderer.info.render.calls} draws · ${renderer.info.render.triangles.toLocaleString()} triangles`,
      `Frame interval p50 ${percentile(.5).toFixed(1)} ms · p95 ${percentile(.95).toFixed(1)} ms`,
      `CPU submit ${metrics.cpuMs.toFixed(1)} ms · ${canvas.width} × ${canvas.height}`,
      `${forest.stats.trees.toLocaleString()} trees · ${forest.stats.near} nearby meshes · ${forest.stats.tiles} batches`,
      `Redwoods LOD 0 / 1 / 2 / 3: ${forest.stats.adopted.lodCounts.join(" / ")} · ${forest.stats.adopted.culled} culled · select ${forest.stats.adopted.selectionMs.toFixed(1)} ms`,
      `${meadow.stats.patches.toLocaleString()} meadow cells · ${meadow.stats.tiles} batches`,
      `${generators.stats.turbines} turbines · ${generators.stats.blimps} blimps · ${generators.stats.rpm.toFixed(1)} rpm mean · wind ${(generators.stats.windMps*3.6).toFixed(0)} km/h at the hubs · ${generators.stats.spinning} turning`,
      `Version ${VERSION} · verified ${verifiedFiles} fetched files · generation ${manifest.commit.slice(0,8)} · local working tree`,
    ].join('\n');
  }
  function animate(time) {
    frame = 0;
    if (!presenting || contextLost || stopped || document.hidden) return;
    if(!framePacer.due(time)){navigation.poll();frame=requestAnimationFrame(animate);return;}
    const delta = lastFrame ? time - lastFrame : 0;
    lastFrame = time;
    if (delta > 0 && delta < 500) { samples.push(delta); if (samples.length > 240) samples.shift(); }
    drawFrame(time,delta);
    if(stopped||contextLost)return;
    updateFps(time);
    clearOpeningFrame();
    frame=requestAnimationFrame(animate);
  }
  function drawFrame(time,delta){
    if(playerUI.isOpen)delta=0;  // paused: drawn, not stepped
    elapsed += Math.min(delta, 50) / 1000;
    style.time.value = elapsed;
    // A landed katana blow shakes the view; the offset is taken back off before
    // navigation places the camera again, so it never drifts the follow.
    camera.position.sub(cameraShake);
    gondola.update();
    const tourFoot=navigation.mode==='walk'&&navigation.state?.mode!=='climb'&&navigation.state?.mode!=='swim'?navigation.state:null;
    openingFlight.update(startup.playing?Math.min(delta,50)/1000:0);
    document.body.toggleAttribute('data-opening',!!navigation.shot?.intro);
    parakiteTour.update(Math.min(delta,50)/1000,tourFoot);
    const tagMove=navigation.mode==='walk'&&!navigation.state?.mode?folk.api.world.tag?.move:null;
    const tagPose=tagMove?act(tagMove,'player',folk.api.moveInfo,walkHeight):null;
    // Awake throughout: a move acted over his seated idle reads as a heap on the ground.
    if(tagPose){if(!tagHold)navigation.suspend(true);tagHold=tagMove;character.wake();character.pose(tagPose.bones);}
    if(!organoid.active&&!parakiteTour.cinematic&&!talkScene?.cinematic&&!ending?.cinematic)navigation.update(Math.min(delta,50)/1000);
    ghostRace?.update(Math.min(delta,50)/1000);
    if(tagPose){
      const s=navigation.state;s.x=tagPose.x;s.y=tagPose.y;s.vx=0;s.vy=0;s.speed=0;
      place(character.object,tagPose,folk.api.moveInfo.player.hip_m*characterConfig.scale);
    }else if(tagHold){
      const held=tagHold,land=held.land.player,s=navigation.state;tagHold=null;navigation.suspend(false);
      if(land&&s){const z=walkHeight(land[0],land[1]);s.x=land[0];s.y=land[1];if(Number.isFinite(z))s.z=z;
        const yaw=held.yaw?.player;if(Number.isFinite(yaw)){s.heading=yaw;character.object.quaternion.setFromAxisAngle(character.object.up,yaw+Math.PI/2);}}
    }
    // Overlays (labels, markers) project points through the camera before the render would refresh its matrices.
    camera.updateMatrixWorld();
    playerUI.hold();
    // One slab of next-hour tree tiles a frame (a few ms) until the set is ready; not while the map or a pan shows.
    if(aheadFor!==timeOfDay&&lightName===timeOfDay&&!playerUI.isOpen&&!navigation.shot&&forest.bakeAhead(underNextLight))aheadFor=timeOfDay;
    salvage?.update(Math.min(delta,50)/1000,yardPlayer(),{active:!navigation.suspended&&!organoid.active&&!parakiteTour.cinematic});
    const onFoot=navigation.mode==='walk'&&navigation.state?.mode!=='climb'&&navigation.state?.mode!=='swim'?navigation.state:null;
    // In a game of tag the spotlight is always on: he must never be lost behind scenery mid-chase.
    const spotlight=visibilityToggle.checked||tagShow.active;
    if(!flightConfig.modes[navigation.mode]){paraSignals.update(null,{},0,0);firstPerson.update({active:false});paraStreaks.update(null);}
    const treePlay=navigation.mode==='walk'&&['climb','branch','tree-jump'].includes(navigation.state?.mode);
    const treePlayer=navigation.state;treePlayFocus.value.set(treePlayer?.x??0,(treePlayer?.z??0)+.9,-(treePlayer?.y??0),treePlay&&spotlight?1.8:0);
    const guide=parakiteTour.sceneryLead;
    const pilot=navigation.state;
    guidedShadowLead=navigation.view==='chase'&&guide&&pilot&&!pilot.grounded&&
      Math.hypot(guide.x-pilot.x,guide.y-pilot.y)<85?guide:null;
    folk.update(Math.min(delta,50)/1000,onFoot,!!guide||openingFlight.flying,buddy.bubble);
    neighbours?.update(Math.min(delta,50)/1000,navigation.mode,navigation.state,{flying:!!flightConfig.modes[navigation.mode]&&navigation.state?.grounded===false,onHead:ecology.visits.bee.v.state==='perch',
      put_away:!!ending?.cinematic,lesson:['idle','offering'].includes(parakiteTour.phase)?lessonEnd:'active',hold:parakiteTour.cinematic?'scene':parakiteTour.phase!=='idle'||openingFlight.flying?'lead':null});
    if(arena){const s=navigation.state;if(arena.shouldEnter(festivalOpen(neighbours.courier.story),s))enterFestival();festivalGate=arena.update(Math.min(delta,50)/1000,s);}
    buddy.update(Math.min(delta,50)/1000,buddyPlayer(),{post:ending?.post??homePost,quiet:!!talkScene?.cinematic||!!ending?.cinematic||kuriPages.open||!!document.body.dataset.menu,busy:arena?.inside||!!neighbours?.courier.talking||parakiteTour.phase!=='idle'||organoid.active,facts:neighbours?buddyFacts():[],time:folk.api.world.time});
    talkScene?.update(Math.min(delta,50)/1000);
    ending?.update(Math.min(delta,50)/1000);
    if(homePost){const s=navigation.state;if(!s||Math.hypot(s.x-homePost.from[0],s.y-homePost.from[1])>2.5)homePost=null;}
    toyEffects?.update(Math.min(delta,50)/1000,playNow()/1000);
    const game=navigation.mode==='walk'?tagView():null,watch=game?.partner;
    tagSight=watch?tagSightAt.set(watch.x,watch.z+.8,-watch.y):null;
    tagShow.update(Math.min(delta,50)/1000,game,game&&{x:navigation.state.x,y:navigation.state.y,z:navigation.state.z,height:1.1*characterConfig.scale});
    // The chevron is drawn through everything: off while a neighbour's scene or the map is up, like the tag HUD (scene.html).
    if(talkScene?.cinematic||ending?.cinematic||document.body.dataset.menu)tagShow.marker.visible=false;
    const quake=delta&&navigation.mode==='walk'?(character.shake??0)*Number(motionSelect.value):0;
    cameraShake.set((Math.random()-.5)*quake,(Math.random()-.5)*quake,(Math.random()-.5)*quake);camera.position.add(cameraShake);
    if(!organoid.active&&!parakiteTour.cinematic&&!talkScene?.cinematic&&!ending?.cinematic&&navigation.mode!=='orbit'&&navigation.view==='chase')navigation.constrainCamera();
    character.glint(camera.position,Math.min(delta,50)/1000,Number(motionSelect.value)>0);
    tutor.update(Math.min(delta,150)/1000,onFoot);
    if(navigation.mode==='parakite'&&boltzman.failed(navigation.state,Math.min(delta,150)/1000))retryCourse();
    boltzman.update(Math.min(delta,150)/1000,navigation.state,!!flightConfig.modes[navigation.mode]&&!navigation.state?.launching);
    organoid.update(Math.min(delta,150)/1000,onFoot);
    playerVisibility.update(character.object.position.clone().add(new T.Vector3(0,1.1*characterConfig.scale,0)),spotlight&&!organoid.active&&navigation.mode!=='orbit'&&navigation.mode!=='fly'&&navigation.view==='chase',characterConfig.scale,treePlay,tagSight);
    underwater.update(Math.min(delta,50)/1000,{...lightPresets[lightName],name:lightName},canvas.height,airUniforms.uSunSeen.value);soundscape.setUnderwater(underwater.depth);airCues.update(camera,Math.min(delta,50)/1000);meadowAir.update(Math.min(delta,50)/1000);
    generators.update(Math.min(delta,50)/1000);cloudOrb.update(Math.min(delta,50)/1000,camera,lightPresets[lightName].sky??lightName);
    terrain.update(camera,canvas.height);water.userData.update?.(camera);riverGranite.update(camera,canvas.height);gorgeGranite.update(camera,canvas.height);forest.update(camera,shadowCentre);forestFloor.update(camera);mountainPlants.update(camera);ropeSwings.update(Math.min(delta,50)/1000,navigation.mode==='walk'?navigation.state:null,camera.position);updateShadow(false,true);meadowViewFocus(camera,ground,meadowFocus,player());pressMeadow(player(),Math.min(delta,50)/1000);updateMeadows(meadowFocus);visitors.update(Math.min(delta,50)/1000);stepLeave(Math.min(delta,50)/1000);play.update(Math.min(delta,50)/1000,camera,[...(onFoot?[onFoot]:[]),...folk.api.world.cats.filter(c=>c.body.mode==='walk').map(c=>({...c.body.state,radius:.25}))]);waterContacts.begin(Math.min(delta,50)/1000);ecology.setDiver(navigation.mode==='walk'?navigation.state:null,character);ecology.update(camera,elapsed,waterContacts);festival.update(Math.min(delta,50)/1000,camera,canvas.height);
    if(navigation.mode!=='orbit'&&navigation.mode!=='fly'&&character.object.visible)pawContacts.report(waterContacts,characterConfig.scale);
    for(const wing of wingContacts)wing.report(waterContacts);
    {
      // A dive's splash, the air it drags down, and now and then a breath let go under the water.
      const s=navigation.mode==='walk'?navigation.state:null,step=Math.min(delta,50)/1000,pool=s?.mode==='swim'?walkHeight.waterAt(s.x,s.y):null;
      if(pool){
        const v={x:s.vx??0,y:s.vz??0,z:-(s.vy??0)},at={x:s.x,y:s.z,z:-s.y};
        if(s.plunge&&!wasPlunging){const size=plungeSize(s.plunge);plungeFx.enter(at.x,pool.surface_z,at.z,s.plunge,v);waterContacts.splash(s.x,s.y,pool.surface_z,{radius:.6+.7*size,strength:.35+.65*size,kind:'plunge'});}
        plungeFx.trail(at,v,step,pool.surface_z);
        if(s.under&&(breathIn-=step)<0){breathIn=2.6+Math.random()*2.4;const h=s.heading??0;plungeFx.breath(at.x+Math.cos(h)*.5,at.y+1.1*characterConfig.scale,at.z-Math.sin(h)*.5,pool.surface_z);}
      }
      wasPlunging=!!(pool&&s.plunge);plungeFx.update(step,camera,canvas.height);
    }
    waterContacts.end();waterRipples.update(Math.min(delta,50)/1000,camera,waterContacts.contacts);waterWaves.update(Math.min(delta,50)/1000,style.wind.value);soundscape.update(camera,navigation,(kind,maxM,limit)=>ecology.nearby(kind,camera,maxM,limit),paraSignals.sample);updateFoley(Math.min(delta,50)/1000);

    // The canopy owns its view-focused tile budget and conservative wind bounds.
    const flight=navigation.state;
    const rider=rideModes.includes(navigation.mode)?flight:null,riderSpeed=rider?Math.hypot(rider.vx,rider.vy,rider.vz):0;
    const airborne=!!flightConfig.modes[navigation.mode];
    parakitePractice.render();
    if(!airborne||navigation.state?.grounded)windVision.end();
    windAloft=airborne&&!navigation.state?.launching&&!navigation.state?.grounded?windAloft+delta/1000:0;
    if(!windShown&&windAloft>4&&parakiteTour.phase==='idle')seeWind();
    windVision.update(Math.min(delta,50)/1000);
    const air=airborne?navigation.air:null;
    if(time-lastReadout>125){
      lastReadout=time;
      const readout=document.getElementById('flight-readout');
      const rotationalReadout=flight?.mode==='parakite';
      const lessonActive=!!navigation.flightLesson;
      const touchdown=flight?.landingQuality?
        `${flight.collapsed?'Collapsed wing · ':''}${flight.landingQuality[0].toUpperCase()+flight.landingQuality.slice(1)} touchdown · ${(flight.landingSpeed??0).toFixed(1)} m/s down · ${(flight.landingNormalSpeed??flight.landingSpeed??0).toFixed(1)} m/s into ground · ${((flight.landingGroundSpeed??0)*3.6).toFixed(0)} km/h along ground`+
        ((flight.landingRunM??0)>.5?` · ${Math.round(flight.landingRunM)} m run`:''):'Landed';
      readout.textContent=navigation.mode==='unicycle'?freerideReadout(flight):rider?(rider.crashed?`Contact: ${rider.crashed} · Launch to go again`:
        `${rideConfig.modes[rider.mode].label} · ${(riderSpeed*3.6).toFixed(0)} km/h · ${Math.round(rider.startZ-rider.z)} m down · ${(rider.distance/1000).toFixed(2)} km · ${rider.grounded?rider.surface:'airborne'}`):
        !airborne?(navigation.mode==='walk'?(navigation.message||(flight.mode==='climb'?(flight.launchReady?'Crown perch · E / X: launch para':'Climbing · E / X: step onto a nearby branch · Space / A: jump off'):flight.mode==='stair'?(flight.stairPhase==='rail'?'Sliding the handrail · let go of Shift / LB to stop · Space / A: jump off':'Stair · move: up or down · Space / A: hop · stick out + Space / A: vault the rail or jump off · Shift / LB: slide the handrail'):flight.mode==='wall'?(flight.wallPhase==='run'?'Wall run · Space / A: wall jump · Ctrl / R3: let go':flight.wallPhase==='up'?'Running up the wall · Space / A: kick off':'Pulling up'):flight.mode==='branch'?'On branch · move along limb · Space / A: leap toward another tree · E / X near trunk: climb':flight.mode==='tree-jump'?'Leaping to branch':null)||`On foot · V: ${navigation.view==='first'?'chase view':'first person'} · Space / A: ${flight.jumpPhase==='airborne'?flight.jumpStyle.replace('_',' '):'jump'}${flight.harnessMode?' · E / X: reharness':''}`):''):
        flight.launching?`${flight.launchStage==='running'?'Running for takeoff':'Inflating the wing'} · ${Math.round((flight.launchProgress??0)*100)}%\n${(flight.speed*3.6).toFixed(0)} km/h · E / X: cancel and unhook`:
        flight.grounded?`${flight.launchAborted?flight.figure:touchdown}${flight.impact?` · Contact with ${flight.impact}`:''}\n${lessonActive?'Space / A: retry from the bench':navigation.message||'E / X: unhook · Space / A: launch here'}`:
        `${flightConfig.modes[flight.mode].label}  /  ${flightConfig.weather[navigation.weather].label}\n`+
        (rotationalReadout?`Air ${Math.round(flight.speed*3.6)} km/h · ${Math.round(air.agl)} m above ground\n`:
          `${(flight.speed*3.6).toFixed(0)} km/h AIR   ${(flight.groundSpeed*3.6).toFixed(0)} GROUND   ${Math.round(air.agl)} m AGL\n`)+
        `${flight.vario>=0?'+':''}${flight.vario.toFixed(1)} m/s   ${flight.load.toFixed(1)} g   Wind from ${Math.round((Math.atan2(-air.wx,-air.wy)*180/Math.PI+360)%360)}° ${(air.windSpeed*3.6).toFixed(0)} km/h`+
        (flight.mode==='paramotor'?`   Motor ${Math.round(flight.engine*100)}% / set ${Math.round(flight.throttle*100)}% · ${Math.round(flight.thrustN??0)} N thrust`:'')+
        (flight.mode==='parakite'?`\nHandle pull L ${Math.round(flight.handleLeft*100)}% / R ${Math.round(flight.handleRight*100)}% · 45% best glide`:
          `\nBrakes L ${Math.round(flight.brakeLeft*100)}% / R ${Math.round(flight.brakeRight*100)}% · Speedbar ${Math.round(flight.accelerator*100)}%`)+
        (flight.rotation?`\nWing pressure L ${Math.round(flight.rotation.pressure[1]*100)}% / R ${Math.round(flight.rotation.pressure[0]*100)}%`:'')+
        (lessonActive?'':`\n${flight.figure}`)+
        (flight.stall>.15&&!flight.rotation?'\nLOW ENERGY · Ease the handles':air.lee>.15?'\nLEE SIDE · Descending, turbulent air':Math.abs(air.turbulence)>.85?'\nTURBULENT AIR':'');
      readout.dataset.warning=String(airborne&&!flight.launching&&(flight.grounded?flight.landingQuality==='hard':
        flight.stall>.15||flight.rotation?.pressure.some(value=>value<.65)||air.agl<12));
      if(airborne&&flight.challenge){
        const goal=flightConfig.challenges[flight.challenge.id],progress=flight.challenge;
        readout.textContent+=`\n${goal.label}: ${progress.status==='complete'?'Complete':progress.status==='retry'?'Try again on your next flight':goal.goal==='linked_turns'?`${progress.lastSide?Math.min(progress.turns+1,goal.reversals+1):0} / ${goal.reversals+1} turns`:`Touch down gently below ${Math.round(goal.max_ground_mps*3.6)} km/h`}`;
      }
      if(airborne&&scenicCourse){
        const launch=flightConfig.launches[siteSelect.value];
        scenicProgress=stepScenicCourse(scenicCourse,scenicProgress,flight,launch.xy_m);
        const next=scenicCourse.landmarks[scenicProgress.index];
        const distance=next?Math.round(Math.hypot(flight.x-next.position_m[0],flight.y-next.position_m[1])):0;
        const bearing=next?Math.atan2(next.position_m[1]-flight.y,next.position_m[0]-flight.x)-flight.heading:0;
        const delta=Math.atan2(Math.sin(bearing),Math.cos(bearing));
        const arrow=Math.abs(delta)<.2?'↑':delta>0?'↖':'↗';
        const arrivalLabel={exit:'Valley exit · continue to the meadow',approach:scenicCourse.arrival?.label,landed:'Landed · fly again',retry:'Run ended · fly again'}[scenicProgress.phase];
        readout.textContent+=`\n${scenicCourse.label} · ${arrivalLabel??(next?`${arrow} ${next.label} · ${distance} m`:'Valley reached · keep exploring')}`;
      }
      paraGuide.update(airborne?scenicCourse:null,scenicProgress,flight,document.getElementById('course-guide').checked,air);
      document.body.dataset.flying=String(airborne);document.body.dataset.pilotView=navigation.view;
    }
    const practiceLanded=onPracticeFlight()&&flight?.grounded&&!flight.launching;
    // A guided course that has ended, or a pilot down on one, may fly it again (or pick another from the sites).
    const guidedDone=airborne&&boltzman.course&&(boltzman.state?.ended||flight?.grounded&&!flight.launching);
    courseRetry.hidden=!!navigation.flightLesson||!(airborne&&(practiceLanded||guidedDone||scenicCourse&&['landed','retry'].includes(scenicProgress?.phase)&&document.getElementById('course-guide').checked));
    if(!courseRetry.hidden){
      courseRetry.dataset.practice=String(!!practiceLanded);
      courseRetry.textContent=`Fly ${practiceLanded?practiceLaunch.label:guidedDone?boltzman.course.label:scenicCourse.label} again ↗`;
    }
    const localWind=air??navigation.sampleEnvironment(camera.position.x,-camera.position.z,camera.position.y);
    style.wind.value.set(localWind.wx/Math.max(1,flightConfig.wind.speed_mps),-localWind.wy/Math.max(1,flightConfig.wind.speed_mps));
    // Slow, bounded adaptation of the forest's detail. The picture keeps its full resolution: halving the pixels
    // gained about one frame a second (docs/reviews/s2-playtest-2026-12-18), so the user stopped it.
    // The opening shot is held out: its frames are not steady play, so the gate also restarts the sample window.
    const next=qualityGate.decide(time,samples,adaptiveToggle.checked,navigation.shotActive||organoid.active);
    if(next!==null&&Math.abs(next-qualityScale)>.001){qualityScale=next;adoptedForest.setQuality(qualityScale);samples.length=0;}
    fogFlow.warm(lightPresets.fog.air);updateAir(Math.min(delta,50)/1000);ropeLights?.update(style.time.value,style.wind.value);
    sky.position.copy(camera.position);
    const start = performance.now();
    try {
      renderer.info.reset();
      const pilot=navigation.state;
      actorFocus.set(pilot?.x??camera.position.x,pilot?.z??camera.position.y,-(pilot?.y??-camera.position.z));
      actorShadows.update(actorFocus,style.sun.value);
      const presentation=paraSignals.sample,para=paraPass.supported&&airborne&&presentation.active&&Number(motionSelect.value)>0&&(presentation.smear>.001||presentation.lens>.001);
      if(para)paraPass.prepare();
      renderMirror();
      renderWorld({strength:Number(motionSelect.value),submerged:underwater.active,sun,target:para?paraPass.target:null});
      if(para)paraPass.render(cloudPass.opaque.depthTexture,presentation);
      if(!document.body.dataset.menu)windVision.render(cloudPass.opaque.depthTexture);
    }
    catch (error) { stopped = true;presenting=false;loading.fail(error);status.textContent = `Render error: ${error.message}`; console.error(error); return; }
    metrics.cpuMs = performance.now() - start; metrics.frame++;
    Object.assign(metrics.render, renderer.info.render);
    if (time - lastStamp > 700) { updateStamp(); lastStamp = time; }
  }
  function resume() { lastFrame = 0;fpsSince=null;framePacer.reset(); if (presenting && !frame && !contextLost && !stopped && !document.hidden) frame = requestAnimationFrame(animate); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(frame); frame = 0; } else resume(); });
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault(); contextLost = true; cancelAnimationFrame(frame); frame = 0;
    // The shot's clock is frozen while the context is gone; restart it cleanly
    // instead of resuming an interpolation whose frames nobody saw.
    navigation.cancelShot();organoid.skip();
    clearOpeningFrame();
    presenting=false;startup.ready=false;startup.rendered=false;loading.show('The light slipped away. Preparing it again…');
    status.textContent = 'Graphics paused — recovering…';
  });
  canvas.addEventListener('webglcontextrestored', async () => {
    try { contextLost=false;cloudPass.lighting.update(true);cloudPass.shadows.update(true);forest.rebuildImpostors();distantTreeShadows.update(style.sun.value,true);ecology.rebuildImpostors();updateShadow(true);await prepareFirstView(); }
    catch(error){stopped=true;loading.fail(error);console.error(error);}
  });
  window.addEventListener('pagehide', e => { if (!e.persisted) { stopped = true; cancelAnimationFrame(frame); riverGranite.dispose();gorgeGranite.dispose();geology?.dispose();terrain.dispose();distantTreeShadows.dispose();forest.dispose();treeShadows.dispose();ecology.dispose();airCues.dispose();forestLitterTexture.dispose();litterBitmap.close();forestFloor.dispose();mountainPlants.dispose();ropeSwings.dispose();rillWater.dispose();forestSoil.dispose();meadowAir.dispose();meadowWind.dispose();meadow.dispose();cornLilies.dispose();tutor.dispose();parakiteTour.dispose();talkScene?.dispose();organoid.dispose();soundscape.dispose();navigation.dispose();firstPerson.dispose();flightRig.dispose();character.dispose();folk.dispose();gondola.dispose();actorShadows.dispose();cloudPass.dispose();mirror?.dispose();layered?.dispose();paraPass.dispose();controls.dispose(); renderer.dispose(); } });
  await prepareFirstView();
  if(requestedOrganoid){
    toTumbleHill();
    navigation.cancelShot();
    const player=navigation.state;
    const [x,y]=organoid.approach;
    navigation.placeOnFoot(player.x,player.y,Math.atan2(y-player.y,x-player.x));
  }
  // The default opening is the journal's ready state: the world is drawn behind
  // it, and the Begin gesture is what starts play and audio. Developer links
  // (?view=, ?course=, ?encounter=) start where they are told, as before.
}
