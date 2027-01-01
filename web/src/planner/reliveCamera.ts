import {
  computeBounds,
  normalizeAngleDeltaDeg,
  type ReliveBounds,
  type ReliveCameraOffsets,
  type ReliveFocusMode,
  type ReliveFrameSample,
} from './reliveTrackProcessor.ts';

export interface MapLibreCameraState {
  center: [number, number]; // [lon, lat]
  zoom: number;
  pitch: number;
  bearing: number;
  baseBearing?: number;
}

export interface MapLibreCameraOptions {
  focusMode?: ReliveFocusMode;
  focusParticipantId?: string;
  bearingTauSec?: number;
  offsets?: ReliveCameraOffsets;
  cinematic?: boolean;
  mediaFocusWeight?: number; // 0..1 gentle pull-in when focusing on media anchor
  snapPosition?: boolean; // apply zoom/pitch/center immediately (e.g. while paused)
}

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function boundsToZoom(bounds: ReliveBounds): number {
  const latSpan = Math.max(0.005, bounds.maxLat - bounds.minLat);
  const lonSpan = Math.max(0.005, bounds.maxLon - bounds.minLon);
  const maxSpan = Math.max(latSpan, lonSpan * 0.8);
  const z = Math.log2(360 / maxSpan) - 1.35;
  return Math.max(3.5, Math.min(15.2, z));
}

