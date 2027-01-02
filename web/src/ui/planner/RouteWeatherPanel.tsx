import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchRouteWeatherForecast,
  type RouteWeatherResult,
} from '../../planner/routeWeather.ts';
import type { DaySchedule, RouteWeatherSample } from '../../types/route.ts';
import { useFormat } from '../i18n.tsx';
import type { PlannerMessages } from '../locales.ts';

interface RouteWeatherPanelProps {
  days: DaySchedule[];
  msg: PlannerMessages['weather'];
  dayMsgTitle: string;
  layout?: 'horizontal' | 'vertical';
  locale?: string;
}

function formatTemp(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  const r = Math.round(val);
  return `${r}°`;
}

function formatTempDec(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  const r = Math.round(val * 10) / 10;
  return `${r > 0 ? '+' : ''}${r.toFixed(1)}°`;
}

function formatVal(val: number | null, unit = ''): string {
  if (val === null || !Number.isFinite(val)) return '—';
  return `${val.toFixed(1)}${unit}`;
}

function windCompass(deg: number | null): string {
  if (deg === null || !Number.isFinite(deg)) return '';
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const norm = ((deg % 360) + 360) % 360;
  return dirs[Math.round(norm / 45) % 8];
}

function formatUpdatedTime(ts: number): string {
  return new Intl.DateTimeFormat('sv-SE', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(ts));
}

function formatDayHeaderLabel(dateStr: string, locale: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return dateStr;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  const loc = locale === 'ja' ? 'ja-JP' : locale === 'en' ? 'en-US' : locale === 'fr' ? 'fr-FR' : 'zh-TW';
  try {
    return new Intl.DateTimeFormat(loc, {
      month: 'numeric',
      day: 'numeric',
      weekday: 'short',
      timeZone: 'UTC',
    }).format(dt);
  } catch {
    return `${parts[1]}/${parts[2]}`;
  }
}

function deriveWeatherIcon(sample: RouteWeatherSample): string {
  const hour = Number(sample.hourLabel.slice(0, 2));
  const isNight = Number.isFinite(hour) && (hour >= 18 || hour < 5);
  if (sample.snowfallCm !== null && sample.snowfallCm >= 0.1) return '🌨';
  if (sample.precipMm !== null && sample.precipMm >= 0.2) return '🌧';
  if (sample.snowfallCm !== null && sample.snowfallCm > 0) return isNight ? '☁' : '⛅';
  if (sample.precipMm !== null && sample.precipMm > 0) return isNight ? '☁' : '⛅';
  if (isNight) return '🌙';
  return '☀';
}

function tempCellStyle(tempC: number | null): React.CSSProperties | undefined {
  if (tempC === null || !Number.isFinite(tempC)) return undefined;
  if (tempC <= -12) return { background: '#dbeafe', color: '#1e3a8a', fontWeight: 700 };
  if (tempC <= -4) return { background: '#e8f1fd', color: '#10497f', fontWeight: 700 };
  if (tempC <= 0) return { background: '#f0f7ff', color: '#10497f', fontWeight: 700 };
  if (tempC >= 20) return { background: '#fef2f2', color: '#991b1b', fontWeight: 700 };
  if (tempC >= 12) return { background: '#fff7ed', color: '#9a3412', fontWeight: 600 };
  return { background: '#f8fafc', color: '#334155', fontWeight: 600 };
}

function snowCellStyle(cm: number | null): React.CSSProperties | undefined {
  if (cm === null || !Number.isFinite(cm) || cm <= 0) return undefined;
  if (cm >= 5) return { background: '#1d5c99', color: '#ffffff', fontWeight: 700 };
  if (cm >= 1) return { background: '#93c5fd', color: '#0f2d4a', fontWeight: 700 };
  return { background: '#dbeafe', color: '#10497f', fontWeight: 600 };
}

function depthCellStyle(cm: number | null): React.CSSProperties | undefined {
  if (cm === null || !Number.isFinite(cm) || cm <= 0) return undefined;
  if (cm >= 80) return { background: '#1d5c99', color: '#ffffff', fontWeight: 700 };
  if (cm >= 30) return { background: '#3b82f6', color: '#ffffff', fontWeight: 700 };
  return { background: '#bfdbfe', color: '#10497f', fontWeight: 600 };
}

