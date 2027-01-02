import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, Eye, EyeOff, Layers, Maximize2, Minimize2, Minus, Plus, Scan } from 'lucide-react';
import { cx } from '../../cx.ts';
import { formatTemplate } from '../../i18n.tsx';
import type { ClosedLines } from '../../../data/closedLines.ts';
import type { Resort3dMessages } from '../../locales.ts';
import { ResortGpsControl } from '../../ResortGpsControl.tsx';
import { SeasonHeatmapLegend, type SeasonHeatmapController } from '../SeasonHeatmapPanel.tsx';
import {
  terrainLegendBands,
  TerrainAnalysisLegend,
  type TerrainAnalysisController,
} from '../TerrainAnalysisPanel.tsx';
import type { LayerState, Ski3dViewerHandle } from './resortViewTypes.ts';

/** Arrow only and quieter than the other keys: leaving the map by accident is worse than looking for it. */
export function MapBackButton({ m, onBack }: { m: Resort3dMessages; onBack: () => void }) {
  return (
    <button type="button" className="mc-back" aria-label={m.dock.back} onClick={onBack}>
      <span aria-hidden="true">
        <ArrowLeft size={18} />
      </span>
    </button>
  );
}

export function MapSosButton({ m, onSos }: { m: Resort3dMessages; onSos: () => void }) {
  return (
    <button type="button" className="mc-sos" aria-label={m.dock.sos} onClick={onSos}>
      SOS
    </button>
  );
}

interface MapButtonsProps {
  m: Resort3dMessages;
  viewer: Ski3dViewerHandle;
  layersOpen: boolean;
  layersBadge: number;
  onLayers: () => void;
  onOverview: () => void;
  zoom: boolean;
  fullscreen?: { on: boolean; toggle: () => void };
}

