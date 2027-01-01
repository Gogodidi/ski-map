import { describe, expect, it } from 'vitest';
import {
  anchorMediaToTrack,
  clampVideoTrim,
  computeBgmVolume,
  computeMediaFocusWeight,
  findActiveMediaAt,
  parseJpegExif,
  parseMp4CreationTime,
  resolveMediaAnchorCoords,
  type ReliveMediaItem,
} from '../../src/planner/reliveMedia.ts';
import {
  buildReliveTimeline,
  processReliveTrack,
  type RawTrackPoint,
} from '../../src/planner/reliveTrackProcessor.ts';
import {
  createReliveProjectId,
  deleteReliveProject,
  listReliveProjects,
  loadReliveProject,
  saveReliveProject,
} from '../../src/planner/reliveProjectStore.ts';

function buildMinimalJpegWithExif(dateStr: string, latDeg: number, lonDeg: number): ArrayBuffer {
  // Construct a tiny big-endian TIFF/EXIF payload inside JPEG APP1 (0xFFE1)
  const buf = new ArrayBuffer(256);
  const view = new DataView(buf);
  let p = 0;
  // SOI
  view.setUint16(p, 0xffd8, false);
  p += 2;
  // APP1 marker
  view.setUint16(p, 0xffe1, false);
  p += 2;
  const lenPos = p;
  p += 2;
  // "Exif\0\0"
  const exifHdr = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00];
  exifHdr.forEach((b) => view.setUint8(p++, b));
  const tiffStart = p;
  // Big-endian "MM", magic 42, IFD0 offset 8
  view.setUint16(p, 0x4d4d, false);
  p += 2;
  view.setUint16(p, 42, false);
  p += 2;
  view.setUint32(p, 8, false);
  p += 4;

  // IFD0 at tiffStart + 8: 2 entries (ExifIFD 0x8769, GPSIFD 0x8825)
  const exifIfdRel = 8 + 2 + 24 + 4;
  const gpsIfdRel = exifIfdRel + 2 + 12 + 4;
  const dataRel = gpsIfdRel + 2 + 48 + 4;

  view.setUint16(p, 2, false);
  p += 2;
  // ExifIFD pointer
  view.setUint16(p, 0x8769, false);
  view.setUint16(p + 2, 4, false);
  view.setUint32(p + 4, 1, false);
  view.setUint32(p + 8, exifIfdRel, false);
  p += 12;
  // GPSIFD pointer
  view.setUint16(p, 0x8825, false);
  view.setUint16(p + 2, 4, false);
  view.setUint32(p + 4, 1, false);
  view.setUint32(p + 8, gpsIfdRel, false);
  p += 12;
  view.setUint32(p, 0, false); // next IFD

  // ExifIFD: 1 entry DateTimeOriginal (0x9003)
  const dateRel = dataRel;
  const ep = tiffStart + exifIfdRel;
  view.setUint16(ep, 1, false);
  view.setUint16(ep + 2, 0x9003, false);
  view.setUint16(ep + 4, 2, false);
  view.setUint32(ep + 6, 20, false);
  view.setUint32(ep + 10, dateRel, false);
  view.setUint32(ep + 14, 0, false);

  // GPSIFD: 4 entries (LatRef, Lat, LonRef, Lon)
  const latRel = dateRel + 20;
  const lonRel = latRel + 24;
  const gp = tiffStart + gpsIfdRel;
  view.setUint16(gp, 4, false);
  // LatRef = 'N'
  view.setUint16(gp + 2, 0x0001, false);
  view.setUint16(gp + 4, 2, false);
  view.setUint32(gp + 6, 2, false);
  view.setUint8(gp + 10, 0x4e); // 'N'
  // Lat
  view.setUint16(gp + 14, 0x0002, false);
  view.setUint16(gp + 16, 5, false);
  view.setUint32(gp + 18, 3, false);
  view.setUint32(gp + 22, latRel, false);
  // LonRef = 'E'
  view.setUint16(gp + 26, 0x0003, false);
  view.setUint16(gp + 28, 2, false);
  view.setUint32(gp + 30, 2, false);
  view.setUint8(gp + 34, 0x45); // 'E'
  // Lon
  view.setUint16(gp + 38, 0x0004, false);
  view.setUint16(gp + 40, 5, false);
  view.setUint32(gp + 42, 3, false);
  view.setUint32(gp + 46, lonRel, false);

  // Write date string
  for (let i = 0; i < dateStr.length; i++) {
    view.setUint8(tiffStart + dateRel + i, dateStr.charCodeAt(i));
  }
  view.setUint8(tiffStart + dateRel + dateStr.length, 0);

  // Write Lat/Lon rationals (degrees * 1000 / 1000)
  view.setUint32(tiffStart + latRel, Math.round(latDeg * 1000), false);
  view.setUint32(tiffStart + latRel + 4, 1000, false);
  view.setUint32(tiffStart + latRel + 8, 0, false);
  view.setUint32(tiffStart + latRel + 12, 1, false);
  view.setUint32(tiffStart + latRel + 16, 0, false);
  view.setUint32(tiffStart + latRel + 20, 1, false);

  view.setUint32(tiffStart + lonRel, Math.round(lonDeg * 1000), false);
  view.setUint32(tiffStart + lonRel + 4, 1000, false);
  view.setUint32(tiffStart + lonRel + 8, 0, false);
  view.setUint32(tiffStart + lonRel + 12, 1, false);
  view.setUint32(tiffStart + lonRel + 16, 0, false);
  view.setUint32(tiffStart + lonRel + 20, 1, false);

  const app1End = tiffStart + lonRel + 24;
  view.setUint16(lenPos, app1End - lenPos, false);
  view.setUint16(app1End, 0xffd9, false); // EOI
  return buf.slice(0, app1End + 2);
}

