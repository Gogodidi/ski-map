import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CLOSING_PRESETS,
  chosenBaseId,
  closingTimeFor,
  computeLastLiftStatus,
  extractReturnBaseCandidates,
  extractStartPointCandidates,
  findNearestStartCandidate,
  formatMinutesHHmm,
  getJstCurrentMinutes,
  loadLastLiftConfig,
  parseHHmmToMinutes,
  saveLastLiftConfig,
  savedClosingMinutes,
  type ClosingTime,
  type LastLiftConfig,
  type LastLiftDifficultyFilter,
  type LastLiftStatus,
  type LiftHours,
  type ResortRunLike,
  type ReturnBaseCandidate,
} from '../../planner/lastLift.ts';
import type { LastLiftMessages } from '../locales.ts';
import { useFormat } from '../i18n.tsx';
import type { Stay } from '../../planner/myStay.ts';
import './lastLift.css';

/** In a linked area the lowest station can be a valley away from where people stay. */
const DEFAULT_BASE_LIFT: Record<string, string> = {
  paradiski: 'way/1344604210', // Transarc I, Arc 1800
};

/** Further away than this, people take a bus and the nearest lift says little. */
const STAY_LIFT_MAX_M = 3000;

export interface LastLiftPlanResult {
  steps: Array<{ kind: string; id?: string; [k: string]: unknown }>;
  durationS?: number;
  distanceM?: number;
  dropM?: number;
  liftCount?: number;
}

export interface LastLiftViewerLike {
  runs?: () => ResortRunLike[];
  planRoute?: (
    fromId: string,
    toId: string,
    opts?: { filter?: string; fromAt?: string; toAt?: string },
  ) => LastLiftPlanResult | { error: string } | null;
  setPlan?: (plan: { steps: unknown[] } | null) => void;
  exportPlanWaypoints?: (
    steps: unknown[],
  ) => Array<{ id: string; lat: number; lon: number; ele?: number; name?: string }>;
}

export interface UseLastLiftOptions {
  resortId: string;
  resortName: string;
  viewer: LastLiftViewerLike | null;
  ready: boolean;
  /** Where this person stays: its nearest lift is the way home unless they choose another. */
  stay?: Stay | null;
  /** What the resort says about its lifts today, by id. */
  hours?: Readonly<Record<string, LiftHours | undefined>>;
  onConvertToNavigation?: (title: string, steps: unknown[]) => void;
}

export interface LastLiftController {
  open: boolean;
  setOpen: (open: boolean) => void;
  toggleOpen: () => void;
  config: LastLiftConfig;
  bases: ReturnBaseCandidate[];
  starts: ReturnBaseCandidate[];
  activeBase: ReturnBaseCandidate | null;
  stay: Stay | null;
  /** The lift nearest to the stay, when one is close. */
  stayBase: ReturnBaseCandidate | null;
  baseIsChosen: boolean;
  activeStart: ReturnBaseCandidate | null;
  planResult: LastLiftPlanResult | null;
  status: LastLiftStatus;
  closing: ClosingTime;
  liftName: (id: string) => string;
  setEnabled: (enabled: boolean) => void;
  setBaseId: (id: string | null) => void;
  setFromId: (id: string | null) => void;
  setClosingMinutes: (min: number | null) => void;
  setFilter: (filter: LastLiftDifficultyFilter) => void;
  setSimulatedNowMinutes: (min: number | null) => void;
  previewRouteOnMap: () => void;
  startReturnNavigation: () => void;
  badgeText: string | null;
}

const NO_HOURS: Readonly<Record<string, LiftHours | undefined>> = {};

function defaultConfigFor(resortId: string): LastLiftConfig {
  const saved = loadLastLiftConfig(resortId);
  return {
    enabled: saved?.enabled ?? false,
    baseId: saved?.baseId ?? null,
    baseForStay: saved?.baseForStay ?? null,
    closingMinutes: savedClosingMinutes(saved),
    filter: saved?.filter ?? 'any',
    fromId: saved?.fromId ?? null,
    simulatedNowMinutes: null,
  };
}

