/**
 * Interactive 2D ground-fog simulation centered on the player.
 * Produces an RGBA HalfFloat DataTexture for the fog shader:
 *   r = density multiplier (1 = ambient, ~0 = cleared, up to ~1.6 piled at wake edges)
 *   g = local flow velocity x (scene east, m/s)
 *   b = local flow velocity z (scene -north, m/s)
 *   a = curl / turbulence (0..1)
 */
import * as T from '../vendor/three.module.min.js';

const MAX_DT = 1 / 20;
const MAX_SUB_DT = 1 / 40;
const MAX_SPEED = 8.0;
const MAX_SPEED2 = MAX_SPEED * MAX_SPEED;
const MAX_DENSITY = 1.8;
const WIND_TAU = 3.0;
const REFILL_TAU = 12.0;
const VORTICITY_EPS = 1.2;
const DIFFUSION = 0.25;
const DIV_PILING = 1.8;
const CLEAR_RATE = 0.68;
const DRAG_RATE = 2.6;
const PUSH_GAIN = 2.8;
const MAX_CLEAR_HEIGHT = 25.0;
const FULL_CLEAR_HEIGHT = 1.5;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function finiteOr(v, fallback) {
  return Number.isFinite(v) ? v : fallback;
}

function heightAttenuation(heightAboveGround) {
  if (heightAboveGround >= MAX_CLEAR_HEIGHT) return 0;
  if (heightAboveGround <= FULL_CLEAR_HEIGHT) return 1;
  const t = (heightAboveGround - FULL_CLEAR_HEIGHT) / (MAX_CLEAR_HEIGHT - FULL_CLEAR_HEIGHT);
  const s = 1 - t;
  return s * s;
}

function bilinearAt(arr, N, x, z) {
  const i0 = Math.floor(x);
  const j0 = Math.floor(z);
  const i1 = i0 < N - 1 ? i0 + 1 : i0;
  const j1 = j0 < N - 1 ? j0 + 1 : j0;
  const tx = x - i0;
  const tz = z - j0;
  const r0 = j0 * N;
  const r1 = j1 * N;
  const a = arr[r0 + i0];
  const b = arr[r0 + i1];
  const c = arr[r1 + i0];
  const d = arr[r1 + i1];
  return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
}

function bilinear(arr, N, fi, fj) {
  return bilinearAt(arr, N, clamp(fi, 0, N - 1), clamp(fj, 0, N - 1));
}

function scrollGrid(state, dxCells, dzCells) {
  const N = state.resolution;
  const { d, vx, vz, curl, wake } = state;
  const rStart = dzCells >= 0 ? 0 : N - 1;
  const rEnd = dzCells >= 0 ? N : -1;
  const rStep = dzCells >= 0 ? 1 : -1;
  const cStart = dxCells >= 0 ? 0 : N - 1;
  const cEnd = dxCells >= 0 ? N : -1;
  const cStep = dxCells >= 0 ? 1 : -1;

  for (let row = rStart; row !== rEnd; row += rStep) {
    const srcRow = row + dzCells;
    const dstBase = row * N;
    if (srcRow < 0 || srcRow >= N) {
      for (let col = 0; col < N; col++) {
        const k = dstBase + col;
        d[k] = 1;
        vx[k] = 0;
        vz[k] = 0;
        curl[k] = 0;
        wake[k] = 0;
      }
      continue;
    }
    const srcBase = srcRow * N;
    for (let col = cStart; col !== cEnd; col += cStep) {
      const srcCol = col + dxCells;
      const dst = dstBase + col;
      if (srcCol < 0 || srcCol >= N) {
        d[dst] = 1;
        vx[dst] = 0;
        vz[dst] = 0;
        curl[dst] = 0;
        wake[dst] = 0;
      } else {
        const src = srcBase + srcCol;
        d[dst] = d[src];
        vx[dst] = vx[src];
        vz[dst] = vz[src];
        curl[dst] = curl[src];
        wake[dst] = wake[src];
      }
    }
  }
}

function resetAmbient(state, px, pz) {
  const half = state.sizeM * 0.5;
  const cellM = state.cellM;
  state.x0 = Math.round((px - half) / cellM) * cellM;
  state.z0 = Math.round((pz - half) / cellM) * cellM;
  state.d.fill(1);
  state.vx.fill(0);
  state.vz.fill(0);
  state.curl.fill(0);
  state.omega.fill(0);
  state.wake.fill(0);
  state.stepped = true;
}

