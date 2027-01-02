import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  DEFAULT_CAMERA_OFFSETS,
  type ReliveCameraOffsets,
  type ReliveColorMode,
  type ReliveFocusMode,
  type ReliveFrameSample,
  type ReliveParticipantTrack,
} from '../../planner/reliveTrackProcessor.ts';
import {
  computeBgmVolume,
  DEFAULT_MEDIA_DISPLAY_MODE,
  type ActiveMediaOverlay,
  type ProjectedMediaPin,
  type ReliveBgmTrack,
  type ReliveMediaDisplayMode,
  type ReliveMediaItem,
} from '../../planner/reliveMedia.ts';
import type { ReliveProjectRecord } from '../../planner/reliveProjectStore.ts';
import type { ReliveAspectRatio } from '../../planner/reliveExporter.ts';
import './reliveReplay.css';

export interface ReliveReplayLabels {
  title: string;
  close: string;
  engineThree: string;
  engineMapLibre: string;
  elevation: string;
  speed: string;
  distance: string;
  drop: string;
  maxSpeed: string;
  maxEle: string;
  runs: string;
  skipLifts: string;
  colorSpeed: string;
  colorSlope: string;
  privacyMask: string;
  focusSelf: string;
  focusOverview: string;
  importGpx: string;
  introBadge: string;
  outroBadge: string;
  turnsEstimated: string;
  highlightBadge: string;
  summaryTitle: string;
  mediaBtn: string;
  addMedia: string;
  addBgm: string;
  clearBgm: string;
  bgmVolume: string;
  saveProject: string;
  savedProjects: string;
  noSavedProjects: string;
  projectSavedToast: string;
  anchorPos: string;
  trimStart: string;
  trimDur: string;
  cutawayBadge: string;
  photoBadge: string;
  deleteItem: string;
  loadProject: string;
  exportMp4: string;
  exporting: string;
  cancelExport: string;
  includeGpx: string;
  exportDoneToast: string;
  exportDowngradedToast: string;
  exportErrorToast: string;
  shareLink: string;
  shareCopiedToast: string;
  zoomIn: string;
  zoomOut: string;
  resetView: string;
  dragHint: string;
  cinematicOn: string;
  cinematicOff: string;
  mediaModeLabel?: string;
  mediaModeClassic?: string;
  mediaModeSpatial?: string;
  mediaModePip?: string;
  mediaModeCinematic?: string;
}

export interface ReliveReplayOverlayProps {
  labels: ReliveReplayLabels;
  engine: 'three' | 'maplibre';
  coveragePct?: number;
  participants: ReadonlyArray<ReliveParticipantTrack>;
  sample: ReliveFrameSample | null;
  playing: boolean;
  totalSec: number;
  elapsedSec: number;
  targetDurationSec: number | null;
  playbackRate: number;
  colorMode: ReliveColorMode;
  skipLifts: boolean;
  privacyMaskMeters: number;
  focusMode: ReliveFocusMode;
  focusParticipantId?: string;
  mediaItems?: ReadonlyArray<ReliveMediaItem>;
  activeMedia?: ActiveMediaOverlay | null;
  mediaDisplayMode?: ReliveMediaDisplayMode;
  onMediaDisplayModeChange?: (mode: ReliveMediaDisplayMode) => void;
  projectedMediaPins?: ReadonlyArray<ProjectedMediaPin>;
  onSeekMediaItem?: (item: ReliveMediaItem) => void;
  bgm?: ReliveBgmTrack | null;
  savedProjects?: ReadonlyArray<ReliveProjectRecord>;
  onImportMediaFiles?: (files: FileList) => void;
  onUpdateMediaItem?: (id: string, patch: Partial<ReliveMediaItem>) => void;
  onMoveMediaItem?: (id: string, dir: -1 | 1) => void;
  onDeleteMediaItem?: (id: string) => void;
  onSelectBgmFile?: (file: File) => void;
  onClearBgm?: () => void;
  onBgmVolumeChange?: (vol: number) => void;
  onSaveProject?: () => void;
  onLoadProject?: (record: ReliveProjectRecord) => void;
  onDeleteProject?: (id: string) => void;
  exporting?: boolean;
  exportProgress?: number;
  exportAspect?: ReliveAspectRatio;
  includeGpxInExport?: boolean;
  onExportAspectChange?: (aspect: ReliveAspectRatio) => void;
  onIncludeGpxChange?: (include: boolean) => void;
  onExportVideo?: () => void;
  onCancelExport?: () => void;
  onShareLink?: () => void;
  cameraOffsets?: ReliveCameraOffsets;
  onCameraOffsetsChange?: (next: ReliveCameraOffsets) => void;
  onResetCamera?: () => void;
  cinematicCamera?: boolean;
  onCinematicCameraChange?: (enabled: boolean) => void;
  onTogglePlay: () => void;
  onSeek: (sec: number) => void;
  onTargetDurationChange: (sec: number | null) => void;
  onPlaybackRateChange: (rate: number) => void;
  onColorModeChange: (mode: ReliveColorMode) => void;
  onSkipLiftsChange: (skip: boolean) => void;
  onPrivacyMaskChange: (meters: number) => void;
  onFocusChange: (mode: ReliveFocusMode, participantId?: string) => void;
  onImportGpxFile?: (file: File) => void;
  onClose: () => void;
}

type ReliveIconName =
  | 'play'
  | 'pause'
  | 'close'
  | 'video'
  | 'compass'
  | 'minus'
  | 'plus'
  | 'reset'
  | 'fastForward'
  | 'media'
  | 'upload'
  | 'download'
  | 'link'
  | 'check'
  | 'music'
  | 'chevronUp'
  | 'chevronDown'
  | 'trash';

