import {
  normalizeAngleDeltaDeg,
  type ReliveBounds,
  type ReliveCameraOffsets,
  type ReliveFocusMode,
  type ReliveFrameSample,
} from '../planner/reliveTrackProcessor.ts';

export interface ThreeWorldContext {
  toWorld: (lat: number, lon: number) => [number, number];
  surface: (x: number, z: number) => number;
}

export interface ThreeCameraState {
  position: [number, number, number]; // [x, y, z]
  target: [number, number, number]; // [x, y, z]
  bearingDeg: number;
  baseBearingDeg?: number;
}

export interface ThreeCameraOptions {
  focusMode?: ReliveFocusMode;
  focusParticipantId?: string;
  bearingTauSec?: number;
  minClearanceM?: number;
  offsets?: ReliveCameraOffsets;
  cinematic?: boolean;
  mediaFocusWeight?: number; // 0..1 gentle pull-in when focusing on media anchor
  snapPosition?: boolean; // apply zoom/pitch/position immediately (e.g. while paused)
}

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function ensureLineOfSightClear(
  camPos: [number, number, number],
  target: [number, number, number],
  surface: (x: number, z: number) => number,
  minClearanceM: number,
): [number, number, number] {
  let requiredY = camPos[1];
  const groundAtCam = surface(camPos[0], camPos[2]);
  if (Number.isFinite(groundAtCam)) {
    requiredY = Math.max(requiredY, groundAtCam + minClearanceM);
  }

  // Sample 8 points along the sightline from target toward camera so intervening ridges never occlude the rider
  const midClearance = Math.max(20, minClearanceM * 0.8);
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    const t = 0.15 + (0.85 * i) / steps;
    const rx = target[0] + (camPos[0] - target[0]) * t;
    const rz = target[2] + (camPos[2] - target[2]) * t;
    const groundY = surface(rx, rz);
    if (!Number.isFinite(groundY)) continue;
    const neededYAtCam = target[1] + (groundY + midClearance - target[1]) / t;
    if (neededYAtCam > requiredY) {
      requiredY = neededYAtCam;
    }
  }

  // Guard against extreme out-of-bounds terrain spikes
  const maxBoostY = camPos[1] + 1500;
  return [camPos[0], Math.min(requiredY, maxBoostY), camPos[2]];
}