function recenterOrReset(state, px, pz) {
  if (!state.stepped) {
    resetAmbient(state, px, pz);
    return true;
  }
  const N = state.resolution;
  const cellM = state.cellM;
  const half = state.sizeM * 0.5;
  const cx = state.x0 + half;
  const cz = state.z0 + half;
  const offX = px - cx;
  const offZ = pz - cz;
  const dxCells = Math.abs(offX) > cellM ? Math.round(offX / cellM) : 0;
  const dzCells = Math.abs(offZ) > cellM ? Math.round(offZ / cellM) : 0;
  if (Math.abs(dxCells) >= N || Math.abs(dzCells) >= N) {
    resetAmbient(state, px, pz);
    return true;
  }
  if (dxCells !== 0 || dzCells !== 0) {
    scrollGrid(state, dxCells, dzCells);
    state.x0 += dxCells * cellM;
    state.z0 += dzCells * cellM;
  }
  return false;
}

function stepVelocity(state, subDt, wx, wz, rimMask) {
  const N = state.resolution;
  const cellM = state.cellM;
  const invCell = 1 / cellM;
  const windAlpha = 1 - Math.exp(-subDt / WIND_TAU);
  const { vx, vz, vxTmp, vzTmp, omega, curl, wake } = state;

  // Semi-Lagrangian self-advection + exponential relaxation toward wind.
  for (let row = 0; row < N; row++) {
    const base = row * N;
    for (let col = 0; col < N; col++) {
      const k = base + col;
      const fi = col - vx[k] * subDt * invCell;
      const fj = row - vz[k] * subDt * invCell;
      let nvx = bilinear(vx, N, fi, fj);
      let nvz = bilinear(vz, N, fi, fj);
      nvx += (wx - nvx) * windAlpha;
      nvz += (wz - nvz) * windAlpha;
      const mag2 = nvx * nvx + nvz * nvz;
      if (mag2 > MAX_SPEED2) {
        const s = MAX_SPEED / Math.sqrt(mag2);
        nvx *= s;
        nvz *= s;
      }
      vxTmp[k] = nvx;
      vzTmp[k] = nvz;
    }
  }
  state.vx = vxTmp;
  state.vxTmp = vx;
  state.vz = vzTmp;
  state.vzTmp = vz;

  const u = state.vx;
  const w = state.vz;
  const inv2Cell = 0.5 * invCell;

  // Scalar vorticity omega = dvz/dx - dvx/dz on interior cells.
  for (let row = 1; row < N - 1; row++) {
    const base = row * N;
    for (let col = 1; col < N - 1; col++) {
      const k = base + col;
      omega[k] = ((w[k + 1] - w[k - 1]) - (u[k + N] - u[k - N])) * inv2Cell;
    }
  }

  // Vorticity confinement + normalized curl output (masked by wake & rim to ignore grid-entry velocity step).
  const confScale = VORTICITY_EPS * cellM * subDt;
  for (let row = 2; row < N - 2; row++) {
    const base = row * N;
    for (let col = 2; col < N - 2; col++) {
      const k = base + col;
      const mask = rimMask[k] * wake[k];
      if (mask <= 1e-4) {
        curl[k] = 0;
        continue;
      }
      const om = omega[k];
      const absOm = om < 0 ? -om : om;
      const sOm = absOm * 0.7;
      curl[k] = (sOm / (1 + sOm)) * mask;
      const gx = (Math.abs(omega[k + 1]) - Math.abs(omega[k - 1])) * inv2Cell;
      const gz = (Math.abs(omega[k + N]) - Math.abs(omega[k - N])) * inv2Cell;
      const glen2 = gx * gx + gz * gz;
      if (glen2 > 1e-12) {
        const invG = 1 / Math.sqrt(glen2);
        const nx = gx * invG;
        const nz = gz * invG;
        const nvx = u[k] + confScale * nz * om * mask;
        const nvz = w[k] - confScale * nx * om * mask;
        const mag2 = nvx * nvx + nvz * nvz;
        if (mag2 > MAX_SPEED2) {
          const s = MAX_SPEED / Math.sqrt(mag2);
          u[k] = nvx * s;
          w[k] = nvz * s;
        } else {
          u[k] = nvx;
          w[k] = nvz;
        }
      }
    }
  }
}

