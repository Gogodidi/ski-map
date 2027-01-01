import {
  haversineDistanceM,
  type ReliveParticipantTrack,
  type ReliveTimeline,
} from './reliveTrackProcessor.ts';

export type ReliveMediaKind = 'photo' | 'video';

export type ReliveMediaDisplayMode = 'classic' | 'spatial' | 'pip' | 'cinematic';

export const DEFAULT_MEDIA_DISPLAY_MODE: ReliveMediaDisplayMode = 'classic';

export interface ProjectedMediaPin {
  item: ReliveMediaItem;
  baseX: number; // 0..1 normalized viewport X of GPS anchor on terrain
  baseY: number; // 0..1 normalized viewport Y of GPS anchor on terrain
  depth: number; // larger = farther from camera (for back-to-front sorting)
  visible: boolean;
  isActive: boolean;
  activeProgress01: number; // 0..1 when active, else 0
}

export interface ParsedExifMeta {
  takenAtMs?: number;
  lat?: number;
  lon?: number;
}

export interface ReliveMediaItem {
  id: string;
  kind: ReliveMediaKind;
  name: string;
  url: string;
  mimeType: string;
  takenAtMs?: number;
  lat?: number;
  lon?: number;
  anchorProgress: number; // 0..1 along follow timeline
  trimStartSec: number; // video only
  trimDurationSec: number; // video only: 3..6s (or shorter clip duration)
  mediaDurationSec?: number;
  caption?: string;
}

export interface ReliveBgmTrack {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  volume: number; // 0..1
}

export interface ActiveMediaOverlay {
  item: ReliveMediaItem;
  opacity: number; // 0..1
  localClipTimeSec: number; // video playback offset
  progress01: number; // 0..1 elapsed / duration
  durationSec: number;
  duckBgm: boolean;
}

export const PHOTO_DWELL_SEC = 2.2;
export const MEDIA_FADE_SEC = 0.35;
export const VIDEO_MIN_TRIM_SEC = 3;
export const VIDEO_MAX_TRIM_SEC = 6;
const MP4_EPOCH_OFFSET_SEC = 2082844800; // 1904-01-01 to 1970-01-01

function readAscii(view: DataView, offset: number, length: number): string {
  let s = '';
  for (let i = 0; i < length && offset + i < view.byteLength; i++) {
    const ch = view.getUint8(offset + i);
    if (ch === 0) break;
    s += String.fromCharCode(ch);
  }
  return s;
}

function parseExifDateString(str: string): number | undefined {
  // Format: "YYYY:MM:DD HH:MM:SS"
  const m = str.trim().match(/^(\d{4}):(\d{2}):(\d{2})\s+(\d{2}):(\d{2}):(\d{2})/);
  if (!m) return undefined;
  const [, y, mo, d, h, mi, s] = m;
  const ms = Date.UTC(
    Number(y),
    Number(mo) - 1,
    Number(d),
    Number(h),
    Number(mi),
    Number(s),
  );
  return Number.isFinite(ms) ? ms : undefined;
}

function readRational(
  view: DataView,
  offset: number,
  littleEndian: boolean,
): number | undefined {
  if (offset + 8 > view.byteLength) return undefined;
  const num = view.getUint32(offset, littleEndian);
  const den = view.getUint32(offset + 4, littleEndian);
  if (den === 0) return undefined;
  return num / den;
}

function readGpsDms(
  view: DataView,
  tiffStart: number,
  valueOffset: number,
  littleEndian: boolean,
): number | undefined {
  const base = tiffStart + valueOffset;
  const deg = readRational(view, base, littleEndian);
  const min = readRational(view, base + 8, littleEndian);
  const sec = readRational(view, base + 16, littleEndian);
  if (deg === undefined || min === undefined || sec === undefined) return undefined;
  return deg + min / 60 + sec / 3600;
}

