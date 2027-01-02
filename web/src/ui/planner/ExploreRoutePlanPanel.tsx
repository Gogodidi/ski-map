import { useMemo } from 'react';
import {
  formatDurationCompact,
  formatMsToJstHHmm,
  PACE_OPTIONS,
} from '../../planner/routeMath.ts';
import type {
  DayConfig,
  DaySchedule,
  PlannerWaypoint,
  RoutePreference,
  RouteSummaryStats,
  RoutingMode,
  ScheduledTrackPoint,
} from '../../types/route.ts';
import { GoogleMyLocationIcon } from '../GpsIcon.tsx';
import { useFormat } from '../i18n.tsx';
import type { PlannerMessages } from '../locales.ts';
import { ElevationProfile } from './ElevationProfile.tsx';
import { RouteWeatherPanel } from './RouteWeatherPanel.tsx';

const DAY_COLORS = ['#1d5c99', '#0d8a72', '#c26d1f', '#7a3eb1', '#b83b5e'];
const REST_OPTIONS = [0, 5, 10, 15, 20, 30, 45, 60, 90, 120] as const;

interface ExploreRoutePlanPanelProps {
  locale: string;
  msg: PlannerMessages;
  routeTitle: string;
  onRouteTitleChange: (title: string) => void;
  routeNotes: string;
  onRouteNotesChange: (notes: string) => void;
  routePreference: RoutePreference;
  onRoutePreferenceChange: (pref: RoutePreference) => void;
  pacePct: number;
  onPacePctChange: (pct: number) => void;
  addOnClick: boolean;
  onToggleAddOnClick: () => void;
  routingMode: RoutingMode;
  onRoutingModeChange: (mode: RoutingMode) => void;
  routingCount: number;
  hasFallbackLeg: boolean;
  canUndo: boolean;
  onUndo: () => void;
  onUseMyLocation: () => void;
  savedRoutesCount: number;
  onOpenSavedModal: () => void;
  onClear: () => void;
  onOutAndBack: () => void;
  onLoop: () => void;
  onImportGpx: () => void;
  onExportGpx: () => void;
  gpxSizeBytes: number;
  gmapsUrl: string | null;
  waypoints: PlannerWaypoint[];
  days: DaySchedule[];
  summary: RouteSummaryStats;
  onUpdateDayConfig: (dayIndex: number, patch: Partial<DayConfig>) => void;
  onUpdateWaypoint: (wpId: string, patch: Partial<PlannerWaypoint>, recordUndo?: boolean) => void;
  onDeleteWaypoint: (wpIndex: number) => void;
  onToggleLegMode: (legIndex: number) => void;
  onFocusWaypoint: (wp: PlannerWaypoint) => void;
  onHoverProfilePoint: (pt: ScheduledTrackPoint | null) => void;
}

function formatDateDisplay(dateStr: string, locale: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return dateStr;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  const loc = locale === 'ja' ? 'ja-JP' : locale === 'en' ? 'en-US' : locale === 'fr' ? 'fr-FR' : 'zh-TW';
  try {
    return new Intl.DateTimeFormat(loc, {
      month: 'short',
      day: 'numeric',
      weekday: 'short',
      timeZone: 'UTC',
    }).format(dt);
  } catch {
    return `${parts[1]}/${parts[2]}`;
  }
}

function formatDistanceSmart(distM: number): string {
  if (distM < 1000) return `${Math.round(distM)} m`;
  return `${(distM / 1000).toFixed(1)} km`;
}

