import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isAndroidEmbedMode } from '../core/androidBridge.ts';
import {
  ECMWF_UPDATED_EVENT,
  fetchEcmwfForecast,
  loadResortGeoElevations,
  type EcmwfForecast,
  type EcmwfUpdatedDetail,
  type ResortGeoElevations,
} from '../data/ecmwfWeather.ts';
import {
  buildSnowForecastUrl,
  buildWindyUrl,
  getWeatherForecasts,
  type ForecastElevation,
} from '../data/resortMetadata.ts';
import { useFormat, useLocale, useMessages } from './i18n.tsx';
import type { SupportedLocale, WeatherMessages } from './locales.ts';

interface WeatherForecastBarProps {
  resortId: string;
  resortName: string;
  packUrl?: string;
}

const ELEVATION_VALUES: readonly ForecastElevation[] = ['top', 'mid', 'bot'];

function formatTemp(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  const rounded = Math.round(val * 10) / 10;
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}°C`;
}

function formatWind(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  return `${val.toFixed(1)} m/s`;
}

function formatSnow(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '0 cm';
  return val < 1 ? `${val.toFixed(1)} cm` : `${Math.round(val)} cm`;
}

function formatDayLabel(dateStr: string, locale: SupportedLocale): { md: string; wk: string } {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  const intlLocale = locale === 'ja' ? 'ja-JP' : locale === 'en' ? 'en-US' : 'zh-TW';
  const wk = new Intl.DateTimeFormat(intlLocale, {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(dt);
  return { md: `${m}/${d}`, wk };
}

function formatUpdatedTime(ts: number): string {
  return new Intl.DateTimeFormat('sv-SE', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(ts));
}

function windCompassLabel(deg: number | null): string {
  if (deg === null || !Number.isFinite(deg)) return '';
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(((deg % 360) / 45)) % 8;
  return dirs[idx];
}

export function WeatherForecastBar({
  resortId,
  resortName,
  packUrl,
}: WeatherForecastBarProps) {
  const locale = useLocale();
  const msg = useMessages<WeatherMessages>('weather');
  const format = useFormat();

  const [elevation, setElevation] = useState<ForecastElevation>('mid');
  const [expanded, setExpanded] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [isCompactBar, setIsCompactBar] = useState<boolean>(
    () =>
      typeof window !== 'undefined' &&
      (isAndroidEmbedMode() || window.innerWidth <= 780),
  );
  const [barExpanded, setBarExpanded] = useState<boolean>(() => !isCompactBar);
  const prevCompactRef = useRef(isCompactBar);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia?.('(max-width: 780px)');
    const update = () => {
      const compact = isAndroidEmbedMode() || (mq ? mq.matches : window.innerWidth <= 780);
      if (prevCompactRef.current !== compact) {
        prevCompactRef.current = compact;
        setIsCompactBar(compact);
        if (compact) {
          setExpanded(false);
          setBarExpanded(false);
        } else {
          setBarExpanded(true);
        }
      }
    };
    if (mq?.addEventListener) {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const [geo, setGeo] = useState<ResortGeoElevations | null>(null);
  const [forecast, setForecast] = useState<EcmwfForecast | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const lastRefreshTickRef = useRef(0);

  const targets = getWeatherForecasts(resortId);

  // Load lat/lon and top/mid/bot elevations from pack manifest.json
  useEffect(() => {
    if (!packUrl) {
      setGeo(null);
      return;
    }
    const ctrl = new AbortController();
    setGeo(null);
    loadResortGeoElevations(resortId, packUrl, ctrl.signal)
      .then((res) => {
        if (!ctrl.signal.aborted) setGeo(res);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setGeo(null);
      });
    return () => ctrl.abort();
  }, [resortId, packUrl]);

  // Fetch ECMWF forecast when geo or elevation changes
  useEffect(() => {
    if (!geo) {
      setForecast(null);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);

    const forceRefresh = refreshTick !== lastRefreshTickRef.current;
    lastRefreshTickRef.current = refreshTick;

    fetchEcmwfForecast(resortId, elevation, geo, {
      forceRefresh,
      signal: ctrl.signal,
    })
      .then((data) => {
        if (ctrl.signal.aborted) return;
        setForecast(data);
        setSelectedDate((prev) =>
          prev && data.days.some((d) => d.date === prev)
            ? prev
            : data.days[0]?.date ?? null,
        );
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'error');
        setLoading(false);
      });

    return () => ctrl.abort();
  }, [resortId, elevation, geo, refreshTick]);

  const handleRefresh = useCallback(() => {
    setRefreshTick((n) => n + 1);
  }, []);

  // Broadcast loaded ECMWF forecast & selected day to 3D Terrain Analysis freezing-level line
  useEffect(() => {
    if (!geo || !forecast || typeof window === 'undefined') return;
    const detail: EcmwfUpdatedDetail = {
      resortId,
      elevationKey: elevation,
      geo,
      forecast,
      selectedDate,
    };
    window.dispatchEvent(new CustomEvent<EcmwfUpdatedDetail>(ECMWF_UPDATED_EVENT, { detail }));
  }, [resortId, elevation, geo, forecast, selectedDate]);

  const maxDailySnow = useMemo(() => {
    if (!forecast) return 1;
    return Math.max(1, ...forecast.days.map((d) => d.snowfallSumCm));
  }, [forecast]);

  const activeDay = useMemo(() => {
    if (!forecast || forecast.days.length === 0) return null;
    return (
      forecast.days.find((d) => d.date === selectedDate) ?? forecast.days[0]
    );
  }, [forecast, selectedDate]);

  if (targets.length === 0 && !packUrl) {
    return null;
  }

  const currentElevM = geo?.elevations[elevation];

  if (!barExpanded) {
    return (
      <section
        className="weather-forecast-bar is-compact-collapsed"
        aria-label={format(msg.ariaLabel, { name: resortName })}
      >
        <div
          className="weather-compact-row"
          onClick={() => setBarExpanded(true)}
        >
          <div className="weather-compact-pills">
            <span className="weather-compact-icon" aria-hidden="true">❄</span>
            {typeof currentElevM === 'number' && (
              <span className="weather-compact-ele">{currentElevM}m</span>
            )}
            {forecast ? (
              <>
                <strong className="weather-compact-val">
                  {formatTemp(forecast.current?.tempC ?? null)}
                </strong>
                <span className="weather-compact-val is-muted">
                  {formatWind(forecast.current?.windMs ?? null)}
                </span>
                <span className="weather-compact-snow">
                  24h {formatSnow(forecast.next24hSnowCm)}
                </span>
                <span className="weather-compact-snow is-total">
                  14d {formatSnow(forecast.totalSnow14dCm)}
                </span>
                {forecast.fromCache && (
                  <span className="ecmwf-cache-badge">{msg.ecmwf.cachedTag}</span>
                )}
              </>
            ) : loading ? (
              <span className="ecmwf-status-text">{msg.ecmwf.loading}</span>
            ) : (
              <span className="weather-compact-ele">{resortName}</span>
            )}
          </div>
          <button
            type="button"
            className="weather-compact-toggle"
            aria-expanded={false}
            onClick={(e) => {
              e.stopPropagation();
              setBarExpanded(true);
            }}
          >
            <span>{msg.ecmwf.barExpand}</span>
            <span aria-hidden="true">▴</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      className={`weather-forecast-bar ${expanded ? 'is-expanded' : ''}`}
      aria-label={format(msg.ariaLabel, { name: resortName })}
    >
      <div className="weather-forecast-inner">
        <div className="weather-forecast-head">
          <div className="weather-forecast-info">
            <span className="weather-forecast-icon" aria-hidden="true">
              ❄
            </span>
            <div className="weather-forecast-text">
              <span className="weather-forecast-title">
                {format(msg.title, { name: resortName })}
              </span>
              <span className="weather-forecast-sub">
                {forecast
                  ? format(msg.ecmwf.sourceNote, {
                      ele: forecast.elevationM,
                      time: formatUpdatedTime(forecast.fetchedAt),
                    })
                  : msg.sub}
                {forecast?.fromCache && (
                  <span className="ecmwf-cache-badge">{msg.ecmwf.cachedTag}</span>
                )}
              </span>
            </div>
          </div>
          <button
            type="button"
            className="weather-compact-toggle is-collapse"
            aria-expanded={true}
            onClick={() => {
              setExpanded(false);
              setBarExpanded(false);
            }}
          >
            <span>{msg.ecmwf.barCollapse}</span>
            <span aria-hidden="true">▾</span>
          </button>
        </div>

        {/* Live ECMWF summary pills */}
        <div className="ecmwf-summary-strip">
          {loading && !forecast && (
            <span className="ecmwf-status-text">{msg.ecmwf.loading}</span>
          )}
          {error && !forecast && (
            <span className="ecmwf-status-text is-error">
              {msg.ecmwf.error}
              <button
                type="button"
                className="ecmwf-inline-btn"
                onClick={handleRefresh}
              >
                {msg.ecmwf.retry}
              </button>
            </span>
          )}
          {forecast && (
            <>
              <div className="ecmwf-pill">
                <span className="ecmwf-pill-label">{msg.ecmwf.nowTemp}</span>
                <strong className="ecmwf-pill-val">
                  {formatTemp(forecast.current?.tempC ?? null)}
                </strong>
              </div>
              <div className="ecmwf-pill">
                <span className="ecmwf-pill-label">{msg.ecmwf.wind}</span>
                <strong className="ecmwf-pill-val">
                  {formatWind(forecast.current?.windMs ?? null)}
                </strong>
              </div>
              <div className="ecmwf-pill">
                <span className="ecmwf-pill-label">{msg.ecmwf.gust}</span>
                <strong className="ecmwf-pill-val">
                  {formatWind(forecast.current?.gustMs ?? null)}
                </strong>
              </div>
              <div className="ecmwf-pill is-snow">
                <span className="ecmwf-pill-label">{msg.ecmwf.snow24h}</span>
                <strong className="ecmwf-pill-val">
                  {formatSnow(forecast.next24hSnowCm)}
                </strong>
              </div>
              <div className="ecmwf-pill is-snow-total">
                <span className="ecmwf-pill-label">{msg.ecmwf.snow14d}</span>
                <strong className="ecmwf-pill-val">
                  {formatSnow(forecast.totalSnow14dCm)}
                </strong>
              </div>
            </>
          )}
        </div>

        <div className="weather-forecast-controls">
          <div
            className="weather-elev-group"
            role="group"
            aria-label={msg.elevationAriaLabel}
          >
            {ELEVATION_VALUES.map((val) => {
              const eleM = geo?.elevations[val];
              return (
                <button
                  key={val}
                  type="button"
                  className={`weather-elev-btn ${elevation === val ? 'active' : ''}`}
                  aria-pressed={elevation === val}
                  onClick={() => setElevation(val)}
                >
                  {msg.elevations[val]}
                  {typeof eleM === 'number' ? ` ${eleM}m` : ''}
                </button>
              );
            })}
          </div>

          {forecast && (
            <button
              type="button"
              className={`ecmwf-toggle-btn ${expanded ? 'is-open' : ''}`}
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
            >
              <span>{expanded ? msg.ecmwf.collapse : msg.ecmwf.expand}</span>
              <span aria-hidden="true">{expanded ? '▴' : '▾'}</span>
            </button>
          )}

          {(targets.length > 0 || geo) && (
            <div className="weather-link-group">
              {geo && (
                <a
                  className="weather-link-btn is-windy"
                  href={buildWindyUrl(geo.lat, geo.lon, 12, 'snowAccu')}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {msg.windyLink}
                  <span aria-hidden="true"> ↗</span>
                </a>
              )}
              {targets.map((target) => {
                const localizedLabel = target.labels?.[locale] ?? target.label;
                return (
                  <a
                    key={target.slug}
                    className="weather-link-btn"
                    href={buildSnowForecastUrl(target.slug, elevation, locale)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {localizedLabel
                      ? format(msg.linkWithLabel, { label: localizedLabel })
                      : msg.linkDefault}
                    <span aria-hidden="true"> ↗</span>
                  </a>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Expandable 14-day ECMWF detail drawer */}
      {expanded && forecast && (
        <div className="ecmwf-drawer">
          <div className="ecmwf-drawer-inner">
            <div className="ecmwf-section-head">
              <span className="ecmwf-section-title">
                {msg.ecmwf.dailyTitle}
                {typeof currentElevM === 'number' ? ` (${currentElevM} m)` : ''}
              </span>
              <button
                type="button"
                className="ecmwf-refresh-btn"
                disabled={loading}
                onClick={handleRefresh}
              >
                {loading ? msg.ecmwf.loading : `↻ ${msg.ecmwf.refresh}`}
              </button>
            </div>

            <div className="ecmwf-days-strip" role="tablist">
              {forecast.days.map((day) => {
                const { md, wk } = formatDayLabel(day.date, locale);
                const isSelected = activeDay?.date === day.date;
                const barPct =
                  day.snowfallSumCm > 0
                    ? Math.max(8, Math.round((day.snowfallSumCm / maxDailySnow) * 100))
                    : 0;
                return (
                  <button
                    key={day.date}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className={`ecmwf-day-card ${isSelected ? 'is-selected' : ''} ${
                      day.snowfallSumCm >= 10 ? 'is-heavy-snow' : ''
                    }`}
                    onClick={() => setSelectedDate(day.date)}
                  >
                    <span className="ecmwf-day-date">{md}</span>
                    <span className="ecmwf-day-wk">{wk}</span>
                    <div className="ecmwf-snow-bar-track" aria-hidden="true">
                      <div
                        className="ecmwf-snow-bar-fill"
                        style={{ height: `${barPct}%` }}
                      />
                    </div>
                    <span className="ecmwf-day-snow">
                      {day.snowfallSumCm > 0 ? formatSnow(day.snowfallSumCm) : '—'}
                    </span>
                    <span className="ecmwf-day-temp">
                      {day.tempMaxC !== null ? `${Math.round(day.tempMaxC)}°` : '—'}
                      <span className="ecmwf-day-temp-min">
                        /{day.tempMinC !== null ? `${Math.round(day.tempMinC)}°` : '—'}
                      </span>
                    </span>
                    <span className="ecmwf-day-gust">
                      {day.gustMaxMs !== null ? `${Math.round(day.gustMaxMs)}m/s` : '—'}
                    </span>
                  </button>
                );
              })}
            </div>

            {activeDay && (
              <div className="ecmwf-hourly-wrap">
                <div className="ecmwf-hourly-title">
                  {format(msg.ecmwf.hourlyTitle, { date: activeDay.date })}
                </div>
                <div className="ecmwf-table-scroll">
                  <table className="ecmwf-hourly-table">
                    <thead>
                      <tr>
                        <th>{msg.ecmwf.timeCol}</th>
                        <th>{msg.ecmwf.tempCol}</th>
                        <th>{msg.ecmwf.snowCol}</th>
                        <th>{msg.ecmwf.windCol}</th>
                        <th>{msg.ecmwf.gustCol}</th>
                        <th>{msg.ecmwf.dirCol}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeDay.slots.map((slot) => (
                        <tr
                          key={slot.time}
                          className={slot.snowfallCm >= 2 ? 'is-snow-row' : ''}
                        >
                          <td className="ecmwf-col-time">{slot.hourLabel}</td>
                          <td
                            className={
                              slot.tempC !== null && slot.tempC <= 0
                                ? 'ecmwf-temp-cold'
                                : 'ecmwf-temp-warm'
                            }
                          >
                            {formatTemp(slot.tempC)}
                          </td>
                          <td className="ecmwf-col-snow">
                            {slot.snowfallCm > 0 ? formatSnow(slot.snowfallCm) : '—'}
                          </td>
                          <td>{formatWind(slot.windMs)}</td>
                          <td
                            className={
                              slot.gustMs !== null && slot.gustMs >= 15
                                ? 'ecmwf-gust-high'
                                : ''
                            }
                          >
                            {formatWind(slot.gustMs)}
                          </td>
                          <td className="ecmwf-col-dir">
                            {slot.windDirDeg !== null ? (
                              <span
                                className="ecmwf-wind-arrow"
                                title={`${Math.round(slot.windDirDeg)}° ${windCompassLabel(slot.windDirDeg)}`}
                              >
                                <span
                                  className="ecmwf-wind-glyph"
                                  style={{
                                    transform: `rotate(${Math.round(slot.windDirDeg + 180)}deg)`,
                                  }}
                                  aria-hidden="true"
                                >
                                  ↑
                                </span>
                                <span className="ecmwf-wind-cardinal">
                                  {windCompassLabel(slot.windDirDeg)}
                                </span>
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