function offsetCenter(
  lat: number,
  lon: number,
  bearingDeg: number,
  distanceM: number,
): [number, number] {
  const rad = (bearingDeg * Math.PI) / 180;
  const dLat = (Math.cos(rad) * distanceM) / 110950;
  const dLon =
    (Math.sin(rad) * distanceM) / (111320 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  return [lon + dLon, lat + dLat];
}

export function computeMapLibreCameraState(
  sample: ReliveFrameSample,
  bounds: ReliveBounds,
  prevState: MapLibreCameraState | null,
  dtSec: number,
  options: MapLibreCameraOptions = {},
): MapLibreCameraState {
  const cinematic = options.cinematic !== false;
  const focusMode = options.focusMode ?? 'self';
  const safeDt = Math.max(0.001, dtSec);
  // Longer smoothness time constants for calm, non-jarring camera transitions
  const bearingTau = Math.max(0.5, options.bearingTauSec ?? 3.4);
  const posTau = 1.8;
  const bearingAlpha = prevState ? 1 - Math.exp(-safeDt / bearingTau) : 1;
  const posAlpha = prevState && !options.snapPosition ? 1 - Math.exp(-safeDt / posTau) : 1;

  const offsets = options.offsets;
  // Allow zooming far out without artificial distance limits
  const zoomOffset = Math.max(-12, Math.min(3, offsets?.zoomOffset ?? 0));
  const pitchOffset = Math.max(-35, Math.min(30, offsets?.pitchOffsetDeg ?? 0));
  const bearingOffset = offsets?.bearingOffsetDeg ?? 0;

  const overviewZoom = Math.max(3.0, Math.min(18.0, boundsToZoom(bounds) + zoomOffset));
  const overviewCenter: [number, number] = [bounds.centerLon, bounds.centerLat];

  const targetParticipant =
    focusMode === 'participant' && options.focusParticipantId
      ? sample.participants.find((p) => p.id === options.focusParticipantId) ??
        sample.primary
      : sample.primary;

  if (focusMode === 'overview' && sample.participants.length > 1) {
    const dynBounds = computeBounds(
      sample.participants.map((p) => ({ points: [p.point] })),
    );
    const desiredBearing = (bearingOffset + 360) % 360;
    return {
      center: [dynBounds.centerLon, dynBounds.centerLat],
      zoom: Math.max(3.0, Math.min(18.0, Math.min(15.0, boundsToZoom(dynBounds)) + zoomOffset)),
      pitch: Math.max(5, Math.min(75, 52 + pitchOffset)),
      bearing: desiredBearing,
      baseBearing: prevState?.baseBearing ?? 0,
    };
  }

  const pt = targetParticipant.point;

  // Fixed-angle (non-cinematic) mode: constant angle controlled solely by user drag/zoom
  if (!cinematic) {
    const fixedBase = prevState?.baseBearing ?? prevState?.bearing ?? pt.bearingDeg;
    const activeBearing = (fixedBase + bearingOffset + 360) % 360;
    const targetZoom = Math.max(3.0, Math.min(18.0, 14.2 + zoomOffset));
    const targetPitch = Math.max(5, Math.min(75, 50 + pitchOffset));
    const followAlpha = prevState && !options.snapPosition ? 1 - Math.exp(-safeDt / 0.25) : 1;
    const center: [number, number] = prevState
      ? [
          prevState.center[0] + (pt.lon - prevState.center[0]) * followAlpha,
          prevState.center[1] + (pt.lat - prevState.center[1]) * followAlpha,
        ]
      : [pt.lon, pt.lat];
    return {
      center,
      zoom: targetZoom,
      pitch: targetPitch,
      bearing: activeBearing,
      baseBearing: fixedBase,
    };
  }

  const speedRatio = Math.max(0, Math.min(1, pt.speedKmh / 65));
  const slopeRatio = Math.max(0, Math.min(1, Math.abs(pt.slopeDeg) / 30));
  const downhillT = Math.max(0, Math.min(1, (-pt.slopeDeg - 2) / 10));

  // Calm bearing smoothing: remove slope-induced twist and highlight wobble, cap turn rate <= 16 deg/s
  const desiredBaseBearing = (pt.bearingDeg + 360) % 360;
  const prevBaseBearing = prevState?.baseBearing ?? desiredBaseBearing;
  const rawDelta = normalizeAngleDeltaDeg(prevBaseBearing, desiredBaseBearing);
  const maxStepDeg = 16 * safeDt;
  const dampedDelta = Math.abs(rawDelta) < 2.5 ? rawDelta * 0.25 : rawDelta;
  const stepDeg = Math.max(-maxStepDeg, Math.min(maxStepDeg, dampedDelta * bearingAlpha));
  const nextBaseBearing = (prevBaseBearing + stepDeg + 360) % 360;
  const smoothedBearing = (nextBaseBearing + bearingOffset + 360) % 360;

  const mediaFocus = Math.max(0, Math.min(1, options.mediaFocusWeight ?? 0));
  const targetZoom = Math.max(
    3.0,
    Math.min(18.0, 14.5 - speedRatio * 0.45 - downhillT * 0.55 + zoomOffset + mediaFocus * 0.7),
  );
  const targetPitch = Math.max(
    5,
    Math.min(
      75,
      (54 + speedRatio * 4 + slopeRatio * 2) * (1 - downhillT) +
        45 * downhillT +
        pitchOffset -
        mediaFocus * 6,
    ),
  );
  const followDistOffset = (1 - downhillT) * (95 + speedRatio * 80) + downhillT * 30;
  const followCenter = offsetCenter(pt.lat, pt.lon, nextBaseBearing, followDistOffset);

  if (sample.phase === 'intro') {
    const e = easeInOutCubic(sample.phaseProgress);
    return {
      center: [
        overviewCenter[0] + (followCenter[0] - overviewCenter[0]) * e,
        overviewCenter[1] + (followCenter[1] - overviewCenter[1]) * e,
      ],
      zoom: overviewZoom + (targetZoom - overviewZoom) * e,
      pitch: 42 + (targetPitch - 42) * e,
      bearing: smoothedBearing,
      baseBearing: nextBaseBearing,
    };
  }

  if (sample.phase === 'outro') {
    const e = easeInOutCubic(sample.phaseProgress);
    const baseCenter = prevState ? prevState.center : followCenter;
    const baseZoom = prevState ? prevState.zoom : targetZoom;
    const basePitch = prevState ? prevState.pitch : targetPitch;
    const baseBearing = prevState ? prevState.bearing : smoothedBearing;
    return {
      center: [
        baseCenter[0] + (overviewCenter[0] - baseCenter[0]) * e,
        baseCenter[1] + (overviewCenter[1] - baseCenter[1]) * e,
      ],
      zoom: baseZoom + (overviewZoom - baseZoom) * e,
      pitch: basePitch + (45 - basePitch) * e,
      bearing: baseBearing,
      baseBearing: nextBaseBearing,
    };
  }

  const zoom = prevState ? prevState.zoom + (targetZoom - prevState.zoom) * posAlpha : targetZoom;
  const pitch = prevState ? prevState.pitch + (targetPitch - prevState.pitch) * posAlpha : targetPitch;

  const centerAlpha = prevState && !options.snapPosition ? Math.min(1, 1 - Math.exp(-safeDt / 0.55)) : 1;
  const center: [number, number] = prevState
    ? [
        prevState.center[0] + (followCenter[0] - prevState.center[0]) * centerAlpha,
        prevState.center[1] + (followCenter[1] - prevState.center[1]) * centerAlpha,
      ]
    : followCenter;

  return {
    center,
    zoom,
    pitch,
    bearing: smoothedBearing,
    baseBearing: nextBaseBearing,
  };
}