function ReliveIcon({
  name,
  size = 15,
  className,
}: {
  name: ReliveIconName;
  size?: number;
  className?: string;
}) {
  if (name === 'play') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
        className={className}
      >
        <path d="M8 5.5v13l10.5-6.5L8 5.5z" />
      </svg>
    );
  }
  if (name === 'pause') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
        className={className}
      >
        <rect x="6.5" y="5" width="4" height="14" rx="1.2" />
        <rect x="13.5" y="5" width="4" height="14" rx="1.2" />
      </svg>
    );
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {name === 'close' && <path d="M18 6 6 18M6 6l12 12" />}
      {name === 'video' && (
        <>
          <rect x="3" y="6" width="13" height="12" rx="2.5" />
          <path d="m16 10 5-3v10l-5-3z" />
        </>
      )}
      {name === 'compass' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="m16 8-2.5 5.5L8 16l2.5-5.5z" />
        </>
      )}
      {name === 'minus' && <path d="M5 12h14" />}
      {name === 'plus' && <path d="M12 5v14M5 12h14" />}
      {name === 'reset' && (
        <>
          <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
          <path d="M3 3v5h5" />
        </>
      )}
      {name === 'fastForward' && (
        <>
          <path d="m5 6 7 6-7 6z" />
          <path d="m13 6 7 6-7 6z" />
        </>
      )}
      {name === 'media' && (
        <>
          <rect x="3" y="4" width="18" height="16" rx="2.5" />
          <circle cx="8.5" cy="9.5" r="1.5" />
          <path d="m21 15-4.5-4.5L7 20" />
        </>
      )}
      {name === 'upload' && (
        <>
          <path d="M12 15V4" />
          <path d="m7.5 8.5 4.5-4.5 4.5 4.5" />
          <path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" />
        </>
      )}
      {name === 'download' && (
        <>
          <path d="M12 4v11" />
          <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
          <path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" />
        </>
      )}
      {name === 'link' && (
        <>
          <path d="m9.5 14.5 5-5" />
          <path d="M11 7.5 13.5 5a3.5 3.5 0 0 1 5 5L16 12.5" />
          <path d="M13 16.5 10.5 19a3.5 3.5 0 0 1-5-5L8 11.5" />
        </>
      )}
      {name === 'check' && <path d="m5 12.5 4.5 4.5L19 7.5" />}
      {name === 'music' && (
        <>
          <path d="M9 18V6l11-2v12" />
          <circle cx="6.5" cy="18" r="2.5" />
          <circle cx="17.5" cy="16" r="2.5" />
        </>
      )}
      {name === 'chevronUp' && <path d="m6 15 6-6 6 6" />}
      {name === 'chevronDown' && <path d="m6 9 6 6 6-6" />}
      {name === 'trash' && (
        <>
          <path d="M4 7h16" />
          <path d="M9 7V4h6v3" />
          <path d="M7 7l1 13h8l1-13" />
        </>
      )}
    </svg>
  );
}