function injectPlayer(state, subDt, px, pz, pvx, pvz, radius, hFactor) {
  if (hFactor <= 0) return;
  const N = state.resolution;
  const cellM = state.cellM;
  const sigma = Math.max(radius * 2.5, cellM * 0.9);
  const bodySigma = Math.max(radius * 1.4, cellM * 0.65);
  const inv2Sigma2 = 1 / (2 * sigma * sigma);
  const inv2BodySigma2 = 1 / (2 * bodySigma * bodySigma);
  const invSigma = 1 / sigma;
  const reach = sigma * 3.6;
  const minCol = Math.max(0, Math.floor((px - reach - state.x0) / cellM));
  const maxCol = Math.min(N - 1, Math.ceil((px + reach - state.x0) / cellM));
  const minRow = Math.max(0, Math.floor((pz - reach - state.z0) / cellM));
  const maxRow = Math.min(N - 1, Math.ceil((pz + reach - state.z0) / cellM));

  const speed = Math.hypot(pvx, pvz);
  const dragGain = DRAG_RATE * hFactor * subDt;
  const pushSpeed = PUSH_GAIN * speed * hFactor * subDt;
  const speedFactor = 0.1 + 1.0 * (speed / 1.4);
  const clearGain = CLEAR_RATE * speedFactor * hFactor * subDt;
  const { vx, vz, d, wake } = state;

  for (let row = minRow; row <= maxRow; row++) {
    const zc = state.z0 + (row + 0.5) * cellM;
    const dz = zc - pz;
    const dz2 = dz * dz;
    const base = row * N;
    for (let col = minCol; col <= maxCol; col++) {
      const xc = state.x0 + (col + 0.5) * cellM;
      const dx = xc - px;
      const r2 = dx * dx + dz2;
      const kernel = Math.exp(-r2 * inv2Sigma2);
      if (kernel < 1e-4) continue;
      const k = base + col;

      // Mark active wake region wider than body clearing so wake shoulders compress/pile.
      const wMark = Math.min(1, kernel * 4.0) * hFactor;
      if (wMark > wake[k]) wake[k] = wMark;

      if (speed > 1e-4) {
        const dragAlpha = 1 - Math.exp(-dragGain * kernel);
        let nvx = vx[k] + (pvx - vx[k]) * dragAlpha + (dx * invSigma) * kernel * pushSpeed;
        let nvz = vz[k] + (pvz - vz[k]) * dragAlpha + (dz * invSigma) * kernel * pushSpeed;
        const mag2 = nvx * nvx + nvz * nvz;
        if (mag2 > MAX_SPEED2) {
          const s = MAX_SPEED / Math.sqrt(mag2);
          nvx *= s;
          nvz *= s;
        }
        vx[k] = nvx;
        vz[k] = nvz;
      }

      const bodyKernel = Math.exp(-r2 * inv2BodySigma2);
      d[k] *= Math.exp(-clearGain * bodyKernel);
    }
  }
}

function stepDensity(state, subDt, rimMask) {
  const N = state.resolution;
  const cellM = state.cellM;
  const invCell = 1 / cellM;
  const inv2Cell = 0.5 * invCell;
  const diffAlpha = clamp(DIFFUSION * subDt, 0, 0.2);
  const relaxAlpha = 1 - Math.exp(-subDt / REFILL_TAU);
  const wakeDecay = Math.exp(-subDt / REFILL_TAU);
  const { d, dTmp, vx, vz, wake, wakeTmp } = state;

  // Semi-Lagrangian advection of density and wake mask.
  for (let row = 0; row < N; row++) {
    const base = row * N;
    for (let col = 0; col < N; col++) {
      const k = base + col;
      const fi = clamp(col - vx[k] * subDt * invCell, 0, N - 1);
      const fj = clamp(row - vz[k] * subDt * invCell, 0, N - 1);
      dTmp[k] = bilinearAt(d, N, fi, fj);
      wakeTmp[k] = bilinearAt(wake, N, fi, fj) * wakeDecay;
    }
  }
  state.wake = wakeTmp;
  state.wakeTmp = wake;
  const activeWake = state.wake;

  // Diffusion, compressible wake-edge piling (-d * div u), and ambient refill.
  for (let row = 0; row < N; row++) {
    const base = row * N;
    const rUp = (row > 0 ? row - 1 : 0) * N;
    const rDn = (row < N - 1 ? row + 1 : N - 1) * N;
    for (let col = 0; col < N; col++) {
      const k = base + col;
      const cL = col > 0 ? col - 1 : 0;
      const cR = col < N - 1 ? col + 1 : N - 1;
      const center = dTmp[k];
      const lap = dTmp[base + cL] + dTmp[base + cR] + dTmp[rUp + col] + dTmp[rDn + col] - 4 * center;
      let val = center + diffAlpha * lap;

      const mask = rimMask[k] * activeWake[k];
      if (mask > 1e-4 && row > 0 && row < N - 1 && col > 0 && col < N - 1) {
        const div = ((vx[k + 1] - vx[k - 1]) + (vz[k + N] - vz[k - N])) * inv2Cell;
        val *= clamp(1 - div * subDt * DIV_PILING * mask, 0.5, 1.5);
      }

      val += (1 - val) * relaxAlpha;
      d[k] = clamp(val, 0, MAX_DENSITY);
    }
  }
}

