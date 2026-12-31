import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { drawReliveCompositeFrame } from './reliveHudCanvas.ts';
import {
  DEFAULT_MEDIA_DISPLAY_MODE,
  findActiveMediaAt,
  type ActiveMediaOverlay,
  type ProjectedMediaPin,
  type ReliveMediaDisplayMode,
  type ReliveMediaItem,
} from './reliveMedia.ts';
import {
  computeBounds,
  sampleReliveTimeline,
  type ReliveFrameSample,
  type ReliveParticipantTrack,
  type ReliveTimeline,
} from './reliveTrackProcessor.ts';

export type ReliveAspectRatio = '9:16' | '16:9';

export interface ReliveExportResolution {
  mode: 'webcodecs' | 'mediarecorder';
  width: number;
  height: number;
  fps: number;
  bitrate: number;
  codec: string;
  mimeType: string;
  downgradedTo720p: boolean;
}

export interface ReliveExportOptions {
  timeline: ReliveTimeline;
  mediaItems: ReadonlyArray<ReliveMediaItem>;
  mediaDisplayMode?: ReliveMediaDisplayMode;
  projectMediaPins?: (
    sample: ReliveFrameSample,
    activeMedia: ActiveMediaOverlay | null,
  ) => ProjectedMediaPin[];
  sourceCanvas: HTMLCanvasElement;
  renderFrame: (sample: ReliveFrameSample, dtSec: number) => Promise<void> | void;
  aspect: ReliveAspectRatio;
  fps?: number;
  title?: string;
  isMapTilerActive?: boolean;
  colorMode?: 'speed' | 'slope';
  includeGpx?: boolean;
  signal?: AbortSignal;
  onProgress?: (progress01: number) => void;
}

export interface ReliveExportResult {
  blob: Blob;
  arrayBuffer: ArrayBuffer;
  filename: string;
  mimeType: string;
  width: number;
  height: number;
  downgradedTo720p: boolean;
  gpxXml?: string;
  gpxFilename?: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeFilename(title: string, ext: string): string {
  const safe = (title || 'replay')
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `${safe || 'replay'}.${ext}`;
}

export async function probeExportResolution(
  aspect: ReliveAspectRatio,
  fps = 30,
): Promise<ReliveExportResolution> {
  const w1080 = aspect === '9:16' ? 1080 : 1920;
  const h1080 = aspect === '9:16' ? 1920 : 1080;
  const w720 = aspect === '9:16' ? 720 : 1280;
  const h720 = aspect === '9:16' ? 1280 : 720;

  if (typeof VideoEncoder === 'undefined' || typeof VideoEncoder.isConfigSupported !== 'function') {
    return {
      mode: 'mediarecorder',
      width: w720,
      height: h720,
      fps,
      bitrate: 3_000_000,
      codec: 'vp8',
      mimeType: 'video/webm',
      downgradedTo720p: true,
    };
  }

  // Try 1080p H.264 Main Profile Level 4.2 first
  const cfg1080: VideoEncoderConfig = {
    codec: 'avc1.4d002a',
    width: w1080,
    height: h1080,
    bitrate: 6_000_000,
    framerate: fps,
    hardwareAcceleration: 'prefer-hardware',
  };
  try {
    const res1080 = await VideoEncoder.isConfigSupported(cfg1080);
    if (res1080.supported) {
      return {
        mode: 'webcodecs',
        width: w1080,
        height: h1080,
        fps,
        bitrate: 6_000_000,
        codec: cfg1080.codec,
        mimeType: 'video/mp4',
        downgradedTo720p: false,
      };
    }
  } catch {
    // Fall through to 720p
  }

  // Fallback to 720p H.264 Baseline Level 3.1
  const cfg720: VideoEncoderConfig = {
    codec: 'avc1.42001f',
    width: w720,
    height: h720,
    bitrate: 3_000_000,
    framerate: fps,
    hardwareAcceleration: 'prefer-hardware',
  };
  try {
    const res720 = await VideoEncoder.isConfigSupported(cfg720);
    if (res720.supported) {
      return {
        mode: 'webcodecs',
        width: w720,
        height: h720,
        fps,
        bitrate: 3_000_000,
        codec: cfg720.codec,
        mimeType: 'video/mp4',
        downgradedTo720p: true,
      };
    }
  } catch {
    // Fall through to MediaRecorder
  }

  return {
    mode: 'mediarecorder',
    width: w720,
    height: h720,
    fps,
    bitrate: 3_000_000,
    codec: 'vp8',
    mimeType: 'video/webm',
    downgradedTo720p: true,
  };
}

export function exportMaskedReliveGpx(
  title: string,
  participants: ReadonlyArray<ReliveParticipantTrack>,
): string {
  const bounds = computeBounds(participants);
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="3D Ski Resort Map" xmlns="http://www.topografix.com/GPX/1/1">',
    '  <metadata>',
    `    <name>${escapeXml(title || '3D Replay')}</name>`,
    `    <time>${new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')}</time>`,
    `    <bounds minlat="${bounds.minLat.toFixed(6)}" minlon="${bounds.minLon.toFixed(6)}" maxlat="${bounds.maxLat.toFixed(6)}" maxlon="${bounds.maxLon.toFixed(6)}"/>`,
    '  </metadata>',
  ];

