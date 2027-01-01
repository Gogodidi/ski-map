import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import catalogRaw from '../../data/resortsCatalog.json';
import { getLocalizedResortName } from '../../data/resortMetadata.ts';
import type { ThreeHeatmapRenderPayload } from '../../engine/threeHeatmapOverlay.ts';
import {
  downloadPosterDataUrl,
  renderSeasonPosterDataUrl,
  type PosterAspectRatio,
} from '../../planner/seasonPosterCanvas.ts';
import {
  buildDemoSeasonActivitiesForResort,
  buildSeasonActivityRecord,
  clearSeasonActivities,
  computeHeatmapGrid,
  computeRunBagging,
  computeSeasonSummary,
  DENSITY_LEGEND_BANDS,
  deleteSeasonActivity,
  importActivitiesFromReliveProjects,
  listSeasonActivities,
  parseTrackXmlFile,
  saveSeasonActivities,
  type HeatmapColorMode,
  type ResortPisteGeometry,
  type RunBaggingSummary,
  type SeasonActivityRecord,
  type SeasonRecapSummary,
} from '../../planner/seasonRecap.ts';
import type { SeasonHeatmapMessages, SupportedLocale } from '../locales.ts';
import './seasonHeatmap.css';

const CATALOG_NAME_BY_ID: ReadonlyMap<string, string> = new Map(
  ((catalogRaw as unknown as { resorts?: Array<{ id: string; name: string }> }).resorts ?? []).map(
    (r) => [r.id, r.name],
  ),
);

export interface SeasonHeatmapViewerLike {
  setSeasonHeatmap?: (payload: ThreeHeatmapRenderPayload | null) => void;
  pisteGeometries?: () => {
    origin: { lat: number; lon: number } | null;
    pistes: ResortPisteGeometry[];
    surface: (x: number, z: number) => number;
  };
  captureCanvasDataUrl?: () => string | null;
  select?: (sel: { kind: string; id: string }) => void;
}

export interface UseSeasonHeatmapOptions {
  resortId: string;
  resortName: string;
  viewer: SeasonHeatmapViewerLike | null;
  ready: boolean;
  allResorts?: boolean;
}

export type SeasonPanelTab = 'heatmap' | 'bagging' | 'wrapped';

export interface SeasonHeatmapController {
  open: boolean;
  setOpen: (open: boolean) => void;
  toggleOpen: () => void;
  tab: SeasonPanelTab;
  setTab: (tab: SeasonPanelTab) => void;
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  colorMode: HeatmapColorMode;
  setColorMode: (mode: HeatmapColorMode) => void;
  includeLifts: boolean;
  setIncludeLifts: (inc: boolean) => void;
  seasonFilter: string;
  setSeasonFilter: (season: string) => void;
  availableSeasons: string[];
  activities: SeasonActivityRecord[];
  resortActivities: SeasonActivityRecord[];
  summary: SeasonRecapSummary;
  runBagging: RunBaggingSummary;
  posterAspect: PosterAspectRatio;
  setPosterAspect: (aspect: PosterAspectRatio) => void;
  busy: boolean;
  statusMsg: string | null;
  statusIsError: boolean;
  importFiles: (files: FileList | File[]) => Promise<void>;
  importFromRelive: () => Promise<void>;
  loadDemoSeason: () => Promise<void>;
  removeActivity: (id: string) => Promise<void>;
  clearAll: () => Promise<void>;
  exportPoster: (labels: {
    eyebrow: string;
    days: string;
    vertical: string;
    distance: string;
    runs: string;
    topSpeed: string;
    resorts: string;
    runBagging: string;
    footer: string;
  }) => Promise<void>;
  focusPiste: (pisteId: string) => void;
}