function buildRimMask(N) {
  const mask = new Float32Array(N * N);
  const rimStart = Math.min(2, Math.floor(N / 8));
  const rimWidth = Math.min(6, Math.max(2, Math.floor(N / 6)));
  for (let row = 0; row < N; row++) {
    const dr = Math.min(row, N - 1 - row);
    for (let col = 0; col < N; col++) {
      const dc = Math.min(col, N - 1 - col);
      const edge = Math.min(dr, dc);
      const t = clamp((edge - rimStart) / rimWidth, 0, 1);
      mask[row * N + col] = t * t * (3 - 2 * t);
    }
  }
  return mask;
}

/** Allocate the Float32Array backing state for the fog simulation. */
export function createFogState({ resolution = 96, sizeM = 160 } = {}) {
  const N = Math.max(8, Math.floor(resolution));
  const count = N * N;
  return {
    resolution: N,
    sizeM,
    cellM: sizeM / N,
    x0: NaN,
    z0: NaN,
    stepped: false,
    d: new Float32Array(count).fill(1),
    dTmp: new Float32Array(count).fill(1),
    vx: new Float32Array(count),
    vz: new Float32Array(count),
    vxTmp: new Float32Array(count),
    vzTmp: new Float32Array(count),
    omega: new Float32Array(count),
    curl: new Float32Array(count),
    wake: new Float32Array(count),
    wakeTmp: new Float32Array(count),
    rimMask: buildRimMask(N),
  };
}

/** CPU bilinear sample of the density multiplier `r` at scene position `(x, z)`. */
export function sampleField(state, x, z) {
  if (!state.stepped || !Number.isFinite(x) || !Number.isFinite(z)) return 1;
  const N = state.resolution;
  const fi = (x - state.x0) / state.cellM - 0.5;
  const fj = (z - state.z0) / state.cellM - 0.5;
  return bilinear(state.d, N, fi, fj);
}

/** Advance the pure Float32Array fog field by `dt` seconds. */
export function stepField(state, dt, player, wind) {
  const px = finiteOr(player?.x, 0);
  const pz = finiteOr(player?.z, 0);
  const pvx = finiteOr(player?.vx, 0);
  const pvz = finiteOr(player?.vz, 0);
  const radius = finiteOr(player?.radius, 0.6) > 0 ? finiteOr(player?.radius, 0.6) : 0.6;
  const height = finiteOr(player?.heightAboveGround, 0);
  const wx = finiteOr(wind?.x, 0);
  const wz = finiteOr(wind?.z, 0);

  const teleported = recenterOrReset(state, px, pz);
  const clampedDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, MAX_DT) : 0;
  if (clampedDt <= 0) return;

  const hFactor = teleported ? 0 : heightAttenuation(height);
  const substeps = Math.max(1, Math.ceil(clampedDt / MAX_SUB_DT));
  const subDt = clampedDt / substeps;

  for (let s = 0; s < substeps; s++) {
    stepVelocity(state, subDt, wx, wz, state.rimMask);
    injectPlayer(state, subDt, px, pz, pvx, pvz, radius, hFactor);
    stepDensity(state, subDt, state.rimMask);
  }
}

/** Create the interactive fog field simulation and its GPU DataTexture. */
export function createFogSim({ resolution = 96, sizeM = 160 } = {}) {
  const state = createFogState({ resolution, sizeM });
  const N = state.resolution;
  const count = N * N;
  const texData = new Uint16Array(count * 4);
  const halfOne = T.DataUtils.toHalfFloat(1);
  const halfZero = T.DataUtils.toHalfFloat(0);
  for (let k = 0; k < count; k++) {
    const base = k * 4;
    texData[base] = halfOne;
    texData[base + 1] = halfZero;
    texData[base + 2] = halfZero;
    texData[base + 3] = halfZero;
  }

  const texture = new T.DataTexture(texData, N, N, T.RGBAFormat, T.HalfFloatType);
  texture.minFilter = T.LinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.wrapS = T.ClampToEdgeWrapping;
  texture.wrapT = T.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  const grid = new T.Vector4(0, 0, sizeM, 0);

  function packTexture() {
    const { d, vx, vz, curl } = state;
    const toHalf = T.DataUtils.toHalfFloat;
    for (let k = 0; k < count; k++) {
      const base = k * 4;
      texData[base] = toHalf(d[k]);
      texData[base + 1] = toHalf(vx[k]);
      texData[base + 2] = toHalf(vz[k]);
      texData[base + 3] = toHalf(curl[k]);
    }
    texture.needsUpdate = true;
  }

  function step(dt, player, wind) {
    stepField(state, dt, player, wind);
    grid.set(state.x0, state.z0, sizeM, 1);
    packTexture();
  }

  function sample(x, z) {
    return sampleField(state, x, z);
  }

  function dispose() {
    texture.dispose();
    grid.w = 0;
  }

  return { texture, grid, step, sample, dispose };
}