  for (const p of participants) {
    if (p.points.length === 0) continue;
    lines.push('  <trk>', `    <name>${escapeXml(p.name)}</name>`, '    <trkseg>');
    for (const pt of p.points) {
      const iso = new Date(pt.timeMs).toISOString().replace(/\.\d{3}Z$/, 'Z');
      lines.push(
        `      <trkpt lat="${pt.lat.toFixed(6)}" lon="${pt.lon.toFixed(6)}"><ele>${pt.ele.toFixed(1)}</ele><time>${iso}</time></trkpt>`,
      );
    }
    lines.push('    </trkseg>', '  </trk>');
  }

  lines.push('</gpx>');
  return lines.join('\n');
}

export function chunkArrayBuffer(
  buffer: ArrayBuffer,
  chunkBytes = 512 * 1024,
): Uint8Array[] {
  const bytes = new Uint8Array(buffer);
  const chunks: Uint8Array[] = [];
  for (let offset = 0; offset < bytes.byteLength; offset += chunkBytes) {
    chunks.push(bytes.slice(offset, Math.min(bytes.byteLength, offset + chunkBytes)));
  }
  return chunks;
}

function uint8ToBase64(bytes: Uint8Array): string {
  const CHUNK_SIZE = 8192;
  const parts: string[] = [];
  for (let i = 0; i < bytes.byteLength; i += CHUNK_SIZE) {
    const slice = bytes.subarray(i, Math.min(bytes.byteLength, i + CHUNK_SIZE));
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

export function sendExportToAndroidHost(
  mp4Buffer: ArrayBuffer,
  meta: { filename: string; mimeType: string; gpxXml?: string; gpxFilename?: string },
): boolean {
  const port = typeof window !== 'undefined' ? window.__reliveExportPort : undefined;
  if (port) {
    port.postMessage(JSON.stringify({ type: 'start', ...meta }));
    for (const chunk of chunkArrayBuffer(mp4Buffer)) {
      const copy = chunk.slice().buffer;
      port.postMessage(copy, [copy]);
    }
    port.postMessage(JSON.stringify({ type: 'finish' }));
    return true;
  }

  const host = typeof window !== 'undefined' ? window.AndroidHost : undefined;
  if (host?.onReliveExportStart && host.onReliveExportChunk && host.onReliveExportFinish) {
    host.onReliveExportStart(JSON.stringify(meta));
    for (const chunk of chunkArrayBuffer(mp4Buffer, 256 * 1024)) {
      host.onReliveExportChunk(uint8ToBase64(chunk));
    }
    host.onReliveExportFinish();
    return true;
  }

  return false;
}

export function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function preloadMediaElements(mediaItems: ReadonlyArray<ReliveMediaItem>): Promise<{
  photos: Map<string, HTMLImageElement>;
  videos: Map<string, HTMLVideoElement>;
}> {
  const photos = new Map<string, HTMLImageElement>();
  const videos = new Map<string, HTMLVideoElement>();
  for (const item of mediaItems) {
    if (!item.url) continue;
    if (item.kind === 'photo') {
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          photos.set(item.id, img);
          resolve();
        };
        img.onerror = () => resolve();
        img.src = item.url;
      });
    } else {
      await new Promise<void>((resolve) => {
        const vid = document.createElement('video');
        vid.crossOrigin = 'anonymous';
        vid.muted = true;
        vid.playsInline = true;
        vid.preload = 'auto';
        vid.onloadeddata = () => {
          videos.set(item.id, vid);
          resolve();
        };
        vid.onerror = () => resolve();
        vid.src = item.url;
      });
    }
  }
  return { photos, videos };
}

