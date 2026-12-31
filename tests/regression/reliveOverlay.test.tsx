import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../src/ui/locales.ts';
import { ReliveReplayOverlay } from '../../src/ui/planner/ReliveReplayOverlay.tsx';
import {
  DEFAULT_CAMERA_OFFSETS,
  processReliveTrack,
  type RawTrackPoint,
  type ReliveFrameSample,
} from '../../src/planner/reliveTrackProcessor.ts';

function createFixture() {
  const t0 = Date.UTC(2026, 1, 14, 9, 0, 0);
  const raw: RawTrackPoint[] = Array.from({ length: 10 }, (_, i) => ({
    lat: 42.86 + i * 0.001,
    lon: 140.67 + i * 0.001,
    ele: 900 - i * 25,
    timeMs: t0 + i * 10000,
  }));
  const track = processReliveTrack(raw, { id: 'self', name: 'Rider', isSelf: true, privacyMaskMeters: 0 });
  const sample: ReliveFrameSample = {
    phase: 'normal',
    videoSec: 12,
    progress01: 0.4,
    primary: {
      id: track.id,
      name: track.name,
      color: track.color,
      isSelf: true,
      pointIndex: 4,
      point: {
        ...track.points[4],
        ele: 678,
        speedKmh: 8.8,
        distM: 820,
        elevationLossM: 120,
      },
    },
    participants: [],
    activeHighlight: null,
    cameraTarget: { lon: 140.674, lat: 42.864, ele: 678, bearing: 120, pitch: 58, speedKmh: 8.8 },
  };
  return { track, sample };
}