function fmtSec(sec: number): string {
  const s = Math.max(0, Math.round(Number.isFinite(sec) ? sec : 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function fmtDropMeters(lossM: number): string {
  const v = Math.max(0, Math.round(Number.isFinite(lossM) ? lossM : 0));
  return v > 0 ? `-${v}` : '0';
}

export function ReliveReplayOverlay({
  labels,
  engine: _engine,
  coveragePct: _coveragePct,
  participants,
  sample,
  playing,
  totalSec,
  elapsedSec,
  targetDurationSec,
  playbackRate,
  colorMode,
  skipLifts,
  privacyMaskMeters,
  focusMode,
  focusParticipantId,
  mediaItems = [],
  activeMedia = null,
  mediaDisplayMode = DEFAULT_MEDIA_DISPLAY_MODE,
  onMediaDisplayModeChange,
  projectedMediaPins = [],
  onSeekMediaItem,
  bgm = null,
  savedProjects = [],
  onImportMediaFiles,
  onUpdateMediaItem,
  onMoveMediaItem,
  onDeleteMediaItem,
  onSelectBgmFile,
  onClearBgm,
  onBgmVolumeChange,
  onSaveProject,
  onLoadProject,
  onDeleteProject,
  exporting = false,
  exportProgress = 0,
  exportAspect = '9:16',
  includeGpxInExport = true,
  onExportAspectChange,
  onIncludeGpxChange,
  onExportVideo,
  onCancelExport,
  onShareLink,
  cameraOffsets = DEFAULT_CAMERA_OFFSETS,
  onCameraOffsetsChange,
  onResetCamera,
  cinematicCamera = true,
  onCinematicCameraChange,
  onTogglePlay,
  onSeek,
  onTargetDurationChange,
  onPlaybackRateChange,
  onColorModeChange,
  onSkipLiftsChange,
  onPrivacyMaskChange,
  onFocusChange,
  onImportGpxFile,
  onClose,
}: ReliveReplayOverlayProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const bgmInputRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const gestureLayerRef = useRef<HTMLDivElement | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerOpenRef = useRef(drawerOpen);
  drawerOpenRef.current = drawerOpen;
  const exportingRef = useRef(exporting);
  exportingRef.current = exporting;
  const onCancelExportRef = useRef(onCancelExport);
  onCancelExportRef.current = onCancelExport;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dragRef = useRef<{ x: number; y: number; start: ReliveCameraOffsets } | null>(null);
  const pinchRef = useRef<{ dist: number; startZoom: number } | null>(null);
  const offsetsRef = useRef(cameraOffsets);
  offsetsRef.current = cameraOffsets;

  const updateOffsets = (patch: Partial<ReliveCameraOffsets>) => {
    if (!onCameraOffsetsChange) return;
    const cur = offsetsRef.current;
    onCameraOffsetsChange({
      zoomOffset: Math.max(-12, Math.min(3, patch.zoomOffset ?? cur.zoomOffset)),
      pitchOffsetDeg: Math.max(-35, Math.min(30, patch.pitchOffsetDeg ?? cur.pitchOffsetDeg)),
      bearingOffsetDeg: patch.bearingOffsetDeg ?? cur.bearingOffsetDeg,
    });
  };
  const updateOffsetsRef = useRef(updateOffsets);
  updateOffsetsRef.current = updateOffsets;

  const handleClose = () => {
    if (exportingRef.current) {
      onCancelExportRef.current?.();
    }
    onCloseRef.current();
  };

  const hasCamOffset =
    Math.abs(cameraOffsets.zoomOffset) > 0.02 ||
    Math.abs(cameraOffsets.pitchOffsetDeg) > 0.5 ||
    Math.abs(cameraOffsets.bearingOffsetDeg) > 0.5;

  const primaryTrack = participants.find((p) => p.isSelf) ?? participants[0];
  const pt = sample?.primary.point;
  const stats = primaryTrack?.stats;
  const safeTotal = Number.isFinite(totalSec) && totalSec > 0 ? totalSec : 0;
  const safeElapsed = Number.isFinite(elapsedSec)
    ? Math.min(safeTotal, Math.max(0, elapsedSec))
    : 0;
  const progressRatio =
    safeTotal > 0 ? Math.min(1, Math.max(0, safeElapsed / safeTotal)) : 0;

  // Hide host page panels/pills while Relive overlay is mounted, and handle tiered Escape
  useEffect(() => {
    document.documentElement.dataset.reliveActive = '1';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (drawerOpenRef.current) {
          setDrawerOpen(false);
          return;
        }
        if (exportingRef.current) {
          onCancelExportRef.current?.();
        }
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      delete document.documentElement.dataset.reliveActive;
    };
  }, []);

  // Attach non-passive wheel listener so preventDefault() works without console warnings
  useEffect(() => {
    const el = gestureLayerRef.current;
    if (!el || !onCameraOffsetsChange) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      updateOffsetsRef.current({
        zoomOffset: offsetsRef.current.zoomOffset + (e.deltaY < 0 ? 0.25 : -0.25),
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
    };
  }, [onCameraOffsetsChange]);

  // Sync optional user BGM playback + auto-ducking during video Cutaway
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !bgm?.url) return;
    el.volume = computeBgmVolume(bgm.volume, activeMedia?.duckBgm ?? false);
    if (playing) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [bgm, playing, activeMedia?.duckBgm]);

  // Sync Cutaway / Spatial / PiP / Cinematic video playback offset
  useEffect(() => {
    const el = videoRef.current;
    if (!el || activeMedia?.item.kind !== 'video') return;
    if (Math.abs(el.currentTime - activeMedia.localClipTimeSec) > 0.45) {
      try {
        el.currentTime = activeMedia.localClipTimeSec;
      } catch {
        // Ignore seek errors before metadata loads
      }
    }
    if (playing) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [activeMedia, playing, mediaDisplayMode]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onImportGpxFile) {
      onImportGpxFile(file);
    }
    e.target.value = '';
  };

  const handleMediaChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0 && onImportMediaFiles) {
      onImportMediaFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleBgmChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onSelectBgmFile) {
      onSelectBgmFile(file);
    }
    e.target.value = '';
  };

  return (
    <div className="relive-overlay" role="region" aria-label={labels.title}>
      {/* Interactive orbit/pitch/zoom gesture surface behind HUD & controls */}
      {onCameraOffsetsChange && (
        <div
          ref={gestureLayerRef}
          className="relive-gesture-layer"
          title={labels.dragHint}
          onPointerDown={(e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            if (e.pointerType === 'touch' && !e.isPrimary) return;
            if (pinchRef.current !== null) return;
            try {
              e.currentTarget.setPointerCapture?.(e.pointerId);
            } catch {
              // Ignore invalid/inactive pointer capture errors (synthetic events, interrupted touch)
            }
            dragRef.current = { x: e.clientX, y: e.clientY, start: { ...offsetsRef.current } };
          }}
          onPointerMove={(e) => {
            if (!dragRef.current || pinchRef.current) return;
            const dx = e.clientX - dragRef.current.x;
            const dy = e.clientY - dragRef.current.y;
            updateOffsets({
              bearingOffsetDeg: dragRef.current.start.bearingOffsetDeg - dx * 0.35,
              pitchOffsetDeg: dragRef.current.start.pitchOffsetDeg + dy * 0.2,
            });
          }}
          onPointerUp={() => {
            dragRef.current = null;
          }}
          onPointerCancel={() => {
            dragRef.current = null;
          }}
          onTouchStart={(e) => {
            if (e.touches.length === 2) {
              dragRef.current = null;
              const dx = e.touches[0].clientX - e.touches[1].clientX;
              const dy = e.touches[0].clientY - e.touches[1].clientY;
              pinchRef.current = {
                dist: Math.hypot(dx, dy),
                startZoom: offsetsRef.current.zoomOffset,
              };
            }
          }}
          onTouchMove={(e) => {
            if (e.touches.length === 2 && pinchRef.current) {
              const dx = e.touches[0].clientX - e.touches[1].clientX;
              const dy = e.touches[0].clientY - e.touches[1].clientY;
              const dist = Math.hypot(dx, dy);
              const deltaZoom = (dist - pinchRef.current.dist) / 140;
              updateOffsets({ zoomOffset: pinchRef.current.startZoom + deltaZoom });
            }
          }}
          onTouchEnd={(e) => {
            if (e.touches.length < 2) {
              pinchRef.current = null;
            }
          }}
          onTouchCancel={() => {
            pinchRef.current = null;
            dragRef.current = null;
          }}
        />
      )}

      {bgm?.url && <audio ref={audioRef} src={bgm.url} loop preload="auto" />}

      {/* Mode 1: Classic — Full-screen Video Cutaway Overlay */}
      {mediaDisplayMode === 'classic' &&
        activeMedia?.item.kind === 'video' &&
        activeMedia.item.url && (
          <div className="relive-cutaway-wrap" style={{ opacity: activeMedia.opacity }}>
            <video
              ref={videoRef}
              src={activeMedia.item.url}
              className="relive-cutaway-video"
              playsInline
              onLoadedMetadata={(e) => {
                const dur = e.currentTarget.duration;
                if (Number.isFinite(dur) && dur > 0 && onUpdateMediaItem) {
                  onUpdateMediaItem(activeMedia.item.id, { mediaDurationSec: dur });
                }
              }}
            />
            <span className="relive-cutaway-tag">
              <ReliveIcon name="video" size={13} />
              <span>{labels.cutawayBadge}</span>
            </span>
          </div>
        )}

      {/* Mode 1: Classic — Polaroid Photo Card Overlay */}
      {mediaDisplayMode === 'classic' &&
        activeMedia?.item.kind === 'photo' &&
        activeMedia.item.url && (
          <div className="relive-polaroid-card" style={{ opacity: activeMedia.opacity }}>
            <img
              src={activeMedia.item.url}
              alt={activeMedia.item.caption || activeMedia.item.name}
              className="relive-polaroid-img"
            />
            <div className="relive-polaroid-caption">
              {activeMedia.item.caption || activeMedia.item.name}
            </div>
          </div>
        )}

      {/* Mode 2: 3D Spatial Pins */}
      {mediaDisplayMode === 'spatial' && projectedMediaPins.length > 0 && (
        <div className="relive-spatial-layer">
          {[...projectedMediaPins]
            .filter((p) => p.visible)
            .sort((a, b) => b.depth - a.depth)
            .map((pin) => {
              const isVideo = pin.item.kind === 'video';
              const isActive = pin.isActive;
              const isActiveVideo =
                isActive && isVideo && activeMedia?.item.id === pin.item.id && Boolean(pin.item.url);
              return (
                <div
                  key={pin.item.id}
                  className={`relive-spatial-pin ${isActive ? 'is-active' : ''} ${isVideo ? 'is-video' : 'is-photo'}`}
                  style={{
                    left: `${pin.baseX * 100}%`,
                    top: `${pin.baseY * 100}%`,
                    zIndex: isActive ? 36 : Math.max(1, Math.round((1 - pin.depth) * 20)),
                  }}
                >
                  <button
                    type="button"
                    className={`relive-spatial-frame ${isActive ? 'is-active' : ''} ${isVideo ? 'is-video' : 'is-photo'}`}
                    onClick={() => onSeekMediaItem?.(pin.item)}
                    title={pin.item.caption || pin.item.name}
                  >
                    {isActiveVideo ? (
                      <video
                        ref={videoRef}
                        src={pin.item.url}
                        className="relive-spatial-media"
                        playsInline
                        onLoadedMetadata={(e) => {
                          const dur = e.currentTarget.duration;
                          if (Number.isFinite(dur) && dur > 0 && onUpdateMediaItem) {
                            onUpdateMediaItem(pin.item.id, { mediaDurationSec: dur });
                          }
                        }}
                      />
                    ) : !isVideo && pin.item.url ? (
                      <img
                        src={pin.item.url}
                        alt={pin.item.caption || pin.item.name}
                        className="relive-spatial-media"
                      />
                    ) : (
                      <span className="relive-spatial-placeholder">
                        <ReliveIcon name={isVideo ? 'video' : 'media'} size={18} />
                      </span>
                    )}
                    {isActive && (
                      <span className="relive-spatial-caption">
                        {pin.item.caption || pin.item.name}
                      </span>
                    )}
                    {isActive && isVideo && (
                      <span className="relive-media-progress">
                        <span
                          className="relive-media-progress-fill is-video"
                          style={{ width: `${Math.round(pin.activeProgress01 * 100)}%` }}
                        />
                      </span>
                    )}
                  </button>
                  <div className="relive-spatial-stem" />
                  <div className={`relive-spatial-dot ${isVideo ? 'is-video' : 'is-photo'}`} />
                </div>
              );
            })}
        </div>
      )}

      {/* Mode 3: PiP + Live Track Sync (bottom-right floating card) */}
      {mediaDisplayMode === 'pip' && activeMedia && activeMedia.item.url && (
        <div
          className="relive-pip-card"
          style={{
            opacity: activeMedia.opacity,
            transform: `translateY(${(1 - activeMedia.opacity) * 14}px) scale(${0.95 + activeMedia.opacity * 0.05})`,
          }}
        >
          <div className="relive-pip-media-wrap">
            {activeMedia.item.kind === 'video' ? (
              <video
                ref={videoRef}
                src={activeMedia.item.url}
                className="relive-pip-media"
                playsInline
                onLoadedMetadata={(e) => {
                  const dur = e.currentTarget.duration;
                  if (Number.isFinite(dur) && dur > 0 && onUpdateMediaItem) {
                    onUpdateMediaItem(activeMedia.item.id, { mediaDurationSec: dur });
                  }
                }}
              />
            ) : (
              <img
                src={activeMedia.item.url}
                alt={activeMedia.item.caption || activeMedia.item.name}
                className="relive-pip-media"
              />
            )}
            <span className="relive-pip-tag">
              <ReliveIcon name={activeMedia.item.kind === 'video' ? 'video' : 'media'} size={12} />
              <span>{activeMedia.item.kind === 'video' ? labels.cutawayBadge : labels.photoBadge}</span>
            </span>
            <div className="relive-pip-meta">
              <span className="relive-pip-title">
                {activeMedia.item.caption || activeMedia.item.name}
              </span>
              {pt && <span className="relive-pip-speed">{Math.round(pt.speedKmh)} km/h</span>}
            </div>
            {activeMedia.item.kind === 'video' && (
              <span className="relive-media-progress">
                <span
                  className="relive-media-progress-fill is-video"
                  style={{ width: `${Math.round(activeMedia.progress01 * 100)}%` }}
                />
              </span>
            )}
          </div>
        </div>
      )}

      {/* Mode 4: Cinematic Focus (vignette + frosted glass card + Ken Burns) */}
      {mediaDisplayMode === 'cinematic' && activeMedia && activeMedia.item.url && (
        <>
          <div className="relive-cine-vignette" style={{ opacity: activeMedia.opacity }} />
          <div
            className="relive-cine-card"
            style={{
              opacity: activeMedia.opacity,
              transform: `translateY(${(1 - activeMedia.opacity) * 18}px) scale(${0.96 + activeMedia.opacity * 0.04})`,
            }}
          >
            <div className="relive-cine-media-wrap">
              {activeMedia.item.kind === 'video' ? (
                <video
                  ref={videoRef}
                  src={activeMedia.item.url}
                  className="relive-cine-media"
                  playsInline
                  onLoadedMetadata={(e) => {
                    const dur = e.currentTarget.duration;
                    if (Number.isFinite(dur) && dur > 0 && onUpdateMediaItem) {
                      onUpdateMediaItem(activeMedia.item.id, { mediaDurationSec: dur });
                    }
                  }}
                />
              ) : (
                <img
                  src={activeMedia.item.url}
                  alt={activeMedia.item.caption || activeMedia.item.name}
                  className="relive-cine-media"
                  style={{
                    transform: `scale(${(1 + activeMedia.progress01 * 0.08).toFixed(3)})`,
                  }}
                />
              )}
              <span className="relive-cine-tag">
                <ReliveIcon name={activeMedia.item.kind === 'video' ? 'video' : 'media'} size={12} />
                <span>{activeMedia.item.kind === 'video' ? labels.cutawayBadge : labels.photoBadge}</span>
              </span>
            </div>
            <div className="relive-cine-info">
              <div className="relive-cine-text">
                <div className="relive-cine-title">
                  {activeMedia.item.caption || activeMedia.item.name}
                </div>
              </div>
              {pt && (
                <div className="relive-cine-telemetry">
                  <div>{Math.round(pt.ele)} m</div>
                  <div>{pt.speedKmh.toFixed(1)} km/h</div>
                </div>
              )}
            </div>
            {activeMedia.item.kind === 'video' && (
              <span className="relive-media-progress">
                <span
                  className="relive-media-progress-fill is-cine"
                  style={{ width: `${Math.round(activeMedia.progress01 * 100)}%` }}
                />
              </span>
            )}
          </div>
        </>
      )}

      {/* Zone 1: Floating Top Bar */}
      <div className="relive-top-bar">
        <div className="relive-hud-card">
          <div className="relive-metrics-strip">
            <div className="relive-metric">
              <span className="relive-metric-val">
                {pt ? (
                  <>
                    {Math.round(pt.ele)}
                    <small className="relive-metric-unit">m</small>
                  </>
                ) : (
                  '—'
                )}
              </span>
              <span className="relive-metric-lbl">{labels.elevation}</span>
            </div>
            <span className="relive-metric-sep" aria-hidden="true" />
            <div className="relive-metric">
              <span className="relive-metric-val">
                {pt ? (
                  <>
                    {pt.speedKmh.toFixed(1)}
                    <small className="relive-metric-unit">km/h</small>
                  </>
                ) : (
                  '—'
                )}
              </span>
              <span className="relive-metric-lbl">{labels.speed}</span>
            </div>
            <span className="relive-metric-sep" aria-hidden="true" />
            <div className="relive-metric">
              <span className="relive-metric-val">
                {pt ? (
                  <>
                    {(pt.distM / 1000).toFixed(2)}
                    <small className="relive-metric-unit">km</small>
                  </>
                ) : (
                  '—'
                )}
              </span>
              <span className="relive-metric-lbl">{labels.distance}</span>
            </div>
            <span className="relive-metric-sep" aria-hidden="true" />
            <div className="relive-metric">
              <span className="relive-metric-val">
                {pt ? (
                  <>
                    {fmtDropMeters(pt.elevationLossM)}
                    <small className="relive-metric-unit">m</small>
                  </>
                ) : (
                  '—'
                )}
              </span>
              <span className="relive-metric-lbl">{labels.drop}</span>
            </div>
          </div>

          {(sample?.phase === 'intro' ||
            (sample?.phase === 'highlight' && sample.activeHighlight) ||
            sample?.phase === 'outro') && (
            <div className="relive-badge-row">
              {sample?.phase === 'intro' && (
                <span className="relive-badge">{labels.introBadge}</span>
              )}
              {sample?.phase === 'highlight' && sample.activeHighlight && (
                <span className="relive-badge is-highlight">
                  ★ {sample.activeHighlight.label || labels.highlightBadge}
                </span>
              )}
              {sample?.phase === 'outro' && (
                <span className="relive-badge">{labels.outroBadge}</span>
              )}
            </div>
          )}

          {participants.some((p) => p.turnsEstimated) && <span className="relive-note">{labels.turnsEstimated}</span>}

          <button
            type="button"
            className="relive-legend"
            aria-label={colorMode === 'speed' ? labels.colorSpeed : labels.colorSlope}
            title={colorMode === 'speed' ? labels.colorSlope : labels.colorSpeed}
            onClick={() => onColorModeChange(colorMode === 'speed' ? 'slope' : 'speed')}
          >
            <span className="relive-legend-mode">
              {colorMode === 'speed' ? labels.colorSpeed : labels.colorSlope}
            </span>
            <span className="relive-legend-tick">{colorMode === 'speed' ? '0' : '0°'}</span>
            <span className={`relive-legend-bar ${colorMode === 'speed' ? 'is-speed' : 'is-slope'}`} />
            <span className="relive-legend-tick">{colorMode === 'speed' ? '65+ km/h' : '32°+'}</span>
          </button>
        </div>

        <div className="relive-top-actions">
          {onCinematicCameraChange && (
            <button
              type="button"
              className={`relive-top-pill ${cinematicCamera ? 'is-active' : ''}`}
              aria-pressed={cinematicCamera}
              onClick={() => onCinematicCameraChange(!cinematicCamera)}
            >
              <ReliveIcon name={cinematicCamera ? 'video' : 'compass'} size={15} />
              <span>{cinematicCamera ? labels.cinematicOn : labels.cinematicOff}</span>
            </button>
          )}

          {onCameraOffsetsChange && (
            <div className="relive-cam-capsule" role="group" aria-label={labels.resetView}>
              <button
                type="button"
                className="relive-cam-btn"
                aria-label={labels.zoomOut}
                title={labels.zoomOut}
                onClick={() => updateOffsets({ zoomOffset: cameraOffsets.zoomOffset - 0.5 })}
              >
                <ReliveIcon name="minus" size={15} />
              </button>
              <span className="relive-cam-sep" aria-hidden="true" />
              <button
                type="button"
                className="relive-cam-btn"
                aria-label={labels.zoomIn}
                title={labels.zoomIn}
                onClick={() => updateOffsets({ zoomOffset: cameraOffsets.zoomOffset + 0.5 })}
              >
                <ReliveIcon name="plus" size={15} />
              </button>
              <span className="relive-cam-sep" aria-hidden="true" />
              <button
                type="button"
                className={`relive-cam-btn is-reset ${hasCamOffset ? 'is-active' : ''}`}
                aria-label={labels.resetView}
                title={labels.resetView}
                onClick={() => {
                  if (onResetCamera) {
                    onResetCamera();
                  } else {
                    onCameraOffsetsChange({ ...DEFAULT_CAMERA_OFFSETS });
                  }
                }}
              >
                <ReliveIcon name="reset" size={14} />
                <span className="relive-hide-xs">{labels.resetView}</span>
              </button>
            </div>
          )}

          <button
            type="button"
            className="relive-close-pill"
            aria-label={labels.close}
            title={labels.close}
            onClick={handleClose}
          >
            <ReliveIcon name="close" size={15} />
            <span>{labels.close}</span>
          </button>
        </div>
      </div>

      {/* Outro Summary Card */}
      {sample?.phase === 'outro' && stats && (
        <div className="relive-outro-card">
          <h3 className="relive-outro-title">{labels.summaryTitle}</h3>
          <div className="relive-outro-grid">
            <div className="relive-outro-stat">
              <div className="relive-outro-val">
                {(stats.totalDistanceM / 1000).toFixed(2)}
                <small className="relive-metric-unit">km</small>
              </div>
              <div className="relive-metric-lbl">{labels.distance}</div>
            </div>
            <div className="relive-outro-stat">
              <div className="relive-outro-val">
                {fmtDropMeters(stats.totalDescentM)}
                <small className="relive-metric-unit">m</small>
              </div>
              <div className="relive-metric-lbl">{labels.drop}</div>
            </div>
            <div className="relive-outro-stat">
              <div className="relive-outro-val">
                {stats.maxSpeedKmh.toFixed(1)}
                <small className="relive-metric-unit">km/h</small>
              </div>
              <div className="relive-metric-lbl">{labels.maxSpeed}</div>
            </div>
            <div className="relive-outro-stat">
              <div className="relive-outro-val">
                {stats.runCount > 0 ? (
                  stats.runCount
                ) : (
                  <>
                    {Math.round(stats.maxEleM)}
                    <small className="relive-metric-unit">m</small>
                  </>
                )}
              </div>
              <div className="relive-metric-lbl">
                {stats.runCount > 0 ? labels.runs : labels.maxEle}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Zone 2: Centered Bottom Cinema Dock */}
      <div className="relive-bottom-stack">
        {drawerOpen && (
          <div className="relive-media-drawer">
            <div className="relive-media-actions">
              {onImportMediaFiles && (
                <>
                  <input
                    ref={mediaInputRef}
                    type="file"
                    multiple
                    accept="image/*,video/*"
                    style={{ display: 'none' }}
                    onChange={handleMediaChange}
                  />
                  <button
                    type="button"
                    className="relive-pill-btn is-sm"
                    onClick={() => mediaInputRef.current?.click()}
                  >
                    <ReliveIcon name="media" size={14} />
                    <span>{labels.addMedia}</span>
                  </button>
                </>
              )}
              {onSelectBgmFile && (
                <>
                  <input
                    ref={bgmInputRef}
                    type="file"
                    accept="audio/mpeg,audio/mp4,audio/x-m4a,.mp3,.m4a"
                    style={{ display: 'none' }}
                    onChange={handleBgmChange}
                  />
                  <button
                    type="button"
                    className={`relive-pill-btn is-sm ${bgm ? 'is-active' : ''}`}
                    onClick={() => bgmInputRef.current?.click()}
                  >
                    <ReliveIcon name="music" size={14} />
                    <span className="relive-btn-truncate">{bgm ? bgm.name : labels.addBgm}</span>
                  </button>
                </>
              )}
              {bgm && onBgmVolumeChange && (
                <div className="relive-volume-wrap">
                  <span className="relive-drawer-label">{labels.bgmVolume}</span>
                  <input
                    type="range"
                    className="relive-mini-range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={bgm.volume}
                    onChange={(e) => onBgmVolumeChange(Number(e.target.value))}
                  />
                </div>
              )}
              {bgm && onClearBgm && (
                <button type="button" className="relive-pill-btn is-sm is-danger-ghost" onClick={onClearBgm}>
                  {labels.clearBgm}
                </button>
              )}
              {onSaveProject && (
                <button
                  type="button"
                  className="relive-pill-btn is-sm is-primary relive-ml-auto"
                  onClick={onSaveProject}
                >
                  {labels.saveProject}
                </button>
              )}
            </div>

            {onMediaDisplayModeChange && (
              <div className="relive-drawer-row">
                <span className="relive-drawer-label">{labels.mediaModeLabel ?? 'Media Style'}</span>
                <div className="relive-seg-group is-wrap">
                  {(
                    [
                      ['classic', labels.mediaModeClassic ?? 'Polaroid + Full'],
                      ['spatial', labels.mediaModeSpatial ?? '3D Spatial Pins'],
                      ['pip', labels.mediaModePip ?? 'PiP Sync'],
                      ['cinematic', labels.mediaModeCinematic ?? 'Cinematic Focus'],
                    ] as const
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      className={`relive-seg-btn ${mediaDisplayMode === m ? 'is-active' : ''}`}
                      onClick={() => onMediaDisplayModeChange(m)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {mediaItems.map((item, idx) => (
              <div key={item.id} className="relive-media-item">
                <div className="relive-media-item-head">
                  <ReliveIcon
                    name={item.kind === 'video' ? 'video' : 'media'}
                    size={14}
                    className="relive-item-icon"
                  />
                  <span className="relive-media-name">{item.name}</span>
                  <span className="relive-badge is-sm">
                    {item.kind === 'video' ? labels.cutawayBadge : labels.photoBadge}
                  </span>
                  {onMoveMediaItem && (
                    <>
                      <button
                        type="button"
                        className="relive-icon-square"
                        aria-label="Move up"
                        disabled={idx === 0}
                        onClick={() => onMoveMediaItem(item.id, -1)}
                      >
                        <ReliveIcon name="chevronUp" size={13} />
                      </button>
                      <button
                        type="button"
                        className="relive-icon-square"
                        aria-label="Move down"
                        disabled={idx === mediaItems.length - 1}
                        onClick={() => onMoveMediaItem(item.id, 1)}
                      >
                        <ReliveIcon name="chevronDown" size={13} />
                      </button>
                    </>
                  )}
                  {onDeleteMediaItem && (
                    <button
                      type="button"
                      className="relive-icon-square is-danger"
                      title={labels.deleteItem}
                      aria-label={labels.deleteItem}
                      onClick={() => onDeleteMediaItem(item.id)}
                    >
                      <ReliveIcon name="trash" size={13} />
                    </button>
                  )}
                </div>
                <div className="relive-media-item-controls">
                  <label className="relive-inline-field">
                    <span>
                      {labels.anchorPos} {Math.round(item.anchorProgress * 100)}%
                    </span>
                    <input
                      type="range"
                      className="relive-mini-range"
                      min={0.02}
                      max={0.96}
                      step={0.01}
                      value={item.anchorProgress}
                      onChange={(e) =>
                        onUpdateMediaItem?.(item.id, { anchorProgress: Number(e.target.value) })
                      }
                    />
                  </label>
                  {item.kind === 'video' && (
                    <>
                      <label className="relive-inline-field">
                        <span>{labels.trimStart}</span>
                        <input
                          type="number"
                          min={0}
                          step={0.5}
                          className="relive-mini-num"
                          value={item.trimStartSec}
                          onChange={(e) => {
                            if (e.target.value === '') return;
                            const val = Number(e.target.value);
                            if (Number.isFinite(val)) {
                              onUpdateMediaItem?.(item.id, {
                                trimStartSec: Math.max(0, val),
                              });
                            }
                          }}
                        />
                      </label>
                      <label className="relive-inline-field">
                        <span>{labels.trimDur}</span>
                        <input
                          type="number"
                          min={3}
                          max={6}
                          step={0.5}
                          className="relive-mini-num"
                          value={item.trimDurationSec}
                          onChange={(e) => {
                            if (e.target.value === '') return;
                            const val = Number(e.target.value);
                            if (Number.isFinite(val)) {
                              onUpdateMediaItem?.(item.id, {
                                trimDurationSec: Math.min(6, Math.max(3, val)),
                              });
                            }
                          }}
                        />
                      </label>
                    </>
                  )}
                </div>
              </div>
            ))}

            <div className="relive-projects-section">
              <div className="relive-drawer-label">{labels.savedProjects}</div>
              {savedProjects.length === 0 ? (
                <div className="relive-drawer-empty">{labels.noSavedProjects}</div>
              ) : (
                <div className="relive-projects-list">
                  {savedProjects.map((proj) => (
                    <div key={proj.id} className="relive-project-row">
                      <span className="relive-media-name">{proj.title}</span>
                      <button
                        type="button"
                        className="relive-pill-btn is-sm"
                        onClick={() => onLoadProject?.(proj)}
                      >
                        {labels.loadProject}
                      </button>
                      <button
                        type="button"
                        className="relive-icon-square is-danger"
                        title={labels.deleteItem}
                        aria-label={labels.deleteItem}
                        onClick={() => onDeleteProject?.(proj.id)}
                      >
                        <ReliveIcon name="trash" size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="relive-bottom-bar">
          {/* Row 1: Transport & Timeline Scrubber */}
          <div className="relive-scrubber-row">
            <button
              type="button"
              className="relive-play-toggle"
              aria-label={playing ? 'Pause' : 'Play'}
              title={playing ? 'Pause' : 'Play'}
              onClick={onTogglePlay}
            >
              <ReliveIcon name={playing ? 'pause' : 'play'} size={17} />
            </button>
            <input
              type="range"
              className="relive-scrubber"
              aria-label="Timeline"
              min={0}
              max={Math.max(0.1, safeTotal)}
              step="any"
              value={safeElapsed}
              style={{
                background: `linear-gradient(to right, #1d5c99 calc(9px + (100% - 18px) * ${progressRatio.toFixed(4)}), #d7e5ef calc(9px + (100% - 18px) * ${progressRatio.toFixed(4)}))`,
              }}
              onChange={(e) => onSeek(Number(e.target.value))}
            />
            <span className="relive-time">
              <span className="relive-time-cur">{fmtSec(safeElapsed)}</span>
              <span className="relive-time-sep"> / </span>
              <span>{fmtSec(safeTotal)}</span>
            </span>
          </div>

          {/* Row 2: Playback & Display Settings (32px uniform height, 12px font) */}
          <div className="relive-settings-row">
            <div className="relive-row-group">
              <div className="relive-seg-group" role="group" aria-label="Duration and speed">
                {[30, 60, 90].map((dur) => (
                  <button
                    key={dur}
                    type="button"
                    className={`relive-seg-btn ${targetDurationSec === dur ? 'is-active' : ''}`}
                    onClick={() => onTargetDurationChange(dur)}
                  >
                    {dur}s
                  </button>
                ))}
                <span className="relive-seg-divider" aria-hidden="true" />
                {[1, 2, 5, 10].map((r) => (
                  <button
                    key={r}
                    type="button"
                    className={`relive-seg-btn ${targetDurationSec === null && playbackRate === r ? 'is-active' : ''}`}
                    onClick={() => {
                      onTargetDurationChange(null);
                      onPlaybackRateChange(r);
                    }}
                  >
                    {r}x
                  </button>
                ))}
              </div>

              <div className="relive-seg-group" role="group" aria-label="Color mode">
                <button
                  type="button"
                  className={`relive-seg-btn ${colorMode === 'speed' ? 'is-active' : ''}`}
                  onClick={() => onColorModeChange('speed')}
                >
                  {labels.colorSpeed}
                </button>
                <button
                  type="button"
                  className={`relive-seg-btn ${colorMode === 'slope' ? 'is-active' : ''}`}
                  onClick={() => onColorModeChange('slope')}
                >
                  {labels.colorSlope}
                </button>
              </div>
            </div>

            <div className="relive-row-group">
              <button
                type="button"
                className={`relive-toggle-pill ${skipLifts ? 'is-active' : ''}`}
                aria-pressed={skipLifts}
                onClick={() => onSkipLiftsChange(!skipLifts)}
              >
                <ReliveIcon name="fastForward" size={14} />
                <span>{labels.skipLifts}</span>
              </button>

              <select
                className="relive-select-pill"
                aria-label={labels.privacyMask}
                value={privacyMaskMeters}
                onChange={(e) => onPrivacyMaskChange(Number(e.target.value))}
              >
                <option value={0}>{labels.privacyMask}: 0m</option>
                <option value={200}>{labels.privacyMask}: 200m</option>
                <option value={500}>{labels.privacyMask}: 500m</option>
              </select>

              {participants.length > 1 && (
                <select
                  className="relive-select-pill"
                  aria-label={labels.focusSelf}
                  value={focusMode === 'participant' ? `p:${focusParticipantId ?? ''}` : focusMode}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === 'self' || v === 'overview') {
                      onFocusChange(v);
                    } else if (v.startsWith('p:')) {
                      onFocusChange('participant', v.slice(2));
                    }
                  }}
                >
                  <option value="self">{labels.focusSelf}</option>
                  <option value="overview">{labels.focusOverview}</option>
                  {participants.map((p) => (
                    <option key={p.id} value={`p:${p.id}`}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}

              {mediaItems.length > 0 && onMediaDisplayModeChange && (
                <div className="relive-seg-group" aria-label={labels.mediaModeLabel ?? 'Media Style'}>
                  {(
                    [
                      ['classic', '1', labels.mediaModeClassic ?? 'Polaroid + Full'],
                      ['spatial', '2', labels.mediaModeSpatial ?? '3D Spatial Pins'],
                      ['pip', '3', labels.mediaModePip ?? 'PiP Sync'],
                      ['cinematic', '4', labels.mediaModeCinematic ?? 'Cinematic Focus'],
                    ] as const
                  ).map(([m, num, title]) => (
                    <button
                      key={m}
                      type="button"
                      className={`relive-seg-btn is-num ${mediaDisplayMode === m ? 'is-active' : ''}`}
                      title={title}
                      onClick={() => onMediaDisplayModeChange(m)}
                    >
                      {num}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Row 3: Assets & Export Actions (34px uniform height, 12.5px font) */}
          <div className="relive-actions-row">
            <div className="relive-row-group">
              <button
                type="button"
                className={`relive-pill-btn ${drawerOpen || bgm ? 'is-active' : ''}`}
                aria-expanded={drawerOpen}
                onClick={() => setDrawerOpen((v) => !v)}
              >
                <ReliveIcon name="media" size={15} />
                <span>{labels.mediaBtn}</span>
                {mediaItems.length > 0 && (
                  <span className="relive-count-badge">{mediaItems.length}</span>
                )}
              </button>

              {onImportGpxFile && (
                <>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".gpx,application/gpx+xml,application/xml,text/xml"
                    style={{ display: 'none' }}
                    onChange={handleFileChange}
                  />
                  <button
                    type="button"
                    className="relive-pill-btn"
                    onClick={() => fileRef.current?.click()}
                  >
                    <ReliveIcon name="upload" size={15} />
                    <span>{labels.importGpx}</span>
                  </button>
                </>
              )}
            </div>

            <div className="relive-row-group">
              {onExportAspectChange && (
                <div className="relive-seg-group is-action-h" role="group" aria-label="Aspect Ratio">
                  {(['9:16', '16:9'] as const).map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      disabled={exporting}
                      className={`relive-seg-btn ${exportAspect === ratio ? 'is-active' : ''}`}
                      onClick={() => onExportAspectChange(ratio)}
                    >
                      {ratio}
                    </button>
                  ))}
                </div>
              )}

              {onIncludeGpxChange && (
                <button
                  type="button"
                  className={`relive-toggle-pill is-action-h ${includeGpxInExport ? 'is-active' : ''}`}
                  aria-pressed={includeGpxInExport}
                  disabled={exporting}
                  onClick={() => onIncludeGpxChange(!includeGpxInExport)}
                >
                  <ReliveIcon name="check" size={14} />
                  <span>{labels.includeGpx}</span>
                </button>
              )}

              {onShareLink && (
                <button
                  type="button"
                  className="relive-pill-btn"
                  disabled={exporting}
                  onClick={onShareLink}
                >
                  <ReliveIcon name="link" size={15} />
                  <span>{labels.shareLink}</span>
                </button>
              )}

              {onExportVideo &&
                (exporting ? (
                  <button
                    type="button"
                    className="relive-pill-btn is-danger"
                    onClick={onCancelExport}
                  >
                    <span>
                      {labels.exporting} {Math.round(exportProgress * 100)}% · {labels.cancelExport}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="relive-pill-btn is-primary"
                    onClick={onExportVideo}
                  >
                    <ReliveIcon name="download" size={15} />
                    <span>{labels.exportMp4}</span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
