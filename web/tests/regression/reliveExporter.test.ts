import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  chunkArrayBuffer,
  exportMaskedReliveGpx,
  probeExportResolution,
} from '../../src/planner/reliveExporter.ts';
import { drawReliveCompositeFrame } from '../../src/planner/reliveHudCanvas.ts';
import type {
  ActiveMediaOverlay,
  ProjectedMediaPin,
  ReliveMediaDisplayMode,
} from '../../src/planner/reliveMedia.ts';
import {
  buildReliveTimeline,
  processReliveTrack,
  sampleReliveTimeline,
  type RawTrackPoint,
} from '../../src/planner/reliveTrackProcessor.ts';
import {
  buildReliveSharePayload,
  createShareableReplayLink,
  loadShareableReplay,
  revokeShareableReplay,
} from '../../src/planner/reliveShareLink.ts';

describe('reliveExporter & reliveShareLink', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('probeExportResolution picks 1080p when supported and downgrades to 720p otherwise', async () => {
    vi.stubGlobal('VideoEncoder', {
      isConfigSupported: vi.fn(async (cfg: VideoEncoderConfig) => ({
        supported: cfg.height <= 1920,
      })),
    });
    const full = await probeExportResolution('9:16', 30);
    expect(full.mode).toBe('webcodecs');
    expect(full.width).toBe(1080);
    expect(full.height).toBe(1920);
    expect(full.downgradedTo720p).toBe(false);

    vi.stubGlobal('VideoEncoder', {
      isConfigSupported: vi.fn(async (cfg: VideoEncoderConfig) => ({
        supported: cfg.height <= 1280,
      })),
    });
    const downgraded = await probeExportResolution('9:16', 30);
    expect(downgraded.mode).toBe('webcodecs');
    expect(downgraded.width).toBe(720);
    expect(downgraded.height).toBe(1280);
    expect(downgraded.downgradedTo720p).toBe(true);
  });

  it('probeExportResolution falls back to mediarecorder when WebCodecs is missing', async () => {
    vi.stubGlobal('VideoEncoder', undefined);
    const fb = await probeExportResolution('16:9', 30);
    expect(fb.mode).toBe('mediarecorder');
    expect(fb.mimeType).toBe('video/webm');
    expect(fb.width).toBe(1280);
    expect(fb.height).toBe(720);
  });

  it('exportMaskedReliveGpx emits valid GPX 1.1 with bounds and multiple trk elements', () => {
    const t0 = Date.UTC(2026, 1, 14, 9, 0, 0);
    const mk = (lonOff: number): RawTrackPoint[] =>
      Array.from({ length: 5 }, (_, i) => ({
        lat: 43.33 + i * 0.001,
        lon: 142.33 + lonOff,
        ele: 500 + i * 20,
        timeMs: t0 + i * 5000,
      }));
    const p1 = processReliveTrack(mk(0), { id: 'a', name: 'Alice', privacyMaskMeters: 0 });
    const p2 = processReliveTrack(mk(0.01), { id: 'b', name: 'Bob', privacyMaskMeters: 0 });
    const xml = exportMaskedReliveGpx('Furano Group', [p1, p2]);
    expect(xml).toContain('<gpx version="1.1"');
    expect(xml).toContain('<bounds ');
    expect(xml).toContain('<name>Alice</name>');
    expect(xml).toContain('<name>Bob</name>');
  });

  it('chunkArrayBuffer splits and reassembles bytes losslessly', () => {
    const src = new Uint8Array(1024 * 1024 + 137);
    for (let i = 0; i < src.length; i++) src[i] = i % 251;
    const chunks = chunkArrayBuffer(src.buffer, 512 * 1024);
    expect(chunks.length).toBe(3);

    const out = new Uint8Array(src.length);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.byteLength;
    }
    expect(out).toEqual(src);
  });

  it('creates, loads, expires, and revokes shareable replay links locally', async () => {
    const payload = buildReliveSharePayload({
      title: 'Niseko Powder Day',
      engineHint: 'three',
      resortId: 'niseko-united',
      rawTracks: [],
      settings: {
        targetDurationSec: 30,
        playbackRate: 2,
        colorMode: 'speed',
        skipLifts: true,
        privacyMaskMeters: 200,
        focusMode: 'self',
      },
      ttlMs: 1000,
    });
    const res = await createShareableReplayLink(payload, {
      uploadEndpoint: '',
      baseUrl: 'https://ski.example.com',
    });
    expect(res.storage).toBe('local');
    expect(res.url).toContain(`/#/replay/${res.shareId}`);

    expect(loadShareableReplay(res.shareId, payload.createdAtMs + 500)?.title).toBe(
      'Niseko Powder Day',
    );
    expect(loadShareableReplay(res.shareId, payload.createdAtMs + 5000)).toBeNull();

    const res2 = await createShareableReplayLink(payload, {
      uploadEndpoint: '',
      baseUrl: 'https://ski.example.com',
    });
    revokeShareableReplay(res2.shareId);
    expect(loadShareableReplay(res2.shareId)).toBeNull();
  });

  it('drawReliveCompositeFrame renders all 4 media display modes in 16:9 and 9:16', () => {
    const t0 = Date.UTC(2026, 1, 14, 9, 0, 0);
    const raw: RawTrackPoint[] = Array.from({ length: 6 }, (_, i) => ({
      lat: 43.33 + i * 0.001,
      lon: 142.33,
      ele: 1200 - i * 40,
      timeMs: t0 + i * 5000,
    }));
    const track = processReliveTrack(raw, { id: 'a', name: 'Alice', privacyMaskMeters: 0 });
    const timeline = buildReliveTimeline([track], { targetDurationSec: 20 });
    const sample = sampleReliveTimeline(timeline, 10)!;

    const fakeGrad = { addColorStop: vi.fn() };
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      fillRect: vi.fn(),
      drawImage: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      arcTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      clip: vi.fn(),
      rect: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      scale: vi.fn(),
      fillText: vi.fn(),
      measureText: vi.fn(() => ({ width: 80 })),
      createLinearGradient: vi.fn(() => fakeGrad),
      createRadialGradient: vi.fn(() => fakeGrad),
      globalAlpha: 1,
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: 'left',
      textBaseline: 'top',
      shadowColor: '',
      shadowBlur: 0,
    } as unknown as CanvasRenderingContext2D;

    const sourceCanvas = { width: 1280, height: 720 } as HTMLCanvasElement;
    const photoImage = { naturalWidth: 800, naturalHeight: 600 } as HTMLImageElement;
    const activeMedia: ActiveMediaOverlay = {
      item: {
        id: 'p1',
        kind: 'photo',
        name: 'summit.jpg',
        url: 'blob:p1',
        mimeType: 'image/jpeg',
        anchorProgress: 0.5,
        trimStartSec: 0,
        trimDurationSec: 2.2,
        caption: 'Summit View',
      },
      opacity: 1,
      localClipTimeSec: 0,
      progress01: 0.5,
      durationSec: 2.2,
      duckBgm: false,
    };
    const projectedPins: ProjectedMediaPin[] = [
      {
        item: activeMedia.item,
        baseX: 0.5,
        baseY: 0.6,
        depth: 0.4,
        visible: true,
        isActive: true,
        activeProgress01: 0.5,
      },
    ];

    const modes: ReliveMediaDisplayMode[] = ['classic', 'spatial', 'pip', 'cinematic'];
    for (const [width, height] of [
      [1280, 720],
      [720, 1280],
    ]) {
      for (const mediaDisplayMode of modes) {
        expect(() =>
          drawReliveCompositeFrame(ctx, {
            width,
            height,
            sourceCanvas,
            sample,
            primaryTrack: track,
            activeMedia,
            mediaDisplayMode,
            projectedPins,
            photoImage,
            photoImagesById: new Map([['p1', photoImage]]),
            title: 'Test Run',
          }),
        ).not.toThrow();
      }
    }
    expect(ctx.createRadialGradient).toHaveBeenCalled();

    // Verify highlight badge, multi-participant leaderboard, MapTiler attribution, and placeholder spatial pin
    const secondTrack = processReliveTrack(raw, {
      id: 'b',
      name: 'Bob',
      color: '#ef4444',
      privacyMaskMeters: 0,
    });
    const highlightSample = {
      ...sample,
      phase: 'highlight' as const,
      activeHighlight: {
        kind: 'max_speed' as const,
        label: 'Max Speed 68 km/h',
        startVideoSec: 8,
        endVideoSec: 12,
        pointIndex: 2,
      },
      participants: [
        sample.primary,
        {
          id: secondTrack.id,
          name: secondTrack.name,
          color: secondTrack.color,
          isSelf: false,
          pointIndex: 3,
          point: { ...secondTrack.points[3], elevationLossM: 180 },
        },
      ],
    };
    expect(() =>
      drawReliveCompositeFrame(ctx, {
        width: 1280,
        height: 720,
        sourceCanvas,
        sample: highlightSample,
        primaryTrack: track,
        mediaDisplayMode: 'spatial',
        projectedPins: [
          {
            ...projectedPins[0],
            item: { ...activeMedia.item, id: 'p-missing', kind: 'video' },
          },
        ],
        photoImagesById: new Map(),
        isMapTilerActive: true,
        colorMode: 'slope',
        title: 'Powder Run',
      }),
    ).not.toThrow();

    // Verify outro summary card with 2x2 ice tiles
    expect(() =>
      drawReliveCompositeFrame(ctx, {
        width: 720,
        height: 1280,
        sourceCanvas,
        sample: { ...sample, phase: 'outro' as const },
        primaryTrack: track,
        isMapTilerActive: true,
        title: 'Season Peak',
      }),
    ).not.toThrow();

    const texts = (ctx.fillText as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[0]));
    expect(texts).toContain('★ Max Speed 68 km/h');
    expect(texts).toContain('© MapTiler © OpenStreetMap');
    expect(texts).toContain('3D Ski Resort');
    expect(texts).toContain('DISTANCE');
    expect(texts).toContain('Season Peak');

    // Verify long CJK caption truncation and zero elevation loss formatting (no "-0")
    const propFillText = vi.fn();
    const propCtx = {
      ...ctx,
      fillText: propFillText,
      measureText: vi.fn((s: string) => ({ width: s.length * 14 })),
    } as unknown as CanvasRenderingContext2D;
    const longCaption = '二世谷安努普利粉雪天堂超級無敵長標題測試文字超越邊界';
    const zeroDropSample = {
      ...sample,
      primary: {
        ...sample.primary,
        point: {
          ...sample.primary.point,
          elevationLossM: -0,
        },
      },
      participants: [
        {
          ...sample.primary,
          point: { ...sample.primary.point, elevationLossM: 0 },
        },
      ],
    };
    for (const mediaDisplayMode of modes) {
      expect(() =>
        drawReliveCompositeFrame(propCtx, {
          width: 720,
          height: 1280,
          sourceCanvas,
          sample: zeroDropSample,
          primaryTrack: {
            ...track,
            stats: { ...track.stats, totalDescentM: 0 },
          },
          activeMedia: {
            ...activeMedia,
            item: { ...activeMedia.item, caption: longCaption },
          },
          mediaDisplayMode,
          projectedPins: [
            {
              ...projectedPins[0],
              item: { ...activeMedia.item, caption: longCaption },
            },
          ],
          photoImage,
          photoImagesById: new Map([['p1', photoImage]]),
          colorMode: 'speed',
          title: longCaption,
        }),
      ).not.toThrow();
    }
    const propTexts = propFillText.mock.calls.map((c) => String(c[0]));
    expect(propTexts.some((t) => t.endsWith('…'))).toBe(true);
    expect(propTexts).not.toContain('-0');
    expect(propTexts).not.toContain('-0 m');
  });
});