export function useLastLift({
  resortId,
  resortName,
  viewer,
  ready,
  stay = null,
  hours = NO_HOURS,
  onConvertToNavigation,
}: UseLastLiftOptions): LastLiftController {
  const [open, setOpen] = useState(false);
  const [config, setConfig] = useState<LastLiftConfig>(() => defaultConfigFor(resortId));
  const [nowMinutes, setNowMinutes] = useState<number>(() => getJstCurrentMinutes());
  const [userGps, setUserGps] = useState<{ lat: number; lon: number } | null>(null);
  const [runsSnapshot, setRunsSnapshot] = useState<ResortRunLike[]>([]);

  useEffect(() => {
    setConfig(defaultConfigFor(resortId));
  }, [resortId]);

  // Refresh JST clock every 20 seconds
  useEffect(() => {
    const id = window.setInterval(() => setNowMinutes(getJstCurrentMinutes()), 20_000);
    return () => window.clearInterval(id);
  }, []);

  // Load runs once 3D pack is ready
  useEffect(() => {
    if (!ready || !viewer?.runs) {
      setRunsSnapshot([]);
      return;
    }
    try {
      setRunsSnapshot(viewer.runs());
    } catch {
      setRunsSnapshot([]);
    }
  }, [ready, viewer, resortId]);

  // Opportunistically read user GPS once when panel opens
  useEffect(() => {
    if (!open || typeof navigator === 'undefined' || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserGps({ lat: pos.coords.latitude, lon: pos.coords.longitude });
      },
      () => {
        // Ignore denied / unavailable geolocation
      },
      { maximumAge: 60_000, timeout: 4000 },
    );
  }, [open]);

  const bases = useMemo(() => extractReturnBaseCandidates(runsSnapshot), [runsSnapshot]);
  const starts = useMemo(() => extractStartPointCandidates(runsSnapshot), [runsSnapshot]);

  const tentativeStart = useMemo(() => {
    if (starts.length === 0) return null;
    if (config.fromId) {
      const exact = starts.find((s) => s.id === config.fromId);
      if (exact) return exact;
    }
    if (userGps) {
      const near = findNearestStartCandidate(starts, userGps.lat, userGps.lon);
      if (near) return near;
    }
    return starts[0];
  }, [starts, config.fromId, userGps]);

  const stayBase = useMemo(
    () => (stay ? findNearestStartCandidate(bases, stay.lat, stay.lon, STAY_LIFT_MAX_M) : null),
    [bases, stay],
  );
  const baseId = chosenBaseId(config, stay?.id ?? null);

  const activeBase = useMemo(() => {
    if (bases.length === 0) return null;
    if (baseId) {
      const exact = bases.find((b) => b.id === baseId);
      if (exact) return exact;
    }
    if (stayBase) return stayBase;
    const preferred = bases.find((b) => b.id === DEFAULT_BASE_LIFT[resortId]);
    if (preferred) return preferred;
    // Auto-pick the lowest-elevation base station that is actually reachable from the current start
    // (avoids picking unconnected neighboring-resort lifts inside the map bounding box).
    if (ready && viewer?.planRoute && tentativeStart) {
      for (const b of bases) {
        if (b.id === tentativeStart.id && b.at === tentativeStart.at) continue;
        try {
          const probe = viewer.planRoute(tentativeStart.id, b.id, {
            filter: config.filter,
            fromAt: tentativeStart.at,
            toAt: b.at,
          });
          if (probe && 'steps' in probe && Array.isArray(probe.steps) && probe.steps.length > 0) {
            return b;
          }
        } catch {
          // Try next base candidate
        }
      }
    }
    return bases[0];
  }, [bases, resortId, baseId, stayBase, config.filter, ready, viewer, tentativeStart]);

  const activeStart = useMemo(() => {
    if (!tentativeStart) return null;
    if (tentativeStart.id !== activeBase?.id || tentativeStart.at !== activeBase?.at) {
      return tentativeStart;
    }
    return (
      starts.find((s) => s.id !== activeBase?.id || s.at !== activeBase?.at) ?? tentativeStart
    );
  }, [tentativeStart, activeBase?.id, activeBase?.at, starts]);

  const planResult = useMemo<LastLiftPlanResult | null>(() => {
    if (!ready || !viewer?.planRoute || !activeBase || !activeStart) return null;
    if (activeStart.id === activeBase.id && activeStart.at === activeBase.at) {
      return { steps: [], durationS: 0, distanceM: 0, dropM: 0, liftCount: 0 };
    }
    try {
      const res = viewer.planRoute(activeStart.id, activeBase.id, {
        filter: config.filter,
        fromAt: activeStart.at,
        toAt: activeBase.at,
      });
      if (res && 'steps' in res && Array.isArray(res.steps)) {
        return res;
      }
      return null;
    } catch {
      return null;
    }
  }, [ready, viewer, activeBase, activeStart, config.filter]);

  const effectiveNow = config.simulatedNowMinutes ?? nowMinutes;

  const closing = useMemo(() => {
    const onTheWay = (planResult?.steps ?? []).flatMap((s) => (s.kind === 'lift' && s.id ? [s.id] : []));
    // A way home without lifts ends at the base's own lift
    return closingTimeFor(onTheWay.length > 0 || !activeBase ? onTheWay : [activeBase.id], hours, config.closingMinutes);
  }, [planResult, activeBase, hours, config.closingMinutes]);

  const status = useMemo(
    () =>
      computeLastLiftStatus({
        nowMinutes: effectiveNow,
        closingMinutes: closing.minutes,
        routeSeconds:
          typeof planResult?.durationS === 'number' ? planResult.durationS : null,
        steps: planResult?.steps,
        stopped: closing.stoppedId !== null && closing.kind !== 'chosen',
      }),
    [effectiveNow, closing, planResult],
  );

  const updateConfig = useCallback(
    (updater: (prev: LastLiftConfig) => LastLiftConfig) => {
      setConfig((prev) => {
        const next = updater(prev);
        saveLastLiftConfig(resortId, next);
        return next;
      });
    },
    [resortId],
  );

  const previewRouteOnMap = useCallback(() => {
    if (!viewer?.setPlan || !planResult || planResult.steps.length === 0) return;
    viewer.setPlan({ steps: planResult.steps });
  }, [viewer, planResult]);

  const startReturnNavigation = useCallback(() => {
    if (!planResult || planResult.steps.length === 0) return;
    previewRouteOnMap();
    if (onConvertToNavigation) {
      const label = activeBase ? `${resortName} → ${activeBase.name}` : resortName;
      onConvertToNavigation(label, planResult.steps);
      setOpen(false);
    }
  }, [planResult, previewRouteOnMap, onConvertToNavigation, activeBase, resortName]);

  const badgeText = useMemo(() => {
    if (!config.enabled) return null;
    if (status.remainingMinutes <= 0) return '0m';
    if (status.remainingMinutes >= 120) {
      const h = Math.floor(status.remainingMinutes / 60);
      const m = status.remainingMinutes % 60;
      return `${h}h${String(m).padStart(2, '0')}m`;
    }
    return `${status.remainingMinutes}m`;
  }, [config.enabled, status.remainingMinutes]);

  return {
    open,
    setOpen,
    toggleOpen: () => setOpen((v) => !v),
    config,
    bases,
    starts,
    activeBase,
    stay,
    stayBase,
    baseIsChosen: bases.some((b) => b.id === baseId),
    activeStart,
    planResult,
    status,
    closing,
    liftName: (id) => runsSnapshot.find((r) => r.id === id)?.name?.trim() ?? '',
    setEnabled: (enabled) => updateConfig((p) => ({ ...p, enabled })),
    setBaseId: (id) =>
      updateConfig((p) => ({ ...p, baseId: id, baseForStay: stay?.id ?? null, enabled: true })),
    setFromId: (fromId) => updateConfig((p) => ({ ...p, fromId })),
    setClosingMinutes: (closingMinutes) =>
      updateConfig((p) => ({ ...p, closingMinutes, enabled: true })),
    setFilter: (filter) => updateConfig((p) => ({ ...p, filter })),
    setSimulatedNowMinutes: (simulatedNowMinutes) =>
      setConfig((p) => ({ ...p, simulatedNowMinutes })),
    previewRouteOnMap,
    startReturnNavigation,
    badgeText,
  };
}

