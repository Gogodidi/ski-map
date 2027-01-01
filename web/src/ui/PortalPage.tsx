import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import resortLocationsData from '../data/resortLocations.json';
import {
  comparePrefectures,
  formatPrefectureTitle,
  getBackcountryBadgeLabel,
  getLocalizedResortName,
  getLocalizedResortSubtitle,
  getPrefectureAreaGroup,
  getPrefectureDisplayName,
  getPrefectureMeta,
  isBackcountryResort,
  RESORT_LOCALIZED_NAMES,
} from '../data/resortMetadata.ts';
import { haversineMeters } from '../planner/routeMath.ts';
import { GoogleMyLocationIcon } from './GpsIcon.tsx';
import { useFormat, useLocale, useMessages } from './i18n.tsx';
import type { PortalMessages } from './locales.ts';

interface ResortLocationEntry {
  lat: number;
  lon: number;
}

const RESORT_LOCATIONS = resortLocationsData as Record<string, ResortLocationEntry>;

export interface ResortCatalogItem {
  id: string;
  name: string;
  regionName: string;
  country: string;
  image: string;
  routeCount: number;
  aboutResorts: string[];
  props: Record<string, unknown> & {
    title?: string;
    subtitle?: string;
    packUrl?: string;
    slugs?: string[];
  };
}

interface PortalPageProps {
  resorts: ResortCatalogItem[];
  onSelectResort: (id: string) => void;
}

interface PrefectureGroup {
  regionName: string;
  title: string;
  areaGroup: string;
  resorts: ResortCatalogItem[];
}