function gustCellStyle(gustMs: number | null): React.CSSProperties | undefined {
  if (gustMs === null || !Number.isFinite(gustMs)) return undefined;
  if (gustMs >= 16) return { background: '#dc2626', color: '#ffffff', fontWeight: 700 };
  if (gustMs >= 12) return { background: '#f97316', color: '#ffffff', fontWeight: 700 };
  if (gustMs >= 8) return { background: '#f59e0b', color: '#18334b', fontWeight: 700 };
  return { background: '#dcfce7', color: '#166534', fontWeight: 600 };
}

export function RouteWeatherPanel({
  days,
  msg,
  dayMsgTitle,
  layout = 'horizontal',
  locale = 'zh-TW',
}: RouteWeatherPanelProps) {
  const format = useFormat();
  const [result, setResult] = useState<RouteWeatherResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const hasRoute = useMemo(
    () => days.some((d) => d.points.length >= 2),
    [days],
  );

  const scheduleKey = useMemo(
    () =>
      days
        .map((d) => {
          const first = d.points[0];
          const last = d.points[d.points.length - 1];
          const fStr = first ? `${first.lat.toFixed(4)},${first.lon.toFixed(4)}` : '';
          const lStr = last ? `${last.lat.toFixed(4)},${last.lon.toFixed(4)}` : '';
          return `${d.dayIndex}|${d.date}|${d.startTime}|${d.points.length}|${fStr}|${lStr}|${Math.round(d.movingSec + d.restSec)}`;
        })
        .join(';'),
    [days],
  );

  // Clean up pending request on unmount
  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  // Reset stale forecast or error when the route/schedule changes
  const prevScheduleKeyRef = useRef(scheduleKey);
  useEffect(() => {
    if (prevScheduleKeyRef.current === scheduleKey) return;
    prevScheduleKeyRef.current = scheduleKey;
    abortRef.current?.abort();
    setResult(null);
    setError(null);
    setLoading(false);
  }, [scheduleKey]);

  const handleFetch = useCallback(async () => {
    if (!hasRoute) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setError(null);

    try {
      const res = await fetchRouteWeatherForecast(days, ctrl.signal);
      if (!ctrl.signal.aborted) {
        setResult(res);
      }
    } catch (err) {
      if (!ctrl.signal.aborted) {
        setError(err instanceof Error ? err.message : 'error');
      }
    } finally {
      if (!ctrl.signal.aborted) {
        setLoading(false);
      }
    }
  }, [days, hasRoute]);

  const groupedSamples = useMemo(() => {
    if (!result) return [];
    const map = new Map<number, RouteWeatherSample[]>();
    for (const s of result.samples) {
      const list = map.get(s.dayIndex) ?? [];
      list.push(s);
      map.set(s.dayIndex, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a - b);
  }, [result]);

  const flatSamples = useMemo(
    () => groupedSamples.flatMap(([, list]) => list),
    [groupedSamples],
  );

  if (!hasRoute) {
    return <div className="planner-dock-empty">{msg.empty}</div>;
  }

  const toolbar = (
    <div className="route-weather-toolbar">
      <div className="route-weather-heading">
        {layout === 'horizontal' && (
          <>
            <span className="route-weather-title">{msg.title}</span>
            <span className="route-weather-note">
              {result
                ? format(msg.sourceNote, { time: formatUpdatedTime(result.fetchedAt) })
                : msg.subtitle}
            </span>
          </>
        )}
        {layout === 'vertical' && (
          <span className="route-weather-note">
            {result
              ? format(msg.sourceNote, { time: formatUpdatedTime(result.fetchedAt) })
              : msg.empty}
          </span>
        )}
      </div>
      <button
        type="button"
        className="planner-btn is-primary is-sm"
        disabled={loading}
        onClick={handleFetch}
      >
        {loading ? msg.loading : result ? `↻ ${msg.refreshBtn}` : msg.fetchBtn}
      </button>
    </div>
  );

  return (
    <div className={`route-weather-wrap${layout === 'horizontal' ? ' is-matrix' : ''}`}>
      {toolbar}

      {error && (
        <div className="route-weather-error">
          <span>{msg.error}</span>
          <button
            type="button"
            className="planner-btn is-sm"
            onClick={handleFetch}
          >
            {msg.retry}
          </button>
        </div>
      )}

      {result && result.outOfRangeDays.length > 0 && (
        <div className="route-weather-warn">
          {format(msg.outOfRange, {
            days: result.outOfRangeDays.map((d) => d + 1).join(', '),
          })}
        </div>
      )}

      {result && groupedSamples.length > 0 && layout === 'horizontal' && (
        <div className="rw-matrix-scroll">
          <table className="rw-matrix-table">
            <thead>
              <tr className="rw-matrix-day-row">
                <th className="rw-matrix-sticky" aria-label={msg.colTime} />
                {groupedSamples.map(([dayIndex, samples]) => {
                  const dateLabel = days[dayIndex]?.date
                    ? formatDayHeaderLabel(days[dayIndex].date, locale)
                    : format(dayMsgTitle, { day: dayIndex + 1 });
                  return (
                    <th
                      key={`dh-${dayIndex}`}
                      colSpan={samples.length}
                      className="rw-matrix-day-cell"
                    >
                      {dateLabel}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th className="rw-matrix-sticky">{msg.colTime}</th>
                {flatSamples.map((s, idx) => (
                  <td
                    key={`t-${idx}`}
                    className={`rw-matrix-cell is-time${s.isOvernight ? ' is-camp' : ''}`}
                  >
                    <span>{s.hourLabel.slice(0, 2)}</span>
                    {s.isOvernight && (
                      <span className="rw-matrix-camp" title={msg.campBadge}>
                        ⛺
                      </span>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <th className="rw-matrix-sticky">{msg.colDist} <span className="rw-unit">km</span></th>
                {flatSamples.map((s, idx) => (
                  <td key={`d-${idx}`} className="rw-matrix-cell">
                    {s.cumDistKm.toFixed(1)}
                  </td>
                ))}
              </tr>
              <tr>
                <th className="rw-matrix-sticky">{msg.colEle} <span className="rw-unit">m</span></th>
                {flatSamples.map((s, idx) => (
                  <td key={`e-${idx}`} className="rw-matrix-cell is-muted">
                    {s.elevationM}
                  </td>
                ))}
              </tr>
              <tr>
                <th className="rw-matrix-sticky" aria-label="weather" />
                {flatSamples.map((s, idx) => (
                  <td key={`ic-${idx}`} className="rw-matrix-cell is-icon">
                    {deriveWeatherIcon(s)}
                  </td>
                ))}
              </tr>
              <tr>
                <th className="rw-matrix-sticky">{msg.colTemp} <span className="rw-unit">°C</span></th>
                {flatSamples.map((s, idx) => (
                  <td
                    key={`tc-${idx}`}
                    className="rw-matrix-cell"
                    style={tempCellStyle(s.tempC)}
                  >
                    {formatTemp(s.tempC)}
                  </td>
                ))}
              </tr>
              <tr>
                <th className="rw-matrix-sticky">{msg.colPrecip} <span className="rw-unit">mm</span></th>
                {flatSamples.map((s, idx) => (
                  <td
                    key={`p-${idx}`}
                    className={`rw-matrix-cell${
                      s.precipMm !== null && s.precipMm > 0 ? ' is-precip' : ' is-muted'
                    }`}
                  >
                    {s.precipMm !== null && s.precipMm > 0 ? s.precipMm.toFixed(1) : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <th className="rw-matrix-sticky">{msg.colSnow} <span className="rw-unit">cm</span></th>
                {flatSamples.map((s, idx) => (
                  <td
                    key={`sn-${idx}`}
                    className="rw-matrix-cell"
                    style={snowCellStyle(s.snowfallCm)}
                  >
                    {s.snowfallCm !== null && s.snowfallCm > 0
                      ? s.snowfallCm < 0.1
                        ? '<.1'
                        : s.snowfallCm.toFixed(1)
                      : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <th className="rw-matrix-sticky">{msg.colDepth} <span className="rw-unit">cm</span></th>
                {flatSamples.map((s, idx) => (
                  <td
                    key={`sd-${idx}`}
                    className="rw-matrix-cell"
                    style={depthCellStyle(s.snowDepthCm)}
                  >
                    {s.snowDepthCm !== null && s.snowDepthCm > 0
                      ? s.snowDepthCm.toFixed(0)
                      : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <th className="rw-matrix-sticky">{msg.colWind} <span className="rw-unit">m/s</span></th>
                {flatSamples.map((s, idx) => (
                  <td key={`w-${idx}`} className="rw-matrix-cell">
                    {s.windMs !== null ? Math.round(s.windMs) : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <th className="rw-matrix-sticky">{msg.colGust} <span className="rw-unit">m/s</span></th>
                {flatSamples.map((s, idx) => (
                  <td
                    key={`g-${idx}`}
                    className="rw-matrix-cell"
                    style={gustCellStyle(s.gustMs)}
                  >
                    {s.gustMs !== null ? Math.round(s.gustMs) : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <th className="rw-matrix-sticky">{msg.colDir}</th>
                {flatSamples.map((s, idx) => (
                  <td key={`wd-${idx}`} className="rw-matrix-cell is-dir">
                    {s.windDirDeg !== null ? (
                      <span
                        className="rw-wind-glyph"
                        title={`${Math.round(s.windDirDeg)}° ${windCompass(s.windDirDeg)}`}
                        style={{
                          transform: `rotate(${Math.round(s.windDirDeg + 180)}deg)`,
                        }}
                        aria-label={windCompass(s.windDirDeg)}
                      >
                        ↑
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {result && groupedSamples.length > 0 && layout === 'vertical' && (
        <div className="route-weather-table-scroll">
          <table className="route-weather-table">
            <thead>
              <tr>
                <th>{msg.colTime}</th>
                <th>{msg.colDist}</th>
                <th>{msg.colEle}</th>
                <th>{msg.colTemp}</th>
                <th>{msg.colPrecip}</th>
                <th>{msg.colSnow}</th>
                <th>{msg.colDepth}</th>
                <th>{msg.colWind}</th>
                <th>{msg.colGust}</th>
                <th>{msg.colDir}</th>
              </tr>
            </thead>
            <tbody>
              {groupedSamples.map(([dayIndex, samples]) => (
                <Fragment key={`day-${dayIndex}`}>
                  <tr className="rw-day-header-row">
                    <td colSpan={10}>
                      {format(dayMsgTitle, { day: dayIndex + 1 })}
                      {days[dayIndex] ? ` · ${days[dayIndex].date}` : ''}
                    </td>
                  </tr>
                  {samples.map((s, idx) => (
                    <tr
                      key={`${dayIndex}-${s.timeIso}-${idx}`}
                      className={
                        s.isOvernight
                          ? 'rw-overnight-row'
                          : s.snowfallCm !== null && s.snowfallCm >= 1
                            ? 'rw-snow-row'
                            : ''
                      }
                    >
                      <td className="rw-col-time">
                        {s.hourLabel}
                        {s.isOvernight && (
                          <span className="rw-camp-badge">⛺ {msg.campBadge}</span>
                        )}
                      </td>
                      <td>{s.cumDistKm.toFixed(1)} km</td>
                      <td>{s.elevationM} m</td>
                      <td
                        className={
                          s.tempC !== null && s.tempC <= 0 ? 'rw-cold' : 'rw-warm'
                        }
                      >
                        {formatTempDec(s.tempC)}
                      </td>
                      <td>{s.precipMm !== null ? `${s.precipMm.toFixed(1)}` : '—'}</td>
                      <td className="rw-snow">
                        {s.snowfallCm !== null && s.snowfallCm > 0
                          ? `${s.snowfallCm.toFixed(1)}`
                          : '—'}
                      </td>
                      <td>
                        {s.snowDepthCm !== null && s.snowDepthCm > 0
                          ? `${s.snowDepthCm.toFixed(0)} cm`
                          : '—'}
                      </td>
                      <td>{formatVal(s.windMs)}</td>
                      <td
                        className={
                          s.gustMs !== null && s.gustMs >= 15 ? 'rw-gust-high' : ''
                        }
                      >
                        {formatVal(s.gustMs)}
                      </td>
                      <td className="rw-col-dir">
                        {s.windDirDeg !== null ? (
                          <span
                            className="rw-wind-arrow"
                            title={`${Math.round(s.windDirDeg)}° ${windCompass(s.windDirDeg)}`}
                          >
                            <span
                              className="rw-wind-glyph"
                              style={{
                                transform: `rotate(${Math.round(s.windDirDeg + 180)}deg)`,
                              }}
                              aria-hidden="true"
                            >
                              ↑
                            </span>
                            <span>{windCompass(s.windDirDeg)}</span>
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