export function parseJpegExif(buffer: ArrayBuffer): ParsedExifMeta {
  const view = new DataView(buffer);
  if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) {
    return {};
  }

  let offset = 2;
  while (offset + 4 <= view.byteLength) {
    const marker = view.getUint16(offset, false);
    if (marker === 0xffda || marker === 0xffd9) break;
    if ((marker & 0xff00) !== 0xff00) break;
    const segLen = view.getUint16(offset + 2, false);
    if (segLen < 2 || offset + 2 + segLen > view.byteLength) break;

    if (marker === 0xffe1) {
      const exifHeaderOffset = offset + 4;
      if (readAscii(view, exifHeaderOffset, 4) === 'Exif') {
        const tiffStart = exifHeaderOffset + 6;
        if (tiffStart + 8 > view.byteLength) return {};
        const byteOrder = view.getUint16(tiffStart, false);
        const littleEndian = byteOrder === 0x4949;
        if (!littleEndian && byteOrder !== 0x4d4d) return {};
        if (view.getUint16(tiffStart + 2, littleEndian) !== 42) return {};

        const ifd0Offset = view.getUint32(tiffStart + 4, littleEndian);
        const result: ParsedExifMeta = {};
        let exifIfdOffset: number | undefined;
        let gpsIfdOffset: number | undefined;

        const readIfd = (
          relOffset: number,
          onEntry: (tag: number, type: number, count: number, valPos: number) => void,
        ) => {
          const base = tiffStart + relOffset;
          if (base + 2 > view.byteLength) return;
          const numEntries = view.getUint16(base, littleEndian);
          for (let i = 0; i < numEntries; i++) {
            const entry = base + 2 + i * 12;
            if (entry + 12 > view.byteLength) break;
            const tag = view.getUint16(entry, littleEndian);
            const type = view.getUint16(entry + 2, littleEndian);
            const count = view.getUint32(entry + 4, littleEndian);
            onEntry(tag, type, count, entry + 8);
          }
        };

        readIfd(ifd0Offset, (tag, type, count, valPos) => {
          if (tag === 0x0132 && type === 2 && count > 4 && !result.takenAtMs) {
            const strOff = tiffStart + view.getUint32(valPos, littleEndian);
            result.takenAtMs = parseExifDateString(readAscii(view, strOff, count));
          } else if (tag === 0x8769) {
            exifIfdOffset = view.getUint32(valPos, littleEndian);
          } else if (tag === 0x8825) {
            gpsIfdOffset = view.getUint32(valPos, littleEndian);
          }
        });

        if (exifIfdOffset !== undefined) {
          readIfd(exifIfdOffset, (tag, type, count, valPos) => {
            if ((tag === 0x9003 || tag === 0x9004) && type === 2 && count > 4) {
              const strOff = tiffStart + view.getUint32(valPos, littleEndian);
              const parsed = parseExifDateString(readAscii(view, strOff, count));
              if (parsed !== undefined && (tag === 0x9003 || result.takenAtMs === undefined)) {
                result.takenAtMs = parsed;
              }
            }
          });
        }

        if (gpsIfdOffset !== undefined) {
          let latRef = 'N';
          let lonRef = 'E';
          let latVal: number | undefined;
          let lonVal: number | undefined;
          readIfd(gpsIfdOffset, (tag, _type, _count, valPos) => {
            if (tag === 0x0001) latRef = readAscii(view, valPos, 2).toUpperCase() || 'N';
            else if (tag === 0x0002) {
              latVal = readGpsDms(view, tiffStart, view.getUint32(valPos, littleEndian), littleEndian);
            } else if (tag === 0x0003) lonRef = readAscii(view, valPos, 2).toUpperCase() || 'E';
            else if (tag === 0x0004) {
              lonVal = readGpsDms(view, tiffStart, view.getUint32(valPos, littleEndian), littleEndian);
            }
          });
          if (latVal !== undefined && Number.isFinite(latVal)) {
            result.lat = latRef === 'S' ? -latVal : latVal;
          }
          if (lonVal !== undefined && Number.isFinite(lonVal)) {
            result.lon = lonRef === 'W' ? -lonVal : lonVal;
          }
        }

        return result;
      }
    }

    offset += 2 + segLen;
  }

  return {};
}

export function parseMp4CreationTime(buffer: ArrayBuffer): number | undefined {
  const view = new DataView(buffer);

  const scanBoxes = (start: number, end: number): number | undefined => {
    let offset = start;
    while (offset + 8 <= end) {
      let size = view.getUint32(offset, false);
      const type = readAscii(view, offset + 4, 4);
      let headerSize = 8;
      if (size === 1) {
        if (offset + 16 > end) break;
        const hi = view.getUint32(offset + 8, false);
        const lo = view.getUint32(offset + 12, false);
        size = hi * 2 ** 32 + lo;
        headerSize = 16;
      } else if (size === 0) {
        size = end - offset;
      }
      if (size < headerSize || offset + size > end) break;

      if (type === 'moov') {
        const found = scanBoxes(offset + headerSize, offset + size);
        if (found !== undefined) return found;
      } else if (type === 'mvhd') {
        const body = offset + headerSize;
        if (body + 8 > offset + size) return undefined;
        const version = view.getUint8(body);
        if (version === 0 && body + 12 <= offset + size) {
          const sec1904 = view.getUint32(body + 4, false);
          if (sec1904 > MP4_EPOCH_OFFSET_SEC) {
            return (sec1904 - MP4_EPOCH_OFFSET_SEC) * 1000;
          }
        } else if (version === 1 && body + 20 <= offset + size) {
          const hi = view.getUint32(body + 4, false);
          const lo = view.getUint32(body + 8, false);
          const sec1904 = hi * 2 ** 32 + lo;
          if (sec1904 > MP4_EPOCH_OFFSET_SEC) {
            return (sec1904 - MP4_EPOCH_OFFSET_SEC) * 1000;
          }
        }
        return undefined;
      }
      offset += size;
    }
    return undefined;
  };

  return scanBoxes(0, view.byteLength);
}

