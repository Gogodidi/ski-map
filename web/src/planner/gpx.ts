import type {
  DaySchedule,
  PlannerWaypoint,
  RouteLeg,
  RoutePreference,
  SavedRoute,
  TrackPoint,
} from '../types/route.ts';
import {
  compute3dDistanceM,
  computeElevationStats,
  estimateOffTrailDurationSec,
  getDefaultJstDateString,
} from './routeMath.ts';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatIsoUtc(ms: number): string {
  const safeMs = Number.isFinite(ms) ? ms : Date.now();
  return new Date(safeMs).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Export a planned route to standard GPX 1.1 XML with metadata, waypoints, and multi-day trksegs.
 */
export function exportRouteToGpx(
  route: SavedRoute,
  days: ReadonlyArray<DaySchedule>,
): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="3D Ski Resort Route Planner" xmlns="http://www.topografix.com/GPX/1/1">',
    '  <metadata>',
    `    <name>${escapeXml(route.title || 'Planned Route')}</name>`,
    ...(route.notes?.trim()
      ? [`    <desc>${escapeXml(route.notes.trim())}</desc>`]
      : []),
    `    <time>${formatIsoUtc(Date.now())}</time>`,
    '    <extensions>',
    `      <activityType>${escapeXml(route.activityType)}</activityType>`,
    `      <pacePct>${Math.round(route.pacePct)}</pacePct>`,
    ...(route.routePreference
      ? [`      <routePreference>${escapeXml(route.routePreference)}</routePreference>`]
      : []),
    '    </extensions>',
    '  </metadata>',
  ];

  const wpCount = route.waypoints.length;
  for (let i = 0; i < wpCount; i++) {
    const wp = route.waypoints[i];
    const sym = wp.isOvernight
      ? 'Campground'
      : i === 0
        ? 'Flag, Green'
        : i === wpCount - 1
          ? 'Flag, Red'
          : 'Waypoint';

    lines.push(
      `  <wpt lat="${wp.lat.toFixed(6)}" lon="${wp.lon.toFixed(6)}">`,
      `    <ele>${wp.ele.toFixed(1)}</ele>`,
      `    <name>${escapeXml(wp.name)}</name>`,
      `    <sym>${escapeXml(sym)}</sym>`,
    );
    if (wp.note) {
      lines.push(`    <desc>${escapeXml(wp.note)}</desc>`);
    }
    lines.push('  </wpt>');
  }

  if (days.length > 0) {
    lines.push('  <trk>', `    <name>${escapeXml(route.title || 'Planned Route')}</name>`);
    for (const day of days) {
      if (day.points.length === 0) continue;
      lines.push('    <trkseg>');
      for (const pt of day.points) {
        lines.push(
          `      <trkpt lat="${pt.lat.toFixed(6)}" lon="${pt.lon.toFixed(6)}">` +
            `<ele>${pt.ele.toFixed(1)}</ele>` +
            `<time>${formatIsoUtc(pt.etaMs)}</time>` +
            `</trkpt>`,
        );
      }
      lines.push('    </trkseg>');
    }
    lines.push('  </trk>');
  }

  lines.push('</gpx>');
  return lines.join('\n');
}

