import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ECMWF_UPDATED_EVENT,
  getCachedEcmwfForecast,
  getForecastFreezingLevelM,
  loadResortGeoElevations,
  type EcmwfUpdatedDetail,
  type ResortGeoElevations,
} from '../../data/ecmwfWeather.ts';
import {
  ASPECT_LEGEND_BANDS,
  AVALANCHE_LEGEND_BANDS,
  FLAT_LEGEND_BANDS,
  SLOPE_LEGEND_BANDS,
  buildTerrainAnalysisShaderPayload,
  calculateSolarPosition,
  classifyFreezeZone,
  formatMinutesAsHHmm,
  getJstNowMinutes,
  getJstTodayDateStr,
  type TerrainAnalysisShaderPayload,
  type TerrainAnalysisState,
  type TerrainOverlayMode,
} from '../../engine/terrainAnalysis.ts';
import type { TerrainAnalysisMessages } from '../locales.ts';
import './terrainAnalysis.css';

export interface TerrainAnalysisViewerLike {
  setTerrainAnalysis?: (cfg: TerrainAnalysisShaderPayload) => void;
}

export interface UseTerrainAnalysisOptions {
  resortId: string;
  packUrl?: string;
  viewer: TerrainAnalysisViewerLike | null;
  slopeLayerOn: boolean;
  onSyncSlopeLayer: (on: boolean) => void;
}

export interface TerrainAnalysisController {
  open: boolean;
  setOpen: (open: boolean) => void;
  toggleOpen: () => void;
  state: TerrainAnalysisState;
  geo: ResortGeoElevations | null;
  ecmwfFreezeM: number | null;
  activeCount: number;
  isPlayingSun: boolean;
  setOverlayMode: (mode: TerrainOverlayMode) => void;
  setSunEnabled: (enabled: boolean) => void;
  setSunDate: (dateStr: string) => void;
  setSunMinutes: (minutes: number) => void;
  togglePlaySun: () => void;
  setFreezeEnabled: (enabled: boolean) => void;
  setFreezeElevationM: (eleM: number, source?: 'ecmwf' | 'manual') => void;
  applyEcmwfFreeze: () => void;
  resetAll: () => void;
}

function createInitialState(): TerrainAnalysisState {
  const nowMin = getJstNowMinutes();
  // Default slider to current daytime hour (clamped to [07:00, 16:00] if opened at night)
  const initialMin = nowMin >= 390 && nowMin <= 1020 ? nowMin : 660;
  return {
    overlayMode: 'none',
    sunEnabled: false,
    sunDate: getJstTodayDateStr(),
    sunMinutes: initialMin,
    freezeEnabled: false,
    freezeElevationM: 1200,
    freezeSource: 'manual',
  };
}