export function PortalPage({ resorts, onSelectResort }: PortalPageProps) {
  const locale = useLocale();
  const msg = useMessages<PortalMessages>('portal');
  const format = useFormat();

  const [query, setQuery] = useState('');
  // Per Spec §1: all prefecture sections expanded by default
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [locating, setLocating] = useState(false);
  const [geoToast, setGeoToast] = useState<{ text: string; isError?: boolean } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showGeoToast = useCallback((text: string, isError = false, ms = 3600) => {
    setGeoToast({ text, isError });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) {
        setGeoToast(null);
      }
      toastTimerRef.current = null;
    }, ms);
  }, []);

  const handleLocateNearest = useCallback(() => {
    if (locating) return;

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      showGeoToast(msg.locateHttpsRequired, true, 4500);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showGeoToast(msg.locateUnsupported, true, 4500);
      return;
    }

    setLocating(true);
    showGeoToast(msg.locatingNearest, false, 3000);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!mountedRef.current) return;
        setLocating(false);
        const { latitude: userLat, longitude: userLon } = pos.coords;

        let nearestId: string | null = null;
        let minDist = Infinity;
        for (const r of resorts) {
          const loc = RESORT_LOCATIONS[r.id];
          if (!loc || !Number.isFinite(loc.lat) || !Number.isFinite(loc.lon)) continue;
          const dist = haversineMeters(userLat, userLon, loc.lat, loc.lon);
          if (dist < minDist) {
            minDist = dist;
            nearestId = r.id;
          }
        }

        if (nearestId && minDist <= 10_000) {
          setGeoToast(null);
          onSelectResort(nearestId);
        } else if (nearestId) {
          showGeoToast(msg.locateTooFar, false, 4500);
        } else {
          showGeoToast(msg.locateUnavailable, true, 4500);
        }
      },
      (err) => {
        if (!mountedRef.current) return;
        setLocating(false);
        if (err.code === 1 /* PERMISSION_DENIED */) {
          showGeoToast(msg.locatePermissionDenied, true, 4800);
        } else {
          showGeoToast(msg.locateUnavailable, true, 4500);
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 30000,
        timeout: 15000,
      },
    );
  }, [locating, msg, onSelectResort, resorts, showGeoToast]);

  const allPrefectureGroups = useMemo<PrefectureGroup[]>(() => {
    const map = new Map<string, ResortCatalogItem[]>();
    for (const r of resorts) {
      const list = map.get(r.regionName) ?? [];
      list.push(r);
      map.set(r.regionName, list);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => comparePrefectures(a, b))
      .map(([regionName, items]) => ({
        regionName,
        title: formatPrefectureTitle(regionName, locale),
        areaGroup: getPrefectureAreaGroup(regionName, locale),
        resorts: items,
      }));
  }, [resorts, locale]);

  const trimmedQuery = query.trim().toLowerCase();
  const isSearching = trimmedQuery.length > 0;

  const visibleGroups = useMemo<PrefectureGroup[]>(() => {
    if (!isSearching) return allPrefectureGroups;
    const out: PrefectureGroup[] = [];
    for (const group of allPrefectureGroups) {
      const meta = getPrefectureMeta(group.regionName);
      const matched = group.resorts.filter((r) => {
        const locNames = RESORT_LOCALIZED_NAMES[r.id];
        const hay = [
          r.name,
          locNames?.ja ?? '',
          locNames?.en ?? '',
          r.props.subtitle ?? '',
          r.regionName,
          meta.jaName,
          meta.enName,
          meta.areaGroup,
          meta.jaAreaGroup,
          meta.enAreaGroup,
          r.id,
          r.aboutResorts.join(' '),
          isBackcountryResort(r.id) ? 'bc backcountry 野雪 バックカントリー' : '',
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(trimmedQuery);
      });
      if (matched.length > 0) {
        out.push({ ...group, resorts: matched });
      }
    }
    return out;
  }, [allPrefectureGroups, isSearching, trimmedQuery]);

  const totalVisibleResorts = useMemo(
    () => visibleGroups.reduce((sum, g) => sum + g.resorts.length, 0),
    [visibleGroups],
  );

  const allExpanded =
    !isSearching &&
    allPrefectureGroups.length > 0 &&
    allPrefectureGroups.every((g) => !collapsed.has(g.regionName));

  const togglePrefecture = useCallback((regionName: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(regionName)) {
        next.delete(regionName);
      } else {
        next.add(regionName);
      }
      return next;
    });
  }, []);

  const toggleAll = useCallback(() => {
    setCollapsed((prev) => {
      const isAllOpen = allPrefectureGroups.every((g) => !prev.has(g.regionName));
      if (isAllOpen) return new Set(allPrefectureGroups.map((g) => g.regionName));
      return new Set();
    });
  }, [allPrefectureGroups]);

  return (
    <div className="portal-page">
      <div className="portal-container">
        <p className="portal-eyebrow">{msg.eyebrow}</p>
        <div className="portal-title-row">
          <h1 className="portal-title">{msg.title}</h1>
          <button
            type="button"
            className={`gps-locate-btn portal-locate-btn${locating ? ' is-locating' : ''}`}
            onClick={handleLocateNearest}
            disabled={locating}
            title={locating ? msg.locatingNearest : msg.locateNearest}
            aria-label={locating ? msg.locatingNearest : msg.locateNearest}
            aria-busy={locating}
          >
            <GoogleMyLocationIcon size={22} />
          </button>
          {geoToast && (
            <span
              className={`portal-geo-status${geoToast.isError ? ' is-error' : ''}`}
              role="status"
              aria-live="polite"
            >
              {geoToast.text}
            </span>
          )}
        </div>
        <p className="portal-lead">{format(msg.lead, { count: resorts.length })}</p>

        <div className="portal-toolbar">
          <div className="portal-toolbar-left">
            <span className="portal-summary-badge">
              {isSearching
                ? format(msg.summarySearching, {
                    resorts: totalVisibleResorts,
                    prefectures: visibleGroups.length,
                  })
                : format(msg.summaryAll, {
                    prefectures: allPrefectureGroups.length,
                    resorts: resorts.length,
                  })}
            </span>
            {!isSearching && (
              <button
                type="button"
                className="portal-expand-btn"
                onClick={toggleAll}
              >
                {allExpanded ? msg.collapseAll : msg.expandAll}
              </button>
            )}
          </div>
          <input
            type="search"
            className="portal-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={msg.searchPlaceholder}
            aria-label={msg.searchAriaLabel}
          />
        </div>

        <div className="prefecture-list">
          {visibleGroups.map((group) => {
            // Auto-expand matching prefectures while searching
            const isOpen = isSearching || !collapsed.has(group.regionName);
            const panelId = `prefecture-panel-${group.regionName}`;
            return (
              <section
                key={group.regionName}
                className={`prefecture-section ${isOpen ? 'is-open' : ''}`}
              >
                <button
                  type="button"
                  className="prefecture-header"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => {
                    if (!isSearching) togglePrefecture(group.regionName);
                  }}
                >
                  <div className="prefecture-header-left">
                    <span className="prefecture-area-tag">{group.areaGroup}</span>
                    <h2 className="prefecture-title">{group.title}</h2>
                    <span className="prefecture-count">
                      {format(msg.prefectureCount, { count: group.resorts.length })}
                    </span>
                  </div>
                  <span
                    className={`prefecture-chevron ${isOpen ? 'is-open' : ''}`}
                    aria-hidden="true"
                  >
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </span>
                </button>

                {isOpen && (
                  <div id={panelId} className="prefecture-body">
                    <div className="portal-grid">
                      {group.resorts.map((resort) => {
                        const displayName = getLocalizedResortName(
                          resort.id,
                          resort.name,
                          locale,
                        );
                        const displaySub = getLocalizedResortSubtitle(
                          resort.regionName,
                          resort.props.subtitle,
                          locale,
                        );
                        const regionBadge = getPrefectureDisplayName(
                          resort.regionName,
                          locale,
                        );
                        return (
                          <button
                            key={resort.id}
                            type="button"
                            className="portal-card"
                            onClick={() => onSelectResort(resort.id)}
                          >
                            <div className="portal-card-media">
                              <img src={resort.image} alt={displayName} loading="lazy" />
                              <span className="portal-region-badge">{regionBadge}</span>
                              {isBackcountryResort(resort.id) && (
                                <span className="portal-bc-badge">
                                  {getBackcountryBadgeLabel(locale)}
                                </span>
                              )}
                            </div>
                            <div className="portal-card-body">
                              <h3 className="portal-card-name">{displayName}</h3>
                              {displaySub && (
                                <p className="portal-card-sub">{displaySub}</p>
                              )}
                              <div className="portal-card-meta">
                                {msg.cardMeta}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            );
          })}

          {visibleGroups.length === 0 && (
            <div className="portal-empty">
              {format(msg.emptyResult, { query })}
            </div>
          )}
        </div>

        <footer className="portal-footer">
          <span>{format(msg.footerArchive, { count: resorts.length })}</span>
          <span>{msg.footerSources}</span>
        </footer>
      </div>
    </div>
  );
}