async function seekVideoElement(vid: HTMLVideoElement, timeSec: number): Promise<void> {
  if (Math.abs(vid.currentTime - timeSec) < 0.04) return;
  await new Promise<void>((resolve) => {
    let tid = 0;
    const done = () => {
      window.clearTimeout(tid);
      vid.removeEventListener('seeked', done);
      resolve();
    };
    tid = window.setTimeout(done, 400);
    vid.addEventListener('seeked', done, { once: true });
    try {
      vid.currentTime = Math.max(0, Math.min(vid.duration || timeSec, timeSec));
    } catch {
      done();
    }
  });
}

export async function exportReliveVideo(
  options: ReliveExportOptions,
): Promise<ReliveExportResult> {
  const fps = options.fps ?? 30;
  const res = await probeExportResolution(options.aspect, fps);
  const { timeline, mediaItems, sourceCanvas, renderFrame, signal, onProgress } = options;
  const primaryTrack =
    timeline.participants.find((p) => p.isSelf) ?? timeline.participants[0];

  const compCanvas = document.createElement('canvas');
  compCanvas.width = res.width;
  compCanvas.height = res.height;
  const ctx = compCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D composite canvas');
  }

  const { photos, videos } = await preloadMediaElements(mediaItems);
  const cleanupPreloadedMedia = () => {
    videos.forEach((vid) => {
      try {
        vid.pause();
        vid.removeAttribute('src');
        vid.load();
      } catch {
        // Ignore cleanup errors
      }
    });
    videos.clear();
    photos.clear();
  };
  const dtSec = 1 / fps;
  const totalFrames = Math.max(1, Math.ceil(timeline.totalVideoSec * fps));
  const title = options.title || primaryTrack?.name || '3D_Replay';
  const gpxXml = options.includeGpx
    ? exportMaskedReliveGpx(title, timeline.participants)
    : undefined;
  const gpxFilename = options.includeGpx ? sanitizeFilename(title, 'gpx') : undefined;

  try {
  if (res.mode === 'webcodecs') {
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: {
        codec: 'avc',
        width: res.width,
        height: res.height,
      },
      fastStart: 'in-memory',
    });

    let encodeError: Error | null = null;
    const encoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => {
        encodeError = err instanceof Error ? err : new Error(String(err));
      },
    });
    encoder.configure({
      codec: res.codec,
      width: res.width,
      height: res.height,
      bitrate: res.bitrate,
      framerate: fps,
    });

    try {
      for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
        if (signal?.aborted) {
          throw new DOMException('Export canceled', 'AbortError');
        }
        if (encodeError) throw encodeError;

        const videoTimeSec = Math.min(timeline.totalVideoSec, frameIdx * dtSec);
        const sample = sampleReliveTimeline(timeline, videoTimeSec);
        if (!sample) continue;

        await renderFrame(sample, dtSec);
        const activeMedia = findActiveMediaAt(mediaItems, timeline, videoTimeSec);
        const vidEl =
          activeMedia?.item.kind === 'video' ? videos.get(activeMedia.item.id) : undefined;
        if (vidEl && activeMedia) {
          await seekVideoElement(vidEl, activeMedia.localClipTimeSec);
        }

        drawReliveCompositeFrame(ctx, {
          width: res.width,
          height: res.height,
          sourceCanvas,
          sample,
          primaryTrack,
          activeMedia,
          mediaDisplayMode: options.mediaDisplayMode ?? DEFAULT_MEDIA_DISPLAY_MODE,
          projectedPins: options.projectMediaPins?.(sample, activeMedia),
          photoImage:
            activeMedia?.item.kind === 'photo' ? photos.get(activeMedia.item.id) : undefined,
          photoImagesById: photos,
          videoElement: vidEl,
          isMapTilerActive: options.isMapTilerActive,
          colorMode: options.colorMode,
          title,
        });

        const timestampUs = Math.round(frameIdx * (1_000_000 / fps));
        const durationUs = Math.round(1_000_000 / fps);
        const frame = new VideoFrame(compCanvas, {
          timestamp: timestampUs,
          duration: durationUs,
        });
        try {
          encoder.encode(frame, { keyFrame: frameIdx % (fps * 2) === 0 });
        } finally {
          frame.close();
        }
        onProgress?.((frameIdx + 1) / totalFrames);
      }

      await encoder.flush();
      if (encodeError) throw encodeError;
      muxer.finalize();
    } finally {
      try {
        encoder.close();
      } catch {
        // Ignore close errors after abort
      }
    }

    const arrayBuffer = target.buffer;
    const blob = new Blob([arrayBuffer], { type: 'video/mp4' });
    return {
      blob,
      arrayBuffer,
      filename: sanitizeFilename(title, 'mp4'),
      mimeType: 'video/mp4',
      width: res.width,
      height: res.height,
      downgradedTo720p: res.downgradedTo720p,
      gpxXml,
      gpxFilename,
    };
  }

  // MediaRecorder fallback (WebM) when WebCodecs is unavailable
  const stream = compCanvas.captureStream(fps);
  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  recorder.start();

  try {
    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      if (signal?.aborted) {
        throw new DOMException('Export canceled', 'AbortError');
      }
      const videoTimeSec = Math.min(timeline.totalVideoSec, frameIdx * dtSec);
      const sample = sampleReliveTimeline(timeline, videoTimeSec);
      if (!sample) continue;
      await renderFrame(sample, dtSec);
      const activeMedia = findActiveMediaAt(mediaItems, timeline, videoTimeSec);
      const vidEl =
        activeMedia?.item.kind === 'video' ? videos.get(activeMedia.item.id) : undefined;
      if (vidEl && activeMedia) {
        await seekVideoElement(vidEl, activeMedia.localClipTimeSec);
      }
      drawReliveCompositeFrame(ctx, {
        width: res.width,
        height: res.height,
        sourceCanvas,
        sample,
        primaryTrack,
        activeMedia,
        mediaDisplayMode: options.mediaDisplayMode ?? DEFAULT_MEDIA_DISPLAY_MODE,
        projectedPins: options.projectMediaPins?.(sample, activeMedia),
        photoImage:
          activeMedia?.item.kind === 'photo' ? photos.get(activeMedia.item.id) : undefined,
        photoImagesById: photos,
        videoElement: vidEl,
        isMapTilerActive: options.isMapTilerActive,
        colorMode: options.colorMode,
        title,
      });
      onProgress?.((frameIdx + 1) / totalFrames);
      await new Promise((r) => window.setTimeout(r, 16));
    }
  } finally {
    if (recorder.state !== 'inactive') {
      recorder.stop();
      await stopped;
    }
  }

  const blob = new Blob(chunks, { type: 'video/webm' });
  const arrayBuffer = await blob.arrayBuffer();
  return {
    blob,
    arrayBuffer,
    filename: sanitizeFilename(title, 'webm'),
    mimeType: 'video/webm',
    width: res.width,
    height: res.height,
    downgradedTo720p: true,
    gpxXml,
    gpxFilename,
  };
  } finally {
    cleanupPreloadedMedia();
  }
}