export function computeThreeCameraState(
  sample: ReliveFrameSample,
  bounds: ReliveBounds,
  worldCtx: ThreeWorldContext,
  prevState: ThreeCameraState | null,
  dtSec: number,
  options: ThreeCameraOptions = {},
): ThreeCameraState {
  const cinematic = options.cinematic !== false;
  const focusMode = options.focusMode ?? 'self';
  const minClearanceM = options.minClearanceM ?? 35;
  const safeDt = Math.max(0.001, dtSec);
  // Longer smoothness time constants to eliminate abrupt or unnecessary camera rotations
  const bearingTau = Math.max(0.5, options.bearingTauSec ?? 3.4);
  const posTau = 2.0;
  const bearingAlpha = prevState ? 1 - Math.exp(-safeDt / bearingTau) : 1;
  const posAlpha = prevState && !options.snapPosition ? 1 - Math.exp(-safeDt / posTau) : 1;

  const offsets = options.offsets;
  // Allow zooming far out without artificial distance caps (negative = farther, positive = closer)
  const zoomOffset = Math.max(-12, Math.min(3, offsets?.zoomOffset ?? 0));
  const pitchOffsetDeg = Math.max(-35, Math.min(30, offsets?.pitchOffsetDeg ?? 0));
  const bearingOffsetDeg = offsets?.bearingOffsetDeg ?? 0;
  const distScale = Math.pow(0.75, zoomOffset); // positive zoomOffset = closer, negative = farther

  // Overview camera framing the whole track bounds
  const [minX, maxZ] = worldCtx.toWorld(bounds.minLat, bounds.minLon);
  const [maxX, minZ] = worldCtx.toWorld(bounds.maxLat, bounds.maxLon);
  const centerX = (minX + maxX) / 2;
  const centerZ = (minZ + maxZ) / 2;
  const span = Math.max(450, Math.hypot(maxX - minX, maxZ - minZ));
  const centerGroundY = worldCtx.surface(centerX, centerZ);
  const overviewTarget: [number, number, number] = [centerX, centerGroundY, centerZ];
  const overviewDist = Math.max(700, span * 1.15) * distScale;
  const overviewHeight = Math.max(420, overviewDist * 0.58);
  const overviewPos = ensureLineOfSightClear(
    [centerX, centerGroundY + overviewHeight, centerZ + overviewDist * 0.72],
    overviewTarget,
    worldCtx.surface,
    minClearanceM,
  );

  // Multi-user dynamic overview mode
  if (focusMode === 'overview' && sample.participants.length > 1) {
    let bx0 = Infinity;
    let bx1 = -Infinity;
    let bz0 = Infinity;
    let bz1 = -Infinity;
    for (const p of sample.participants) {
      const [px, pz] = worldCtx.toWorld(p.point.lat, p.point.lon);
      if (px < bx0) bx0 = px;
      if (px > bx1) bx1 = px;
      if (pz < bz0) bz0 = pz;
      if (pz > bz1) bz1 = pz;
    }
    const cx = (bx0 + bx1) / 2;
    const cz = (bz0 + bz1) / 2;
    const gy = worldCtx.surface(cx, cz);
    const dSpan = Math.max(350, Math.hypot(bx1 - bx0, bz1 - bz0));
    const dist = Math.max(250, dSpan * 1.35 * distScale);
    const overviewDynTarget: [number, number, number] = [cx, gy + 10, cz];
    const orbitRad = (bearingOffsetDeg * Math.PI) / 180;
    const baseElev = Math.max(0.18, Math.min(1.38, Math.atan2(0.62, 0.78) - (pitchOffsetDeg * Math.PI) / 180));
    const horiz = Math.cos(baseElev) * dist;
    const vert = Math.sin(baseElev) * dist;
    const pos = ensureLineOfSightClear(
      [cx - Math.sin(orbitRad) * horiz, gy + vert, cz + Math.cos(orbitRad) * horiz],
      overviewDynTarget,
      worldCtx.surface,
      minClearanceM,
    );
    return {
      position: pos,
      target: overviewDynTarget,
      bearingDeg: (bearingOffsetDeg + 360) % 360,
      baseBearingDeg: prevState?.baseBearingDeg ?? 0,
    };
  }

  const targetParticipant =
    focusMode === 'participant' && options.focusParticipantId
      ? sample.participants.find((p) => p.id === options.focusParticipantId) ??
        sample.primary
      : sample.primary;

  const pt = targetParticipant.point;
  const [tx, tz] = worldCtx.toWorld(pt.lat, pt.lon);
  const ty = worldCtx.surface(tx, tz) + 6;
  const followTarget: [number, number, number] = [tx, ty, tz];

  // Fixed-angle (non-cinematic) mode: hold a constant camera heading/pitch/distance,
  // allowing the user to freely orbit (left/right), tilt (up/down), and zoom (near/far) at any time.
  if (!cinematic) {
    const fixedBaseBearing = prevState?.baseBearingDeg ?? prevState?.bearingDeg ?? pt.bearingDeg;
    const activeBearing = (fixedBaseBearing + bearingOffsetDeg + 360) % 360;
    const baseTotal = 420 * distScale;
    const baseElevRad = Math.atan2(230, 350); // ~33 deg comfortable chase elevation
    const elevRad = Math.max(0.15, Math.min(1.42, baseElevRad - (pitchOffsetDeg * Math.PI) / 180));
    const backDist = Math.cos(elevRad) * baseTotal;
    const upDist = Math.sin(elevRad) * baseTotal;
    const rad = (activeBearing * Math.PI) / 180;

    const rawPos: [number, number, number] = [
      tx - Math.sin(rad) * backDist,
      ty + upDist,
      tz + Math.cos(rad) * backDist,
    ];
    const safePos = ensureLineOfSightClear(rawPos, followTarget, worldCtx.surface, minClearanceM);
    const followAlpha = prevState && !options.snapPosition ? 1 - Math.exp(-safeDt / 0.25) : 1;
    const blendedTarget: [number, number, number] = prevState
      ? [
          prevState.target[0] + (followTarget[0] - prevState.target[0]) * followAlpha,
          prevState.target[1] + (followTarget[1] - prevState.target[1]) * followAlpha,
          prevState.target[2] + (followTarget[2] - prevState.target[2]) * followAlpha,
        ]
      : followTarget;
    const blendedPos = ensureLineOfSightClear(
      prevState
        ? [
            prevState.position[0] + (safePos[0] - prevState.position[0]) * followAlpha,
            prevState.position[1] + (safePos[1] - prevState.position[1]) * followAlpha,
            prevState.position[2] + (safePos[2] - prevState.position[2]) * followAlpha,
          ]
        : safePos,
      blendedTarget,
      worldCtx.surface,
      minClearanceM,
    );
    return {
      position: blendedPos,
      target: blendedTarget,
      bearingDeg: activeBearing,
      baseBearingDeg: fixedBaseBearing,
    };
  }

  // Cinematic mode: gentle, slow-moving bearing without slope-induced twisting or highlight wobble
  const desiredBaseBearing = (pt.bearingDeg + 360) % 360;
  const prevBaseBearing = prevState?.baseBearingDeg ?? desiredBaseBearing;
  const rawDelta = normalizeAngleDeltaDeg(prevBaseBearing, desiredBaseBearing);
  // Deadband small heading jitters and cap angular speed to <= 16 deg/sec for calm cinematic feel
  const maxStepDeg = 16 * safeDt;
  const dampedDelta = Math.abs(rawDelta) < 2.5 ? rawDelta * 0.25 : rawDelta;
  const stepDeg = Math.max(-maxStepDeg, Math.min(maxStepDeg, dampedDelta * bearingAlpha));
  const nextBaseBearing = (prevBaseBearing + stepDeg + 360) % 360;
  const smoothedBearing = (nextBaseBearing + bearingOffsetDeg + 360) % 360;

  const downhillT = Math.max(0, Math.min(1, (-pt.slopeDeg - 3) / 10));
  const speedRatio = Math.max(0, Math.min(1, pt.speedKmh / 65));
  const baseBack = (sample.phase === 'highlight' ? 210 : 250) + speedRatio * 120 + downhillT * 35;
  const baseUp = (sample.phase === 'highlight' ? 135 : 160) + speedRatio * 55 + downhillT * 95;
  const mediaFocus = Math.max(0, Math.min(1, options.mediaFocusWeight ?? 0));
  const focusDistScale = 1 - mediaFocus * 0.18;
  const baseTotal = Math.hypot(baseBack, baseUp) * distScale * focusDistScale;
  const baseElevRad = Math.atan2(baseUp, baseBack);
  // Negative pitchOffsetDeg = higher top-down angle; positive = lower chase angle
  const elevRad = Math.max(0.15, Math.min(1.42, baseElevRad - (pitchOffsetDeg * Math.PI) / 180));
  const followBackDist = Math.cos(elevRad) * baseTotal;
  const followUpDist = Math.sin(elevRad) * baseTotal;

  // Bearing 0° = North (-Z in Three.js world space), 90° = East (+X)
  const rad = (smoothedBearing * Math.PI) / 180;
  const rawCamPos: [number, number, number] = [
    tx - Math.sin(rad) * followBackDist,
    ty + followUpDist,
    tz + Math.cos(rad) * followBackDist,
  ];
  const safeFollowPos = ensureLineOfSightClear(rawCamPos, followTarget, worldCtx.surface, minClearanceM);

  if (sample.phase === 'intro') {
    const e = easeInOutCubic(sample.phaseProgress);
    const interpTarget: [number, number, number] = [
      overviewTarget[0] + (followTarget[0] - overviewTarget[0]) * e,
      overviewTarget[1] + (followTarget[1] - overviewTarget[1]) * e,
      overviewTarget[2] + (followTarget[2] - overviewTarget[2]) * e,
    ];
    const pos = ensureLineOfSightClear(
      [
        overviewPos[0] + (safeFollowPos[0] - overviewPos[0]) * e,
        overviewPos[1] + (safeFollowPos[1] - overviewPos[1]) * e,
        overviewPos[2] + (safeFollowPos[2] - overviewPos[2]) * e,
      ],
      interpTarget,
      worldCtx.surface,
      minClearanceM,
    );
    return {
      position: pos,
      target: interpTarget,
      bearingDeg: smoothedBearing,
      baseBearingDeg: nextBaseBearing,
    };
  }

  if (sample.phase === 'outro') {
    const e = easeInOutCubic(sample.phaseProgress);
    const startPos = prevState ? prevState.position : safeFollowPos;
    const startTarget = prevState ? prevState.target : followTarget;
    const interpTarget: [number, number, number] = [
      startTarget[0] + (overviewTarget[0] - startTarget[0]) * e,
      startTarget[1] + (overviewTarget[1] - startTarget[1]) * e,
      startTarget[2] + (overviewTarget[2] - startTarget[2]) * e,
    ];
    const pos = ensureLineOfSightClear(
      [
        startPos[0] + (overviewPos[0] - startPos[0]) * e,
        startPos[1] + (overviewPos[1] - startPos[1]) * e,
        startPos[2] + (overviewPos[2] - startPos[2]) * e,
      ],
      interpTarget,
      worldCtx.surface,
      minClearanceM,
    );
    return {
      position: pos,
      target: interpTarget,
      bearingDeg: smoothedBearing,
      baseBearingDeg: nextBaseBearing,
    };
  }

  const targetBlend = prevState && !options.snapPosition ? Math.min(1, 1 - Math.exp(-safeDt / 0.55)) : 1;
  const blendedTarget: [number, number, number] = prevState
    ? [
        prevState.target[0] + (followTarget[0] - prevState.target[0]) * targetBlend,
        prevState.target[1] + (followTarget[1] - prevState.target[1]) * targetBlend,
        prevState.target[2] + (followTarget[2] - prevState.target[2]) * targetBlend,
      ]
    : followTarget;
  const blendedPos = ensureLineOfSightClear(
    prevState
      ? [
          prevState.position[0] + (safeFollowPos[0] - prevState.position[0]) * posAlpha,
          prevState.position[1] + (safeFollowPos[1] - prevState.position[1]) * posAlpha,
          prevState.position[2] + (safeFollowPos[2] - prevState.position[2]) * posAlpha,
        ]
      : safeFollowPos,
    blendedTarget,
    worldCtx.surface,
    minClearanceM,
  );

  return {
    position: blendedPos,
    target: blendedTarget,
    bearingDeg: smoothedBearing,
    baseBearingDeg: nextBaseBearing,
  };
}