interface LastLiftPanelProps {
  controller: LastLiftController;
  m: LastLiftMessages;
  /** Text for the choice that follows the stay. */
  stayLabel?: string;
}

export function LastLiftPanel({ controller, m, stayLabel }: LastLiftPanelProps) {
  const format = useFormat();
  if (!controller.open) return null;

  const {
    config,
    bases,
    starts,
    activeBase,
    stay,
    stayBase,
    baseIsChosen,
    activeStart,
    planResult,
    status,
    closing,
    liftName,
    setBaseId,
    setFromId,
    setClosingMinutes,
    setFilter,
    previewRouteOnMap,
    startReturnNavigation,
    setOpen,
  } = controller;

  const estimated = closing.kind === 'estimate';
  const missedTitle = status.stopped
    ? liftName(closing.stoppedId ?? '')
    : status.remainingMinutes > 0
      ? m.statusTooLate
      : estimated
        ? m.statusMissedEstimate
        : m.statusMissed;
  const urgencyTitle =
    status.urgency === 'safe'
      ? estimated
        ? m.statusSafeEstimate
        : m.statusSafe
      : status.urgency === 'caution'
        ? m.statusCaution
        : status.urgency === 'urgent'
          ? m.statusUrgent
          : missedTitle;

  const time = formatMinutesHHmm(closing.minutes);
  const firstTime = closing.first && { lift: liftName(closing.first.id), time: formatMinutesHHmm(closing.first.minutes) };
  const note =
    closing.kind === 'official' && firstTime
      ? format(m.closingOfficial, firstTime)
      : estimated
        ? format(m.closingEstimate, { time })
        : firstTime && closing.first!.minutes < closing.minutes
          ? null
          : m.closingChosen;
  const warning = closing.stoppedId
    ? format(m.liftStopped, { lift: liftName(closing.stoppedId) })
    : closing.kind === 'chosen' && firstTime && closing.first!.minutes < closing.minutes
      ? format(m.closingEarlier, firstTime)
      : null;

  const formatCountdown = (mins: number) => {
    if (status.stopped) return m.notRunning;
    if (mins <= 0) return estimated ? m.closedMaybe : m.closedNow;
    const h = Math.floor(mins / 60);
    const rem = mins % 60;
    return h > 0 ? `${h}h ${String(rem).padStart(2, '0')}m` : `${rem} min`;
  };

  return (
    <section
      className="ll-panel"
      aria-label={m.panelTitle}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="ll-header">
        <h3 className="ll-title">{m.panelTitle}</h3>
        <button
          type="button"
          className="ll-close-btn"
          aria-label={m.close}
          onClick={() => setOpen(false)}
        >
          ✕
        </button>
      </div>

      {bases.length === 0 ? (
        <div className="ll-empty">{m.noLiftsHint}</div>
      ) : (
        <>
          <div className={`ll-hero is-${status.urgency}`} role="status">
            <div className="ll-hero-top">
              <span className="ll-hero-badge">{urgencyTitle}</span>
              <span className="ll-hero-badge">
                {estimated ? format(m.closingAbout, { time }) : `${m.closingAt} ${time}`}
              </span>
            </div>
            <div className="ll-hero-countdown">{formatCountdown(status.remainingMinutes)}</div>
            <div className="ll-hero-sub">
              <span>
                {m.estReturn}:{' '}
                {status.estimatedRouteMinutes !== null
                  ? `${status.estimatedRouteMinutes} min`
                  : '—'}
              </span>
              <span>
                {m.buffer}:{' '}
                {status.bufferMinutes !== null && !status.stopped
                  ? `${status.bufferMinutes >= 0 ? '+' : ''}${status.bufferMinutes} min`
                  : '—'}
              </span>
            </div>
          </div>

          {warning && <p className="ll-note is-warn">{warning}</p>}
          {note && <p className="ll-note">{note}</p>}

          <div className="ll-label-row">
            <span className="ll-label">{m.closingTimeAria}</span>
            <input
              type="time"
              className="ll-time-input"
              aria-label={m.closingTimeAria}
              value={time}
              onChange={(e) => {
                const parsed = parseHHmmToMinutes(e.target.value);
                if (parsed !== null) setClosingMinutes(parsed);
              }}
            />
          </div>

          <div className="ll-chips">
            <button
              type="button"
              className={`ll-chip ${config.closingMinutes === null ? 'is-active' : ''}`}
              aria-pressed={config.closingMinutes === null}
              onClick={() => setClosingMinutes(null)}
            >
              {m.closingAuto}
            </button>
            {CLOSING_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className={`ll-chip ${config.closingMinutes === p.minutes ? 'is-active' : ''}`}
                aria-pressed={config.closingMinutes === p.minutes}
                onClick={() => setClosingMinutes(p.minutes)}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="ll-field">
            <span className="ll-label">{m.baseLabel}</span>
            <select
              className="ll-select"
              aria-label={m.baseLabel}
              value={stayBase && !baseIsChosen ? '' : (activeBase?.id ?? '')}
              onChange={(e) => setBaseId(e.target.value || null)}
            >
              {stay && stayBase && (
                <option value="">{stayLabel ?? stay.name}</option>
              )}
              {bases.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.elevationM}m)
                </option>
              ))}
            </select>
          </div>

          <div className="ll-field">
            <span className="ll-label">{m.fromLabel}</span>
            <select
              className="ll-select"
              aria-label={m.fromLabel}
              value={config.fromId ?? ''}
              onChange={(e) => setFromId(e.target.value || null)}
            >
              <option value="">
                {m.fromAuto}
                {activeStart && !config.fromId ? ` (${activeStart.name})` : ''}
              </option>
              {starts.slice(0, 40).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.elevationM}m)
                </option>
              ))}
            </select>
          </div>

          <div className="ll-chips" role="radiogroup" aria-label={m.filterLabel}>
            {(
              [
                ['any', m.filterAny],
                ['no-advanced', m.filterNoAdv],
                ['beginner', m.filterBeginner],
              ] as const
            ).map(([fid, label]) => (
              <button
                key={fid}
                type="button"
                role="radio"
                aria-checked={config.filter === fid}
                className={`ll-chip ${config.filter === fid ? 'is-active' : ''}`}
                onClick={() => setFilter(fid)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="ll-route-summary">
            {planResult && planResult.steps.length > 0 ? (
              <>
                <strong>
                  {activeStart?.name} → {activeBase?.name}
                </strong>
                <span>
                  {status.estimatedRouteMinutes ?? '—'} min · {status.liftCount} {m.unitLifts} ·{' '}
                  {status.pisteCount} {m.unitPistes}
                  {typeof planResult.distanceM === 'number'
                    ? ` · ${(planResult.distanceM / 1000).toFixed(1)} km`
                    : ''}
                </span>
              </>
            ) : (
              <span>{m.noRouteHint}</span>
            )}
          </div>

          <div className="ll-actions">
            <button
              type="button"
              className="ll-btn"
              disabled={!planResult || planResult.steps.length === 0}
              onClick={previewRouteOnMap}
            >
              {m.showRouteBtn}
            </button>
            <button
              type="button"
              className="ll-btn is-primary"
              disabled={!planResult || planResult.steps.length === 0}
              onClick={startReturnNavigation}
            >
              {m.startNavBtn}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
