import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/archivo/wdth.css';
import './portal.css';
import {
  ensureSkiResortBridge,
  isAndroidEmbedMode,
  registerBridgeHandlers,
} from './core/androidBridge.ts';
import catalogData from './data/resortsCatalog.json';
import {
  comparePrefectures,
  formatPrefectureTitle,
  getLocalizedResortName,
  getLocalizedResortSubtitle,
} from './data/resortMetadata.ts';
import {
  getLocalizedRegionName,
  getLocalizedRouteName,
  getLocalizedViewLabel,
  localizeSpot,
  type SpotLike,
} from './data/resortContentI18n.ts';
import { formatTemplate, I18nProvider } from './ui/i18n.tsx';
import { registerOfflineWorker, TRIP_RESORT_ID } from './core/offline.ts';
import { OfflineButton } from './ui/OfflineButton.tsx';
import { setActiveTimeZone, timeZoneForCountry } from './core/timeZone.ts';
import {
  detectInitialLocale,
  LOCALE_OPTIONS,
  LOCALE_STORAGE_KEY,
  MESSAGES,
  type SupportedLocale,
} from './ui/locales.ts';
import { PortalPage, type ResortCatalogItem } from './ui/PortalPage.tsx';
import { DownloadAppPage } from './ui/DownloadAppPage.tsx';
import { FeaturesGuidePage } from './ui/FeaturesGuidePage.tsx';
import {
  getFeaturesGuideContent,
  isValidFeatureId,
  type FeatureId,
} from './data/featuresGuideData.ts';
import { WeatherForecastBar } from './ui/WeatherForecastBar.tsx';
import {
  computeWatchState,
  getFirebaseRtdbUrl,
  readWatchTokenFromUrl,
  subscribeWatchSession,
  type WatchConnectionState,
  type WatchSessionData,
} from './data/watchSessionClient.ts';
import { WatchOverlayBanner } from './ui/WatchOverlayBanner.tsx';
import { Resort3dViewClean } from './ui/resort/view/Resort3dViewClean.tsx';

const CHUNK_RELOAD_KEY = 'ski3d.chunkReloadAt';

function reloadOnceForChunkError(): boolean {
  try {
    const now = Date.now();
    const last = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
    if (last && now - last < 10_000) {
      return false;
    }
    window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    reloadOnceForChunkError();
  });
}

const ExplorePlannerPage = lazy(() =>
  import('./ui/ExplorePlannerPage.tsx').catch((err) => {
    if (reloadOnceForChunkError()) {
      return new Promise<never>(() => {});
    }
    throw err;
  }),
);

interface PlannerErrorBoundaryState {
  error: Error | null;
}

class PlannerErrorBoundary extends Component<{ children: ReactNode }, PlannerErrorBoundaryState> {
  state: PlannerErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): PlannerErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('ExplorePlannerPage crashed:', error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div
        style={{
          minHeight: 'calc(100dvh - var(--app-header-h, 65px))',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          background: '#f2f7fb',
          color: '#18334b',
        }}
      >
        <div
          style={{
            width: 'min(520px, 100%)',
            background: '#ffffff',
            border: '1px solid #cbd9e6',
            borderRadius: 16,
            padding: 24,
            boxShadow: '0 12px 32px rgba(24, 51, 75, 0.12)',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
            無法載入「探索・登山規劃」地圖
          </h2>
          <pre
            style={{
              margin: 0,
              padding: 12,
              borderRadius: 8,
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              fontSize: 12,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              color: '#b91c1c',
            }}
          >
            {this.state.error.message || String(this.state.error)}
          </pre>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              className="planner-btn is-primary"
              style={{
                height: 36,
                padding: '0 14px',
                borderRadius: 8,
                border: '1px solid #1d5c99',
                background: '#1d5c99',
                color: '#ffffff',
                fontWeight: 700,
                cursor: 'pointer',
              }}
              onClick={() => window.location.reload()}
            >
              重新載入頁面
            </button>
            <button
              type="button"
              style={{
                height: 36,
                padding: '0 14px',
                borderRadius: 8,
                border: '1px solid #cbd9e6',
                background: '#ffffff',
                color: '#18334b',
                fontWeight: 700,
                cursor: 'pointer',
              }}
              onClick={() => {
                try {
                  window.localStorage.removeItem('ski3d.plannerDraft.v1');
                } catch {
                  // Ignore storage errors
                }
                this.setState({ error: null });
              }}
            >
              清除路線草稿並重試
            </button>
          </div>
        </div>
      </div>
    );
  }
}