function formatCoords(lat: number, lon: number): string {
  return `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
}

function PencilIcon({ size = 13 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
  );
}

function TentIcon({ active, size = 17 }: { active: boolean; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={active ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3.5 21 14 3" />
      <path d="M20.5 21 10 3" />
      <path d="M15.5 21 12 15l-3.5 6" />
      <path d="M2 21h20" />
    </svg>
  );
}

function SunriseIcon({ size = 15 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 2v4" />
      <path d="m4.93 10.93 1.41 1.41" />
      <path d="M2 18h2" />
      <path d="M20 18h2" />
      <path d="m19.07 10.93-1.41 1.41" />
      <path d="M22 22H2" />
      <path d="m8 6 4-4 4 4" />
      <path d="M16 18a4 4 0 0 0-8 0" />
    </svg>
  );
}

function SunsetIcon({ size = 15 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 10V2" />
      <path d="m4.93 10.93 1.41 1.41" />
      <path d="M2 18h2" />
      <path d="M20 18h2" />
      <path d="m19.07 10.93-1.41 1.41" />
      <path d="M22 22H2" />
      <path d="m16 6-4 4-4-4" />
      <path d="M16 18a4 4 0 0 0-8 0" />
    </svg>
  );
}

function CoffeeIcon({ size = 13 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M17 8h1a4 4 0 1 1 0 8h-1" />
      <path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" />
      <path d="M6 2v3" />
      <path d="M10 2v3" />
      <path d="M14 2v3" />
    </svg>
  );
}

function PinPlusIcon({ size = 15 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

function ClockIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <polyline points="12 7 12 12 15.5 14" />
    </svg>
  );
}

function CalendarIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

function FolderIcon({ size = 15 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" />
    </svg>
  );
}

function TrashIcon({ size = 15 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 6h18" />
      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    </svg>
  );
}

function UndoIcon({ size = 15 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" />
    </svg>
  );
}

function GpxIcon({ size = 17 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="6" cy="19" r="3" />
      <path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15" />
      <circle cx="18" cy="5" r="3" />
    </svg>
  );
}

function NavDiamondIcon({ size = 17 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="12 2 22 12 12 22 2 12 12 2" />
      <polyline points="12 8 16 12 12 16" />
      <line x1="8" y1="12" x2="16" y2="12" />
    </svg>
  );
}

export function ExploreRoutePlanPanel({
  locale,
  msg,
  routeTitle,
  onRouteTitleChange,
  routeNotes,
  onRouteNotesChange,
  routePreference,
  onRoutePreferenceChange,
  pacePct,
  onPacePctChange,
  addOnClick,
  onToggleAddOnClick,
  routingMode,
  onRoutingModeChange,
  routingCount,
  hasFallbackLeg,
  canUndo,
  onUndo,
  onUseMyLocation,
  savedRoutesCount,
  onOpenSavedModal,
  onClear,
  onOutAndBack,
  onLoop,
  onImportGpx,
  onExportGpx,
  gpxSizeBytes,
  gmapsUrl,
  waypoints,
  days,
  summary,
  onUpdateDayConfig,
  onUpdateWaypoint,
  onDeleteWaypoint,
  onToggleLegMode,
  onFocusWaypoint,
  onHoverProfilePoint,
}: ExploreRoutePlanPanelProps) {
  const format = useFormat();

  const startWp = waypoints[0] ?? null;
  const gpxFilename = useMemo(() => {
    const clean = (routeTitle || msg.untitledRoute)
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '_')
      .slice(0, 48);
    return `${clean || 'route'}.gpx`;
  }, [routeTitle, msg.untitledRoute]);

  const gpxSizeLabel =
    gpxSizeBytes > 0 ? `${(gpxSizeBytes / 1024).toFixed(1)} KB` : null;

  const totalTimeSec = summary.totalMovingSec + summary.totalRestSec;
  const canReturnOrLoop = waypoints.length >= 2 && routingCount === 0;

  return (
    <div className="planner-plan-flow">
      {/* 1. Top Utility Bar: Snap-to-trail switch + icon actions */}
      <div className="planner-topbar">
        <button
          type="button"
          role="switch"
          aria-checked={routingMode === 'trail'}
          className={`planner-trail-switch${routingMode === 'trail' ? ' is-on' : ''}`}
          onClick={() => onRoutingModeChange(routingMode === 'trail' ? 'straight' : 'trail')}
          title={routingMode === 'trail' ? msg.modeTrail : msg.modeStraight}
        >
          <span>{msg.snapToTrail}</span>
          <span className="planner-switch-track" aria-hidden="true">
            <span className="planner-switch-thumb" />
          </span>
        </button>

        <div className="planner-topbar-icons">
          <button
            type="button"
            className="planner-icon-btn"
            disabled={!canUndo}
            onClick={onUndo}
            title={msg.undo}
            aria-label={msg.undo}
          >
            <UndoIcon size={15} />
          </button>
          <button
            type="button"
            className="planner-icon-btn"
            onClick={onUseMyLocation}
            title={msg.useMyLocation}
            aria-label={msg.useMyLocation}
          >
            <GoogleMyLocationIcon size={15} />
          </button>
          <button
            type="button"
            className="planner-icon-btn has-badge"
            onClick={onOpenSavedModal}
            title={`${msg.savedRoutes} (${savedRoutesCount})`}
            aria-label={`${msg.savedRoutes} (${savedRoutesCount})`}
          >
            <FolderIcon size={15} />
            {savedRoutesCount > 0 && (
              <span className="planner-icon-badge">{savedRoutesCount}</span>
            )}
          </button>
          <button
            type="button"
            className="planner-icon-btn is-danger"
            disabled={waypoints.length === 0}
            onClick={onClear}
            title={msg.clear}
            aria-label={msg.clear}
          >
            <TrashIcon size={15} />
          </button>
        </div>
      </div>

      {/* 2. Tap-map hint toggle button (above route title) */}
      <button
        type="button"
        className={`planner-tap-hint${addOnClick ? ' is-active' : ''}`}
        aria-pressed={addOnClick}
        onClick={onToggleAddOnClick}
        title={msg.addOnClickHint}
      >
        <PinPlusIcon size={15} />
        <span>{addOnClick ? msg.tapMapActive : msg.tapMapToAdd}</span>
      </button>

      {/* 3. Route Title Card with Edit Pencil */}
      <label className="planner-title-wrap">
        <input
          type="text"
          className="planner-title-field"
          value={routeTitle}
          placeholder={msg.untitledRoute}
          aria-label={msg.routeTitleAria}
          onChange={(e) => onRouteTitleChange(e.target.value)}
        />
        <span className="planner-title-pencil" aria-hidden="true">
          <PencilIcon size={14} />
        </span>
      </label>

      {/* Status notices */}
      {routingCount > 0 && (
        <div className="planner-notice is-info">{msg.routingInProgress}</div>
      )}
      {hasFallbackLeg && (
        <div className="planner-notice is-warn">{msg.routingFallbackNotice}</div>
      )}

      {/* 3. Multi-day Vertical Timeline */}
      {waypoints.length === 0 ? (
        <div className="planner-empty-state">
          <strong>{msg.waypoint.emptyTitle}</strong>
          <p>{msg.waypoint.emptyHint}</p>
        </div>
      ) : (
        days.map((day) => {
          const dayColor = DAY_COLORS[day.dayIndex % DAY_COLORS.length];
          const dayTotalSec = day.movingSec + day.restSec;

          return (
            <section key={day.dayIndex} className="planner-day-section">
              {/* Day Header: 第 N 天 + 日出 */}
              <div className="planner-day-header">
                <span className="planner-day-heading">
                  <span className="planner-day-swatch" style={{ background: dayColor }} />
                  {format(msg.day.title, { day: day.dayIndex + 1 })}
                </span>
                <span className="planner-day-solar">
                  <span className="planner-solar-label">{msg.day.sunrise}</span>
                  <span className="planner-solar-ico" aria-hidden="true">
                    <SunriseIcon size={15} />
                  </span>
                  <strong>{day.sunrise ?? '—'}</strong>
                </span>
              </div>

              {/* Departure Time & Date Row */}
              <div className="planner-day-datetime">
                <label className="planner-dt-item">
                  <span className="planner-dt-ico" aria-hidden="true">
                    <ClockIcon size={14} />
                  </span>
                  <span className="planner-dt-body">
                    <span className="planner-dt-label">{msg.day.startTime}</span>
                    <span className="planner-dt-val">
                      <strong>{day.startTime}</strong>
                      <PencilIcon size={11} />
                    </span>
                  </span>
                  <input
                    type="time"
                    className="planner-dt-native"
                    aria-label={msg.day.startTime}
                    value={day.startTime}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) return;
                      onUpdateDayConfig(day.dayIndex, { startTime: val });
                    }}
                  />
                </label>

                <label className="planner-dt-item">
                  <span className="planner-dt-ico" aria-hidden="true">
                    <CalendarIcon size={14} />
                  </span>
                  <span className="planner-dt-body">
                    <span className="planner-dt-label">{msg.day.date}</span>
                    <span className="planner-dt-val">
                      <strong>{formatDateDisplay(day.date, locale)}</strong>
                      <PencilIcon size={11} />
                    </span>
                  </span>
                  <input
                    type="date"
                    className="planner-dt-native"
                    aria-label={msg.day.date}
                    value={day.date}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) return;
                      onUpdateDayConfig(day.dayIndex, { date: val });
                    }}
                  />
                </label>
              </div>

              {/* Timeline Waypoints & Segments */}
              <div className="planner-timeline">
                {day.waypointSchedules.map((ws, localIdx) => {
                  const wp = waypoints[ws.waypointIndex];
                  if (!wp) return null;
                  const isStart = ws.waypointIndex === 0;
                  const isEnd = ws.waypointIndex === waypoints.length - 1;
                  const isIntermediate = !isStart && !isEnd;
                  const isRepeatedOvernightStart = day.dayIndex > 0 && localIdx === 0;
                  const isLastInDay = localIdx === day.waypointSchedules.length - 1;
                  const prevWp = localIdx > 0 ? waypoints[ws.waypointIndex - 1] : null;
                  const prevIsIntermediate =
                    localIdx > 0 &&
                    ws.waypointIndex - 1 > 0 &&
                    ws.waypointIndex - 1 < waypoints.length - 1 &&
                    !(day.dayIndex > 0 && localIdx - 1 === 0);

                  return (
                    <div key={`${day.dayIndex}-${wp.id}-${localIdx}`}>
                      {/* Leg stats + rest editor between previous wp and current wp */}
                      {localIdx > 0 && ws.legMode && (
                        <div className="planner-tl-seg-row">
                          <div className="planner-tl-time-spacer" />
                          <div className="planner-tl-rail">
                            <span
                              className="planner-tl-line"
                              style={{ background: dayColor }}
                            />
                          </div>
                          <div className="planner-tl-seg">
                            <div className="planner-tl-seg-metrics">
                              <strong>{formatDurationCompact(ws.legDurationSec)}</strong>
                              <span>{formatDistanceSmart(ws.legDistM)}</span>
                              <span className="is-up">↑ {Math.round(ws.legAscentM)} m</span>
                              <span className="is-down">↓ {Math.round(ws.legDescentM)} m</span>
                              <button
                                type="button"
                                className={`planner-leg-toggle${
                                  ws.legMode === 'straight' ? ' is-straight' : ''
                                }`}
                                title={msg.waypoint.toggleLegMode}
                                onClick={() => onToggleLegMode(ws.waypointIndex - 1)}
                              >
                                {ws.fallbackFromTrail
                                  ? msg.waypoint.legFallback
                                  : ws.legMode === 'trail'
                                    ? msg.waypoint.legTrail
                                    : msg.waypoint.legStraight}
                              </button>
                            </div>

                            {prevWp && prevIsIntermediate && (
                              <label className="planner-tl-rest">
                                <CoffeeIcon size={12} />
                                <span>
                                  {format(msg.waypoint.restChip, { m: prevWp.restMinutes })}
                                </span>
                                <PencilIcon size={10} />
                                <select
                                  className="planner-dt-native"
                                  aria-label={msg.waypoint.rest}
                                  value={prevWp.restMinutes}
                                  onChange={(e) =>
                                    onUpdateWaypoint(prevWp.id, {
                                      restMinutes: Number(e.target.value),
                                    })
                                  }
                                >
                                  {REST_OPTIONS.map((m) => (
                                    <option key={m} value={m}>
                                      {m === 0 ? msg.waypoint.restNone : `${m}m`}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Waypoint Row */}
                      <div className="planner-tl-row">
                        <div className="planner-tl-time">
                          {formatMsToJstHHmm(ws.arrivalMs)}
                        </div>
                        <div className="planner-tl-rail">
                          {localIdx > 0 && (
                            <span
                              className="planner-tl-line is-top"
                              style={{ background: dayColor }}
                            />
                          )}
                          <button
                            type="button"
                            className={`planner-tl-pin${
                              isStart
                                ? ' is-start'
                                : isEnd
                                  ? ' is-end'
                                  : wp.isOvernight
                                    ? ' is-camp'
                                    : ''
                            }`}
                            style={
                              isStart || isEnd
                                ? { borderColor: dayColor, background: isEnd ? dayColor : '#ffffff', color: isEnd ? '#ffffff' : dayColor }
                                : wp.isOvernight
                                  ? { background: '#d97706', borderColor: '#d97706', color: '#ffffff' }
                                  : undefined
                            }
                            onClick={() => onFocusWaypoint(wp)}
                            title={msg.waypoint.dragHint}
                          >
                            {ws.waypointIndex + 1}
                          </button>
                          {!isLastInDay && (
                            <span
                              className="planner-tl-line is-bottom"
                              style={{ background: dayColor }}
                            />
                          )}
                        </div>
                        <div
                          className={`planner-tl-card${
                            isStart ? ' is-start' : isEnd ? ' is-end' : ''
                          }`}
                        >
                          <div className="planner-tl-card-main">
                            <input
                              type="text"
                              className="planner-tl-name"
                              value={wp.name}
                              onChange={(e) =>
                                onUpdateWaypoint(wp.id, { name: e.target.value })
                              }
                            />
                            <button
                              type="button"
                              className="planner-tl-sub"
                              onClick={() => onFocusWaypoint(wp)}
                            >
                              {Math.round(wp.ele)} m · {formatCoords(wp.lat, wp.lon)}
                            </button>
                          </div>

                          <div className="planner-tl-actions">
                            {isIntermediate && !isRepeatedOvernightStart && (
                              <button
                                type="button"
                                className={`planner-tl-tent${wp.isOvernight ? ' is-active' : ''}`}
                                title={
                                  wp.isOvernight
                                    ? msg.waypoint.overnightActive
                                    : msg.waypoint.overnight
                                }
                                aria-pressed={wp.isOvernight}
                                onClick={() =>
                                  onUpdateWaypoint(
                                    wp.id,
                                    { isOvernight: !wp.isOvernight },
                                    true,
                                  )
                                }
                              >
                                <TentIcon active={wp.isOvernight} size={17} />
                              </button>
                            )}
                            {!isRepeatedOvernightStart && (
                              <button
                                type="button"
                                className="planner-wp-del"
                                title={msg.waypoint.delete}
                                aria-label={msg.waypoint.delete}
                                onClick={() => onDeleteWaypoint(ws.waypointIndex)}
                              >
                                ×
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Per-day Summary Footer: 總覽 + 日落 */}
              <div className="planner-day-footer">
                <div className="planner-day-footer-head">
                  <strong>{msg.overviewTitle}</strong>
                  <span className="planner-day-solar">
                    <span className="planner-solar-label">{msg.day.sunset}</span>
                    <span className="planner-solar-ico" aria-hidden="true">
                      <SunsetIcon size={15} />
                    </span>
                    <strong>{day.sunset ?? '—'}</strong>
                  </span>
                </div>
                {day.afterSunset && (
                  <span className="planner-sunset-warn">{msg.day.afterSunset}</span>
                )}
                <div className="planner-day-footer-metrics">
                  <div className="planner-mini-metric">
                    <strong>
                      {dayTotalSec > 0 ? formatDurationCompact(dayTotalSec) : '—'}
                    </strong>
                    <span>{msg.summary.totalTime}</span>
                  </div>
                  <div className="planner-mini-metric">
                    <strong>{formatDistanceSmart(day.distance3dM)}</strong>
                    <span>{msg.terrainDist}</span>
                  </div>
                  <div className="planner-mini-metric">
                    <strong className="is-up">↑ {Math.round(day.ascentM)} m</strong>
                    <span>{msg.summary.ascent}</span>
                  </div>
                  <div className="planner-mini-metric">
                    <strong className="is-down">↓ {Math.round(day.descentM)} m</strong>
                    <span>{msg.summary.descent}</span>
                  </div>
                </div>
              </div>
            </section>
          );
        })
      )}

      {/* 5. Quick Route Actions (Out & Back / Loop) */}
      <div className="planner-quick-stack">
        <button
          type="button"
          className="planner-pill-action"
          disabled={!canReturnOrLoop}
          onClick={onOutAndBack}
        >
          <span>⇄</span>
          <span>{msg.outAndBack}</span>
        </button>
        <button
          type="button"
          className="planner-pill-action"
          disabled={!canReturnOrLoop}
          onClick={onLoop}
        >
          <span>↻</span>
          <span>{msg.loop}</span>
        </button>
      </div>

      {/* 6. Settings Row: Route Preference & Pace */}
      <div className="planner-settings-pair">
        <label className="planner-setting-card">
          <span className="planner-setting-label">{msg.routePrefLabel}</span>
          <select
            className="planner-setting-select"
            value={routePreference}
            onChange={(e) => onRoutePreferenceChange(e.target.value as RoutePreference)}
          >
            <option value="default">{msg.routePrefDefault}</option>
            <option value="mountain">{msg.routePrefMountain}</option>
            <option value="gentle">{msg.routePrefGentle}</option>
          </select>
        </label>

        <label className="planner-setting-card">
          <span className="planner-setting-label">{msg.summary.pace}</span>
          <select
            className="planner-setting-select"
            value={pacePct}
            onChange={(e) => onPacePctChange(Number(e.target.value))}
          >
            {PACE_OPTIONS.map((pct) => {
              const note =
                pct === 70
                  ? msg.summary.paceSlow
                  : pct === 100
                    ? msg.summary.paceStandard
                    : pct === 130
                      ? msg.summary.paceFast
                      : '';
              return (
                <option key={pct} value={pct}>
                  {format(msg.summary.paceOption, { pct, note })}
                </option>
              );
            })}
          </select>
        </label>
      </div>

      {/* 7. Overall Overview Card + Compact Elevation Profile */}
      <section className="planner-overview-card">
        <h3 className="planner-card-title">{msg.overviewTitle}</h3>
        <div className="planner-overview-grid">
          <div className="planner-ov-metric">
            <strong>{totalTimeSec > 0 ? formatDurationCompact(totalTimeSec) : '—'}</strong>
            <span>{msg.summary.totalTime}</span>
          </div>
          <div className="planner-ov-metric">
            <strong>{formatDistanceSmart(summary.totalDistance3dM)}</strong>
            <span>{msg.terrainDist}</span>
          </div>
          <div className="planner-ov-metric">
            <strong className="is-up">{Math.round(summary.totalAscentM)} m</strong>
            <span>{msg.summary.ascent}</span>
          </div>
          <div className="planner-ov-metric">
            <strong className="is-down">{Math.round(summary.totalDescentM)} m</strong>
            <span>{msg.summary.descent}</span>
          </div>
          <div className="planner-ov-metric">
            <strong>{waypoints.length > 0 ? `${Math.round(summary.maxEleM)} m` : '—'}</strong>
            <span>{msg.highestPoint}</span>
          </div>
          <div className="planner-ov-metric">
            <strong>{waypoints.length > 0 ? `${Math.round(summary.minEleM)} m` : '—'}</strong>
            <span>{msg.lowestPoint}</span>
          </div>
        </div>

        <div className="planner-ov-ele-head">{msg.elevationTitle}</div>
        <div className="planner-ov-ele-box">
          <ElevationProfile
            days={days}
            msg={msg.elevation}
            onHoverPoint={onHoverProfilePoint}
            compact
          />
        </div>
      </section>

      {/* 8. Route Notes Card */}
      <section className="planner-notes-card">
        <h3 className="planner-card-title">{msg.notesTitle}</h3>
        <textarea
          className="planner-notes-textarea"
          rows={3}
          value={routeNotes}
          placeholder={msg.notesPlaceholder}
          onChange={(e) => onRouteNotesChange(e.target.value)}
        />
      </section>

      {/* 9. Inline En-Route Weather Matrix Card */}
      <section className="planner-weather-card">
        <RouteWeatherPanel
          days={days}
          msg={msg.weather}
          dayMsgTitle={msg.day.title}
          layout="horizontal"
          locale={locale}
        />
      </section>

      {/* 10. GPX & Start Navigation Utility Card */}
      <section className="planner-util-card">
        <div className="planner-util-row">
          <span className="planner-util-ico" aria-hidden="true">
            <GpxIcon size={17} />
          </span>
          <div className="planner-util-body">
            <strong>{msg.gpxFileTitle}</strong>
            <span>
              {waypoints.length > 0
                ? `${gpxFilename}${gpxSizeLabel ? ` · ${gpxSizeLabel}` : ''}`
                : msg.waypoint.emptyTitle}
            </span>
          </div>
          <div className="planner-util-btns">
            <button type="button" className="planner-pill-btn" onClick={onImportGpx}>
              {msg.importBtn}
            </button>
            <button
              type="button"
              className="planner-pill-btn"
              disabled={waypoints.length === 0}
              onClick={onExportGpx}
            >
              {msg.exportBtn}
            </button>
          </div>
        </div>

        {startWp && gmapsUrl && (
          <div className="planner-util-row">
            <span className="planner-util-ico" aria-hidden="true">
              <NavDiamondIcon size={17} />
            </span>
            <div className="planner-util-body">
              <strong>{msg.startPointTitle}</strong>
              <span>{formatCoords(startWp.lat, startWp.lon)}</span>
            </div>
            <a
              href={gmapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="planner-pill-btn"
            >
              {msg.navigateBtn}
            </a>
          </div>
        )}
      </section>
    </div>
  );
}
