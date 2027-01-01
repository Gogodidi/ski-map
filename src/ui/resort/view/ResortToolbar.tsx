import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '../../icons.tsx';
import { cx } from '../../cx.ts';
import type { Resort3dMessages, SupportedLocale } from '../../locales.ts';
import { ResortGpsControl } from '../../ResortGpsControl.tsx';
import {
  TerrainAnalysisLegend,
  TerrainAnalysisPanel,
  type TerrainAnalysisController,
} from '../TerrainAnalysisPanel.tsx';
import {
  SeasonHeatmapLegend,
  SeasonHeatmapPanel,
  type SeasonHeatmapController,
} from '../SeasonHeatmapPanel.tsx';
import { LastLiftPanel, type LastLiftController } from '../LastLiftPanel.tsx';
import {
  LAYER_ORDER,
  LEVEL_COLORS,
  LIFT_COLOR,
  type LayerState,
  type ResortViewPreset,
  type Ski3dViewerHandle,
} from './resortViewTypes.ts';

interface ToolPillButtonProps {
  icon: IconName;
  label: string;
  onClick: () => void;
  expanded?: boolean;
  active?: boolean;
}

function ToolPillButton({ icon, label, onClick, expanded, active }: ToolPillButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={expanded}
      aria-pressed={active}
      className={cx('r3d-tool-btn', active && 'is-active')}
    >
      <Icon name={icon} className="r3d-tool-icon" />
      {label}
    </button>
  );
}

export interface ResortToolbarProps {
  m: Resort3dMessages;
  views: ResortViewPreset[];
  layers: LayerState;
  onOverview: () => void;
  onView: (presetId: string) => void;
  onLayers: (next: LayerState) => void;
  hasSpots?: boolean;
  hasParking?: boolean;
  hasLodging?: boolean;
  analysis?: TerrainAnalysisController;
  heatmap?: SeasonHeatmapController;
  lastLift?: LastLiftController;
  locale: SupportedLocale;
  maxMenuHeight?: number;
}

