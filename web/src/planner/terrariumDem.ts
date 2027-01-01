const TERRARIUM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
const TILE_SIZE = 256;
const MAX_CACHE_TILES = 64;
const PRIMARY_ZOOM = 13;
const FALLBACK_ZOOM = 12;

interface TileCoord {
  z: number;
  x: number;
  y: number;
  px: number;
  py: number;
}

const tileCache = new Map<string, Float32Array>();
const inFlight = new Map<string, Promise<Float32Array | null>>();
let sharedDecodeCtx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null = null;
let sharedOffscreenCtor: unknown = null;

function getSharedDecodeCtx(): OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null {
  if (typeof OffscreenCanvas === 'function') {
    if (sharedDecodeCtx && sharedOffscreenCtor === OffscreenCanvas) {
      return sharedDecodeCtx;
    }
    const canvas = new OffscreenCanvas(TILE_SIZE, TILE_SIZE);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      sharedOffscreenCtor = OffscreenCanvas;
      sharedDecodeCtx = ctx;
      return ctx;
    }
  }
  if (sharedDecodeCtx && sharedOffscreenCtor === null) return sharedDecodeCtx;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = TILE_SIZE;
    canvas.height = TILE_SIZE;
    sharedOffscreenCtor = null;
    sharedDecodeCtx = canvas.getContext('2d', { willReadFrequently: true });
  }
  return sharedDecodeCtx;
}

function latLonToTileCoord(lat: number, lon: number, z: number): TileCoord {
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const normLon = ((((lon + 180) % 360) + 360) % 360) - 180;
  const n = Math.pow(2, z);
  const xFloat = ((normLon + 180) / 360) * n;
  const latRad = (clampedLat * Math.PI) / 180;
  const yFloat = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;

  const x = ((Math.floor(xFloat) % n) + n) % n;
  const y = Math.max(0, Math.min(n - 1, Math.floor(yFloat)));
  const px = Math.max(0, Math.min(TILE_SIZE - 1.0001, (xFloat - Math.floor(xFloat)) * TILE_SIZE));
  const py = Math.max(0, Math.min(TILE_SIZE - 1.0001, (yFloat - y) * TILE_SIZE));
  return { z, x, y, px, py };
}

function touchCache(key: string, data: Float32Array): void {
  if (tileCache.has(key)) {
    tileCache.delete(key);
  }
  tileCache.set(key, data);
  while (tileCache.size > MAX_CACHE_TILES) {
    const oldest = tileCache.keys().next().value;
    if (oldest === undefined) break;
    tileCache.delete(oldest);
  }
}

export function getCachedTerrariumTile(z: number, x: number, y: number): Float32Array | null {
  const key = `${z}/${x}/${y}`;
  const cached = tileCache.get(key);
  if (cached) {
    touchCache(key, cached);
    return cached;
  }
  return null;
}

export function putCachedTerrariumTile(z: number, x: number, y: number, data: Float32Array): void {
  touchCache(`${z}/${x}/${y}`, data);
}

export async function decodeTerrariumImageBlob(blob: Blob): Promise<Float32Array | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      try {
        const ctx = getSharedDecodeCtx();
        if (!ctx) return null;
        ctx.clearRect?.(0, 0, TILE_SIZE, TILE_SIZE);
        ctx.drawImage(bitmap, 0, 0, TILE_SIZE, TILE_SIZE);
        const imgData = ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE).data;
        return rgbaToElevations(imgData);
      } finally {
        bitmap.close?.();
      }
    } catch {
      // Fall through to HTMLImageElement
    }
  }

  if (typeof document === 'undefined') return null;

  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = url;
    });
    const ctx = getSharedDecodeCtx();
    if (!ctx) return null;
    ctx.clearRect?.(0, 0, TILE_SIZE, TILE_SIZE);
    ctx.drawImage(img, 0, 0, TILE_SIZE, TILE_SIZE);
    const imgData = ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE).data;
    return rgbaToElevations(imgData);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function rgbaToElevations(data: Uint8ClampedArray): Float32Array {
  const out = new Float32Array(TILE_SIZE * TILE_SIZE);
  for (let i = 0; i < out.length; i++) {
    const o = i * 4;
    // Terrarium formula: (R * 256 + G + B / 256) - 32768
    out[i] = data[o] * 256 + data[o + 1] + data[o + 2] / 256 - 32768;
  }
  return out;
}