export function useSeasonHeatmap({
  resortId,
  resortName,
  viewer,
  ready,
  allResorts = false,
}: UseSeasonHeatmapOptions): SeasonHeatmapController {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<SeasonPanelTab>('heatmap');
  const [enabled, setEnabled] = useState(false);
  const [colorMode, setColorMode] = useState<HeatmapColorMode>('density');
  const [includeLifts, setIncludeLifts] = useState(false);
  const [seasonFilter, setSeasonFilter] = useState<string>('all');
  const [activities, setActivities] = useState<SeasonActivityRecord[]>([]);
  const [posterAspect, setPosterAspect] = useState<PosterAspectRatio>('9:16');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [statusIsError, setStatusIsError] = useState(false);
  const [pisteSnapshot, setPisteSnapshot] = useState<{
    origin: { lat: number; lon: number } | null;
    pistes: ResortPisteGeometry[];
    surface: (x: number, z: number) => number;
  }>({ origin: null, pistes: [], surface: () => 0 });

  // Load persisted activities from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    listSeasonActivities()
      .then((items) => {
        if (!cancelled) setActivities(items);
      })
      .catch(() => {
        // Ignore storage read errors
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Refresh piste geometry snapshot once 3D viewer pack is ready
  useEffect(() => {
    if (!ready || !viewer?.pisteGeometries) {
      setPisteSnapshot({ origin: null, pistes: [], surface: () => 0 });
      return;
    }
    setPisteSnapshot(viewer.pisteGeometries());
  }, [ready, viewer, resortId]);

  const availableSeasons = useMemo(() => {
    const keys = Array.from(new Set(activities.map((a) => a.seasonKey)));
    keys.sort((a, b) => b.localeCompare(a));
    return keys;
  }, [activities]);

  const filteredActivities = useMemo(
    () =>
      seasonFilter === 'all'
        ? activities
        : activities.filter((a) => a.seasonKey === seasonFilter),
    [activities, seasonFilter],
  );

  const resortActivities = useMemo(
    () =>
      allResorts
        ? filteredActivities
        : filteredActivities.filter((a) => !a.resortId || a.resortId === resortId),
    [allResorts, filteredActivities, resortId],
  );

  const heatmapGrid = useMemo(() => {
    if (!enabled || resortActivities.length === 0) {
      return { tracks: [], maxPasses: 0, totalSamplePoints: 0 };
    }
    return computeHeatmapGrid(resortActivities, {
      includeLifts,
      originLat: pisteSnapshot.origin?.lat,
      originLon: pisteSnapshot.origin?.lon,
    });
  }, [enabled, resortActivities, includeLifts, pisteSnapshot.origin?.lat, pisteSnapshot.origin?.lon]);

  // Push heatmap payload to Three.js overlay
  useEffect(() => {
    if (!viewer?.setSeasonHeatmap) return;
    if (!enabled || heatmapGrid.tracks.length === 0) {
      viewer.setSeasonHeatmap({ enabled: false, colorMode, tracks: [] });
      return;
    }
    viewer.setSeasonHeatmap({
      enabled: true,
      colorMode,
      tracks: heatmapGrid.tracks,
    });
  }, [viewer, enabled, colorMode, heatmapGrid]);

  const summary = useMemo(
    () => computeSeasonSummary(activities, seasonFilter),
    [activities, seasonFilter],
  );

  const runBagging = useMemo(() => {
    if (!pisteSnapshot.origin || pisteSnapshot.pistes.length === 0) {
      return {
        totalRuns: 0,
        completedRuns: 0,
        completionPct: 0,
        byLevel: {
          1: { total: 0, completed: 0 },
          2: { total: 0, completed: 0 },
          3: { total: 0, completed: 0 },
        },
        items: [],
      };
    }
    return computeRunBagging(pisteSnapshot.pistes, resortActivities, pisteSnapshot.origin);
  }, [pisteSnapshot.origin, pisteSnapshot.pistes, resortActivities]);

  const setNotice = useCallback((msg: string | null, isError = false) => {
    setStatusMsg(msg);
    setStatusIsError(isError);
  }, []);

  const importFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;
      setBusy(true);
      setNotice(null);
      try {
        const parsedRecords: SeasonActivityRecord[] = [];
        for (const f of list) {
          const text = await f.text();
          const fallbackTitle = f.name.replace(/\.(gpx|tcx|xml)$/i, '');
          const { title, points } = parseTrackXmlFile(text, fallbackTitle);
          parsedRecords.push(buildSeasonActivityRecord({ title, points }));
        }
        await saveSeasonActivities(parsedRecords);
        const nextAll = await listSeasonActivities();
        setActivities(nextAll);
        setEnabled(true);
        setNotice(`+${parsedRecords.length}`);
      } catch (err) {
        setNotice(err instanceof Error ? err.message : 'Import failed', true);
      } finally {
        setBusy(false);
      }
    },
    [setNotice],
  );

  const importFromRelive = useCallback(async () => {
    setBusy(true);
    setNotice(null);
    try {
      const imported = await importActivitiesFromReliveProjects();
      const nextAll = await listSeasonActivities();
      setActivities(nextAll);
      if (imported.length > 0) {
        setEnabled(true);
        setNotice(`+${imported.length}`);
      } else {
        setNotice('0', false);
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Import failed', true);
    } finally {
      setBusy(false);
    }
  }, [setNotice]);

  const setTabAndClearNotice = useCallback((nextTab: SeasonPanelTab) => {
    setTab(nextTab);
    setStatusMsg(null);
  }, []);

  const loadDemoSeason = useCallback(async () => {
    if (!pisteSnapshot.origin || pisteSnapshot.pistes.length === 0) {
      setNotice('No piste geometry available', true);
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      // Remove any older demo records for this resort first
      const existing = await listSeasonActivities();
      for (const act of existing) {
        if (act.isDemo && act.resortId === resortId) {
          await deleteSeasonActivity(act.id);
        }
      }
      const demos = buildDemoSeasonActivitiesForResort(
        resortId,
        pisteSnapshot.pistes,
        pisteSnapshot.origin,
        pisteSnapshot.surface,
      );
      await saveSeasonActivities(demos);
      const nextAll = await listSeasonActivities();
      setActivities(nextAll);
      setEnabled(true);
      setNotice(`+${demos.length}`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Demo load failed', true);
    } finally {
      setBusy(false);
    }
  }, [resortId, pisteSnapshot, setNotice]);

  const removeActivity = useCallback(async (id: string) => {
    await deleteSeasonActivity(id);
    const nextAll = await listSeasonActivities();
    setActivities(nextAll);
  }, []);

  const clearAll = useCallback(async () => {
    await clearSeasonActivities();
    setActivities([]);
    setEnabled(false);
    setNotice(null);
  }, [setNotice]);

  const exportPoster = useCallback(
    async (labels: {
      eyebrow: string;
      days: string;
      vertical: string;
      distance: string;
      runs: string;
      topSpeed: string;
      resorts: string;
      runBagging: string;
      footer: string;
    }) => {
      setBusy(true);
      setNotice(null);
      try {
        const backdrop = viewer?.captureCanvasDataUrl?.() ?? null;
        const seasonSubtitle =
          seasonFilter === 'all' ? `${resortName} · All Seasons` : `${resortName} · ${seasonFilter}`;
        const dataUrl = await renderSeasonPosterDataUrl({
          aspect: posterAspect,
          title: resortName,
          subtitle: seasonSubtitle,
          summary,
          runBagging: runBagging.totalRuns > 0 ? runBagging : null,
          backdropDataUrl: backdrop,
          labels,
        });
        const safeResort = resortId.replace(/[^a-z0-9-_]+/gi, '_');
        downloadPosterDataUrl(dataUrl, `season-recap-${safeResort}-${posterAspect.replace(':', 'x')}.png`);
        setNotice('PNG');
      } catch (err) {
        setNotice(err instanceof Error ? err.message : 'Poster export failed', true);
      } finally {
        setBusy(false);
      }
    },
    [viewer, seasonFilter, resortName, resortId, summary, runBagging, posterAspect, setNotice],
  );

  const focusPiste = useCallback(
    (pisteId: string) => {
      viewer?.select?.({ kind: 'piste', id: pisteId });
    },
    [viewer],
  );

  return {
    open,
    setOpen,
    toggleOpen: () => setOpen((v) => !v),
    tab,
    setTab: setTabAndClearNotice,
    enabled,
    setEnabled,
    colorMode,
    setColorMode,
    includeLifts,
    setIncludeLifts,
    seasonFilter,
    setSeasonFilter,
    availableSeasons,
    activities,
    resortActivities,
    summary,
    runBagging,
    posterAspect,
    setPosterAspect,
    busy,
    statusMsg,
    statusIsError,
    importFiles,
    importFromRelive,
    loadDemoSeason,
    removeActivity,
    clearAll,
    exportPoster,
    focusPiste,
  };
}

interface SeasonHeatmapPanelProps {
  controller: SeasonHeatmapController;
  m: SeasonHeatmapMessages;
  locale: SupportedLocale;
  hideDemo?: boolean;
  embedded?: boolean;
}

const LEVEL_COLORS: Record<number, string> = {
  1: '#178a4c',
  1.5: '#1a66d9',
  2: '#d93a22',
  3: '#0f1720',
};

export function SeasonHeatmapPanel({
  controller,
  m,
  locale,
  hideDemo = false,
  embedded = false,
}: SeasonHeatmapPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [bagFilter, setBagFilter] = useState<'all' | 'done' | 'todo'>('all');

  if (!embedded && !controller.open) return null;

  const {
    tab,
    setTab,
    enabled,
    setEnabled,
    colorMode,
    setColorMode,
    includeLifts,
    setIncludeLifts,
    seasonFilter,
    setSeasonFilter,
    availableSeasons,
    resortActivities,
    summary,
    runBagging,
    posterAspect,
    setPosterAspect,
    busy,
    statusMsg,
    statusIsError,
    importFiles,
    importFromRelive,
    loadDemoSeason,
    removeActivity,
    clearAll,
    exportPoster,
    focusPiste,
    setOpen,
  } = controller;

  const filteredPistes = runBagging.items.filter((item) => {
    if (bagFilter === 'done') return item.completed;
    if (bagFilter === 'todo') return !item.completed;
    return true;
  });

  const handleExportPoster = () => {
    void exportPoster({
      eyebrow: m.posterEyebrow,
      days: m.statDays,
      vertical: m.statVertical,
      distance: m.statDistance,
      runs: m.statRuns,
      topSpeed: m.statTopSpeed,
      resorts: m.statResorts,
      runBagging: m.baggingTitle,
      footer: '3D Ski Resort Map · Season Heatmap',
    });
  };

  return (
    <section
      className={`sh-panel${embedded ? ' is-embedded' : ''}`}
      aria-label={m.panelTitle}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {!embedded && (
        <div className="sh-header">
          <h3 className="sh-title">{m.panelTitle}</h3>
          <button
            type="button"
            className="sh-close-btn"
            aria-label={m.close}
            onClick={() => setOpen(false)}
          >
            ✕
          </button>
        </div>
      )}

      <div className="sh-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'heatmap'}
          className={`sh-tab ${tab === 'heatmap' ? 'is-active' : ''}`}
          onClick={() => setTab('heatmap')}
        >
          {m.tabHeatmap}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'bagging'}
          className={`sh-tab ${tab === 'bagging' ? 'is-active' : ''}`}
          onClick={() => setTab('bagging')}
        >
          {m.tabBagging}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'wrapped'}
          className={`sh-tab ${tab === 'wrapped' ? 'is-active' : ''}`}
          onClick={() => setTab('wrapped')}
        >
          {m.tabWrapped}
        </button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".gpx,.tcx,.xml,application/gpx+xml,text/xml,application/xml,application/octet-stream"
        style={{ display: 'none' }}
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void importFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {tab === 'heatmap' && (
        <>
          <div className="sh-row">
            <label className="sh-switch">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              <span>{m.showHeatmap}</span>
            </label>
            <label className="sh-switch">
              <input
                type="checkbox"
                checked={includeLifts}
                onChange={(e) => setIncludeLifts(e.target.checked)}
              />
              <span>{m.includeLifts}</span>
            </label>
          </div>

          <div className="sh-mode-row" role="radiogroup" aria-label={m.colorModeLabel}>
            {(
              [
                ['density', m.modeDensity],
                ['speed', m.modeSpeed],
                ['day', m.modeDay],
              ] as const
            ).map(([modeId, label]) => (
              <button
                key={modeId}
                type="button"
                role="radio"
                aria-checked={colorMode === modeId}
                className={`sh-pill-btn ${colorMode === modeId ? 'is-active' : ''}`}
                onClick={() => {
                  setColorMode(modeId);
                  if (!enabled && resortActivities.length > 0) setEnabled(true);
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="sh-action-row">
            <button
              type="button"
              className="sh-btn is-primary"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              + {m.importGpx}
            </button>
            <button
              type="button"
              className="sh-btn"
              disabled={busy}
              onClick={() => void importFromRelive()}
            >
              {m.importRelive}
            </button>
            {resortActivities.length > 0 && (
              <button
                type="button"
                className="sh-btn is-danger"
                disabled={busy}
                onClick={() => void clearAll()}
              >
                {m.clearAll}
              </button>
            )}
          </div>

          {statusMsg && (
            <div className={`sh-status-msg ${statusIsError ? 'is-error' : ''}`}>
              {statusIsError
                ? statusMsg
                : statusMsg === '0'
                  ? m.reliveEmptyHint
                  : statusMsg === 'PNG'
                    ? m.posterDone
                    : `${m.importedPrefix} ${statusMsg}`}
            </div>
          )}

          {resortActivities.length === 0 ? (
            <div className="sh-empty">
              <span>{m.emptyHint}</span>
              {!hideDemo && (
                <button
                  type="button"
                  className="sh-btn"
                  disabled={busy}
                  onClick={() => void loadDemoSeason()}
                >
                  {m.loadDemo}
                </button>
              )}
            </div>
          ) : (
            <div className="sh-list">
              {resortActivities.map((act) => (
                <div key={act.id} className="sh-activity-item">
                  <div className="sh-activity-main">
                    <span className="sh-activity-title">{act.title}</span>
                    <span className="sh-activity-meta">
                      {act.dateStr} · {act.stats.runCount} {m.unitRuns} · ↓
                      {act.stats.totalDescentM}m · {act.stats.maxSpeedKmh} km/h
                    </span>
                  </div>
                  <button
                    type="button"
                    className="sh-del-btn"
                    aria-label={m.deleteActivity}
                    onClick={() => void removeActivity(act.id)}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'bagging' && (
        <>
          <div className="sh-bagging-hero">
            <div className="sh-bagging-top">
              <span className="sh-bagging-pct">{runBagging.completionPct}%</span>
              <span className="sh-bagging-count">
                {runBagging.completedRuns} / {runBagging.totalRuns} {m.unitPistes}
              </span>
            </div>
            <div className="sh-progress-track">
              <div
                className="sh-progress-fill"
                style={{ width: `${runBagging.completionPct}%` }}
              />
            </div>
            <div className="sh-level-pills">
              {[1, 2, 3].map((lvl) => {
                const st = runBagging.byLevel[lvl];
                if (!st || st.total === 0) return null;
                const lbl = lvl === 1 ? m.lvlBeginner : lvl === 2 ? m.lvlIntermediate : m.lvlAdvanced;
                return (
                  <span key={lvl} className="sh-level-pill">
                    {lbl} {st.completed}/{st.total}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="sh-mode-row">
            {(
              [
                ['all', `${m.filterAll} (${runBagging.totalRuns})`],
                ['done', `${m.filterDone} (${runBagging.completedRuns})`],
                ['todo', `${m.filterTodo} (${runBagging.totalRuns - runBagging.completedRuns})`],
              ] as const
            ).map(([fid, label]) => (
              <button
                key={fid}
                type="button"
                className={`sh-pill-btn ${bagFilter === fid ? 'is-active' : ''}`}
                onClick={() => setBagFilter(fid)}
              >
                {label}
              </button>
            ))}
          </div>

          {runBagging.totalRuns === 0 ? (
            <div className="sh-empty">{m.noPistesHint}</div>
          ) : (
            <div className="sh-list">
              {filteredPistes.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`sh-piste-item ${p.completed ? 'is-done' : ''}`}
                  onClick={() => focusPiste(p.id)}
                >
                  <span className="sh-piste-left">
                    <span
                      className="sh-diff-dot"
                      style={{ background: LEVEL_COLORS[p.level] ?? '#526b80' }}
                    />
                    <span className="sh-piste-name">
                      {p.completed ? '✓ ' : ''}
                      {p.name}
                    </span>
                  </span>
                  <span className="sh-piste-stat">
                    {p.completed
                      ? `${p.rideCount}× · ${p.maxSpeedKmh} km/h`
                      : `${(p.length / 1000).toFixed(1)} km`}
                  </span>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'wrapped' && (
        <>
          <div className="sh-row">
            <span className="sh-stat-label">{m.seasonLabel}</span>
            <select
              className="sh-select"
              aria-label={m.seasonLabel}
              value={seasonFilter}
              onChange={(e) => setSeasonFilter(e.target.value)}
            >
              <option value="all">{m.allSeasons}</option>
              {availableSeasons.map((sk) => (
                <option key={sk} value={sk}>
                  {sk}
                </option>
              ))}
            </select>
          </div>

          <div className="sh-stat-grid">
            <div className="sh-stat-card">
              <span className="sh-stat-label">{m.statDays}</span>
              <span className="sh-stat-val">{summary.activeDays}</span>
            </div>
            <div className="sh-stat-card">
              <span className="sh-stat-label">{m.statVertical}</span>
              <span className="sh-stat-val">{summary.totalDescentM.toLocaleString()} m</span>
            </div>
            <div className="sh-stat-card">
              <span className="sh-stat-label">{m.statDistance}</span>
              <span className="sh-stat-val">{(summary.totalDistanceM / 1000).toFixed(1)} km</span>
            </div>
            <div className="sh-stat-card">
              <span className="sh-stat-label">{m.statRuns}</span>
              <span className="sh-stat-val">{summary.totalRuns}</span>
            </div>
            <div className="sh-stat-card">
              <span className="sh-stat-label">{m.statTopSpeed}</span>
              <span className="sh-stat-val">{summary.maxSpeedKmh.toFixed(1)} km/h</span>
            </div>
            <div className="sh-stat-card">
              <span className="sh-stat-label">{m.statResorts}</span>
              <span className="sh-stat-val">
                {summary.resortsUnlocked} / {summary.totalCatalogResorts}
              </span>
            </div>
          </div>

          {summary.resortVisits.length > 0 && (
            <div className="sh-list" style={{ maxHeight: 110 }}>
              {summary.resortVisits.map((rv) => (
                <div key={rv.resortId} className="sh-activity-item">
                  <span className="sh-activity-title">
                    {getLocalizedResortName(
                      rv.resortId,
                      CATALOG_NAME_BY_ID.get(rv.resortId) ?? rv.resortId,
                      locale,
                    )}
                  </span>
                  <span className="sh-activity-meta">
                    {rv.days}d · ↓{rv.descentM.toLocaleString()}m
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="sh-poster-box">
            <div className="sh-row">
              <span className="sh-stat-label">{m.posterRatio}</span>
              <div className="sh-mode-row" style={{ width: 150 }}>
                <button
                  type="button"
                  className={`sh-pill-btn ${posterAspect === '9:16' ? 'is-active' : ''}`}
                  onClick={() => setPosterAspect('9:16')}
                >
                  9:16
                </button>
                <button
                  type="button"
                  className={`sh-pill-btn ${posterAspect === '1:1' ? 'is-active' : ''}`}
                  onClick={() => setPosterAspect('1:1')}
                >
                  1:1
                </button>
              </div>
            </div>
            <button
              type="button"
              className="sh-btn is-primary"
              disabled={busy || summary.activityCount === 0}
              onClick={handleExportPoster}
            >
              {m.exportPoster}
            </button>
            {statusMsg === 'PNG' && <div className="sh-status-msg">{m.posterDone}</div>}
          </div>
        </>
      )}
    </section>
  );
}

interface SeasonHeatmapLegendProps {
  enabled: boolean;
  colorMode: HeatmapColorMode;
  activityCount: number;
  m: SeasonHeatmapMessages;
}

export function SeasonHeatmapLegend({
  enabled,
  colorMode,
  activityCount,
  m,
}: SeasonHeatmapLegendProps) {
  if (!enabled || activityCount === 0) return null;
  return (
    <div className="sh-legend-pill" role="status">
      <strong>{m.legendTitle}</strong>
      {colorMode === 'density' ? (
        <>
          <span>{DENSITY_LEGEND_BANDS[0].label}</span>
          <span className="sh-legend-grad" aria-hidden="true" />
          <span>{DENSITY_LEGEND_BANDS[DENSITY_LEGEND_BANDS.length - 1].label}</span>
        </>
      ) : colorMode === 'speed' ? (
        <span>{m.legendSpeed}</span>
      ) : (
        <span>
          {activityCount} {m.legendDays}
        </span>
      )}
    </div>
  );
}