export function ResortToolbar({
  m,
  views,
  layers,
  onOverview,
  onView,
  onLayers,
  hasSpots = false,
  hasParking = false,
  hasLodging = false,
  analysis,
  heatmap,
  lastLift,
  locale,
  maxMenuHeight,
}: ResortToolbarProps) {
  const [openMenu, setOpenMenu] = useState<'views' | 'layers' | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const visibleLayerFlags: Record<keyof LayerState, boolean> = {
    contours: true,
    slope: true,
    pistes: true,
    trails: true,
    roads: true,
    lifts: true,
    labels: true,
    spots: hasSpots,
    parking: hasParking,
    lodging: hasLodging,
  };

  const resolvedMaxHeight =
    maxMenuHeight !== undefined
      ? Math.max(160, maxMenuHeight - (rootRef.current?.offsetHeight ?? 0))
      : 'calc(100dvh - 220px)';

  const anyPopoverOpen =
    Boolean(openMenu) || Boolean(analysis?.open) || Boolean(heatmap?.open) || Boolean(lastLift?.open);

  useEffect(() => {
    if (!anyPopoverOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (openMenu && !rootRef.current?.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenu(null);
        analysis?.setOpen(false);
        heatmap?.setOpen(false);
        lastLift?.setOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [anyPopoverOpen, openMenu, analysis, heatmap, lastLift]);

  const panelMaxHVar =
    typeof resolvedMaxHeight === 'number' ? `${resolvedMaxHeight}px` : resolvedMaxHeight;

  const fallbackLayerLabel = (key: keyof LayerState): string => {
    const label = m.layers[key];
    if (label) return label;
    if (key === 'contours') return '等高線';
    if (key === 'slope') return '斜度著色';
    if (key === 'trails') return '登山步道';
    if (key === 'roads') return '道路';
    return key;
  };

  return (
    <div ref={rootRef} className="r3d-toolbar-wrap">
      <ToolPillButton icon="frame" label={m.tools.overview} onClick={onOverview} />

      <ToolPillButton
        icon="contours"
        label={m.tools.contours || '等高線'}
        active={layers.contours}
        onClick={() => onLayers({ ...layers, contours: !layers.contours })}
      />

      <ToolPillButton
        icon="slope"
        label={m.tools.slope || '斜度著色'}
        active={layers.slope}
        onClick={() => onLayers({ ...layers, slope: !layers.slope })}
      />

      {analysis && (
        <ToolPillButton
          icon="sun"
          label={`${m.tools.analysis || '地形分析'}${analysis.activeCount > 0 ? ` (${analysis.activeCount})` : ''}`}
          active={analysis.open || analysis.activeCount > 0}
          expanded={analysis.open}
          onClick={() => {
            setOpenMenu(null);
            heatmap?.setOpen(false);
            lastLift?.setOpen(false);
            analysis.toggleOpen();
          }}
        />
      )}

      {heatmap && (
        <ToolPillButton
          icon="flame"
          label={`${m.tools.heatmap || '熱力圖'}${
            heatmap.enabled && heatmap.resortActivities.length > 0
              ? ` (${heatmap.resortActivities.length})`
              : ''
          }`}
          active={heatmap.open || (heatmap.enabled && heatmap.resortActivities.length > 0)}
          expanded={heatmap.open}
          onClick={() => {
            setOpenMenu(null);
            analysis?.setOpen(false);
            lastLift?.setOpen(false);
            heatmap.toggleOpen();
          }}
        />
      )}

      {lastLift && lastLift.bases.length > 0 && (
        <ToolPillButton
          icon="clock"
          label={`${m.tools.lastLift || '末班纜車'}${lastLift.badgeText ? ` ${lastLift.badgeText}` : ''}`}
          active={lastLift.open || Boolean(lastLift.badgeText)}
          expanded={lastLift.open}
          onClick={() => {
            setOpenMenu(null);
            analysis?.setOpen(false);
            heatmap?.setOpen(false);
            lastLift.toggleOpen();
          }}
        />
      )}

      <ToolPillButton
        icon="layers"
        label={m.tools.layers}
        expanded={openMenu === 'layers'}
        onClick={() => {
          analysis?.setOpen(false);
          heatmap?.setOpen(false);
          lastLift?.setOpen(false);
          setOpenMenu(openMenu === 'layers' ? null : 'layers');
        }}
      />

      {analysis?.open && m.terrainAnalysis && (
        <div
          className="r3d-popover-slot"
          style={{ ['--panel-max-h' as string]: panelMaxHVar }}
        >
          <TerrainAnalysisPanel controller={analysis} m={m.terrainAnalysis} />
        </div>
      )}

      {heatmap?.open && m.seasonHeatmap && (
        <div
          className="r3d-popover-slot"
          style={{ ['--panel-max-h' as string]: panelMaxHVar }}
        >
          <SeasonHeatmapPanel controller={heatmap} m={m.seasonHeatmap} locale={locale} />
        </div>
      )}

      {lastLift?.open && m.lastLift && (
        <div
          className="r3d-popover-slot"
          style={{ ['--panel-max-h' as string]: panelMaxHVar }}
        >
          <LastLiftPanel controller={lastLift} m={m.lastLift} />
        </div>
      )}

      {openMenu === 'views' && (
        <div
          className="r3d-menu-card r3d-views-menu"
          style={{ maxHeight: resolvedMaxHeight }}
        >
          {views.map((view) => (
            <button
              key={view.id}
              type="button"
              onClick={() => {
                setOpenMenu(null);
                onView(view.id);
              }}
              className="r3d-view-item"
            >
              {view.label}
            </button>
          ))}
        </div>
      )}

      {openMenu === 'layers' && (
        <fieldset
          className="r3d-menu-card r3d-layers-menu"
          style={{ maxHeight: resolvedMaxHeight }}
        >
          <legend className="sr-only">{m.tools.layers}</legend>
          {LAYER_ORDER.filter((key) => visibleLayerFlags[key]).map((key) => (
            <Fragment key={key}>
              {key === 'pistes' && <span aria-hidden="true" className="r3d-menu-divider" />}
              <label className="r3d-layer-row">
                <input
                  type="checkbox"
                  checked={Boolean(layers[key])}
                  onChange={(event) => onLayers({ ...layers, [key]: event.target.checked })}
                  className="r3d-layer-checkbox"
                />
                {fallbackLayerLabel(key)}
              </label>
            </Fragment>
          ))}
        </fieldset>
      )}
    </div>
  );
}

export interface CompassZoomControlsProps {
  m: Resort3dMessages;
  viewer: Ski3dViewerHandle;
  row?: boolean;
}

export function CompassZoomControls({ m, viewer, row = false }: CompassZoomControlsProps) {
  const [degrees, setDegrees] = useState<number>(() => viewer.heading());

  useEffect(() => {
    setDegrees(viewer.heading());
    const unsubscribe = viewer.on('heading', (payload) => {
      const data = payload as { degrees?: number };
      if (typeof data?.degrees === 'number') {
        setDegrees(data.degrees);
      }
    });
    return () => unsubscribe();
  }, [viewer]);

  return (
    <div className={cx('r3d-nav-controls', row && 'is-row')}>
      <button
        type="button"
        aria-label={m.tools.north}
        title={m.tools.north}
        onClick={() => void viewer.setCamera({ mode: 'north' })}
        className="r3d-compass-btn"
      >
        <span
          className="r3d-compass-dial"
          style={{ transform: `rotate(${-degrees}deg)` }}
        >
          <b className="r3d-compass-north">N</b>
          <svg viewBox="0 0 22 26" aria-hidden="true" className="r3d-compass-needle">
            <path fill="#db534b" d="M11 0 3 20 11 15 19 20Z" />
            <path fill="#acc1d2" d="M11 15 3 20 11 25 19 20Z" />
          </svg>
        </span>
      </button>

      <ResortGpsControl m={m} viewer={viewer as never} />

      <div className="r3d-zoom-group">
        <button
          type="button"
          aria-label={m.tools.zoomIn}
          onClick={() => void viewer.zoom({ factor: 0.7 })}
          className="r3d-zoom-btn"
        >
          <Icon name="plus" />
        </button>
        <span aria-hidden="true" className="r3d-zoom-divider" />
        <button
          type="button"
          aria-label={m.tools.zoomOut}
          onClick={() => void viewer.zoom({ factor: 1 / 0.7 })}
          className="r3d-zoom-btn"
        >
          <Icon name="minus" />
        </button>
      </div>
    </div>
  );
}

export interface ResortLegendBarProps {
  m: Resort3dMessages;
  layers: LayerState;
  analysis?: TerrainAnalysisController;
  heatmap?: SeasonHeatmapController;
  hasBlueRuns?: boolean;
}

export function ResortLegendBar({ m, layers, analysis, heatmap, hasBlueRuns = false }: ResortLegendBarProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const fullWidthRef = useRef(0);
  const [compact, setCompact] = useState(false);

  useLayoutEffect(() => {
    const listEl = listRef.current;
    const parentEl = listEl?.parentElement;
    if (!listEl || !parentEl) return;

    const measure = () => {
      if (!compact) {
        fullWidthRef.current = listEl.offsetWidth;
      }
      setCompact(fullWidthRef.current > parentEl.clientWidth);
    };
    measure();

    const observer = new ResizeObserver(measure);
    observer.observe(parentEl);
    observer.observe(listEl);
    return () => observer.disconnect();
  }, [compact, layers.contours]);

  const levels = [
    { color: LEVEL_COLORS.beginner, label: m.level.beginner },
    ...(hasBlueRuns ? [{ color: LEVEL_COLORS.blue, label: m.level.blue }] : []),
    { color: LEVEL_COLORS.intermediate, label: m.level.intermediate },
    { color: LEVEL_COLORS.advanced, label: m.level.advanced },
  ];

  return (
    <div className="r3d-legend-stack">
      {heatmap && m.seasonHeatmap && (
        <SeasonHeatmapLegend
          enabled={heatmap.enabled}
          colorMode={heatmap.colorMode}
          activityCount={heatmap.resortActivities.length}
          m={m.seasonHeatmap}
        />
      )}
      {analysis && m.terrainAnalysis && (
        <TerrainAnalysisLegend
          state={analysis.state}
          m={m.terrainAnalysis}
          slopeTitle={m.terrainLegend?.slopeTitle || '斜度'}
        />
      )}
      <ul
        ref={listRef}
        aria-label={m.tools.legend}
        className={cx('r3d-legend-pill', compact && 'is-compact')}
      >
        {levels.map((item) => (
          <li key={item.label} className="r3d-legend-item">
            <span
              aria-hidden="true"
              className="r3d-legend-swatch"
              style={{ background: item.color }}
            />
            {item.label}
          </li>
        ))}
        <li
          className="r3d-legend-item r3d-legend-lift-item"
          style={{ color: LIFT_COLOR }}
        >
          <span aria-hidden="true" className="r3d-legend-lift-dash" />
          {m.lift}
        </li>
        {layers.contours && (
          <li className="r3d-legend-item">
            <span aria-hidden="true" className="r3d-legend-contour-lines">
              <span className="r3d-legend-contour-minor" />
              <span className="r3d-legend-contour-major" />
            </span>
            {m.terrainLegend?.contourLabel || '等高線 20m / 100m'}
          </li>
        )}
      </ul>
    </div>
  );
}

export interface FlightHudProps {
  m: Resort3dMessages;
  viewer: Ski3dViewerHandle;
  names: string[];
  onStop: () => void;
}

export function FlightHud({ m, viewer, names, onStop }: FlightHudProps) {
  const [flight, setFlight] = useState<{ t: number; index: number; playing: boolean }>({
    t: 0,
    index: 0,
    playing: true,
  });

  useEffect(() => {
    const unsubscribe = viewer.on('flight', (payload) => {
      const next = payload as { t: number; index: number; playing: boolean };
      if (next && typeof next.t === 'number') {
        setFlight(next);
      }
    });
    return () => unsubscribe();
  }, [viewer]);

  const percent = Math.round(flight.t * 100);
  const progressStop = `calc(11px + (100% - 22px) * ${flight.t})`;

  return (
    <div className="r3d-flight-card">
      <div className="r3d-flight-top">
        <b aria-live="polite" className="r3d-flight-name">
          {names[flight.index] ?? ''}
        </b>
        <button type="button" onClick={onStop} className="r3d-flight-stop">
          {m.flight.stop}
        </button>
      </div>
      <div className="r3d-flight-bottom">
        <button
          type="button"
          aria-label={flight.playing ? m.flight.pause : m.flight.play}
          onClick={() => void viewer.controlFlight({ action: 'toggle' })}
          className="r3d-flight-play"
        >
          <Icon name={flight.playing ? 'pause' : 'play'} width={18} height={18} />
        </button>
        <input
          type="range"
          min={0}
          max={1000}
          value={Math.round(flight.t * 1000)}
          aria-label={m.flight.progress}
          onChange={(event) =>
            void viewer.seekFlight({ t: Number(event.target.value) / 1000 })
          }
          style={{
            background: `linear-gradient(to right, #1d5c99 ${progressStop}, #d7e5ef ${progressStop}) center / 100% 5px no-repeat`,
          }}
          className="r3d-flight-range"
        />
        <small className="r3d-flight-pct">{percent}%</small>
      </div>
    </div>
  );
}