interface ResortsCatalog {
  locale: string;
  messages: Record<string, unknown>;
  resorts: ResortCatalogItem[];
}

const fullCatalog = catalogData as unknown as ResortsCatalog;
// A trip build ships one resort and opens straight into it.
const catalog: ResortsCatalog = TRIP_RESORT_ID
  ? { ...fullCatalog, resorts: fullCatalog.resorts.filter((r) => r.id === TRIP_RESORT_ID) }
  : fullCatalog;

type AppView = 'portal' | 'explore' | 'resort' | 'download' | 'features';

interface RouteState {
  view: AppView;
  resortId: string | null;
  from: 'portal' | 'explore' | null;
  watchToken?: string | null;
  featureId?: FeatureId | null;
}

function readRouteFromUrl(): RouteState {
  const params = new URLSearchParams(window.location.search);
  const watchToken = readWatchTokenFromUrl(window.location.search);
  if (TRIP_RESORT_ID) {
    return { view: 'resort', resortId: TRIP_RESORT_ID, from: 'portal', watchToken };
  }
  const byQuery = params.get('resort');
  if (byQuery && catalog.resorts.some((r) => r.id === byQuery)) {
    const fromParam = params.get('from');
    return {
      view: 'resort',
      resortId: byQuery,
      from: fromParam === 'explore' ? 'explore' : 'portal',
      watchToken,
    };
  }
  const viewParam = params.get('view');
  if (
    viewParam === 'download' ||
    window.location.pathname === '/download'
  ) {
    return { view: 'download', resortId: null, from: null, watchToken };
  }
  const featurePathMatch = window.location.pathname.match(/^\/features(?:\/([^/]+))?\/?$/);
  if (featurePathMatch) {
    let rawSlug: string | null = null;
    if (featurePathMatch[1]) {
      try {
        rawSlug = decodeURIComponent(featurePathMatch[1]);
      } catch {
        rawSlug = null;
      }
    }
    return {
      view: 'features',
      resortId: null,
      from: null,
      watchToken,
      featureId: isValidFeatureId(rawSlug) ? rawSlug : null,
    };
  }
  if (viewParam === 'features') {
    const rawFeature = params.get('feature');
    return {
      view: 'features',
      resortId: null,
      from: null,
      watchToken,
      featureId: isValidFeatureId(rawFeature) ? rawFeature : null,
    };
  }
  if (
    viewParam === 'explore' ||
    window.location.pathname === '/explore' ||
    window.location.pathname === '/plan'
  ) {
    return { view: 'explore', resortId: null, from: null, watchToken };
  }
  const m = window.location.pathname.match(/^\/resorts\/([^/]+)/);
  if (m) {
    let slug: string;
    try {
      slug = decodeURIComponent(m[1]);
    } catch {
      return { view: 'portal', resortId: null, from: null, watchToken };
    }
    const match = catalog.resorts.find(
      (r) => r.id === slug || (r.props.slugs ?? []).includes(slug),
    );
    if (match) return { view: 'resort', resortId: match.id, from: 'portal', watchToken };
  }
  return { view: 'portal', resortId: null, from: null, watchToken };
}

