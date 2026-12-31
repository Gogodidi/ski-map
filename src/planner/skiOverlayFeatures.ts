export const EMPTY_SKI_OVERLAY_GEOJSON: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [],
};

interface OverpassGeomPoint {
  lat: number;
  lon: number;
}

interface OverpassMember {
  type: string;
  ref: number;
  role: string;
  geometry?: OverpassGeomPoint[];
}

interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  geometry?: OverpassGeomPoint[];
  members?: OverpassMember[];
  tags?: Record<string, string>;
}

const GRID_STEP = 0.04;
const MAX_SPAN = 0.32;
const STATION_DEDUPE_DEG = 0.00015;
const MAX_CACHE_ENTRIES = 48;

const skiOverlayCache = new Map<string, GeoJSON.FeatureCollection>();

function setOverlayCache(key: string, value: GeoJSON.FeatureCollection): void {
  if (skiOverlayCache.has(key)) skiOverlayCache.delete(key);
  skiOverlayCache.set(key, value);
  while (skiOverlayCache.size > MAX_CACHE_ENTRIES) {
    const oldest = skiOverlayCache.keys().next().value;
    if (oldest === undefined) break;
    skiOverlayCache.delete(oldest);
  }
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Draws a crisp 32x32 aerialway/gondola station badge for MapLibre (add with pixelRatio: 2 -> 16x16 logical px).
 */
export function createSkiStationImage(): ImageData {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Rounded-square dark blue badge with white outer stroke
  const pad = 2.5;
  const w = size - pad * 2;
  const h = size - pad * 2;
  const r = 6;
  ctx.beginPath();
  ctx.moveTo(pad + r, pad);
  ctx.lineTo(pad + w - r, pad);
  ctx.quadraticCurveTo(pad + w, pad, pad + w, pad + r);
  ctx.lineTo(pad + w, pad + h - r);
  ctx.quadraticCurveTo(pad + w, pad + h, pad + w - r, pad + h);
  ctx.lineTo(pad + r, pad + h);
  ctx.quadraticCurveTo(pad, pad + h, pad, pad + h - r);
  ctx.lineTo(pad, pad + r);
  ctx.quadraticCurveTo(pad, pad, pad + r, pad);
  ctx.closePath();
  ctx.fillStyle = '#2b5783';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Horizontal haul cable & vertical hanger
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(7.5, 9.5);
  ctx.lineTo(24.5, 9.5);
  ctx.moveTo(16, 9.5);
  ctx.lineTo(16, 13.5);
  ctx.stroke();

  // Gondola cabin silhouette (compatible with Android WebView / Chromium < 99 without ctx.roundRect)
  ctx.fillStyle = '#ffffff';
  traceRoundedRect(ctx, 9.5, 13.5, 13, 10.5, 3);
  ctx.fill();

  // Two dark-blue windows
  ctx.fillStyle = '#2b5783';
  ctx.fillRect(11.6, 15.6, 3.6, 4.2);
  ctx.fillRect(16.8, 15.6, 3.6, 4.2);

  return ctx.getImageData(0, 0, size, size);
}

function wayToCoords(geom?: OverpassGeomPoint[]): [number, number][] {
  if (!geom || geom.length === 0) return [];
  const coords: [number, number][] = [];
  for (let i = 0; i < geom.length; i++) {
    const pt = geom[i];
    if (Number.isFinite(pt.lon) && Number.isFinite(pt.lat)) {
      coords.push([pt.lon, pt.lat]);
    }
  }
  return coords;
}

function isClosedRing(coords: [number, number][]): boolean {
  if (coords.length < 4) return false;
  const first = coords[0];
  const last = coords[coords.length - 1];
  return Math.abs(first[0] - last[0]) < 1e-6 && Math.abs(first[1] - last[1]) < 1e-6;
}

function computeCentroid(coords: [number, number][]): [number, number] {
  let sumLon = 0;
  let sumLat = 0;
  const count = isClosedRing(coords) ? coords.length - 1 : coords.length;
  for (let i = 0; i < count; i++) {
    sumLon += coords[i][0];
    sumLat += coords[i][1];
  }
  return [sumLon / count, sumLat / count];
}

function quantizeBounds(bounds: {
  south: number;
  west: number;
  north: number;
  east: number;
}): { s: string; w: string; n: string; e: string; key: string } {
  const centerLat = (bounds.south + bounds.north) / 2;
  const centerLon = (bounds.west + bounds.east) / 2;
  const halfLat = Math.min(MAX_SPAN / 2, Math.max(0.02, (bounds.north - bounds.south) / 2));
  const halfLon = Math.min(MAX_SPAN / 2, Math.max(0.02, (bounds.east - bounds.west) / 2));

  const qSouth = Math.floor((centerLat - halfLat) / GRID_STEP) * GRID_STEP;
  const qWest = Math.floor((centerLon - halfLon) / GRID_STEP) * GRID_STEP;
  const qNorth = Math.ceil((centerLat + halfLat) / GRID_STEP) * GRID_STEP;
  const qEast = Math.ceil((centerLon + halfLon) / GRID_STEP) * GRID_STEP;

  const s = qSouth.toFixed(3);
  const w = qWest.toFixed(3);
  const n = qNorth.toFixed(3);
  const e = qEast.toFixed(3);
  return { s, w, n, e, key: `${s},${w},${n},${e}` };
}

/**
 * Fetch viewport-cached OSM winter sports overlay details:
 * ski resort boundaries, lift stations & footprints, lit=yes night-ski halos,
 * snowpark/sled areas, and freeride/backcountry dashed zones.
 */
export async function fetchSkiOverlayGeoJson(
  bounds: { south: number; west: number; north: number; east: number },
  signal?: AbortSignal,
): Promise<GeoJSON.FeatureCollection> {
  const { s, w, n, e, key } = quantizeBounds(bounds);
  const cached = skiOverlayCache.get(key);
  if (cached) return cached;

  const ql =
    `[out:json][timeout:18];` +
    `(` +
    `way["landuse"="winter_sports"](${s},${w},${n},${e});` +
    `relation["landuse"="winter_sports"](${s},${w},${n},${e});` +
    `node["aerialway"="station"](${s},${w},${n},${e});` +
    `way["aerialway"="station"](${s},${w},${n},${e});` +
    `way["piste:type"]["lit"="yes"](${s},${w},${n},${e});` +
    `way["piste:type"~"^(snow_park|sled|playground|skitour)$"](${s},${w},${n},${e});` +
    `way["piste:type"]["piste:grooming"="backcountry"](${s},${w},${n},${e});` +
    `way["piste:type"]["piste:difficulty"="freeride"](${s},${w},${n},${e});` +
    `);` +
    `out geom 350;`;

  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      Accept: 'application/json',
    },
    body: `data=${encodeURIComponent(ql)}`,
    signal,
  });

  if (!res.ok) {
    throw new Error(`Overpass HTTP ${res.status}`);
  }

  const json = (await res.json()) as { elements?: OverpassElement[] };
  const elements = json.elements ?? [];
  const features: GeoJSON.Feature[] = [];
  const stationPoints: [number, number][] = [];

  const pushStation = (lon: number, lat: number, name: string) => {
    for (let i = 0; i < stationPoints.length; i++) {
      const sp = stationPoints[i];
      if (
        Math.abs(sp[0] - lon) < STATION_DEDUPE_DEG &&
        Math.abs(sp[1] - lat) < STATION_DEDUPE_DEG
      ) {
        return;
      }
    }
    stationPoints.push([lon, lat]);
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: { kind: 'station', name },
    });
  };

  for (const el of elements) {
    const tags = el.tags ?? {};

    if (tags.landuse === 'winter_sports') {
      if (el.type === 'way') {
        const coords = wayToCoords(el.geometry);
        if (coords.length >= 2) {
          features.push({
            type: 'Feature',
            geometry: isClosedRing(coords)
              ? { type: 'Polygon', coordinates: [coords] }
              : { type: 'LineString', coordinates: coords },
            properties: { kind: 'boundary', name: tags['name:ja'] || tags.name || '' },
          });
        }
      } else if (el.type === 'relation' && el.members) {
        for (const member of el.members) {
          if (member.role === 'inner') continue;
          const coords = wayToCoords(member.geometry);
          if (coords.length >= 2) {
            features.push({
              type: 'Feature',
              geometry: { type: 'LineString', coordinates: coords },
              properties: { kind: 'boundary', name: tags['name:ja'] || tags.name || '' },
            });
          }
        }
      }
    }

    if (tags.aerialway === 'station') {
      const name = tags['name:ja'] || tags.name || '';
      if (el.type === 'node' && typeof el.lon === 'number' && typeof el.lat === 'number') {
        pushStation(el.lon, el.lat, name);
      } else if (el.type === 'way') {
        const coords = wayToCoords(el.geometry);
        if (coords.length >= 2) {
          if (isClosedRing(coords)) {
            features.push({
              type: 'Feature',
              geometry: { type: 'Polygon', coordinates: [coords] },
              properties: { kind: 'station-building', name },
            });
          }
          const [lon, lat] = computeCentroid(coords);
          pushStation(lon, lat, name);
        }
      }
    }

    const pisteType = tags['piste:type'];
    if (el.type === 'way' && pisteType) {
      const coords = wayToCoords(el.geometry);
      if (coords.length < 2) continue;

      if (tags.lit === 'yes') {
        features.push({
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: coords },
          properties: { kind: 'lit-piste' },
        });
      }

      if (pisteType === 'snow_park' || pisteType === 'sled' || pisteType === 'playground') {
        features.push({
          type: 'Feature',
          geometry: isClosedRing(coords)
            ? { type: 'Polygon', coordinates: [coords] }
            : { type: 'LineString', coordinates: coords },
          properties: { kind: 'snow-park', name: tags.name || '' },
        });
      }

      if (
        tags['piste:grooming'] === 'backcountry' ||
        tags['piste:difficulty'] === 'freeride' ||
        pisteType === 'skitour'
      ) {
        const label = tags.ref || tags.name || '';
        const asArea = isClosedRing(coords) || (tags.area === 'yes' && coords.length >= 3);
        if (asArea) {
          const ring = isClosedRing(coords) ? coords : [...coords, coords[0]];
          features.push({
            type: 'Feature',
            geometry: { type: 'Polygon', coordinates: [ring] },
            properties: { kind: 'backcountry-area', name: label },
          });
        } else {
          features.push({
            type: 'Feature',
            geometry: { type: 'LineString', coordinates: coords },
            properties: { kind: 'backcountry-line', name: label },
          });
        }
      }
    }
  }

  const fc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features };
  setOverlayCache(key, fc);
  return fc;
}