export function clampVideoTrim(
  trimStartSec: number,
  trimDurationSec: number,
  mediaDurationSec?: number,
): { trimStartSec: number; trimDurationSec: number } {
  const safeStart = Math.max(0, Number.isFinite(trimStartSec) ? trimStartSec : 0);
  if (mediaDurationSec !== undefined && Number.isFinite(mediaDurationSec) && mediaDurationSec > 0) {
    const maxAllowedDur = Math.min(VIDEO_MAX_TRIM_SEC, mediaDurationSec);
    const minAllowedDur = Math.min(VIDEO_MIN_TRIM_SEC, maxAllowedDur);
    const dur = Math.max(minAllowedDur, Math.min(maxAllowedDur, trimDurationSec));
    const clampedStart = Math.max(0, Math.min(Math.max(0, mediaDurationSec - dur), safeStart));
    return { trimStartSec: clampedStart, trimDurationSec: dur };
  }
  const dur = Math.max(
    VIDEO_MIN_TRIM_SEC,
    Math.min(VIDEO_MAX_TRIM_SEC, Number.isFinite(trimDurationSec) ? trimDurationSec : 4),
  );
  return { trimStartSec: safeStart, trimDurationSec: dur };
}

export function anchorMediaToTrack(
  meta: ParsedExifMeta,
  track: ReliveParticipantTrack | undefined,
  fallbackIndex: number,
  fallbackTotal: number,
): { anchorProgress: number; lat: number; lon: number; trackTimeMs: number } {
  if (!track || track.points.length < 2) {
    const frac = fallbackTotal <= 1 ? 0.5 : 0.2 + (0.6 * fallbackIndex) / (fallbackTotal - 1);
    return { anchorProgress: frac, lat: meta.lat ?? 0, lon: meta.lon ?? 0, trackTimeMs: meta.takenAtMs ?? 0 };
  }

  const pts = track.points;
  const n = pts.length;
  const startMs = pts[0].timeMs;
  const endMs = pts[n - 1].timeMs;

  if (meta.lat !== undefined && meta.lon !== undefined && Number.isFinite(meta.lat) && Number.isFinite(meta.lon)) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < n; i++) {
      const d = haversineDistanceM(meta.lat, meta.lon, pts[i].lat, pts[i].lon);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return {
      anchorProgress: bestIdx / Math.max(1, n - 1),
      lat: pts[bestIdx].lat,
      lon: pts[bestIdx].lon,
      trackTimeMs: pts[bestIdx].timeMs,
    };
  }

  if (meta.takenAtMs !== undefined && meta.takenAtMs >= startMs && meta.takenAtMs <= endMs && endMs > startMs) {
    const frac = (meta.takenAtMs - startMs) / (endMs - startMs);
    const idx = Math.min(n - 1, Math.max(0, Math.round(frac * (n - 1))));
    return {
      anchorProgress: frac,
      lat: pts[idx].lat,
      lon: pts[idx].lon,
      trackTimeMs: meta.takenAtMs,
    };
  }

  const frac = fallbackTotal <= 1 ? 0.5 : 0.2 + (0.6 * fallbackIndex) / (fallbackTotal - 1);
  const idx = Math.min(n - 1, Math.max(0, Math.round(frac * (n - 1))));
  return {
    anchorProgress: frac,
    lat: pts[idx].lat,
    lon: pts[idx].lon,
    trackTimeMs: pts[idx].timeMs,
  };
}

export function computeMediaFocusWeight(
  activeMedia: ActiveMediaOverlay | null,
  mode: ReliveMediaDisplayMode,
): number {
  if (!activeMedia) return 0;
  if (mode === 'classic' || mode === 'pip') return 0;
  return Math.max(0, Math.min(1, activeMedia.opacity));
}