async function loadTile(z: number, x: number, y: number): Promise<Float32Array | null> {
  const key = `${z}/${x}/${y}`;
  const cached = tileCache.get(key);
  if (cached) {
    touchCache(key, cached);
    return cached;
  }

  const pending = inFlight.get(key);
  if (pending) return pending;

  const promise = (async (): Promise<Float32Array | null> => {
    try {
      const res = await fetch(`${TERRARIUM_URL}/${z}/${x}/${y}.png`, {
        mode: 'cors',
      });
      if (!res.ok) return null;
      const blob = await res.blob();
      const elevations = await decodeTerrariumImageBlob(blob);
      if (elevations) {
        touchCache(key, elevations);
      }
      return elevations;
    } catch {
      return null;
    } finally {
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, promise);
  return promise;
}

function sampleBilinear(grid: Float32Array, px: number, py: number): number {
  const x0 = Math.floor(px);
  const y0 = Math.floor(py);
  const x1 = Math.min(TILE_SIZE - 1, x0 + 1);
  const y1 = Math.min(TILE_SIZE - 1, y0 + 1);
  const fx = px - x0;
  const fy = py - y0;

  const v00 = grid[y0 * TILE_SIZE + x0];
  const v10 = grid[y0 * TILE_SIZE + x1];
  const v01 = grid[y1 * TILE_SIZE + x0];
  const v11 = grid[y1 * TILE_SIZE + x1];

  const v0 = v00 * (1 - fx) + v10 * fx;
  const v1 = v01 * (1 - fx) + v11 * fx;
  return v0 * (1 - fy) + v1 * fy;
}

export async function sampleTerrariumElevation(
  lat: number,
  lon: number,
  zoom = PRIMARY_ZOOM,
): Promise<number | null> {
  const coord = latLonToTileCoord(lat, lon, zoom);
  let tile = await loadTile(coord.z, coord.x, coord.y);
  if (!tile && zoom === PRIMARY_ZOOM) {
    const fb = latLonToTileCoord(lat, lon, FALLBACK_ZOOM);
    tile = await loadTile(fb.z, fb.x, fb.y);
    if (!tile) return null;
    return Math.round(sampleBilinear(tile, fb.px, fb.py) * 10) / 10;
  }
  if (!tile) return null;
  return Math.round(sampleBilinear(tile, coord.px, coord.py) * 10) / 10;
}

/**
 * Batch-sample Terrarium elevations for a path, grouping requests by unique tile
 * so each DEM tile is fetched and decoded only once.
 */
export async function sampleTerrariumPath(
  points: ReadonlyArray<{ lat: number; lon: number }>,
  zoom = PRIMARY_ZOOM,
): Promise<Array<number | null>> {
  if (points.length === 0) return [];

  const coords = points.map((p) => latLonToTileCoord(p.lat, p.lon, zoom));
  const uniqueTiles = new Map<string, { z: number; x: number; y: number }>();
  for (const c of coords) {
    const key = `${c.z}/${c.x}/${c.y}`;
    if (!uniqueTiles.has(key)) {
      uniqueTiles.set(key, { z: c.z, x: c.x, y: c.y });
    }
  }

  const loadedTiles = new Map<string, Float32Array | null>();
  await Promise.all(
    Array.from(uniqueTiles.entries()).map(async ([key, t]) => {
      const data = await loadTile(t.z, t.x, t.y);
      loadedTiles.set(key, data);
    }),
  );

  const results: Array<number | null> = new Array(points.length).fill(null);
  for (let i = 0; i < points.length; i++) {
    const c = coords[i];
    const tile = loadedTiles.get(`${c.z}/${c.x}/${c.y}`);
    if (tile) {
      results[i] = Math.round(sampleBilinear(tile, c.px, c.py) * 10) / 10;
    }
  }

  // Retry any missed samples with fallback zoom
  if (zoom === PRIMARY_ZOOM) {
    const missedIndices: number[] = [];
    for (let i = 0; i < results.length; i++) {
      if (results[i] === null) missedIndices.push(i);
    }
    if (missedIndices.length > 0) {
      const fbPoints = missedIndices.map((idx) => points[idx]);
      const fbResults = await sampleTerrariumPath(fbPoints, FALLBACK_ZOOM);
      for (let i = 0; i < missedIndices.length; i++) {
        if (fbResults[i] !== null) {
          results[missedIndices[i]] = fbResults[i];
        }
      }
    }
  }

  return results;
}