describe('ReliveReplayOverlay', () => {
  it('renders telemetry, legend toggle, transport, camera controls, and handles key interactions', () => {
    const { track, sample } = createFixture();
    const onTogglePlay = vi.fn();
    const onClose = vi.fn();
    const onTargetDurationChange = vi.fn();
    const onPlaybackRateChange = vi.fn();
    const onColorModeChange = vi.fn();
    const onSkipLiftsChange = vi.fn();
    const onPrivacyMaskChange = vi.fn();
    const onExportAspectChange = vi.fn();
    const onIncludeGpxChange = vi.fn();
    const onCinematicCameraChange = vi.fn();
    const onCameraOffsetsChange = vi.fn();
    const onResetCamera = vi.fn();
    const onExportVideo = vi.fn();
    const onShareLink = vi.fn();
    const labels = MESSAGES['zh-TW'].planner.relive;

    const { rerender } = render(
      <ReliveReplayOverlay
        labels={labels}
        engine="three"
        participants={[track]}
        sample={sample}
        playing={false}
        totalSec={30}
        elapsedSec={12}
        targetDurationSec={30}
        playbackRate={2}
        colorMode="speed"
        skipLifts={false}
        privacyMaskMeters={200}
        focusMode="self"
        exportAspect="9:16"
        includeGpxInExport={true}
        cameraOffsets={DEFAULT_CAMERA_OFFSETS}
        cinematicCamera={true}
        onCameraOffsetsChange={onCameraOffsetsChange}
        onResetCamera={onResetCamera}
        onCinematicCameraChange={onCinematicCameraChange}
        onExportAspectChange={onExportAspectChange}
        onIncludeGpxChange={onIncludeGpxChange}
        onExportVideo={onExportVideo}
        onShareLink={onShareLink}
        onTogglePlay={onTogglePlay}
        onSeek={vi.fn()}
        onTargetDurationChange={onTargetDurationChange}
        onPlaybackRateChange={onPlaybackRateChange}
        onColorModeChange={onColorModeChange}
        onSkipLiftsChange={onSkipLiftsChange}
        onPrivacyMaskChange={onPrivacyMaskChange}
        onFocusChange={vi.fn()}
        onClose={onClose}
      />,
    );

    // Telemetry values rendered with units
    expect(screen.getByText('678')).toBeInTheDocument();
    expect(screen.getByText('8.8')).toBeInTheDocument();
    expect(screen.getByText('0.82')).toBeInTheDocument();
    expect(screen.getByText('-120')).toBeInTheDocument();

    // Legend button toggles color mode
    const legendBtn = screen.getByRole('button', { name: labels.colorSpeed, description: '' });
    // Two buttons match labels.colorSpeed (legend + segmented chip); clicking first toggles to slope
    const speedBtns = screen.getAllByRole('button', { name: labels.colorSpeed });
    expect(legendBtn).toBeInTheDocument();
    fireEvent.click(speedBtns[0]);
    expect(onColorModeChange).toHaveBeenCalledWith('slope');

    // Single Play/Pause toggle button
    const playBtn = screen.getByRole('button', { name: 'Play' });
    fireEvent.click(playBtn);
    expect(onTogglePlay).toHaveBeenCalledTimes(1);

    // Top-right exit button
    fireEvent.click(screen.getByRole('button', { name: labels.close }));
    expect(onClose).toHaveBeenCalledTimes(1);

    // Duration vs playback rate mutual exclusivity
    const dur60 = screen.getByRole('button', { name: '60s' });
    expect(screen.getByRole('button', { name: '30s' })).toHaveClass('is-active');
    fireEvent.click(dur60);
    expect(onTargetDurationChange).toHaveBeenCalledWith(60);

    const rate5x = screen.getByRole('button', { name: '5x' });
    fireEvent.click(rate5x);
    expect(onTargetDurationChange).toHaveBeenCalledWith(null);
    expect(onPlaybackRateChange).toHaveBeenCalledWith(5);

    // Skip Lifts pill toggle
    const skipBtn = screen.getByRole('button', { name: labels.skipLifts });
    expect(skipBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(skipBtn);
    expect(onSkipLiftsChange).toHaveBeenCalledWith(true);

    // Privacy mask select
    fireEvent.change(screen.getByLabelText(labels.privacyMask), { target: { value: '500' } });
    expect(onPrivacyMaskChange).toHaveBeenCalledWith(500);

    // Media display quick switcher (1 2 3 4) hidden when mediaItems is empty
    expect(screen.queryByRole('button', { name: '1' })).not.toBeInTheDocument();

    // Aspect ratio segmented control
    expect(screen.getByRole('button', { name: '9:16' })).toHaveClass('is-active');
    fireEvent.click(screen.getByRole('button', { name: '16:9' }));
    expect(onExportAspectChange).toHaveBeenCalledWith('16:9');

    // Include GPX pill toggle
    const includeGpxBtn = screen.getByRole('button', { name: labels.includeGpx });
    expect(includeGpxBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(includeGpxBtn);
    expect(onIncludeGpxChange).toHaveBeenCalledWith(false);

    // Camera controls in top-right bar
    const cineBtn = screen.getByRole('button', { name: labels.cinematicOn });
    expect(cineBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(cineBtn);
    expect(onCinematicCameraChange).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByRole('button', { name: labels.zoomIn }));
    expect(onCameraOffsetsChange).toHaveBeenCalledWith({
      ...DEFAULT_CAMERA_OFFSETS,
      zoomOffset: 0.5,
    });

    fireEvent.click(screen.getByRole('button', { name: labels.resetView }));
    expect(onResetCamera).toHaveBeenCalledTimes(1);

    // Media drawer toggles open and closed
    const mediaBtn = screen.getByRole('button', { name: labels.mediaBtn });
    expect(mediaBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(mediaBtn);
    expect(mediaBtn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(labels.savedProjects)).toBeInTheDocument();
    fireEvent.click(mediaBtn);
    expect(mediaBtn).toHaveAttribute('aria-expanded', 'false');

    // Rerender playing=true -> shows Pause button
    rerender(
      <ReliveReplayOverlay
        labels={labels}
        engine="three"
        participants={[track]}
        sample={sample}
        playing={true}
        totalSec={30}
        elapsedSec={12}
        targetDurationSec={null}
        playbackRate={5}
        colorMode="speed"
        skipLifts={true}
        privacyMaskMeters={500}
        focusMode="self"
        mediaItems={[
          {
            id: 'm1',
            kind: 'photo',
            name: 'summit.jpg',
            url: 'blob:test',
            anchorProgress: 0.5,
            trimStartSec: 0,
            trimDurationSec: 4,
            caption: 'Summit',
            mimeType: 'image/jpeg',
          },
        ]}
        mediaDisplayMode="classic"
        onMediaDisplayModeChange={vi.fn()}
        onTogglePlay={onTogglePlay}
        onSeek={vi.fn()}
        onTargetDurationChange={onTargetDurationChange}
        onPlaybackRateChange={onPlaybackRateChange}
        onColorModeChange={onColorModeChange}
        onSkipLiftsChange={onSkipLiftsChange}
        onPrivacyMaskChange={onPrivacyMaskChange}
        onFocusChange={vi.fn()}
        onClose={onClose}
      />,
    );

    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '5x' })).toHaveClass('is-active');
    expect(screen.getByRole('button', { name: '30s' })).not.toHaveClass('is-active');
    // Quick switcher (1 2 3 4) appears once media items are loaded
    expect(screen.getByRole('button', { name: '1' })).toHaveClass('is-active');
    expect(screen.getByRole('button', { name: '4' })).toBeInTheDocument();
  });

  it('formats zero elevation loss as 0, handles tiered Escape, cancels export on close, and recovers from touchcancel', () => {
    const { track, sample } = createFixture();
    const zeroDropSample: ReliveFrameSample = {
      ...sample,
      primary: {
        ...sample.primary,
        point: {
          ...sample.primary.point,
          elevationLossM: -0,
        },
      },
    };
    const onClose = vi.fn();
    const onCancelExport = vi.fn();
    const onCameraOffsetsChange = vi.fn();
    const labels = MESSAGES['zh-TW'].planner.relive;

    const { container } = render(
      <ReliveReplayOverlay
        labels={labels}
        engine="three"
        participants={[track]}
        sample={zeroDropSample}
        playing={false}
        totalSec={30}
        elapsedSec={12}
        targetDurationSec={30}
        playbackRate={2}
        colorMode="speed"
        skipLifts={false}
        privacyMaskMeters={200}
        focusMode="self"
        exporting={true}
        exportProgress={0.4}
        onExportVideo={vi.fn()}
        onCancelExport={onCancelExport}
        cameraOffsets={DEFAULT_CAMERA_OFFSETS}
        onCameraOffsetsChange={onCameraOffsetsChange}
        onTogglePlay={vi.fn()}
        onSeek={vi.fn()}
        onTargetDurationChange={vi.fn()}
        onPlaybackRateChange={vi.fn()}
        onColorModeChange={vi.fn()}
        onSkipLiftsChange={vi.fn()}
        onPrivacyMaskChange={vi.fn()}
        onFocusChange={vi.fn()}
        onClose={onClose}
      />,
    );

    // Zero elevation loss must render "0", never "-0"
    expect(screen.queryByText('-0')).not.toBeInTheDocument();
    const dropLabel = screen.getByText(labels.drop);
    expect(dropLabel.parentElement?.textContent).toContain('0m');
    expect(dropLabel.parentElement?.textContent).not.toContain('-0');

    // Tiered Escape: opens drawer -> first Escape closes drawer only -> second Escape cancels export and closes replay
    const mediaBtn = screen.getByRole('button', { name: labels.mediaBtn });
    fireEvent.click(mediaBtn);
    expect(mediaBtn).toHaveAttribute('aria-expanded', 'true');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(mediaBtn).toHaveAttribute('aria-expanded', 'false');
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCancelExport).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);

    // Clicking close button while exporting also invokes onCancelExport + onClose
    onCancelExport.mockClear();
    onClose.mockClear();
    fireEvent.click(screen.getByRole('button', { name: labels.close }));
    expect(onCancelExport).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);

    // Touchcancel during 2-finger pinch must NOT lock out subsequent pointer drag camera orbiting
    const gesture = container.querySelector('.relive-gesture-layer')!;
    fireEvent.touchStart(gesture, {
      touches: [
        { clientX: 100, clientY: 100 },
        { clientX: 200, clientY: 100 },
      ],
    });
    fireEvent.touchCancel(gesture);
    fireEvent.pointerDown(gesture, { pointerType: 'mouse', button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(gesture, { pointerType: 'mouse', button: 0, clientX: 140, clientY: 120 });
    fireEvent.pointerUp(gesture);
    expect(onCameraOffsetsChange).toHaveBeenCalled();
  });

  it('hides clean-room Resort 3D chrome while keeping toast anchor visible during replay', () => {
    const cssPath = resolve(process.cwd(), 'src/ui/planner/reliveReplay.css');
    const css = readFileSync(cssPath, 'utf8');
    const match = css.match(/(html\[data-relive-active='1'\][\s\S]*?\{[^}]*display:\s*none\s*!important;[^}]*\})/);
    expect(match).not.toBeNull();
    const rule = match![1];

    for (const selector of [
      '.r3d-side-panel',
      '.r3d-unfold-btn',
      '.r3d-sheet',
      '.r3d-toolbar-anchor',
      '.r3d-nav-controls-anchor',
      '.r3d-legend-anchor',
      '.r3d-floating-card-anchor',
      '.r3d-flight-anchor',
      '.r3d-replay-bar',
    ]) {
      expect(rule).toContain(`html[data-relive-active='1'] ${selector}`);
    }
    expect(rule).not.toContain('.r3d-toast-anchor');
  });
});