function App() {
  const [route, setRoute] = useState<RouteState>(() => readRouteFromUrl());
  const [locale, setLocaleState] = useState<SupportedLocale>(() => detectInitialLocale());
  const embedMode = useMemo(() => isAndroidEmbedMode(), []);
  const thumbCapture = useMemo(
    () => new URLSearchParams(window.location.search).get('thumbCapture') === '1',
    [],
  );
  const headerRef = useRef<HTMLElement | null>(null);
  const [watchSession, setWatchSession] = useState<WatchSessionData | null>(null);
  const [watchConnState, setWatchConnState] = useState<WatchConnectionState>('loading');
  const activeWatchToken = route.watchToken ?? null;

  useEffect(() => {
    if (!activeWatchToken) {
      setWatchSession(null);
      setWatchConnState('loading');
      return;
    }
    if (!getFirebaseRtdbUrl()) {
      setWatchSession(null);
      setWatchConnState('unconfigured');
      return;
    }
    setWatchConnState('loading');
    let lastLoaded: WatchSessionData | null = null;
    const unsub = subscribeWatchSession(activeWatchToken, (next) => {
      lastLoaded = next;
      setWatchSession(next);
      setWatchConnState(computeWatchState(next, Date.now()));
      if (next?.resortId && catalog.resorts.some((r) => r.id === next.resortId)) {
        setRoute((prev) =>
          prev.view === 'resort' && prev.resortId === next.resortId
            ? prev
            : { view: 'resort', resortId: next.resortId ?? null, from: 'portal', watchToken: activeWatchToken },
        );
      } else if (next && !next.resortId) {
        setRoute((prev) =>
          prev.view === 'explore'
            ? prev
            : { view: 'explore', resortId: null, from: null, watchToken: activeWatchToken },
        );
      }
    });
    const timer = window.setInterval(() => {
      if (lastLoaded) {
        setWatchConnState(computeWatchState(lastLoaded, Date.now()));
      }
    }, 15_000);
    return () => {
      unsub();
      window.clearInterval(timer);
    };
  }, [activeWatchToken]);

  const watchPin = useMemo(() => {
    if (!activeWatchToken || !watchSession?.lastLocation) return null;
    const loc = watchSession.lastLocation;
    const color =
      watchConnState === 'sos' || watchConnState === 'overdue'
        ? '#dc2626'
        : watchConnState === 'offline_stale'
          ? '#d97706'
          : watchConnState === 'safe_returned'
            ? '#64748b'
            : '#16a34a';
    return {
      lat: loc.lat,
      lon: loc.lon,
      name: watchSession.skierName,
      color,
      ele: loc.ele ?? null,
      updatedAtMs: loc.updatedAtMs,
    };
  }, [activeWatchToken, watchSession, watchConnState]);

  // Render live / last-known watch pin on Three.js 3D terrain via existing teamOverlay bridge
  useEffect(() => {
    if (!watchPin || !activeWatchToken) {
      ensureSkiResortBridge().setTeammates([]);
      return;
    }
    ensureSkiResortBridge().setTeammates([
      {
        id: `watch-${activeWatchToken}`,
        name: watchPin.name,
        lat: watchPin.lat,
        lon: watchPin.lon,
        ele: watchPin.ele ?? undefined,
        heading: watchSession?.lastLocation?.headingDeg ?? undefined,
        color: watchPin.color,
        updatedAt: watchPin.updatedAtMs,
      },
    ]);
  }, [activeWatchToken, watchPin, watchSession]);

  useEffect(() => {
    const el = headerRef.current;
    const syncHeight = () => {
      const h = embedMode || !el ? 0 : Math.ceil(el.getBoundingClientRect().height);
      document.documentElement.style.setProperty('--app-header-h', `${h}px`);
    };
    syncHeight();
    if (!el || embedMode) return;
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(syncHeight);
      observer.observe(el);
      window.addEventListener('resize', syncHeight);
      return () => {
        observer.disconnect();
        window.removeEventListener('resize', syncHeight);
      };
    }
    window.addEventListener('resize', syncHeight);
    return () => window.removeEventListener('resize', syncHeight);
  }, [embedMode]);

  useEffect(() => {
    if (embedMode) {
      document.documentElement.dataset.embed = 'android';
      // The app shows the page edge to edge, so let env(safe-area-inset-*) report the home indicator
      document
        .querySelector('meta[name="viewport"]')
        ?.setAttribute('content', 'width=device-width, initial-scale=1.0, viewport-fit=cover');
    } else {
      delete document.documentElement.dataset.embed;
    }
  }, [embedMode]);

  const setLocale = useCallback((next: SupportedLocale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const currentMessages = MESSAGES[locale];
  const appMsg = currentMessages.app;

  const activeResort = useMemo(
    () =>
      route.view === 'resort' && route.resortId
        ? catalog.resorts.find((r) => r.id === route.resortId) ?? null
        : null,
    [route],
  );

  // Set during render so panels below read the right zone on their first render.
  setActiveTimeZone(timeZoneForCountry(activeResort?.country));

  const activeResortName = useMemo(
    () =>
      activeResort
        ? getLocalizedResortName(activeResort.id, activeResort.name, locale)
        : null,
    [activeResort, locale],
  );

  const localizedResortProps = useMemo(() => {
    if (!activeResort || !activeResortName) return null;
    const rawProps = activeResort.props as Record<string, unknown> & {
      routes?: Array<{ id: string; name: string; [key: string]: unknown }>;
      views?: Array<{ id: string; label: string; [key: string]: unknown }>;
      regions?: Array<{ name: string; [key: string]: unknown }>;
      spots?: SpotLike[];
      subtitle?: string;
    };
    const localizedTitle = formatTemplate(
      currentMessages.resort3d.title,
      { name: activeResortName },
      locale,
    );
    return {
      ...rawProps,
      title: localizedTitle,
      posterAlt: localizedTitle,
      subtitle: getLocalizedResortSubtitle(
        activeResort.regionName,
        rawProps.subtitle,
        locale,
      ),
      routes: rawProps.routes?.map((rt) => ({
        ...rt,
        name: getLocalizedRouteName(activeResort.id, rt.id, rt.name, locale),
      })),
      views: rawProps.views?.map((v) => ({
        ...v,
        label: getLocalizedViewLabel(activeResort.id, v.id, v.label, locale),
      })),
      regions: rawProps.regions?.map((reg) => ({
        ...reg,
        name: getLocalizedRegionName(reg.name, locale),
      })),
      spots: rawProps.spots?.map((s) => localizeSpot(s, locale)),
    };
  }, [activeResort, activeResortName, currentMessages, locale]);

  const groupedResorts = useMemo(() => {
    const groups = new Map<string, ResortCatalogItem[]>();
    for (const r of catalog.resorts) {
      const list = groups.get(r.regionName) ?? [];
      list.push(r);
      groups.set(r.regionName, list);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => comparePrefectures(a, b));
  }, []);

  useEffect(() => {
    const onPopState = () => setRoute(readRouteFromUrl());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const opt = LOCALE_OPTIONS.find((o) => o.code === locale);
    if (opt) {
      document.documentElement.lang = opt.htmlLang;
    }
  }, [locale]);

  useEffect(() => {
    if (route.view === 'resort' && activeResortName) {
      document.title = `${activeResortName} — 3D Ski Resort Map Viewer`;
    } else if (route.view === 'explore') {
      document.title = `${appMsg.navExplore} — 3D Ski Resort Map Viewer`;
    } else if (route.view === 'features') {
      const content = getFeaturesGuideContent(locale);
      const active = route.featureId
        ? content.features.find((f) => f.id === route.featureId)
        : null;
      document.title = active
        ? `${active.title} — ${appMsg.navFeatures} — 3D Ski Resort Map Viewer`
        : `${appMsg.navFeatures} — 3D Ski Resort Map Viewer`;
    } else {
      document.title = '3D Ski Resort Map Viewer';
    }
  }, [route.view, route.featureId, activeResortName, appMsg.navExplore, appMsg.navFeatures, locale]);

  const navigateTo = useCallback((next: RouteState) => {
    const params = new URLSearchParams();
    if (embedMode) params.set('embed', 'android');

    if (next.view === 'resort' && next.resortId) {
      params.set('resort', next.resortId);
      if (next.from === 'explore') params.set('from', 'explore');
    } else if (next.view === 'explore') {
      params.set('view', 'explore');
    } else if (next.view === 'download') {
      window.history.pushState(null, '', '/download');
      setRoute(next);
      window.scrollTo({ top: 0 });
      return;
    } else if (next.view === 'features') {
      const basePath = next.featureId ? `/features/${next.featureId}` : '/features';
      const url = embedMode ? `${basePath}?embed=android` : basePath;
      window.history.pushState(null, '', url);
      setRoute(next);
      window.scrollTo({ top: 0 });
      return;
    }

    const qs = params.toString();
    const url = qs ? `/?${qs}` : '/';
    window.history.pushState(null, '', url);
    setRoute(next);
    window.scrollTo({ top: 0 });
  }, [embedMode]);

  const selectResort = useCallback(
    (id: string | null, from: 'portal' | 'explore' = 'portal') => {
      if (!id) {
        navigateTo({ view: 'portal', resortId: null, from: null });
      } else if (embedMode && typeof window !== 'undefined' && window.AndroidHost?.openView) {
        window.AndroidHost.openView('resort', id);
      } else {
        navigateTo({ view: 'resort', resortId: id, from });
      }
    },
    [embedMode, navigateTo],
  );

  // Initialize global Android WebView JS Bridge
  useEffect(() => {
    ensureSkiResortBridge();
    return registerBridgeHandlers({
      openView(view, resortId) {
        if (view === 'resort' && resortId) {
          navigateTo({ view: 'resort', resortId, from: 'explore' });
        } else if (view === 'explore') {
          navigateTo({ view: 'explore', resortId: null, from: null });
        } else {
          navigateTo({ view: 'portal', resortId: null, from: null });
        }
      },
    });
  }, [navigateTo]);

  return (
    <I18nProvider locale={locale} messages={currentMessages} setLocale={setLocale}>
      {!(thumbCapture && route.view === 'resort') && (
      <header ref={headerRef} data-site-header="" className="app-header">
        <div className="app-header-inner">
          <button
            type="button"
            className="app-brand"
            onClick={() =>
              TRIP_RESORT_ID
                ? window.location.reload()
                : navigateTo({ view: 'portal', resortId: null, from: null })
            }
            aria-label={appMsg.brandAriaLabel}
          >
            <img src="/brand/logo.webp" alt="" width={54} height={38} />
            <span className="app-brand-text">
              <span className="app-brand-title">
                {TRIP_RESORT_ID && activeResortName ? activeResortName : '3D Ski Resort'}
              </span>
            </span>
          </button>

          {TRIP_RESORT_ID ? <OfflineButton /> : (
          <nav className="app-header-nav" aria-label="Main views">
            <button
              type="button"
              className={`app-nav-tab ${route.view === 'portal' || route.view === 'resort' ? 'active' : ''}`}
              aria-pressed={route.view === 'portal' || route.view === 'resort'}
              onClick={() => navigateTo({ view: 'portal', resortId: null, from: null })}
            >
              {appMsg.navResorts}
            </button>
            <button
              type="button"
              className={`app-nav-tab ${route.view === 'explore' ? 'active' : ''}`}
              aria-pressed={route.view === 'explore'}
              onClick={() => navigateTo({ view: 'explore', resortId: null, from: null })}
            >
              {appMsg.navExplore}
            </button>
            <button
              type="button"
              className={`app-nav-tab ${route.view === 'download' ? 'active' : ''}`}
              aria-pressed={route.view === 'download'}
              onClick={() => navigateTo({ view: 'download', resortId: null, from: null })}
            >
              App
            </button>
            <button
              type="button"
              className={`app-nav-tab ${route.view === 'features' ? 'active' : ''}`}
              aria-pressed={route.view === 'features'}
              onClick={() =>
                navigateTo({ view: 'features', resortId: null, from: null, featureId: null })
              }
            >
              {appMsg.navFeatures}
            </button>
          </nav>
          )}

          {activeResort && !TRIP_RESORT_ID && (
            <button
              type="button"
              className="app-back-btn"
              onClick={() =>
                route.from === 'explore'
                  ? navigateTo({ view: 'explore', resortId: null, from: null })
                  : navigateTo({ view: 'portal', resortId: null, from: null })
              }
            >
              {route.from === 'explore' ? appMsg.backToExplore : appMsg.backToList}
            </button>
          )}

          <div className="app-header-right">
            {!TRIP_RESORT_ID && (
            <select
              className="resort-switcher"
              aria-label={appMsg.resortSwitcherAria}
              value={activeResort?.id ?? ''}
              onChange={(e) => selectResort(e.target.value || null, 'portal')}
            >
              <option value="">{appMsg.resortSwitcherPlaceholder}</option>
              {groupedResorts.map(([region, items]) => (
                <optgroup key={region} label={formatPrefectureTitle(region, locale)}>
                  {items.map((r) => (
                    <option key={r.id} value={r.id}>
                      {getLocalizedResortName(r.id, r.name, locale)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            )}

            <div
              className="lang-switcher"
              role="group"
              aria-label={appMsg.languageSwitcherAria}
            >
              {LOCALE_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  className={`lang-btn ${locale === opt.code ? 'active' : ''}`}
                  aria-pressed={locale === opt.code}
                  title={opt.label}
                  onClick={() => setLocale(opt.code)}
                >
                  {opt.shortLabel}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>
      )}

      <main id="main-content">
        {route.view === 'resort' && activeResort && activeResortName && localizedResortProps ? (
          <div className="resort-view-shell">
            <Resort3dViewClean
              key={`${activeResort.id}-${locale}-clean`}
              resortId={activeResort.id}
              {...(localizedResortProps as never)}
            />
            {activeWatchToken && (
              <WatchOverlayBanner
                session={watchSession}
                state={watchConnState}
                locale={locale}
                onFocusLocation={() => {
                  const loc = watchSession?.lastLocation;
                  if (loc) {
                    window.dispatchEvent(
                      new CustomEvent('ski3d:focus-location', {
                        detail: { lat: loc.lat, lon: loc.lon },
                      }),
                    );
                  }
                }}
              />
            )}
            {!thumbCapture && (
              <WeatherForecastBar
                resortId={activeResort.id}
                resortName={activeResortName}
                packUrl={activeResort.props.packUrl}
              />
            )}
          </div>
        ) : route.view === 'explore' ? (
          <PlannerErrorBoundary>
            <Suspense
              fallback={
                <div className="explore-lazy-loading">
                  <div className="explore-spinner" />
                  <span>{currentMessages.planner.loadingMap}</span>
                </div>
              }
            >
              <ExplorePlannerPage
                resorts={catalog.resorts}
                onOpenResort={(id) => selectResort(id, 'explore')}
                watchPin={watchPin}
              />
            </Suspense>
            {activeWatchToken && (
              <WatchOverlayBanner
                session={watchSession}
                state={watchConnState}
                locale={locale}
                onFocusLocation={() => {
                  const loc = watchSession?.lastLocation;
                  if (loc) {
                    window.dispatchEvent(
                      new CustomEvent('ski3d:focus-location', {
                        detail: { lat: loc.lat, lon: loc.lon },
                      }),
                    );
                  }
                }}
              />
            )}
          </PlannerErrorBoundary>
        ) : route.view === 'download' ? (
          <DownloadAppPage locale={locale} />
        ) : route.view === 'features' ? (
          <FeaturesGuidePage
            locale={locale}
            activeFeatureId={route.featureId ?? null}
            onSelectFeature={(featureId) =>
              navigateTo({ view: 'features', resortId: null, from: null, featureId })
            }
            onOpenResort={(id) => selectResort(id, 'portal')}
            onOpenExplore={() => navigateTo({ view: 'explore', resortId: null, from: null })}
            onOpenDownload={() => navigateTo({ view: 'download', resortId: null, from: null })}
          />
        ) : (
          <PortalPage
            resorts={catalog.resorts}
            onSelectResort={(id) => selectResort(id, 'portal')}
          />
        )}
      </main>
    </I18nProvider>
  );
}

void registerOfflineWorker().catch((err) => console.error('Offline worker failed', err));

ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