function buildMinimalMp4WithMvhd(unixEpochSec: number): ArrayBuffer {
  const sec1904 = unixEpochSec + 2082844800;
  const buf = new ArrayBuffer(44);
  const view = new DataView(buf);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  // moov box (44 bytes)
  view.setUint32(0, 44, false);
  writeStr(4, 'moov');
  // mvhd box (36 bytes)
  view.setUint32(8, 36, false);
  writeStr(12, 'mvhd');
  view.setUint8(16, 0); // version 0
  view.setUint32(20, sec1904, false);
  return buf;
}

describe('reliveMedia & reliveProjectStore', () => {
  it('parses JPEG EXIF DateTimeOriginal and GPS coordinates', () => {
    const buf = buildMinimalJpegWithExif('2026:02:14 10:30:00', 42.867, 140.67);
    const meta = parseJpegExif(buf);
    expect(meta.takenAtMs).toBe(Date.UTC(2026, 1, 14, 10, 30, 0));
    expect(meta.lat).toBeCloseTo(42.867, 3);
    expect(meta.lon).toBeCloseTo(140.67, 3);
  });

  it('parses MP4 mvhd v0 creation time', () => {
    const targetSec = Math.floor(Date.UTC(2026, 1, 14, 11, 0, 0) / 1000);
    const buf = buildMinimalMp4WithMvhd(targetSec);
    expect(parseMp4CreationTime(buf)).toBe(targetSec * 1000);
  });

  it('anchors media by GPS, timestamp interpolation, and even fallback', () => {
    const t0 = Date.UTC(2026, 1, 14, 10, 0, 0);
    const raw: RawTrackPoint[] = Array.from({ length: 11 }, (_, i) => ({
      lat: 42.86 + i * 0.001,
      lon: 140.67,
      ele: 500 + i * 10,
      timeMs: t0 + i * 10000,
    }));
    const track = processReliveTrack(raw, { privacyMaskMeters: 0, stepMeters: 10 });

    const byGps = anchorMediaToTrack({ lat: 42.865, lon: 140.67 }, track, 0, 1);
    expect(byGps.anchorProgress).toBeGreaterThan(0.4);
    expect(byGps.anchorProgress).toBeLessThan(0.6);

    const byTime = anchorMediaToTrack({ takenAtMs: t0 + 25000 }, track, 0, 1);
    expect(byTime.anchorProgress).toBeCloseTo(0.25, 2);

    const byFallback = anchorMediaToTrack({}, track, 1, 3);
    expect(byFallback.anchorProgress).toBeCloseTo(0.5, 2);
  });

  it('clamps video trim to 3-6s and computes BGM ducking', () => {
    expect(clampVideoTrim(1, 1, 12)).toEqual({ trimStartSec: 1, trimDurationSec: 3 });
    expect(clampVideoTrim(10, 9, 12)).toEqual({ trimStartSec: 6, trimDurationSec: 6 });
    expect(clampVideoTrim(0, 5, 2.4).trimDurationSec).toBeCloseTo(2.4, 2);

    expect(computeBgmVolume(0.8, false)).toBeCloseTo(0.8, 3);
    expect(computeBgmVolume(0.8, true)).toBeCloseTo(0.12, 3);
  });

  it('findActiveMediaAt triggers photo dwell and video cutaway with duckBgm', () => {
    const t0 = Date.UTC(2026, 1, 14, 10, 0, 0);
    const raw: RawTrackPoint[] = Array.from({ length: 11 }, (_, i) => ({
      lat: 42.86 + i * 0.001,
      lon: 140.67,
      ele: 500,
      timeMs: t0 + i * 5000,
    }));
    const track = processReliveTrack(raw, { privacyMaskMeters: 0 });
    const timeline = buildReliveTimeline([track], { targetDurationSec: 30 });

    const media: ReliveMediaItem[] = [
      {
        id: 'p1',
        kind: 'photo',
        name: 'shot.jpg',
        url: 'blob:1',
        mimeType: 'image/jpeg',
        anchorProgress: 0.2,
        trimStartSec: 0,
        trimDurationSec: 2.2,
      },
      {
        id: 'v1',
        kind: 'video',
        name: 'clip.mp4',
        url: 'blob:2',
        mimeType: 'video/mp4',
        anchorProgress: 0.6,
        trimStartSec: 2,
        trimDurationSec: 4,
      },
    ];

    const photoStart = timeline.introSec + 0.2 * timeline.followSec;
    const hitPhoto = findActiveMediaAt(media, timeline, photoStart + 0.8);
    expect(hitPhoto?.item.id).toBe('p1');
    expect(hitPhoto?.duckBgm).toBe(false);
    expect(hitPhoto?.progress01).toBeGreaterThan(0.2);
    expect(hitPhoto?.progress01).toBeLessThan(0.6);
    expect(hitPhoto?.durationSec).toBeCloseTo(2.2, 2);

    const videoStart = timeline.introSec + 0.6 * timeline.followSec;
    const hitVideo = findActiveMediaAt(media, timeline, videoStart + 1.5);
    expect(hitVideo?.item.id).toBe('v1');
    expect(hitVideo?.duckBgm).toBe(true);
    expect(hitVideo?.localClipTimeSec).toBeCloseTo(3.5, 2);
    expect(hitVideo?.progress01).toBeCloseTo(1.5 / 4, 2);
    expect(hitVideo?.durationSec).toBeCloseTo(4, 2);

    expect(computeMediaFocusWeight(hitVideo, 'classic')).toBe(0);
    expect(computeMediaFocusWeight(hitVideo, 'pip')).toBe(0);
    expect(computeMediaFocusWeight(hitVideo, 'cinematic')).toBe(hitVideo?.opacity);
    expect(computeMediaFocusWeight(hitVideo, 'spatial')).toBe(hitVideo?.opacity);
    expect(computeMediaFocusWeight(null, 'cinematic')).toBe(0);

    const resolvedFromProg = resolveMediaAnchorCoords(media[0], track);
    expect(resolvedFromProg).not.toBeNull();
    expect(resolvedFromProg!.lat).toBeGreaterThan(42.86);
    const resolvedFromCoords = resolveMediaAnchorCoords(
      { ...media[1], lat: 42.865, lon: 140.67 },
      track,
    );
    expect(resolvedFromCoords?.lat).toBeCloseTo(42.865, 3);
  });

  it('saves, lists, loads, and deletes relive projects', async () => {
    const id = createReliveProjectId('test');
    await saveReliveProject({
      id,
      title: 'Furano Day 1',
      engineHint: 'three',
      resortId: 'furano',
      rawTracks: [],
      mediaItems: [
        {
          id: 'm1',
          kind: 'photo',
          name: 'a.jpg',
          url: 'blob:ephemeral',
          mimeType: 'image/jpeg',
          anchorProgress: 0.3,
          trimStartSec: 0,
          trimDurationSec: 2.2,
        },
      ],
      bgm: null,
      settings: {
        targetDurationSec: 30,
        playbackRate: 2,
        colorMode: 'speed',
        skipLifts: true,
        privacyMaskMeters: 200,
        focusMode: 'self',
        mediaDisplayMode: 'cinematic',
      },
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    });

    const loaded = await loadReliveProject(id);
    expect(loaded?.title).toBe('Furano Day 1');
    expect(loaded?.settings.mediaDisplayMode).toBe('cinematic');
    // Ephemeral blob URLs should be stripped on save
    expect(loaded?.mediaItems[0].url).toBeUndefined();

    const list = await listReliveProjects();
    expect(list.some((p) => p.id === id)).toBe(true);

    await deleteReliveProject(id);
    expect(await loadReliveProject(id)).toBeNull();
  });
});
