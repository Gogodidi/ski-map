import * as maplibregl from 'maplibre-gl';
import {
  decodeTerrariumImageBlob,
  getCachedTerrariumTile,
  putCachedTerrariumTile,
} from './terrariumDem.ts';

const TERRARIUM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
const DEM_SIZE = 256;
const OUT_SIZE = 512;
const LABEL_MARGIN = 44;
const LABEL_MIN_DIST_SQ = 120 * 120;
const MAX_LABELS_PER_TILE = 4;

type ContourTheme = 'light' | 'dark';

interface ContourIntervals {
  minor: number;
  major: number;
}

interface LabelCandidate {
  x: number;
  y: number;
  angle: number;
  text: string;
}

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

function getContourIntervals(z: number): ContourIntervals {
  if (z <= 7) return { minor: 500, major: 1000 };
  if (z === 8) return { minor: 200, major: 1000 };
  if (z === 9) return { minor: 100, major: 500 };
  if (z === 10) return { minor: 50, major: 250 };
  if (z === 11 || z === 12) return { minor: 20, major: 100 };
  return { minor: 10, major: 50 };
}

async function emptyTileResponse(): Promise<maplibregl.GetResourceResponse<maplibregl.AddProtocolResponseData>> {
  return { data: BLANK_PNG_BYTES.slice().buffer };
}