export function useTerrainAnalysis({
  resortId,
  packUrl,
  viewer,
  slopeLayerOn,
  onSyncSlopeLayer,
}: UseTerrainAnalysisOptions): TerrainAnalysisController {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<TerrainAnalysisState>(() => createInitialState());
  const [geo, setGeo] = useState<ResortGeoElevations | null>(null);
  const [ecmwfFreezeM, setEcmwfFreezeM] = useState<number | null>(null);
  const [isPlayingSun, setIsPlayingSun] = useState(false);
  const onSyncSlopeLayerRef = useRef(onSyncSlopeLayer);
  onSyncSlopeLayerRef.current = onSyncSlopeLayer;

  // Keep slope toolbar shortcut bidirectionally synced with overlayMode
  // Starts at false, so a slope layer remembered from last time turns the analysis on too
  const prevSlopeLayerRef = useRef(false);
  useEffect(() => {
    if (prevSlopeLayerRef.current === slopeLayerOn) return;
    prevSlopeLayerRef.current = slopeLayerOn;
    setState((prev) => {
      if (slopeLayerOn && prev.overlayMode !== 'slope') {
        return { ...prev, overlayMode: 'slope' };
      }
      if (!slopeLayerOn && prev.overlayMode === 'slope') {
        return { ...prev, overlayMode: 'none' };
      }
      return prev;
    });
  }, [slopeLayerOn]);

  // Reset per-resort geo and pull cached ECMWF freezing level
  useEffect(() => {
    setIsPlayingSun(false);
    setGeo(null);
    setEcmwfFreezeM(null);

    const cached =
      getCachedEcmwfForecast(resortId, 'mid') ??
      getCachedEcmwfForecast(resortId, 'top') ??
      getCachedEcmwfForecast(resortId, 'bot');
    const cachedFreeze = getForecastFreezingLevelM(cached);
    if (cachedFreeze !== null) {
      setEcmwfFreezeM(cachedFreeze);
      setState((prev) =>
        prev.freezeSource === 'ecmwf' || !prev.freezeEnabled
          ? { ...prev, freezeElevationM: cachedFreeze, freezeSource: 'ecmwf' }
          : prev,
      );
    } else {
      // Clear stale ECMWF source tag from any previously visited resort
      setState((prev) =>
        prev.freezeSource === 'ecmwf' ? { ...prev, freezeSource: 'manual' } : prev,
      );
    }

    if (!packUrl) return;
    const ctrl = new AbortController();
    loadResortGeoElevations(resortId, packUrl, ctrl.signal)
      .then((res) => {
        if (ctrl.signal.aborted || !res) return;
        setGeo(res);
        setState((prev) => {
          if (cachedFreeze !== null || prev.freezeSource === 'ecmwf') return prev;
          return { ...prev, freezeElevationM: res.elevations.mid };
        });
      })
      .catch(() => {
        // Ignore offline/abort errors
      });
    return () => ctrl.abort();
  }, [resortId, packUrl]);

  // Listen to live ECMWF updates broadcast by useResortForecast
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<EcmwfUpdatedDetail>).detail;
      if (!detail || detail.resortId !== resortId) return;
      if (detail.geo) setGeo(detail.geo);
      const nextFreeze = getForecastFreezingLevelM(detail.forecast, detail.selectedDate);
      if (nextFreeze !== null) {
        setEcmwfFreezeM(nextFreeze);
        setState((prev) =>
          prev.freezeSource === 'ecmwf' || !prev.freezeEnabled
            ? { ...prev, freezeElevationM: nextFreeze, freezeSource: 'ecmwf' }
            : prev,
        );
      }
    };
    window.addEventListener(ECMWF_UPDATED_EVENT, handler);
    return () => window.removeEventListener(ECMWF_UPDATED_EVENT, handler);
  }, [resortId]);

  // Animate sun slider across daylight hours when playing
  useEffect(() => {
    if (!isPlayingSun || !state.sunEnabled) return;
    const lat = geo?.lat ?? 36.7;
    const lon = geo?.lon ?? 138.0;
    const pos = calculateSolarPosition(lat, lon, state.sunDate, state.sunMinutes);
    const startMin = Math.max(300, (pos.solarTimes.sunriseMinutes ?? 400) - 20);
    const endMin = Math.min(1140, (pos.solarTimes.sunsetMinutes ?? 1020) + 20);

    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      // 90 simulated minutes per real second (~8s for full winter day)
      setState((prev) => {
        if (!prev.sunEnabled) return prev;
        let nextMin = prev.sunMinutes + dtSec * 90;
        if (nextMin > endMin) nextMin = startMin;
        return { ...prev, sunMinutes: nextMin };
      });
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlayingSun, state.sunEnabled, state.sunDate, geo?.lat, geo?.lon]);

  // Push shader payload to Three.js viewer whenever state, geo, or viewer changes
  useEffect(() => {
    if (!viewer?.setTerrainAnalysis) return;
    const lat = geo?.lat ?? 36.7;
    const lon = geo?.lon ?? 138.0;
    const payload = buildTerrainAnalysisShaderPayload(state, lat, lon);
    viewer.setTerrainAnalysis(payload);
  }, [viewer, state, geo?.lat, geo?.lon]);

  const setOverlayMode = useCallback((mode: TerrainOverlayMode) => {
    setState((prev) => ({ ...prev, overlayMode: mode }));
    prevSlopeLayerRef.current = mode === 'slope';
    onSyncSlopeLayerRef.current(mode === 'slope');
  }, []);

  const setSunEnabled = useCallback((enabled: boolean) => {
    if (!enabled) setIsPlayingSun(false);
    setState((prev) => ({ ...prev, sunEnabled: enabled }));
  }, []);

  const setSunDate = useCallback((sunDate: string) => {
    setState((prev) => ({ ...prev, sunDate, sunEnabled: true }));
  }, []);

  const setSunMinutes = useCallback((sunMinutes: number) => {
    setState((prev) => ({ ...prev, sunMinutes, sunEnabled: true }));
  }, []);

  const togglePlaySun = useCallback(() => {
    setState((prev) => (prev.sunEnabled ? prev : { ...prev, sunEnabled: true }));
    setIsPlayingSun((p) => !p);
  }, []);

  const setFreezeEnabled = useCallback((enabled: boolean) => {
    setState((prev) => ({ ...prev, freezeEnabled: enabled }));
  }, []);

  const setFreezeElevationM = useCallback(
    (eleM: number, source: 'ecmwf' | 'manual' = 'manual') => {
      setState((prev) => ({
        ...prev,
        freezeEnabled: true,
        freezeElevationM: Math.round(eleM),
        freezeSource: source,
      }));
    },
    [],
  );

  const applyEcmwfFreeze = useCallback(() => {
    if (ecmwfFreezeM === null) return;
    setState((prev) => ({
      ...prev,
      freezeEnabled: true,
      freezeElevationM: ecmwfFreezeM,
      freezeSource: 'ecmwf',
    }));
  }, [ecmwfFreezeM]);

  const resetAll = useCallback(() => {
    setIsPlayingSun(false);
    setState((prev) => ({
      ...prev,
      overlayMode: 'none',
      sunEnabled: false,
      freezeEnabled: false,
    }));
    prevSlopeLayerRef.current = false;
    onSyncSlopeLayerRef.current(false);
  }, []);

  const activeCount =
    (state.overlayMode !== 'none' ? 1 : 0) +
    (state.sunEnabled ? 1 : 0) +
    (state.freezeEnabled ? 1 : 0);

  return {
    open,
    setOpen,
    toggleOpen: () => setOpen((v) => !v),
    state,
    geo,
    ecmwfFreezeM,
    activeCount,
    isPlayingSun,
    setOverlayMode,
    setSunEnabled,
    setSunDate,
    setSunMinutes,
    togglePlaySun,
    setFreezeEnabled,
    setFreezeElevationM,
    applyEcmwfFreeze,
    resetAll,
  };
}