export function resolveMediaAnchorCoords(
  item: ReliveMediaItem,
  track: ReliveParticipantTrack | undefined,
): { lat: number; lon: number; ele: number } | null {
  const hasCoords =
    item.lat !== undefined &&
    item.lon !== undefined &&
    Number.isFinite(item.lat) &&
    Number.isFinite(item.lon) &&
    !(item.lat === 0 && item.lon === 0);

  const pts = track?.points;
  if (!pts || pts.length === 0) {
    return hasCoords ? { lat: item.lat!, lon: item.lon!, ele: 0 } : null;
  }

  if (hasCoords) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const d = haversineDistanceM(item.lat!, item.lon!, pts[i].lat, pts[i].lon);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return {
      lat: item.lat!,
      lon: item.lon!,
      ele: pts[bestIdx].ele,
    };
  }

  const clampedProg = Math.max(0, Math.min(1, item.anchorProgress));
  const fIdx = clampedProg * Math.max(0, pts.length - 1);
  const i0 = Math.floor(fIdx);
  const i1 = Math.min(pts.length - 1, i0 + 1);
  const f = fIdx - i0;
  const a = pts[i0];
  const b = pts[i1];
  return {
    lat: a.lat + (b.lat - a.lat) * f,
    lon: a.lon + (b.lon - a.lon) * f,
    ele: a.ele + (b.ele - a.ele) * f,
  };
}

export function computeBgmVolume(baseVolume: number, duckBgm: boolean): number {
  const safe = Math.max(0, Math.min(1, Number.isFinite(baseVolume) ? baseVolume : 0.7));
  return duckBgm ? safe * 0.15 : safe;
}

export function findActiveMediaAt(
  mediaItems: ReadonlyArray<ReliveMediaItem>,
  timeline: ReliveTimeline,
  videoTimeSec: number,
): ActiveMediaOverlay | null {
  if (mediaItems.length === 0 || timeline.followSec <= 0) return null;

  for (const item of mediaItems) {
    const clampedProg = Math.max(0.02, Math.min(0.98, item.anchorProgress));
    const startSec = timeline.introSec + clampedProg * timeline.followSec;
    const duration =
      item.kind === 'video'
        ? clampVideoTrim(item.trimStartSec, item.trimDurationSec, item.mediaDurationSec)
            .trimDurationSec
        : PHOTO_DWELL_SEC;
    const endSec = startSec + duration;

    if (videoTimeSec >= startSec && videoTimeSec <= endSec) {
      const elapsed = videoTimeSec - startSec;
      const remain = endSec - videoTimeSec;
      const fade = Math.min(1, Math.min(elapsed, remain) / Math.min(MEDIA_FADE_SEC, duration * 0.4));
      const progress01 = duration > 0 ? Math.max(0, Math.min(1, elapsed / duration)) : 0;
      return {
        item,
        opacity: Math.max(0, fade),
        localClipTimeSec:
          item.kind === 'video' ? item.trimStartSec + elapsed : 0,
        progress01,
        durationSec: duration,
        duckBgm: item.kind === 'video',
      };
    }
  }
  return null;
}

export async function importMediaFiles(
  files: FileList | File[],
  primaryTrack: ReliveParticipantTrack | undefined,
  existingCount: number,
): Promise<ReliveMediaItem[]> {
  const list = Array.from(files);
  const total = existingCount + list.length;
  const items: ReliveMediaItem[] = [];

  for (let i = 0; i < list.length; i++) {
    const file = list[i];
    const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(file.name);
    const kind: ReliveMediaKind = isVideo ? 'video' : 'photo';

    let meta: ParsedExifMeta = {};
    try {
      const slice = await file.slice(0, 262144).arrayBuffer();
      if (isVideo) {
        const created = parseMp4CreationTime(slice);
        if (created !== undefined) meta.takenAtMs = created;
      } else {
        meta = parseJpegExif(slice);
      }
    } catch {
      // Fallback to file timestamp below
    }
    if (meta.takenAtMs === undefined && Number.isFinite(file.lastModified)) {
      meta.takenAtMs = file.lastModified;
    }

    const anchor = anchorMediaToTrack(meta, primaryTrack, existingCount + i, total);
    const url = URL.createObjectURL(file);

    items.push({
      id: `media-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      kind,
      name: file.name,
      url,
      mimeType: file.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
      takenAtMs: meta.takenAtMs,
      lat: anchor.lat,
      lon: anchor.lon,
      anchorProgress: anchor.anchorProgress,
      trimStartSec: 0,
      trimDurationSec: isVideo ? 4 : PHOTO_DWELL_SEC,
      caption: file.name.replace(/\.[^.]+$/, ''),
    });
  }

  return items;
}