export function downloadGpx(route: SavedRoute, days: ReadonlyArray<DaySchedule>): void {
  const xml = exportRouteToGpx(route, days);
  const blob = new Blob([xml], { type: 'application/gpx+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (route.title || 'route')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .slice(0, 60);
  a.href = url;
  a.download = `${safeName || 'route'}.gpx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getTagText(parent: Element, localName: string): string | null {
  const nodes = parent.getElementsByTagName(localName);
  if (nodes.length === 0) return null;
  const txt = nodes[0].textContent?.trim();
  return txt ? txt : null;
}

/**
 * Parse a GPX 1.1 document (<trkseg>, <rte>, or <wpt>) into a SavedRoute for viewing/editing.
 */
export function parseGpxToRoute(xmlText: string): SavedRoute {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const parseErr = doc.querySelector('parsererror');
  if (parseErr) {
    throw new Error('Invalid GPX XML');
  }

  const root = doc.documentElement;
  const metaEl = root.getElementsByTagName('metadata')[0];
  const metaName = metaEl ? getTagText(metaEl, 'name') : null;
  const metaDesc = metaEl ? getTagText(metaEl, 'desc') : null;
  const trkEl = root.getElementsByTagName('trk')[0];
  const trkName = trkEl ? getTagText(trkEl, 'name') : null;
  const title = trkName || metaName || 'Imported GPX Route';
  const notes = metaDesc || undefined;

  const actText = getTagText(root, 'activityType');
  const activityType = actText === 'ski' ? 'ski' : 'hike';
  const paceNum = Number(getTagText(root, 'pacePct'));
  const pacePct =
    Number.isFinite(paceNum) && paceNum >= 50 && paceNum <= 200
      ? Math.round(paceNum / 10) * 10
      : 100;
  const prefText = getTagText(root, 'routePreference');
  const routePreference: RoutePreference | undefined =
    prefText === 'default' || prefText === 'mountain' || prefText === 'gentle'
      ? prefText
      : undefined;

  const now = Date.now();
  const wptEls = Array.from(root.getElementsByTagName('wpt'));
  const trksegEls = Array.from(root.getElementsByTagName('trkseg'));
  const rteptEls = Array.from(root.getElementsByTagName('rtept'));

  const readPoint = (el: Element): TrackPoint | null => {
    const rawLat = el.getAttribute('lat')?.trim();
    const rawLon = el.getAttribute('lon')?.trim();
    if (!rawLat || !rawLon) return null;
    const lat = Number(rawLat);
    const lon = Number(rawLon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      return null;
    }
    const eleStr = getTagText(el, 'ele');
    const ele = eleStr !== null && Number.isFinite(Number(eleStr)) ? Number(eleStr) : 0;
    return { lat, lon, ele };
  };

  let waypoints: PlannerWaypoint[] = [];
  let legs: RouteLeg[] = [];

  const parsedWpts: PlannerWaypoint[] = wptEls
    .map((el, i): PlannerWaypoint | null => {
      const pt = readPoint(el);
      if (!pt) return null;
      const sym = getTagText(el, 'sym') ?? '';
      const isOvernight =
        i > 0 && i < wptEls.length - 1 && sym.toLowerCase().includes('camp');
      return {
        id: `wp-gpx-${now}-${i}`,
        lat: pt.lat,
        lon: pt.lon,
        ele: pt.ele,
        name: getTagText(el, 'name') || `WP ${i + 1}`,
        note: getTagText(el, 'desc') || undefined,
        isOvernight,
        restMinutes: 0,
        routingModeToHere: 'trail',
      };
    })
    .filter((w): w is PlannerWaypoint => w !== null);

  const fullTrkPoints: TrackPoint[] = [];
  for (const seg of trksegEls) {
    for (const tp of Array.from(seg.getElementsByTagName('trkpt'))) {
      const pt = readPoint(tp);
      if (pt) fullTrkPoints.push(pt);
    }
  }

  if (parsedWpts.length >= 2 && fullTrkPoints.length >= 2) {
    waypoints = parsedWpts;
    const wpTrackIndices: number[] = [0];
    let searchFrom = 0;
    for (let wi = 1; wi < waypoints.length - 1; wi++) {
      const wp = waypoints[wi];
      let bestIdx = searchFrom;
      let bestDist = Infinity;
      for (let pi = searchFrom; pi < fullTrkPoints.length; pi++) {
        const dLat = fullTrkPoints[pi].lat - wp.lat;
        const dLon = fullTrkPoints[pi].lon - wp.lon;
        const d2 = dLat * dLat + dLon * dLon;
        if (d2 < bestDist) {
          bestDist = d2;
          bestIdx = pi;
        }
      }
      wpTrackIndices.push(bestIdx);
      searchFrom = bestIdx;
    }
    wpTrackIndices.push(fullTrkPoints.length - 1);

    for (let i = 0; i < waypoints.length - 1; i++) {
      const from = waypoints[i];
      const to = waypoints[i + 1];
      const s = wpTrackIndices[i];
      const e = Math.max(s, wpTrackIndices[i + 1]);
      const slice = fullTrkPoints.slice(s, e + 1);
      const pts: TrackPoint[] =
        slice.length >= 2
          ? slice
          : [
              { lat: from.lat, lon: from.lon, ele: from.ele },
              { lat: to.lat, lon: to.lon, ele: to.ele },
            ];
      const { ascentM, descentM } = computeElevationStats(pts);
      legs.push({
        id: `leg-${from.id}-${to.id}`,
        fromId: from.id,
        toId: to.id,
        mode: 'trail',
        points: pts,
        distance3dM: compute3dDistanceM(pts),
        ascentM,
        descentM,
        baseDurationSec: estimateOffTrailDurationSec(pts),
      });
    }
  } else if (parsedWpts.length >= 2 && fullTrkPoints.length === 0 && rteptEls.length === 0) {
    waypoints = parsedWpts;
    for (let i = 0; i < waypoints.length - 1; i++) {
      const from = waypoints[i];
      const to = waypoints[i + 1];
      const pts: TrackPoint[] = [
        { lat: from.lat, lon: from.lon, ele: from.ele },
        { lat: to.lat, lon: to.lon, ele: to.ele },
      ];
      const { ascentM, descentM } = computeElevationStats(pts);
      legs.push({
        id: `leg-${from.id}-${to.id}`,
        fromId: from.id,
        toId: to.id,
        mode: 'trail',
        points: pts,
        distance3dM: compute3dDistanceM(pts),
        ascentM,
        descentM,
        baseDurationSec: estimateOffTrailDurationSec(pts),
      });
    }
  } else {
    // Fallback: import from track points, route points, or waypoints
    const rawPts: TrackPoint[] = [];
    if (fullTrkPoints.length > 0) {
      rawPts.push(...fullTrkPoints);
    } else if (rteptEls.length > 0) {
      for (const rp of rteptEls) {
        const pt = readPoint(rp);
        if (pt) rawPts.push(pt);
      }
    } else if (parsedWpts.length > 0) {
      for (const wp of parsedWpts) {
        rawPts.push({ lat: wp.lat, lon: wp.lon, ele: wp.ele });
      }
    }

    if (rawPts.length === 0) {
      throw new Error('GPX contains no points');
    }

    const first = rawPts[0];
    const last = rawPts[rawPts.length - 1];
    const wp0: PlannerWaypoint = {
      id: `wp-gpx-${now}-0`,
      lat: first.lat,
      lon: first.lon,
      ele: first.ele,
      name: 'Start',
      isOvernight: false,
      restMinutes: 0,
      routingModeToHere: 'trail',
    };
    waypoints = [wp0];

    if (rawPts.length >= 2) {
      const wp1: PlannerWaypoint = {
        id: `wp-gpx-${now}-1`,
        lat: last.lat,
        lon: last.lon,
        ele: last.ele,
        name: 'Goal',
        isOvernight: false,
        restMinutes: 0,
        routingModeToHere: 'trail',
      };
      waypoints.push(wp1);
      const { ascentM, descentM } = computeElevationStats(rawPts);
      legs = [
        {
          id: `leg-${wp0.id}-${wp1.id}`,
          fromId: wp0.id,
          toId: wp1.id,
          mode: 'trail',
          points: rawPts,
          distance3dM: compute3dDistanceM(rawPts),
          ascentM,
          descentM,
          baseDurationSec: estimateOffTrailDurationSec(rawPts),
        },
      ];
    }
  }

  return {
    version: 1,
    id: `route-${now}`,
    title,
    ...(notes ? { notes } : {}),
    ...(routePreference ? { routePreference } : {}),
    activityType,
    pacePct,
    dayConfigs: [{ date: getDefaultJstDateString(1), startTime: '06:00' }],
    waypoints,
    legs,
    createdAt: now,
    updatedAt: now,
  };
}