interface TerrainAnalysisPanelProps {
  controller: TerrainAnalysisController;
  m: TerrainAnalysisMessages;
}

export function TerrainAnalysisPanel({ controller, m }: TerrainAnalysisPanelProps) {
  const {
    open,
    setOpen,
    state,
    geo,
    ecmwfFreezeM,
    activeCount,
    isPlayingSun,
    setOverlayMode,
    setSunEnabled,
    setSunDate,
    setSunMinutes,
    togglePlaySun,
    setFreezeEnabled,
    setFreezeElevationM,
    applyEcmwfFreeze,
    resetAll,
  } = controller;

  const lat = geo?.lat ?? 36.7;
  const lon = geo?.lon ?? 138.0;

  const solar = useMemo(
    () => calculateSolarPosition(lat, lon, state.sunDate, state.sunMinutes),
    [lat, lon, state.sunDate, state.sunMinutes],
  );

  if (!open) return null;

  const botM = geo?.elevations.bot ?? 400;
  const topM = geo?.elevations.top ?? 2000;
  const sliderMinM = Math.max(0, Math.floor((botM - 400) / 50) * 50);
  const sliderMaxM = Math.min(4500, Math.ceil((topM + 400) / 50) * 50);
  const freezePct = Math.max(
    0,
    Math.min(100, ((state.freezeElevationM - botM) / Math.max(1, topM - botM)) * 100),
  );
  const freezeStatus = classifyFreezeZone(state.freezeElevationM, botM, topM);

  const currentYear = Number(state.sunDate.slice(0, 4)) || new Date().getFullYear();
  const seasonPresets = [
    { label: m.presetSolstice, date: `${currentYear}-12-21` },
    { label: m.presetMidwinter, date: `${currentYear}-01-20` },
    { label: m.presetSpring, date: `${currentYear}-03-20` },
  ];

  const modes: Array<{ id: TerrainOverlayMode; label: string }> = [
    { id: 'none', label: m.modeOff },
    { id: 'slope', label: m.modeSlope },
    { id: 'avalanche', label: m.modeAvalanche },
    { id: 'aspect', label: m.modeAspect },
    { id: 'flat', label: m.modeFlat },
  ];

  const activeHint =
    state.overlayMode === 'avalanche'
      ? m.hintAvalanche
      : state.overlayMode === 'aspect'
        ? m.hintAspect
        : state.overlayMode === 'flat'
          ? m.hintFlat
          : state.overlayMode === 'slope'
            ? m.hintSlope
            : null;

  const freezeStatusText =
    freezeStatus === 'all-frozen'
      ? m.freezeAllFrozen
      : freezeStatus === 'all-above-zero'
        ? m.freezeAllWarm
        : m.freezeMidMountain;

  const freezeStatusClass =
    freezeStatus === 'all-frozen'
      ? 'is-frozen'
      : freezeStatus === 'all-above-zero'
        ? 'is-warm'
        : 'is-mid';

  return (
    <section
      className="ta-panel"
      aria-label={m.panelTitle}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="ta-header">
        <h3 className="ta-title">{m.panelTitle}</h3>
        <div className="ta-header-actions">
          {activeCount > 0 && (
            <button type="button" className="ta-reset-btn" onClick={resetAll}>
              {m.reset}
            </button>
          )}
          <button
            type="button"
            className="ta-close-btn"
            aria-label={m.close}
            onClick={() => setOpen(false)}
          >
            ✕
          </button>
        </div>
      </div>

      {/* 1. Terrain Coloring Mode */}
      <div className="ta-section">
        <div className="ta-section-head">
          <span className="ta-section-label">{m.overlayTitle}</span>
        </div>
        <div className="ta-mode-grid" role="radiogroup" aria-label={m.overlayTitle}>
          {modes.map((item) => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={state.overlayMode === item.id}
              className={`ta-mode-btn ${state.overlayMode === item.id ? 'is-active' : ''}`}
              onClick={() => setOverlayMode(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        {activeHint && <p className="ta-mode-hint">{activeHint}</p>}
      </div>

      {/* 2. Real-time Sun & Shadow Simulator */}
      <div className="ta-section">
        <div className="ta-section-head">
          <label className="ta-switch">
            <input
              type="checkbox"
              checked={state.sunEnabled}
              onChange={(e) => setSunEnabled(e.target.checked)}
            />
            <span className="ta-section-label">{m.sunTitle}</span>
          </label>
          <span className="ta-readout">
            {formatMinutesAsHHmm(state.sunMinutes)} ·{' '}
            {solar.isDaylight
              ? `${Math.round(solar.altitudeDeg)}° ${solar.compassLabel}`
              : m.sunNight}
          </span>
        </div>

        <div className="ta-control-body">
          <div className="ta-slider-row">
            <button
              type="button"
              className={`ta-play-btn ${isPlayingSun ? 'is-playing' : ''}`}
              aria-label={isPlayingSun ? m.sunPause : m.sunPlay}
              title={isPlayingSun ? m.sunPause : m.sunPlay}
              onClick={togglePlaySun}
            >
              {isPlayingSun ? '❚❚' : '▶'}
            </button>
            <input
              type="range"
              className="ta-slider"
              aria-label={m.sunTimeAria}
              min={300}
              max={1140}
              step={5}
              value={Math.round(state.sunMinutes)}
              onChange={(e) => setSunMinutes(Number(e.target.value))}
            />
          </div>

          <div className="ta-submeta">
            <span>☀ {m.sunrise} {solar.solarTimes.sunrise ?? '—'}</span>
            <span>☾ {m.sunset} {solar.solarTimes.sunset ?? '—'}</span>
          </div>

          <div className="ta-row">
            <input
              type="date"
              className="ta-date-input"
              aria-label={m.sunDateAria}
              value={state.sunDate}
              onChange={(e) => e.target.value && setSunDate(e.target.value)}
            />
            <div className="ta-chip-row">
              {seasonPresets.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className={`ta-chip ${state.sunDate === p.date ? 'is-active' : ''}`}
                  onClick={() => setSunDate(p.date)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 3. 3D 0°C Freezing Level Band */}
      <div className="ta-section">
        <div className="ta-section-head">
          <label className="ta-switch">
            <input
              type="checkbox"
              checked={state.freezeEnabled}
              onChange={(e) => setFreezeEnabled(e.target.checked)}
            />
            <span className="ta-section-label">{m.freezeTitle}</span>
          </label>
          <span className="ta-readout">{state.freezeElevationM} m</span>
        </div>

        <div className="ta-control-body">
          <div className="ta-slider-row">
            <input
              type="range"
              className="ta-slider"
              aria-label={m.freezeSliderAria}
              min={sliderMinM}
              max={sliderMaxM}
              step={50}
              value={Math.max(sliderMinM, Math.min(sliderMaxM, state.freezeElevationM))}
              onChange={(e) => setFreezeElevationM(Number(e.target.value), 'manual')}
            />
          </div>

          <div
            className="ta-freeze-bar"
            style={{ ['--freeze-pct' as string]: `${freezePct}%` }}
            aria-hidden="true"
          >
            <span className="ta-freeze-pin" />
          </div>

          <div className="ta-submeta">
            <span>{m.botLabel} {botM}m</span>
            <span className={`ta-status-pill ${freezeStatusClass}`}>{freezeStatusText}</span>
            <span>{m.topLabel} {topM}m</span>
          </div>

          {ecmwfFreezeM !== null && (
            <div className="ta-row">
              <span className="ta-mode-hint">
                ECMWF: <strong>{ecmwfFreezeM} m</strong>
                {state.freezeSource === 'ecmwf' ? ` (${m.ecmwfSynced})` : ''}
              </span>
              {state.freezeSource !== 'ecmwf' && (
                <button type="button" className="ta-chip" onClick={applyEcmwfFreeze}>
                  {m.applyEcmwf}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function terrainLegendBands(state: TerrainAnalysisState) {
  if (state.overlayMode === 'slope') return SLOPE_LEGEND_BANDS;
  if (state.overlayMode === 'avalanche') return AVALANCHE_LEGEND_BANDS;
  if (state.overlayMode === 'aspect') return ASPECT_LEGEND_BANDS;
  if (state.overlayMode === 'flat') return FLAT_LEGEND_BANDS;
  return null;
}

interface TerrainAnalysisLegendProps {
  state: TerrainAnalysisState;
  m: TerrainAnalysisMessages;
  slopeTitle: string;
}

export function TerrainAnalysisLegend({
  state,
  m,
  slopeTitle,
}: TerrainAnalysisLegendProps) {
  const bands = terrainLegendBands(state);

  const title =
    state.overlayMode === 'slope'
      ? slopeTitle
      : state.overlayMode === 'avalanche'
        ? m.legendAvalanche
        : state.overlayMode === 'aspect'
          ? m.legendAspect
          : state.overlayMode === 'flat'
            ? m.legendFlat
            : '';

  if (!bands && !state.freezeEnabled) return null;

  return (
    <>
      {bands && (
        <ul className="ta-legend-pill" aria-label={title}>
          <li className="ta-legend-title">{title}</li>
          {bands.map((b) => (
            <li key={b.label} className="ta-legend-item">
              <span
                className="ta-legend-swatch"
                style={{ background: b.color }}
                aria-hidden="true"
              />
              {b.label}
            </li>
          ))}
        </ul>
      )}
      {state.freezeEnabled && (
        <div className="ta-legend-pill" role="status">
          <span className="ta-legend-line" aria-hidden="true" />
          <span>
            {m.legendFreeze} {state.freezeElevationM}m
          </span>
        </div>
      )}
    </>
  );
}