/** The column on the right of the map. */
export function MapButtons({
  m,
  viewer,
  layersOpen,
  layersBadge,
  onLayers,
  onOverview,
  zoom,
  fullscreen,
}: MapButtonsProps) {
  const [degrees, setDegrees] = useState<number>(() => viewer.heading());
  useEffect(() => {
    setDegrees(viewer.heading());
    return viewer.on('heading', (payload) => {
      const next = (payload as { degrees?: number }).degrees;
      if (typeof next === 'number') setDegrees(next);
    });
  }, [viewer]);

  return (
    <div className="mc-column">
      <button
        type="button"
        className={cx('mc-btn', layersOpen && 'is-active')}
        aria-label={layersBadge > 0 ? `${m.tools.layers} (${layersBadge})` : m.tools.layers}
        aria-expanded={layersOpen}
        onClick={onLayers}
      >
        <Layers size={24} aria-hidden />
        {layersBadge > 0 && (
          <span aria-hidden="true" className="mc-badge">
            {layersBadge}
          </span>
        )}
      </button>
      <button type="button" className="mc-btn" aria-label={m.tools.overview} onClick={onOverview}>
        <Scan size={24} aria-hidden />
      </button>
      {fullscreen && (
        <button
          type="button"
          className="mc-btn"
          aria-pressed={fullscreen.on}
          aria-label={fullscreen.on ? m.tools.exitFullScreen : m.tools.fullScreen}
          onClick={fullscreen.toggle}
        >
          {fullscreen.on ? <Minimize2 size={22} aria-hidden /> : <Maximize2 size={22} aria-hidden />}
        </button>
      )}
      <span className="mc-gap" />
      <button
        type="button"
        className="mc-btn mc-compass"
        aria-label={m.tools.north}
        onClick={() => void viewer.setCamera({ mode: 'north' })}
      >
        <b>N</b>
        <svg
          viewBox="0 0 22 26"
          width="17"
          height="20"
          aria-hidden="true"
          style={{ transform: `rotate(${-degrees}deg)` }}
        >
          <path fill="var(--gs-color-sos)" d="M11 1 5 13h12Z" />
          <path fill="var(--gs-color-border-strong)" d="M11 25 5 13h12Z" />
        </svg>
      </button>
      <ResortGpsControl m={m} viewer={viewer as never} />
      {zoom && (
        <>
          <span className="mc-gap" />
          <div className="mc-zoom">
            <button
              type="button"
              aria-label={m.tools.zoomIn}
              onClick={() => void viewer.zoom({ factor: 0.7 })}
            >
              <Plus size={24} aria-hidden />
            </button>
            <button
              type="button"
              aria-label={m.tools.zoomOut}
              onClick={() => void viewer.zoom({ factor: 1 / 0.7 })}
            >
              <Minus size={24} aria-hidden />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export type PisteShape = 'circle' | 'square' | 'triangle' | 'diamond';

export function PisteSign({ shape, size = 14 }: { shape: PisteShape; size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" className={`mc-sign is-${shape}`}>
      {shape === 'circle' && <circle cx="8" cy="8" r="6.6" />}
      {shape === 'square' && <rect x="2" y="2" width="12" height="12" rx="1.6" />}
      {shape === 'triangle' && <path d="M8 1.6 15 14H1Z" />}
      {shape === 'diamond' && <path d="M8 .9 15.1 8 8 15.1.9 8Z" />}
    </svg>
  );
}

const LiftSign = () => <span aria-hidden="true" className="mc-lift" />;

export interface MapLegendProps {
  m: Resort3dMessages;
  levels: Array<{ key: string; shape: PisteShape; label: string }>;
  layers: LayerState;
  analysis: TerrainAnalysisController;
  heatmap: SeasonHeatmapController;
  /** Kinds of runs and lifts that are switched off: faint on the map, and left out of planning. */
  off: readonly string[];
  onToggle: (key: string) => void;
  offNote: string;
  /** Only where the resort says what is open. */
  hideClosed?: { on: boolean; kept: ClosedLines['kept']; onToggle: () => void };
}

function HideClosedRow({ m, offNote, on, kept, onToggle }: { m: Resort3dMessages; offNote: string | null } & NonNullable<MapLegendProps['hideClosed']>) {
  const notes = [...new Set(kept.map(({ why }) => why))].map((why) => {
    const names = kept.filter((k) => k.why === why).map((k) => k.name);
    return formatTemplate(m.conditions.kept[why], { resort: names.join(' · ') }).trim();
  });
  return (
    <div className="mc-legend-closed">
      <button type="button" role="switch" aria-checked={on} className="mc-legend-item" onClick={onToggle}>
        {m.conditions.hideClosed}
        <span aria-hidden className={cx('mc-switch', on && 'is-on')} />
      </button>
      <p className="mc-legend-off-note">
        {[...(on && notes.length > 0 ? notes : [m.conditions.hideClosedNote]), ...(offNote ? [offNote] : [])].map((note) => (
          <span key={note}>{note}</span>
        ))}
      </p>
    </div>
  );
}

export function MapLegend({ m, levels, layers, analysis, heatmap, off, onToggle, offNote, hideClosed }: MapLegendProps) {
  const [open, setOpen] = useState(false);
  const bands = terrainLegendBands(analysis.state);
  const hasAnalysis = Boolean(bands) || analysis.state.freezeEnabled;
  const rows: Array<{ key: string; mark: ReactNode; label: string; canSwitch?: boolean }> = [
    ...levels.map((level) => ({
      key: level.key,
      canSwitch: true,
      mark: <PisteSign shape={level.shape} size={18} />,
      label: level.label,
    })),
    { key: 'lift', canSwitch: true, mark: <LiftSign />, label: m.lift },
    ...(layers.trails
      ? [{ key: 'trail', mark: <span aria-hidden className="mc-trail" />, label: m.level.trail }]
      : []),
    ...(layers.contours
      ? [
          {
            key: 'contours',
            mark: <span aria-hidden className="mc-contour" />,
            label: m.terrainLegend.contourLabel,
          },
        ]
      : []),
  ];

  return (
    <div className="mc-legend">
      {open && (
        <div className="mc-legend-card">
          {hasAnalysis && (
            <TerrainAnalysisLegend
              state={analysis.state}
              m={m.terrainAnalysis}
              slopeTitle={m.terrainLegend.slopeTitle}
            />
          )}
          <SeasonHeatmapLegend
            enabled={heatmap.enabled}
            colorMode={heatmap.colorMode}
            activityCount={heatmap.resortActivities.length}
            m={m.seasonHeatmap}
          />
          <ul aria-label={m.tools.legend}>
            {rows.map((row) => (
              <li key={row.key}>
                {row.canSwitch ? (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={!off.includes(row.key)}
                    className={cx('mc-legend-item', off.includes(row.key) && 'is-off')}
                    onClick={() => onToggle(row.key)}
                  >
                    <span className="mc-legend-mark">{row.mark}</span>
                    {row.label}
                    {off.includes(row.key) ? (
                      <EyeOff size={18} aria-hidden />
                    ) : (
                      <Eye size={18} aria-hidden />
                    )}
                  </button>
                ) : (
                  <>
                    <span className="mc-legend-mark">{row.mark}</span>
                    {row.label}
                  </>
                )}
              </li>
            ))}
          </ul>
          {/* Its room is always there: the card grows upwards, so a new line would move the row under your finger */}
          {!hideClosed && rows.some((row) => row.canSwitch) && (
            <p className="mc-legend-off-note" style={{ visibility: off.length > 0 ? undefined : 'hidden' }}>
              {offNote}
            </p>
          )}
          {hideClosed && <HideClosedRow m={m} offNote={off.length > 0 ? (offNote ?? null) : null} {...hideClosed} />}
        </div>
      )}
      <button
        type="button"
        className="mc-legend-pill"
        aria-expanded={open}
        aria-label={open ? m.dock.legendClose : m.dock.legendOpen}
        onClick={() => setOpen(!open)}
      >
        {bands ? (
          <span aria-hidden="true" className="mc-bands">
            {bands.map((band) => (
              <i key={band.label} style={{ background: band.color }} />
            ))}
          </span>
        ) : (
          <>
            {levels.map((level) => (
              <span key={level.key} className={cx('mc-legend-sign', off.includes(level.key) && 'is-off')}>
                <PisteSign shape={level.shape} />
              </span>
            ))}
            <span className={cx('mc-legend-sign', off.includes('lift') && 'is-off')}>
              <LiftSign />
            </span>
          </>
        )}
        <span className="mc-legend-text">{m.tools.legend}</span>
        {hideClosed?.on && <EyeOff size={16} role="img" aria-label={m.conditions.hideClosed} />}
      </button>
    </div>
  );
}