function interp(vA: number, vB: number, level: number): number {
  const denom = vB - vA;
  if (Math.abs(denom) < 1e-6) return 0.5;
  const t = (level - vA) / denom;
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

function pushSegments(
  target: number[],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): void {
  target.push(x1, y1, x2, y2);
}

function strokeSegments(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  segs: number[],
  color: string,
  lineWidth: number,
): void {
  if (segs.length === 0) return;
  ctx.beginPath();
  for (let i = 0; i < segs.length; i += 4) {
    ctx.moveTo(segs[i], segs[i + 1]);
    ctx.lineTo(segs[i + 2], segs[i + 3]);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function tryAddLabel(
  labels: LabelCandidate[],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  level: number,
): void {
  if (labels.length >= MAX_LABELS_PER_TILE) return;
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (dx * dx + dy * dy < 2.25) return;
  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  if (
    mx < LABEL_MARGIN ||
    mx > OUT_SIZE - LABEL_MARGIN ||
    my < LABEL_MARGIN ||
    my > OUT_SIZE - LABEL_MARGIN
  ) {
    return;
  }
  for (let i = 0; i < labels.length; i++) {
    const ldx = mx - labels[i].x;
    const ldy = my - labels[i].y;
    if (ldx * ldx + ldy * ldy < LABEL_MIN_DIST_SQ) return;
  }
  let angle = Math.atan2(dy, dx);
  if (angle > Math.PI / 2) angle -= Math.PI;
  else if (angle < -Math.PI / 2) angle += Math.PI;
  labels.push({ x: mx, y: my, angle, text: `${level}m` });
}

function renderContoursToCanvas(
  elevations: Float32Array,
  z: number,
  theme: ContourTheme,
): OffscreenCanvas | HTMLCanvasElement {
  const useOffscreen = typeof OffscreenCanvas === 'function';
  const canvas: OffscreenCanvas | HTMLCanvasElement = useOffscreen
    ? new OffscreenCanvas(OUT_SIZE, OUT_SIZE)
    : (() => {
        const el = document.createElement('canvas');
        el.width = OUT_SIZE;
        el.height = OUT_SIZE;
        return el;
      })();

  const ctx = canvas.getContext('2d') as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
  if (!ctx) return canvas;

  const { minor, major } = getContourIntervals(z);
  const scale = OUT_SIZE / (DEM_SIZE - 1);
  const minorSegs: number[] = [];
  const majorSegs: number[] = [];
  const labels: LabelCandidate[] = [];
  const wantLabels = z >= 10;

  for (let row = 0; row < DEM_SIZE - 1; row++) {
    const yTop = row * scale;
    const yBot = (row + 1) * scale;
    const rowOff = row * DEM_SIZE;
    const nextRowOff = (row + 1) * DEM_SIZE;

    for (let col = 0; col < DEM_SIZE - 1; col++) {
      const v0 = elevations[rowOff + col]; // TL
      const v1 = elevations[rowOff + col + 1]; // TR
      const v2 = elevations[nextRowOff + col + 1]; // BR
      const v3 = elevations[nextRowOff + col]; // BL

      const cellMax = Math.max(v0, v1, v2, v3);
      if (cellMax <= 0.5) continue;
      const cellMin = Math.min(v0, v1, v2, v3);

      const kStart = Math.max(1, Math.ceil(cellMin / minor));
      const kEnd = Math.floor(cellMax / minor);
      if (kStart > kEnd) continue;

      const xLeft = col * scale;
      const xRight = (col + 1) * scale;

      for (let k = kStart; k <= kEnd; k++) {
        const level = k * minor;
        const idx =
          (v0 >= level ? 8 : 0) |
          (v1 >= level ? 4 : 0) |
          (v2 >= level ? 2 : 0) |
          (v3 >= level ? 1 : 0);
        if (idx === 0 || idx === 15) continue;

        const isMajor = level % major === 0;
        const target = isMajor ? majorSegs : minorSegs;

        // Edge crossing points (computed lazily on demand)
        const tx = xLeft + interp(v0, v1, level) * scale;
        const ty = yTop;
        const rx = xRight;
        const ry = yTop + interp(v1, v2, level) * scale;
        const bx = xLeft + interp(v3, v2, level) * scale;
        const by = yBot;
        const lx = xLeft;
        const ly = yTop + interp(v0, v3, level) * scale;

        const emit = (x1: number, y1: number, x2: number, y2: number): void => {
          pushSegments(target, x1, y1, x2, y2);
          if (wantLabels && isMajor) {
            tryAddLabel(labels, x1, y1, x2, y2, level);
          }
        };

        switch (idx) {
          case 1:
          case 14:
            emit(lx, ly, bx, by);
            break;
          case 2:
          case 13:
            emit(bx, by, rx, ry);
            break;
          case 3:
          case 12:
            emit(lx, ly, rx, ry);
            break;
          case 4:
          case 11:
            emit(tx, ty, rx, ry);
            break;
          case 5: {
            const center = (v0 + v1 + v2 + v3) * 0.25;
            if (center >= level) {
              emit(lx, ly, tx, ty);
              emit(bx, by, rx, ry);
            } else {
              emit(lx, ly, bx, by);
              emit(tx, ty, rx, ry);
            }
            break;
          }
          case 6:
          case 9:
            emit(tx, ty, bx, by);
            break;
          case 7:
          case 8:
            emit(lx, ly, tx, ty);
            break;
          case 10: {
            const center = (v0 + v1 + v2 + v3) * 0.25;
            if (center >= level) {
              emit(lx, ly, bx, by);
              emit(tx, ty, rx, ry);
            } else {
              emit(lx, ly, tx, ty);
              emit(bx, by, rx, ry);
            }
            break;
          }
        }
      }
    }
  }

  if (theme === 'dark') {
    strokeSegments(ctx, minorSegs, 'rgba(254, 240, 138, 0.52)', 1.1);
    strokeSegments(ctx, majorSegs, 'rgba(15, 23, 42, 0.55)', 3.4);
    strokeSegments(ctx, majorSegs, 'rgba(253, 224, 71, 0.92)', 2.0);
  } else {
    strokeSegments(ctx, minorSegs, 'rgba(122, 74, 34, 0.52)', 1.1);
    strokeSegments(ctx, majorSegs, 'rgba(255, 255, 255, 0.55)', 3.4);
    strokeSegments(ctx, majorSegs, 'rgba(98, 52, 18, 0.85)', 2.0);
  }

  if (labels.length > 0) {
    ctx.font = 'bold 11px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.2;
    ctx.strokeStyle =
      theme === 'dark' ? 'rgba(15, 23, 42, 0.88)' : 'rgba(255, 255, 255, 0.9)';
    ctx.fillStyle = theme === 'dark' ? '#fef08a' : '#5c2f0e';

    for (let i = 0; i < labels.length; i++) {
      const lb = labels[i];
      ctx.save();
      ctx.translate(lb.x, lb.y);
      ctx.rotate(lb.angle);
      ctx.strokeText(lb.text, 0, 0);
      ctx.fillText(lb.text, 0, 0);
      ctx.restore();
    }
  }

  return canvas;
}

const handleContourTile: maplibregl.AddProtocolAction = async (
  requestParameters,
  abortController,
) => {
  const match = /^contour:\/\/(\d+)\/(\d+)\/(\d+)(?:\?theme=(dark|light))?/.exec(
    requestParameters.url,
  );
  if (!match) {
    return emptyTileResponse();
  }

  const z = Number(match[1]);
  const x = Number(match[2]);
  const y = Number(match[3]);
  const theme: ContourTheme = match[4] === 'dark' ? 'dark' : 'light';

  let elevations = getCachedTerrariumTile(z, x, y);
  if (!elevations) {
    const res = await fetch(`${TERRARIUM_URL}/${z}/${x}/${y}.png`, {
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

    elevations = await decodeTerrariumImageBlob(blob);
    if (!elevations) {
      return emptyTileResponse();
    }
    putCachedTerrariumTile(z, x, y, elevations);
  }

  const canvas = renderContoursToCanvas(elevations, z, theme);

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

export function registerContourProtocol(): void {
  if (registered) return;
  if (typeof maplibregl.addProtocol !== 'function') return;
  try {
    maplibregl.addProtocol('contour', handleContourTile);
    registered = true;
  } catch (err) {
    console.warn('Failed to register contour protocol:', err);
  }
}
