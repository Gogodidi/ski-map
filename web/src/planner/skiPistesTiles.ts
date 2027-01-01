import * as maplibregl from 'maplibre-gl';

const OPENSNOWMAP_PISTES_URL = 'https://tiles.opensnowmap.org/pistes';
const TILE_SIZE = 256;

let registered = false;

// 1x1 transparent PNG fallback when createImageBitmap is unavailable
const BLANK_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
  0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
  0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

async function emptyTileResponse(): Promise<
  maplibregl.GetResourceResponse<maplibregl.AddProtocolResponseData>
> {
  if (typeof createImageBitmap === 'function' && typeof OffscreenCanvas === 'function') {
    const canvas = new OffscreenCanvas(1, 1);
    const bitmap = await createImageBitmap(canvas);
    return { data: bitmap };
  }
  return { data: BLANK_PNG_BYTES.slice().buffer };
}

/**
 * Remap OpenSnowMap's European blue easy-piste pixels (R ≈ G < B) to
 * Japan/North-America green easy-piste pixels while preserving anti-aliasing,
 * red intermediate pistes, black advanced pistes, lifts, and yellow night-ski halos.
 */
function recolorBluePistesToGreen(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a === 0) continue;

    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    const maxRG = r > g ? r : g;
    const blueDelta = b - maxRG;
    // Match OpenSnowMap easy-piste blue (and its anti-aliased/fill shades) without touching magenta/purple
    if (blueDelta > 14 && Math.abs(r - g) < blueDelta * 0.65) {
      const base = (r + g) * 0.5;
      const excess = b - base;

      const nr = Math.round(r - excess * 0.08);
      const ng = Math.round(g + excess * 0.68);
      const nb = Math.round(base + excess * 0.12);

      data[i] = nr < 0 ? 0 : nr > 255 ? 255 : nr;
      data[i + 1] = ng < 0 ? 0 : ng > 255 ? 255 : ng;
      data[i + 2] = nb < 0 ? 0 : nb > 255 ? 255 : nb;
    }
  }
}

async function decodeAndRecolorTile(
  blob: Blob,
): Promise<OffscreenCanvas | HTMLCanvasElement | null> {
  if (typeof createImageBitmap === 'function' && typeof OffscreenCanvas === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      const w = bitmap.width || TILE_SIZE;
      const h = bitmap.height || TILE_SIZE;
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        bitmap.close?.();
        return null;
      }
      ctx.drawImage(bitmap, 0, 0, w, h);
      bitmap.close?.();
      const imgData = ctx.getImageData(0, 0, w, h);
      recolorBluePistesToGreen(imgData.data);
      ctx.putImageData(imgData, 0, 0);
      return canvas;
    } catch {
      // Fall through to HTMLCanvasElement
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
    const w = img.naturalWidth || TILE_SIZE;
    const h = img.naturalHeight || TILE_SIZE;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    recolorBluePistesToGreen(imgData.data);
    ctx.putImageData(imgData, 0, 0);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const handleSkiPistesTile: maplibregl.AddProtocolAction = async (
  requestParameters,
  abortController,
) => {
  const match = /^skipistes:\/\/(\d+)\/(\d+)\/(\d+)/.exec(requestParameters.url);
  if (!match) {
    return emptyTileResponse();
  }

  const z = Number(match[1]);
  const x = Number(match[2]);
  const y = Number(match[3]);

  const res = await fetch(`${OPENSNOWMAP_PISTES_URL}/${z}/${x}/${y}.png`, {
    mode: 'cors',
    signal: abortController.signal,
  });

  if (!res.ok) {
    return emptyTileResponse();
  }

  const blob = await res.blob();
  if (abortController.signal.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const canvas = await decodeAndRecolorTile(blob);
  if (!canvas) {
    return emptyTileResponse();
  }

  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(canvas);
    return { data: bitmap };
  }

  if ('convertToBlob' in canvas && typeof canvas.convertToBlob === 'function') {
    const pngBlob = await canvas.convertToBlob({ type: 'image/png' });
    return { data: await pngBlob.arrayBuffer() };
  }

  const htmlCanvas = canvas as HTMLCanvasElement;
  const pngBlob = await new Promise<Blob | null>((resolve) =>
    htmlCanvas.toBlob(resolve, 'image/png'),
  );
  if (!pngBlob) {
    return emptyTileResponse();
  }
  return { data: await pngBlob.arrayBuffer() };
};

export function registerSkiPistesProtocol(): void {
  if (registered) return;
  if (typeof maplibregl.addProtocol !== 'function') return;
  try {
    maplibregl.addProtocol('skipistes', handleSkiPistesTile);
    registered = true;
  } catch (err) {
    console.warn('Failed to register skipistes protocol:', err);
  }
}
